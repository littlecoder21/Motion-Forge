/*
 * MotionForge Studio effect modules.
 *
 * Additive: same contract as ../transitions/modules.js (read its header). These are merged into the one registry the kit uses, so
 * every effect here works in Layer mode, in saved presets, in the carousel runtime and in exports (which prune to the modules used).
 *
 *   distort  vec2   id(vec2 uv, float p, float a, ...params)
 *   reveal   float  id(vec2 uv, float p, ...params)
 *   color    vec3   id(vec3 col, vec2 uv, float p, float a, float m, ...params)
 *
 * GLSL ES 1.00 only. smoothstep edges are always ascending (descending edges are undefined in the spec).
 * Reveal modules get invert / offset / contrast from the layer's mask operations for free.
 */

const f = (k, label, def, min, max, step = 0.01, x = {}) => ({ k, t: 'f', label, def, min, max, step, ...x });
const b = (k, label, def, x = {}) => ({ k, t: 'b', label, def: def ? 1 : 0, ...x });
const s = (k, label, def, opts, x = {}) => ({ k, t: 's', label, def, opts, ...x });
const pt = (k, label, def = [0.5, 0.5], x = {}) => ({ k, t: 'pt', label, def, min: -0.5, max: 1.5, ...x });
const c = (k, label, def, x = {}) => ({ k, t: 'c', label, def, ...x });
const ang = (k, label, def, x = {}) => f(k, label, def, -360, 360, 1, { u: '°', ...x });
const sd = (k = 'sd', label = 'Seed', def = 1) => f(k, label, def, 0, 999, 1, { adv: true });
const M = (id, kind, cat, name, desc, deps, p, glsl) => ({ id, kind, cat, name, desc, deps, p, glsl });

