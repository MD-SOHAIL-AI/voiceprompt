import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.85],
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?52.:760.;
  vec2 p=q/sc*1.15+vec2(T*.03,0.);
  vec2 a=vec2(fbm(p+1.3),fbm(p+vec2(5.2,1.3)));
  vec2 b=vec2(fbm(p+1.1*a+vec2(1.7,9.2)),fbm(p+1.1*a+vec2(8.3,2.8)));
  float f=fbm(p*.9+1.35*b);
  float le=lv(q.x/R.x);
  f+=.10*(le-.35)*sin(q.y/sc*5.);
  float N=34.;
  float v=f*N;
  float w=fwidth(v);
  float t=fract(v),id=floor(v);
  vec3 k=ramp(S(.30,.98,f),hx(0x101a5c),hx(0x5a35d6),hx(0xff4f87),hx(0xff9f55),hx(0xffe9a6));
  vec3 k2=ramp(S(.30,.98,(id+.5)/N),hx(0x101a5c),hx(0x5a35d6),hx(0xff4f87),hx(0xff9f55),hx(0xffe9a6));
  float bev=1.-.55*pow(t,2.2)+.42*S(.14,.0,t);
  vec3 c=mix(k2,k,.35)*bev;
  c*=1.-.45*S(1.,0.,(1.-t)/max(w*2.4,.001))*S(.9,.1,w);
  return c;
}
`,
};
export default scene;
