// 戦闘機の操縦席。機体に固定した造形を、宇宙を描いたあとの手前に重ねて描く。計器の立体像は holo.js
// 座標は艦と同じ並び (x=左 y=上 z=前)、単位は m、原点は操縦士の目
import * as THREE from 'three';
import { readGLB, unpackGLB } from './glb.js';
import { fighterGeometry } from './fightergeo.js';
import { fighterMaterial } from './fighterfinish.js';
import { LIGHT, LU_ } from './shipmat.js';
import { NOISE } from './glsl.js';
import { Holo } from './holo.js';
import { CRAFT } from '../sim/data.js';
import GLB from '../assets/cockpit/cockpit.glb';
import BC from '../assets/cockpit/T_CKP_BC.webp';
import NM from '../assets/cockpit/T_CKP_N.webp';
import ORM from '../assets/cockpit/T_CKP_ORM.webp';
import MASK from '../assets/cockpit/T_CKP_MASK.webp';
import LM from '../assets/cockpit/T_CKP_LM.webp';
import SKY from '../assets/cockpit/T_CKP_SKY.webp';
import ENV from '../assets/cockpit/T_CKP_ENV.webp';
import LABEL from '../assets/cockpit/T_CKP_LABEL.webp';
// 内装の形と質感と光は Blender で作って焼いたもの (art/cockpit/cockpit.py)。ここでは焼いた光の系統に色と強さを与え、恒星・閃光・映り込みを足す
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
// 天蓋の枠: 楕円の弓。RX, RY は内法の半径、Y0 は縁の高さ。投影器 3 基の x、計器台の傾きと中心 (cockpit.py と同じ値)
const RX = 0.47, RY = 0.53, Y0 = -0.17, FORE = 0.5, AFT = -0.45, BAYS = [0.262, 0, -0.262], TILT = 0.454, PY = -0.32, PZ = 0.68;
// 光の色と強さ。縁の下と覆いの裏=冷たい白、立体像=青緑と相手の国の色、手元と足元=灯火の橙
const COVE = [0.62, 0.80, 1.0], WARM = [1.0, 0.52, 0.19], GAIN = { cove: 3.6, holo: 3.0, warm: 3.0 };

// glTF (GLB) から、部品ごとの頂点と骨の位置を取り出す
function parse(b) {
  const { json: j, attr } = readGLB(b);
  const NAME = { POSITION: 'position', NORMAL: 'normal', TANGENT: 'tangent', TEXCOORD_0: 'uv', TEXCOORD_1: 'uv1', JOINTS_0: 'aJ', WEIGHTS_0: 'aW' };
  const mesh = {}, bone = {}, walk = (i, x) => { const q = j.nodes[i], t = q.translation || [0, 0, 0], y = x.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...t), new THREE.Quaternion(...(q.rotation || [0, 0, 0, 1])), new THREE.Vector3(1, 1, 1))); if (q.mesh !== undefined) { const p = j.meshes[q.mesh].primitives[0], g = new THREE.BufferGeometry(); for (const k in p.attributes) if (NAME[k]) g.setAttribute(NAME[k], attr(p.attributes[k])); g.setIndex(attr(p.indices)); mesh[q.name] = g; } else bone[q.name] = new THREE.Vector3().setFromMatrixPosition(y); for (const c of q.children || []) walk(c, y); };
  for (const i of j.scenes[j.scene || 0].nodes) walk(i, new THREE.Matrix4()); return { mesh, bone, joints: j.skins[0].joints.map(i => j.nodes[i].name) };
}
// 恒星の光が天蓋の枠と縁に遮られる度合い。機体が向きを変えるたびに、日だまりが席の中を動く
const SUN = /* glsl */`
float bow(vec3 p,vec3 l,float z,float w){float t=(z-p.z)/l.z;if(t<.01)return 1.;vec3 q=p+l*t;if(q.y<${Y0})return 1.;return smoothstep(w*.6,w,abs(length(vec2(q.x/${RX},(q.y-(${Y0}))/${RY}))-1.03));}
float sun(vec3 p,vec3 l){float s=1.;if(p.y<-.168){if(l.y<.02)return 0.;vec3 q=p+l*((-.168-p.y)/l.y);float z=p.y<-.229?.655:1.1;s=smoothstep(0.,.03,.43-abs(q.x))*smoothstep(0.,.05,q.z+.45)*smoothstep(0.,.03,z-q.z);}return s*bow(p,l,${FORE},.09)*bow(p,l,${AFT},.12);}`;
// 恒星の側から見た奥行きで、把手や桁の影まで落とす。遮る物から遠いほど縁がぼける
const SHADOW = /* glsl */`uniform sampler2D tSh;uniform mat4 uShM;uniform float uShS;
float shade(vec3 p,vec3 n,vec3 l){vec3 q=(uShM*vec4(p+n*(.0032+.007*(1.-max(dot(n,l),0.)))+l*.002,1.)).xyz*.5+.5;if(q.x<.0||q.x>1.||q.y<.0||q.y>1.)return 1.;float nl=max(dot(n,l),.05),sl=min(sqrt(1.-nl*nl)/nl,6.)*.40;float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,b=0.,k=0.;for(int i=0;i<8;i++){float t=a+float(i)*2.39996;float h=sqrt((float(i)+.5)/8.)*.010;vec2 o=vec2(cos(t),sin(t))*h;float d=texture2D(tSh,q.xy+o).r;if(d<q.z-.0005-h*sl){b+=q.z-d;k++;}}if(k<.5)return 1.;
 float r=clamp(b/k*.10,.0006,.010),s=0.;for(int i=0;i<14;i++){float t=a+float(i)*2.39996;float h=sqrt((float(i)+.5)/14.)*r;s+=step(q.z-.0005-h*sl,texture2D(tSh,q.xy+vec2(cos(t),sin(t))*h).r);}return s/14.;}`;
