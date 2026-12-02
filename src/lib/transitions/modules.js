/*
 * MotionForge transition modules.
 *
 * Every effect is a small GLSL function plus a parameter schema. The kit composes the modules a transition uses into ONE
 * fragment shader, so parameter changes are uniform updates and only structural changes recompile.
 *
 * kinds (and the function signature the kit expects):
 *   distort  vec2  id(vec2 uv, float p, float a, ...params)                    UV displacement, added to the sampling position
 *   chroma   vec2  id(vec2 uv, float p, float a, ...params)                    RGB channel offset
 *   blur     vec3  id(vec2 uv, float p, float a, ...params)                    (line vector.xy, disc radius.z) in UV units
 *   reveal   float id(vec2 uv, float p, ...params)                              visibility of the incoming image, 0..1
 *   color    vec3  id(vec3 col, vec2 uv, float p, float a, float m, ...params)  grading / light, m = current reveal mask
 * p = layer progress (curve applied), a = strength × envelope.
 * Param types: f slider · b toggle · s select (compile-time) · pt point (uv) · c colour.
 * GLSL ES 1.00 only, so the same source runs on WebGL1 and WebGL2.
 */

export const HELPERS = {
  common: `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define PI 3.14159265359
#define TAU 6.28318530718
varying vec2 vUv;
uniform sampler2D uTA;
uniform sampler2D uTB;
uniform vec4 uCA;
uniform vec4 uCB;
uniform vec2 uRes;
uniform float uAsp;
uniform float uSeed;
uniform vec2 uDir;
uniform float uDS;
uniform float uP;
uniform float uEdge;
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec2 rot2(vec2 v,float a){ float c=cos(a),s=sin(a); return vec2(c*v.x-s*v.y,s*v.x+c*v.y); }
vec2 asp(vec2 uv){ return (uv-.5)*vec2(uAsp,1.); }
vec2 unasp(vec2 d){ return vec2(d.x/uAsp,d.y); }
vec2 perp(vec2 v){ return vec2(-v.y,v.x); }
float rv(float f,float p,float s,float m){ s=max(s,.001); float t=mix(-s-m,1.+s+m,p); return 1.-smoothstep(t-s,t+s,f); }
float dirT(vec2 uv){ return clamp(dot(asp(uv),uDir)/(abs(uDir.x)*uAsp+abs(uDir.y))+.5,0.,1.); }
vec2 edgeU(vec2 u){ if(uEdge>.5){ vec2 t=mod(u,2.); return mix(t,2.-t,step(1.,t)); } return clamp(u,0.,1.); }
vec4 tap(sampler2D t,vec4 c,vec2 u){ u=edgeU(u); return texture2D(t,(u-.5)*c.xy+.5+c.zw); }
float mops(float r,vec3 k){ r=r+k.y; r=(r-.5)*k.z+.5; r=clamp(r,0.,1.); return mix(r,1.-r,k.x); }
`,
  noise: `
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y); }
float fbm(vec2 p,float g){ float s=0.,a=.5,n=0.; for(int i=0;i<Q_OCT;i++){ s+=a*vn(p); n+=a; p=p*2.03+vec2(17.1,9.3); a*=g; } return s/n; }
vec2 fbm2(vec2 p,float g){ return vec2(fbm(p,g),fbm(p+vec2(5.2,1.3),g)); }
vec2 curlN(vec2 p,float g){ float e=.03; float a=fbm(p+vec2(0.,e),g)-fbm(p-vec2(0.,e),g); float b=fbm(p+vec2(e,0.),g)-fbm(p-vec2(e,0.),g); return vec2(a,-b)/(2.*e); }
vec3 vor(vec2 p,float jit){
  vec2 i=floor(p),f=fract(p); float d1=8.,d2=8.; vec2 id=vec2(0.);
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y)); vec2 o=mix(vec2(.5),h22(i+g),jit); vec2 r=g+o-f; float d=dot(r,r);
    if(d<d1){ d2=d1; d1=d; id=i+g; } else if(d<d2){ d2=d; }
  } }
  return vec3(sqrt(d1),sqrt(d2),h21(id));
}
`,
  fields: `
vec2 fld(float t,vec2 uv,vec2 c,float sc,float tm,float g){
  vec2 q=(uv-c)*vec2(uAsp,1.); float r=length(q)+1e-4; vec2 n=q/r; vec2 v=vec2(0.);
  if(t<.5) v=uDir;
  else if(t<1.5) v=n;
  else if(t<2.5) v=perp(n);
  else if(t<3.5) v=normalize(n*.5+perp(n));
  else if(t<4.5) v=perp(n)/(r*3.+.3);
  else if(t<5.5) v=perp(uDir)*sin(dot(q,uDir)*sc*TAU-tm*TAU);
  else if(t<6.5) v=curlN(q*sc+tm*.5+uSeed,g)*.2;
  else if(t<7.5) v=(vec2(vn(q*sc+tm+uSeed),vn(q*sc+vec2(7.7,3.1)-tm+uSeed))-.5)*2.;
  else if(t<8.5) v=(fbm2(q*sc+tm*.5+uSeed,g)-.5)*2.;
  else if(t<9.5){ vec2 w=fbm2(q*sc+uSeed,g)-.5; v=(fbm2(q*sc+w*3.+vec2(1.7,9.2)+tm*.4,g)-.5)*2.+uDir*.35; }
  else if(t<10.5) v=-n/(1.+r*sc*3.);
  else if(t<11.5) v=n/(1.+r*sc*3.);
  else if(t<12.5) v=vec2(0.,-1.)+(vn(q*sc+uSeed)-.5)*.4;
  else if(t<13.5){
    for(int i=0;i<3;i++){ vec2 cc=(h22(vec2(float(i),uSeed))-.5)*vec2(uAsp,1.); vec2 d=cc-q; float rr=length(d)+1e-3; v+=d/rr/(1.+rr*sc*3.); }
  }
  else v=-n*smoothstep(1.2,0.,r*sc*.5);
  return v;
}
`,
  cells: `
float cdel(vec2 id,vec2 g,float md,float sd){
  float r=h21(id+sd*7.1); vec2 c=(id+.5)/g; vec2 q=(c-.5)*vec2(uAsp,1.); float rad=.5*length(vec2(uAsp,1.)); float v=r;
  if(md>.5&&md<1.5) v=length(q)/rad;
  else if(md>1.5&&md<2.5) v=clamp(dot(q,uDir)/(.5*(abs(uDir.x)*uAsp+abs(uDir.y)))*.5+.5,0.,1.);
  else if(md>2.5&&md<3.5) v=clamp((c.x+c.y)*.5,0.,1.);
  else if(md>3.5) v=mix(r,length(q)/rad,.5);
  return v;
}
float clp(float p,float del,float sp){ return clamp((p-del*sp)/max(1.-sp,.001),0.,1.); }
`,
};

