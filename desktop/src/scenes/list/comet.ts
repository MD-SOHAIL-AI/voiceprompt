import type { ShaderScene } from "../types";

/** One long visitor. Its two tails stretch with your voice. */
const scene: ShaderScene = {
  kind: "shader",
  drop: [202, 23, 0.95],
  pose: ({ x, y, r }) => [x(910), y(214), r(1), 0],
  pillPose: [206, 23, 0.2, 0],
  focus: { x: 910, y: 214, zoom: 0.8 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float s=pill>.5?.17:g.z;
  vec2 d=(q-g.xy)/max(s,.001);
  float ca=pill>.5?1.:cos(.40),sa=pill>.5?0.:sin(.40);
  // u runs back along the tail, v across it.
  float u=-(d.x*ca-d.y*sa),v=d.x*sa+d.y*ca;
  float y=q.y/R.y;
  vec3 c=mix(hx(0x050b1c),hx(0x0c2340),S(0.,1.,y+(fbm(q/(R.y*.6))-.5)*.5));
  for(int k=0;k<2;k++) {
    float cell=k==0?8.:21.;
    vec2 st=floor(q/cell);
    float r=h2(st+float(k)*9.);
    if(r>.965&&pill<.5) {
      float tw=.65+.35*sin(T*1.6+r*900.);
      c+=mix(vec3(.75,.88,1.),vec3(1.,.86,.7),h2(st+2.))*S(k==0?.16:.09,.0,length(fract(q/cell)-.5-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*tw*(k==0?.55:1.);
    }
  }
  float lev=.35*(L[4]+L[12]+L[20])+.12;
  float reach=(pill>.5?820.:640.)*(1.+.75*lev);
  if(u>-60.) {
    float k=clamp(u/reach,0.,1.2);
    // Dust: broad, warm, curving away.
    float bend=v-(pill>.5?0.:150.)*k*k;
    float wd=12.+155.*pow(k,.85);
    float le=lv(clamp(1.-k,0.,1.));
    float grain=.55+.75*fbm(vec2(u/170.-T*.7,bend/(24.+90.*k)+3.));
    float dust=exp(-pow(bend/wd,2.)*1.6)*exp(-k*2.1)*S(-20.,25.,u)*grain*(.55+.75*le);
    c+=mix(hx(0xfff0cf),hx(0xff9d5c),S(.0,.75,k))*dust*.95;
    // Ion: thin, blue and straight, made of strands.
    float sv=v+(pill>.5?0.:58.)*k;
    float strand=0.;
    for(int i=0;i<4;i++) {
      float fi=float(i)-1.5;
      float off=fi*(5.+36.*k)+(9.+22.*k)*sin(u/92.-T*2.2+fi*1.9)*(.3+le);
      strand+=exp(-pow((sv-off)/(2.2+9.*k),2.));
    }
    c+=hx(0x5cc8ff)*strand*exp(-k*1.75)*S(-10.,30.,u)*(.35+.6*le);
    // Sparks let go of the head.
    vec2 g2=vec2((u-T*150.)/34.,bend/(18.+42.*k));
    vec2 id=floor(g2);
    if(h2(id)>.86)c+=hx(0xfff6e0)*S(.16,.0,length((fract(g2)-.5)*vec2(.6,1.)))*exp(-pow(bend/(wd*1.1),2.))*exp(-k*2.)*.9*S(0.,60.,u);
  }
  float r=length(d*vec2(1.,1.));
  c+=hx(0x9be4ff)*.85*exp(-r/(34.*(1.+.6*lev)))+hx(0x3f9cff)*.30*exp(-r/130.);
  c=mix(c,vec3(1.),S(13.,6.,r));
  c+=vec3(1.)*exp(-r/9.)*.8;
  return c;
}
`,
};
export default scene;
