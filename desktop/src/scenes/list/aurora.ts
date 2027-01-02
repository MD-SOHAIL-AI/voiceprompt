import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [120, 21, 0.9],
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float H=R.y,x=q.x/R.x,y=1.-q.y/H;
  vec3 c=mix(hx(0x0c2433),hx(0x050b1c),S(.1,.9,y));
  vec2 st=floor(q/(pill>.5?5.:9.));
  float sr=h2(st);
  vec2 sp=fract(q/(pill>.5?5.:9.))-.5;
  if(sr>.955)c+=vec3(.75,.85,1.)*S(.16,.0,length(sp-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*(.3+.7*h2(st+5.));
  float sc=pill>.5?.22:1.;
  for(int i=0;i<3;i++) {
    float fi=float(i);
    float wv=x*(2.2+fi*.5)*(pill>.5?1.6:1.)+fi*3.1;
    float yb=.36+fi*.13+.09*sin(wv*1.9+T*.5+fi)+.05*sin(wv*4.3-fi*2.+T);
    float hgt=(.16+.55*lv(fract(x*.9+fi*.17)))*(1.-.18*fi);
    float r=.45+.55*n1(q.x/(9.*sc+3.)+fi*50.+3.*sin(wv));
    r*=.6+.4*n1(q.x/(34.*sc+4.)+fi*9.);
    float dy=y-yb;
    float I=S(-.02,.012,dy)*exp(-max(dy,0.)/hgt*2.1)*r;
    vec3 k=mix(mix(hx(0x7dffb0),hx(0x25d9b4),S(0.,.35,dy/hgt)),hx(0xa557f0),S(.35,1.25,dy/hgt));
    c+=k*I*(1.05-.26*fi);
  }
  float m1=.2+.17*fbm(vec2(x*3.1+2.,1.))+.05*fbm(vec2(x*13.,4.)),m2=.08+.17*fbm(vec2(x*4.3+7.,2.))+.03*fbm(vec2(x*22.,4.));
  if(pill>.5) {
    m1*=.55;
    m2*=.5;
  }
  vec3 snow=mix(hx(0x0e2b39),hx(0x5fb5ab),.42*S(.4,.75,fbm(q/vec2(26.,40.)*1.4))*S(m1-.12,m1,y));
  c=mix(c,snow,S(.002,-.002,y-m1));
  c=mix(c,mix(hx(0x06121d),hx(0x0a1d29),S(m2-.1,m2,y)),S(.0015,-.0015,y-m2));
  return c;
}
`,
};
export default scene;
