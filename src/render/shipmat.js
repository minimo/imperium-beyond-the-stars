// 艦船・施設の PBR シェーダー (GGX)。装甲継ぎ目・摩耗・焦げ・破断・建造途中を 1 つの材質で扱う。
import * as THREE from 'three';
import { NOISE } from './glsl.js';
export const LU_ = { // 全艦共通の光源ユニフォーム
  uStar: { value: new THREE.Vector3() }, uStarC: { value: new THREE.Color(1, 1, 1) }, uStar2: { value: new THREE.Vector3() }, uStar2C: { value: new THREE.Color(0, 0, 0) }, uAmb: { value: new THREE.Color(0.042, 0.050, 0.070) }, uTime: { value: 0 },
  uFl: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uFlC: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, uOcc: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uSh: { value: null }, uShM: { value: new THREE.Matrix4() }, uShOn: { value: 0 }, uDet: { value: 1 },
};
const VERT = /* glsl */`
attribute vec3 aC,aM;attribute float aK;attribute vec3 iCol;attribute vec4 iSt,iMi;
uniform mat4 uShM;
varying vec3 vO,vN,vC,vM,vW,vOn,vTrim;varying float vK;varying vec4 vSt,vMi,vSh;varying float vS;
void main(){float tr=floor(aK/8.);vK=aK-tr*8.;vO=position;vOn=normal;vC=aC;vM=aM;vSt=iSt;vMi=iMi;vTrim=iCol;
 vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;vS=length(instanceMatrix[0].xyz);
 vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);vSh=uShM*w;
 gl_Position=projectionMatrix*viewMatrix*w;if(tr>iMi.y+.5)gl_Position=vec4(2.,2.,2.,1.);}`;
