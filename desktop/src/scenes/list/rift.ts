import type { ShaderScene } from "../types";

/** Two doors: `z` and `w` are where they meet the top edge of the window. */
const scene: ShaderScene = {
  kind: "shader",
  drop: [132, 27, 0.62],
  pose: ({ w, h, x }, mood) => {
    if (mood === "page") {
      const strip = Math.max(96, Math.min(180, w * 0.13));
      return [w - strip * 0.42, h + 20, w - strip, w + strip * 0.12];
    }
    const top = {
      live: [136, 1044],
      busy: [214, 966],
      home: [322, 858],
      shut: [588, 592],
    }[mood];
    return [w / 2, h - 66, x(top[0]), x(top[1])];
  },
  pillPose: [132, 46, 70, 194],
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 v=g.xy,d=q-v;
  float a=atan(d.x,-d.y),A=atan(g.z-v.x,v.y),B=atan(g.w-v.x,v.y),u=(a-A)/(B-A),rad=length(d)/v.y;
  float env=sqrt(max(0.,sin(PI*clamp(u,0.,1.))));
  float n=.55*n1(u*13.+T)+.3*n1(u*31.+T*2.)+.15*n1(u*70.+T);
  float voice=lv(u);
  n=mix(n,voice,.55);
  env*=.62+.38*S(.05,.5,voice);
  float re=.16+.62*(1.-env*(.35+.65*n));
  float w=(rad-re*.55)/(re*.95+.12);
  w=.12+.9*(1.-exp(-2.1*max(0.,w)));
  w+=(n-.5)*.16*(1.-rad)+(n1(u*150.)-.5)*.05*(1.-rad);
  vec3 c=ramp(w,hx(0x101896),hx(0x2040ec),hx(0x5c96ff),hx(0xb8d6ff),hx(0xf7fbff));
  vec2 e=normalize(vec2(g.z,0)-v),f=normalize(vec2(g.w,0)-v);
  float s=max(dot(d,vec2(e.y,-e.x)),dot(d,vec2(-f.y,f.x)));
  float th=pill>.5?3.4:13.;
  float t=clamp(q.y/v.y,0.,1.);
  vec3 bev=t<.55?mix(hx(0xa9c8ff),hx(0x4a78f0),t/.55):mix(hx(0x4a78f0),hx(0x1b2fae),(t-.55)/.45);
  vec3 face=mix(hx(0x24376f),hx(0x141c34),S(0.,1.,pow(clamp((s-th)/(pill>.5?60.:270.),0.,1.),.6)));
  c=mix(c,bev,S(-.6,.6,s));
  return mix(c,face,S(-.6,.6,s-th));
}
`,
};
export default scene;
