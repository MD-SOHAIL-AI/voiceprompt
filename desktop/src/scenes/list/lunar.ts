import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [150, 21, 1.05],
  pose: ({ x, y, r }) => [x(866), y(286), r(132), 0.68],
  pillPose: [150, 17, 11, 0.66],
  focus: { x: 866, y: 286, zoom: 0.62 },
  code: /* glsl */ `
float cr(vec2 p) {
  float h=0.;
  float a=1.;
  for(int o1=0;o1<3;o1++) {
    vec2 b=floor(p);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++) {
      vec2 id=b+vec2(i,j);
      float rn=h2(id+float(o1)*17.);
      if(rn>.42) {
        vec2 ce=id+.5+(vec2(h2(id+3.),h2(id+7.))-.5)*.7;
        float rr=.16+.30*h2(id+11.);
        float t=length(p-ce)/rr;
        h+=a*rr*(t<1.?mix(-.55,.30,pow(t,2.6)):.30*exp(-(t-1.)*5.));
      }
    }
    p=p*2.17+5.3;
    a*=.34;
  }
  return h+.05*fbm(p*.5);
}
vec3 scene(vec2 q) {
  float hz=g.w*R.y;
  float sc=pill>.5?46.:760.;
  vec3 c=hx(0x050608);
  vec2 st=floor(q/9.);
  float sr=h2(st);
  if(sr>.96)c+=vec3(.9)*S(.16,.0,length(fract(q/9.)-.5-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*h2(st+5.);
  vec2 d=q-g.xy;
  float r=length(d)/g.z;
  float z=sqrt(max(0.,1.-r*r));
  vec3 n=vec3(d/g.z,z);
  float lit=dot(n,normalize(vec3(-.75,-.35,.42)));
  vec2 mp=vec2(atan(n.x,n.z)*1.6+T*.1,n.y*2.);
  float land=S(.52,.60,fbm(mp*2.1+3.));
  vec3 ea=mix(hx(0x0f4fa8),hx(0x3f8a55),land);
  ea=mix(ea,hx(0xc9a36b),land*S(.5,.7,fbm(mp*4.+9.)));
  float cl=S(.48,.74,fbm(mp*vec2(1.6,3.4)+2.*fbm(mp*2.)+1.));
  ea=mix(ea,vec3(1.),cl*.92);
  ea*=.02+1.1*S(-.12,.85,lit);
  float le=lv(.5+.5*sin(atan(d.y,d.x)));
  vec3 at=hx(0x5fb0ff);
  c+=at*(.75+.5*le)*exp(-max(r-1.,0.)*(17.-7.*le))*S(-.5,.7,dot(normalize(d+.001),normalize(vec2(-.75,-.35))))*step(1.,r)*.8;
  ea+=at*pow(1.-z,2.6)*.75*S(-.15,.7,lit);
  c=mix(ea,c,S(-.7,.7,(r-1.)*g.z));
  float ridge=hz-(.030*fbm(vec2(q.x/sc*2.3,3.))+.010*fbm(vec2(q.x/sc*9.,8.)))*sc;
  if(q.y>ridge-1.) {
    float y=(q.y-hz+.10*sc)/sc;
    float pz=.30/max(y,.02);
    vec2 gp=vec2((q.x-R.x*.5)/sc*pz*2.3,pz*2.6+T*.15);
    float ep=.012+.004*pz;
    float h0=cr(gp),hx1=cr(gp+vec2(ep,0.)),hy=cr(gp+vec2(0.,ep));
    vec3 nn=normalize(vec3(-(hx1-h0)/ep*.62,-(hy-h0)/ep*.62,1.));
    float l=max(0.,dot(nn,normalize(vec3(-.78,.20,.58))));
    vec3 m=mix(hx(0x0e0f13),hx(0xe4e3dc),clamp(pow(l,1.5)*1.25,0.,1.));
    m*=.90+.14*fbm(gp*7.);
    m=mix(m,hx(0x9a9c9f)*l,S(2.2,5.,pz)*.85);
    m*=mix(1.,.34,S(.30,.46,y));
    c=mix(c,m,S(-.7,.7,q.y-ridge));
  }
  return c;
}
`,
};
export default scene;
