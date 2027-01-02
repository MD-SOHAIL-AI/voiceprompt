import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [132, 25, 0.72],
  pose: ({ x, y, r }) => [x(912), y(470), r(440), 0],
  pillPose: [132, 30, 34, 0],
  focus: { x: 912, y: 470, zoom: 0.24 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 d=q-g.xy;
  float r=length(d)/g.z,a=atan(d.y,d.x);
  vec3 c=mix(hx(0xfdf1f7),hx(0xe9dcf6),S(.2,1.7,q.x/R.x+q.y/R.y));
  c=mix(c,hx(0xffd9e2),.75*exp(-max(r-.7,0.)*2.6));
  for(int i=0;i<8;i++) {
    float f=float(i)/7.;
    float n=floor(mix(9.,5.,f)+.5);
    float ps=pill>.5?.16:1.;
    float ro=float(i)*.83+T*.04;
    float aa=a+ro;
    float seg=6.28318/n;
    float id=mod(floor(aa/seg),n);
    float t=(fract(aa/seg)-.5)*2.;
    float L1=mix(1.05,.2,pow(f,.8));
    L1*=.8+.42*lv(fract((id+f*3.)/n));
    float sh=L1*(pow(max(0.,1.-pow(abs(t),2.3)),.55)*.98+.0);
    sh*=1.-.055*exp(-t*t*60.);
    float dd=(r-sh)*g.z;
    float in1=S(1.,-1.,dd);
    float k=clamp(r/max(L1,.01),0.,1.);
    vec3 pc=mix(mix(hx(0xd9366e),hx(0xff7f9d),f),mix(hx(0xffb3c6),hx(0xffe1d2),f),S(.05,1.,k));
    pc=mix(pc,hx(0xb52a67),.42*pow(abs(t),3.)*(1.-k*.3));
    pc+=.10*exp(-t*t*9.)*k;
    pc-=.035*(.5+.5*sin(t*34.))*S(.2,.6,k)*(1.-abs(t));
    float shd=S(26.*ps,0.,abs((r-sh)*g.z-4.*ps))*step(0.,dd);
    c*=1.-.16*shd*S(28.*ps,0.,dd)*vec3(.6,1.,.8);
    c=mix(c,pc,in1*.97);
  }
  for(int i=0;i<34;i++) {
    float fi=float(i);
    float an=fi*2.39996;
    vec2 s=vec2(cos(an),sin(an))*sqrt(fi/34.)*.13*g.z;
    float dd=length(d-s);
    c=mix(c,mix(hx(0xffc83d),hx(0xfff2a8),fi/34.),S(g.z*.013+.6,g.z*.013-.6,dd));
  }
  return c;
}
`,
};
export default scene;
