import type { ShaderScene } from "../types";

/** Black fire. The shadow itself rises, and only its edge gives light. */
const scene: ShaderScene = {
  kind: "shader",
  drop: [134, 19, 0.8],
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float s=pill>.5?46.:760.;
  vec2 p=vec2(q.x,R.y-q.y)/s;
  float x=q.x/R.x;
  vec3 c=mix(hx(0x1b1140),hx(0x07060f),S(0.,.85,p.y));
  c+=hx(0x3a1fa0)*.34*exp(-p.y*1.9)*(.4+lv(x));
  // Three curtains, the nearest one last.
  for(int k=0;k<3;k++) {
    float f=float(k);
    float sc=pill>.5?1.5:(2.4+f*.55);
    vec2 w=vec2(p.x*sc+f*11.,p.y*sc*.62-T*(.34+.16*f));
    float warp=fbm(w*1.15+f*4.);
    float n=fbm(vec2(w.x+warp*1.3,w.y+warp*.5));
    float le=lv(clamp(x+(warp-.5)*.12,0.,1.));
    float top=(pill>.5?.16+.75*le:(.20+.05*f)+(.40-.05*f)*le)*(1.-.12*f)*(.62+.9*n);
    // Tongues pull to a point as they rise.
    float tongue=pow(n1(p.x*(pill>.5?3.2:7.5)+f*5.+warp*2.2),1.5);
    float edge=top*(.55+.75*tongue)-p.y;
    float in1=S(-.006,.012,edge);
    float rim=exp(-abs(edge)/(pill>.5?.05:.0085))+.42*exp(-abs(edge)/(pill>.5?.16:.040));
    vec3 lit=mix(hx(0x5b3bff),hx(0x6fe0ff),clamp(tongue*1.2+le*.35-.25,0.,1.));
    lit=mix(lit,hx(0xe9dcff),.55*S(.5,1.,le*tongue*1.8));
    vec3 body=mix(hx(0x05040b),hx(0x140c30),S(.0,.5,edge)*(.35+.65*n));
    body+=hx(0x4a2be0)*.30*pow(S(.45,.75,n),2.)*S(.3,.0,edge);
    c=mix(c,body,in1*(.80+.09*f));
    c+=lit*rim*(.34+.95*le)*mix(.55,1.,f/2.);
  }
  // Embers of the same cold light.
  for(int k=0;k<3;k++) {
    float cs=pill>.5?8.:(34.+float(k)*21.);
    vec2 u=q/cs+vec2(sin(q.y/cs*.6+float(k))*.4,T*(.55+.2*float(k))+float(k)*5.);
    vec2 id=floor(u);
    if(h2(id+float(k)*31.)>.87) {
      vec2 o2=fract(u)-.5-(vec2(h2(id+2.),h2(id+8.))-.5)*.7;
      c+=mix(hx(0x7a5bff),hx(0x9defff),h2(id+5.))*S(.10,.0,length(o2*vec2(1.3,.7)))*S(1.,.15,p.y)*(.35+.8*lv(x));
    }
  }
  return c;
}
`,
};
export default scene;
