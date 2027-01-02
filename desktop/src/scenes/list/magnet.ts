import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.66],
  pose: ({ x, y, r }) => [x(590), y(434), r(150), r(40)],
  pillPose: [134, 23, 18, 5.5],
  focus: { x: 590, y: 434, zoom: 0.45 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?46.:760.;
  vec3 pa=mix(hx(0xf1f3f5),hx(0xd9dee3),S(0.,1.2,length((q-vec2(R.x*.3,0.))/R.x)));
  vec2 A=g.xy-vec2(g.z,0.),B=g.xy+vec2(g.z,0.);
  float cs=(pill>.5?2.6:10.5);
  vec3 c=pa;
  vec2 b=floor(q/cs);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++) {
    vec2 id=b+vec2(i,j);
    vec2 ce=(id+.5+(vec2(h2(id),h2(id+4.))-.5)*.9)*cs;
    vec2 a=ce-A,bb=ce-B;
    vec2 F=a/pow(dot(a,a)+20.,1.)-bb/pow(dot(bb,bb)+20.,1.);
    float s=length(F)*sc;
    vec2 f=normalize(F);
    float psi=atan(a.y,a.x)-atan(bb.y,bb.x);
    float le=lv(clamp(ce.x/R.x,0.,1.));
    float band=pow(.5+.5*cos(psi*(17.)),2.2);
    float str=S(.35,4.5,s*(.55+1.1*le));
    float den=str*(.22+.95*band);
    if(h2(id+13.)>den)continue;
    vec2 e=q-ce;
    float len=cs*(.42+.75*str)*(.7+.5*h2(id+2.));
    float u=clamp(dot(e,f),-len,len);
    float l=length(e-f*u);
    float wd=(pill>.5?.42:.95)*(.7+.6*h2(id+6.));
    c=mix(c,mix(hx(0x2b333c),hx(0x565f69),h2(id+3.)),S(wd+.45,wd-.35,l)*.94);
  }
  for(int k=0;k<2;k++) {
    vec2 P=k==0?A:B;
    float rr=g.w;
    vec2 e=q-P;
    float l=length(e);
    c*=1.-.30*S(rr*1.35,rr*.9,length(e-vec2(rr*.10,rr*.20)));
    float z=sqrt(max(0.,1.-l*l/(rr*rr)));
    float li=clamp(dot(vec3(e/rr,z),normalize(vec3(-.45,-.6,.66))),0.,1.);
    vec3 k3=(k==0?hx(0xe1372f):hx(0x1f63d1));
    vec3 s2=k3*(.38+.78*max(li,0.))+.8*pow(max(li,0.),36.);
    c=mix(c,s2,S(.7,-.7,l-rr));
  }
  return c;
}
`,
};
export default scene;