// ---- schema helpers ----
const f = (k, label, def, min, max, step = 0.01, x = {}) => ({ k, t: 'f', label, def, min, max, step, ...x });
const b = (k, label, def, x = {}) => ({ k, t: 'b', label, def: def ? 1 : 0, ...x });
const s = (k, label, def, opts, x = {}) => ({ k, t: 's', label, def, opts, ...x });
const pt = (k, label, def = [0.5, 0.5], x = {}) => ({ k, t: 'pt', label, def, min: -0.5, max: 1.5, ...x });
const c = (k, label, def, x = {}) => ({ k, t: 'c', label, def, ...x });
const ang = (k, label, def, x = {}) => f(k, label, def, -360, 360, 1, { u: '°', ...x });
const sd = (k = 'sd', label = 'Seed', def = 1) => f(k, label, def, 0, 999, 1, { adv: true });

const CELL_MODES = [[0, 'Random'], [1, 'Radial'], [2, 'Along travel'], [3, 'Diagonal'], [4, 'Radial + random']];
const FIELD_TYPES = [[0, 'Directional'], [1, 'Radial'], [2, 'Circular'], [3, 'Spiral'], [4, 'Vortex'], [5, 'Wave'], [6, 'Curl noise'], [7, 'Noise'], [8, 'Turbulence'], [9, 'Flow'], [10, 'Attraction'], [11, 'Repulsion'], [12, 'Gravity'], [13, 'Multi-center'], [14, 'Focal point']];

const M = (id, kind, cat, name, desc, deps, p, glsl) => ({ id, kind, cat, name, desc, deps, p, glsl });

