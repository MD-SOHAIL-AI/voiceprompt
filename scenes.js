const HEAD=`#version 300 es
precision highp float;
uniform vec2 R;uniform float px,T,pill;uniform vec4 g;uniform float L[32];out vec4 o;
#define PI 3.14159265
#define S(a,b,x) smoothstep(a,b,x)
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
float lv(float x){x=clamp(x,0.,1.)*30.99;int i=int(x);return mix(L[i],L[i+1],fract(x));}
vec3 hx(int c){return vec3(float((c>>16)&255),float((c>>8)&255),float(c&255))/255.;}
vec3 ramp(float v,vec3 a,vec3 b,vec3 c,vec3 d,vec3 e){v=clamp(v,0.,1.)*4.;return v<1.?mix(a,b,v):v<2.?mix(b,c,v-1.):v<3.?mix(c,d,v-2.):mix(d,e,v-3.);}
`;
const TAIL=`
void main(){vec2 q=vec2(gl_FragCoord.x,R.y*px-gl_FragCoord.y)/px;vec3 c=scene(q);c+=(h2(gl_FragCoord.xy)-.5)/255.*1.5;o=vec4(c,1);}`;
const SCENES={
rift:`vec3 scene(vec2 q){vec2 v=g.xy,d=q-v;float a=atan(d.x,-d.y),A=atan(g.z-v.x,v.y),B=atan(g.w-v.x,v.y),u=(a-A)/(B-A),rad=length(d)/v.y;
 float env=sqrt(max(0.,sin(PI*clamp(u,0.,1.))));float n=.55*n1(u*13.+T)+.3*n1(u*31.+T*2.)+.15*n1(u*70.+T);n=mix(n,lv(u),.25);
 float re=.16+.62*(1.-env*(.35+.65*n));float w=(rad-re*.55)/(re*.95+.12);w=.12+.9*(1.-exp(-2.1*max(0.,w)));w+=(n-.5)*.16*(1.-rad)+(n1(u*150.)-.5)*.05*(1.-rad);
 vec3 c=ramp(w,hx(0x101896),hx(0x2040ec),hx(0x5c96ff),hx(0xb8d6ff),hx(0xf7fbff));
 vec2 e=normalize(vec2(g.z,0)-v),f=normalize(vec2(g.w,0)-v);float s=max(dot(d,vec2(e.y,-e.x)),dot(d,vec2(-f.y,f.x)));float th=pill>.5?3.4:13.;
 float t=clamp(q.y/v.y,0.,1.);vec3 bev=t<.55?mix(hx(0xa9c8ff),hx(0x4a78f0),t/.55):mix(hx(0x4a78f0),hx(0x1b2fae),(t-.55)/.45);
 vec3 face=mix(hx(0x24376f),hx(0x141c34),S(0.,1.,pow(clamp((s-th)/(pill>.5?60.:270.),0.,1.),.6)));
 c=mix(c,bev,S(-.6,.6,s));return mix(c,face,S(-.6,.6,s-th));}`,
aurora:`vec3 scene(vec2 q){float H=R.y,x=q.x/R.x,y=1.-q.y/H;vec3 c=mix(hx(0x0c2433),hx(0x050b1c),S(.1,.9,y));
 vec2 st=floor(q/(pill>.5?5.:9.));float sr=h2(st);vec2 sp=fract(q/(pill>.5?5.:9.))-.5;if(sr>.955)c+=vec3(.75,.85,1.)*S(.16,.0,length(sp-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*(.3+.7*h2(st+5.));
 float sc=pill>.5?.22:1.;
 for(int i=0;i<3;i++){float fi=float(i);float wv=x*(2.2+fi*.5)*(pill>.5?1.6:1.)+fi*3.1;float yb=.36+fi*.13+.09*sin(wv*1.9+T*.5+fi)+.05*sin(wv*4.3-fi*2.+T);float hgt=(.16+.55*lv(fract(x*.9+fi*.17)))*(1.-.18*fi);
  float r=.45+.55*n1(q.x/(9.*sc+3.)+fi*50.+3.*sin(wv));r*=.6+.4*n1(q.x/(34.*sc+4.)+fi*9.);
  float dy=y-yb;float I=S(-.02,.012,dy)*exp(-max(dy,0.)/hgt*2.1)*r;vec3 k=mix(mix(hx(0x7dffb0),hx(0x25d9b4),S(0.,.35,dy/hgt)),hx(0xa557f0),S(.35,1.25,dy/hgt));c+=k*I*(1.05-.26*fi);}
 float m1=.2+.17*fbm(vec2(x*3.1+2.,1.))+.05*fbm(vec2(x*13.,4.)),m2=.08+.17*fbm(vec2(x*4.3+7.,2.))+.03*fbm(vec2(x*22.,4.));if(pill>.5){m1*=.55;m2*=.5;}
 vec3 snow=mix(hx(0x0e2b39),hx(0x5fb5ab),.42*S(.4,.75,fbm(q/vec2(26.,40.)*1.4))*S(m1-.12,m1,y));c=mix(c,snow,S(.002,-.002,y-m1));c=mix(c,mix(hx(0x06121d),hx(0x0a1d29),S(m2-.1,m2,y)),S(.0015,-.0015,y-m2));return c;}`,
tide:`vec3 scene(vec2 q){float x=q.x/R.x,y=q.y/R.y;vec3 c=mix(hx(0x0a3a4c),hx(0x2f8d8e),S(0.,.62,y));vec2 m=vec2(g.x,g.y);float md=length(q-m);c+=hx(0xd6fff0)*(.30*exp(-md/(g.z*1.7)));c=mix(c,hx(0xf4fff6),S(g.z+.8,g.z-.8,md));
 for(int i=0;i<8;i++){float f=float(i)/7.;float b=mix(g.w,pill>.5?.95:.80,pow(f,.9));float k=mix(9.,3.4,f)*(pill>.5?1.5:1.);float am=mix(.012,.05,f);float X=x*k+f*17.3;
  float hh=lv(fract(x*.62+f*.37));float e=b-am*(sin(X+T*(.6+f))+.45*sin(X*2.3-f*5.+T))-(.03+.17*f*(1.-.45*f))*hh*(pill>.5?1.6:1.);float d=(y-e)*R.y;
  vec3 top=mix(hx(0x3fb3a8),hx(0x0d5f7a),f),bot=mix(hx(0x1b7f8a),hx(0x02202c),S(0.,.85,f));vec3 wc=mix(top,bot,S(0.,mix(26.,86.,f)*(pill>.5?.25:1.),d));
  wc+=hx(0xe9fff4)*(.85*exp(-max(d,0.)/(pill>.5?.7:1.6))+.22*exp(-max(d,0.)/(pill>.5?2.5:11.)))*(.25+.75*hh)*mix(1.,.55,f);
  c=mix(c,wc,S(-.7,.7,d));}
 return c;}`,
ember:`vec3 scene(vec2 q){float H=R.y;vec2 p=vec2(q.x,H-q.y)/(pill>.5?46.:760.);float x=q.x/R.x;float asp=pill>.5?1.:1.;
 vec2 w=vec2(p.x*(pill>.5?1.7:3.2),p.y*(pill>.5?1.3:2.1)-T*1.3);float n=fbm(w+vec2(fbm(w*1.3+4.),0.)*1.1);float hgt=(pill>.5?.22:.10)+(pill>.5?.62:.40)*lv(x);
 float I=1.-p.y/hgt+ (n-.47)*2.1;I=clamp(I,0.,1.);I*=S(-.02,.05,p.y+.03);float core=pow(I,1.7)*S(1.15,.25,p.y/hgt*.6);
 vec3 bg=mix(hx(0x3a1a12),hx(0x17100f),S(0.,.75,p.y));bg+=hx(0xff5a14)*.22*exp(-p.y*3.2)*(.5+lv(x));
 vec3 c=mix(bg,ramp(core,hx(0x4a120a),hx(0xc22b0c),hx(0xff6a13),hx(0xffbe3d),hx(0xfff3c4)),S(0.,.2,I));
 for(int k=0;k<3;k++){float fk=float(k);float cs=(pill>.5?9.:(46.+fk*22.));vec2 u=q/cs+vec2(sin(q.y/cs*.7+fk)*.35,T*.7+fk*5.);vec2 id=floor(u);float r=h2(id+fk*31.);if(r>.80){vec2 o2=fract(u)-.5-(vec2(h2(id+2.),h2(id+8.))-.5)*.7;float up=S(1.02,.1,p.y);c+=mix(hx(0xff7a1e),hx(0xffe19a),h2(id+5.))*S(.075,.0,length(o2*vec2(1.15,.8)))*up*(.5+.8*h2(id+1.));}}
 return c;}`,
eclipse:`vec3 scene(vec2 q){vec2 d=q-g.xy;float r=length(d),a=atan(d.y,d.x),R0=g.z;vec3 c=mix(hx(0x0d1a22),hx(0x05080d),S(R0*.8,R0*3.4,r));
 vec2 st=floor(q/11.);float sr=h2(st);if(sr>.972&&pill<.5)c+=vec3(.8,.9,1.)*S(.14,.0,length(fract(q/11.)-.5-(vec2(h2(st+3.),h2(st+9.))-.5)*.6))*h2(st+5.)*.8;
 float e=max(r-R0,0.)/R0;vec2 cs=vec2(cos(a),sin(a));float lev=lv(abs(a)/PI);float big=.5*n2(cs*1.7+3.)+.5*lev;float len=.06+.62*big*big*1.45;
 float w=a+.10*(n2(vec2(e*1.6,3.)+cs*1.5)-.5);vec2 cw=vec2(cos(w),sin(w));float fil=.35*n2(cw*7.+vec2(e*.5))+.35*n2(cw*21.+e*.6)+.3*n2(cw*58.+e);fil=pow(fil*1.55,2.1);
 float I=exp(-e/len)*(.3+1.0*fil)+.55*exp(-e/.035);vec3 k=mix(hx(0xffffff),hx(0x9fd3df),S(0.,.5,e));k=mix(k,hx(0xf3cf8e),.5*S(.45,.8,n2(cs*2.3+9.)));c+=k*I*S(-1.,.6,r-R0)*1.05;
 c+=hx(0xff5a7a)*1.3*exp(-e/.012)*S(.72,.86,n2(cs*6.+2.));
 c=mix(hx(0x05090d)+.035*vec3(.6,.85,1.)*S(.5,1.,r/R0),c,S(-.8,.8,r-R0));return c;}`,
vinyl:`vec3 scene(vec2 q){vec2 d=q-g.xy;float r=length(d),a=atan(d.y,d.x),R0=g.z;vec3 bg=hx(0xf6b81a);vec2 ds=d-vec2(R0*.03,R0*.06);bg*=1.-.34*S(R0*1.09,R0*.93,length(ds));
 float gr=R0*(pill>.5?.012:.0068);float lev=lv(fract(a/PI*.5+.5))*S(.40,.55,r/R0)*S(.99,.9,r/R0);float rr=r+lev*R0*.028*sin(a*38.+r*.05);
 float gv=.5+.5*sin(rr/gr*2.*PI*.5);vec3 c=hx(0x15120f)*(.72+.5*gv);
 for(int i=0;i<2;i++){float th=float(i)*PI+.62;float al=cos(a-th);float sp=pow(max(al,0.),46.)+.35*pow(max(al,0.),9.);vec3 sh=mix(vec3(1.,.93,.82),.55+.45*cos(6.283*(r/R0*1.3+al*7.+vec3(0.,.33,.67))),.42);c+=sh*sp*(.16+.55*gv)*.62;}
 float bands=S(.004,.0,abs(r/R0-.62))+S(.004,.0,abs(r/R0-.81));c=mix(c,hx(0x0b0908),.85*bands);c+=.10*S(.985,.995,r/R0);
 float lb=.36;vec3 lab=hx(0xe8402a);lab=mix(lab,hx(0xc92f1c),S(.0,.006,.004-abs(r/R0-lb*.93)));c=mix(lab,c,S(-.7,.7,r-R0*lb));c=mix(bg,c,S(-.7,.7,r-R0*.022));
 return mix(c,bg,S(-.7,.7,r-R0));}`,
monsoon:`vec3 lights(vec2 q){float H=R.y,y=q.y/H;vec3 c=mix(hx(0x0c1a2c),hx(0x1f3040),S(.1,1.,y));
 for(int k=0;k<3;k++){float fk=float(k);float cs=(pill>.5?12.:(96.-fk*22.));vec2 u=q/cs+fk*3.37;vec2 b=floor(u);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 id=b+vec2(i,j);float r=h2(id+fk*17.);vec2 ce=(id+.5+(vec2(h2(id+2.),h2(id+7.))-.5)*.8-fk*3.37)*cs;float lvx=lv(clamp(ce.x/R.x,0.,1.));float top=1.-(.16+.86*lvx);if(r<.42||ce.y/H<top)continue;
   float rad=cs*(.24+.26*h2(id+4.));float dd=length(q-ce);float pick=h2(id+11.);vec3 k2=pick<.45?hx(0xffa63d):pick<.62?hx(0xff5e4a):pick<.82?hx(0x3fd6c4):hx(0xd8ecff);float disc=S(rad+cs*.045,rad-cs*.045,dd);c+=k2*disc*(.16+.30*h2(id+9.))*(.72+.5*S(rad*.7,rad,dd));}}
 return c;}
vec3 scene(vec2 q){vec3 c=lights(q);float cs=pill>.5?15.:104.;for(int k=0;k<2;k++){float s=k==0?cs:cs*.46;vec2 u=q/s+float(k)*9.1;vec2 id=floor(u);float r=h2(id+40.);if(r>(k==0?.60:.80)){vec2 ce=(vec2(h2(id+1.),h2(id+6.))-.5)*.5;vec2 d=fract(u)-.5-ce;d.y*=.86;d.x*=1.+.35*d.y;float rd=.08+.16*h2(id+13.);float l=length(d);if(l<rd){vec2 n=d/rd;float pk=h2(id+21.);vec3 gl=pk<.45?hx(0xffb055):pk<.6?hx(0xff7a5e):pk<.85?hx(0x58e0cf):hx(0xdcefff);vec3 rf=mix(hx(0x0a1524),gl,S(.35,-.85,n.y+.25*n.x*n.x)*.8)*.75+.12;rf=mix(rf,vec3(dot(rf,vec3(.33))),.45);float z=sqrt(max(0.,1.-dot(n,n)));c=mix(c,rf*mix(.35,1.,S(0.,.5,z)),S(rd,rd*.84,l));c+=.75*S(.24,.0,length(n-vec2(-.34,-.46)));}}
  if(k==0&&r>.86){float tx=abs(fract(u).x-.5-(h2(id+1.)-.5)*.5);float ty=fract(u).y;c=mix(c,c*1.18+.015,S(.05,.03,tx)*S(.5,.1,ty));}}
 return c;}`,
bloom:`vec3 scene(vec2 q){vec2 d=q-g.xy;float r=length(d)/g.z,a=atan(d.y,d.x);vec3 c=mix(hx(0xfdf1f7),hx(0xe9dcf6),S(.2,1.7,q.x/R.x+q.y/R.y));c=mix(c,hx(0xffd9e2),.75*exp(-max(r-.7,0.)*2.6));
 for(int i=0;i<8;i++){float f=float(i)/7.;float n=floor(mix(9.,5.,f)+.5);float ps=pill>.5?.16:1.;float ro=float(i)*.83+T*.04;float aa=a+ro;float seg=6.28318/n;float id=mod(floor(aa/seg),n);float t=(fract(aa/seg)-.5)*2.;float L1=mix(1.05,.2,pow(f,.8));L1*=.8+.42*lv(fract((id+f*3.)/n));
  float sh=L1*(pow(max(0.,1.-pow(abs(t),2.3)),.55)*.98+.0);sh*=1.-.055*exp(-t*t*60.);float dd=(r-sh)*g.z;float in1=S(1.,-1.,dd);
  float k=clamp(r/max(L1,.01),0.,1.);vec3 pc=mix(mix(hx(0xd9366e),hx(0xff7f9d),f),mix(hx(0xffb3c6),hx(0xffe1d2),f),S(.05,1.,k));pc=mix(pc,hx(0xb52a67),.42*pow(abs(t),3.)*(1.-k*.3));pc+=.10*exp(-t*t*9.)*k;pc-=.035*(.5+.5*sin(t*34.))*S(.2,.6,k)*(1.-abs(t));
  float shd=S(26.*ps,0.,abs((r-sh)*g.z-4.*ps))*step(0.,dd);c*=1.-.16*shd*S(28.*ps,0.,dd)*vec3(.6,1.,.8);c=mix(c,pc,in1*.97);}
 for(int i=0;i<34;i++){float fi=float(i);float an=fi*2.39996;vec2 s=vec2(cos(an),sin(an))*sqrt(fi/34.)*.13*g.z;float dd=length(d-s);c=mix(c,mix(hx(0xffc83d),hx(0xfff2a8),fi/34.),S(g.z*.013+.6,g.z*.013-.6,dd));}
 return c;}`,
ink:`vec3 scene(vec2 q){vec2 p=q/(pill>.5?46.:760.);float x=q.x/R.x;vec3 pa=hx(0xf2f4f3)-.022*fbm(q/3.)-.018*n2(q/vec2(90.,2.));
 float X=(q.x-g.x)/(pill>.5?46.:760.);vec2 w=vec2(X*2.6,p.y*2.3);vec2 k=vec2(fbm(w+vec2(0.,-T)),fbm(w+vec2(5.2,1.3)));vec2 k2=vec2(fbm(w+3.4*k+vec2(1.7,9.2)),fbm(w+3.4*k+vec2(8.3,2.8)));float f=fbm(w+2.6*k2);
 float wid=g.z*(.16+.62*lv(clamp(.5+X*.45,0.,1.)))*(.28+S(0.,.9,p.y/g.w)*1.05);float env=S(1.,.12,abs(X+.25*(k.x-.5))/wid)*S(1.12,.30,(p.y+.32*(k2.y-.5))/g.w);
 float D=env*S(.18,.72,f*.78+env*.36);float fine=S(.42,.6,fbm(w*3.2+4.*k2));D*=.62+.38*fine;D=clamp(D*1.45,0.,1.);
 vec3 inkc=mix(hx(0x24405e),hx(0x0c1016),S(.25,.85,D));return mix(pa,inkc,pow(D,.82)*.985);}`,
flat:`vec3 scene(vec2 q){return g.rgb;}`,
};
function voice(seed){const a=[];for(let i=0;i<32;i++){const x=i/31;let v=.5*noise(i*.42,seed)+.5*noise(i*.19,seed+3);v=Math.pow(v,1.3)*1.15;a.push(Math.max(.04,Math.min(1,v)))}return a}
let GL,progs={};
function paint(cv,name,w,h,g,{T=1.7,seed=4,pill=0,px=2}={}){
 if(!GL){const c=document.createElement("canvas");GL=c.getContext("webgl2",{preserveDrawingBuffer:true,antialias:false});if(!GL){console.error("no webgl2");return}}
 const gl=GL,c=gl.canvas;c.width=w*px;c.height=h*px;gl.viewport(0,0,c.width,c.height);
 if(!progs[name]){const mk=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))console.error(name+": "+gl.getShaderInfoLog(x));return x};const p=gl.createProgram();gl.attachShader(p,mk(gl.VERTEX_SHADER,`#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0,1);}`));gl.attachShader(p,mk(gl.FRAGMENT_SHADER,HEAD+SCENES[name]+TAIL));gl.linkProgram(p);progs[name]=p;
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)}
 const p=progs[name];gl.useProgram(p);const loc=gl.getAttribLocation(p,"p");gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
 const U=n=>gl.getUniformLocation(p,n);gl.uniform2f(U("R"),w,h);gl.uniform1f(U("px"),px);gl.uniform1f(U("T"),T);gl.uniform1f(U("pill"),pill);gl.uniform4f(U("g"),...g);gl.uniform1fv(U("L"),voice(seed));gl.drawArrays(gl.TRIANGLES,0,3);
 cv.width=c.width;cv.height=c.height;cv.getContext("2d").drawImage(c,0,0)}