// 焼いた全周の絵を、操縦席の箱に貼り付いているものとして映す
const REFL = /* glsl */`uniform sampler2D tE;
vec3 refl(vec3 p,vec3 r,float ro){vec3 a=(vec3(.46,.36,.98)-p)/r,b=(vec3(-.46,-1.,-.55)-p)/r,m=max(a,b);vec3 d=normalize(p+r*max(min(m.x,min(m.y,m.z)),.02)-vec3(0.,-.08,.22));vec3 e=textureLod(tE,vec2(atan(d.x,-d.z)*.159155+.5,acos(clamp(d.y,-1.,1.))*.31831),ro*6.5).rgb;return e*e*6.;}`;
const IV = /* glsl */`attribute vec4 tangent;attribute vec2 uv1;varying vec3 vP,vN;varying vec4 vT;varying vec2 vU,vL;
#ifdef BONES
attribute vec4 aJ,aW;uniform mat4 uB[BONES];
#endif
void main(){mat4 M=mat4(1.);
#ifdef BONES
M=uB[int(aJ.x+.5)]*aW.x+uB[int(aJ.y+.5)]*aW.y+uB[int(aJ.z+.5)]*aW.z;
#endif
vP=(M*vec4(position,1.)).xyz;vN=mat3(M)*normal;vT=vec4(mat3(M)*tangent.xyz,tangent.w);vU=uv;vL=uv1;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
const IF = NOISE + LIGHT + SUN + SHADOW + REFL + /* glsl */`
float face(vec3 n,vec3 g,vec3 l){l=normalize(l);return mix(.62+.38*dot(n,g),clamp((dot(n,l)+.12)/(max(dot(g,l),0.)+.12),0.,2.4),.75*smoothstep(-.25,.1,dot(g,l)));}
varying vec3 vP,vN;varying vec4 vT;varying vec2 vU,vL;uniform sampler2D tBC,tN,tO,tM,tL,tS,tD;uniform vec3 uL,uTrim,uHead,uFd[2],uFe[2],uCove,uWarm,uOwn,uMid,uTgt;uniform float uGun,uWarn,uOn,uBounce;
void main(){vec3 G=normalize(vN),V=normalize(uHead-vP),n=texture2D(tN,vU).xyz*2.-1.;vec3 T=normalize(vT.xyz-G*dot(G,vT.xyz)),N=normalize(T*n.x*1.15+cross(G,T)*vT.w*n.y*1.15+G*max(n.z,.05));
 vec3 alb=texture2D(tBC,vU).rgb,o=texture2D(tO,vU).rgb,k=texture2D(tM,vU).rgb,lm=texture2D(tL,vL).rgb,sk=texture2D(tS,vL).rgb;lm*=lm*vec3(3.,2.,2.);sk*=sk*vec3(1.,2.,2.);float sky=sk.r,ao=o.r,ro=o.g,me=o.b;alb=mix(alb,uTrim*(.3+.7*alb),k.b);
 // 焼いた絵より細かい所は、繰り返しの模様で補う: 引っかき傷、塗装のざらつき、手の触れた跡
 vec3 an=abs(G);vec2 q=an.y>an.x&&an.y>an.z?vP.xz:an.x>an.z?vP.zy:vP.xy;vec3 d=texture2D(tD,q*7.3).rgb,d2=texture2D(tD,q.yx*19.+.37).rgb;float sc=max(d.r,d2.r*.6);ro=clamp(ro+(d.b-.5)*.34+(d2.g-.5)*.10-sc*.12*(1.-me)+sc*.14*me,.07,1.);alb=alb*(1.+(d2.g-.5)*.22)+sc*.035*(1.-me);N=normalize(N+T*(d2.g-.5)*.07+cross(G,T)*(d.g-.5)*.07);
 vec3 nd=fwidth(N);ro=pow(clamp(ro*ro*ro*ro+min(dot(nd,nd)*.30,.35),0.,1.),.25);
 vec3 F0=mix(vec3(.04),alb,me),dif=alb*(1.-me*.85);float nv=clamp(dot(N,V),.001,1.),s0=smoothstep(0.,.16,dot(G,uL));if(s0>0.)s0*=sun(vP,uL);if(s0>.01)s0*=shade(vP,G,uL);
 // 焼いた明るさには向きがないので、灯りのある方を思い出して、凹凸の陰影を付ける
 vec3 cp=vP.z>.6&&abs(vP.x)<.40?vec3(vP.x,-.222,.655):vec3(sign(vP.x)*.4295,-.2155,clamp(vP.z,-.6,.84)),wp=vP.y<-.52?vec3(sign(vP.x)*.2,-.46,.8):vP.z<-.3?vec3(sign(vP.x)*.36,0.,-.5):vec3(sign(vP.x)*.425,-.216,.30);
 float wc=face(N,G,cp-vP),ww=face(N,G,wp-vP),w0=face(N,G,vec3(.262,-.328,.690)-vP),w1=face(N,G,vec3(0.,-.328,.690)-vP),w2=face(N,G,vec3(-.262,-.328,.690)-vP);
 vec3 cove=mix(uCove,vec3(1.,.05,.02)*1.9,uWarn),li=lm.r*cove*uOn*wc+lm.g*uMid*w1+sk.g*uTgt*w2+sk.b*uOwn*w0+lm.b*uWarm*uOn*ww; /* 被弾すると、間接光が赤に変わる */
 vec3 c=dif*ao*(li+sky*(.62+.38*dot(N,G))*(uAmb*3.2+uStarC*uBounce+vec3(1.,.7,.35)*uGun*.35*max(N.z*.6+N.y*.6,0.)));
 c+=brdf(N,V,uL,alb,max(ro,.14),me)*uStarC*1.5*s0*mix(ao,1.,.5);for(int i=0;i<2;i++)c+=(brdf(N,V,uFd[i],alb,ro,me)*sun(vP,uFd[i])+dif*sky*.25)*uFe[i];
 vec4 r=ro*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;vec2 AB=vec2(-1.04,1.04)*a+r.zw;float so=clamp(pow(nv+ao,ro*2.+.5)-1.+ao,0.,1.),lu=clamp(dot(li,vec3(.4))*2.2+.25,0.,1.);
 vec3 e=refl(vP,reflect(-V,N),ro)*mix(vec3(1.),vec3(1.4,.12,.08),uWarn)*uOn*lu+(uAmb*1.6+uStarC*uBounce*.35)*sky;c+=e*(F0*AB.x+AB.y)*so;
 // 立体像の照り返し: 近くの金属に、像の色の艶が乗る
 vec3 R=reflect(-V,N);for(int i=0;i<3;i++){vec3 h=vec3(float(1-i)*.262,-.328,.690)-vP;float l=length(h);h/=l;float g=ro*ro+.03,z=max(dot(R,h),0.);c+=(i==0?uOwn:i==1?uMid:uTgt)*F0*pow(z,2./(g*g+.002))*.05/(l*l+.012)/(g+.12)*ao;}
 c+=alb*k.r*mix(vec3(1.2,.62,.24),vec3(1.8,.25,.1),uWarn)*uOn+k.g*cove*.46*uOn; /* 裏から照らした文字、光の帯 */
 gl_FragColor=vec4(c,1.);}`;
const QV = `varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;

