/*
 * MotionForge Studio effect modules, part 4: gradients, curves, custom fields and the remaining light / texture families.
 *
 * Same contract as ./modules-studio-3.js (read its header). New here are two parameter types the kit understands:
 *   gr   a gradient of up to 4 stops, [[position 0..1, '#rrggbb'], ...]  (GLSL: mat4, evaluated with rampAt from the `ramp` helper)
 *   cv   a tone / response curve of up to 4 points, [[x, y], ...]        (GLSL: mat4, evaluated with crvAt from the `ramp` helper)
 * Gradients and curves are edited in the Inspector; they are not keyframable (a gradient has no single value to interpolate).
 */

const f = (k, label, def, min, max, step = 0.01, x = {}) => ({ k, t: 'f', label, def, min, max, step, ...x });
const b = (k, label, def, x = {}) => ({ k, t: 'b', label, def: def ? 1 : 0, ...x });
const s = (k, label, def, opts, x = {}) => ({ k, t: 's', label, def, opts, ...x });
const pt = (k, label, def = [0.5, 0.5], x = {}) => ({ k, t: 'pt', label, def, min: -0.5, max: 1.5, ...x });
const c = (k, label, def, x = {}) => ({ k, t: 'c', label, def, ...x });
const ang = (k, label, def, x = {}) => f(k, label, def, -360, 360, 1, { u: '°', ...x });
const gr = (k, label, def, x = {}) => ({ k, t: 'gr', label, def, ...x });
const cv = (k, label, def, x = {}) => ({ k, t: 'cv', label, def, ...x });
const sd = (k = 'sd', label = 'Seed', def = 1) => f(k, label, def, 0, 999, 1, { adv: true });
const M = (id, kind, cat, name, desc, deps, p, glsl, perf = 'medium') => ({ id, kind, cat, name, desc, deps, p, glsl, perf });

