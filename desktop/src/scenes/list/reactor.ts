import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.72],
  pose: ({ x, y, r }) => [x(800), y(470), r(38), 1.45],
  pillPose: [134, 23, 5.2, 1],
  focus: { x: 800, y: 470, zoom: 0.5 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?46.:760.;
  vec2 d=(q-g.xy);
  vec2 w=d+sc*.006*vec2(sin(q.y/sc*30.+T*3.),cos(q.x/sc*26.+T*2.))*(.4+L[12]);
  vec2 p=w/g.z;
  float rr=length(p*vec2(1.,g.w));
  const vec2 s=vec2(1.,1.7320508);
  vec4 hC=floor(vec4(p,p-vec2(.5,1.))/s.xyxy)+.5;
  vec4 h=vec4(p-hC.xy*s,p-(hC.zw+.5)*s);
  vec4 hh=dot(h.xy,h.xy)<dot(h.zw,h.zw)?vec4(h.xy,hC.xy):vec4(h.zw,hC.zw+.5);
  vec2 id=hh.zw;
  vec2 e=abs(hh.xy);
  float hd=.5-max(dot(e,s*.5),e.x);
  float cr2=length(id*s*vec2(1.,g.w));
  float core=S(pill>.5?6.:8.2,1.,cr2);
  float le=lv(fract(cr2*.11));
  float on=core*(.35+.95*le)*(.75+.5*h2(id+3.));
  vec3 c=mix(hx(0x041a3a),hx(0x020a1c),S(2.,15.,rr));
  vec3 gl=mix(hx(0x0b4fd6),hx(0x35c3ff),clamp(on,0.,1.));
  float rod=S(.05,.11,hd);
  c+=hx(0x0e63ff)*.62*exp(-rr*.17)*(.7+.5*L[9]);
  vec3 rc=mix(hx(0x0a2b58),gl,clamp(on*1.2,0.,1.));
  float dt=length(hh.xy);
  rc+=hx(0xe9fbff)*S(.30,.05,dt)*on*1.15;
  rc=mix(rc,rc*.45,S(.035,.0,abs(dt-.33)));
  c=mix(c,rc,rod*S(13.5,11.,cr2)*(.35+.65*S(12.,6.,cr2)));
  c+=hx(0x7fdcff)*.5*exp(-hd*30.)*on*.5;
  float ca=fbm(q/sc*7.+vec2(T,T*.6));
  ca=pow(1.-abs(ca*2.-1.),7.);
  c+=hx(0x8fe6ff)*ca*.17*exp(-rr*.10);
  c+=hx(0x39a9ff)*.16*exp(-pow(rr/6.,2.));
  return c;
}
`,
};
export default scene;
