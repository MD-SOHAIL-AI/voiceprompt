import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.8],
  pose: ({ x, y }) => [x(700), y(300), 0, 0],
  pillPose: [134, 23, 0, 0],
  focus: { x: 760, y: 300, zoom: 0.8 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?46.:760.;
  vec2 p=q/sc*1.5+vec2(T*.05,3.);
  vec2 a=vec2(fbm(p*1.3),fbm(p*1.3+4.7));
  vec2 b=vec2(fbm(p*1.5+2.6*a+1.7),fbm(p*1.5+2.6*a+8.3));
  float f=fbm(p*1.6+2.9*b);
  float lx=lv(q.x/R.x);
  vec2 cc=(q-g.xy)/sc;
  float core=exp(-dot(cc,cc)*(4.6-1.6*lx));
  vec3 c=hx(0x070a1c);
  float dn=S(.30,.82,f)*(.40+.80*core);
  c+=hx(0xe23f7f)*pow(dn,1.5)*1.05*S(.25,.7,b.x);
  c+=hx(0x1fa7b8)*pow(dn,1.6)*1.1*S(.35,.75,a.y);
  c+=hx(0xffb469)*pow(dn,3.)*.8*(.5+.8*lx);
  c+=hx(0xffe2c0)*pow(core,14.)*.55;
  float dk=S(.50,.74,fbm(p*3.1+3.4*a+6.));
  c*=1.-.74*dk*(1.-.3*core);
  c=1.-exp(-c*1.25);
  c=mix(vec3(dot(c,vec3(.33))),c,1.22);
  for(int k=0;k<3;k++) {
    float cs=(k==0?7.:k==1?15.:92.)*(pill>.5?.5:1.);
    vec2 u=q/cs+float(k)*7.;
    vec2 id=floor(u);
    float r=h2(id+float(k)*13.);
    if(r>(k==0?.93:k==1?.94:.80)) {
      vec2 dd=(fract(u)-.5-(vec2(h2(id+2.),h2(id+8.))-.5)*.6)*cs;
      float l=length(dd);
      float s=k==2?1.5+1.6*h2(id+4.):.55+.6*h2(id+4.);
      vec3 sc2=mix(hx(0xcfe6ff),hx(0xffdcc0),h2(id+6.));
      c+=sc2*exp(-l*l/(s*s))*(k==0?.6:1.1);
      if(k==2)c+=sc2*(.8*exp(-abs(dd.x)/.5-abs(dd.y)/11.)+.8*exp(-abs(dd.y)/.5-abs(dd.x)/11.)+.22*exp(-l/9.));
    }
  }
  return c;
}
`,
};
export default scene;
