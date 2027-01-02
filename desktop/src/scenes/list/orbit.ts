import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 0.95],
  pose: ({ x, y, r }) => [x(850), y(350), r(178), 0],
  pillPose: [134, 23, 12, 0],
  focus: { x: 850, y: 350, zoom: 0.5 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 d=q-g.xy;
  float R0=g.z,r=length(d);
  vec3 c=mix(hx(0x3a1b46),hx(0x140a20),S(0.,1.1,length((q-vec2(R.x*.75,R.y*.3))/R.x)));
  vec2 st=floor(q/10.);
  float sr=h2(st);
  if(sr>.965)c+=vec3(1.,.9,.85)*S(.16,.0,length(fract(q/10.)-.5-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*h2(st+5.);
  float th=-.36;
  mat2 M=mat2(cos(th),-sin(th),sin(th),cos(th));
  vec2 e=M*d/R0;
  vec2 rg=vec2(e.x,e.y/.27);
  float rho=length(rg),ra=atan(rg.y,rg.x);
  float lv1=lv(abs(ra)/PI);
  float dens=(.35+.65*n1(rho*34.))*(.55+.45*n1(rho*91.))*S(1.28,1.34,rho)*S(2.36,2.22,rho)*(1.-.93*S(.030,.012,abs(rho-1.93)));
  float wav=.5+.5*sin(rho*120.+lv1*9.*sin(ra*26.));
  dens*=.72+.55*lv1*wav+.1;
  vec3 rc=mix(hx(0xffd9a8),hx(0xe98a8f),S(1.4,2.2,rho));
  float shd=1.-.88*S(1.02,.94,length(vec2(e.x*.86-e.y*.5+.0,(e.x*.5+e.y*.86)*1.))*step(0.,e.x*.55+e.y*.2));
  vec3 pl=vec3(0);
  float z=sqrt(max(0.,1.-r*r/(R0*R0)));
  vec3 n=vec3(d/R0,z);
  vec3 nr=vec3(M*n.xy,n.z);
  float lat=nr.y*.96+nr.z*.27;
  float lon=atan(nr.x,nr.z);
  float w=fbm(vec2(lon*2.2+T*.2,lat*7.));
  float b=lat*6.5+.55*(w-.5)+.18*sin(lon*7.+lat*40.)*lv(.5+.5*lat);
  pl=mix(hx(0xf7c79a),hx(0xd97a70),S(.25,.75,n1(b*1.7+3.)));
  pl=mix(pl,hx(0xfff0d8),S(.6,.85,n1(b*3.1+9.)));
  pl=mix(pl,hx(0x9b4a66),.6*S(.72,.9,n1(b*2.3+21.)));
  float lit=dot(n,normalize(vec3(-.62,-.42,.62)));
  pl*=.05+1.12*S(-.12,.95,lit);
  pl+=hx(0xffb0a0)*.28*pow(1.-z,3.)*S(-.1,.6,lit);
  float rs=S(.10,.0,abs(lat+.27*nr.z*.2-.13))*.0;
  pl*=1.-rs;
  bool front=e.y>0.;
  vec3 back=mix(c,rc*1.05,clamp(dens,0.,1.)*(front?0.:shd));
  c=mix(pl,back,S(-.8,.8,r-R0));
  if(front)c=mix(c,rc*1.12,clamp(dens,0.,1.));
  return c;
}
`,
};
export default scene;
