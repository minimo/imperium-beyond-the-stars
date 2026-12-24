// 天の川銀河の円盤: 棒状の中心、4 本の渦状腕とオリオン腕、暗黒帯、星団。形の数値は sim/galaxy.js の ARMS と共有する
// 座標は円盤の半径を 1 とする (銀河半径 R の DISC 倍)
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { ARMS, armAngle } from '../sim/galaxy.js';
import { LU } from '../sim/data.js';
export const DISC = 1.28;
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
const sat = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- ガスと無数の暗い星の光 -------------------------------------------------
// 重いノイズを毎フレーム計算しないよう、生成時に 1 度だけテクスチャへ描く (平方根で符号化)
const GAS = NOISE + `varying vec2 vU;uniform float bar,tw,rot,sd;uniform vec4 arm[5],neb[4];uniform vec3 vd[3];
mat2 rt(float t){float c=cos(t),s=sin(t);return mat2(c,s,-s,c);}
void main(){vec2 p=vU;float r=length(p);if(r>1.){gl_FragColor=vec4(0.);return;}
 vec2 wv=vec2(fbm(vec3(p*5.,sd),5),fbm(vec3(p*5.,sd+31.),5))-.5;
 // 腕の縁を乱し、模様は差動回転で引き伸ばされた筋にする
 vec2 P=p+wv*.075*smoothstep(.12,.45,r);float R=length(P),a=atan(P.y,P.x),lr=log(max(R,bar*.7)/bar);vec2 U=rt(-tw*.55*lr)*p;
 float cl=fbm(vec3(U*11.+wv*1.5,sd+3.),7),fl=ridge(vec3(U*15.+wv*5.,sd+9.),7),wp=ridge(vec3(p*24.+wv*7.,sd+14.),6);
 float sp=1./sqrt(1.+tw*tw),L=0.,D=0.,H=0.;
 for(int i=0;i<5;i++){vec4 A=arm[i];float d=a-rot-A.x-tw*lr;d=atan(sin(d),cos(d));float w=(.016+.036*R)*(.75+.35*A.w),x=-sign(tw)*d*R*sp/w;float e=A.w*smoothstep(A.y*.86,A.y*1.12,R)*(1.-smoothstep(A.z*.74,A.z,R));
  L+=e*exp(-x*x*(x>0.?.5:1.25));D+=e*exp(-pow((x+1.)/.45,2.));H+=e*exp(-pow((x+.2)/.6,2.));}
 // 棒: 角の丸い楕円。外へ向かって淡くなり、縁に沿って暗い筋が走る。まわりを淡い環が囲む
 float u=p.x*cos(rot)+p.y*sin(rot),v=p.y*cos(rot)-p.x*sin(rot),bu=abs(u)/bar;
 float m=pow(pow(bu,2.4)+pow(abs(v)/(bar*.38),2.4),1./2.4),B=exp(-m*m*1.6);
 float lane=exp(-pow((v+sign(tw)*sign(u)*(.014+.046*bu*bu)+wv.y*.09)/.010,2.))*smoothstep(.15,.45,bu)*smoothstep(1.05,.75,bu)*smoothstep(.25,.75,wp);
 float me=length(vec2(u/(bar*1.10),v/(bar*.82)));float ring=exp(-pow((me-1.+wv.x*.3)/.12,2.));
 float E=exp(-r/.17),E2=exp(-r/.36);
 vec3 c=(vec3(.60,.45,.30)*E*.30+vec3(.13,.15,.21)*E2*.40)*(.50+.55*cl+.45*wp);
 c+=vec3(.70,.50,.30)*B*(.60+.25*cl+.25*wp)+vec3(.80,.62,.42)*exp(-r*r/.0020)*.55;
 vec3 ac=mix(vec3(.43,.45,.56),vec3(.24,.34,.60),smoothstep(.18,.55,r));float tx=(.14+1.6*cl*cl)*(.30+1.4*wp);
 c+=ac*(L+ring*.24)*tx*(.92-.40*r);c+=ac*pow(fl,3.)*.26*smoothstep(.20,.34,r)*(1.-smoothstep(.55,.95,r));
 c+=vec3(.66,.17,.26)*smoothstep(.60,.76,fbm(vec3(p*27.,sd+20.),4))*H*.62+vec3(.34,.50,.92)*smoothstep(.61,.78,fbm(vec3(p*41.,sd+27.),4))*H*.55;
 float tau=D*(1.3*smoothstep(.15,.65,fl)+1.2*smoothstep(.30,.80,wp))+(.7*fl*fl+.5*wp*wp)*smoothstep(bar*.75,bar*1.25,r)*(1.-smoothstep(.5,.9,r))+.55*lane;c*=exp(-tau*vec3(.72,1.,1.38));
 for(int i=0;i<4;i++){float d=length(p-neb[i].xy)/neb[i].z;float n=fbm(vec3(p*13.,sd+float(i)*7.),6),n2=ridge(vec3(p*11.+n,sd+float(i)),5);float k=smoothstep(1.35,.1,d+(.5-n)*1.3);vec3 h=neb[i].w<.33?vec3(.44,.13,.20):neb[i].w<.66?vec3(.12,.27,.40):vec3(.34,.22,.12);c+=h*k*(.12+.9*n2*n)*.45;}
 for(int i=0;i<3;i++){float d=length(p-vd[i].xy)/vd[i].z;c*=1.-.40*smoothstep(1.2,.4,d+(cl-.5)*.5);}
 c*=1.-smoothstep(.70,1.,r+wv.x*.3);gl_FragColor=vec4(sqrt(clamp(c/1.6,0.,1.))+(h21(gl_FragCoord.xy)-.5)/255.,1.);}`;
