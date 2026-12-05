/*
 * MotionForge Studio effect modules, part 3: the Pro engines.
 *
 * Additive, same contract as ../transitions/modules.js (read its header). Nothing here changes an existing effect id or its
 * output: the modules are merged into the one registry the kit, the carousel runtime and exports already read.
 *
 * Besides the five original kinds this file uses one new kind that the kit understands:
 *   chan   void id(vec2 uv, float p, float a, ...params, inout vec2 r, inout vec2 g, inout vec2 b)
 *          adds an independent sampling offset per colour channel (so R, G and B can each move in their own direction)
 *
 * Extra module fields (editor only, never exported):
 *   perf   'light' | 'medium' | 'heavy'  rough cost class, shown beside the effect; heavy ones lean on noise octaves or many taps
 * Extra parameter fields (editor only):
 *   when   [key, 'in', [values]] | [key, '<' | '>' | '=', number]   show this control only while parameter `key` matches
 *
 * GLSL ES 1.00 only: constant loop bounds, no `%`, ascending smoothstep edges. Reveals reach exactly 0 at p = 0 and 1 at p = 1;
 * distortions, blurs, channel offsets and colour effects are exactly neutral at strength 0. Fractal octaves are capped by the
 * quality level, so heavy effects get cheaper on phones without any change to their settings.
 */

const f = (k, label, def, min, max, step = 0.01, x = {}) => ({ k, t: 'f', label, def, min, max, step, ...x });
const b = (k, label, def, x = {}) => ({ k, t: 'b', label, def: def ? 1 : 0, ...x });
const s = (k, label, def, opts, x = {}) => ({ k, t: 's', label, def, opts, ...x });
const pt = (k, label, def = [0.5, 0.5], x = {}) => ({ k, t: 'pt', label, def, min: -0.5, max: 1.5, ...x });
const c = (k, label, def, x = {}) => ({ k, t: 'c', label, def, ...x });
const ang = (k, label, def, x = {}) => f(k, label, def, -360, 360, 1, { u: '°', ...x });
const sd = (k = 'sd', label = 'Seed', def = 1) => f(k, label, def, 0, 999, 1, { adv: true });
const M = (id, kind, cat, name, desc, deps, p, glsl, perf = 'medium') => ({ id, kind, cat, name, desc, deps, p, glsl, perf });

const NOISE_T = [[0, 'Value'], [1, 'Gradient (Perlin)'], [2, 'Simplex']];
const FRACTAL = [[0, 'Smooth'], [1, 'Ridged'], [2, 'Billow']];
const CELL_MODES = [[0, 'Random'], [1, 'Radial'], [2, 'Along travel'], [3, 'Diagonal'], [4, 'Radial + random']];
const MF_TYPES = [[0, 'Directional'], [1, 'Radial'], [2, 'Circular'], [3, 'Vortex'], [4, 'Spiral'], [5, 'Attraction'], [6, 'Repulsion'], [7, 'Curl noise'], [8, 'Turbulence'], [9, 'Wave']];
const DM_SRC = [[0, 'Noise'], [1, 'Fractal noise'], [2, 'Ridged noise'], [3, 'Voronoi cells'], [4, 'Voronoi edges'], [5, 'Waves'], [6, 'Linear gradient'], [7, 'Radial gradient'], [8, 'Checker'], [9, 'Outgoing picture'], [10, 'Incoming picture']];
// shared "local region" snippet: radius 3 means everywhere, anything smaller fades out with distance from the centre
const REGION = (c, rad, fo) => `mix(pow(max(0.,1.-length((uv-${c})*vec2(uAsp,1.))/max(${rad},.01)),${fo}),1.,step(2.95,${rad}))`;

