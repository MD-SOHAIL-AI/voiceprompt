import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 21, 0.95],
  pose: ({ x, y, r }) => [x(850), y(330), r(214), 0.86],
  pillPose: [134, 21, 14, 0.95],
  focus: { x: 850, y: 330, zoom: 0.4 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?46.:760.;
  vec3 c=mix(hx(0x0b2a30),hx(0x04100f),S(0.,.9,length((q-g.xy)/sc)));
  vec2 d=q-g.xy;
  float R0=g.z;
  float bw=abs(d.x)/(R0*(.30+.72*clamp((g.w*R.y-q.y)/(g.w*R.y-g.y),0.,1.6)));
  if(q.y<g.w*R.y)c+=hx(0x3fffd2)*.085*S(1.05,.75,bw)*(.6+.4*sin(q.y*(pill>.5?6.:1.4)+T*6.))*S(g.y-R0*1.1,g.y+R0*.2,q.y);
  vec2 be=(q-vec2(g.x,g.w*R.y))/vec2(R0*.42,R0*.075);
  float bl=length(be);
  c+=hx(0x7fffe0)*(.9*exp(-pow((bl-1.)*7.,2.))+.5*exp(-pow((bl-.62)*9.,2.))+.35*exp(-bl*1.6));
  for(int s=0;s<2;s++) {
    float r=length(d)/R0;
    if(r<1.) {
      float z=sqrt(1.-r*r)*(s==0?-1.:1.);
      vec3 n=vec3(d/R0,z);
      float tl=.35;
      n=vec3(n.x,n.y*cos(tl)-n.z*sin(tl),n.y*sin(tl)+n.z*cos(tl));
      float la=asin(clamp(n.y,-1.,1.)),lo=atan(n.x,n.z)+T*.35;
      float NL=pill>.5?13.:38.;
      float li=floor(la/PI*NL+.5);
      float lac=li*PI/NL;
      float NO=max(3.,floor(cos(lac)*NL*2.));
      float oi=floor(lo/6.283*NO+.5);
      float loc=oi*6.283/NO;
      vec2 dv=vec2((lo-loc)*cos(lac),la-lac)*R0;
      float ld=S(.50,.56,fbm(vec2(mod(loc,6.283)*1.25,lac*2.2)*1.35+5.));
      float le=lv(fract(mod(loc,6.283)/6.283));
      float ds=(pill>.5?.5:1.5)+(pill>.5?.5:2.1)*ld*(.35+le);
      float I=S(ds+.7,ds-.3,length(dv));
      vec3 k=mix(hx(0x2fd6bd),hx(0xb9fff0),ld);
      if(ld>.5&&le>.60)k=hx(0xffc46b);
      c+=k*I*(ld>.5?1.:.28)*(s==0?.22:1.);
      if(s==1)c+=hx(0x3fffd2)*.30*pow(1.-abs(z),4.);
    }
  }
  float rg=length(d)/R0;
  float an=atan(d.y,d.x);
  float tk=S(.010,.004,abs(rg-1.16))*step(.35,fract(an*18.))+S(.006,.002,abs(rg-1.24-.16*lv(abs(an)/PI)));
  c+=hx(0x7fffe0)*tk*.7;
  c*=.90+.10*sin(q.y*(pill>.5?9.:3.14));
  return c;
}
`,
};
export default scene;
