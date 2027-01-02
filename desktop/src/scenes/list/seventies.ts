import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [190, 18, 0.85],
  pose: () => [0.68, 0.27, 0.93, 0.88],
  pillPose: [0.5, 0.22, 0.72, 0.62],
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?46.:760.;
  vec3 c=hx(0x3a1d12);
  float x=q.x/R.x;
  float cx=g.x,w0=g.y;
  float s1=S(cx-w0,cx+w0,x);
  float y=mix(g.z,g.z-g.w,s1);
  float dy=(.44*(6.*s1*(1.-s1)*.0)+0.);
  float e=.002;
  float y2=mix(g.z,g.z-g.w,S(cx-w0,cx+w0,x+e));
  float sl=(y2-y)*R.y/(e*R.x);
  float d=(q.y-y*R.y)/sqrt(1.+sl*sl)/sc;
  float tot=0.;
  vec3 k[5]=vec3[5](hx(0xf6c945),hx(0xf08a24),hx(0xd9481f),hx(0x9c2a1c),hx(0x1f7f78));
  for(int i=0;i<5;i++) {
    float w=(pill>.5?.085:.046)+(pill>.5?.10:.040)*lv(abs(fract(x*.4+float(i)*.17)*2.-1.));
    float a=tot,b=tot+w;
    float ed=.9/sc;
    float in1=S(a-ed,a+ed,d)*S(b+ed,b-ed,d);
    c=mix(c,k[i]*(.94+.08*S(a,b,d)),in1);
    tot=b;
  }
  c*=1.-.25*S(.0,.10,d-tot)*S(.16,.10,d-tot)*0.;
  c+=(h2(floor(q*1.6))-.5)*.022;
  return c;
}
`,
};
export default scene;
