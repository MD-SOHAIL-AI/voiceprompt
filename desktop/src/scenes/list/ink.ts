import type { ShaderScene } from "../types";

const scene: ShaderScene = {
  kind: "shader",
  drop: [140, 24, 0.95],
  pose: ({ x }) => [x(800), 0, 0.66, 0.86],
  pillPose: [140, 0, 1.7, 1],
  focus: { x: 800, y: 300, zoom: 0.5 },
  code: /* glsl */ `
vec3 scene(vec2 q) {
  vec2 p=q/(pill>.5?46.:760.);
  float x=q.x/R.x;
  vec3 pa=hx(0xf2f4f3)-.022*fbm(q/3.)-.018*n2(q/vec2(90.,2.));
  float X=(q.x-g.x)/(pill>.5?46.:760.);
  vec2 w=vec2(X*2.6,p.y*2.3);
  vec2 k=vec2(fbm(w+vec2(0.,-T)),fbm(w+vec2(5.2,1.3)));
  vec2 k2=vec2(fbm(w+3.4*k+vec2(1.7,9.2)),fbm(w+3.4*k+vec2(8.3,2.8)));
  float f=fbm(w+2.6*k2);
  float wid=g.z*(.16+.62*lv(clamp(.5+X*.45,0.,1.)))*(.28+S(0.,.9,p.y/g.w)*1.05);
  float env=S(1.,.12,abs(X+.25*(k.x-.5))/wid)*S(1.12,.30,(p.y+.32*(k2.y-.5))/g.w);
  float D=env*S(.18,.72,f*.78+env*.36);
  float fine=S(.42,.6,fbm(w*3.2+4.*k2));
  D*=.62+.38*fine;
  D=clamp(D*1.45,0.,1.);
  vec3 inkc=mix(hx(0x24405e),hx(0x0c1016),S(.25,.85,D));
  return mix(pa,inkc,pow(D,.82)*.985);
}
`,
};
export default scene;
