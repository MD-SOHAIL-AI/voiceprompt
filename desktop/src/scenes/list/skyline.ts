import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [140, 20, 0.85],
  pose: ({ x, y }) => [x(800), y(330), 0, 0.76],
  pillPose: [134, 20, 0, 0.9],
  focus: { x: 1090, y: 400, zoom: 1 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float y=q.y/R.y,sc=pill>.5?46.:760.;
  float gd=g.w;
  vec3 c=y<gd?ramp(y/gd,hx(0x120a2e),hx(0x3b1457),hx(0xa02a6c),hx(0xff6b5e),hx(0xffb36b)):hx(0x0a0820);
  vec2 qq=q;
  float rf=0.;
  if(y>gd) {
    rf=1.;
    float dy=(q.y-gd*R.y);
    qq.y=gd*R.y-dy*1.7;
    qq.x+=sin(dy/sc*150.+T*3.)*dy*.05;
    c=ramp(max(0.,qq.y/R.y/gd),hx(0x120a2e),hx(0x3b1457),hx(0xa02a6c),hx(0xff6b5e),hx(0xffb36b));
  }
  vec2 sd=(qq-vec2(g.x,g.y))/sc;
  float sl=length(sd);
  c=mix(c,hx(0xffe2a8),S(.105,.103,sl)*(pill>.5?0.:1.));
  c+=hx(0xff9a6b)*.35*exp(-sl*4.);
  for(int k=0;k<4;k++) {
    float f=float(k)/3.;
    float bw=mix(.030,.105,f)*sc*(pill>.5?2.2:1.);
    float u=qq.x/bw+f*37.3;
    float id=floor(u);
    float fx=fract(u);
    float h=(mix(.20,.15,f)+mix(.20,.24,f)*h1(id+f*91.)*(.35+1.1*lv(clamp(qq.x/R.x,0.,1.)*.0+clamp((id-f*37.3+.5)*bw/R.x,0.,1.))));
    float top=gd-h;
    float yy=qq.y/R.y;
    float an=(h1(id+7.)>.6&&abs(fx-.5)<.02+.01*f)?.035:0.;
    float in1=step(top-an,yy)*step(.03,fx)*step(fx,.97);
    if(yy>top-an*0.) {
    }
    if(in1>.5&&yy<gd) {
      vec3 b=mix(hx(0x8a2f78),hx(0x0d0a26),pow(f,.6));
      b=mix(b,hx(0xff6b7a),.30*(1.-f)*S(top,gd,yy));
      vec2 wn=vec2(fx*mix(5.,9.,f),(yy-top)*R.y/(mix(6.,11.,f)*sc/760.*(pill>.5?1.6:1.)));
      vec2 wi=floor(wn);
      vec2 wf=fract(wn);
      float lt=h2(wi+id*13.+f*7.);
      if(yy>top+.006&&lt>.52&&wf.x>.22&&wf.x<.80&&wf.y>.26&&wf.y<.74&&fx>.07&&fx<.93)b=mix(b,lt>.9?hx(0x5ff2ff):lt>.72?hx(0xffd27a):hx(0xff7fb0),mix(.35,.95,f)*(.5+.6*h2(wi+3.)));
      c=b;
    }
    float ly=gd-(.10+.085*float(k));
    float tr=abs(qq.y/R.y-ly)*R.y;
    float sg=fract(qq.x/sc*1.3*(k%2==0?1.:-1.)+h1(float(k))*5.+T*.4);
    if(y<gd)c+=(k%2==0?hx(0xff5f8f):hx(0x6ff0ff))*S(1.3*sc/760.*(pill>.5?3.:1.),.0,tr)*S(.72,1.,sg)*.9*(pill>.5?0.:1.);
  }
  if(rf>.5)c=c*mix(.62,.12,S(0.,.20,y-gd))+.0;
  return c;
}
`,
};
export default scene;