export const LIGHT = /* glsl */`
uniform vec3 uStar,uStarC,uStar2,uStar2C,uAmb;uniform vec4 uFl[4],uOcc[3];uniform vec3 uFlC[4];
float D_(float nh,float a){float a2=a*a;float d=nh*nh*(a2-1.)+1.;return a2/(3.14159*d*d);}
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 alb,float ro,float me){float nl=max(dot(N,L),0.);if(nl<=0.)return vec3(0.);vec3 H=normalize(L+V);float nv=max(dot(N,V),.001),nh=clamp(dot(N,H),0.,1.),vh=clamp(dot(V,H),0.,1.);float a=ro*ro;vec3 F0=mix(vec3(.04),alb,me);vec3 F=F0+(1.-F0)*pow(1.-vh,5.);float k=(ro+1.)*(ro+1.)/8.;float G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);return (alb*(1.-me)*(1.-F)/3.14159+F*D_(nh,a)*G)*nl*3.14159;}
float occl(vec3 p,vec3 L){float s=1.;for(int i=0;i<3;i++){vec4 o=uOcc[i];if(o.w<=0.)continue;vec3 d=o.xyz-p;float t=dot(d,L);if(t<=0.)continue;float r=length(d-L*t);s*=smoothstep(o.w*.93,o.w*1.05,r);}return s;}`;
export const SHIP_SHADOW = /* glsl */`float shadow(vec3 N,vec3 L){if(uShOn<.5)return 1.;vec3 q=vSh.xyz/vSh.w*.5+.5;if(q.x<.01||q.x>.99||q.y<.01||q.y>.99||q.z>1.)return 1.;float b=.0007+.0018*(1.-max(dot(N,L),0.));float s=0.;for(int i=0;i<8;i++){float a=float(i)*2.4+h21(gl_FragCoord.xy)*6.28;vec2 o=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/8.)*.0011;s+=step(q.z-b,texture2D(uSh,q.xy+o).r);}return s/8.;}`;
const FRAG = NOISE + LIGHT + /* glsl */`
varying vec3 vO,vN,vC,vM,vW,vOn,vTrim;varying float vK;varying vec4 vSt,vMi,vSh;varying float vS;
uniform float uTime,uShOn,uDet;uniform sampler2D uSh;
${SHIP_SHADOW}
void main(){
 vec3 alb=vC;float ro=vM.x,me=vM.y;float seed=vMi.x;vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=normalize(cameraPosition-vW);vec3 em=vec3(0.);
 // 破断面と建造途中
 float hot=0.;bool wreck=vSt.w<998.||vSt.z>-998.;
 if(wreck){float nz=(fbm(vO*.35+seed,3)-.5)*9.*clamp(vMi.w*.02,.4,3.);float a=vO.z-vSt.z+nz,b=vSt.w-vO.z+nz*.8;if(a<0.||b<0.)discard;float e=min(vSt.z>-900.?a:99.,vSt.w<900.?b:99.);hot=exp(-e*e*1.6/clamp(vMi.w*.012,.3,2.));if(fbm(vO*.5+seed*3.,3)>.72)discard;}
 vec3 an=abs(vOn);vec2 uv=an.y>an.x&&an.y>an.z?vO.xz:an.x>an.z?vO.zy:vO.xy;
 float px=length(fwidth(vO))+1e-5;
 if(vSt.y<.999&&!wreck){ // 建造中: 骨格→装甲板の順に取り付く
  vec2 g=uv/3.;vec2 c=floor(g),f=abs(fract(g)-.5);float ord=.12+.8*(h21(c+floor(vOn.xy*3.))*.45+.55*clamp((vO.z/vMi.w)+.5,0.,1.));float rib=step(.43,max(f.x,f.y));if(vSt.y<ord){if(rib<.5||vSt.y<ord*.35-.02)discard;alb=vec3(.3,.24,.13);ro=.6;me=.5;}else{float ed=smoothstep(.05,.0,vSt.y-ord);em+=vec3(1.,.55,.2)*ed*1.6*step(.4,max(f.x,f.y));}}
 float dmg=vSt.x;
 bool plate=vK<.5;
 if(plate||vK>2.5&&vK<4.5){
  // 再帰分割パネル: 大小の装甲板が不規則に並ぶ
  vec2 pv=an.y>an.x&&an.y>an.z?vO.zx:an.x>an.z?vO.zy:vO.xy;float S=vMi.w>90.?9.:vMi.w>60.?15.:vMi.w>30.?10.:6.4;vec2 sz=vec2(S,S*.5);vec2 g=pv/sz+vec2(seed,floor(vOn.y*2.)*.37);vec2 c=floor(g),f=fract(g);
  for(int i=0;i<4;i++){float k=h21(c*1.31+float(i)*7.7);if(k<.40&&sz.x>S*.13){f.x*=2.;c=c*2.+vec2(floor(f.x),0.);f.x=fract(f.x);sz.x*=.5;}else if(k<.76&&sz.y>S*.09){f.y*=2.;c=c*2.+vec2(0.,floor(f.y)+.5);f.y=fract(f.y);sz.y*=.5;}}
  float h=h21(c+17.),h2=h21(c*1.7+5.);vec2 e=min(f,1.-f)*sz;float d=min(e.x,e.y);float fade=smoothstep(1.,.14,px/min(sz.x,sz.y));float w=.030+S*.0022+px*.55;float seam=(1.-smoothstep(w*.4,w*1.3,d))*fade;
  if(plate){
   alb*=.62*mix(1.,.72+.50*h,.50*fade);ro+=(h2-.5)*.16;
   if(uDet>.5){float big=step(S*.2,min(sz.x,sz.y));float in1=abs(d-S*.022);float s2=(1.-smoothstep(.01,.03+px*.4,in1))*step(.6,h2)*big*fade;alb*=1.-.30*s2;
    // 固定ボルトと点検口
    vec2 rv=abs(fract(pv/(S*.05))-.5);float dots=(1.-smoothstep(.07,.16,length(rv)))*step(d,S*.028)*step(S*.008,d)*smoothstep(.16,.03,px/(S*.05))*step(.35,h);alb*=1.+.35*dots;vec2 hv=(f-vec2(.25+.5*h,.5))*sz;float hat=max(abs(hv.x)-S*.030,abs(hv.y)-S*.018);alb*=1.-.45*step(.72,h2)*big*fade*(1.-smoothstep(.0,.03+px*.5,abs(hat)));}
   alb=mix(alb,alb*.28,seam*.80);
   float wear=fbm(vO*.22+seed,uDet>.5?4:2);alb*=.80+.42*wear;float chip=smoothstep(.66,.76,fbm(vO*1.3+seed*2.,3)+.14*(1.-smoothstep(0.,.3,d)))*fade;alb=mix(alb,vec3(.34,.33,.32),chip*.45);me=mix(me,.8,chip*.4);ro=mix(ro,.42,chip*.3);
   N=normalize(N+(vec3(h,h2,h11(h*91.))-.5)*.035*fade);
   if(vM.z>.5){vec3 t=vTrim;alb=mix(t*(.55+.4*wear),alb,chip*.6);ro=.6;me=.12;}
   float streak=smoothstep(.5,.8,fbm(vec3(uv.x*.9,uv.y*.12,seed),3));alb*=1.-.22*streak;
  } else {alb*=.75+.5*h;alb*=1.-.6*seam;if(vK>3.5){float l=sin(uv.y*9.)*.5+.5;alb*=.7+.5*l;em+=vec3(.55,.10,.03)*.10*vMi.z;}}
 }
 // 戦闘機の外板は Blender で分割済み。国の色は識別帯だけに塗る
 if(vK>5.5&&vM.z>.5)alb=vTrim*.94;
 if(vK>4.5&&vK<5.5){vec2 g=uv/2.2;vec2 f=abs(fract(g)-.5);float gr=smoothstep(.44,.49,max(f.x,f.y))*smoothstep(1.2,.3,px);alb=mix(alb*(.8+.5*h21(floor(g))),vec3(.32),gr*.6);ro=mix(.24,.6,gr);}
 // 損傷: 焦げ・破孔・電気火花
 if(dmg>.02&&(vK<.5||vK>2.5)){float n=fbm(vO*(5.5/pow(vMi.w,.75))+seed*5.,4);float s=smoothstep(1.-dmg*.62,1.-dmg*.62-.16,1.-n+.10);s=smoothstep(.62-dmg*.34,.50-dmg*.34+.24,n)*smoothstep(0.,.25,dmg);alb*=mix(1.,.10,s);ro=mix(ro,.95,s);me*=1.-s*.7;float hole=smoothstep(.0,.05,n-(.86-dmg*.26));alb*=1.-hole*.9;float q=n-(.86-dmg*.26);float ed=hole*(1.-smoothstep(.008,.035,abs(q-.012)))*smoothstep(.35,.7,vn(vO*(9./pow(vMi.w,.6))+seed));em+=mix(vec3(.8,.10,.02),vec3(1.,.42,.12),ed)*ed*(.9+.5*sin(uTime*5.+seed*30.+n*40.))*dmg;
  if(dmg>.6){float fl=step(.985,h11(floor(uTime*14.)+seed*77.));em+=vec3(.6,.8,1.)*fl*hole*5.;}}
 vec3 L=normalize(uStar-vW);float sh=shadow(N,L)*occl(vW,L);
 vec3 col=brdf(N,V,L,alb,clamp(ro,.2,1.),me)*uStarC*sh;
 if(uStar2C.r+uStar2C.g>.001){vec3 L2=normalize(uStar2-vW);col+=brdf(N,V,L2,alb,ro,me)*uStar2C;}
 for(int i=0;i<4;i++){if(uFl[i].w<=0.)continue;vec3 d=uFl[i].xyz-vW;float r2=dot(d,d);col+=brdf(N,V,normalize(d),alb,ro,me)*uFlC[i]/(1.+r2*uFl[i].w);}
 float fr=pow(1.-clamp(dot(N,V),0.,1.),3.);col+=alb*uAmb*(1.1+.5*N.y)+uAmb*fr*.55;
 if(vK>5.5){
  // 暗い側の外板に空の反射を足し、風防の縁には青みを残す
  col+=uAmb*(alb*(1.55+.82*vOn.y)+fr*vec3(.32,.63,.95));
  if(vK>6.5)col+=vec3(.038,.20,.32)*(.13+fr);
 }
 if(vK>.5&&vK<1.5){float on=wreck?step(.93,h11(floor(uTime*8.)+seed*9.))*.5:1.;if(vSt.y<.999&&!wreck)on*=.0;on*=1.-step(.5,dmg)*step(.4,h31(floor(vO*.5)));em+=vC*1.5*on;alb=vec3(.02);col*=.1;}
 if(vK>1.5&&vK<2.5){float t=vMi.z;vec3 ec=mix(vec3(.45,.68,1.),mix(vec3(.62,.55,1.),vec3(.8,.92,1.),step(3.5,vMi.y)),step(1.5,vMi.y));em+=wreck||vSt.y<.999?vec3(.02):ec*vC*(.2+2.0*t)*(1.-.6*step(.7,dmg)*step(.4,h11(floor(uTime*11.)+seed)));col*=.05;}
 if(hot>.01){float cool=clamp(1.-vMi.z,0.,1.);em+=mix(vec3(.9,.10,.02),vec3(1.,.55,.2),cool)*hot*(.05+1.15*cool*cool*cool)*smoothstep(.25,.75,fbm(vO*1.2,3))*1.5;alb*=.3;col*=mix(1.,.35,hot);}
 gl_FragColor=vec4(col+em,1.);}`;