export const STUDIO3_MODULE_LIST = [
  // ================================================================== distortion engines
  M('d_xy', 'distort', 'Distortion', 'Directional displace', 'Independent horizontal and vertical displacement. Each axis has its own amount, frequency and phase; waveforms can be stacked into several harmonics, skewed, rotated and confined to a region whose centre can orbit.', ['noise', 'noise2'],
    [s('wv', 'Waveform', 0, [[0, 'Sine'], [1, 'Triangle'], [2, 'Noise'], [3, 'Stepped']]), f('ax', 'Horizontal amount', 0.03, 0, 0.3, 0.001), f('ay', 'Vertical amount', 0.015, 0, 0.3, 0.001), f('fx', 'Horizontal frequency', 5, 0.5, 40, 0.1), f('fy', 'Vertical frequency', 3, 0.5, 40, 0.1),
      f('spd', 'Time evolution', 1, -4, 4, 0.05), f('oct', 'Harmonics', 2, 1, 4, 1, { adv: true }), f('asym', 'Asymmetry', 0, -1, 1, 0.01, { adv: true }), ang('ang', 'Axis rotation', 0, { adv: true }), ang('phx', 'Horizontal phase', 0, { adv: true }), ang('phy', 'Vertical phase', 0, { adv: true }),
      pt('c', 'Region centre', [0.5, 0.5], { adv: true }), f('rad', 'Region radius (3 = everywhere)', 3, 0.1, 3, 0.05, { adv: true }), f('fo', 'Region falloff', 1.5, 0.2, 6, 0.05, { adv: true, when: ['rad', '<', 2.95] }), f('drift', 'Centre orbit', 0, 0, 0.5, 0.01, { adv: true }), sd()],
    `float xy_w(float k,float x,float t,float oct,float asym){
  float s=0.,a=1.,n=0.;
  for(int i=0;i<4;i++){
    if(float(i)>=oct) break;
    float v;
    if(k<.5) v=sin(x);
    else if(k<1.5) v=abs(fract(x/TAU+.25)*4.-2.)-1.;
    else if(k<2.5) v=gn(vec2(x/TAU*2.,t+float(i)*3.7))*2.-1.;
    else v=floor(sin(x)*3.+.5)/3.;
    s+=a*v; n+=a; x=x*2.03+1.3; a*=.5;
  }
  s/=max(n,1e-4);
  return s*(1.+asym*sign(s));
}
vec2 d_xy(vec2 uv,float p,float a,float wv,float ax,float ay,float fx,float fy,float spd,float oct,float asym,float ang,float phx,float phy,vec2 c,float rad,float fo,float drift,float sd){
  vec2 cc=c+vec2(cos(p*TAU+sd),sin(p*TAU*1.3+sd))*drift;
  float w=${REGION('cc', 'rad', 'fo')};
  vec2 r=rot2(asp(uv),radians(ang)); float t=p*spd*TAU+uSeed+sd;
  float dx=xy_w(wv,r.y*fx*TAU+radians(phx)+t,p*spd+sd,oct,asym);
  float dy=xy_w(wv,r.x*fy*TAU+radians(phy)-t,p*spd+sd+9.,oct,asym);
  return unasp(rot2(vec2(dx*ax,dy*ay),-radians(ang)))*a*w;
}`, 'medium'),

  M('d_turb', 'distort', 'Distortion', 'Turbulence warp', 'Fractal noise warp with full control of the noise: type, octaves, persistence and lacunarity, a flow direction, a blend from plain warp to divergence-free curl, edge sensitivity and a local region.', ['noise', 'noise2'],
    [s('nt', 'Noise type', 1, NOISE_T), s('md', 'Fractal', 0, FRACTAL), f('amp', 'Amount', 0.06, 0, 0.4, 0.001), f('sc', 'Scale', 2.5, 0.3, 14, 0.1), f('curl', 'Curl blend', 0.4, 0, 1), f('evo', 'Time evolution', 0.6, 0, 3, 0.05),
      f('oct', 'Octaves', 3, 1, 6, 1, { adv: true }), f('pers', 'Persistence', 0.5, 0.2, 0.9, 0.01, { adv: true }), f('lac', 'Lacunarity', 2, 1.3, 3.2, 0.05, { adv: true }), ang('fl', 'Flow direction', 0, { adv: true }), f('fs', 'Flow speed', 0.4, 0, 3, 0.05, { adv: true }),
      f('asym', 'Stretch (horizontal / vertical)', 0, -1, 1, 0.01, { adv: true }), f('edge', 'Edge sensitivity', 0, 0, 1, 0.01, { adv: true }), pt('c', 'Region centre', [0.5, 0.5], { adv: true }), f('rad', 'Region radius (3 = everywhere)', 3, 0.1, 3, 0.05, { adv: true }), f('fo', 'Region falloff', 1.5, 0.2, 6, 0.05, { adv: true }), sd()],
    `vec2 d_turb(vec2 uv,float p,float a,float nt,float md,float amp,float sc,float curl,float evo,float oct,float pers,float lac,float fl,float fs,float asym,float edge,vec2 c,float rad,float fo,float sd){
  vec2 q=asp(uv); float t=p*evo*2.;
  vec2 flow=vec2(cos(radians(fl)),sin(radians(fl)))*p*fs*2.;
  vec2 pp=(q-flow)*sc*vec2(1.+asym*.7,1.-asym*.7)+(uSeed+sd)*2.9+vec2(t,-t*.7);
  vec2 d=vec2(0.);
  if(curl<.999) d+=(fbx2(pp,oct,pers,lac,nt,md)-.5)*2.*(1.-curl);
  if(curl>.001) d+=curlx(pp,oct,pers,lac,nt)*curl;
  float ed=1.;
  if(edge>.001){
    vec3 W=vec3(.299,.587,.114); float e=.004; float l0=dot(tap(uTA,uCA,uv).rgb,W);
    float g=length(vec2(dot(tap(uTA,uCA,uv+vec2(e,0.)).rgb,W)-l0,dot(tap(uTA,uCA,uv+vec2(0.,e)).rgb,W)-l0))/e*.02;
    ed=mix(1.,clamp(g*6.,0.,1.),edge);
  }
  float w=${REGION('c', 'rad', 'fo')};
  return unasp(d*amp*a*ed*w);
}`, 'heavy'),

  M('d_vortex', 'distort', 'Distortion', 'Vortex / twist', 'Twists the picture around a centre that can orbit. Choose the falloff profile, add an inward or outward pull, spin it over time and squash the vortex into an ellipse.', [],
    [pt('c', 'Centre'), f('ang', 'Twist', 240, -1080, 1080, 1, { u: '°' }), f('rad', 'Radius', 0.7, 0.1, 2, 0.01), f('pull', 'Pull (+ in / − out)', 0, -1, 1, 0.01), s('sh', 'Falloff profile', 0, [[0, 'Smooth'], [1, 'Linear'], [2, 'Gaussian'], [3, 'Rim']]),
      f('fo', 'Falloff', 1.5, 0.2, 5, 0.05, { adv: true }), f('spin', 'Spin over time', 0, -3, 3, 0.05, { adv: true }), f('orb', 'Centre orbit', 0, 0, 0.5, 0.01, { adv: true }), f('asym', 'Ellipse', 0, -1, 1, 0.01, { adv: true }), b('fol', 'Reverse on Previous', 1)],
    `vec2 d_vortex(vec2 uv,float p,float a,vec2 c,float ang,float rad,float pull,float sh,float fo,float spin,float orb,float asym,float fol){
  vec2 cc=c+vec2(cos(p*TAU*.5),sin(p*TAU*.5))*orb;
  vec2 q=(uv-cc)*vec2(uAsp,1.);
  float r=length(q*vec2(1.+asym*.6,1.-asym*.6))/max(rad,.01); float w;
  if(sh<.5) w=pow(max(0.,1.-r),fo);
  else if(sh<1.5) w=max(0.,1.-r);
  else if(sh<2.5) w=exp(-r*r*fo*1.5);
  else w=smoothstep(0.,1.,r)*pow(max(0.,1.-r*.5),fo);
  float an=(radians(ang)+p*spin*TAU)*w*a*mix(1.,uDS,fol);
  return unasp(rot2(q,an)*(1.-pull*w*a*.5)-q);
}`, 'light'),

  M('d_mfield', 'distort', 'Distortion', 'Motion field (placed)', 'One positioned motion field: directional, radial, circular, vortex, spiral, attraction, repulsion, curl, turbulence or wave. It has a position, radius, falloff, influence and rotation, and can orbit or spin. Stack several layers to combine fields.', ['noise', 'noise2', 'fields2'],
    [s('ft', 'Field', 3, MF_TYPES), pt('c', 'Position'), f('amp', 'Strength', 0.1, 0, 0.5, 0.001), f('rad', 'Radius', 0.6, 0.05, 3, 0.01), f('fo', 'Falloff', 1.5, 0.2, 6, 0.05), f('infl', 'Influence (0 local · 1 global)', 0, 0, 1, 0.01),
      ang('ang', 'Direction', 0, { adv: true }), f('frq', 'Frequency', 3, 0.3, 14, 0.1, { adv: true }), ang('rot', 'Rotation', 0, { adv: true }), f('spin', 'Spin over time', 0, -3, 3, 0.05, { adv: true }), f('orb', 'Position orbit', 0, 0, 0.5, 0.01, { adv: true }), f('evo', 'Evolution speed', 0.6, 0, 3, 0.05, { adv: true }), f('oct', 'Noise octaves', 2, 1, 4, 1, { adv: true }), b('fol', 'Reverse on Previous', 1), sd()],
    `vec2 d_mfield(vec2 uv,float p,float a,float ft,vec2 c,float amp,float rad,float fo,float infl,float ang,float frq,float rot,float spin,float orb,float evo,float oct,float fol,float sd){
  vec2 cc=c+vec2(cos(p*TAU+sd),sin(p*TAU*.7+sd))*orb; vec2 q=(uv-cc)*vec2(uAsp,1.);
  float R=radians(rot)+p*spin*TAU;
  vec2 v=rot2(mfld(ft,rot2(q,-R),rad,frq,radians(ang),p*evo*2.+uSeed+sd,oct),R);
  float w=mix(pow(max(0.,1.-length(q)/max(rad,.01)),fo),1.,infl);
  return unasp(v*amp*a*w*mix(1.,uDS,fol));
}`, 'medium'),

  M('d_liquid', 'distort', 'Fluid', 'Liquid', 'A fluid engine: pixels are carried through a curl-noise velocity field in several steps with travelling surface waves on top. Viscosity smooths the motion, surface tension stops it tearing, persistence widens how long it flows.', ['noise', 'noise2'],
    [f('amp', 'Deformation', 0.12, 0, 0.5, 0.001), f('vel', 'Flow velocity', 1, 0, 3, 0.05), f('dens', 'Distortion density', 2.4, 0.4, 10, 0.1), f('visc', 'Viscosity', 0.45, 0, 1, 0.01), f('turb', 'Turbulence', 0.5, 0, 2, 0.01), f('tens', 'Surface tension', 0.3, 0, 1, 0.01),
      f('wamp', 'Wave amplitude', 0.25, 0, 1, 0.01), f('wfreq', 'Wave frequency', 7, 1, 30, 0.5), ang('fl', 'Flow direction', 0, { adv: true }), f('curl', 'Curl strength', 1, 0, 2, 0.01, { adv: true }), f('pers', 'Fluid persistence', 0.5, 0, 1, 0.01, { adv: true }), f('st', 'Flow steps', 2, 1, 4, 1, { adv: true }),
      pt('c', 'Interaction centre', [0.5, 0.5], { adv: true }), f('rad', 'Interaction radius (3 = everywhere)', 3, 0.1, 3, 0.05, { adv: true }), f('fo', 'Flow falloff', 1.5, 0.2, 6, 0.05, { adv: true }), sd()],
    `vec2 lq_vel(vec2 q,float t,float dens,float visc,float turb,float curl,float tens,float wamp,float wfreq,vec2 fd,float sd){
  float oct=mix(float(Q_OCT),1.5,visc); float pers=mix(.55,.3,visc);
  vec2 pp=q*dens+fd*t+(uSeed+sd)*3.1;
  vec2 cv=curlx(pp+vec2(0.,t*.4),oct,pers,2.,1.);
  vec2 ww=fbx2(pp*.7+cv*.35*turb+vec2(1.7,9.2),oct,pers,2.,1.,0.)-.5;
  vec2 v=cv*curl+ww*2.*(.4+turb*.6)+fd*.3;
  float wv=sin(dot(q,perp(fd))*wfreq*TAU-t*TAU*.6+ww.x*3.)*wamp;
  v+=fd*wv*.5+perp(fd)*wv*.3;
  return v/(1.+tens*length(v)*1.5);
}
vec2 d_liquid(vec2 uv,float p,float a,float amp,float vel,float dens,float visc,float turb,float tens,float wamp,float wfreq,float fl,float curl,float pers,float st,vec2 c,float rad,float fo,float sd){
  vec2 fd=rot2(uDir,radians(fl)); float t=p*vel*2.;
  float life=pow(max(sin(PI*clamp(p,0.,1.)),0.),mix(1.,.15,pers));
  float w=${REGION('c', 'rad', 'fo')};
  float k=amp*a*life*w/max(st,1.);
  vec2 q0=asp(uv); vec2 q=q0;
  for(int i=0;i<4;i++){ if(float(i)>=st) break; q+=lq_vel(q,t,dens,visc,turb,curl,tens,wamp,wfreq,fd,sd)*k; }
  return unasp(q-q0);
}`, 'heavy'),

  M('d_barrel', 'distort', 'Distortion', 'Lens distortion', 'Barrel and pincushion lens distortion with a second-order term for strongly curved lenses.', [],
    [pt('c', 'Centre'), f('k1', 'Barrel (+) / pincushion (−)', 0.5, -1.5, 1.5, 0.01), f('k2', 'Edge curvature', 0, -1.5, 1.5, 0.01, { adv: true }), f('zoom', 'Lens radius', 1, 0.3, 3, 0.01, { adv: true }), b('fol', 'Reverse on Previous', 0)],
    `vec2 d_barrel(vec2 uv,float p,float a,vec2 c,float k1,float k2,float zoom,float fol){
  vec2 q=(uv-c)*vec2(uAsp,1.); vec2 z=q/max(zoom,.1); float r2=dot(z,z);
  float k=1.+(k1*r2+k2*r2*r2)*a*mix(1.,uDS,fol);
  return unasp(q*k-q);
}`, 'light'),

  M('d_pan', 'distort', 'Camera', 'Pan / slide', 'Slides the whole picture along the travel direction, with optional overshoot. Use it on the outgoing picture (and mirrored on the incoming one) for whip pans.', [],
    [f('dist', 'Distance', 1, 0, 3, 0.01), ang('ang', 'Angle offset', 0), f('os', 'Overshoot', 0, 0, 1, 0.01)],
    `vec2 d_pan(vec2 uv,float p,float a,float dist,float ang,float os){
  float k=p+os*.12*sin(p*TAU);
  return unasp(rot2(uDir,radians(ang))*dist*k)*a;
}`, 'light'),

  M('d_dmap', 'distort', 'Displacement', 'Displacement map', 'Pushes pixels by a procedural or image-based map. Combine two sources, choose how the map becomes X / Y movement, and set amount, scale, rotation, contrast, offset, inversion and animation per axis.', ['noise', 'noise2'],
    [s('s1', 'Source A', 0, DM_SRC), s('s2', 'Source B', 3, DM_SRC, { when: ['cmb', '>', 0] }), s('cmb', 'Combine', 0, [[0, 'Source A only'], [1, 'Average'], [2, 'Multiply'], [3, 'Maximum'], [4, 'Difference'], [5, 'Minimum']]),
      s('cm', 'Map to movement', 1, [[0, 'Same value on X and Y'], [1, 'Separate X and Y'], [2, 'Gradient (refraction)'], [3, 'Value as angle']]),
      f('ax', 'X amount', 0.06, 0, 0.4, 0.001), f('ay', 'Y amount', 0.06, 0, 0.4, 0.001), f('sc', 'Scale / frequency', 4, 0.3, 40, 0.1), ang('rt', 'Rotation', 0), f('con', 'Contrast', 1, 0.2, 4, 0.05), f('off', 'Offset', 0, -0.5, 0.5, 0.01),
      b('invx', 'Invert X', 0, { adv: true }), b('invy', 'Invert Y', 0, { adv: true }), f('evo', 'Animation speed', 0.6, 0, 4, 0.05, { adv: true }), sd()],
    `float dm_src(float k,vec2 q,vec2 tv,vec2 uv){
  if(k<.5) return gn(q+tv);
  if(k<1.5) return fbx(q+tv,3.,.5,2.,1.,0.);
  if(k<2.5) return fbx(q+tv,3.,.5,2.,1.,1.);
  if(k<3.5) return vor(q+tv*.3,1.).z;
  if(k<4.5){ vec3 v=vor(q+tv*.3,1.); return clamp(1.-(v.y-v.x)*3.,0.,1.); }
  if(k<5.5) return .5+.5*sin(q.x*PI+tv.x*TAU);
  if(k<6.5) return dirT(uv);
  if(k<7.5) return clamp(length((uv-.5)*vec2(uAsp,1.))*1.6,0.,1.);
  if(k<8.5) return mod(floor(q.x)+floor(q.y),2.);
  if(k<9.5) return dot(tap(uTA,uCA,uv).rgb,vec3(.299,.587,.114));
  return dot(tap(uTB,uCB,uv).rgb,vec3(.299,.587,.114));
}
float dm_val(float s1,float s2,float cmb,vec2 q,vec2 tv,vec2 uv,float con,float off){
  float v=dm_src(s1,q,tv,uv);
  if(cmb>.5){
    float w=dm_src(s2,q*1.7+vec2(11.3,4.1),tv,uv);
    if(cmb<1.5) v=(v+w)*.5; else if(cmb<2.5) v=v*w*1.6; else if(cmb<3.5) v=max(v,w); else if(cmb<4.5) v=v-w+.5; else v=min(v,w);
  }
  return clamp((v-.5)*con+.5+off,0.,1.);
}
vec2 d_dmap(vec2 uv,float p,float a,float s1,float s2,float cmb,float cm,float ax,float ay,float sc,float rt,float con,float off,float invx,float invy,float evo,float sd){
  vec2 q=rot2(asp(uv),radians(rt))*sc+(uSeed+sd)*2.1; vec2 tv=vec2(p*evo,-p*evo*.6);
  float v0=dm_val(s1,s2,cmb,q,tv,uv,con,off); vec2 d;
  if(cm<.5) d=vec2(v0-.5);
  else if(cm<1.5) d=vec2(v0,dm_val(s1,s2,cmb,q+vec2(31.7,17.3),tv,uv,con,off))-.5;
  else if(cm<2.5){ float e=.03; d=clamp(vec2(dm_val(s1,s2,cmb,q+vec2(e,0.),tv,uv,con,off)-v0,dm_val(s1,s2,cmb,q+vec2(0.,e),tv,uv,con,off)-v0)/e*.25,-1.,1.); }
  else { float an=v0*TAU; d=vec2(cos(an),sin(an))*.5; }
  d*=vec2(ax*(1.-2.*invx),ay*(1.-2.*invy))*2.;
  return unasp(d)*a;
}`, 'heavy'),

  // ================================================================== fragmentation + particles
  M('d_tiles', 'distort', 'Fragmentation', 'Moving tiles', 'Every grid tile rotates, flips or slides on its own schedule. Pair it with a Cells or Checker mask that uses the same grid, order and seed.', ['cells'],
    [f('cols', 'Columns', 10, 2, 60, 1), f('rows', 'Rows', 6, 2, 40, 1), s('md', 'Order', 0, CELL_MODES), f('sp', 'Stagger spread', 0.6, 0, 0.95), s('mode', 'Motion', 0, [[0, 'Rotate'], [1, 'Flip'], [2, 'Slide']]), f('rot', 'Rotation', 120, 0, 360, 1, { u: '°', when: ['mode', 'in', [0]] }),
      f('sc', 'Shrink', 0.35, 0, 0.8, 0.01), f('sl', 'Slide distance', 0.4, 0, 2, 0.01, { when: ['mode', 'in', [2]] }), sd()],
    `vec2 d_tiles(vec2 uv,float p,float a,float cols,float rows,float md,float sp,float mode,float rot,float sc,float sl,float sd){
  vec2 g=vec2(cols,rows); vec2 id=floor(uv*g); vec2 c=(id+.5)/g;
  float del=cdel(id,g,md,sd); float lp=clp(p,del,sp); float k=lp*lp*(3.-2.*lp); float bell=sin(k*PI);
  float sg=h21(id+sd*5.1)<.5?1.:-1.; vec2 lq=(uv-c)*vec2(uAsp,1.);
  if(mode<.5) lq=rot2(lq,-radians(rot)*k*sg)/max(1.-sc*bell,.15);
  else if(mode<1.5){ float cx=cos(PI*k); lq.x/=max(abs(cx),.06); lq.x*=sign(cx+1e-4); lq/=max(1.-sc*bell*.5,.2); }
  else lq-=uDir*sl*k*(.5+h21(id+sd));
  return (c+unasp(lq)-uv)*a;
}`, 'light'),

  M('d_block', 'distort', 'Digital', 'Block displacement', 'Blocks jump by quantised motion vectors in stepped bursts, like a corrupted video stream. Align the vectors with the travel direction for a smeared datamosh look.', [],
    [f('bs', 'Block size', 32, 4, 200, 1, { u: 'px' }), f('amt', 'Displacement', 0.1, 0, 0.5, 0.001), f('steps', 'Steps', 12, 2, 40, 1), f('den', 'Density', 0.5, 0, 1, 0.01), f('smear', 'Align with travel', 0.3, 0, 1, 0.01), sd()],
    `vec2 d_block(vec2 uv,float p,float a,float bs,float amt,float steps,float den,float smear,float sd){
  float tt=floor(p*steps)+(uSeed+sd)*5.; vec2 id=floor(uv*uRes/max(bs,1.));
  float on=step(1.-den,h21(id+tt*7.31));
  vec2 r=floor((h22(id+tt*3.7)-.5)*7.+.5)/3.;
  r=mix(r,uDir*length(r),smear);
  return unasp(r*amt*on*a);
}`, 'light'),

  M('d_scatter', 'distort', 'Particles', 'Particle scatter', 'Breaks the picture into pixel-sized particles that drift away along the travel direction with their own speed, spread, turbulence and gravity. Pair with a Dissolve or Noise mask so the incoming picture appears behind them.', ['noise', 'cells'],
    [f('px', 'Particle size', 4, 1, 40, 1, { u: 'px' }), f('dist', 'Travel distance', 0.45, 0, 2, 0.01), f('spread', 'Spread', 0.9, 0, 2, 0.01), f('turb', 'Turbulence', 0.3, 0, 1, 0.01), f('gr', 'Gravity', 0.15, -1, 2, 0.01), f('sp', 'Stagger spread', 0.6, 0, 0.95, 0.01), ang('ang', 'Direction offset', 0, { adv: true }), sd()],
    `vec2 d_scatter(vec2 uv,float p,float a,float px,float dist,float spread,float turb,float gr,float sp,float ang,float sd){
  vec2 id=floor(uv*uRes/max(px,1.)); vec2 r=h22(id+(uSeed+sd)*7.1)-.5;
  float dl=mix(h21(id+(uSeed+sd)*3.3),dirT(uv),.5); float lp=clp(p,dl,sp); float k=lp*lp;
  vec2 dir=normalize(rot2(uDir,radians(ang))*.8+r*spread*2.+vec2(1e-4));
  vec2 tw=(vec2(vn(asp(uv)*6.+p*3.+sd),vn(asp(uv)*6.+vec2(7.7,3.1)-p*3.))-.5)*turb;
  vec2 off=(dir*(.4+h21(id+sd))*dist+tw)*k+vec2(0.,-gr)*k*k;
  return -unasp(off)*a;
}`, 'light'),

  // ================================================================== blur
  M('b_aniso', 'blur', 'Optics', 'Anamorphic blur', 'A long horizontal (or angled) streak with an optional soft disc, like an anamorphic lens.', [],
    [f('len', 'Streak length', 0.12, 0, 0.5, 0.001), ang('ang', 'Angle', 0), f('disc', 'Soft disc', 0.004, 0, 0.05, 0.0005)],
    `vec3 b_aniso(vec2 uv,float p,float a,float len,float ang,float disc){ return vec3(unasp(rot2(vec2(1.,0.),radians(ang))*len*a),disc*a); }`, 'medium'),
  M('b_rot', 'blur', 'Optics', 'Rotational blur', 'Spins the picture while blurring, strongest away from the centre.', [],
    [pt('c', 'Centre'), f('amt', 'Amount', 0.12, 0, 0.6, 0.001), f('rad', 'Clear radius', 0.15, 0, 1, 0.01), f('fo', 'Falloff', 1, 0.2, 4, 0.05)],
    `vec3 b_rot(vec2 uv,float p,float a,vec2 c,float amt,float rad,float fo){
  vec2 q=(uv-c)*vec2(uAsp,1.); float w=pow(smoothstep(0.,max(rad+.4,.01),length(q)-rad+.0),fo);
  return vec3(unasp(perp(q))*amt*a*w,0.);
}`, 'medium'),
  M('b_zoomx', 'blur', 'Optics', 'Radial zoom blur', 'Zoom blur with a clear centre and a falloff, so the middle of the frame stays sharp.', [],
    [pt('c', 'Centre'), f('amt', 'Amount', 0.18, 0, 0.8, 0.005), f('inner', 'Sharp radius', 0.1, 0, 1, 0.01), f('fo', 'Falloff', 1, 0.2, 4, 0.05)],
    `vec3 b_zoomx(vec2 uv,float p,float a,vec2 c,float amt,float inner,float fo){
  vec2 q=c-uv; float r=length(q*vec2(uAsp,1.)); float w=pow(smoothstep(inner,inner+.5,r),fo);
  return vec3(q*amt*a*w,0.);
}`, 'medium'),
  M('b_focus', 'blur', 'Optics', 'Focus pull', 'Blur that depends on the distance from a focus point, optionally scaled by how far each pixel\'s brightness is from a chosen depth.', [],
    [pt('fp', 'Focus point'), f('foc', 'Sharp radius', 0.05, 0, 1, 0.01), f('r', 'Max blur', 0.04, 0, 0.15, 0.001), f('fo', 'Falloff', 1, 0.2, 4, 0.05), f('dep', 'Depth influence', 0, 0, 1, 0.01, { adv: true }), f('fdp', 'Focused brightness', 0.5, 0, 1, 0.01, { adv: true, when: ['dep', '>', 0] })],
    `vec3 b_focus(vec2 uv,float p,float a,vec2 fp,float foc,float r,float fo,float dep,float fdp){
  float d=length((uv-fp)*vec2(uAsp,1.)); float cf=pow(smoothstep(foc,foc+.6,d),fo);
  float l=dot(tap(uTA,uCA,uv).rgb,vec3(.299,.587,.114)); float dz=mix(1.,clamp(abs(l-fdp)*2.5,0.,1.),dep);
  return vec3(0.,0.,r*a*cf*dz);
}`, 'medium'),
  M('b_vel', 'blur', 'Optics', 'Velocity blur', 'Blurs along the direction of a motion field, so streaks follow the flow, vortex or explosion instead of one straight line.', ['noise', 'noise2', 'fields2'],
    [s('ft', 'Field', 3, MF_TYPES), pt('c', 'Centre'), f('amt', 'Streak length', 0.12, 0, 0.5, 0.001), f('rad', 'Radius (3 = everywhere)', 3, 0.1, 3, 0.05), f('frq', 'Frequency', 3, 0.3, 14, 0.1, { adv: true }), ang('ang', 'Direction', 0, { adv: true })],
    `vec3 b_vel(vec2 uv,float p,float a,float ft,vec2 c,float amt,float rad,float frq,float ang){
  vec2 q=(uv-c)*vec2(uAsp,1.); vec2 v=mfld(ft,q,rad,frq,radians(ang),p*2.+uSeed,2.);
  float w=mix(max(0.,1.-length(q)/max(rad,.01)),1.,step(2.95,rad));
  return vec3(unasp(v)*amt*a*w,0.);
}`, 'medium'),

  // ================================================================== mask generators
  M('r_pnoise', 'reveal', 'Reveal', 'Procedural noise mask', 'Noise threshold with a choice of Value, Perlin or Simplex noise, smooth, ridged or billow fractals, octaves, persistence, lacunarity, rotation, offset, warp and contrast.', ['noise', 'noise2'],
    [s('nt', 'Noise type', 1, NOISE_T), s('md', 'Fractal', 0, FRACTAL), f('sc', 'Scale', 3, 0.3, 30, 0.1), f('soft', 'Edge softness', 0.16, 0, 0.6), f('bias', 'Directional bias', 0.2, 0, 1), f('con', 'Contrast', 1, 0.3, 4, 0.05),
      f('oct', 'Octaves', 4, 1, 6, 1, { adv: true }), f('pers', 'Persistence', 0.5, 0.2, 0.9, 0.01, { adv: true }), f('lac', 'Lacunarity', 2, 1.3, 3.2, 0.05, { adv: true }), ang('rt', 'Rotation', 0, { adv: true }), pt('ofs', 'Offset', [0.5, 0.5], { adv: true }), f('turb', 'Warp', 0.3, 0, 1, 0.01, { adv: true }), sd()],
    `float r_pnoise(vec2 uv,float p,float nt,float md,float sc,float soft,float bias,float con,float oct,float pers,float lac,float rt,vec2 ofs,float turb,float sd){
  vec2 q=rot2(asp(uv)-(ofs-.5)*vec2(uAsp,1.),radians(rt))*sc+(uSeed+sd)*2.3;
  if(turb>.001) q+=(fbx2(q*.6+3.1,2.,.5,2.,nt,0.)-.5)*turb*4.;
  float f=clamp((fbx(q,oct,pers,lac,nt,md)-.5)*con*1.6+.5,0.,1.);
  f=mix(f,dirT(uv),bias);
  return rv(f,p,soft,.02);
}`, 'heavy'),
  M('r_meta', 'reveal', 'Reveal', 'Metaballs (gooey)', 'Blobs whose fields add up, so they swell and merge with a gooey, organic join. Set the number, size, goo, motion and roughness.', ['noise'],
    [f('cnt', 'Blobs', 5, 2, 8, 1), f('rad', 'Size', 0.35, 0.1, 1.2, 0.01), f('goo', 'Goo (merge sharpness)', 2, 0.6, 6, 0.05), f('soft', 'Edge softness', 0.04, 0, 0.5, 0.005), f('spd', 'Motion', 0.6, 0, 3, 0.05, { adv: true }), f('orb', 'Motion radius', 0.12, 0, 0.5, 0.01, { adv: true }), f('rough', 'Edge roughness', 0.2, 0, 1, 0.01, { adv: true }), sd()],
    `float r_meta(vec2 uv,float p,float cnt,float rad,float goo,float soft,float spd,float orb,float rough,float sd){
  vec2 q=asp(uv); float F=0.;
  for(int i=0;i<8;i++){
    if(float(i)>=cnt) break;
    float fi=float(i); vec2 h=h22(vec2(fi*1.7,(uSeed+sd)*3.+1.));
    vec2 c=(h-.5)*vec2(uAsp,1.)*.9+vec2(cos(p*spd*TAU+fi*2.1),sin(p*spd*TAU*1.3+fi*1.7))*orb;
    float r=rad*(.6+.8*h21(vec2(fi,uSeed+sd+4.)));
    F+=pow(r/(length(q-c)+.03),goo);
  }
  F*=1.+(vn(q*5.+sd)-.5)*rough;
  return rv(pow(1./(1.+F),.4),p,soft,.02);
}`, 'medium'),
  M('r_checker', 'reveal', 'Reveal', 'Checkerboard', 'A checkerboard whose two colours (or every tile) switch on their own schedule: blocks, growing squares or a wipe inside each tile.', ['cells'],
    [f('cols', 'Columns', 8, 2, 60, 1), f('rows', 'Rows', 5, 2, 40, 1), s('md', 'Order', 0, [[0, 'Two phases'], [1, 'Phases + diagonal wave'], [2, 'Random'], [3, 'Phases + radial']]), s('shp', 'Tile reveal', 0, [[0, 'Block'], [1, 'Growing square'], [2, 'Wipe inside tile']]),
      f('sp', 'Stagger spread', 0.5, 0, 0.95), f('soft', 'Softness', 0.12, 0, 1), ang('rt', 'Grid rotation', 0, { adv: true }), sd()],
    `float r_checker(vec2 uv,float p,float cols,float rows,float md,float shp,float sp,float soft,float rt,float sd){
  vec2 q=rot2(asp(uv),radians(rt))/vec2(uAsp,1.)+.5; vec2 g=vec2(cols,rows); vec2 id=floor(q*g); vec2 l=fract(q*g);
  float par=mod(id.x+id.y,2.); float del;
  if(md<.5) del=par; else if(md<1.5) del=par*.5+clamp((id.x+id.y)/(cols+rows),0.,1.)*.5; else if(md<2.5) del=h21(id+sd*7.1); else del=mix(par,cdel(id,g,1.,sd),.5);
  float lp=clp(p,del,sp);
  if(shp<.5) return smoothstep(0.,max(soft,.001),lp);
  if(shp<1.5){ float d=max(abs(l.x-.5),abs(l.y-.5))*2.; return clamp((lp*(1.+soft)-d)/max(soft,.001),0.,1.); }
  return rv(dot(l-.5,uDir)*.5+.5,lp,soft,0.);
}`, 'light'),
  M('r_channel', 'reveal', 'Reveal', 'Channel matte', 'Uses a colour channel of the pictures as the mask: red, green, blue, saturation, hue, darkest or brightest channel.', [],
    [s('src', 'Read from', 2, [[0, 'Outgoing'], [1, 'Incoming'], [2, 'Both']]), s('ch', 'Channel', 0, [[0, 'Red'], [1, 'Green'], [2, 'Blue'], [3, 'Saturation'], [4, 'Hue'], [5, 'Darkest channel'], [6, 'Brightest channel']]), f('con', 'Contrast', 1, 0.2, 4, 0.05), f('bias', 'Directional bias', 0, 0, 1), f('soft', 'Softness', 0.12, 0, 0.6)],
    `float rc_hue(vec3 c){
  vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));
  float d=q.x-min(q.w,q.y); return abs(q.z+(q.w-q.y)/(6.*d+1e-10));
}
float rc_ch(vec3 c,float k){
  float mx=max(c.r,max(c.g,c.b)); float mn=min(c.r,min(c.g,c.b));
  if(k<.5) return c.r; if(k<1.5) return c.g; if(k<2.5) return c.b;
  if(k<3.5) return mx>1e-4?(mx-mn)/mx:0.;
  if(k<4.5) return rc_hue(c);
  if(k<5.5) return mn;
  return mx;
}
float r_channel(vec2 uv,float p,float src,float ch,float con,float bias,float soft){
  vec3 a=tap(uTA,uCA,uv).rgb; vec3 b=tap(uTB,uCB,uv).rgb; vec3 sm=src<.5?a:(src<1.5?b:(a+b)*.5);
  float f=clamp((rc_ch(sm,ch)-.5)*con+.5,0.,1.); f=mix(f,dirT(uv),bias);
  return rv(f,p,soft,.02);
}`, 'light'),
  M('r_tear', 'reveal', 'Reveal', 'Paper tear', 'A jagged, fibrous torn edge that travels across the frame. Roughness, tear scale and fibre detail are separate controls.', ['noise', 'noise2'],
    [ang('ang', 'Angle offset', 0), f('rough', 'Roughness', 0.4, 0, 1, 0.01), f('sc', 'Tear scale', 8, 1, 40, 0.5), f('fib', 'Fibre detail', 0.5, 0, 1, 0.01), f('soft', 'Edge softness', 0.01, 0, 0.3, 0.002), sd()],
    `float r_tear(vec2 uv,float p,float ang,float rough,float sc,float fib,float soft,float sd){
  vec2 ax=rot2(uDir,radians(ang)); vec2 q=asp(uv); float ext=abs(ax.x)*uAsp+abs(ax.y);
  float f=dot(q,ax)/ext+.5; float t=dot(q,perp(ax))*sc+(uSeed+sd)*3.1;
  float j=fbx(vec2(t,.5+sd),4.,.55,2.1,1.,0.)-.5; float fb=h21(floor(vec2(t*6.,dot(q,ax)*sc*8.))+sd)-.5;
  f+=j*rough*.7+fb*fib*.04;
  return rv(f,p,soft,rough*.45+fib*.03);
}`, 'medium'),

  // ================================================================== independent channel offsets (new kind)
  M('ch_rgb', 'chan', 'Optics', 'RGB channel displacement', 'Moves the red, green and blue channels independently, each with its own horizontal and vertical offset. Blend toward radial offsets for lens-style chromatic aberration, and add wobble.', ['noise'],
    [f('rx', 'Red X', 0.008, -0.08, 0.08, 0.0005), f('ry', 'Red Y', 0, -0.08, 0.08, 0.0005), f('gx', 'Green X', 0, -0.08, 0.08, 0.0005), f('gy', 'Green Y', 0, -0.08, 0.08, 0.0005), f('bx', 'Blue X', -0.008, -0.08, 0.08, 0.0005), f('by', 'Blue Y', 0, -0.08, 0.08, 0.0005),
      f('rad', 'Radial (lens) blend', 0, 0, 1, 0.01), pt('c', 'Radial centre', [0.5, 0.5], { adv: true, when: ['rad', '>', 0] }), f('wob', 'Wobble', 0, 0, 1, 0.01, { adv: true }), f('spd', 'Wobble speed', 1, 0, 4, 0.05, { adv: true })],
    `void ch_rgb(vec2 uv,float p,float a,float rx,float ry,float gx,float gy,float bx,float by,float rad,vec2 c,float wob,float spd,inout vec2 cR,inout vec2 cG,inout vec2 cB){
  vec2 q=(uv-c)*vec2(uAsp,1.)*2.; float n=1.+(vn(uv*6.+p*spd*3.+uSeed)-.5)*2.*wob;
  vec2 vr=vec2(rx,ry); vec2 vg=vec2(gx,gy); vec2 vb=vec2(bx,by);
  cR+=unasp(mix(vr,q*length(vr),rad))*a*n; cG+=unasp(mix(vg,q*length(vg),rad))*a*n; cB+=unasp(mix(vb,q*length(vb),rad))*a*n;
}`, 'medium'),

  // ================================================================== colour + light
  M('fx_chanmix', 'color', 'Light', 'Channel swap / mix', 'Swaps colour channels, scales each one and switches individual channels off.', [],
    [s('sw', 'Swap', 1, [[0, 'None'], [1, 'Red ↔ Blue'], [2, 'Red ↔ Green'], [3, 'Green ↔ Blue'], [4, 'R→G→B→R'], [5, 'R→B→G→R']]), f('gr', 'Red gain', 1, 0, 2, 0.01), f('gg', 'Green gain', 1, 0, 2, 0.01), f('gb', 'Blue gain', 1, 0, 2, 0.01), b('kr', 'Keep red', 1, { adv: true }), b('kg', 'Keep green', 1, { adv: true }), b('kb', 'Keep blue', 1, { adv: true }), f('amt', 'Amount', 1, 0, 1)],
    `vec3 fx_chanmix(vec3 col,vec2 uv,float p,float a,float m,float sw,float gr,float gg,float gb,float kr,float kg,float kb,float amt){
  vec3 c=col;
  if(sw>.5&&sw<1.5) c=col.bgr; else if(sw>1.5&&sw<2.5) c=col.grb; else if(sw>2.5&&sw<3.5) c=col.rbg; else if(sw>3.5&&sw<4.5) c=col.gbr; else if(sw>4.5) c=col.brg;
  c*=vec3(gr,gg,gb)*vec3(kr,kg,kb);
  return mix(col,c,clamp(amt*a,0.,1.));
}`, 'light'),
  M('fx_selcol', 'color', 'Light', 'Selective colour', 'Picks a hue range and shifts its hue, saturation and brightness without touching the rest of the picture.', [],
    [f('hue', 'Target hue', 30, 0, 360, 1, { u: '°' }), f('rng', 'Range', 40, 5, 180, 1, { u: '°' }), f('soft', 'Range softness', 0.5, 0, 1, 0.01), f('hs', 'Hue shift', 60, -180, 180, 1, { u: '°' }), f('sat', 'Saturation', 0.4, -1, 2, 0.01), f('lum', 'Brightness', 0, -1, 1, 0.01)],
    `vec3 sc_rgb2hsv(vec3 c){
  vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));
  float d=q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);
}
vec3 sc_hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
vec3 fx_selcol(vec3 col,vec2 uv,float p,float a,float m,float hue,float rng,float soft,float hs,float sat,float lum){
  vec3 h=sc_rgb2hsv(col); float d=abs(h.x-hue/360.); d=min(d,1.-d)*360.;
  float w=1.-smoothstep(rng*(1.-soft*.99),rng+.001,d); w*=smoothstep(.05,.25,h.y); float k=w*clamp(a,0.,1.);
  h.x=fract(h.x+hs/360.*k); h.y=clamp(h.y*(1.+sat*k),0.,1.); h.z=clamp(h.z*(1.+lum*k),0.,1.5);
  return sc_hsv2rgb(h);
}`, 'light'),
  M('fx_lgg', 'color', 'Light', 'Split-tone grade', 'Tints the shadows and highlights separately (the tints change hue, not brightness), with a balance point, gamma and contrast.', [],
    [c('sh', 'Shadow tint', '#2b4a8f'), c('hi', 'Highlight tint', '#ffb066'), f('bal', 'Balance', 0, -1, 1, 0.01), f('gam', 'Gamma', 1, 0.4, 2.5, 0.01), f('con', 'Contrast', 0.2, -1, 2, 0.01), f('amt', 'Amount', 1, 0, 1)],
    `vec3 fx_lgg(vec3 col,vec2 uv,float p,float a,float m,vec3 sh,vec3 hi,float bal,float gam,float con,float amt){
  float k=clamp(amt*a,0.,1.); vec3 W=vec3(.299,.587,.114); vec3 c=pow(max(col,vec3(0.)),vec3(1./max(gam,.1)));
  float s=smoothstep(.15+bal*.2,.85+bal*.2,dot(c,W));
  vec3 ts=sh/max(dot(sh,W),.02); vec3 th=hi/max(dot(hi,W),.02);
  c=mix(c,c*ts,(1.-s)*k*.8); c=mix(c,c*th,s*k*.8); c=(c-.5)*(1.+con*k)+.5;
  return mix(col,c,k);
}`, 'light'),
  M('fx_chromnoise', 'color', 'Light', 'Chromatic noise', 'Film-like noise where each colour channel has its own grain.', [],
    [f('amt', 'Amount', 0.22, 0, 0.8, 0.005), f('sz', 'Grain size', 2, 1, 10, 0.5, { u: 'px' }), f('spd', 'Flicker', 1, 0, 4, 0.1), f('sat', 'Colour amount', 1, 0, 1, 0.01)],
    `vec3 fx_chromnoise(vec3 col,vec2 uv,float p,float a,float m,float amt,float sz,float spd,float sat){
  vec2 id=floor(uv*uRes/max(sz,1.))+floor(p*spd*24.)*13.1+uSeed;
  vec3 n=vec3(h21(id),h21(id+17.3),h21(id+41.7))-.5; n=mix(vec3(n.g),n,sat);
  return col+n*amt*a;
}`, 'light'),
  M('fx_burst', 'color', 'Light', 'Energy burst', 'A shock ring with radial rays and a hot core expanding from a point.', [],
    [pt('c', 'Centre'), c('cl', 'Colour', '#9fd8ff'), f('rays', 'Rays', 18, 3, 48, 1), f('gain', 'Intensity', 1, 0, 3, 0.01), f('wd', 'Ring width', 0.06, 0.01, 0.4, 0.005), f('spin', 'Ray spin', 0.5, -3, 3, 0.05, { adv: true })],
    `vec3 fx_burst(vec3 col,vec2 uv,float p,float a,float m,vec2 c,vec3 cl,float rays,float gain,float wd,float spin){
  vec2 q=(uv-c)*vec2(uAsp,1.); float r=length(q); float an=atan(q.y,q.x); float R=p*1.3;
  float ring=exp(-pow((r-R)/max(wd,.005),2.)); float ray=pow(.5+.5*sin(an*floor(rays+.5)+spin*p*TAU+uSeed*3.),3.);
  float core=exp(-r*r*6.)*(1.-p); float fall=exp(-r*1.5);
  return col+cl*(ring*(.35+.65*ray)*fall*1.6+core+ray*exp(-pow((r-R*.7)/(wd*3.),2.))*.4)*gain*a;
}`, 'light'),
  M('fx_laser', 'color', 'Light', 'Laser scan', 'A thin bright line with a soft scan-lined glow that sweeps across the frame, with optional jitter.', [],
    [c('cl', 'Colour', '#ff4d6d'), f('wd', 'Line width', 0.2, 0.02, 1, 0.01), ang('ang', 'Angle offset', 0), f('gain', 'Intensity', 1, 0, 3, 0.01), f('glow', 'Glow spread', 0.08, 0.01, 0.4, 0.005), f('jit', 'Jitter', 0.3, 0, 1, 0.01, { adv: true })],
    `vec3 fx_laser(vec3 col,vec2 uv,float p,float a,float m,vec3 cl,float wd,float ang,float gain,float glow,float jit){
  vec2 ax=rot2(uDir,radians(ang)); vec2 q=asp(uv); float ext=abs(ax.x)*uAsp+abs(ax.y);
  float s=dot(q,ax)/ext+.5; float t=dot(q,perp(ax));
  s+=(h11(floor(t*90.)+floor(p*40.)+uSeed)-.5)*jit*.01+sin(t*18.+p*20.)*jit*.004;
  float d=abs(s-(p*1.2-.1)); float core=exp(-pow(d/max(wd*.12,.0015),2.)); float gl=exp(-d/max(glow,.01))*.55; float scan=.85+.15*sin(t*140.);
  return col+(cl*(core*1.4+gl*scan)+vec3(core)*.25)*gain*a;
}`, 'light'),
  M('fx_neon', 'color', 'Light', 'Neon edge', 'A two-tone neon outline along the boundary between the pictures, with optional flicker and a darkened interior for contrast.', [],
    [c('c1', 'Core colour', '#e8fbff'), c('c2', 'Glow colour', '#ff2bd6'), f('gain', 'Intensity', 1.2, 0, 3, 0.01), f('tight', 'Tightness', 2.5, 0.5, 10, 0.1), f('dark', 'Darken around', 0.3, 0, 1, 0.01), f('flick', 'Flicker', 0.3, 0, 1, 0.01, { adv: true })],
    `vec3 fx_neon(vec3 col,vec2 uv,float p,float a,float m,vec3 c1,vec3 c2,float gain,float tight,float dark,float flick){
  float e=4.*m*(1.-m); float fl=1.-flick*h11(floor(p*40.)+uSeed)*.5; col*=1.-e*dark*a*.7;
  return col+(c1*pow(e,tight*3.)*1.2+c2*pow(e,tight))*gain*fl*a;
}`, 'light'),
  M('fx_arc', 'color', 'Light', 'Electric arcs', 'Crackling bright lines that run along the boundary between the pictures. Scale, sharpness and branching are separate controls.', ['noise', 'noise2'],
    [c('cl', 'Colour', '#a9d8ff'), f('sc', 'Scale', 6, 1, 30, 0.5), f('thick', 'Line sharpness', 24, 4, 80, 1), f('gain', 'Intensity', 1.4, 0, 4, 0.01), f('spd', 'Crackle speed', 1, 0, 4, 0.05), f('oct', 'Branching', 3, 1, 4, 1, { adv: true })],
    `vec3 fx_arc(vec3 col,vec2 uv,float p,float a,float m,vec3 cl,float sc,float thick,float gain,float spd,float oct){
  float e=4.*m*(1.-m); vec2 q=asp(uv)*sc+vec2(0.,floor(p*spd*12.)*3.7)+uSeed;
  float n=fbx(q+vec2(p*spd*.5,0.),oct,.55,2.1,1.,0.); float arc=pow(1.-abs(n*2.-1.),thick); float band=smoothstep(0.,.55,e);
  return col+cl*(arc+pow(arc,.4)*.07)*band*gain*a;
}`, 'medium'),
];

export const STUDIO3_MODULES = Object.fromEntries(STUDIO3_MODULE_LIST.map((m) => [m.id, m]));
