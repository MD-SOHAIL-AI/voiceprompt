import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.85],
  pose: ({ x, y, r }) => [x(840), y(382), r(318), 0],
  pillPose: [134, 23, 19, 0],
  focus: { x: 840, y: 382, zoom: 0.27 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?46.:760.;
  vec2 d=(q-g.xy);
  float r=length(d)/g.z;
  vec3 bg=mix(hx(0xf5f7ee),hx(0xdfe9d8),S(0.,1.3,q.y/R.y));
  bg*=1.-.18*S(1.10,1.0,length((d-vec2(10.,22.)*sc/760.)/g.z));
  vec2 p=q/sc*5.4+vec2(0.,T*.1);
  vec2 b=floor(p);
  float f1=9.,f2=9.;
  vec2 ci=vec2(0.),cd=vec2(0.);
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++) {
    vec2 id=b+vec2(i,j);
    vec2 ce=id+.5+.34*vec2(sin(6.28*h2(id)+T),cos(6.28*h2(id+5.)+T*.8));
    float l=length(p-ce);
    if(l<f1) {
      f2=f1;
      f1=l;
      ci=id;
      cd=p-ce;
    } else if(l<f2)f2=l;
  }
  float e=f2-f1;
  float rn=h2(ci+2.);
  vec3 a=rn<.34?hx(0x9fd65c):rn<.62?hx(0x49b89a):rn<.84?hx(0xf2a7c3):hx(0xffd35c);
  float le=lv(fract(h2(ci+9.)));
  vec3 cy=mix(a*.86,mix(a,vec3(1.),.45),S(.0,.62,e));
  cy=mix(cy,a*.55,S(.10,.02,e));
  cy=mix(hx(0xf9fbf1),cy,S(.015,.06,e));
  cy+=.10*sin(f1*46.)*S(.3,.7,e)*.5;
  float nr=.10+.12*le;
  float ln=length(cd+.05*vec2(sin(rn*40.),cos(rn*30.)));
  vec3 nu=mix(a*.30,a*.52,S(nr,0.,ln));
  cy=mix(cy,nu,S(nr+.02,nr-.02,ln));
  cy+=.7*S(.05,.0,length(cd-vec2(-.06,-.07)));
  vec2 u=p*3.1;
  vec2 id=floor(u);
  if(h2(id+31.)>.55) {
    float l=length(fract(u)-.5-(vec2(h2(id+1.),h2(id+4.))-.5)*.5);
    cy=mix(cy,a*.62,.55*S(.12,.08,l)*S(.12,.2,e)*step(nr+.05,ln));
  }
  cy*=1.-.30*S(.75,1.,r);
  cy+=.35*S(.05,.0,abs(length((d+vec2(.10,.12)*g.z)/g.z)-.80))*S(.2,-.9,dot(normalize(d+.001),vec2(.7,.7)));
  vec3 rim=mix(hx(0xffffff),hx(0xa9bcae),S(.98,1.05,r));
  vec3 c=mix(cy,rim,S(.965,.975,r));
  return mix(c,bg,S(-.8,.8,(r-1.035)*g.z));
}
`,
};
export default scene;
