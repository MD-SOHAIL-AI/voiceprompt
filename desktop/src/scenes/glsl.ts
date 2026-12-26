/** Shared helpers for every shader scene. Positions are CSS pixels. */
export const head = /* glsl */ `#version 300 es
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