export const STUDIO_MODULE_LIST = [
  // ------------------------------------------------------------------ masks
  M('r_gradient', 'reveal', 'Reveal', 'Gradient mask', 'A fixed gradient (linear, mirrored, radial, diamond, conic or square) that the transition sweeps through. Stack it with other masks.', [],
    [s('shp', 'Shape', 0, [[0, 'Linear'], [1, 'Mirrored'], [2, 'Radial'], [3, 'Diamond'], [4, 'Conic'], [5, 'Square']]), pt('c', 'Center'), ang('ang', 'Angle offset', 0), f('soft', 'Feather', 0.15, 0, 0.6), f('pw', 'Curve', 1, 0.2, 4, 0.05)],
    `float r_gradient(vec2 uv,float p,float shp,vec2 c,float ang,float soft,float pw){
  vec2 q=(uv-c)*vec2(uAsp,1.); float Rm=length(max(c,1.-c)*vec2(uAsp,1.))+1e-4; float f;
  vec2 ax=rot2(uDir,radians(ang)); float lin=dot(asp(uv),ax)/(abs(ax.x)*uAsp+abs(ax.y));
  if(shp<.5) f=lin+.5;
  else if(shp<1.5) f=abs(lin)*2.;
  else if(shp<2.5) f=length(q)/Rm;
  else if(shp<3.5){ vec2 r=rot2(q,radians(ang)); f=(abs(r.x)+abs(r.y))/Rm; }
  else if(shp<4.5) f=fract((atan(q.y,q.x)-radians(ang))/TAU+1.);
  else { vec2 r=rot2(q,radians(ang)); f=max(abs(r.x),abs(r.y))/(Rm*.72); }
  f=pow(clamp(f,0.,1.),max(pw,.05));
  return rv(f,p,soft,0.);
}`),
  M('r_polygon', 'reveal', 'Reveal', 'Polygon iris', 'A regular polygon with any number of sides that grows from a point; round the corners toward a circle.', [],
    [pt('c', 'Center'), f('n', 'Sides', 6, 3, 12, 1), ang('rt', 'Rotation', 0), f('rnd', 'Corner rounding', 0, 0, 1), f('soft', 'Feather', 0.08, 0, 0.6), b('inv', 'Collapse inward', 0), b('fol', 'Flip on Previous', 0)],
    `float r_polygon(vec2 uv,float p,vec2 c,float n,float rt,float rnd,float soft,float inv,float fol){
  vec2 q=rot2((uv-c)*vec2(uAsp,1.),radians(rt)); vec2 m=max(c,1.-c)*vec2(uAsp,1.);
  float nn=max(floor(n+.5),3.); float r=TAU/nn; float a=atan(q.x,q.y)+PI;
  float d=cos(floor(.5+a/r)*r-a)*length(q); d=mix(d,length(q),rnd);
  float f=d/(length(m)+1e-4); bool rev=inv>.5; if(fol>.5&&uDS<0.) rev=!rev; if(rev) f=1.-f;
  return rv(f,p,soft,.1);
}`),
  M('r_spiral', 'reveal', 'Reveal', 'Spiral', 'Spiral blades that wind out from a point.', [],
    [pt('c', 'Center'), f('arms', 'Arms', 3, 1, 10, 1), f('tw', 'Twist', 2.5, -8, 8, 0.1), f('wd', 'Blade weight', 0.7, 0, 1), f('soft', 'Feather', 0.08, 0, 0.5), b('inv', 'Collapse inward', 0)],
    `float r_spiral(vec2 uv,float p,vec2 c,float arms,float tw,float wd,float soft,float inv){
  vec2 q=(uv-c)*vec2(uAsp,1.); float Rm=length(max(c,1.-c)*vec2(uAsp,1.))+1e-4;
  float rr=clamp(length(q)/Rm,0.,1.); float an=atan(q.y,q.x)/TAU;
  float sp=fract(an*floor(arms+.5)+rr*tw+uSeed*.1);
  float f=mix(rr,sp,wd); if(inv>.5) f=1.-f;
  return rv(f,p,soft,.05);
}`),
  M('r_hex', 'reveal', 'Reveal', 'Hexagons', 'A honeycomb where each cell opens on its own schedule.', [],
    [f('sc', 'Cells across height', 7, 2, 30, 0.5), s('md', 'Order', 1, [[0, 'Random'], [1, 'Radial'], [2, 'Along travel']]), f('sp', 'Stagger spread', 0.65, 0, 0.95), f('soft', 'Softness', 0.2, 0, 1), sd()],
    `vec4 hx_cell(vec2 p){
  vec2 r=vec2(1.,1.7320508); vec2 h=r*.5; vec2 a=mod(p,r)-h; vec2 b=mod(p-h,r)-h;
  vec2 gv=dot(a,a)<dot(b,b)?a:b; return vec4(gv,p-gv);
}
float r_hex(vec2 uv,float p,float sc,float md,float sp,float soft,float sd){
  vec2 q=asp(uv)*sc; vec4 hc=hx_cell(q); vec2 gv=hc.xy; vec2 id=hc.zw; vec2 cq=id/sc; float del;
  if(md<.5) del=h21(id+sd*7.1);
  else if(md<1.5) del=clamp(length(cq)/(.5*length(vec2(uAsp,1.))),0.,1.);
  else del=clamp(dot(cq,uDir)/(.5*(abs(uDir.x)*uAsp+abs(uDir.y)))*.5+.5,0.,1.);
  float lp=clamp((p-del*sp)/max(1.-sp,.001),0.,1.);
  vec2 ag=abs(gv); float d=max(ag.x,dot(ag,vec2(.5,.8660254)))*2.;
  return clamp((lp*1.2*(1.+soft)-d)/max(soft,.001),0.,1.);
}`),
  M('r_rings', 'reveal', 'Reveal', 'Radar rings', 'Concentric rings that each sweep open around a point.', [],
    [pt('c', 'Center'), f('n', 'Rings', 8, 2, 40, 1), s('md', 'Order', 0, [[0, 'Outward'], [1, 'Inward'], [2, 'Random'], [3, 'Alternate directions']]), f('sp', 'Stagger spread', 0.6, 0, 0.95), f('soft', 'Softness', 0.04, 0, 0.4), sd()],
    `float r_rings(vec2 uv,float p,vec2 c,float n,float md,float sp,float soft,float sd){
  vec2 q=(uv-c)*vec2(uAsp,1.); float Rm=length(max(c,1.-c)*vec2(uAsp,1.))+1e-4;
  float rr=clamp(length(q)/Rm,0.,.9999); float nn=max(floor(n+.5),2.); float i=floor(rr*nn);
  float k=i/max(nn-1.,1.); float del=md<.5?k:(md<1.5?1.-k:(md<2.5?h11(i+sd*5.3):mod(i,2.)));
  float lp=clamp((p-del*sp)/max(1.-sp,.001),0.,1.);
  float an=fract(atan(q.y,q.x)/TAU+1.); if(md>2.5&&mod(i,2.)>.5) an=1.-an;
  return rv(an,lp,soft,0.);
}`),
  M('r_luma', 'reveal', 'Reveal', 'Luma matte', 'Uses the brightness of the images themselves as the mask: dark or bright areas change first.', [],
    [s('src', 'Read brightness from', 2, [[0, 'Outgoing'], [1, 'Incoming'], [2, 'Both']]), s('ord', 'First to change', 0, [[0, 'Dark areas'], [1, 'Bright areas']]), f('con', 'Contrast', 1, 0.2, 4, 0.05), f('bias', 'Directional bias', 0, 0, 1), f('soft', 'Softness', 0.12, 0, 0.6)],
    `float r_luma(vec2 uv,float p,float src,float ord,float con,float bias,float soft){
  vec3 a=tap(uTA,uCA,uv).rgb; vec3 b=tap(uTB,uCB,uv).rgb; vec3 sm=src<.5?a:(src<1.5?b:(a+b)*.5);
  float l=dot(sm,vec3(.299,.587,.114)); l=clamp((l-.5)*con+.5,0.,1.); if(ord>.5) l=1.-l;
  l=mix(l,dirT(uv),bias); return rv(l,p,soft,.02);
}`),
  M('r_ink', 'reveal', 'Reveal', 'Ink bleed', 'Domain-warped noise that creeps outward like ink in water; bias it toward a centre point.', ['noise'],
    [pt('c', 'Origin'), f('sc', 'Scale', 2.5, 0.5, 10, 0.1), f('wrp', 'Warp', 0.6, 0, 1), f('bias', 'Pull toward origin', 0.5, 0, 1), f('soft', 'Softness', 0.1, 0, 0.6), sd()],
    `float r_ink(vec2 uv,float p,vec2 c,float sc,float wrp,float bias,float soft,float sd){
  vec2 q=asp(uv)*sc+(uSeed+sd)*2.7; vec2 w=fbm2(q*.8+vec2(3.1,7.7),.55)-.5; q+=w*wrp*6.;
  float n=fbm(q,.55); float d=length((uv-c)*vec2(uAsp,1.))/(length(max(c,1.-c)*vec2(uAsp,1.))+1e-4);
  float f=mix(n,clamp(d,0.,1.)*.8+(n-.5)*.6+.1,bias);
  return rv(f,p,soft,.2);
}`),
  M('r_dots', 'reveal', 'Reveal', 'Halftone dots', 'A dot grid whose dots swell until they merge.', [],
    [f('n', 'Dots across height', 22, 4, 90, 1), ang('ang', 'Grid angle', 20), f('bias', 'Directional bias', 0.5, 0, 1), f('soft', 'Softness', 0.12, 0, 0.5), sd()],
    `float r_dots(vec2 uv,float p,float n,float ang,float bias,float soft,float sd){
  vec2 g=rot2(asp(uv),radians(ang))*n; vec2 id=floor(g); vec2 l=fract(g)-.5;
  float del=mix(h21(id+sd*3.7),dirT(uv),bias); float lp=clamp((p-del*.7)/.3,0.,1.);
  float sf=max(soft,.02); float R=lp*(.72+sf);
  return clamp((R-length(l))/sf,0.,1.)*step(.0001,lp);
}`),

  // ------------------------------------------------------------------ distortions
  M('d_kaleido', 'distort', 'Distortion', 'Kaleidoscope', 'Folds the image into mirrored wedges around a point.', [],
    [pt('c', 'Center'), f('n', 'Segments', 6, 2, 16, 1), ang('rot', 'Rotation', 0), f('zoom', 'Zoom', 1, 0.3, 3, 0.01), f('spin', 'Spin over time', 0.25, -2, 2, 0.01)],
    `vec2 d_kaleido(vec2 uv,float p,float a,vec2 c,float n,float rot,float zoom,float spin){
  vec2 q=(uv-c)*vec2(uAsp,1.); float r=length(q); float nn=max(floor(n+.5),2.);
  float an=atan(q.y,q.x)-radians(rot)-p*spin*TAU; float sg=TAU/nn; an=mod(an,sg); an=abs(an-sg*.5);
  vec2 t=c+unasp(vec2(cos(an),sin(an))*r/max(zoom,.1));
  return (t-uv)*a;
}`),
  M('d_mirror', 'distort', 'Distortion', 'Mirror / tile', 'Repeats the image as mirrored or plain tiles.', [],
    [f('k', 'Tiles', 2, 1, 8, 0.05), s('md', 'Mode', 0, [[0, 'Mirror'], [1, 'Repeat']]), s('ax', 'Axis', 2, [[0, 'Horizontal'], [1, 'Vertical'], [2, 'Both']])],
    `vec2 d_mirror(vec2 uv,float p,float a,float k,float md,float ax){
  vec2 t=uv*max(k,1.); vec2 m=md<.5?abs(fract(t*.5)*2.-1.):fract(t); vec2 res=uv;
  if(ax<.5||ax>1.5) res.x=m.x; if(ax>.5) res.y=m.y;
  return (res-uv)*a;
}`),
  M('d_rotate', 'distort', 'Distortion', 'Rotate / zoom', 'Turns and scales the whole image about a point.', [],
    [pt('c', 'Center'), ang('ang', 'Angle', 25), f('zoom', 'Zoom', 1.3, 0.3, 3, 0.01), b('fol', 'Reverse on Previous', 1)],
    `vec2 d_rotate(vec2 uv,float p,float a,vec2 c,float ang,float zoom,float fol){
  vec2 q=(uv-c)*vec2(uAsp,1.);
  vec2 r=rot2(q,radians(ang)*a*mix(1.,uDS,fol))/mix(1.,max(zoom,.1),clamp(a,0.,1.));
  return unasp(r-q);
}`),
  M('d_shear', 'distort', 'Distortion', 'Shear / skew', 'Slides each line of the image by an amount that grows across the frame.', [],
    [f('amt', 'Amount', 0.4, -2, 2, 0.01), f('piv', 'Pivot', 0, -0.5, 0.5, 0.01), ang('ang', 'Angle offset', 0)],
    `vec2 d_shear(vec2 uv,float p,float a,float amt,float piv,float ang){
  vec2 ax=rot2(uDir,radians(ang)); float t=dot(asp(uv),perp(ax))/(abs(ax.x)*uAsp+abs(ax.y));
  return unasp(ax*(t-piv)*amt*a);
}`),
  M('d_melt', 'distort', 'Fragmentation', 'Melt', 'Columns of the image drip away at different speeds.', [],
    [f('n', 'Columns', 40, 4, 200, 1), f('len', 'Length', 0.5, 0, 2, 0.01), f('vr', 'Variation', 0.6, 0, 1), b('fol', 'Follow travel direction', 0), sd()],
    `vec2 d_melt(vec2 uv,float p,float a,float n,float len,float vr,float fol,float sd){
  float col=floor(uv.x*n); float r=h11(col+sd*9.7); float k=clamp(p*(1.+vr)-r*vr,0.,1.);
  vec2 dir=mix(vec2(0.,1.),uDir,fol);
  return dir*len*a*k*(.6+.8*r);
}`),
  M('d_vhs', 'distort', 'Digital', 'VHS tracking', 'Wobbling scanlines with a rolling band of tracking errors.', [],
    [f('amt', 'Wobble', 0.02, 0, 0.2, 0.001), f('freq', 'Wobble frequency', 3, 0.5, 20, 0.1), f('trk', 'Tracking error', 0.15, 0, 0.6), f('roll', 'Band roll', 1, -4, 4, 0.05), sd()],
    `vec2 d_vhs(vec2 uv,float p,float a,float amt,float freq,float trk,float roll,float sd){
  float wob=sin(uv.y*freq*TAU+p*7.+uSeed+sd)*.35+sin(uv.y*freq*2.7*TAU-p*11.)*.15;
  float by=fract(uv.y*.6+p*roll+sd*.13); float band=1.-smoothstep(.02,.16,abs(by-.5));
  float jit=(h21(vec2(floor(uv.y*240.),floor(p*24.)+sd))-.5)*trk*band;
  return vec2((wob*amt+jit)*a,0.);
}`),
  M('d_displace', 'distort', 'Distortion', 'Image displacement', 'Pushes pixels by the edges or brightness of one of the images (displacement map).', [],
    [s('src', 'Map from', 1, [[0, 'Outgoing'], [1, 'Incoming']]), s('md', 'Mode', 0, [[0, 'Edges (gradient)'], [1, 'Brightness (angle)']]), f('amt', 'Amount', 0.06, 0, 0.4, 0.001), f('sc', 'Edge width', 1, 0.2, 4, 0.05)],
    `vec2 d_displace(vec2 uv,float p,float a,float src,float md,float amt,float sc){
  float e=.004*max(sc,.1); vec3 W=vec3(.299,.587,.114); float l0; float lx; float ly;
  if(src<.5){ l0=dot(tap(uTA,uCA,uv).rgb,W); lx=dot(tap(uTA,uCA,uv+vec2(e,0.)).rgb,W); ly=dot(tap(uTA,uCA,uv+vec2(0.,e)).rgb,W); }
  else { l0=dot(tap(uTB,uCB,uv).rgb,W); lx=dot(tap(uTB,uCB,uv+vec2(e,0.)).rgb,W); ly=dot(tap(uTB,uCB,uv+vec2(0.,e)).rgb,W); }
  vec2 g=clamp(vec2(lx-l0,ly-l0)/e*.02,-1.,1.);
  vec2 d=md<.5?g:vec2(cos(l0*TAU),sin(l0*TAU))*(l0-.5)*2.;
  return d*amt*a;
}`),

  // ------------------------------------------------------------------ colour
  M('fx_posterize', 'color', 'Light', 'Posterize', 'Reduces the number of colour levels.', [],
    [f('lv', 'Levels', 5, 2, 16, 1), f('amt', 'Amount', 1, 0, 1)],
    `vec3 fx_posterize(vec3 col,vec2 uv,float p,float a,float m,float lv,float amt){
  float L=max(lv,2.); return mix(col,floor(col*L+.5)/L,clamp(amt*a,0.,1.));
}`),
  M('fx_duotone', 'color', 'Light', 'Duotone', 'Maps the picture onto two colours.', [],
    [c('c1', 'Shadows', '#1b1464'), c('c2', 'Highlights', '#ffb36b'), f('con', 'Contrast', 1, 0.3, 3, 0.05), f('amt', 'Amount', 1, 0, 1)],
    `vec3 fx_duotone(vec3 col,vec2 uv,float p,float a,float m,vec3 c1,vec3 c2,float con,float amt){
  float l=clamp((dot(col,vec3(.299,.587,.114))-.5)*con+.5,0.,1.); return mix(col,mix(c1,c2,l),clamp(amt*a,0.,1.));
}`),
  M('fx_vignette', 'color', 'Light', 'Vignette', 'Darkens or tints the frame edges.', [],
    [c('c', 'Color', '#000000'), f('rad', 'Radius', 0.5, 0, 1.2, 0.01), f('soft', 'Softness', 0.5, 0.01, 1.5, 0.01), f('amt', 'Amount', 0.8, 0, 1)],
    `vec3 fx_vignette(vec3 col,vec2 uv,float p,float a,float m,vec3 c,float rad,float soft,float amt){
  float d=length((uv-.5)*vec2(uAsp,1.))/(.5*length(vec2(uAsp,1.)));
  float v=smoothstep(rad,rad+max(soft,.01),d); return mix(col,c,v*clamp(amt*a,0.,1.));
}`),
  M('fx_halftone', 'color', 'Light', 'Halftone print', 'Renders the picture as printed dots.', [],
    [f('cells', 'Dots across height', 60, 10, 200, 1), ang('ang', 'Screen angle', 25), c('ink', 'Ink', '#111111'), f('amt', 'Amount', 1, 0, 1)],
    `vec3 fx_halftone(vec3 col,vec2 uv,float p,float a,float m,float cells,float ang,vec3 ink,float amt){
  vec2 l=fract(rot2(asp(uv),radians(ang))*cells)-.5;
  float lum=clamp(dot(col,vec3(.299,.587,.114)),0.,1.); float r=sqrt(clamp(1.-lum,0.,1.))*.75;
  float dm=1.-smoothstep(r-.08,r+.08,length(l));
  return mix(col,mix(vec3(.96),ink,dm),clamp(amt*a,0.,1.));
}`),
  M('fx_threshold', 'color', 'Light', 'Threshold', 'Hard black and white split on brightness.', [],
    [f('th', 'Threshold', 0.5, 0, 1, 0.005), f('soft', 'Softness', 0.02, 0, 0.5, 0.005), f('amt', 'Amount', 1, 0, 1)],
    `vec3 fx_threshold(vec3 col,vec2 uv,float p,float a,float m,float th,float soft,float amt){
  float l=dot(col,vec3(.299,.587,.114)); float t=smoothstep(th-soft-.001,th+soft+.001,l);
  return mix(col,vec3(t),clamp(amt*a,0.,1.));
}`),
  M('fx_gradmap', 'color', 'Light', 'Gradient map', 'Recolours the picture through a three-colour gradient by brightness.', [],
    [c('c1', 'Dark', '#0b132b'), c('c2', 'Mid', '#e63946'), c('c3', 'Light', '#f1faee'), f('amt', 'Amount', 1, 0, 1)],
    `vec3 fx_gradmap(vec3 col,vec2 uv,float p,float a,float m,vec3 c1,vec3 c2,vec3 c3,float amt){
  float l=clamp(dot(col,vec3(.299,.587,.114)),0.,1.); vec3 g=l<.5?mix(c1,c2,l*2.):mix(c2,c3,l*2.-1.);
  return mix(col,g,clamp(amt*a,0.,1.));
}`),
];

export const STUDIO_MODULES = Object.fromEntries(STUDIO_MODULE_LIST.map((m) => [m.id, m]));