const E = new THREE.Euler(), V = new THREE.Vector3();
// 細かな傷と汚れの、継ぎ目なく繰り返す模様。赤=引っかき傷 緑=ざらつき 青=手の触れた跡
function scratches() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }), rn = (() => { let a = 77; return () => ((a = Math.imul(a ^ a >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296; })(), wrap = f => { for (const i of [-S, 0, S]) for (const j of [-S, 0, S]) { x.save(); x.translate(i, j); f(); x.restore(); } }; x.fillStyle = '#000080'; x.fillRect(0, 0, S, S); x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) { const X = rn() * S, Y = rn() * S, r = 20 + rn() * 80, k = rn() < 0.5 ? 0 : 1; x.globalCompositeOperation = k ? 'lighter' : 'multiply'; wrap(() => { const g = x.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, k ? 'rgba(0,0,90,.35)' : 'rgba(255,255,150,.6)'); g.addColorStop(1, k ? 'rgba(0,0,90,0)' : 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(X - r, Y - r, r * 2, r * 2); }); }
  x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 240; i++) { const X = rn() * S, Y = rn() * S, a = rn() < 0.6 ? (rn() - 0.5) * 0.9 : rn() * 6.28, l = 12 + rn() ** 3 * 220, v = Math.round(40 + rn() ** 2 * 200), b = (rn() - 0.5) * 14; x.lineWidth = 0.5 + rn() * 0.8; x.strokeStyle = `rgb(${v},0,0)`; wrap(() => { x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + Math.cos(a) * l / 2 - Math.sin(a) * b, Y + Math.sin(a) * l / 2 + Math.cos(a) * b, X + Math.cos(a) * l, Y + Math.sin(a) * l); x.stroke(); }); }
  const d = x.getImageData(0, 0, S, S); for (let i = 0; i < d.data.length; i += 4) d.data[i + 1] = 128 + (rn() + rn() - 1) * 110; const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const SHR = 1.12, MID = new THREE.Vector3(0, -0.3, 0.14); // 影を写す範囲