function gas(G, r, renderer, fade, R) {
  const bar = G.bar / DISC, q = G.R * DISC, size = Math.min(4096, renderer.capabilities.maxTextureSize), rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  const bake = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { bar: { value: bar }, tw: { value: G.twist }, rot: { value: G.rot }, sd: { value: r.range(0, 50) }, arm: { value: ARMS.map(A => new THREE.Vector4(A.off, A.start * bar, A.end / DISC, A.amp)) }, neb: { value: G.nebulae.map(n => new THREE.Vector4(n.x / q, n.z / q, n.r / q, n.hue)) }, vd: { value: G.voids.map(n => new THREE.Vector3(n.x / q, n.z / q, n.r / q)) } }, vertexShader: 'varying vec2 vU;void main(){vU=position.xy;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: GAS });
  const s = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bake); quad.frustumCulled = false; s.add(quad); const o = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(o); quad.geometry.dispose(); bake.dispose();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { f: fade, t: { value: rt.texture } }, vertexShader: `varying vec2 vP;varying float vD;void main(){vP=position.xz;vec4 m=modelViewMatrix*vec4(position.x*${R.toFixed(1)},-300.,position.z*${R.toFixed(1)},1.);vD=-m.z;gl_Position=projectionMatrix*m;}`, fragmentShader: 'varying vec2 vP;varying float vD;uniform float f;uniform sampler2D t;void main(){vec3 c=texture2D(t,vP*.5+.5).rgb;gl_FragColor=vec4(c*c*1.4*f*smoothstep(1500.,9000.,vD),1.);}' })); m.frustumCulled = false; m.renderOrder = 0; return { mesh: m, rt };
}