export function shipMaterial(side = THREE.FrontSide) { return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...LU_ }, side }); }
export const depthMaterial = () => new THREE.ShaderMaterial({ vertexShader: `attribute float aK;attribute vec4 iMi;void main(){gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);if(floor(aK/8.)>iMi.y+.5)gl_Position=vec4(2.,2.,2.,1.);}`, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', side: THREE.DoubleSide });

// 可変容量の InstancedMesh プール。モデルごとに 1 つ
export class Pool {
  constructor(geo, mat, cap, scene, shadow = true) { this.geo = geo.clone ? cloneShared(geo) : geo; this.mat = mat; this.cap = cap; this.n = 0; this.scene = scene; this.shadow = shadow; this.make(); }
  make() { const c = this.cap, g = this.geo; this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(c * 3), 3); this.iSt = new THREE.InstancedBufferAttribute(new Float32Array(c * 4), 4); this.iMi = new THREE.InstancedBufferAttribute(new Float32Array(c * 4), 4); for (const a of [this.iCol, this.iSt, this.iMi]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iCol', this.iCol); g.setAttribute('iSt', this.iSt); g.setAttribute('iMi', this.iMi); this.mesh = new THREE.InstancedMesh(g, this.mat, c); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; if (this.shadow) this.mesh.layers.enable(1); this.scene.add(this.mesh); }
  grow() { const o = [this.mesh.instanceMatrix.array, this.iCol.array, this.iSt.array, this.iMi.array], old = this.mesh, n = this.n; this.scene.remove(old); const g2 = cloneShared(this.geo); this.geo.dispose(); old.dispose(); this.geo = g2; this.cap *= 2; this.make(); this.mesh.instanceMatrix.array.set(o[0]); this.iCol.array.set(o[1]); this.iSt.array.set(o[2]); this.iMi.array.set(o[3]); this.n = n; }
  add(m, r, g, b, dmg, build, c0, c1, seed, tier, thr, L) { if (this.n >= this.cap) this.grow(); const i = this.n++; this.mesh.instanceMatrix.array.set(m, i * 16); const a = this.iCol.array, s = this.iSt.array, q = this.iMi.array, j = i * 4; a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b; s[j] = dmg; s[j + 1] = build; s[j + 2] = c0; s[j + 3] = c1; q[j] = seed; q[j + 1] = tier; q[j + 2] = thr; q[j + 3] = L; }
  flush() { const m = this.mesh, n = this.n; m.count = n; m.visible = n > 0; if (n) for (const [a, k] of [[m.instanceMatrix, 16], [this.iCol, 3], [this.iSt, 4], [this.iMi, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; } this.n = 0; }
  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); this.mesh.dispose(); }
}
function cloneShared(g) {
  const c = new THREE.BufferGeometry();
  for (const [key, a] of Object.entries(g.attributes)) {
    if (!a.isInstancedBufferAttribute) c.setAttribute(key, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  }
  return c;
}
