import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [190, 19, 0.8],
  pose: ({ y, w }) => [w - 100, y(170), 0, 0.87],
  pillPose: [196, 11, 0, 0.9],
  focus: { x: 1080, y: 400, zoom: 1 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  float P=pill>.5?2.:8.;
  vec2 p=floor(q/P);
  vec2 G=floor(R/P);
  float y=p.y/G.y;
  float di=mod(p.x+p.y,2.)*.5+mod(p.x*2.+p.y*3.,4.)*.12;
  float b=floor(y*7.+di*.9);
  vec3 c=mix(hx(0x3aa0f0),hx(0xbdeaff),clamp(b/5.,0.,1.));
  vec2 sn=p-floor(g.xy/P);
  float sr=max(abs(sn.x),abs(sn.y))+.42*min(abs(sn.x),abs(sn.y));
  float SR=pill>.5?5.:9.;
  if(sr<SR)c=hx(0xffd83d);
  if(sr<SR-2.5)c=hx(0xfff08a);
  for(int k=0;k<4;k++) {
    float fk=float(k);
    vec2 o1=vec2(floor(G.x*(.12+.27*fk+.04*sin(fk*9.))+T*2.),floor(G.y*(.17+.13*h1(fk+2.))));
    vec2 e=p-o1;
    float cw=pill>.5?9.:14.;
    bool cl=(e.y>=0.&&e.y<3.&&abs(e.x)<cw)||(e.y>=-3.&&e.y<0.&&abs(e.x+2.)<cw*.62)||(e.y>=-5.&&e.y<-3.&&abs(e.x-1.)<cw*.34);
    if(cl&&pill<.5)c=e.y>=2.?hx(0xcfe6f7):hx(0xffffff);
  }
  float m=G.y*(.60-.20*n1(p.x/ (pill>.5?14.:19.)+3.)-.05*n1(p.x/5.));
  m=floor(m);
  if(p.y>=m) {
    c=hx(0x7f9fe0);
    if(p.y<m+4.+floor(3.*h1(floor(p.x/3.)))&&m<G.y*.50)c=hx(0xffffff);
    else if(mod(p.x+p.y,2.)<1.&&h2(floor(p/3.))>.6)c=hx(0x6d8bd0);
  }
  float bwid=pill>.5?5.:7.;
  float ci=floor(p.x/bwid);
  float le=lv((ci+.5)*bwid/G.x);
  float bs=pill>.5?3.:6.;
  float gy=floor(G.y*g.w);
  float ht=floor(1.+le*(pill>.5?4.:6.5))*bs;
  float gt=gy-ht;
  if(p.y>=gt) {
    float Y=p.y-gt;
    vec2 in2=vec2(mod(p.x,bwid),mod(Y,bs));
    vec3 di2=mix(hx(0xb8683a),hx(0x9c5230),step(.6,h2(floor(p/2.))));
    c=di2;
    if(Y<bs) {
      c=Y<2.+step(.5,h1(p.x+7.))?hx(0x5fd24a):c;
      if(Y<1.)c=hx(0x9af06b);
    }
    if(in2.x<1.||in2.y>bs-2.)c*=.80;
  }
  if(p.y>=gy) {
    float Y=p.y-gy;
    c=Y<2.+step(.5,h1(p.x))?hx(0x3fae3a):mix(hx(0x7a3f26),hx(0x693420),step(.7,h2(floor(p/3.))));
    if(Y<1.)c=hx(0x78e05a);
  }
  return c;
}
`,
};
export default scene;
