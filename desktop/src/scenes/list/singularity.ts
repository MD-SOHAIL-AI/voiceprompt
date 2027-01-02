import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 23, 1.25],
  pose: ({ x, y, r }) => [x(610), y(390), r(112), 0],
  pillPose: [134, 23, 7.5, 0],
  focus: { x: 610, y: 390, zoom: 0.6 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 d=q-g.xy;
  float R0=g.z;
  float th=-.20;
  d=mat2(cos(th),-sin(th),sin(th),cos(th))*d;
  vec2 e=d/R0;
  float r=length(e);
  vec3 c=hx(0x05060a);
  vec2 w=q+normalize(d+.001)*(-R0*.35/max(r*r,.3))*4.;
  vec2 st=floor(w/11.);
  float sr=h2(st);
  if(sr>.965&&r>1.5)c+=vec3(.95,.95,1.)*S(.17,.0,length(fract(w/11.)-.5-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*h2(st+5.);
  float dop=S(2.6,-2.6,e.x);
  vec3 hot=mix(hx(0xc22b2b),hx(0xffb14a),dop),wh=mix(hx(0xff8a4a),hx(0xfff4dc),dop);
  float ra=atan(e.y,e.x);
  float up=length(vec2(e.x,e.y*1.02));
  float le=lv(abs(ra)/PI);
  float arc=S(1.10,1.20,up)*exp(-(up-1.18)*(3.6-1.9*le))*(.55+.75*n2(vec2(ra*2.+T,up*24.)))*(e.y<.1?1.:.42);
  c+=mix(hot,wh,exp(-(up-1.18)*5.))*arc*(.45+1.1*dop);
  c+=wh*1.4*exp(-pow((up-1.075)/.018,2.));
  c=mix(vec3(0.004),c,S(1.03,1.07,up));
  vec2 k=vec2(e.x,e.y/.125);
  float rho=length(k),pa=atan(k.y,k.x);
  float str=.45+.4*n2(vec2(rho*13.,pa*2.2+rho*1.6-T))+.3*n2(vec2(rho*38.,pa*3.+rho*2.));
  float dl=lv(fract(pa/PI*.5+.5));
  float dk=S(1.32,1.5,rho)*exp(-(rho-1.4)*(1.12-.5*dl))*str;
  float fr=S(-.02,.02,e.y+.0);
  float vis=max(fr,S(1.0,1.12,up));
  vec3 dc=mix(hot,wh,exp(-(rho-1.4)*1.3))*(.35+1.5*dop);
  c=c*(1.-clamp(dk*1.1,0.,1.)*vis)+dc*dk*1.5*vis;
  c+=hot*.10*exp(-abs(e.y)*3.)*exp(-abs(e.x)*.35);
  return c/(1.+.16*c);
}
`,
};
export default scene;
