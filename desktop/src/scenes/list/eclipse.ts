import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [132, 23, 0.72],
  pose: ({ x, y, r }) => [x(590), y(362), r(232), 0],
  pillPose: [132, 23, 17, 0],
  focus: { x: 590, y: 362, zoom: 0.34 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 d=q-g.xy;
  float r=length(d),a=atan(d.y,d.x),R0=g.z;
  vec3 c=mix(hx(0x0d1a22),hx(0x05080d),S(R0*.8,R0*3.4,r));
  vec2 st=floor(q/11.);
  float sr=h2(st);
  if(sr>.972&&pill<.5)c+=vec3(.8,.9,1.)*S(.14,.0,length(fract(q/11.)-.5-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*h2(st+5.)*.8;
  float e=max(r-R0,0.)/R0;
  vec2 cs=vec2(cos(a),sin(a));
  float lev=lv(abs(a)/PI);
  float big=.5*n2(cs*1.7+3.)+.5*lev;
  float len=.06+.62*big*big*1.45;
  float w=a+.10*(n2(vec2(e*1.6,3.)+cs*1.5)-.5);
  vec2 cw=vec2(cos(w),sin(w));
  float fil=.35*n2(cw*7.+vec2(e*.5))+.35*n2(cw*21.+e*.6)+.3*n2(cw*58.+e);
  fil=pow(fil*1.55,2.1);
  float I=exp(-e/len)*(.3+1.0*fil)+.55*exp(-e/.035);
  vec3 k=mix(hx(0xffffff),hx(0x9fd3df),S(0.,.5,e));
  k=mix(k,hx(0xf3cf8e),.5*S(.45,.8,n2(cs*2.3+9.)));
  c+=k*I*S(-1.,.6,r-R0)*1.05;
  c+=hx(0xff5a7a)*1.3*exp(-e/.012)*S(.72,.86,n2(cs*6.+2.));
  c=mix(hx(0x05090d)+.035*vec3(.6,.85,1.)*S(.5,1.,r/R0),c,S(-.8,.8,r-R0));
  return c;
}
`,
};
export default scene;
