import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [34, 23, 0.86],
  pose: ({ x, y, r }) => [x(846), y(424), r(356), 0],
  pillPose: [34, 23, 19, 0],
  focus: { x: 846, y: 424, zoom: 0.24 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 d=q-g.xy;
  float r=length(d),a=atan(d.y,d.x),R0=g.z;
  vec3 bg=hx(0xf6b81a);
  vec2 ds=d-vec2(R0*.03,R0*.06);
  bg*=1.-.34*S(R0*1.09,R0*.93,length(ds));
  float gr=R0*(pill>.5?.012:.0068);
  float lev=lv(fract(a/PI*.5+.5))*S(.40,.55,r/R0)*S(.99,.9,r/R0);
  float rr=r+lev*R0*.028*sin(a*38.+r*.05);
  float gv=.5+.5*sin(rr/gr*2.*PI*.5);
  vec3 c=hx(0x15120f)*(.72+.5*gv);
  for(int i=0;i<2;i++) {
    float th=float(i)*PI+.62;
    float al=cos(a-th);
    float sp=pow(max(al,0.),46.)+.35*pow(max(al,0.),9.);
    vec3 sh=mix(vec3(1.,.93,.82),.55+.45*cos(6.283*(r/R0*1.3+al*7.+vec3(0.,.33,.67))),.42);
    c+=sh*sp*(.16+.55*gv)*.62;
  }
  float bands=S(.004,.0,abs(r/R0-.62))+S(.004,.0,abs(r/R0-.81));
  c=mix(c,hx(0x0b0908),.85*bands);
  c+=.10*S(.985,.995,r/R0);
  float lb=.36;
  vec3 lab=hx(0xe8402a);
  lab=mix(lab,hx(0xc92f1c),S(.0,.006,.004-abs(r/R0-lb*.93)));
  c=mix(lab,c,S(-.7,.7,r-R0*lb));
  c=mix(bg,c,S(-.7,.7,r-R0*.022));
  return mix(c,bg,S(-.7,.7,r-R0));
}
`,
};
export default scene;
