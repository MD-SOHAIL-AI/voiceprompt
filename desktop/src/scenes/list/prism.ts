import type { ShaderScene } from "../types";

/** Morning light through cut glass, thrown on a wall. The bands bend as you talk. */
const scene: ShaderScene = {
  kind: "shader",
  drop: [120, 20, 0.8],
  focus: { x: 880, y: 400, zoom: 0.9 },
  code: /* glsl */ `
vec3 band(float t) {
  vec3 c=vec3(0.);
  c+=vec3(1.,.16,.22)*exp(-pow((t-.12)/.10,2.));
  c+=vec3(1.,.62,.10)*exp(-pow((t-.29)/.09,2.));
  c+=vec3(.86,.93,.16)*exp(-pow((t-.43)/.08,2.));
  c+=vec3(.12,.86,.46)*exp(-pow((t-.57)/.09,2.));
  c+=vec3(.10,.55,1.)*exp(-pow((t-.72)/.09,2.));
  c+=vec3(.50,.20,.98)*exp(-pow((t-.88)/.10,2.));
  return c;
}
vec3 scene(vec2 q) {
  float s=pill>.5?46.:760.;
  vec2 p=q/s,far=R/s;
  float n=fbm(p*1.6+2.);
  vec3 c=mix(hx(0xfbf6ee),hx(0xe9e4f0),clamp(p.y*.75+(n-.5)*.35,0.,1.));
  // Leaf and window shadows keep it a wall and not a chart.
  float leaf=S(.50,.62,fbm(vec2(p.x*2.2-p.y*1.1+.04*sin(T*.4),p.y*2.6+p.x*.6)+T*.02));
  c*=1.-.075*leaf*(pill>.5?.4:1.);
  for(int k=0;k<5;k++) {
    float f=float(k);
    float le=lv(fract(.13+f*.23));
    float ang=-.62+f*.115+.03*sin(T*.35+f*2.);
    vec2 a=vec2(cos(ang),sin(ang)),b=vec2(-a.y,a.x);
    vec2 at=vec2(far.x*(.30+.17*f),far.y*(pill>.5?.5:(.66-.10*mod(f*2.,3.))));
    vec2 d=p-at;
    float along=dot(d,a),over=dot(d,b);
    // Uneven glass: the band swells and thins along its way.
    float sw=(pill>.5?.42:.085+.03*h1(f+2.))*(1.+1.5*le)*(.75+.5*n1(along*3.2+f*9.+T*.25));
    over+=.035*sin(along*5.+f*3.+T*.5)*(1.+le);
    float t=over/sw+.5;
    float long1=(pill>.5?1.5:.30+.16*h1(f+5.))*(1.+.55*le);
    float body=S(-.10,.22,t)*S(1.10,.80,t)*S(long1,long1*.25,abs(along));
    vec3 k3=band(t);
    float caust=.72+.42*S(.30,.80,n2(vec2(along*6.+T*.3,over*7.+f*7.)))+.16*sin(over*150.+along*9.);
    vec3 lit=mix(vec3(1.),k3,.72);
    c=mix(c,c*lit*1.02+k3*.12,body*(.42+.42*le)*caust);
    c+=vec3(1.)*.34*exp(-pow((t+.10)/.045,2.))*S(long1,.0,abs(along))*(.5+le);
  }
  return c;
}
`,
};
export default scene;
