/*
 * MotionForge Studio effect modules, part 2: shape masks and fragmentation.
 *
 * Additive, same contract as ../transitions/modules.js and ./modules-studio.js (read the header of modules.js):
 *
 *   distort  vec2   id(vec2 uv, float p, float a, ...params)
 *   reveal   float  id(vec2 uv, float p, ...params)
 *
 * GLSL ES 1.00 only: constant loop bounds, no `%`, smoothstep edges always ascending. Every reveal here reaches exactly 0 at p = 0
 * and exactly 1 at p = 1 (the endpoints of the transition are the plain pictures), and every distortion is exactly zero when its
 * strength is zero. Reveal modules get invert / offset / contrast from the layer's mask operations, and combine with other masks
 * through the layer's blend mode (union = max, intersect = min, subtract = sub ...).
 *
 * Pairs: Triangles mask + Triangle scatter share the grid, order, seed and per-triangle delay, so use the same values on both.
 * Cellular reveal (mode "Cell by cell") + Shard scatter share scale, irregularity and seed.
 */

const f = (k, label, def, min, max, step = 0.01, x = {}) => ({ k, t: 'f', label, def, min, max, step, ...x });
const b = (k, label, def, x = {}) => ({ k, t: 'b', label, def: def ? 1 : 0, ...x });
const s = (k, label, def, opts, x = {}) => ({ k, t: 's', label, def, opts, ...x });
const pt = (k, label, def = [0.5, 0.5], x = {}) => ({ k, t: 'pt', label, def, min: -0.5, max: 1.5, ...x });
const ang = (k, label, def, x = {}) => f(k, label, def, -360, 360, 1, { u: '°', ...x });
const sd = (k = 'sd', label = 'Seed', def = 1) => f(k, label, def, 0, 999, 1, { adv: true });
const M = (id, kind, cat, name, desc, deps, p, glsl) => ({ id, kind, cat, name, desc, deps, p, glsl });

const CELL_MODES = [[0, 'Random'], [1, 'Radial'], [2, 'Along travel'], [3, 'Diagonal'], [4, 'Radial + random']];
const ADVECT_FIELDS = [[1, 'Radial'], [2, 'Circular'], [4, 'Vortex'], [6, 'Curl noise'], [8, 'Turbulence'], [9, 'Flow'], [10, 'Attraction'], [11, 'Repulsion'], [12, 'Gravity']];

