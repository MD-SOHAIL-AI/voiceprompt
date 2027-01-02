import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [152, 23, 0.85],
  code: /* glsl */ `
vec3 lights(vec2 q) {
  float H=R.y,y=q.y/H;
  vec3 c=mix(hx(0x0c1a2c),hx(0x1f3040),S(.1,1.,y));
  for(int k=0;k<3;k++) {
    float fk=float(k);
    float cs=(pill>.5?12.:(96.-fk*22.));
    vec2 u=q/cs+fk*3.37;
    vec2 b=floor(u);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++) {
      vec2 id=b+vec2(i,j);
      float r=h2(id+fk*17.);
      vec2 ce=(id+.5+(vec2(h2(id+2.),h2(id+7.))-.5)*.8-fk*3.37)*cs;
      float lvx=lv(clamp(ce.x/R.x,0.,1.));
      float top=1.-(.16+.86*lvx);
      if(r<.42||ce.y/H<top)continue;
      float rad=cs*(.24+.26*h2(id+4.));
      float dd=length(q-ce);
      float pick=h2(id+11.);
      vec3 k2=pick<.45?hx(0xffa63d):pick<.62?hx(0xff5e4a):pick<.82?hx(0x3fd6c4):hx(0xd8ecff);
      float disc=S(rad+cs*.045,rad-cs*.045,dd);
      c+=k2*disc*(.16+.30*h2(id+9.))*(.72+.5*S(rad*.7,rad,dd));
    }
  }
  return c;
}
vec3 scene(vec2 q) {
  vec3 c=lights(q);
  float cs=pill>.5?15.:104.;
  for(int k=0;k<2;k++) {
    float s=k==0?cs:cs*.46;
    vec2 u=q/s+float(k)*9.1;
    vec2 id=floor(u);
    float r=h2(id+40.);
    if(r>(k==0?.60:.80)) {
      vec2 ce=(vec2(h2(id+1.),h2(id+6.))-.5)*.5;
      vec2 d=fract(u)-.5-ce;
      d.y*=.86;
      d.x*=1.+.35*d.y;
      float rd=.08+.16*h2(id+13.);
      float l=length(d);
      if(l<rd) {
        vec2 n=d/rd;
        float pk=h2(id+21.);
        vec3 gl=pk<.45?hx(0xffb055):pk<.6?hx(0xff7a5e):pk<.85?hx(0x58e0cf):hx(0xdcefff);
        vec3 rf=mix(hx(0x0a1524),gl,S(.35,-.85,n.y+.25*n.x*n.x)*.8)*.75+.12;
        rf=mix(rf,vec3(dot(rf,vec3(.33))),.45);
        float z=sqrt(max(0.,1.-dot(n,n)));
        c=mix(c,rf*mix(.35,1.,S(0.,.5,z)),S(rd,rd*.84,l));
        c+=.75*S(.24,.0,length(n-vec2(-.34,-.46)));
      }
    }
    if(k==0&&r>.86) {
      float tx=abs(fract(u).x-.5-(h2(id+1.)-.5)*.5);
      float ty=fract(u).y;
      c=mix(c,c*1.18+.015,S(.05,.03,tx)*S(.5,.1,ty));
    }
  }
  return c;
}
`,
};
export default scene;
