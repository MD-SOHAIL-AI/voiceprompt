import type { ShaderScene } from "../types";

/** Paper lanterns rise over still water. Louder words light more of them. */
const scene: ShaderScene = {
  kind: "shader",
  drop: [142, 21, 0.75],
  focus: { x: 860, y: 420, zoom: 1.1 },
  code: /* glsl */ `
vec3 sky(float y){return ramp(y,hx(0x0f1030),hx(0x1d1a4a),hx(0x3a2560),hx(0x7a3a62),hx(0xc9684f));}
vec4 lamps(vec2 q,float shore) {
  vec3 sum=vec3(0.);float body=0.;
  for(int k=0;k<4;k++) {
    float fk=float(k),sz=pill>.5?(9.+fk*5.):mix(20.,64.,fk/3.);
    vec2 cell=vec2(sz*(pill>.5?4.4:4.2),sz*(pill>.5?3.2:4.9));
    vec2 u=q/cell+vec2(fk*.37,T*(.055+.025*fk)*(pill>.5?1.6:1.));
    vec2 id=floor(u),f=fract(u)-.5;
    float r=h2(id+fk*19.);
    if(r<(pill>.5?.42:.50))continue;
    vec2 o2=(vec2(h2(id+3.),h2(id+7.))-.5)*vec2(.44,.36);
    o2.x+=.05*sin(T*.9+r*40.);
    vec2 p=(f-o2)*cell/sz;
    float up=clamp((id.y+.5+o2.y-vec2(0.,T*(.055+.025*fk)*(pill>.5?1.6:1.)).y)*cell.y/R.y,0.,1.);
    float l=.45+.75*lv(clamp(q.x/R.x+(r-.5)*.2,0.,1.));
    // A lantern is a rounded box, wider at the top, with a flame inside.
    float w=.36+.07*S(.42,-.42,p.y);
    vec2 b=abs(p)-vec2(w-.12,.32);
    float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.12;
    float in1=S(.03,-.03,d);
    float fl=exp(-dot((p-vec2(0.,.24))*vec2(1.5,1.),(p-vec2(0.,.24))*vec2(1.5,1.))*4.5);
    vec3 paper=mix(hx(0xe8622c),hx(0xffd27a),clamp(fl*1.1*l+.12,0.,1.));
    paper=mix(paper,hx(0xfff3cf),clamp(fl*l-.55,0.,1.));
    paper*=1.-.16*S(.02,.0,abs(abs(p.x)-.17))*in1;
    float dim=mix(.55,1.,fk/3.);
    sum=mix(sum,paper*dim*(.72+.4*l),in1);
    body=max(body,in1);
    sum+=hx(0xff8a3c)*exp(-max(d,0.)*3.4)*.30*l*dim*(1.-in1);
  }
  return vec4(sum,body);
}
vec3 scene(vec2 q) {
  float H=R.y,shore=pill>.5?.93:.80;
  float y=q.y/H;
  vec2 st=floor(q/9.);
  if(y<shore) {
    vec3 c=sky(pow(y/shore,1.7));
    if(h2(st)>.985&&pill<.5)c+=.7*h2(st+4.)*S(.2,.0,length(fract(q/9.)-.5))*S(.6,.0,y);
    float hill=shore-.035-.05*n1(q.x/R.x*5.+3.)-.02*n1(q.x/R.x*19.);
    vec4 l=lamps(q,shore);
    c=mix(c,vec3(0.),0.);
    c=mix(c+l.rgb*(1.-l.a),l.rgb,l.a);
    if(pill<.5)c=mix(c,hx(0x120f2c),S(-.002,.002,y-hill));
    return c;
  }
  float deep=(y-shore)/(1.-shore);
  float wob=(n2(vec2(q.x/70.,q.y/5.-T*1.2))-.5)*mix(8.,40.,deep);
  vec2 m=vec2(q.x+wob,(shore-(y-shore)*1.9)*H);
  vec3 c=sky(pow(clamp(m.y/H/shore,0.,1.),1.7))*.55;
  vec4 l=lamps(m,shore);
  c=c*.8+l.rgb*.62;
  c+=hx(0xffb070)*.10*S(.62,.9,n2(vec2(q.x/46.,q.y/2.6-T*2.)));
  return mix(hx(0x0b0a22),c,mix(1.,.55,deep));
}
`,
};
export default scene;
