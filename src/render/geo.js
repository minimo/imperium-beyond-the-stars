// 手続き的メッシュビルダー。面ごとに色・材質・種別を焼き込み、1 ドローコールで艦全体を描けるようにする。
import * as THREE from 'three';
import { RNG } from '../sim/rng.js';
// 種別 kind: 0=装甲 1=灯火/窓 2=推進器 3=機械部 4=放熱板
export const MAT = {
  hull: { c: [0.40, 0.43, 0.47], r: 0.62, m: 0.45, k: 0 }, hull2: { c: [0.29, 0.315, 0.35], r: 0.68, m: 0.5, k: 0 }, dark: { c: [0.10, 0.11, 0.125], r: 0.78, m: 0.4, k: 3 }, mech: { c: [0.21, 0.215, 0.225], r: 0.55, m: 0.75, k: 3 },
  plate: { c: [0.56, 0.575, 0.60], r: 0.60, m: 0.35, k: 0 }, // 主力艦の明るい装甲板
  trim: { c: [0.5, 0.5, 0.5], r: 0.6, m: 0.25, k: 0, t: 1 }, win: { c: [1.0, 0.86, 0.62], r: 0.4, m: 0, k: 1 }, winb: { c: [0.55, 0.78, 1.0], r: 0.4, m: 0, k: 1 }, eng: { c: [1, 1, 1], r: 0.5, m: 0, k: 2 }, rad: { c: [0.15, 0.14, 0.14], r: 0.5, m: 0.6, k: 4 }, gold: { c: [0.52, 0.42, 0.24], r: 0.42, m: 0.8, k: 3 }, solar: { c: [0.035, 0.06, 0.14], r: 0.28, m: 0.55, k: 5 }, red: { c: [1, 0.12, 0.06], r: 0.5, m: 0, k: 1 }, white: { c: [0.62, 0.63, 0.64], r: 0.6, m: 0.2, k: 0 }, rust: { c: [0.33, 0.24, 0.18], r: 0.85, m: 0.3, k: 0 },
};
const V = new THREE.Vector3(), W = new THREE.Vector3(), X = new THREE.Vector3(), N = new THREE.Vector3();
export class Geo {
  constructor(seed = 1) { this.p = []; this.n = []; this.c = []; this.m = []; this.k = []; this.mat = new THREE.Matrix4(); this.st = []; this.rng = new RNG(seed); this.tier = 0; this.tone = 1; }
  push(m) { this.st.push(this.mat.clone()); this.mat.multiply(m); return this; }
  pop() { this.mat = this.st.pop(); return this; }
  at(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) { return this.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s))); }
  tri(a, b, c, M, na, nb, nc) {
    V.set(...a).applyMatrix4(this.mat); W.set(...b).applyMatrix4(this.mat); X.set(...c).applyMatrix4(this.mat); this.p.push(V.x, V.y, V.z, W.x, W.y, W.z, X.x, X.y, X.z);
    if (na) for (const q of [na, nb, nc]) { N.set(...q).transformDirection(this.mat); this.n.push(N.x, N.y, N.z); } else { N.copy(W).sub(V).cross(X.sub(V)).normalize(); for (let i = 0; i < 3; i++) this.n.push(N.x, N.y, N.z); }
    const t = this.tone; for (let i = 0; i < 3; i++) { this.c.push(M.c[0] * t, M.c[1] * t, M.c[2] * t); this.m.push(M.r, M.m, M.t || 0); this.k.push(M.k + this.tier * 8); }
  }
  quad(a, b, c, d, M, n) { if (n) { this.tri(a, b, c, M, n[0], n[1], n[2]); this.tri(a, c, d, M, n[0], n[2], n[3]); } else { this.tri(a, b, c, M); this.tri(a, c, d, M); } }
  // 直方体 (上面を絞れる)
  box(x, y, z, sx, sy, sz, M = MAT.hull, tx = 1, tz = 1, shz = 0) {
    const a = sx / 2, b = sy / 2, c = sz / 2, P = [[x - a, y - b, z - c], [x + a, y - b, z - c], [x + a, y - b, z + c], [x - a, y - b, z + c], [x - a * tx, y + b, z - c * tz + shz], [x + a * tx, y + b, z - c * tz + shz], [x + a * tx, y + b, z + c * tz + shz], [x - a * tx, y + b, z + c * tz + shz]];
    this.quad(P[0], P[1], P[2], P[3], M); this.quad(P[7], P[6], P[5], P[4], M); this.quad(P[3], P[2], P[6], P[7], M); this.quad(P[1], P[0], P[4], P[5], M); this.quad(P[0], P[3], P[7], P[4], M); this.quad(P[2], P[1], P[5], P[6], M);
  }
  // z 軸に沿った多角形断面のロフト。sec: [{z,w,h,x,y}] poly: 正規化断面 (反時計回り)
  loft(sec, poly, M = MAT.hull, smooth = false, cap = true) {
    const n = poly.length, R = sec.map(s => poly.map(q => [(s.x || 0) + q[0] * s.w / 2, (s.y || 0) + q[1] * s.h / 2, s.z]));
    const nr = smooth ? sec.map((s, i) => poly.map((q, j) => { const a = poly[(j + n - 1) % n], b = poly[(j + 1) % n], t = [(b[0] - a[0]) * s.w, (b[1] - a[1]) * s.h], l = Math.hypot(t[0], t[1]) || 1; const i0 = Math.max(0, i - 1), i1 = Math.min(sec.length - 1, i + 1), dz = sec[i1].z - sec[i0].z || 1, dr = ((sec[i1].w - sec[i0].w) * Math.abs(q[0]) + (sec[i1].h - sec[i0].h) * Math.abs(q[1])) / 2 / dz; const v = [t[1] / l, -t[0] / l, -dr], L = Math.hypot(...v); return v.map(e => e / L); })) : null;
    for (let i = 0; i < sec.length - 1; i++) { const Mi = sec[i].M || M; for (let j = 0; j < n; j++) { const k = (j + 1) % n; this.quad(R[i][j], R[i][k], R[i + 1][k], R[i + 1][j], Mi, nr && [nr[i][j], nr[i][k], nr[i + 1][k], nr[i + 1][j]]); } }
    if (cap) { const c = (r, s, f) => { const o = [s.x || 0, s.y || 0, s.z]; if (s.w < 1e-3) return; for (let j = 0; j < n; j++) { const k = (j + 1) % n; f ? this.tri(o, r[k], r[j], M) : this.tri(o, r[j], r[k], M); } }; c(R[0], sec[0], true); c(R[R.length - 1], sec[sec.length - 1], false); }
  }
  // z 軸方向の円柱/円錐台
  cyl(x, y, z, r0, r1, len, seg = 12, M = MAT.mech, open = false, inner = null) {
    const c = z - len / 2, d = z + len / 2; for (let i = 0; i < seg; i++) { const a = i / seg * 6.28319, b = (i + 1) / seg * 6.28319, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), k = (r0 - r1) / len;
      this.quad([x + ca * r0, y + sa * r0, c], [x + cb * r0, y + sb * r0, c], [x + cb * r1, y + sb * r1, d], [x + ca * r1, y + sa * r1, d], M, [[ca, sa, k], [cb, sb, k], [cb, sb, k], [ca, sa, k]]);
      if (!open) { this.tri([x, y, c], [x + cb * r0, y + sb * r0, c], [x + ca * r0, y + sa * r0, c], M); this.tri([x, y, d], [x + ca * r1, y + sa * r1, d], [x + cb * r1, y + sb * r1, d], M); }
      if (inner) this.quad([x + cb * r0 * .92, y + sb * r0 * .92, c], [x + ca * r0 * .92, y + sa * r0 * .92, c], [x + ca * r1 * .8, y + sa * r1 * .8, d], [x + cb * r1 * .8, y + sb * r1 * .8, d], inner); }
  }
  cylY(x, y, z, r0, r1, h, seg, M) { this.at(x, y, z, -Math.PI / 2); this.cyl(0, 0, 0, r0, r1, h, seg, M); this.pop(); }
  cylX(x, y, z, r, len, seg, M) { this.at(x, y, z, 0, Math.PI / 2); this.cyl(0, 0, 0, r, r, len, seg, M); this.pop(); }
  rod(a, b, r, M = MAT.mech, seg = 5) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()); this.push(new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1))); this.cyl(0, 0, 0, r, r, l, seg, M); this.pop(); }
  sphere(x, y, z, r, M = MAT.white, seg = 12, sy = 1, sz = 1) { const h = seg >> 1; const pt = (i, j) => { const t = i / h * Math.PI, p = j / seg * 6.28319; return [Math.sin(t) * Math.cos(p), Math.cos(t), Math.sin(t) * Math.sin(p)]; }; for (let i = 0; i < h; i++) for (let j = 0; j < seg; j++) { const q = [pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j)], P = q.map(v => [x + v[0] * r, y + v[1] * r * sy, z + v[2] * r * sz]); this.quad(P[0], P[1], P[2], P[3], M, q); } }
  // リング (Y 軸回り)。rw=半径方向の幅、h=高さ
  ring(x, y, z, r, rw, h, seg, M, a0 = 0, a1 = 6.28319) { for (let i = 0; i < seg; i++) { const a = a0 + (a1 - a0) * i / seg, b = a0 + (a1 - a0) * (i + 1) / seg, P = (t, q, v) => [x + Math.cos(t) * q, y + v, z + Math.sin(t) * q], i0 = r - rw / 2, o = r + rw / 2, u = h / 2; this.quad(P(a, i0, u), P(b, i0, u), P(b, o, u), P(a, o, u), M); this.quad(P(a, o, -u), P(b, o, -u), P(b, i0, -u), P(a, i0, -u), M); this.quad(P(a, o, u), P(b, o, u), P(b, o, -u), P(a, o, -u), M); this.quad(P(b, i0, u), P(a, i0, u), P(a, i0, -u), P(b, i0, -u), M); if (a1 - a0 < 6.28 && i === 0) this.quad(P(a, i0, -u), P(a, o, -u), P(a, o, u), P(a, i0, u), M); if (a1 - a0 < 6.28 && i === seg - 1) this.quad(P(b, i0, u), P(b, o, u), P(b, o, -u), P(b, i0, -u), M); } }
  truss(z0, z1, w, h, x = 0, y = 0, M = MAT.mech, step = 0) { const n = Math.max(2, Math.round((z1 - z0) / (step || Math.max(w, h)))), r = Math.min(w, h) * 0.055, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(q => [x + q[0] * w / 2, y + q[1] * h / 2]); for (const q of c) this.rod([q[0], q[1], z0], [q[0], q[1], z1], r * 1.3, M, 4); for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n, zz = z0 + (z1 - z0) * (i + 1) / n; for (let j = 0; j < 4; j++) { const a = c[j], b = c[(j + 1) % 4]; this.rod([a[0], a[1], z], [b[0], b[1], z], r, M, 3); if (i < n) this.rod([a[0], a[1], z], [b[0], b[1], zz], r, M, 3); } } }
  get count() { return this.p.length / 9; }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 1)); g.computeBoundingSphere(); return g; }
}
export const POLY = {
  slab: c => [[1, -1 + c], [1, 1 - c], [1 - c, 1], [-1 + c, 1], [-1, 1 - c], [-1, -1 + c], [-1 + c, -1], [1 - c, -1]],
  hex: () => [[1, 0], [0.52, 1], [-0.52, 1], [-1, 0], [-0.52, -1], [0.52, -1]],
  round: (n = 20, e = 2.4) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.28319, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / e), Math.sign(s) * Math.pow(Math.abs(s), 2 / e)]; }),
  keel: () => [[1, 0.1], [0.72, 0.8], [0.3, 1], [-0.3, 1], [-0.72, 0.8], [-1, 0.1], [-0.55, -0.75], [-0.16, -1], [0.16, -1], [0.55, -0.75]],
  blade: () => [[0.75, -0.55], [1, 0.05], [0.7, 0.6], [0.16, 1], [-0.16, 1], [-0.7, 0.6], [-1, 0.05], [-0.75, -0.55], [-0.14, -1], [0.14, -1]],
};
