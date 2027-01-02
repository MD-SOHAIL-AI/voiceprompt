import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.95],
  pose: ({ x, y, r }) => [x(590), y(346), r(150), 0.66],
  pillPose: [134, 24, 14, 0.7],
  focus: { x: 590, y: 346, zoom: 0.56 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float hz=g.w*R.y,sc=pill>.5?46.:760.;
  vec3 c;
  vec2 d=(q-g.xy)/g.z;
  if(q.y<hz) {
    float t=q.y/hz;
    c=ramp(t,hx(0x1b0b3b),hx(0x4a1270),hx(0xb3246f),hx(0xff5a5f),hx(0xffb35c));
    float r=length(d);
    float yy=(q.y-(g.y-g.z))/(2.*g.z);
    float st=fract(yy*11.);
    float gap=yy>.42?step(st,mix(.06,.56,(yy-.42)/.58)):0.;
    vec3 su=mix(hx(0xfff08a),hx(0xff3d81),S(.05,.95,yy));
    c+=hx(0xff5f7a)*.42*exp(-max(r-1.,0.)*2.6);
    c=mix(c,su,S(.004,-.004,(r-1.)*1.)*(1.-gap));
    for(int k=0;k<2;k++) {
      float f=float(k);
      float xx=q.x/R.x;
      float side=S(.10,.52,abs(xx-g.x/R.x));
      float le=lv(k==0?xx:1.-xx);
      float h=(.05+.30*le*(.55+.45*abs(2.*fract(xx*(9.+f*6.)+f*.3)-1.)))*side*(1.-.35*f)*(pill>.5?1.5:1.);
      float my=hz-h*sc;
      if(q.y>my) {
        float fa=fract(xx*(9.+f*6.)+f*.3);
        vec3 m=mix(hx(0x2a0e52),hx(0x120726),f);
        float e=(q.y-my)/sc;
        m+=hx(0x34e7ff)*.9*exp(-e*sc/1.5);
        m+=hx(0xff4fa0)*.35*S(.03,.0,abs(fa-.5))*.8+hx(0x34e7ff)*.18*S(.05,.0,abs(fract((q.y-hz)/sc*22.)-.5)-.0);
        c=m;
      }
    }
  } else {
    float z=.16/((q.y-hz)/sc+.012);
    float x=(q.x-g.x)/sc*z*7.;
    float a=abs(fract(x)-.5),b=abs(fract(z*2.4+T*2.)-.5);
    float wx=fwidth(x)*1.3,wz=fwidth(z*2.4)*1.3;
    float ln=max(S(wx,0.,.5-a),S(wz,0.,.5-b));
    vec3 fl=mix(hx(0x3a0f5c),hx(0x0d0620),S(0.,.28,(q.y-hz)/sc));
    fl+=hx(0xff5a8a)*.55*exp(-(q.y-hz)/sc*14.)*exp(-pow((q.x-g.x)/(g.z*1.1),2.));
    c=fl+mix(hx(0xff4fd0),hx(0x34e7ff),S(.0,.26,(q.y-hz)/sc))*ln*.85*S(7.,2.,z);
  }
  return c;
}
`,
};
export default scene;
