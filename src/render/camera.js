// カメラリグ: 銀河→星系→戦術を対数ズームで連続的につなぐ。位置は倍精度の銀河座標 (LU) で保持する。
import * as THREE from 'three';
import { LU } from '../sim/data.js';
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), ease = t => t * t * t * (t * (t * 6 - 15) + 10), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const BM = new THREE.Matrix4(), BX = new THREE.Vector3(), BY = new THREE.Vector3(), BZ = new THREE.Vector3(), LE = new THREE.Euler(0, 0, 0, 'YXZ');
export class Rig {
  constructor() { this.cam = new THREE.PerspectiveCamera(30, 1, 1, 1e5); this.x = this.y = this.z = 0; this.dist = 60000; this.yaw = 0.6; this.pitch = 1.0; this.g = { x: 0, y: 0, z: 0, dist: 60000, yaw: 0.6, pitch: 1.0 }; this.follow = null; this.fl = null; this.shake = 0; this.drift = 0; this.panned = 0; /* 手で動かした量 (px) */ this.min = 0.35; this.max = 72000; this.eye = null; this.lookQ = new THREE.Quaternion(); /* 見回しの向き */ }
  get mode() { return this.dist > 2600 ? 'galaxy' : this.dist > 26 ? 'system' : 'tactical'; }
  jump(x, y, z, dist, yaw = this.yaw, pitch = this.pitch) { this.eye = null; Object.assign(this, { x, y, z, dist, yaw, pitch }); Object.assign(this.g, { x, y, z, dist, yaw, pitch }); this.fl = null; }
  // 滑らかな移動。離れた場所へは一度引いてから寄る
  fly(get, dist, yaw, pitch, dur) { const p = get(); if (!p) return; const sep = Math.hypot(p.x - this.x, p.y - this.y, p.z - this.z), hump = Math.max(0, Math.log(Math.max(1, sep * 0.75) / Math.max(this.dist, dist))); this.fl = { get, x: this.x, y: this.y, z: this.z, d0: Math.log(this.dist), d1: Math.log(dist), y0: this.yaw, dy: wrap(yaw - this.yaw), p0: this.pitch, p1: pitch, t: 0, dur: dur || cl(2.4 + hump * 0.5 + Math.abs(Math.log(this.dist / dist)) * 0.3, 2.4, 6), hump }; const f = this.fl, N = 64, c = f.tab = new Float32Array(N + 1); for (let i = 1; i <= N; i++) c[i] = c[i - 1] + Math.exp(f.d0 + (f.d1 - f.d0) * ease((i - 0.5) / N) + hump * Math.pow(Math.sin(Math.PI * (i - 0.5) / N), 1.5)) * Math.sin(Math.PI * (i - 0.5) / N); for (let i = 0; i <= N; i++) c[i] /= c[N]; this.follow = get; }
  stop() { if (this.fl) { this.g.x = this.x; this.g.y = this.y; this.g.z = this.z; this.g.dist = this.dist; this.g.yaw = this.yaw; this.g.pitch = this.pitch; this.fl = null; } this.follow = null; this.drift = 0; }
  // 一人称の視点。get は目の位置と向き { x, y, z, R } (R は艦と同じ並び: 左・上・前) を返す。null の間は最後の位置に留まる。
  // 返す値の arm が 0 より大きければ、その点を中心に arm だけ後ろへ下がって見る。その間の g.yaw / g.pitch は正面からの見回しの角度、dist は描き込みや影の細かさを決める目安の距離になる。元の視点へは jump などで戻す
  enter(get, dist, near, fov = 56) { this.stop(); this.eye = { get, near, fov, zoom: 1, p: get() }; this.yaw = this.pitch = this.g.yaw = this.g.pitch = 0; this.dist = this.g.dist = dist; this.ef = fov; }
  look(dt, aspect) {
    const e = this.eye, g = this.g, c = this.cam, p = e.p = e.get() || e.p, R = p.R, k = 1 - Math.exp(-dt * 14); g.pitch = cl(g.pitch, -1.35, 1.35); this.yaw += (g.yaw - this.yaw) * k; this.pitch += (g.pitch - this.pitch) * k; this.ef += (e.fov + (e.kick || 0) - this.ef) * k; /* kick: ブーストで広がる分 */
    c.fov = this.ef; c.aspect = aspect; c.near = e.near; c.far = 90000; c.position.set(0, 0, 0); c.quaternion.setFromRotationMatrix(BM.makeBasis(BX.set(-R[0], -R[1], -R[2]), BY.set(R[3], R[4], R[5]), BZ.set(-R[6], -R[7], -R[8]))).multiply(this.lookQ.setFromEuler(LE.set(this.pitch, -this.yaw, 0)));
    this.arm = (p.arm || 0) * e.zoom; BZ.set(0, 0, this.arm).applyQuaternion(c.quaternion); this.x = g.x = p.x + BZ.x; this.y = g.y = p.y + BZ.y; this.z = g.z = p.z + BZ.z;
  }
  update(dt, aspect) {
    if (this.eye) this.look(dt, aspect); else this.orbit(dt, aspect);
    const c = this.cam; if (this.shake > 0.0005) { const s = this.shake * 0.012; c.rotateX((Math.random() - 0.5) * s); c.rotateY((Math.random() - 0.5) * s); this.shake *= Math.exp(-dt * 5); }
    c.updateMatrixWorld(); c.updateProjectionMatrix(); this.px = 2 * Math.tan(c.fov * Math.PI / 360) / Math.max(1, this.h || 900);
  }
  orbit(dt, aspect) {
    const g = this.g;
    if (this.fl) {
      const f = this.fl; f.t = Math.min(1, f.t + dt / f.dur); const p = f.get() || { x: this.x, y: this.y, z: this.z }, e = ease(f.t), q = f.t * 64, qi = Math.min(63, Math.floor(q)), m = f.tab[qi] + (f.tab[qi + 1] - f.tab[qi]) * (q - qi); this.x = f.x + (p.x - f.x) * m; this.y = f.y + (p.y - f.y) * m; this.z = f.z + (p.z - f.z) * m;
      this.dist = Math.exp(f.d0 + (f.d1 - f.d0) * e + f.hump * Math.pow(Math.sin(Math.PI * f.t), 1.5)); this.yaw = f.y0 + f.dy * e; this.pitch = f.p0 + (f.p1 - f.p0) * e + (f.hump > 0.5 ? Math.sin(Math.PI * f.t) * 0.15 * (1.3 - this.pitch) : 0); Object.assign(g, { x: this.x, y: this.y, z: this.z, dist: this.dist, yaw: this.yaw, pitch: this.pitch }); if (f.t >= 1) this.fl = null;
    } else {
      // 対象の移動分はそのまま足して遅れずに追う。大きく飛んだときは滑らかに移る (solid は位置が連続だと分かっている対象で、高速航行でも遅れない)
      if (this.follow) { const p = this.follow(); if (p) { const q = this.fp; if (q && q.f === this.follow) { const a = p.x - q.x, b = p.y - q.y, c = p.z - q.z; if (this.follow.solid || Math.abs(a) + Math.abs(b) + Math.abs(c) < 400) { this.x += a; this.y += b; this.z += c; } } this.fp = { f: this.follow, x: p.x, y: p.y, z: p.z }; g.x = p.x; g.y = p.y; g.z = p.z; } else this.follow = null; }
      g.yaw += this.drift * dt; g.pitch = cl(g.pitch, -1.35, 1.5); g.dist = cl(g.dist, this.min, this.max); const k = 1 - Math.exp(-dt * 6), kf = this.follow ? 1 - Math.exp(-dt * 8) : k; this.x += (g.x - this.x) * kf; this.y += (g.y - this.y) * kf; this.z += (g.z - this.z) * kf; this.dist = Math.exp(Math.log(this.dist) + (Math.log(g.dist) - Math.log(this.dist)) * k); this.yaw += (g.yaw - this.yaw) * k; this.pitch += (g.pitch - this.pitch) * k;
    }
    const c = this.cam; c.fov = this.fov(this.dist); c.aspect = aspect; c.near = cl(this.dist * 0.012, 0.008, 300); c.far = Math.max(90000, this.dist * 3);
    const cp = Math.cos(this.pitch), d = this.dist; c.position.set(Math.sin(this.yaw) * cp * d, Math.sin(this.pitch) * d, Math.cos(this.yaw) * cp * d); c.up.set(0, 1, 0); c.lookAt(0, 0, 0);
  }
  fov(d) { return 42 + (27 - 42) * cl((Math.log(d) - Math.log(60)) / (Math.log(9000) - Math.log(60)), 0, 1); }
  // 拡大・縮小や移動が終わったときの距離
  get goal() { return this.fl ? Math.exp(this.fl.d1) : this.g.dist; }
  pan(dx, dy) { if (this.eye) { this.g.yaw -= dx * this.px; this.g.pitch += dy * this.px; return; } this.stop(); this.panned += Math.abs(dx) + Math.abs(dy); const s = this.dist * this.px, c = Math.cos(this.yaw), n = Math.sin(this.yaw), k = 1 / Math.max(0.35, Math.sin(Math.abs(this.pitch))); this.g.x -= (dx * c + dy * n * k) * s; this.g.z -= (-dx * n + dy * c * k) * s; const L = 900 * LU; this.g.x = cl(this.g.x, -L, L); this.g.z = cl(this.g.z, -L, L); }
}
