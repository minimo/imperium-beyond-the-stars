// 操縦席の計器。3 基の投影器の上に、自機・周囲・目標の立体像を浮かべる。会戦の状態を読むだけで、変えない。
// 座標は計器台の面 (x=左 y=面の上 z=奥、単位 m)。左の台=自機  中央=レーダー  右=目標
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { craftModel, shipModel } from './shipgeo.js';
import { stationModel } from './stationgeo.js';
import { CRAFT, SHIPS } from '../sim/data.js';
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), pc = v => Math.round(cl(v, 0, 1) * 100), hex = c => { const n = new THREE.Color(c); return n; };
export const CYAN = [0.16, 0.72, 1.0], W = 0.216, H = 0.152, TW = 333, TH = 235; // 像の板の大きさと、絵の 1 枚の画素数
const G = '#a6ecff', DIM = '#4fa3c7', WARN = '#ffb765', BAD = '#ff6a50', D = 14 /* レーダーの届く距離 */, RAD = 0.084, MAX = 900;
const OWN = [240, 122, 84], TGT = [96, 136, 80]; // 像を囲む輪の中心と半径 (絵の画素)
const at = ([x, y]) => [W / 2 - x / TW * W, 0.004 + H / 2 - y / TH * H];
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };
const PV = `varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
// 文字と輪: 色のにじみ、走査線、被弾したときの横ずれ
const TEXT = NOISE + `varying vec2 vUv;varying vec3 vP;uniform sampler2D t;uniform float uT,uOn,uWarn;uniform vec4 uR;void main(){vec2 u=vUv;float b=floor(u.y*38.);u.x+=(h11(b+floor(uT*23.))-.5)*.09*uWarn*step(.62,h11(b*3.1+floor(uT*17.)));vec2 q=uR.xy+u*uR.zw,e=vec2(.0011,0.);vec3 c=vec3(texture2D(t,q-e).r,texture2D(t,q).g,texture2D(t,q+e).b);
 float s=.86+.14*sin(vP.y*2100.),w=smoothstep(.05,0.,abs(fract(u.y*.5+uT*.13)-.5))*.25;gl_FragColor=vec4(c*1.75*uOn*(s+w),0.);}`;
// 艦や機体の像: 縁ほど明るく、表面に細い格子。現れるときは下から上へ描かれ、壊れた割合だけ赤く欠ける
const SV = `varying vec3 vN,vV,vO;uniform float uS;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-p.xyz;vO=position*uS;gl_Position=projectionMatrix*p;}`;
const SF = NOISE + `varying vec3 vN,vV,vO;uniform vec3 uC;uniform float uT,uOn,uHp,uIn;void main(){float r=vO.y*8.+.5+vO.z*2.;if(r>uIn*2.6-.8)discard;vec3 N=normalize(vN),V=normalize(vV);float f=pow(1.-abs(dot(N,V)),1.7);vec3 g=vO*150.,w=fwidth(g)*1.1+.02,a=abs(fract(g-.5)-.5);vec3 l=(1.-smoothstep(vec3(0.),w,a))*(1.-smoothstep(.75,1.,abs(N)))*smoothstep(1.2,.3,w);float k=max(l.x,max(l.y,l.z));
 float d=step(uHp,h31(floor(vO*95.)))*step(uHp,.985),n=.9+.1*sin(gl_FragCoord.y*1.6-uT*9.);vec3 c=mix(uC,vec3(1.,.12,.05),d*.85);c*=(.07+1.25*f+.34*k+d*.25)*n;c+=uC*3.*smoothstep(.12,0.,abs(r-uIn*2.6+.8));gl_FragColor=vec4(c*uOn,0.);}`;
// レーダーの面: 輪と方位の線、回る走査
const DF = `varying vec3 vP;uniform float uT,uOn;uniform vec3 uC;void main(){vec2 p=vP.xz/${RAD};float r=length(p),w=fwidth(r)*1.1,a=atan(p.x,p.y),g=0.;for(int i=1;i<4;i++)g=max(g,(1.-smoothstep(0.,w,abs(r-float(i)/3.)))*(i==3?1.:.45));float k=a*12./6.28318;float s=(1.-smoothstep(0.,w*1.2,abs(fract(k+.5)-.5)*r*.5236))*step(.3334,r)*.22;float t=(1.-smoothstep(0.,w*1.4,abs(fract(a*72./6.28318+.5)-.5)*r*.0873))*step(.94,r)*.8;float b=fract((a+uT*1.1)/6.28318);
 float f=(1.-smoothstep(0.,w*1.5,abs(abs(p.x)-p.y*.93)*.73))*step(.05,p.y)*.35;if(r>1.02)discard;gl_FragColor=vec4(uC*uOn*(g+s+t+f+.03+.10*pow(b,7.)*(1.-r*.3)),0.);}`;
const PF = `varying vec3 vC;void main(){vec2 q=gl_PointCoord-.5;float r=length(q);gl_FragColor=vec4(vC*(smoothstep(.5,.30,r)*1.3+smoothstep(.22,.0,r)),0.);}`;
// 鏡筒から立ち上る光の柱と、対物鏡の輝き
const CF = NOISE + `varying vec2 vUv;varying vec3 vN,vV;uniform float uT,uOn;uniform vec3 uC;void main(){float e=pow(abs(dot(normalize(vN),normalize(vV))),1.6),h=1.-vUv.y;float s=.55+.75*vn(vec3(vUv.x*42.,uT*.35,3.));gl_FragColor=vec4(uC*uOn*e*h*h*s*.15,0.);}`;
const LF = `varying vec2 vUv;uniform float uT,uOn;uniform vec3 uC;void main(){float r=length(vUv-.5)*2.;float g=exp(-pow((r-.80)*17.,2.))*1.3+exp(-r*r*16.)*1.5+exp(-pow((r-.42)*24.,2.))*.35+.05*(1.-r);if(r>1.)discard;gl_FragColor=vec4(uC*uOn*g,0.);}`;

export class Holo {
  // place(x): 計器台の面の x に置いた入れ物
  constructor(scene, X, place) {
    this.t = 0; this.in = 0; this.id = null; this.k = [0, 0, 0]; this.hot = 0; this.cv = document.createElement('canvas'); this.cv.width = 1024; this.cv.height = 768; this.c = this.cv.getContext('2d'); const t = this.tex = new THREE.CanvasTexture(this.cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    const uT = this.uT = { value: 0 }, uW = this.uWarn = { value: 0 }, mesh = (g, m, p, o) => { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = o; p.add(q); return q; }, M = (v, f, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: { uT, ...u }, ...ADD, ...o });
    // 光の柱と鏡筒の輝き。3 基で共有する形
    const cone = new THREE.CylinderGeometry(0.088, 0.024, 0.115, 40, 1, true), lens = new THREE.CircleGeometry(0.036, 40), CV = `varying vec2 vUv;varying vec3 vN,vV;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-p.xyz;gl_Position=projectionMatrix*p;}`;
    this.bay = X.map((x, i) => { const g = place(x), uOn = { value: 0 }, uC = { value: new THREE.Color(...CYAN) }; const a = mesh(cone, M(CV, CF, { uOn, uC }), g, 4); a.position.set(0, -0.024, 0.030); const b = mesh(lens, M(PV, LF, { uOn, uC }), g, 4); b.position.set(0, -0.0805, 0.036); b.rotation.x = -Math.PI / 2;
      const P = new THREE.PlaneGeometry(W, H), q = mesh(P, M(PV, TEXT, { t: { value: t }, uOn, uWarn: uW, uR: { value: new THREE.Vector4((i * 341 + 4) / 1024, 1 - (4 + TH) / 768, TW / 1024, TH / 768) } }), g, 6); q.rotation.y = Math.PI; q.position.set(0, 0.004, 0.010); return { g, uOn, uC }; });
    // 立体像: 先に奥行きだけを書き、手前の面だけを光らせる
    const model = (g, c) => { const o = new THREE.Group(), [x, y] = at(c), u = { uOn: g.uOn, uC: { value: new THREE.Color() }, uHp: { value: 1 }, uIn: { value: 0 }, uS: { value: 1 } }; o.position.set(x, y, -0.012); g.g.add(o); const s = new THREE.Group(); s.matrixAutoUpdate = false; o.add(s); const E = new THREE.BufferGeometry(), a = mesh(E, new THREE.ShaderMaterial({ vertexShader: SV, fragmentShader: `uniform float uIn;varying vec3 vN,vV,vO;void main(){if(vO.y*8.+.5+vO.z*2.>uIn*2.6-.8)discard;gl_FragColor=vec4(0.);}`, uniforms: u, colorWrite: false, side: THREE.DoubleSide }), s, 4.5), b = mesh(E, M(SV, SF, u, { side: THREE.DoubleSide }), s, 5); return { o, s, u, geo: null, set(q) { if (this.geo === q) return; this.geo = q; if (!q.boundingSphere) q.computeBoundingSphere(); a.geometry = b.geometry = q; u.uS.value = 0.046 / q.boundingSphere.radius; } }; };
    this.own = model(this.bay[0], OWN); this.tgt = model(this.bay[2], TGT);
    // レーダー: 面を少し起こして、奥まで見えるようにする
    const r = this.rad = new THREE.Group(); r.position.set(0, -0.012, -0.012); r.rotation.x = -0.72; this.bay[1].g.add(r); const d = mesh(new THREE.PlaneGeometry(RAD * 2.1, RAD * 2.1).rotateX(-Math.PI / 2), M(PV, DF, { uOn: this.bay[1].uOn, uC: this.bay[1].uC }), r, 5); d.position.y = 0;
    const dyn = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; }, pg = this.pg = new THREE.BufferGeometry(); pg.setAttribute('position', dyn(MAX, 3)); pg.setAttribute('aC', dyn(MAX, 3)); pg.setAttribute('aS', dyn(MAX, 1)); const pm = this.pm = M(`attribute vec3 aC;attribute float aS;uniform float uPx,uOn;varying vec3 vC;void main(){vC=aC*uOn;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=max(1.6,aS*uPx/-p.z);}`, PF, { uPx: { value: 1 }, uOn: this.bay[1].uOn }), pp = new THREE.Points(pg, pm); pp.frustumCulled = false; pp.renderOrder = 6; r.add(pp);
    const lg = this.lg = new THREE.BufferGeometry(); lg.setAttribute('position', dyn(MAX * 2, 3)); lg.setAttribute('aC', dyn(MAX * 2, 3)); const ll = new THREE.LineSegments(lg, M(`attribute vec3 aC;uniform float uOn;varying vec3 vC;void main(){vC=aC*uOn;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, `varying vec3 vC;void main(){gl_FragColor=vec4(vC,0.);}`, { uOn: this.bay[1].uOn })); ll.frustumCulled = false; ll.renderOrder = 5; r.add(ll);
    this.box = mesh(new THREE.RingGeometry(0.0062, 0.0074, 4), M(PV, `uniform float uOn;void main(){gl_FragColor=vec4(vec3(1.5)*uOn,0.);}`, { uOn: this.bay[1].uOn }), r, 7); this.box.rotation.x = 0.72 + 0.1; this.M = new THREE.Matrix4(); this.B = new Float64Array(9);
  }
  // 像の向き: 相手の向き B を、自機 R から見た向きに直す
  turn(m, B, R) { const s = m.u.uS.value, e = this.M.elements; for (let j = 0; j < 3; j++) { for (let i = 0; i < 3; i++) e[j * 4 + i] = (B[j * 3] * R[i * 3] + B[j * 3 + 1] * R[i * 3 + 1] + B[j * 3 + 2] * R[i * 3 + 2]) * s; e[j * 4 + 3] = 0; } e[12] = e[13] = e[14] = 0; e[15] = 1; m.s.matrix.copy(this.M); m.s.matrixWorldNeedsUpdate = true; }
  // c: 乗っている機  R: その向き  on: 席の灯り 0〜1  warn: 被弾 0〜1
  update(view, c, R, dt, on, warn, tilt) {
    const { w } = view, S = w.field, t = c.to && !c.to.dead ? c.to : null, B = this.B, k3 = this.k; this.uT.value = view.vt % 600; this.uWarn.value = warn; this.pm.uniforms.uPx.value = view.H * 0.5 / Math.tan(view.rig.cam.fov * Math.PI / 360); if (this.of !== c) { this.of = c; this.own.u.uIn.value = 0; this.t = 0; k3.fill(0); }
    // 点き方: 席に着くと左から順に立ち上がる。目標がなければ、右の像だけ暗くなる
    [1, 1, t ? 1 : 0.28].forEach((v, i) => { k3[i] += ((on > 0.15 + i * 0.22 ? v : 0) - k3[i]) * (1 - Math.exp(-dt * 6)); const f = 1 + 0.035 * Math.sin(view.vt * (31 + i * 7)) * Math.sin(view.vt * 3.1 + i) - 0.45 * warn * (Math.random() < 0.4 ? 1 : 0); this.bay[i].uOn.value = k3[i] * Math.max(0, f); });
    // 自機: 水平からの傾きだけを見せる
    const o = this.own, hp = cl(c.hp / (CRAFT[c.k].hp * (c.dm || 1)), 0, 1); o.set(craftModel(c.k, w.factions[c.fac].style, true).geo); o.o.rotation.x = -tilt - 0.25; o.u.uHp.value = hp; o.u.uC.value.setRGB(...CYAN); o.u.uIn.value = Math.min(1, o.u.uIn.value + dt * 1.5); const h = Math.hypot(R[6], R[8]) || 1; B[0] = R[8] / h; B[1] = 0; B[2] = -R[6] / h; B[3] = 0; B[4] = 1; B[5] = 0; B[6] = R[6] / h; B[7] = 0; B[8] = R[8] / h; this.turn(o, R, B);
    // 目標: 実際の形を、いまの向きで
    const q = this.tgt; if (t) { if (this.id !== t) { this.id = t; q.u.uIn.value = 0; } const f = w.factions[t.fac]; q.set(t.craft ? craftModel(t.k, f.style).geo : (t.st ? stationModel(f.style, t.cls) : shipModel(f.style, t.cls, 1)).geo); q.o.rotation.x = -tilt; q.u.uIn.value = Math.min(1, q.u.uIn.value + dt * 1.8); const k = view.cols[t.fac], m = Math.max(0.05, ...k); q.u.uC.value.setRGB(...k.map(v => 0.10 + v / m * 0.9)); this.bay[2].uC.value.lerp(q.u.uC.value, 1 - Math.exp(-dt * 5)); q.u.uHp.value = t.craft ? cl(t.hp / (CRAFT[t.k].hp * (t.dm || 1)), 0, 1) : (t.hull + t.arm) / Math.max(1, t.hullMax + t.armMax);
      if (t.R && !t.craft) this.turn(q, t.R, R); else { const v = Math.hypot(t.vx, t.vy, t.vz) || 1, x = (t.vx || 0) / v, y = (t.vy || 0) / v, z = (t.vz || 0) / v || 1e-3, l = Math.hypot(x, z) || 1; B[0] = z / l; B[1] = 0; B[2] = -x / l; B[3] = y * B[2]; B[4] = z * B[0] - x * B[2]; B[5] = -y * B[0]; B[6] = x; B[7] = y; B[8] = z; this.turn(q, B, R); } } else { this.id = null; q.u.uIn.value = Math.max(0, q.u.uIn.value - dt * 3); this.bay[2].uC.value.lerp(V.setRGB(...CYAN), 1 - Math.exp(-dt * 3)); }
    this.radar(view, S, c, t, R); this.t -= dt; if (this.t <= 0) { this.t = 0.09; this.draw(w, c, t); this.tex.needsUpdate = true; }
  }
  radar(view, S, c, t, R) {
    const p = this.pg.attributes, l = this.lg.attributes, P = p.position.array, C = p.aC.array, Z = p.aS.array, L = l.position.array, K = l.aC.array; let n = 0, m = 0, a = 0, b = 0, hit = false; const al = view.alpha, put = (o, s, stem) => { if (n >= MAX) return; const x = o.x - c.x, y = o.y - c.y, z = o.z - c.z, q = Math.sqrt(x * x + y * y + z * z); if (q > D || q < 1e-4) return; const e = Math.pow(q / D, 0.72) * RAD / q, X = (x * R[0] + y * R[1] + z * R[2]) * e, Y = (x * R[3] + y * R[4] + z * R[5]) * e * 0.62, F = (x * R[6] + y * R[7] + z * R[8]) * e, k = view.cols[o.fac], i = n * 3; if (o.fac === c.fac) a++; else b++;
      P[i] = X; P[i + 1] = Y; P[i + 2] = F; for (let j = 0; j < 3; j++) C[i + j] = 0.06 + k[j] * 1.25; Z[n++] = s; if (stem) { const j = m * 6; L[j] = L[j + 3] = X; L[j + 1] = 0; L[j + 4] = Y; L[j + 2] = L[j + 5] = F; for (let d = 0; d < 3; d++) { K[j + d] = k[d] * 0.08; K[j + 3 + d] = k[d] * 0.5; } m++; } if (o === t) { hit = true; this.box.position.set(X, Y, F); } };
    P[0] = P[1] = P[2] = 0; C[0] = C[1] = C[2] = 1.4; Z[0] = 0.0042; n = 1; for (const u of S.units) if (!u.dead && !(u.delay > 0)) put(u, u.len > 1 ? 0.0062 : u.len > 0.5 ? 0.0048 : 0.0036, true); for (const o of S.craft) if (!o.dead && o !== c) put(o, 0.0024, false); this.near = [a, b]; this.box.visible = hit; this.pg.setDrawRange(0, n); this.lg.setDrawRange(0, m * 2); for (const [q, k] of [[p.position, n * 3], [p.aC, n * 3], [p.aS, n], [l.position, m * 6], [l.aC, m * 6]]) { q.clearUpdateRanges(); q.addUpdateRange(0, k); q.needsUpdate = true; }
  }
  // 像に添える文字と輪。上段=3 枚  下段=照準器
  draw(w, c, t) {
    const x = this.c, F = s => `500 ${s}px "Hiragino Sans","Yu Gothic UI",system-ui,sans-serif`, T = (s, X, Y, f, col, al = 'left') => { x.font = F(f); x.fillStyle = col; x.textAlign = al; x.fillText(s, X, Y); }, tone = i => { const k = new THREE.Color(w.factions[i].color); return '#' + k.lerp(V.set('#ffffff'), 0.25).getHexString(); };
    const ring = (X, Y, r, v, col, n, wd) => { for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i + 0.18) / n * 6.2832, b = -Math.PI / 2 + (i + 0.82) / n * 6.2832; x.beginPath(); x.arc(X, Y, r, a, b); x.strokeStyle = i < Math.ceil(v * n - 1e-6) ? col : 'rgba(90,170,210,.20)'; x.lineWidth = wd; x.stroke(); } }, thin = (X, Y, r) => { x.beginPath(); x.arc(X, Y, r, 0, 6.2832); x.strokeStyle = 'rgba(110,200,240,.35)'; x.lineWidth = 1; x.stroke(); };
    x.clearRect(0, 0, 1024, 768); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 768);
    const m = c.ctl /* 操縦中 (battle/flight.js) */, sh = c.shMax ? cl(c.sh / c.shMax, 0, 1) : 0, v = Math.hypot(c.vx, c.vy, c.vz), hp = cl(c.hp / (CRAFT[c.k].hp * (c.dm || 1)), 0, 1), left = m ? m.ammo : Math.max(0, Math.round(c.ammo)), unit = m ? '誘導弾' : '残弾', am = cl(c.ammo / CRAFT[c.k].ammo, 0, 1), out = m ? m.ammo ? G : WARN : am <= 0.25 ? WARN : G, hc = hp < 0.5 ? BAD : G, A = 14, st = c.dead ? '操縦不能' : m ? m.on ? 'ブースト' : '操縦中' : c.st === 2 ? '帰艦中' : t ? c.st === 1 ? '離脱' : '接近' : '索敵中';
    // 左: 自機
    x.save(); x.translate(4, 4); T(unit, A, 30, 19, DIM); T(String(left), A - 3, 78, 50, out); T('シールド', A, 106, 18, DIM); T(pc(sh) + '%', A, 134, 27, sh < 0.3 ? WARN : '#9bd2ff'); T('機体', A, 161, 18, DIM); T(pc(hp) + '%', A, 189, 27, hc); T(st, A, 222, 21, c.dead ? BAD : st === '接近' ? WARN : G); ring(OWN[0], OWN[1], OWN[2], sh, '#7cc4ff', 40, 8); ring(OWN[0], OWN[1], OWN[2] - 13, hp, hc, 28, 5); thin(OWN[0], OWN[1], OWN[2] - 20); x.restore();
    // 中央: 届く範囲にいる数
    x.save(); x.translate(345, 4); const [a, b] = this.near || [0, 0], my = tone(c.fac), foe = tone(w.factions.findIndex((f, i) => i !== c.fac && f)); T('味方', 12, 30, 18, DIM); T(String(a), 12, 58, 28, my); T('敵', TW - 12, 30, 18, DIM, 'right'); T(String(b), TW - 12, 58, 28, foe, 'right'); x.restore();
    // 右: 目標
    x.save(); x.translate(686, 4); if (t) {
      const q = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z) || 1, h = t.craft ? cl(t.hp / (CRAFT[t.k].hp * (t.dm || 1)), 0, 1) : cl((t.hull + t.arm) / Math.max(1, t.hullMax + t.armMax), 0, 1), s = t.shMax > 0 ? cl(t.sh / t.shMax, 0, 1) : 0, B = 202; T(t.craft ? t.k === 'bomber' ? '爆撃機' : '戦闘機' : SHIPS[t.cls]?.jp || '施設', A, 32, 29, tone(t.fac)); T('距離', B, 66, 18, DIM); T(q.toFixed(1), B, 98, 32, G); if (t.shMax > 0) { ring(TGT[0], TGT[1], TGT[2], s, '#7cc4ff', 36, 7); T('シールド', B, 128, 18, DIM); T(pc(s) + '%', B, 157, 26, '#9bd2ff'); } T('船体', B, 187, 18, DIM); T(pc(h) + '%', B, 216, 26, h < 0.5 ? BAD : '#ffb59d'); ring(TGT[0], TGT[1], TGT[2] - 12, h, '#ff9b80', 28, 4); thin(TGT[0], TGT[1], TGT[2] - 19);
    } else { T('目標なし', A, 32, 27, DIM); thin(TGT[0], TGT[1], TGT[2]); thin(TGT[0], TGT[1], TGT[2] - 19); } x.restore();
    // 照準器: 中央の環が機首の向き
    const hx = 230, hy = 256 + 108; x.strokeStyle = G; x.lineWidth = 2.6; x.beginPath(); x.arc(hx, hy, 26, 0, 6.2832); for (const [i, j] of [[-1, 0], [1, 0], [0, 1]]) { x.moveTo(hx + i * 26, hy + j * 26); x.lineTo(hx + i * 50, hy + j * 50); } x.stroke(); x.fillStyle = G; x.fillRect(hx - 2, hy - 2, 4, 4); T(v.toFixed(1), 26, hy + 12, 34, G); T('速度', 26, hy - 26, 20, DIM); T(String(left), 434, hy + 12, 34, out, 'right'); T(unit, 434, hy - 26, 20, DIM, 'right');
    if (m) { const g = (X, w, v, col, s, al) => { x.fillStyle = 'rgba(90,170,210,.22)'; x.fillRect(X, hy + 34, w, 9); x.fillStyle = col; x.fillRect(X, hy + 34, w * cl(v, 0, 1), 9); T(s, al === 'left' ? X : X + w, hy + 66, 17, DIM, al); }; g(26, 112, 1 - m.heat, m.jam ? BAD : m.heat > 0.7 ? WARN : G, 'レーザー', 'left'); g(322, 112, m.fuel, m.on ? WARN : G, 'ブースト', 'right'); }
    if (m?.chase && !c.dead) T('自動追尾', hx, hy + 200, 24, WARN, 'center');
    if (c.dead) { if (Math.sin(this.uT.value * 40) > -0.5) T('操縦不能', hx, hy + 236, 34, BAD, 'center'); } else if (m && (m.jam || m.lock > 0.02)) T(m.jam ? 'レーザー過熱' : m.lock >= 1 ? 'ロックオン' : `照準中 ${pc(m.lock)}%`, hx, hy + 236, 28, m.jam || m.lock >= 1 ? BAD : WARN, 'center'); else if (t) { const q = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z), n = (m ? m.reach : CRAFT[c.k].range) + (t.len || 0) * 0.4; T(q < n ? '射程内' : '目標 ' + q.toFixed(1), hx, hy + 236, 28, q < n ? WARN : G, 'center'); } else if (c.st === 2) T('帰艦中', hx, hy + 236, 28, G, 'center');
  }
}
const V = hex('#fff');
