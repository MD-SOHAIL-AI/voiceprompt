import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [139, 24, 0.8],
  // Fewer rows on a small window, so that the bars never reach the words.
  pose: ({ w, h }) => [
    44,
    h - 196,
    w - 88,
    Math.max(6, Math.min(18, Math.floor((h * 0.53 - 196) / 12))),
  ],
  pillPose: [74, 38, 130, 9],
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 u=q/R*2.-1.;
  float v=1.-.42*pow(length(u*vec2(.75,.85)),3.);
  vec3 c=hx(0x1c0d02)*(.7+.7*exp(-dot(u,u)*1.2));
  vec2 cs=pill>.5?vec2(5.,3.1):vec2(16.,12.);
  float X=floor((q.x-g.x)/cs.x),N=floor(g.z/cs.x);
  float hh=0.;
  if(X>=0.&&X<N) {
    float le=lv((X+.5)/N);
    float n=floor(le*g.w+1.);
    float Y=floor((g.y-q.y)/cs.y);
    vec2 f=vec2(fract((q.x-g.x)/cs.x),fract((g.y-q.y)/cs.y));
    if(Y>=0.&&Y<g.w) {
      float on=Y<n?1.:.10;
      float bx=S(.0,.10,f.x)*S(.86,.76,f.x)*S(.0,.12,f.y)*S(.84,.70,f.y);
      c+=hx(0xffab1f)*bx*on*(Y==n-1.?1.25:.80);
      hh=on*bx;
    }
    float gl=exp(-abs((g.y-q.y)/cs.y-n*.5)/(n*.6+.8));
    c+=hx(0xff8a00)*.16*gl*le;
  }
  float sl=.80+.20*sin(q.y*(pill>.5?6.:2.0944));
  c*=sl;
  c*=v;
  c+=hx(0xffb84a)*.035*exp(-pow((fract(q.y/R.y-T*.1)-.5)*5.,2.));
  return c;
}
`,
};
export default scene;
