import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [130, 23, 0.85],
  pose: ({ x, y, r }) => [x(960), y(290), r(66), 0.42],
  pillPose: [228, 14, 6, 0.38],
  focus: { x: 960, y: 290, zoom: 1.6 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float x=q.x/R.x,y=q.y/R.y;
  vec3 c=mix(hx(0x0a3a4c),hx(0x2f8d8e),S(0.,.62,y));
  vec2 m=vec2(g.x,g.y);
  float md=length(q-m);
  c+=hx(0xd6fff0)*(.30*exp(-md/(g.z*1.7)));
  c=mix(c,hx(0xf4fff6),S(g.z+.8,g.z-.8,md));
  for(int i=0;i<8;i++) {
    float f=float(i)/7.;
    float b=mix(g.w,pill>.5?.95:.80,pow(f,.9));
    float k=mix(9.,3.4,f)*(pill>.5?1.5:1.);
    float am=mix(.012,.05,f);
    float X=x*k+f*17.3;
    float hh=lv(fract(x*.62+f*.37));
    float e=b-am*(sin(X+T*(.6+f))+.45*sin(X*2.3-f*5.+T))-(.03+.17*f*(1.-.45*f))*hh*(pill>.5?1.6:1.);
    float d=(y-e)*R.y;
    vec3 top=mix(hx(0x3fb3a8),hx(0x0d5f7a),f),bot=mix(hx(0x1b7f8a),hx(0x02202c),S(0.,.85,f));
    vec3 wc=mix(top,bot,S(0.,mix(26.,86.,f)*(pill>.5?.25:1.),d));
    wc+=hx(0xe9fff4)*(.85*exp(-max(d,0.)/(pill>.5?.7:1.6))+.22*exp(-max(d,0.)/(pill>.5?2.5:11.)))*(.25+.75*hh)*mix(1.,.55,f);
    c=mix(c,wc,S(-.7,.7,d));
  }
  return c;
}
`,
};
export default scene;
