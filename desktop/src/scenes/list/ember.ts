import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [140, 30, 0.8],
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float H=R.y;
  vec2 p=vec2(q.x,H-q.y)/(pill>.5?46.:760.)-vec2(0.,pill>.5?0.:.19*H/760.);
  float x=q.x/R.x;
  float asp=pill>.5?1.:1.;
  vec2 w=vec2(p.x*(pill>.5?1.7:3.2),p.y*(pill>.5?1.3:2.1)-T*1.3);
  float n=fbm(w+vec2(fbm(w*1.3+4.),0.)*1.1);
  float hgt=(pill>.5?.22:.10)+(pill>.5?.62:.36)*lv(x);
  float I=1.-p.y/hgt+ (n-.47)*2.1;
  I=clamp(I,0.,1.);
  I*=S(-.02,.05,p.y+.03);
  float core=pow(I,1.7)*S(1.15,.25,p.y/hgt*.6);
  vec3 bg=mix(hx(0x3a1a12),hx(0x17100f),S(0.,.75,p.y));
  bg+=hx(0xff5a14)*.22*exp(-abs(p.y)*3.2)*(.5+lv(x));
  vec3 c=mix(bg,ramp(core,hx(0x4a120a),hx(0xc22b0c),hx(0xff6a13),hx(0xffbe3d),hx(0xfff3c4)),S(0.,.2,I));
  for(int k=0;k<3;k++) {
    float fk=float(k);
    float cs=(pill>.5?9.:(46.+fk*22.));
    vec2 u=q/cs+vec2(sin(q.y/cs*.7+fk)*.35,T*.7+fk*5.);
    vec2 id=floor(u);
    float r=h2(id+fk*31.);
    if(r>.80) {
      vec2 o2=fract(u)-.5-(vec2(h2(id+2.),h2(id+8.))-.5)*.7;
      float up=S(1.02,.1,p.y);
      c+=mix(hx(0xff7a1e),hx(0xffe19a),h2(id+5.))*S(.075,.0,length(o2*vec2(1.15,.8)))*up*(.5+.8*h2(id+1.));
    }
  }
  return c;
}
`,
};
export default scene;