export const STUDIO2_MODULE_LIST = [
  // ------------------------------------------------------------------ masks
  M('r_sdf', 'reveal', 'Reveal', 'Shape mask (SDF)', 'A distance-field shape (circle, box, rounded box, triangle, star, ring or capsule) that grows from a point, optionally tiled into a staggered grid. Combine several with Union, Intersect or Subtract.', [],
    [s('shp', 'Shape', 4, [[0, 'Circle'], [1, 'Box'], [2, 'Rounded box'], [3, 'Triangle'], [4, 'Star'], [5, 'Ring'], [6, 'Capsule']]), pt('c', 'Center'), f('ar', 'Stretch (width / height)', 1, 0.25, 4, 0.01), ang('rt', 'Rotation', 0),
      f('rnd', 'Corner rounding', 0.5, 0, 1), f('pts', 'Star points', 5, 3, 12, 1), f('inr', 'Star depth / ring radius', 0.5, 0.05, 0.95), f('rep', 'Repeat (tiles per side)', 1, 1, 10, 1), f('sp', 'Tile stagger', 0.5, 0, 0.9),
      f('soft', 'Feather', 0.08, 0, 0.6), b('inv', 'Collapse inward', 0), b('fol', 'Flip on Previous', 0)],
    `float sd_norm(vec2 q,float shp,float ar,float rnd,float pts,float inr){
  q.x/=max(ar,.05); float r;
  if(shp<.5) r=length(q);
  else if(shp<1.5) r=max(abs(q.x),abs(q.y));
  else if(shp<2.5){ float n=mix(10.,2.2,rnd); vec2 a=pow(abs(q)+1e-4,vec2(n)); r=pow(a.x+a.y,1./n); }
  else if(shp<3.5) r=max(abs(q.x)*.8660254+q.y*.5,-q.y);
  else if(shp<4.5){ float nn=max(floor(pts+.5),3.); float seg=TAU/nn; float u=abs(fract(atan(q.x,q.y)/seg+.5)-.5)*seg; float k=clamp(inr,.05,.95); float h=seg*.5; r=length(q)*(cos(u)+sin(u)*(1.-k*cos(h))/(k*sin(h))); }
  else if(shp<5.5) r=abs(length(q)-inr*.8);
  else r=length(vec2(max(abs(q.x)-.5,0.),q.y));
  return r;
}
float r_sdf(vec2 uv,float p,float shp,vec2 c,float ar,float rt,float rnd,float pts,float inr,float rep,float sp,float soft,float inv,float fol){
  float rd=radians(rt); vec2 q=rot2((uv-c)*vec2(uAsp,1.),rd); float n=max(floor(rep+.5),1.);
  vec2 m=max(c,1.-c)*vec2(uAsp,1.); vec2 e1=m; vec2 e2=vec2(-m.x,m.y); float del=0.; float lp=p;
  if(n>1.5){ vec2 g=q*n+.5; vec2 id=floor(g); q=(fract(g)-.5)/n; del=h21(id+uSeed); e1=vec2(.5/n); e2=vec2(-.5/n,.5/n); lp=clamp((p-del*sp)/max(1.-sp,.001),0.,1.); }
  else { e1=rot2(e1,rd); e2=rot2(e2,rd); }
  float d=sd_norm(q,shp,ar,rnd,pts,inr);
  float dm=max(max(sd_norm(e1,shp,ar,rnd,pts,inr),sd_norm(e2,shp,ar,rnd,pts,inr)),max(sd_norm(-e2,shp,ar,rnd,pts,inr),sd_norm(-e1,shp,ar,rnd,pts,inr)));
  float f=clamp(d/max(dm,1e-4),0.,1.);
  bool rev=inv>.5; if(fol>.5&&uDS<0.) rev=!rev; if(rev) f=1.-f;
  return rv(f,lp,soft,.1);
}`),
  M('r_tris', 'reveal', 'Reveal', 'Triangles', 'A grid whose cells are split into two triangles, each appearing on its own schedule. Pairs with Triangle scatter.', ['cells'],
    [f('cols', 'Columns', 12, 2, 60, 1), f('rows', 'Rows', 7, 2, 40, 1), s('md', 'Order', 0, CELL_MODES), f('sp', 'Stagger spread', 0.6, 0, 0.95), f('soft', 'Softness', 0.2, 0, 1), sd()],
    `float r_tris(vec2 uv,float p,float cols,float rows,float md,float sp,float soft,float sd){
  vec2 g=vec2(cols,rows); vec2 id=floor(uv*g); vec2 l=fract(uv*g); float t=step(1.,l.x+l.y);
  vec2 hid=id*2.+vec2(t,t*3.); float del=mix(cdel(id,g,md,sd),h21(hid+sd*5.3),.35);
  float lp=clp(p,del,sp);
  return smoothstep(0.,max(soft,.001),lp);
}`),

  // ------------------------------------------------------------------ fragmentation
  M('d_triangles', 'distort', 'Fragmentation', 'Triangle scatter', 'Every grid cell is split into two triangles that tumble away on their own schedule. Pair with the Triangles mask using the same grid, order and seed.', ['cells'],
    [f('cols', 'Columns', 12, 2, 60, 1), f('rows', 'Rows', 7, 2, 40, 1), s('md', 'Order', 0, CELL_MODES), f('sp', 'Stagger spread', 0.6, 0, 0.95), f('dist', 'Scatter distance', 0.5, 0, 2), f('rotd', 'Tumble', 90, 0, 360, 1, { u: '°' }), f('gr', 'Gravity', 0.3, -1, 2), sd()],
    `vec2 d_triangles(vec2 uv,float p,float a,float cols,float rows,float md,float sp,float dist,float rotd,float gr,float sd){
  vec2 g=vec2(cols,rows); vec2 id=floor(uv*g); vec2 l=fract(uv*g); float t=step(1.,l.x+l.y);
  vec2 c=(id+mix(vec2(.3333333),vec2(.6666667),t))/g; vec2 hid=id*2.+vec2(t,t*3.);
  float del=mix(cdel(id,g,md,sd),h21(hid+sd*5.3),.35); float lp=clp(p,del,sp); float k=lp*lp*(3.-2.*lp);
  vec2 rnd=h22(hid+sd*3.7)-.5; vec2 dv=normalize(rnd+uDir*.35+vec2(1e-4));
  vec2 offA=(dv*dist*(.6+h21(hid+sd))+vec2(0.,-gr*lp))*k; float an=radians(rotd)*rnd.x*2.*k;
  vec2 lq=(uv-c)*vec2(uAsp,1.)-offA; vec2 pos=c+unasp(rot2(lq,-an));
  return (pos-uv)*a;
}`),
  M('d_shards', 'distort', 'Fragmentation', 'Shard scatter', 'Irregular Voronoi shards break loose and tumble away. Pair with the Cellular reveal (mode "Cell by cell") using the same scale, irregularity and seed.', ['noise'],
    [f('sc', 'Shard scale', 6, 1, 30, 0.5), f('jit', 'Irregularity', 1, 0, 1), f('sp', 'Stagger spread', 0.6, 0, 0.95), f('dist', 'Scatter distance', 0.5, 0, 2), f('rotd', 'Tumble', 90, 0, 360, 1, { u: '°' }), f('gr', 'Gravity', 0.3, -1, 2), sd()],
    `vec4 sh_vor(vec2 p,float jit){
  vec2 i=floor(p),f=fract(p); float d1=8.; vec2 id=vec2(0.); vec2 cp=vec2(0.);
  for(int y=-1;y<=1;y++){ for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y)); vec2 o=mix(vec2(.5),h22(i+g),jit); vec2 r=g+o-f; float d=dot(r,r);
    if(d<d1){ d1=d; id=i+g; cp=i+g+o; }
  } }
  return vec4(id,cp);
}
vec2 d_shards(vec2 uv,float p,float a,float sc,float jit,float sp,float dist,float rotd,float gr,float sd){
  float off=(uSeed+sd)*3.3; vec4 v=sh_vor(asp(uv)*sc+off,jit); vec2 id=v.xy; vec2 cc=(v.zw-off)/sc;
  float del=h21(id); float lp=clamp((p-del*sp)/max(1.-sp,.001),0.,1.); float k=lp*lp*(3.-2.*lp);
  vec2 rnd=h22(id+sd*3.7)-.5; vec2 dv=normalize(rnd+uDir*.35+vec2(1e-4));
  vec2 offA=(dv*dist*(.6+h21(id+sd))+vec2(0.,-gr*lp))*k; float an=radians(rotd)*rnd.x*2.*k;
  vec2 lq=asp(uv)-cc-offA; vec2 pos=.5+unasp(cc+rot2(lq,-an));
  return (pos-uv)*a;
}`),

  // ------------------------------------------------------------------ motion fields
  M('d_advect', 'distort', 'Distortion', 'Field advection', 'Pushes every pixel through a motion field several times, so the picture smears and swirls along the field instead of just shifting once.', ['noise', 'fields'],
    [s('ft', 'Field', 6, ADVECT_FIELDS), pt('c', 'Origin'), f('amt', 'Amount', 0.12, 0, 0.6, 0.001), f('steps', 'Steps', 4, 1, 6, 1), f('sc', 'Scale', 3, 0.3, 14, 0.1), f('spd', 'Evolution speed', 0.6, 0, 3, 0.05), f('g', 'Detail', 0.55, 0.2, 0.9), b('fol', 'Reverse on Previous', 1)],
    `vec2 d_advect(vec2 uv,float p,float a,float ft,vec2 c,float amt,float steps,float sc,float spd,float g,float fol){
  float n=max(floor(steps+.5),1.); vec2 pos=uv; float st=amt*a*mix(1.,uDS,fol)/n;
  for(int i=0;i<6;i++){ if(float(i)>=n) break; pos+=unasp(fld(ft,pos,c,sc,p*spd*2.,g))*st; }
  return pos-uv;
}`),
  M('d_polar', 'distort', 'Distortion', 'Polar warp', 'Wraps the picture around a point (little planet) or pulls it into a tunnel; blend it in and out with the strength envelope.', [],
    [s('md', 'Mode', 0, [[0, 'Planet (wrap)'], [1, 'Tunnel']]), pt('c', 'Center'), f('amt', 'Amount', 1, 0, 1), f('zoom', 'Zoom', 1, 0.3, 3), f('spin', 'Spin over time', 0.25, -2, 2), f('rep', 'Repeats around', 1, 1, 4, 1)],
    `vec2 d_polar(vec2 uv,float p,float a,float md,vec2 c,float amt,float zoom,float spin,float rep){
  vec2 q=(uv-c)*vec2(uAsp,1.); float r=max(length(q),.015); float an=atan(q.y,q.x)/TAU+.5+p*spin; vec2 src;
  if(md<.5) src=vec2(fract(an*floor(rep+.5)),clamp(r*zoom*1.4,0.,1.5));
  else src=vec2(fract(an*floor(rep+.5)),fract(.5/(r*zoom+.2)+p*spin*2.));
  return (src-uv)*clamp(amt*a,-1.,1.);
}`),
];

export const STUDIO2_MODULES = Object.fromEntries(STUDIO2_MODULE_LIST.map((m) => [m.id, m]));
