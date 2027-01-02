import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [132, 23, 0.85],
  pose: ({ x, y }) => [x(880), y(390), 0.36, 0.93],
  pillPose: [134, 23, 1, 0],
  focus: { x: 880, y: 390, zoom: 0.62 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float sc=pill>.5?.075:1.;
  vec3 c=mix(hx(0xf3fbf8),hx(0xd3ece6),S(.1,1.2,length((q-vec2(R.x*.35,R.y*.2))/R.x)));
  vec2 ax=normalize(vec2(g.z,g.w));
  vec2 d=q-g.xy;
  float u=dot(d,ax),v=dot(d,vec2(-ax.y,ax.x));
  float st=34.*sc*(pill>.5?1.5:1.),A0=150.*sc;
  for(int pass=0;pass<2;pass++) {
    float k0=floor(u/st+.5);
    for(int j=-3;j<=3;j++) {
      float k=k0+float(j);
      float ph=k*.36+T*.9;
      float A=A0*(.72+.55*lv(fract(k*.043+.5)));
      float s=sin(ph),cz=cos(ph);
      vec2 P=vec2(k*st,A*s),Q=vec2(k*st,-A*s);
      if(pass==0) {
        float t=clamp((v+A*abs(s))/(2.*A*abs(s)+.01),0.,1.);
        float dl=abs(u-k*st);
        float ins=step(abs(v),A*abs(s));
        float side=s>0.?t:1.-t;
        vec3 rc=mix(mod(k,2.)<1.?hx(0xff7a66):hx(0xffc04d),mod(k,2.)<1.?hx(0x2fb7a6):hx(0x3a7bd5),S(.49,.51,side));
        float wd=4.6*sc*(pill>.5?1.5:1.);
        float shade=.72+.28*(1.-pow(dl/wd,2.));
        c=mix(c,rc*shade,S(.6,-.6,dl-wd)*ins*.95);
      }
    }
    for(int j=-3;j<=3;j++)for(int m=0;m<2;m++) {
      float k=k0+float(j);
      float sg=m==0?1.:-1.;
      float ph=k*.36+T*.9;
      float A=A0*(.72+.55*lv(fract(k*.043+.5)));
      float z=cos(ph)*sg;
      if((pass==0)!=(z<0.))continue;
      vec2 P=vec2(k*st,A*sin(ph)*sg);
      float rad=(17.+6.*z)*sc*(pill>.5?1.5:1.);
      vec2 e=vec2(u,v)-P;
      float l=length(e);
      vec2 es=e.x*ax+e.y*vec2(-ax.y,ax.x);
      vec3 bc=m==0?hx(0x0f8f86):hx(0x14506e);
      float nz=sqrt(max(0.,1.-l*l/(rad*rad)));
      float li=dot(vec3(es/rad,nz),normalize(vec3(-.5,-.65,.6)));
      vec3 sp=bc*(.42+.75*max(li,0.))+pow(max(li,0.),24.)*.75;
      sp=mix(sp,hx(0xd9efe9),.34*(.5-.5*z));
      c*=1.-.13*S(rad*1.7,rad*.8,length(e-vec2(3.,8.)*sc));
      c=mix(c,sp,S(.7,-.7,l-rad));
    }
  }
  return c;
}
`,
};
export default scene;
