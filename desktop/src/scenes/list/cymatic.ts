import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.85],
  pose: ({ x, y, r }) => [x(838), y(376), r(262), 1],
  pillPose: [134, 23, 19, 2.9],
  focus: { x: 838, y: 376, zoom: 0.3 },
  code: /* glsl */ `
float ch(vec2 p) {
  float n=3.+4.*L[6],m=5.+5.*L[17];
  n=floor(n)+S(.2,.8,fract(n));
  m=floor(m)+S(.2,.8,fract(m));
  float a=cos(n*PI*p.x)*cos(m*PI*p.y)-cos(m*PI*p.x)*cos(n*PI*p.y);
  float b=cos(2.*PI*p.x)*cos(7.*PI*p.y)-cos(7.*PI*p.x)*cos(2.*PI*p.y);
  return a+.35*b;
}
vec3 scene(vec2 q) {
  vec3 bg=mix(hx(0x24504b),hx(0x12302f),S(0.,1.1,length((q-vec2(R.x*.2,0.))/R.x)));
  vec2 d=q-g.xy;
  float rot=.20;
  if(pill>.5)rot=0.;
  d=mat2(cos(rot),-sin(rot),sin(rot),cos(rot))*d;
  vec2 p=d/g.z;
  vec2 hs=vec2(g.w,1.);
  float bx=max(abs(p.x)-hs.x,abs(p.y)-hs.y);
  vec2 ds=p-vec2(.05,.09);
  bg*=1.-.5*S(.16,-.05,max(abs(ds.x)-hs.x,abs(ds.y)-hs.y));
  if(bx>.004)return bg;
  vec2 u=(p*.5+.5);
  float f=ch(u);
  float eps=.004;
  float gr=length(vec2(ch(u+vec2(eps,0.))-f,ch(u+vec2(0.,eps))-f))/eps;
  float ds2=abs(f)/max(gr,1.2);
  float w=.0135;
  float den=exp(-pow(ds2/w,2.)*.8);
  float px1=pill>.5?.55:1.05;
  vec2 id=floor(d/px1);
  float rn=h2(id+.5);
  float gn=step(1.-den*.93,rn)+step(.9985,h2(id+71.));
  vec3 pl=mix(hx(0x2b2523),hx(0x100d0d),S(-1.,1.,p.x+p.y));
  pl+=.05*n2(vec2(d.x*.02,d.y*2.))+.10*exp(-pow((p.x+p.y*.7+.6)*1.5,2.));
  vec3 sd=mix(hx(0xd8a75a),hx(0xfff3d0),h2(id+9.));
  vec3 c=mix(pl,sd,clamp(gn,0.,1.)*.96);
  c+=hx(0xe9b768)*.10*den;
  c=mix(c,hx(0x6d5a45),S(-.014,-.006,bx));
  return c;
}
`,
};
export default scene;