// ---- 星粒 -------------------------------------------------------------------
const WARM = [[1, 0.80, 0.56], [1, 0.70, 0.47], [1, 0.87, 0.68]], DISK = [[1, 0.84, 0.64], [0.98, 0.93, 0.88], [0.74, 0.83, 1]], YOUNG = [[0.62, 0.75, 1], [0.80, 0.88, 1], [0.97, 0.94, 0.92], [1, 0.60, 0.48]];
function stars(G, r, fade, R) {
  const N = 120000, P = new Float32Array(N * 3), C = new Float32Array(N * 3), Z = new Float32Array(N), bar = G.bar / DISC, cr = Math.cos(G.rot), sr = Math.sin(G.rot), sg = -Math.sign(G.twist), sp = 1 / Math.hypot(1, G.twist); let n = 0, X = 0, Y = 0;
  const put = (x, z, h, col, I, big = 1) => { if (n >= N) return; const m = Math.pow(r.next(), 9) * big, i = n++ * 3, k = I * (0.15 + m * 1.9); P[i] = x * R; P[i + 1] = r.gauss() * h * R; P[i + 2] = z * R; C[i] = col[0] * k; C[i + 1] = col[1] * k; C[i + 2] = col[2] * k; Z[i / 3] = 0.62 + m * 1.45; };
  // 腕 A の中心線から外側へ s だけ離れた点
  const at = (A, rr, s) => { const a = G.rot + A.off + armAngle(G, rr * DISC) + sg * s / (rr * sp); X = Math.cos(a) * rr; Y = Math.sin(a) * rr; };
  const wide = (A, rr) => (0.016 + 0.036 * rr) * (0.75 + 0.35 * A.amp) * 0.72, env = (A, rr) => sat(rr, A.start * bar * 0.86, A.start * bar * 1.12) * (1 - sat(rr, A.end / DISC * 0.74, A.end / DISC)) * (1.1 - 0.6 * rr);
  const along = A => { const lo = A.start * bar * 0.88, hi = A.end / DISC; for (let i = 0; i < 40; i++) { const rr = lo + (hi - lo) * r.next(); if (r.next() < env(A, rr)) return rr; } return lo * 1.1; };
  const total = ARMS.reduce((s, A) => s + A.amp * (A.end / DISC - A.start * bar), 0), pick = () => { let t = r.next() * total; for (const A of ARMS) { t -= A.amp * (A.end / DISC - A.start * bar); if (t <= 0) return A; } return ARMS[0]; };
  // 棒と中心の膨らみ: 古く黄みを帯びた星
  for (let i = 0; i < 21000; i++) { let u, v, m; do { u = r.gauss() * 0.58; v = r.gauss() * 0.52; m = Math.pow(Math.pow(Math.abs(u), 2.4) + Math.pow(Math.abs(v), 2.4), 1 / 2.4); } while (m > 1.25); u *= bar; v *= bar * 0.38; put(u * cr - v * sr, u * sr + v * cr, 0.022, r.pick(WARM), 0.40); }
  for (let i = 0; i < 4500; i++) { const a = r.range(0, 6.283), d = Math.abs(r.gauss()) * 0.042; put(Math.cos(a) * d, Math.sin(a) * d, 0.026, r.pick(WARM), 0.42); }
  for (let i = 0; i < 3500; i++) { const a = r.range(0, 6.283), d = 1 + r.gauss() * 0.09, u = Math.cos(a) * bar * 1.10 * d, v = Math.sin(a) * bar * 0.82 * d; put(u * cr - v * sr, u * sr + v * cr, 0.010, r.pick(DISK), 0.40); }
  // 円盤全体に散る星: 腕と腕の間を埋める。中心ほど密
  for (let i = 0; i < 36000; i++) { let d; do d = -0.155 * Math.log(Math.max(1e-9, r.next() * r.next())); while (d > 0.92); const a = r.range(0, 6.283); put(Math.cos(a) * d, Math.sin(a) * d, 0.012, r.pick(DISK), 0.44 - 0.16 * d); }
  // 腕から外側へ枝分かれする羽毛状の筋
  for (let k = 0; k < 70; k++) { const A = pick(), r0 = along(A), len = r.range(0.05, 0.13), op = r.range(0.35, 0.6); at(A, r0, 0); const a0 = Math.atan2(Y, X); for (let i = 0; i < 110; i++) { const t = Math.pow(r.next(), 1.3), rr = r0 + len * t, a = a0 + G.twist * op * Math.log(rr / r0) + r.gauss() * 0.010 / rr; put(Math.cos(a) * rr + r.gauss() * 0.003, Math.sin(a) * rr + r.gauss() * 0.003, 0.008, r.pick(YOUNG), 0.40 * (1 - 0.6 * t)); } }
  // 腕に沿った星団
  for (let k = 0; k < 420; k++) { const A = pick(), rr = along(A), w = wide(A, rr), z = r.range(0.0022, 0.0075), q = r.int(14, 60); at(A, rr, r.gauss() * w * 0.7); const cx = X, cz = Y, col = r.pick(YOUNG); for (let i = 0; i < q; i++) put(cx + r.gauss() * z, cz + r.gauss() * z, 0.006, r.chance(0.6) ? col : r.pick(YOUNG), 0.40); }
  // 腕の星: 内側の縁は鋭く、外側へなだらかに薄れる
  while (n < N) { const A = pick(), rr = along(A), g = r.gauss() * wide(A, rr); at(A, rr, g > 0 ? g * 1.55 : g); put(X, Y, 0.010, r.pick(YOUNG), 0.46 - 0.14 * rr); }
  // 画素の格子に対する位置で明るさが変わると、またたいて見える。縁の滑らかな 4px 以上の点にし、広げた分だけ暗くして総光量を保つ
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('col', new THREE.BufferAttribute(C, 3)); g.setAttribute('sz', new THREE.BufferAttribute(Z, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ ...ADD, uniforms: { f: fade, k: { value: 1 } }, vertexShader: 'attribute vec3 col;attribute float sz;uniform float f,k;varying vec3 vC;void main(){vec4 m=modelViewMatrix*vec4(position,1.);float s=sz*k*1.16,p=max(4.,s);vC=col*f*smoothstep(600.,5000.,-m.z)*(s*s)/(p*p);gl_Position=projectionMatrix*m;gl_PointSize=p;}', fragmentShader: 'varying vec3 vC;void main(){vec2 q=gl_PointCoord*2.-1.;float a=1.-dot(q,q);if(a<0.)discard;gl_FragColor=vec4(vC*a*a,1.);}' })); p.frustumCulled = false; p.renderOrder = 1; return p;
}

export function galaxyDisc(G, r, renderer, fade) { const R = G.R * DISC * LU, g = gas(G, r, renderer, fade, R); return { stars: stars(G, r, fade, R), gas: g.mesh, dispose: () => g.rt.dispose() }; }
