import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.75],
  pose: ({ x, y }) => [x(590), y(400), 0, 0],
  pillPose: [134, 23, 0, 0],
  focus: { x: 590, y: 400, zoom: 0.6 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 d=q-g.xy;
  float r=length(d),a=atan(d.y,d.x);
  float M=length(R)*.62;
  float rr=r/M;
  vec3 c=mix(hx(0x0f2a66),hx(0x04081c),S(0.,.55,rr));
  c+=hx(0xbfe2ff)*.95*exp(-rr*22.)+hx(0x3f7dff)*.55*exp(-rr*7.);
  for(int k=0;k<4;k++) {
    float N=(pill>.5?70.:150.)+float(k)*61.;
    float u=(a/PI*.5+.5)*N;
    float id=floor(u);
    float s=h1(id+float(k)*177.);
    float off=fract(u)-.5-(h1(id+31.*float(k))-.5)*.5;
    float arc=off*6.283*r/N;
    float le=lv(abs(a)/PI);
    float ph=fract(s*9.7+T*(.25+.3*s));
    float hd=pow(ph,2.1)*1.25;
    float ln=hd*(.30+.55*le);
    float t=(rr-(hd-ln))/max(ln,.001);
    float on=S(0.,.9,t)*S(1.012,.99,t);
    float wd=(.35+1.9*s*s)*(.35+rr*1.7);
    float I=exp(-arc*arc/(wd*wd))*on*step(.18,h1(id*3.1+float(k)));
    vec3 k3=s<.55?hx(0xe8f4ff):s<.8?hx(0x7fc0ff):s<.92?hx(0xffc9a0):hx(0x9b8cff);
    c+=k3*I*(.5+.8*s)*S(.02,.14,rr);
  }
  return c;
}
`,
};
export default scene;