export class Cockpit {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.03, 40); this.scene = new THREE.Scene(); this.scene.matrixAutoUpdate = false; this.ammo = this.hp = -1; this.of = null; this.gun = this.warn = this.on = 0; this.shock = 0; /* シールドで受けたときの光。view.js が 1 にする */ this.lod = -1; this.sway = new THREE.Vector3(); this.ray = new THREE.Vector3(); this.pr = new Float32Array(9); this.st = { roll: 0, pitch: 0, thr: 0 };
    const V3 = () => new THREE.Vector3(), tex = (src, srgb, o = {}) => { const im = new Image(), t = new THREE.Texture(im); im.src = src; t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; Object.assign(t, o); this.wait.push(im.decode().then(() => { t.needsUpdate = true; })); return { value: t }; }; this.wait = [];
    const u = this.u = { uL: { value: new THREE.Vector3(0, 1, 0) }, uTrim: { value: new THREE.Color() }, uHead: { value: this.cam.position }, uFd: { value: [V3(), V3()] }, uFe: { value: [V3(), V3()] }, uGun: { value: 0 }, uHit: { value: 0 }, uCrk: { value: 0 }, uCs: { value: 1 }, uWarn: { value: 0 }, uOn: { value: 0 }, uBounce: { value: 0 }, uCove: { value: V3() }, uOwn: { value: V3() }, uMid: { value: V3() }, uTgt: { value: V3() }, uShM: { value: new THREE.Matrix4() }, uWarm: { value: V3().fromArray(WARM).multiplyScalar(GAIN.warm) }, uStarC: LU_.uStarC, uAmb: LU_.uAmb, tBC: tex(BC, true), tN: tex(NM), tO: tex(ORM), tM: tex(MASK), tL: tex(LM), tS: tex(SKY), tE: tex(ENV, false, { wrapS: THREE.RepeatWrapping }), tD: { value: scratches() } };
    this.ok = false; const add = (g, m, o = 0) => { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = o; this.scene.add(q); return q; };
    // 内装。動く部品 (操縦桿と推力レバー) だけ骨で曲げる。形は圧縮してあるので、開いてから組み立てる
    this.lod = -1; this.bones = []; this.parts = []; u.uB = { value: [] }; const make = G0 => { const B = this.bones = G0.joints.map(n => ({ n, p: G0.bone[n], m: new THREE.Matrix4() })); u.uB.value = B.map(b => b.m); const body = new THREE.ShaderMaterial({ vertexShader: IV, fragmentShader: IF, uniforms: u }), ctl = new THREE.ShaderMaterial({ vertexShader: IV, fragmentShader: IF, uniforms: u, defines: { BONES: B.length } }); this.parts = [0, 1].map(i => [add(G0.mesh['CKP_Body_LOD' + i], body), add(G0.mesh['CKP_Controls_LOD' + i], ctl)]);
    // 恒星の影
    const sd = (d) => new THREE.ShaderMaterial({ vertexShader: IV, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', uniforms: u, side: THREE.DoubleSide, defines: d, colorWrite: false }), sm = [sd({}), sd({ BONES: B.length })]; this.shS = new THREE.Scene(); this.shS.matrixAutoUpdate = false; this.parts.forEach((p, i) => { this.parts[i] = [...p, ...p.map((q, j) => { const o = new THREE.Mesh(q.geometry, sm[j]); o.frustumCulled = false; this.shS.add(o); return o; })]; }); this.shC = new THREE.OrthographicCamera(-SHR, SHR, SHR, -SHR, 0.1, 6); this.sh = new THREE.WebGLRenderTarget(2048, 2048, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType) }); u.tSh = { value: this.sh.depthTexture };
    add(G0.mesh.CKP_Labels, new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform float uOn,uWarn;void main(){gl_FragColor=vec4(texture2D(t,vUv).r*mix(vec3(.92,.56,.26),vec3(1.4,.2,.08),uWarn)*uOn,0.);}`, uniforms: { t: tex(LABEL), uOn: u.uOn, uWarn: u.uWarn }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); this.lod = -1; }; this.wait.push(unpackGLB(GLB).then(b => make(parse(b))));
    this.shells = new Map();
    this.shell = add(new THREE.BufferGeometry(), fighterMaterial(u));
    // 立体像の計器と、照準器の硝子
    this.holo = new Holo(this.scene, BAYS, x => { const g = new THREE.Group(); g.position.set(x, PY, PZ); g.rotation.x = TILT; this.scene.add(g); return g; }); const t = this.holo.tex, glass = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };
    const HG = new THREE.BufferGeometry(); HG.setAttribute('position', new THREE.Float32BufferAttribute([0.106, 0.05, 0.765, -0.106, 0.05, 0.765, -0.106, -0.186, 0.737, 0.106, -0.186, 0.737], 3)); HG.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2)); HG.setIndex([0, 1, 2, 0, 2, 3]);
    add(HG, new THREE.ShaderMaterial({ ...glass, vertexShader: QV, fragmentShader: REFL + `varying vec2 vUv;varying vec3 vP;uniform sampler2D t;uniform vec3 uHead,uMid;uniform float uOn;void main(){vec2 p=vUv*vec2(.212,.2376),h=vec2(.106,.1188);vec2 k=abs(p-h)-h+.016;float e=p.y>.12?length(max(k,0.))+min(max(k.x,k.y),0.)-.016:max(abs(p.x-h.x)-h.x,-p.y);if(e>0.)discard;vec2 q=vec2(vUv.x*460./1024.,vUv.y*512./768.),o=vec2(.0007,0.);vec3 c=vec3(texture2D(t,q-o).r,texture2D(t,q).g,texture2D(t,q+o).b)*1.7*uOn;
 float w=fwidth(p.y);c+=vec3(.35,.75,.72)*(smoothstep(-.0022-w,-.0004,e)*.16+smoothstep(-.02,0.,e)*.010)*(.3+.7*uOn);vec3 v=normalize(vP-uHead),n=vec3(0.,.118,-.993);float f=.04+.96*pow(1.-abs(dot(v,n)),5.);c+=refl(vP,reflect(v,n),.1)*f*.5*uOn+uMid*.006*smoothstep(.5,0.,vUv.y);gl_FragColor=vec4(c+vec3(.0005,.0015,.0017),0.);}`, uniforms: { t: { value: t }, uOn: u.uOn, uHead: u.uHead, uMid: u.uMid, tE: u.tE } }), 2);
    // 風防のガラス: 太陽の方を向くと、細かな傷が光る。暗い側には、縁の光の帯が淡く映る
    const G = new THREE.BufferGeometry(), P = [], pt = (a, z) => { const k = z > FORE ? (z - FORE) / 0.5 : 0; return [RX * Math.cos(a) * (1 - 0.06 * k), Y0 + RY * Math.sin(a) * Math.pow(1 - k, 0.8), z]; }, Z = [AFT, -0.2, 0.1, FORE, 0.6, 0.7, 0.8, 0.9, 1.0]; for (let i = 0; i < 20; i++) for (let j = 0; j < Z.length - 1; j++) { const a = i / 20 * Math.PI, b = (i + 1) / 20 * Math.PI, q = [pt(a, Z[j]), pt(b, Z[j]), pt(b, Z[j + 1]), pt(a, Z[j + 1])]; for (const k of [0, 1, 2, 0, 2, 3]) P.push(...q[k]); } G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2));
    add(G, new THREE.ShaderMaterial({ ...glass, vertexShader: QV, fragmentShader: NOISE + REFL + `varying vec3 vP;uniform vec3 uL,uStarC,uHead,uCove;uniform float uOn,uHit,uCrk,uCs;
 // 撃墜されたときのひび: 当たった所から放射状に走る筋と、それをつなぐ輪
 float crk(vec3 p,float s){float r=length(p),a=atan(p.y,p.x+p.z*.7),n=vn(vec3(a*2.3,r*9.,s)),w=fwidth(r)*.9;float k=abs(fract(a*1.75+n*.42+s*.37)-.5)*r*3.6/1.75,l=smoothstep(w+.0007,0.,k)*step(.3,vn(vec3(floor(a*1.75+n*.42+s*.37)*3.7,s,1.))+(.20-r)*2.2);float q=abs(fract(r*13.+n*1.3)-.5)/13.,m=smoothstep(w+.0004,0.,q)*step(.56,vn(vec3(a*3.4,floor(r*13.+n*1.3)*2.1,s)));return (l+m*.6)*smoothstep(.40,.03,r)+smoothstep(.02,0.,r)*.7;}
 void main(){vec3 d=normalize(vP-uHead);float k=pow(max(dot(d,uL),0.),5.),s=smoothstep(.62,.8,fbm(vec3(vP.x*60.+vP.z*22.,vP.y*7.,vP.z*9.),3))+.5*smoothstep(.7,.86,fbm(vP*85.,2));vec3 n=normalize(vec3(vP.x*${(1 / RX / RX).toFixed(3)},(vP.y-(${Y0}))*${(1 / RY / RY).toFixed(3)},max(0.,vP.z-.5)*7.));float f=.03+.97*pow(1.-abs(dot(n,d)),5.);vec3 e=refl(vP,reflect(d,n),.06)*f*.55*uOn;float h=smoothstep(.2,-.17,vP.y);vec2 q=vec2(atan(vP.x,vP.y+.25)*9.,vP.z*11.);q.x+=step(.5,fract(q.y*.5))*.5;vec2 g=abs(fract(q)-.5);float x=smoothstep(.38,.49,max(g.x,g.y)),y=vn(vec3(q*.35,uHit*4.));gl_FragColor=vec4(uStarC*k*(.004+.03*s)+e+uCove*uOn*h*h*(.0012+.0025*s)+vec3(.16,.5,1.)*uHit*(.10+.55*x)*(.25+y*y*1.5)+(uCrk>0.?(crk(vP-vec3(.24*uCs,.27,.52),1.)+crk(vP-vec3(-.13*uCs,.36,.44),4.)*.8)*uCrk*(uStarC*.05+vec3(.10,.09,.085)+uCove*.02):vec3(0.)),0.);}`, uniforms: { uL: u.uL, uStarC: u.uStarC, uHead: u.uHead, uCove: u.uCove, uOn: u.uOn, uHit: u.uHit, uCrk: u.uCrk, uCs: u.uCs, tE: u.tE } }), 1);
    // 席の中を漂う塵。日の差す所でだけ光る
    const M = new THREE.BufferGeometry(), D = new Float32Array(120 * 3); for (let i = 0; i < 120; i++) { D[i * 3] = Math.random() * 0.8 - 0.4; D[i * 3 + 1] = Math.random() * 0.55 - 0.27; D[i * 3 + 2] = Math.random() * 0.8 - 0.1; } M.setAttribute('position', new THREE.BufferAttribute(D, 3)); this.dust = new THREE.Points(M, new THREE.ShaderMaterial({ ...glass, vertexShader: LIGHT + SUN + `uniform vec3 uL,uHead;uniform float uT,uPx;varying float vA;void main(){vec3 p=position;p+=vec3(sin(uT*.21+p.y*40.),sin(uT*.17+p.z*40.),sin(uT*.19+p.x*40.))*.03;vec3 d=p-uHead;float r=length(d);vA=sun(p,uL)*(.12+pow(max(dot(d/r,uL),0.),3.))*smoothstep(.12,.3,r);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);gl_PointSize=clamp(uPx*.0011/r,1.2,5.);}`, fragmentShader: `uniform vec3 uStarC;varying float vA;void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(uStarC*vA*.3*smoothstep(.25,0.,dot(q,q)),0.);}`, uniforms: { ...LU_, uL: u.uL, uHead: u.uHead, uT: { value: 0 }, uPx: { value: 1 } } })); this.dust.frustumCulled = false; this.dust.renderOrder = 3; this.scene.add(this.dust); Promise.all(this.wait).then(() => { this.ok = true; });
  }
  // 画面上の点 (-1〜1) が、計器盤や縁に隠れるか。隠れた所に、外の敵の印を描かないために使う
  covers(x, y) {
    const c = this.cam, t = Math.tan(c.fov * Math.PI / 360), d = this.ray.set(x * t * c.aspect, y * t, -1).applyQuaternion(c.quaternion), h = Math.hypot(d.x, d.z), a = Math.atan2(Math.abs(d.x), d.z), e = d.y / h; return a > 2.55 ? e < 0.35 : e < (a < 0.56 ? -0.222 * Math.cos(a) : -0.35 * Math.sin(a));
  }
  // rig: カメラ  c: 乗っている機  R: 機体の向き
  render(r, view, dt) {
    const { rig } = view, { c, R, g } = view.ride, cam = this.cam, u = this.u, loc = (v, x, y, z) => { const l = Math.hypot(x, y, z) || 1; return v.set((x * R[0] + y * R[1] + z * R[2]) / l, (x * R[3] + y * R[4] + z * R[5]) / l, (x * R[6] + y * R[7] + z * R[8]) / l); };
    // 旋回と加速で頭がわずかに振れる
    const k = 1 - Math.exp(-dt * 5); this.sway.x += (cl(g, -1, 1) * -0.016 - this.sway.x) * k; this.sway.y += ((this.gun > 0.3 ? 0.0012 * Math.sin(view.vt * 90) : 0) - this.sway.y) * k; cam.position.copy(this.sway); cam.quaternion.set(0, 1, 0, 0).multiply(rig.lookQ); cam.fov = rig.cam.fov; cam.aspect = rig.cam.aspect; cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const s = LU_.uStar.value; loc(u.uL.value, s.x, s.y, s.z); u.uTrim.value.setRGB(...view.cols[c.fac]); const F = LU_.uFl.value.map((q, i) => ({ q, c: LU_.uFlC.value[i], k: q.w > 0 ? 1 / (1 + (q.x * q.x + q.y * q.y + q.z * q.z) * q.w) : 0 })).sort((a, b) => b.k * (b.c.x + b.c.y + b.c.z) - a.k * (a.c.x + a.c.y + a.c.z)); for (let i = 0; i < 2; i++) { loc(u.uFd.value[i], F[i].q.x, F[i].q.y, F[i].q.z); u.uFe.value[i].copy(F[i].c).multiplyScalar(F[i].k); }
    const exterior = this.shell.material.uniforms;
    exterior.tGalaxy.value = view.sky.full.texture;
    exterior.uSkyBasis.value.copy(view.skin.uniforms.uSkyBasis.value);
    exterior.uBody.value.fromArray(R);
    if (this.of !== c) {
      const style = view.w.factions[c.fac].style;
      if (!this.shells.has(style)) this.shells.set(style, fighterGeometry(style, 'seat'));
      this.shell.geometry = this.shells.get(style);
      this.of = c; this.ammo = c.ammo; this.hp = c.hp; this.on = 0; this.gun = this.warn = 0; this.pr.set(R); } if (c.ammo < this.ammo) this.gun = 1; if (view.ride.shot) { this.gun = 0.7; view.ride.shot = 0; } if (view.jolt) { this.gun = 1.6; view.jolt = 0; } if (this.shock === 1) rig.shake = Math.min(1, rig.shake + 0.35); u.uHit.value = this.shock; this.shock *= Math.exp(-dt * 7); if (this.shock < 0.01) this.shock = 0; u.uCrk.value = view.ride.fall ? 1 : 0; if (view.ride.fall) u.uCs.value = view.ride.fall.side; if (c.hp < this.hp) { this.warn = 1; rig.shake = Math.min(1.4, rig.shake + 0.8); } this.ammo = c.ammo; this.hp = c.hp; this.gun *= Math.exp(-dt * 14); this.warn *= Math.exp(-dt * 1.6); u.uGun.value = this.gun * (0.6 + 0.4 * Math.random()); u.uWarn.value = c.dead ? 1 : this.warn;
    // 灯りは席に着くと点き、点いたあとはわずかに揺らぐ。国の色を少しだけ混ぜる
    this.on += (1 - this.on) * (1 - Math.exp(-dt * 3.2)); u.uOn.value = this.on * (c.dead ? 0.35 + 0.65 * Math.random() : 1) * (1 - 0.35 * this.warn * (Math.sin(view.vt * 26) > 0 ? 1 : 0)); const T = view.cols[c.fac], tm = Math.max(0.05, ...T); u.uCove.value.set(...COVE.map((v, i) => (v * 0.86 + T[i] / tm * 0.14) * GAIN.cove)); u.uBounce.value = 0.16 * cl(u.uL.value.y + 0.25, 0, 1);
    this.pose(c, R, dt); const lod = view.W < 900 || view.quality < 0.45 ? 1 : 0; if (lod !== this.lod && this.sh) { this.lod = lod; this.sh.setSize(lod ? 1024 : 2048, lod ? 1024 : 2048); this.parts.forEach((p, i) => p.forEach(q => { q.visible = i === lod; })); } const du = this.dust.material.uniforms; du.uT.value = view.vt; du.uPx.value = view.H; this.dust.visible = !lod;
    this.holo.update(view, c, R, dt, this.on, u.uWarn.value, TILT); [u.uOwn, u.uMid, u.uTgt].forEach((q, i) => { const b = this.holo.bay[i], k = b.uC.value; q.value.set(k.r, k.g, k.b).multiplyScalar(b.uOn.value * GAIN.holo); });
    if (!this.ok) { r.clearDepth(); return; } const L = this.shC, rt = r.getRenderTarget(); L.position.copy(MID).addScaledVector(u.uL.value, 3); L.up.set(0, 0, 1); if (Math.abs(u.uL.value.z) > 0.95) L.up.set(0, 1, 0); L.lookAt(MID); L.updateMatrixWorld(); L.updateProjectionMatrix(); u.uShM.value.multiplyMatrices(L.projectionMatrix, L.matrixWorldInverse); r.setRenderTarget(this.sh); r.clear(true, true, false); r.render(this.shS, L); r.setRenderTarget(rt); r.clearDepth(); r.render(this.scene, cam);
  }
  // 操縦桿と推力レバーを、機体の動きに合わせて倒す
  pose(c, R, dt) {
    const p = this.pr, s = this.st, d = Math.max(dt, 1e-3), dot = (i, j) => R[i] * p[j] + R[i + 1] * p[j + 1] + R[i + 2] * p[j + 2], k = 1 - Math.exp(-dt * 7), to = (n, v) => { s[n] += (v - s[n]) * k; }; if (dt > 0) { to('roll', cl((dot(6, 0) / d) * 0.35 + (dot(3, 0) / d) * 0.12, -1, 1)); to('pitch', cl(dot(6, 3) / d * 0.45, -1, 1)); to('thr', cl(Math.hypot(c.vx, c.vy, c.vz) / CRAFT[c.k].speed, 0, 1)); p.set(R); }
    for (const b of this.bones) { const [x, z] = b.n === 'stick' ? [-s.pitch * 0.2, s.roll * -0.24] : b.n === 'throttle' ? [(s.thr - 0.5) * 0.5, 0] : [0, 0]; b.m.makeRotationFromEuler(E.set(x, 0, z)); const q = V.copy(b.p).applyMatrix4(b.m); b.m.setPosition(b.p.x - q.x, b.p.y - q.y, b.p.z - q.z); }
  }
}
