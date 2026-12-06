/*
 * MotionForge Studio shared GLSL for the Pro effect modules.
 *
 * Same contract as HELPERS in ../transitions/modules.js: a module lists the block names it needs in `deps`, the kit emits each block
 * once (in the order common, noise, noise2, fields, fields2, cells) and exports embed only the blocks a project actually uses.
 * Nothing here changes an existing block, so transitions that do not use a Pro effect compile to exactly the same shader as before.
 *
 *   noise2   gradient (Perlin) and simplex noise, a generalised fractal (fbx) and a cheap curl.     needs: common, noise
 *   fields2  mfld(): one positioned motion field of ten kinds, shared by the motion-field warp,
 *            the liquid engine and the velocity blur.                                                needs: common, noise, noise2
 *   ramp     rampAt(): a gradient parameter (mat4: r, g, b, position per stop) evaluated at t;
 *            crvAt(): a curve parameter (mat4: x, y per point) evaluated at x, smooth between points.   needs: common
 *
 * Fractal octaves are capped by the quality level (Q_OCT), so the same transition is cheaper on phones and richer on desktops
 * without any change to its settings.
 */
export const HELPERS_PRO = {
  noise2: `
vec2 gh(vec2 i){ return normalize(h22(i)*2.-1.+vec2(.001)); }
float gn(vec2 p){
  vec2 i=floor(p),f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  float a=dot(gh(i),f),b=dot(gh(i+vec2(1.,0.)),f-vec2(1.,0.)),c=dot(gh(i+vec2(0.,1.)),f-vec2(0.,1.)),d=dot(gh(i+vec2(1.,1.)),f-vec2(1.));
  return clamp(mix(mix(a,b,u.x),mix(c,d,u.x),u.y)*.9+.5,0.,1.);
}
float sn(vec2 v){
  vec2 i=floor(v+(v.x+v.y)*.3660254); vec2 a=v-i+(i.x+i.y)*.2113249;
  float m=step(a.y,a.x); vec2 o=vec2(m,1.-m); vec2 b=a-o+.2113249; vec2 c=a-1.+2.*.2113249;
  vec3 h=max(.5-vec3(dot(a,a),dot(b,b),dot(c,c)),0.); h=h*h*h*h;
  vec3 n=vec3(dot(a,gh(i)),dot(b,gh(i+o)),dot(c,gh(i+1.)));
  return clamp(dot(n,h)*35.+.5,0.,1.);
}
float nzk(vec2 p,float k){ if(k<.5) return vn(p); if(k<1.5) return gn(p); return sn(p); }
float fbx(vec2 p,float oct,float pers,float lac,float k,float md){
  float s=0.,a=1.,n=0.;
  for(int i=0;i<Q_OCT;i++){
    if(float(i)>=oct) break;
    float v=nzk(p,k);
    if(md>.5&&md<1.5) v=1.-abs(v*2.-1.); else if(md>1.5) v=abs(v*2.-1.);
    s+=a*v; n+=a; p=p*lac+vec2(17.1,9.3); a*=pers;
  }
  return s/max(n,1e-4);
}
vec2 fbx2(vec2 p,float oct,float pers,float lac,float k,float md){ return vec2(fbx(p,oct,pers,lac,k,md),fbx(p+vec2(5.2,1.3),oct,pers,lac,k,md)); }
vec2 curlx(vec2 p,float oct,float pers,float lac,float k){
  float e=.05; float f0=fbx(p,oct,pers,lac,k,0.);
  float fx=fbx(p+vec2(e,0.),oct,pers,lac,k,0.); float fy=fbx(p+vec2(0.,e),oct,pers,lac,k,0.);
  return vec2(fy-f0,f0-fx)/e*.5;
}
`,
  ramp: `
vec3 rampAt(mat4 g,float t){ vec3 c=g[0].rgb; for(int i=1;i<4;i++){ vec4 a=g[i-1]; vec4 b=g[i]; c=mix(c,b.rgb,clamp((t-a.w)/max(b.w-a.w,1e-4),0.,1.)); } return c; }
float crvAt(mat4 g,float x){ float y=g[0].y; for(int i=1;i<4;i++){ vec4 a=g[i-1]; vec4 b=g[i]; float f=clamp((x-a.x)/max(b.x-a.x,1e-4),0.,1.); y=mix(y,b.y,f*f*(3.-2.*f)); } return y; }
`,
  fields2: `
vec2 mfld(float t,vec2 q,float rad,float frq,float ang,float tm,float oct){
  float r=length(q)+1e-4; vec2 n=q/r; vec2 d=vec2(cos(ang),sin(ang)); float k=r/max(rad,.01); vec2 v=vec2(0.);
  if(t<.5) v=d;
  else if(t<1.5) v=n;
  else if(t<2.5) v=perp(n);
  else if(t<3.5) v=perp(n)/(1.+3.*k);
  else if(t<4.5) v=normalize(n*.55+perp(n)*.85);
  else if(t<5.5) v=-n/(1.+2.*k);
  else if(t<6.5) v=n/(1.+2.*k);
  else if(t<7.5) v=curlx(q*frq+vec2(tm,-tm*.7),oct,.5,2.,1.);
  else if(t<8.5) v=(fbx2(q*frq+vec2(tm*.6,tm),oct,.5,2.,1.,0.)-.5)*2.;
  else v=d*sin(dot(q,perp(d))*frq*TAU-tm*TAU);
  return v;
}
`,
};