export const MODULE_LIST = [
  // ------------------------------------------------------------------ distortions
  M('d_wave', 'distort', 'Distortion', 'Wave', 'Sine displacement that travels across the frame, optionally localised at the front.', [],
    [f('amp', 'Amplitude', 0.03, 0, 0.3, 0.001), f('freq', 'Frequency', 5, 0.5, 40, 0.1), ang('ang', 'Direction offset', 90), f('spd', 'Propagation', 1, -4, 4, 0.05), f('loc', 'Localise at front', 0, 0, 1)],
    `vec2 d_wave(vec2 uv,float p,float a,float amp,float freq,float ang,float spd,float loc){
  vec2 q=asp(uv); float s=dot(q,uDir); float front=(p*2.-1.)*.8;
  float env=mix(1.,exp(-pow((s-front)*2.5,2.)),loc);
  float ph=s*freq*TAU-p*spd*TAU+uSeed;
  return unasp(rot2(uDir,radians(ang))*sin(ph)*amp*a*env);
}`),
  M('d_ripple', 'distort', 'Distortion', 'Ripple', 'Rings that expand from a point.', [],
    [pt('c', 'Origin'), f('amp', 'Amplitude', 0.02, 0, 0.2, 0.001), f('freq', 'Frequency', 14, 1, 60, 0.5), f('spd', 'Speed', 1, 0.2, 3, 0.05), f('dec', 'Decay', 2, 0, 8, 0.1), b('fol', 'Reverse on Previous', 1)],
    `vec2 d_ripple(vec2 uv,float p,float a,vec2 c,float amp,float freq,float spd,float dec,float fol){
  vec2 q=(uv-c)*vec2(uAsp,1.); float r=length(q)+1e-4; float R=p*spd*1.2; float x=r-R;
  float env=exp(-abs(x)*dec*3.);
  return unasp(q/r*sin(x*freq*TAU)*amp*a*env*mix(1.,uDS,fol));
}`),
  M('d_swirl', 'distort', 'Distortion', 'Swirl / twist', 'Rotates the image around a point, strongest near the centre (vortex) or at the rim (spiral).', [],
    [pt('c', 'Center'), f('ang', 'Twist', 180, -720, 720, 1, { u: '°' }), f('rad', 'Radius', 0.7, 0.1, 2, 0.01), f('fo', 'Falloff', 1.5, 0.2, 5, 0.05), s('mode', 'Shape', 0, [[0, 'Vortex'], [1, 'Spiral']]), b('fol', 'Reverse on Previous', 1)],
    `vec2 d_swirl(vec2 uv,float p,float a,vec2 c,float ang,float rad,float fo,float mode,float fol){
  vec2 q=(uv-c)*vec2(uAsp,1.); float r=length(q);
  float w=mode<.5? pow(max(0.,1.-r/rad),fo) : clamp(r/rad,0.,1.)*pow(max(0.,1.-r/(rad*2.)),fo*.5);
  float an=radians(ang)*w*a*mix(1.,uDS,fol);
  return unasp(rot2(q,an)-q);
}`),
  M('d_radial', 'distort', 'Distortion', 'Zoom / pinch / bulge', 'Scales the image about a point; positive values magnify.', [],
    [pt('c', 'Center'), f('amt', 'Amount', 0.5, -1.5, 1.5, 0.01), f('rad', 'Radius', 0.9, 0.1, 2, 0.01), f('fo', 'Falloff', 1, 0.2, 5, 0.05), s('mode', 'Mode', 0, [[0, 'Uniform zoom'], [1, 'Pinch / bulge']]), b('fol', 'Reverse on Previous', 0)],
    `vec2 d_radial(vec2 uv,float p,float a,vec2 c,float amt,float rad,float fo,float mode,float fol){
  vec2 q=(uv-c)*vec2(uAsp,1.); float r=length(q); float k=amt*a*mix(1.,uDS,fol);
  if(mode>.5) k*=pow(max(0.,1.-r/rad),fo);
  return unasp(-q*k);
}`),
  M('d_lens', 'distort', 'Distortion', 'Lens', 'Spherical refraction.', [],
    [pt('c', 'Center'), f('rad', 'Radius', 0.5, 0.1, 1.5, 0.01), f('ior', 'Strength', 0.8, -2, 2, 0.01), b('fol', 'Reverse on Previous', 0)],
    `vec2 d_lens(vec2 uv,float p,float a,vec2 c,float rad,float ior,float fol){
  vec2 q=(uv-c)*vec2(uAsp,1.)/rad; float r2=dot(q,q); if(r2>=1.) return vec2(0.);
  float z=sqrt(1.-r2); float edge=smoothstep(1.,.8,sqrt(r2));
  return unasp(-q*(1.-z)*ior*a*rad*edge*mix(1.,uDS,fol));
}`),
  M('d_field', 'distort', 'Distortion', 'Motion field', 'Pushes pixels along a vector field: directional, radial, circular, spiral, vortex, wave, curl, noise, turbulence, flow, attraction, repulsion, gravity, multi-center or focal.', ['noise', 'fields'],
    [s('ft', 'Field', 8, FIELD_TYPES), pt('c', 'Origin'), f('amp', 'Amount', 0.05, 0, 0.4, 0.001), f('sc', 'Scale', 3, 0.3, 14, 0.1), f('spd', 'Evolution speed', 0.6, 0, 3, 0.05), f('g', 'Detail', 0.55, 0.2, 0.9, 0.01), b('fol', 'Reverse on Previous', 1)],
    `vec2 d_field(vec2 uv,float p,float a,float ft,vec2 c,float amp,float sc,float spd,float g,float fol){
  vec2 v=fld(ft,uv,c,sc,p*spd*2.,g);
  return unasp(v*amp*a*mix(1.,uDS,fol));
}`),
  M('d_flow', 'distort', 'Distortion', 'Liquid flow', 'Domain-warped fluid motion with viscosity and turbulence.', ['noise'],
    [f('amp', 'Deformation', 0.08, 0, 0.4, 0.001), f('sc', 'Scale', 2.2, 0.4, 10, 0.1), f('visc', 'Viscosity', 0.35, 0, 1, 0.01), f('turb', 'Turbulence', 0.6, 0, 2, 0.01), f('drift', 'Drift speed', 1, 0, 4, 0.05), f('flow', 'Flow along travel', 0.25, -1, 1, 0.01), f('g', 'Detail', 0.5, 0.2, 0.9, 0.01)],
    `vec2 d_flow(vec2 uv,float p,float a,float amp,float sc,float visc,float turb,float drift,float flow,float g){
  vec2 q=asp(uv)*sc+uSeed*3.1; float t=p*drift*3.;
  vec2 w1=fbm2(q+vec2(0.,t),g)-.5;
  vec2 q2=q*(1.+turb)+w1*(2.+turb*3.)+vec2(1.7,9.2)-vec2(t,0.);
  vec2 w2=fbm2(q2,g)-.5;
  vec2 d=mix(w2,w1,visc)*2.*amp*a+uDir*flow*a*(.4+.6*fbm(q+t,g))*.2;
  return unasp(d);
}`),
  M('d_stretch', 'distort', 'Distortion', 'Stretch / squeeze', 'Smears the image along the travel direction around the moving front.', [],
    [f('amt', 'Amount', 0.6, -2, 2, 0.01), f('loc', 'Localise at front', 0.5, 0, 1)],
    `vec2 d_stretch(vec2 uv,float p,float a,float amt,float loc){
  vec2 q=asp(uv); float s=dot(q,uDir); float front=(p*2.-1.)*.8;
  float w=mix(1.,exp(-pow((s-front)*2.,2.)),loc);
  return unasp(uDir*(s-front)*amt*a*w);
}`),
  M('d_bend', 'distort', 'Distortion', 'Bend / fold', 'Curves the image away from the front, or folds it into a V.', [],
    [f('bend', 'Amount', 0.4, -2, 2, 0.01), b('fold', 'Fold', 0), f('loc', 'Localise at front', 0, 0, 1)],
    `vec2 d_bend(vec2 uv,float p,float a,float bend,float fold,float loc){
  vec2 q=asp(uv); float s=dot(q,uDir); float front=(p*2.-1.)*.8; float x=s-front;
  float w=mix(1.,exp(-pow(x*2.,2.)),loc);
  vec2 v=mix(perp(uDir)*x*x,uDir*abs(x),fold);
  return unasp(v*bend*a*w);
}`),
  M('d_persp', 'distort', 'Distortion', 'Perspective pull', 'Pinches the frame across the travel axis, like a surface tilting away.', [],
    [f('k', 'Amount', 0.8, -2, 2, 0.01), f('cen', 'Pivot', 0, -1, 1, 0.01)],
    `vec2 d_persp(vec2 uv,float p,float a,float k,float cen){
  vec2 q=asp(uv); vec2 pd=perp(uDir); float s=dot(q,uDir), t=dot(q,pd);
  return unasp(pd*t*(k*a*(s*.9+cen)));
}`),
  M('d_cells', 'distort', 'Fragmentation', 'Shard scatter', 'Each grid cell tumbles away on its own schedule. Pair with the Cells reveal using the same grid and seed.', ['cells'],
    [f('cols', 'Columns', 12, 2, 60, 1), f('rows', 'Rows', 7, 2, 40, 1), s('md', 'Order', 0, CELL_MODES), f('sp', 'Stagger spread', 0.6, 0, 0.95, 0.01), f('dist', 'Scatter distance', 0.5, 0, 2, 0.01), f('rotd', 'Tumble', 90, 0, 360, 1, { u: '°' }), f('gr', 'Gravity', 0.3, -1, 2, 0.01), sd()],
    `vec2 d_cells(vec2 uv,float p,float a,float cols,float rows,float md,float sp,float dist,float rotd,float gr,float sd){
  vec2 g=vec2(cols,rows); vec2 id=floor(uv*g); vec2 c=(id+.5)/g;
  float del=cdel(id,g,md,sd); float lp=clp(p,del,sp); float k=lp*lp*(3.-2.*lp);
  vec2 rnd=h22(id+sd*3.7)-.5; vec2 dv=normalize(rnd+uDir*.35+vec2(1e-4));
  vec2 offA=(dv*dist*(.6+h21(id+sd))+vec2(0.,-gr*lp))*k;
  float an=radians(rotd)*rnd.x*2.*k;
  vec2 lq=(uv-c)*vec2(uAsp,1.)-offA;
  vec2 pos=c+unasp(rot2(lq,-an));
  return (pos-uv)*a;
}`),
  M('d_slices', 'distort', 'Fragmentation', 'Strip slide', 'Strips slide along the travel axis with staggered timing.', ['cells'],
    [f('n', 'Strips', 12, 2, 80, 1), f('st', 'Stagger', 0.5, 0, 0.95), f('dist', 'Distance', 1, 0, 3, 0.01), b('alt', 'Alternate sides', 1), s('md', 'Order', 0, [[0, 'Sequential'], [1, 'Random'], [2, 'Center out']]), ang('ang', 'Strip angle', 0), sd()],
    `vec2 d_slices(vec2 uv,float p,float a,float n,float st,float dist,float alt,float md,float ang,float sd){
  vec2 sx=rot2(perp(uDir),radians(ang)); vec2 sm=rot2(uDir,radians(ang));
  float ext=abs(sx.x)*uAsp+abs(sx.y); float t=dot(asp(uv),sx)/ext+.5; float i=floor(t*n);
  float r=h11(i+sd*13.7); float nn=max(n-1.,1.);
  float del=md<.5? i/nn : (md<1.5? r : abs(i/nn-.5)*2.);
  float lp=clp(p,del,st); float e=lp*lp*(3.-2.*lp);
  float sg=mix(1.,mod(i,2.)*2.-1.,alt);
  return unasp(sm*dist*e*sg*a*(.8+.4*r));
}`),
  M('d_pixel', 'distort', 'Digital', 'Pixelate', 'Quantises the image into blocks that grow then shrink back.', [],
    [f('px', 'Max block size', 48, 2, 200, 1, { u: 'px' }), f('jit', 'Jitter', 0, 0, 1)],
    `vec2 d_pixel(vec2 uv,float p,float a,float px,float jit){
  float s=max(1.,px*a); vec2 blk=vec2(s)/uRes; vec2 id=floor(uv/blk);
  vec2 q=(id+.5)*blk; q+=(h22(id+uSeed)-.5)*blk*jit;
  return q-uv;
}`),
  M('d_glitch', 'distort', 'Digital', 'Glitch tear', 'Horizontal (or vertical) bands jump sideways in stepped bursts.', [],
    [f('bands', 'Bands', 28, 4, 120, 1), f('amt', 'Shift', 0.09, 0, 0.5, 0.001), f('steps', 'Steps', 10, 2, 40, 1), f('den', 'Density', 0.45, 0, 1), b('vert', 'Vertical', 0), b('blk', 'Blocky', 0)],
    `vec2 d_glitch(vec2 uv,float p,float a,float bands,float amt,float steps,float den,float vert,float blk){
  float tt=floor(p*steps)+uSeed*5.; vec2 u=uv; if(vert>.5) u=uv.yx;
  float id=floor(u.y*bands);
  float on=step(1.-den,h21(vec2(id,tt+11.)));
  float sh=(h21(vec2(id,tt))-.5)*2.*amt*on*a;
  if(blk>.5){ float bx=floor(u.x*bands*.5); sh*=step(.5,h21(vec2(id+bx*7.,tt+3.))); }
  return vert>.5? vec2(0.,sh) : vec2(sh,0.);
}`),

  // ------------------------------------------------------------------ chroma + blur
  M('c_split', 'chroma', 'Optics', 'RGB split', 'Separates the colour channels.', [],
    [f('amt', 'Amount', 0.012, 0, 0.1, 0.0005), ang('ang', 'Direction offset', 0), b('rad', 'Radial', 0), pt('c', 'Center')],
    `vec2 c_split(vec2 uv,float p,float a,float amt,float ang,float rad,vec2 c){
  vec2 v=rot2(uDir,radians(ang));
  if(rad>.5){ v=(uv-c)*vec2(uAsp,1.)*2.; }
  return unasp(v)*amt*a;
}`),
  M('b_blur', 'blur', 'Optics', 'Blur', 'Soft disc blur.', [],
    [f('r', 'Radius', 0.02, 0, 0.12, 0.001)],
    `vec3 b_blur(vec2 uv,float p,float a,float r){ return vec3(0.,0.,r*a); }`),
  M('b_dir', 'blur', 'Optics', 'Motion blur', 'Blur along a direction.', [],
    [f('len', 'Length', 0.05, 0, 0.3, 0.001), ang('ang', 'Direction offset', 0)],
    `vec3 b_dir(vec2 uv,float p,float a,float len,float ang){ return vec3(unasp(rot2(uDir,radians(ang)))*len*a,0.); }`),
  M('b_zoom', 'blur', 'Optics', 'Zoom blur', 'Radial blur toward a point.', [],
    [pt('c', 'Center'), f('amt', 'Amount', 0.1, 0, 0.6, 0.005)],
    `vec3 b_zoom(vec2 uv,float p,float a,vec2 c,float amt){ return vec3((c-uv)*amt*a,0.); }`),

  // ------------------------------------------------------------------ reveals (masks)
  M('r_fade', 'reveal', 'Reveal', 'Crossfade / cut', 'Whole-frame blend. Softness 1 is a crossfade, 0 is a hard cut at the chosen moment.', [],
    [f('at', 'Moment', 0.5, 0, 1), f('soft', 'Softness', 1, 0, 1)],
    `float r_fade(vec2 uv,float p,float at,float soft){ float w=max(soft*.5,.0005); return smoothstep(at-w,at+w,p); }`),
  M('r_linear', 'reveal', 'Reveal', 'Wipe', 'A straight or wavy front sweeping along the travel direction.', [],
    [ang('ang', 'Angle offset', 0), f('soft', 'Feather', 0.12, 0, 0.6), f('wav', 'Edge wave', 0, 0, 0.3, 0.005), f('wfreq', 'Wave frequency', 6, 1, 30, 0.5), f('wspd', 'Wave speed', 1, -4, 4, 0.05)],
    `float r_linear(vec2 uv,float p,float ang,float soft,float wav,float wfreq,float wspd){
  vec2 ax=rot2(uDir,radians(ang)); vec2 q=asp(uv); float ext=abs(ax.x)*uAsp+abs(ax.y);
  float f=dot(q,ax)/ext+.5;
  f+=sin(dot(q,perp(ax))*wfreq*TAU+p*wspd*TAU+uSeed)*wav;
  return rv(f,p,soft,abs(wav));
}`),
  M('r_radial', 'reveal', 'Reveal', 'Radial', 'Expands from (or collapses toward) a point.', ['noise'],
    [pt('c', 'Center'), f('soft', 'Feather', 0.12, 0, 0.6), b('inv', 'Collapse inward', 0), b('fol', 'Flip on Previous', 0), f('rough', 'Edge roughness', 0, 0, 0.6), f('rsc', 'Roughness scale', 4, 1, 20, 0.5)],
    `float r_radial(vec2 uv,float p,vec2 c,float soft,float inv,float fol,float rough,float rsc){
  vec2 q=(uv-c)*vec2(uAsp,1.); float Rm=length(max(c,1.-c)*vec2(uAsp,1.));
  float f=length(q)/Rm+(vn(q*rsc+uSeed)-.5)*rough;
  bool rev=inv>.5; if(fol>.5&&uDS<0.) rev=!rev; if(rev) f=1.-f;
  return rv(f,p,soft,rough);
}`),
  M('r_angular', 'reveal', 'Reveal', 'Conic sweep', 'A clock-hand sweep around a point.', [],
    [pt('c', 'Center'), ang('st', 'Start angle', 90), f('soft', 'Feather', 0.06, 0, 0.5), b('cw', 'Clockwise', 1), b('fol', 'Flip on Previous', 1)],
    `float r_angular(vec2 uv,float p,vec2 c,float st,float soft,float cw,float fol){
  vec2 q=(uv-c)*vec2(uAsp,1.); float f=fract((atan(q.y,q.x)-radians(st))/TAU+1.);
  bool rev=cw>.5; if(fol>.5&&uDS<0.) rev=!rev; if(rev) f=1.-f;
  return rv(f,p,soft,0.);
}`),
  M('r_noise', 'reveal', 'Reveal', 'Noise', 'Organic fractal-noise threshold, optionally biased along the travel direction.', ['noise'],
    [f('sc', 'Scale', 3, 0.5, 14, 0.1), f('g', 'Detail', 0.55, 0.2, 0.9), f('soft', 'Edge softness', 0.14, 0, 0.6), f('bias', 'Directional bias', 0.25, 0, 1), f('wrp', 'Warp', 0.35, 0, 1), sd()],
    `float r_noise(vec2 uv,float p,float sc,float g,float soft,float bias,float wrp,float sd){
  vec2 q=asp(uv)*sc+(uSeed+sd)*2.3; q+=(fbm2(q*.7+3.1,g)-.5)*wrp*4.;
  float f=clamp((fbm(q,g)-.5)*1.6+.5,0.,1.);
  f=mix(f,dirT(uv),bias);
  return rv(f,p,soft,.02);
}`),
  M('r_voronoi', 'reveal', 'Reveal', 'Cellular', 'Voronoi cells: fill by cell, grow from seeds, or crystallise along edges.', ['noise'],
    [f('sc', 'Scale', 6, 1, 30, 0.5), s('md', 'Mode', 1, [[0, 'Cell by cell'], [1, 'Grow from seeds'], [2, 'Edges last']]), f('soft', 'Softness', 0.1, 0, 0.6), f('jit', 'Irregularity', 1, 0, 1), f('bias', 'Directional bias', 0, 0, 1), sd()],
    `float r_voronoi(vec2 uv,float p,float sc,float md,float soft,float jit,float bias,float sd){
  vec2 q=asp(uv)*sc+(uSeed+sd)*3.3; vec3 v=vor(q,jit);
  float f=md<.5? v.z : (md<1.5? v.z*.55+clamp(v.x*1.6,0.,1.)*.45 : clamp(1.-(v.y-v.x)*3.,0.,1.));
  f=mix(f,dirT(uv),bias);
  return rv(f,p,soft,.02);
}`),
  M('r_cells', 'reveal', 'Reveal', 'Cells / tiles', 'A grid where each cell switches on its own schedule: blocks, diamonds or growing dots.', ['cells'],
    [f('cols', 'Columns', 12, 2, 80, 1), f('rows', 'Rows', 7, 2, 50, 1), s('md', 'Order', 0, CELL_MODES), f('sp', 'Stagger spread', 0.7, 0, 0.95), s('shp', 'Cell shape', 0, [[0, 'Block'], [1, 'Diamond'], [2, 'Dot']]), f('soft', 'Softness', 0.25, 0, 1), sd()],
    `float r_cells(vec2 uv,float p,float cols,float rows,float md,float sp,float shp,float soft,float sd){
  vec2 g=vec2(cols,rows); vec2 id=floor(uv*g); vec2 l=fract(uv*g)-.5;
  float del=cdel(id,g,md,sd); float lp=clp(p,del,sp);
  if(shp<.5) return smoothstep(0.,max(soft,.001),lp);
  float d=shp<1.5? (abs(l.x)+abs(l.y))*2. : length(l)*1.4142;
  return clamp((lp*(1.+soft)-d)/max(soft,.001),0.,1.);
}`),
  M('r_strips', 'reveal', 'Reveal', 'Blinds / strips', 'Venetian blinds, scanlines and bands, each with its own timing.', ['cells'],
    [f('n', 'Strips', 14, 2, 200, 1), s('md', 'Order', 0, [[0, 'Sequential'], [1, 'Random'], [2, 'Center out'], [3, 'Alternate']]), f('sp', 'Stagger spread', 0.6, 0, 0.95), f('soft', 'Softness', 0.1, 0, 0.6), ang('ang', 'Strip angle', 0), f('wipe', 'Wipe along strip', 0, 0, 1), sd()],
    `float r_strips(vec2 uv,float p,float n,float md,float sp,float soft,float ang,float wipe,float sd){
  vec2 sx=rot2(perp(uDir),radians(ang)); vec2 sm=rot2(uDir,radians(ang));
  float ext=abs(sx.x)*uAsp+abs(sx.y); float t=dot(asp(uv),sx)/ext+.5; float i=floor(t*n);
  float r=h11(i+sd*13.7); float nn=max(n-1.,1.);
  float del=md<.5? i/nn : (md<1.5? r : (md<2.5? abs(i/nn-.5)*2. : mod(i,2.)));
  float lp=clp(p,del,sp);
  float ext2=abs(sm.x)*uAsp+abs(sm.y); float s=dot(asp(uv),sm)/ext2+.5;
  return rv(mix(0.,s,wipe),lp,soft,0.);
}`),
  M('r_shape', 'reveal', 'Reveal', 'Iris / shape', 'An expanding circle, diamond, square, star or hexagon.', [],
    [pt('c', 'Center'), s('shp', 'Shape', 0, [[0, 'Circle'], [1, 'Diamond'], [2, 'Square'], [3, 'Star'], [4, 'Hexagon']]), ang('rt', 'Rotation', 0), f('soft', 'Feather', 0.1, 0, 0.6), b('inv', 'Collapse inward', 0), b('fol', 'Flip on Previous', 0)],
    `float r_shape(vec2 uv,float p,vec2 c,float shp,float rt,float soft,float inv,float fol){
  vec2 q=rot2((uv-c)*vec2(uAsp,1.),radians(rt)); vec2 m=max(c,1.-c)*vec2(uAsp,1.); float d; float mx;
  if(shp<.5){ d=length(q); mx=length(m); }
  else if(shp<1.5){ d=abs(q.x)+abs(q.y); mx=m.x+m.y; }
  else if(shp<2.5){ d=max(abs(q.x),abs(q.y)); mx=max(m.x,m.y); }
  else if(shp<3.5){ float k=.7+.3*cos(5.*atan(q.y,q.x)); d=length(q)/k; mx=length(m)/.4; }
  else { vec2 a2=abs(q); d=max(a2.x*.866+a2.y*.5,a2.y); mx=length(m); }
  float f=d/mx; bool rev=inv>.5; if(fol>.5&&uDS<0.) rev=!rev; if(rev) f=1.-f;
  return rv(f,p,soft,.1);
}`),
  M('r_blobs', 'reveal', 'Reveal', 'Blooms', 'Several blobs grow from random points and merge, like ink or clouds.', ['noise'],
    [f('cnt', 'Blobs', 5, 1, 8, 1), f('rad', 'Size', 0.55, 0.15, 1.5), f('rough', 'Edge roughness', 0.35, 0, 1), f('rsc', 'Roughness scale', 3, 0.5, 12, 0.1), f('soft', 'Softness', 0.12, 0, 0.6), f('sp', 'Stagger', 0.4, 0, 1), sd()],
    `float r_blobs(vec2 uv,float p,float cnt,float rad,float rough,float rsc,float soft,float sp,float sd){
  vec2 q=asp(uv); float f=9.;
  for(int i=0;i<8;i++){
    if(float(i)>=cnt) break;
    vec2 c=(h22(vec2(float(i)*1.7,(uSeed+sd)*3.+1.))-.5)*vec2(uAsp,1.)*.9;
    float r=rad*(.6+.8*h21(vec2(float(i),uSeed+sd+4.)));
    f=min(f,length(q-c)/r+h11(float(i)+uSeed+sd)*sp);
  }
  f=f*.5+(fbm(q*rsc+uSeed,.5)-.5)*rough;
  return rv(f,p,soft,.35+rough);
}`),
  M('r_dissolve', 'reveal', 'Reveal', 'Dissolve', 'Per-pixel (or block) random dissolve.', [],
    [f('px', 'Block size', 6, 1, 64, 1, { u: 'px' }), f('soft', 'Softness', 0.05, 0, 0.5), f('bias', 'Directional bias', 0.3, 0, 1), sd()],
    `float r_dissolve(vec2 uv,float p,float px,float soft,float bias,float sd){
  vec2 id=floor(uv*uRes/max(px,1.)); float f=h21(id+(uSeed+sd)*17.);
  return rv(mix(f,dirT(uv),bias),p,soft,0.);
}`),

  // ------------------------------------------------------------------ colour + light
  M('fx_flash', 'color', 'Light', 'Flash', 'Adds a burst of light, optionally only along the reveal edge.', [],
    [c('c', 'Color', '#ffffff'), f('gain', 'Intensity', 1, 0, 3, 0.01), b('edge', 'Only at the edge', 0)],
    `vec3 fx_flash(vec3 col,vec2 uv,float p,float a,float m,vec3 c,float gain,float edge){
  float w=mix(1.,4.*m*(1.-m),edge); return col+c*a*w*gain;
}`),
  M('fx_edge', 'color', 'Light', 'Edge glow', 'A glow along the boundary between the two images.', [],
    [c('c', 'Color', '#8fd8ff'), f('pw', 'Tightness', 2, 0.5, 8, 0.1), f('gain', 'Intensity (negative darkens)', 1.2, -2, 4, 0.01)],
    `vec3 fx_edge(vec3 col,vec2 uv,float p,float a,float m,vec3 c,float pw,float gain){
  return col+c*pow(4.*m*(1.-m),pw)*gain*a;
}`),
  M('fx_tint', 'color', 'Light', 'Tint', 'Washes the frame toward a colour, optionally as a gradient along travel.', [],
    [c('c', 'Color', '#ffffff'), f('amt', 'Amount', 0.5, 0, 1), f('grad', 'Gradient', 0, 0, 1)],
    `vec3 fx_tint(vec3 col,vec2 uv,float p,float a,float m,vec3 c,float amt,float grad){
  float g=mix(1.,dirT(uv),grad); return mix(col,c,clamp(amt*a*g,0.,1.));
}`),
  M('fx_grade', 'color', 'Light', 'Color grade', 'Hue, saturation, contrast, brightness, exposure and invert, scaled by the layer strength.', [],
    [f('hu', 'Hue shift', 0, -180, 180, 1, { u: '°' }), f('sat', 'Saturation', 0, -1, 2), f('con', 'Contrast', 0, -1, 2), f('bri', 'Brightness', 0, -1, 1), f('ex', 'Exposure', 0, -2, 3, 0.05, { u: 'EV' }), f('inv', 'Invert', 0, 0, 1)],
    `vec3 fx_grade(vec3 col,vec2 uv,float p,float a,float m,float hu,float sat,float con,float bri,float ex,float inv){
  vec3 c=col*exp2(ex*a); vec3 k=vec3(.57735); float an=radians(hu)*a; float cs=cos(an);
  c=c*cs+cross(k,c)*sin(an)+k*dot(k,c)*(1.-cs);
  float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,1.+sat*a);
  c=(c-.5)*(1.+con*a)+.5+bri*a;
  return mix(c,1.-c,inv*a);
}`),
  M('fx_grain', 'color', 'Light', 'Film grain', 'Animated noise.', [],
    [f('amt', 'Amount', 0.12, 0, 0.6), f('sz', 'Size', 1.5, 1, 8, 0.5, { u: 'px' }), f('spd', 'Flicker', 1, 0, 4, 0.1)],
    `vec3 fx_grain(vec3 col,vec2 uv,float p,float a,float m,float amt,float sz,float spd){
  float n=h21(floor(uv*uRes/max(sz,1.))+floor(p*spd*24.)*13.1+uSeed)-.5; return col+n*amt*a;
}`),
  M('fx_scan', 'color', 'Light', 'Scanlines', 'CRT lines with optional roll and flicker.', [],
    [f('lines', 'Lines', 180, 20, 600, 1), f('amt', 'Darkness', 0.25, 0, 1), f('roll', 'Roll', 0, -4, 4, 0.1), f('flk', 'Flicker', 0.1, 0, 0.6)],
    `vec3 fx_scan(vec3 col,vec2 uv,float p,float a,float m,float lines,float amt,float roll,float flk){
  float s=.5+.5*sin((uv.y*lines+p*roll*10.)*TAU);
  vec3 c=col*(1.-amt*a*(1.-s*s)); return c*(1.+flk*a*(h11(floor(p*30.)+uSeed)-.5));
}`),
  M('fx_leak', 'color', 'Light', 'Light leak', 'Warm film-style light sweeping across with the travel.', ['noise'],
    [c('c1', 'Color A', '#ff9a3c'), c('c2', 'Color B', '#ff3d7f'), f('sc', 'Spread', 1.5, 0.3, 5, 0.05), f('gain', 'Intensity', 0.9, 0, 3, 0.01)],
    `vec3 fx_leak(vec3 col,vec2 uv,float p,float a,float m,vec3 c1,vec3 c2,float sc,float gain){
  vec2 q=asp(uv); float s=dot(q,uDir); float front=(p*2.-1.)*.9; float w=exp(-pow((s-front)*sc,2.));
  float n=fbm(q*2.+p*2.+uSeed,.5); vec3 add=mix(c1,c2,n)*w*(.6+.8*n)*gain*a;
  return 1.-(1.-col)*(1.-add);
}`),
  M('fx_sweep', 'color', 'Light', 'Light sweep', 'A bright band that travels across the frame.', [],
    [c('c', 'Color', '#fff4d6'), f('wd', 'Width', 0.08, 0.01, 0.5, 0.005), ang('ang', 'Tilt', 20), f('gain', 'Intensity', 1.2, 0, 4, 0.01)],
    `vec3 fx_sweep(vec3 col,vec2 uv,float p,float a,float m,vec3 c,float wd,float ang,float gain){
  vec2 ax=rot2(uDir,radians(ang)); float s=dot(asp(uv),ax)/(abs(ax.x)*uAsp+abs(ax.y));
  float b=exp(-pow((s-(p*1.4-.7))/wd,2.)); return col+c*b*gain*a;
}`),
  M('fx_glow', 'color', 'Light', 'Highlight glow', 'Lifts the bright parts of the image.', [],
    [c('c', 'Color', '#ffe9b8'), f('pw', 'Threshold', 2.5, 0.5, 6, 0.1), f('gain', 'Intensity', 0.6, 0, 3, 0.01)],
    `vec3 fx_glow(vec3 col,vec2 uv,float p,float a,float m,vec3 c,float pw,float gain){
  float l=dot(col,vec3(.299,.587,.114)); return col+c*pow(l,pw)*gain*a;
}`),
];

export const MODULES = Object.fromEntries(MODULE_LIST.map((m) => [m.id, m]));