export const STUDIO4_MODULE_LIST = [
  // ================================================================== gradient and curve driven colour
  M('fx_gradmap2', 'color', 'Light', 'Gradient map', 'Recolours the picture (or the reveal mask, or just its edge) through a gradient of up to four stops: duotone, tritone, thermal, sunset.', ['ramp'],
    [gr('g', 'Gradient', [[0, '#0b1030'], [0.5, '#c13a8c'], [1, '#ffd27a']]), s('src', 'Map from', 0, [[0, 'Picture brightness'], [1, 'Reveal mask'], [2, 'Reveal edge']]), f('con', 'Contrast', 1, 0.3, 3, 0.01), f('amt', 'Amount', 0.8, 0, 1, 0.01), b('inv', 'Invert', 0)],
    `vec3 fx_gradmap2(vec3 col,vec2 uv,float p,float a,float m,mat4 g,float src,float con,float amt,float inv){
  float l=src<.5?dot(col,vec3(.299,.587,.114)):(src<1.5?m:4.*m*(1.-m));
  l=clamp((l-.5)*con+.5,0.,1.); if(inv>.5) l=1.-l;
  return mix(col,rampAt(g,l),clamp(amt*a,0.,1.));
}`, 'light'),
  M('fx_curves', 'color', 'Light', 'Tone curve', 'A four-point tone curve for all channels, the brightness only, or one channel.', ['ramp'],
    [cv('cv', 'Curve', [[0, 0], [0.3, 0.2], [0.7, 0.85], [1, 1]]), s('ch', 'Apply to', 0, [[0, 'All channels'], [1, 'Brightness only'], [2, 'Red'], [3, 'Green'], [4, 'Blue']]), f('amt', 'Amount', 1, 0, 1, 0.01)],
    `vec3 fx_curves(vec3 col,vec2 uv,float p,float a,float m,mat4 cv,float ch,float amt){
  vec3 c=col;
  if(ch<.5) c=vec3(crvAt(cv,col.r),crvAt(cv,col.g),crvAt(cv,col.b));
  else if(ch<1.5){ float l=dot(col,vec3(.299,.587,.114)); c=col*(crvAt(cv,l)/max(l,1e-3)); }
  else if(ch<2.5) c.r=crvAt(cv,col.r); else if(ch<3.5) c.g=crvAt(cv,col.g); else c.b=crvAt(cv,col.b);
  return mix(col,c,clamp(amt*a,0.,1.));
}`, 'light'),

  // ================================================================== custom vector field
  M('d_vfield', 'distort', 'Distortion', 'Custom vector field', 'Draw your own field: up to four anchors, each with a position, an angle and a strength. Pixels are pushed by the distance-weighted blend of the anchors, so the flow bends around them.', [],
    [pt('p1', 'Anchor 1', [0.25, 0.3]), ang('a1', 'Anchor 1 angle', 45), f('s1', 'Anchor 1 strength', 1, 0, 1.5, 0.01),
      pt('p2', 'Anchor 2', [0.75, 0.3]), ang('a2', 'Anchor 2 angle', 135), f('s2', 'Anchor 2 strength', 1, 0, 1.5, 0.01),
      pt('p3', 'Anchor 3', [0.5, 0.78]), ang('a3', 'Anchor 3 angle', -90), f('s3', 'Anchor 3 strength', 1, 0, 1.5, 0.01),
      pt('p4', 'Anchor 4', [0.5, 0.5]), ang('a4', 'Anchor 4 angle', 0), f('s4', 'Anchor 4 strength', 1, 0, 1.5, 0.01),
      f('n', 'Anchors in use', 3, 1, 4, 1), f('amp', 'Strength', 0.12, 0, 0.5, 0.001), f('pw', 'Falloff power', 2, 0.5, 4, 0.05, { adv: true }), f('rad', 'Reach (3 = everywhere)', 3, 0.1, 3, 0.05, { adv: true })],
    `void vf_acc(vec2 q,vec2 pc,float an,float st,float pw,float on,inout vec2 v,inout float ws,inout float dm){
  if(on<.5) return;
  float d=length(q-pc*vec2(uAsp,1.)); float w=1./(pow(d,pw)+.02);
  v+=vec2(cos(radians(an)),sin(radians(an)))*st*w; ws+=w; dm=min(dm,d);
}
vec2 d_vfield(vec2 uv,float p,float a,vec2 p1,float a1,float s1,vec2 p2,float a2,float s2,vec2 p3,float a3,float s3,vec2 p4,float a4,float s4,float n,float amp,float pw,float rad){
  vec2 q=uv*vec2(uAsp,1.); vec2 v=vec2(0.); float ws=0.; float dm=9.;
  vf_acc(q,p1,a1,s1,pw,1.,v,ws,dm); vf_acc(q,p2,a2,s2,pw,step(1.5,n),v,ws,dm); vf_acc(q,p3,a3,s3,pw,step(2.5,n),v,ws,dm); vf_acc(q,p4,a4,s4,pw,step(3.5,n),v,ws,dm);
  v/=max(ws,1e-4); float infl=mix(1.-smoothstep(0.,max(rad,.01),dm),1.,step(2.95,rad));
  return unasp(v*amp*a*infl);
}`, 'light'),

  // ================================================================== light + texture families
  M('fx_plasma', 'color', 'Light', 'Plasma flow', 'Swirling plasma coloured by a gradient, added over the picture: everywhere, along the reveal edge or over the incoming picture.', ['ramp'],
    [gr('g', 'Plasma colours', [[0, '#1b0b5e'], [0.4, '#ff2e93'], [0.7, '#ffb347'], [1, '#fff6c9']]), s('src', 'Where', 1, [[0, 'Everywhere'], [1, 'Reveal edge'], [2, 'Over the incoming picture']]), f('sc', 'Scale', 2.5, 0.5, 8, 0.1), f('spd', 'Flow speed', 1, 0, 4, 0.05), f('warp', 'Swirl', 1, 0, 2, 0.01), f('gain', 'Intensity', 1.2, 0, 3, 0.01)],
    `vec3 fx_plasma(vec3 col,vec2 uv,float p,float a,float m,mat4 g,float src,float sc,float spd,float warp,float gain){
  vec2 q=asp(uv)*sc; float t=p*spd*3.+uSeed;
  q+=warp*vec2(sin(q.y*1.3+t),cos(q.x*1.1-t))*.6;
  float v=sin(q.x*1.7+t)+sin(q.y*1.9-t*1.1)+sin((q.x+q.y)*1.2+t*.7)+sin(length(q)*2.3-t);
  float w=src<.5?1.:(src<1.5?4.*m*(1.-m):m);
  vec3 add=clamp(rampAt(g,clamp(v*.125+.5,0.,1.))*w*gain*a,0.,1.);
  return 1.-(1.-col)*(1.-add);
}`, 'light'),
  M('fx_flare', 'color', 'Light', 'Lens flare', 'A light travelling between two points, with a hot core, halo ring, anamorphic streak and ghost reflections along the lens axis.', [],
    [pt('p0', 'Light starts at', [0.15, 0.22]), pt('p1', 'Light ends at', [0.85, 0.78]), c('cl', 'Colour', '#ffd9a0'), f('gain', 'Intensity', 1, 0, 3, 0.01), f('size', 'Size', 0.1, 0.02, 0.4, 0.005), f('ghosts', 'Ghost reflections', 4, 0, 6, 1), f('halo', 'Halo', 0.6, 0, 1, 0.01), f('streak', 'Streak', 0.5, 0, 1, 0.01)],
    `vec3 fx_flare(vec3 col,vec2 uv,float p,float a,float m,vec2 p0,vec2 p1,vec3 cl,float gain,float size,float ghosts,float halo,float streak){
  vec2 lp=mix(p0,p1,p); vec2 q=(uv-.5)*vec2(uAsp,1.); vec2 L=(lp-.5)*vec2(uAsp,1.); float d=length(q-L);
  float f=exp(-pow(d/size,2.))*1.2+halo*exp(-pow((d-size*3.)/(size*.6),2.))*.35+streak*exp(-pow((q.y-L.y)/(size*.18),2.))*exp(-abs(q.x-L.x)*1.6)*.9;
  vec3 g=vec3(0.);
  for(int i=1;i<7;i++){
    if(float(i)>ghosts) break;
    float k=float(i)/ghosts; vec2 gp=-L*(k*1.4); float r=size*(.5+.9*h11(float(i)+uSeed));
    g+=mix(cl,vec3(.6,.8,1.),h11(float(i)*3.1))*exp(-pow(length(q-gp)/r,2.))*(.18+.12*h11(float(i)*7.7));
  }
  return col+(cl*f+g)*gain*a;
}`, 'light'),
  M('fx_frost', 'color', 'Light', 'Frost', 'Crystalline frost: Voronoi ridges, fine ice noise and sparkles, concentrated along the reveal edge or over the whole picture.', ['noise'],
    [c('cl', 'Ice colour', '#cfeaff'), f('sc', 'Crystal scale', 10, 2, 30, 0.5), f('gain', 'Intensity', 0.9, 0, 2, 0.01), f('cover', 'Spread (0 edge · 1 everywhere)', 0.3, 0, 1, 0.01), f('spark', 'Sparkle', 0.5, 0, 1, 0.01)],
    `vec3 fx_frost(vec3 col,vec2 uv,float p,float a,float m,vec3 cl,float sc,float gain,float cover,float spark){
  vec2 q=asp(uv)*sc+uSeed; vec3 v=vor(q,1.); float cr=1.-clamp((v.y-v.x)*4.,0.,1.);
  float fine=vn(q*3.7+v.z*9.)*.6+cr*.4; float w=mix(4.*m*(1.-m),1.,cover); float fr=w*fine*gain*a;
  float sp=pow(h21(floor(q*6.)+uSeed),24.)*spark*w*a*3.;
  return mix(col,cl,clamp(fr*.8,0.,1.))+cl*sp+cr*cl*fr*.25;
}`, 'medium'),
  M('fx_metal', 'color', 'Light', 'Liquid metal', 'A flowing chrome surface: fractal noise becomes a height field whose slope picks colours from a gradient. Over the reveal edge, everywhere, or over the incoming picture.', ['noise', 'noise2', 'ramp'],
    [gr('g', 'Metal colours', [[0, '#0a0d14'], [0.35, '#8e9db3'], [0.55, '#f4f8ff'], [0.8, '#5a6b86']]), s('src', 'Where', 0, [[0, 'Reveal edge'], [1, 'Everywhere'], [2, 'Over the incoming picture']]), f('sc', 'Scale', 2.2, 0.5, 8, 0.1), f('spd', 'Flow speed', 0.8, 0, 3, 0.05), f('bump', 'Surface relief', 1.6, 0.2, 4, 0.05), f('amt', 'Amount', 0.85, 0, 1, 0.01)],
    `vec3 fx_metal(vec3 col,vec2 uv,float p,float a,float m,mat4 g,float src,float sc,float spd,float bump,float amt){
  vec2 q=asp(uv)*sc+uSeed+vec2(p*spd*1.5,-p*spd*.9); float e=.06;
  float h0=fbx(q,3.,.5,2.,1.,0.); float hx=fbx(q+vec2(e,0.),3.,.5,2.,1.,0.); float hy=fbx(q+vec2(0.,e),3.,.5,2.,1.,0.);
  vec2 n=vec2(hx-h0,hy-h0)/e*bump*.3; float r=n.x*.7+n.y*.5+h0*.6;
  float w=src<.5?smoothstep(0.,.5,4.*m*(1.-m)):(src<1.5?1.:m);
  return mix(col,rampAt(g,fract(r*1.3+.2)),clamp(w*amt*a,0.,1.));
}`, 'heavy'),
  M('d_haze', 'distort', 'Distortion', 'Heat haze', 'Rising, shimmering heat distortion that is strongest near a heat line and fades with height.', ['noise'],
    [f('amp', 'Amount', 0.014, 0, 0.06, 0.0005), f('freq', 'Shimmer frequency', 14, 2, 60, 0.5), f('rise', 'Rise speed', 1.5, -4, 4, 0.05), f('turb', 'Turbulence', 0.5, 0, 1, 0.01), f('y0', 'Heat line height', 0, 0, 1, 0.01), f('reach', 'Reach', 0.9, 0.1, 2, 0.01), sd()],
    `vec2 d_haze(vec2 uv,float p,float a,float amp,float freq,float rise,float turb,float y0,float reach,float sd){
  vec2 q=asp(uv); float h=clamp(1.-abs(uv.y-y0)/max(reach,.05),0.,1.); h*=h; float t=p*rise*2.;
  float n=vn(vec2(q.x*freq*.6,q.y*freq-t)+(uSeed+sd)*3.)-.5; float n2=vn(vec2(q.x*freq*1.7+7.,q.y*freq*1.3-t*1.4)+sd)-.5;
  vec2 d=vec2(n+n2*turb,(n2-n*.3)*.35*turb)*2.;
  return unasp(d*amp*a*(.25+.75*h));
}`, 'light'),
  M('d_fabric', 'distort', 'Distortion', 'Fabric ripple', 'Cloth-like folds that travel across the picture, optionally pinned along one edge like a flag. Tension smooths the folds.', [],
    [f('amp', 'Amount', 0.04, 0, 0.15, 0.001), f('folds', 'Folds', 4, 1, 16, 0.5), f('wind', 'Wind speed', 1.5, -4, 4, 0.05), s('pin', 'Pinned edge', 1, [[0, 'None'], [1, 'Left'], [2, 'Right'], [3, 'Top'], [4, 'Bottom']]), f('tens', 'Tension', 0.4, 0, 1, 0.01), ang('ang', 'Fold angle', 0, { adv: true }), sd()],
    `vec2 d_fabric(vec2 uv,float p,float a,float amp,float folds,float wind,float pin,float tens,float ang,float sd){
  vec2 q=rot2(asp(uv),radians(ang)); float t=p*wind*TAU+uSeed+sd;
  float k=pin<.5?1.:(pin<1.5?uv.x:(pin<2.5?1.-uv.x:(pin<3.5?1.-uv.y:uv.y)));
  k=pin<.5?1.:smoothstep(0.,1.,k)*1.2;
  float ph=q.x*folds*PI+t;
  float w=sin(ph+sin(q.y*folds*.9+t*.6)*1.4)+(1.-tens)*.5*sin(ph*2.3+q.y*folds*1.7-t);
  vec2 d=vec2(w*.35,w*(.6+.2*sin(q.y*folds+t)));
  return unasp(rot2(d,-radians(ang)))*amp*a*k;
}`, 'light'),
];

export const STUDIO4_MODULES = Object.fromEntries(STUDIO4_MODULE_LIST.map((m) => [m.id, m]));
