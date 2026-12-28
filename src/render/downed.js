// 撃墜された艦載機の最期。推力を失い、炎と煙を引いて錐もみしながら空走し、しばらくして爆発する。
// 強い一撃で落ちた機 (c.hard) はその場で爆発する。演出だけで、会戦の計算には関わらない。時間は星系内の時間
import { craftModel } from './shipgeo.js';
import { Pool } from './shipmat.js';
import { LU } from '../sim/data.js';
const rnd = (a, b) => a + (b - a) * Math.random(), MAX = 44, M = new Float32Array(16);
const spin = (R, w, dt) => { // 機体の軸まわりに回す。w: 縦・横・傾きの角速度
  for (const [a, b, k] of [[3, 6, w[0]], [6, 0, w[1]], [0, 3, w[2]]]) { const c = Math.cos(k * dt), s = Math.sin(k * dt); for (let i = 0; i < 3; i++) { const p = R[a + i], q = R[b + i]; R[a + i] = p * c + q * s; R[b + i] = q * c - p * s; } }
};

export class Downed {
  constructor(view) { this.v = view; this.list = []; }
  clear() { this.list.length = 0; }
  find(c) { return this.list.find(e => e.c === c); }
  // c: 落とされた機  R: 機体の向き (省くと進行方向)  dur: 爆発までの長さ。R を渡した機は、乗っている機として念入りに見せる
  add(c, R, dur) {
    const had = this.find(c); if (had) return had; const a = this.v.alpha, own = !!R, v = Math.hypot(c.vx, c.vy, c.vz) || 1, B = new Float64Array(9);
    if (R) B.set(R); else { const x = c.vx / v, y = c.vy / v, z = c.vz / v, h = Math.hypot(x, z) || 1; B[0] = z / h; B[2] = -x / h; B[3] = y * B[2]; B[4] = z * B[0] - x * B[2]; B[5] = -y * B[0]; B[6] = x; B[7] = y; B[8] = z; }
    const e = { c, own, x: c.px + (c.x - c.px) * a, y: c.py + (c.y - c.py) * a, z: c.pz + (c.z - c.pz) * a, vx: c.vx, vy: c.vy, vz: c.vz, R: B, w: [rnd(-1.2, 1.2), rnd(-0.8, 0.8), rnd(3, 6) * (Math.random() < 0.5 ? -1 : 1)], a: [rnd(-1, 1), rnd(-1.2, 0.2), rnd(-1, 1)], side: Math.random() < 0.5 ? 1 : -1, t: 0, dur: dur || rnd(0.5, 2.1), q: 0, n: 0, bits: [], done: false };
    this.list.push(e); this.v.vip = own; if (c.hard || !own && this.list.length > MAX) this.burst(e); else this.crack(e, own ? 1 : 0.4); this.v.vip = false; return e;
  }
  at(e, x, y, z, o) { const R = e.R, l = e.c.len; o[0] = e.x + (R[0] * x + R[3] * y + R[6] * z) * l; o[1] = e.y + (R[1] * x + R[4] * y + R[7] * z) * l; o[2] = e.z + (R[2] * x + R[5] * y + R[8] * z) * l; return o; }
  // 被弾と誘爆: 小さな火球と破片
  crack(e, k) {
    const v = this.v, { own } = e, p = this.at(e, e.side * rnd(0.1, 0.3), rnd(-0.05, 0.08), rnd(-0.4, 0.1), P); v.part(...p, e.vx, e.vy, e.vz, 0.1, (own && v.inside ? 0.04 : 0.07) * k, 0.6, 1, 0.9, 0.75, 3, 5); for (let i = 0; i < 3; i++) v.part(...p, e.vx * 0.93 + rnd(-.2, .2), e.vy * 0.93 + rnd(-.2, .2), e.vz * 0.93 + rnd(-.2, .2), rnd(0.25, 0.5), 0.034 * k, 1.1, 1, 1, 1, 1.5, 2); v.sparks(...p, e.vx * 0.8, e.vy * 0.8, e.vz * 0.8, own ? 14 : 5, 0.9, 0.0014);
    if (!e.own) return; v.light(...p, 2.6, [1, 0.55, 0.24], 0.22, 60); for (let i = 0; i < 3; i++) v.chunk(...p, e.vx * 0.8 + rnd(-.5, .5), e.vy * 0.8 + rnd(-.5, .5), e.vz * 0.8 + rnd(-.5, .5), rnd(0.002, 0.005), 0.4); v.rig.shake = Math.min(2.4, v.rig.shake + 1.3); v.jolt = 1;
  }
  burst(e) {
    if (e.done) return; e.done = true; e.t = 0; const v = this.v, { x, y, z, own } = e, k = own ? 0.55 : 0.6, X = e.vx * 0.3, Y = e.vy * 0.3, Z = e.vz * 0.3, r = q => rnd(-q, q), near = own || this.size(e) > 20;
    if (!own && v.parts.length > 1500) { v.part(x, y, z, X, Y, Z, 0.35, 0.17, 0.4, 1, 0.75, 0.45, 2.4, 0); v.sparks(x, y, z, X, Y, Z, 5, 1.2, 0.006); } else v.boom(x, y, z, X, Y, Z, own ? 0.118 : 0.1);
    if (own || this.size(e) > 14) for (let i = 0; i < (own ? 26 : 5); i++) v.chunk(x, y, z, X + r(k), Y + r(k), Z + r(k), rnd(0.003, 0.009), rnd(0.2, 0.5));
    // 近くで見える機は、機体が割れて、燃えながら散る
    if (near) { const n = own ? 3 : 2, c = [-999, -0.9, 1.3, 999]; for (let i = 0; i < n; i++) { const a = i === n - 1 ? 999 : c[i + 1], m = [-0.27, 0.02, 0.3][i], f = (m - 0.02) * 1.5; e.bits.push({ c0: c[i], c1: a, m, x, y, z, vx: X + e.R[6] * f + r(0.12), vy: Y + e.R[7] * f + r(0.12), vz: Z + e.R[8] * f + r(0.12), R: Float64Array.from(e.R), w: [r(5), r(4), r(7)], life: rnd(1.6, 2.8) }); } }
    if (own) for (let i = 0; i < 9; i++) e.bits.push({ x, y, z, vx: X + r(0.6), vy: Y + r(0.6), vz: Z + r(0.6), life: rnd(0.5, 1.5) }); // 火を引いて飛ぶ破片
    if (own) {
      for (let i = 0; i < 15; i++) v.part(x + r(.05), y + r(.05), z + r(.05), X + r(.2), Y + r(.2), Z + r(.2), rnd(0.7, 1.9), rnd(0.06, 0.14), 1.1, 1, 0.92, 0.82, 1.15, 2, 0.8); for (let i = 0; i < 12; i++) v.part(x + r(.06), y + r(.06), z + r(.06), X + r(.16), Y + r(.16), Z + r(.16), rnd(1.6, 3.4), rnd(0.09, 0.2), 1.6, 0.62, 0.42, 0.3, 0.75, 4, 0.6); v.part(x, y, z, X, Y, Z, 0.22, 0.7, 0.5, 1, 0.66, 0.36, 1, 5);
      for (let i = 1; i < 5; i++) v.delayed.push({ t: i * rnd(0.05, 0.11), x: x + r(.09), y: y + r(.09), z: z + r(.09), s: rnd(0.045, 0.085), vx: X, vy: Y, vz: Z, vip: true }); v.sparks(x, y, z, X, Y, Z, 70, 1.7, 0.0017); v.light(x, y, z, 9, [1, 0.66, 0.36], 0.9, 1.2); v.rig.shake = 2.2; v.blast = 1;
    }
    this.snd?.at(own ? 'crash' : 'boom', this.dist(e), 0, own ? 1 : 0.6);
  }
  // 割れた機体と破片: 炎と煙の尾を引く
  scatter(e, dt) {
    const v = this.v, L = e.bits; let n = 0; for (const b of L) {
      if (e.t > b.life) continue; L[n++] = b; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.R) spin(b.R, b.w, dt * 0.55); const k = 1 - e.t / b.life; if (Math.random() > dt * 95 * (0.4 + 0.6 * v.quality) * (0.35 + k)) continue; const q = b.R ? 0.02 : 0.006, x = b.x + rnd(-q, q), y = b.y + rnd(-q, q), z = b.z + rnd(-q, q);
      if (Math.random() < 0.25 + 0.5 * k) v.part(x, y, z, b.vx * 0.5, b.vy * 0.5, b.vz * 0.5, rnd(0.18, 0.42), (b.R ? rnd(0.018, 0.034) : rnd(0.008, 0.016)) * (0.5 + 0.5 * k), 1.4, 1, 1, 1, 1.6, 2); else v.part(x, y, z, b.vx * 0.3, b.vy * 0.3, b.vz * 0.3, rnd(0.7, 1.5), b.R ? 0.024 : 0.011, 3, 0.3, 0.26, 0.24, 0.5, 4);
    } L.length = n;
  }
  dist(e) { const L = this.v.camL; return L ? Math.hypot(e.x - L.x, e.y - L.y, e.z - L.z) : 99; }
  size(e) { return e.c.len / (this.dist(e) * this.v.rig.px); } // 画面上の長さ (px)
  tick(dt, audio) {
    this.snd = audio; const v = this.v, L = this.list; let n = 0; if (dt <= 0) return;
    for (const e of L) {
      v.vip = e.own; e.t += dt; if (e.done) { e.x += e.vx * 0.12 * dt; e.y += e.vy * 0.12 * dt; e.z += e.vz * 0.12 * dt; this.scatter(e, dt); if (e.t < 6) L[n++] = e; continue; } L[n++] = e; const g = Math.min(1, e.t / 0.7), d = Math.exp(-dt * 0.3);
      e.vx = e.vx * d + e.a[0] * dt * g; e.vy = e.vy * d + e.a[1] * dt * g; e.vz = e.vz * d + e.a[2] * dt * g; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; const s = (0.12 + 0.88 * g * g) * (e.own ? 0.62 : 1) * dt; spin(e.R, e.w, s);
      if (e.t >= e.dur) { this.burst(e); continue; }
      // 誘爆。終わりに近いほど続けて起きる
      if (e.own && e.t > e.dur * [0.3, 0.52, 0.7, 0.83, 0.93][e.n]) { e.n++; this.crack(e, 0.8 + e.n * 0.12); audio?.at('crack', 0, rnd(-.6, .6)); }
      const px = this.size(e); if (px < 1.2 && !e.own) continue; // 点にしか見えない機は、尾だけを描く
      e.q += dt * (e.own ? 90 : px < 6 ? 6 : 12 + Math.min(20, px)) * (0.35 + 0.65 * v.quality); while (e.q > 1) {
        e.q--; const p = this.at(e, e.side * rnd(0.05, 0.22), rnd(-0.04, 0.06), rnd(-0.45, -0.1), P), k = e.own ? rnd(0.72, 0.94) : rnd(0.55, 0.9);
        if (Math.random() < 0.55) v.part(...p, e.vx * k, e.vy * k, e.vz * k, rnd(0.12, 0.34), rnd(0.01, 0.021), 1.5, 1, 1, 1, 1.5, 2); else v.part(...p, e.vx * k * 0.6, e.vy * k * 0.6, e.vz * k * 0.6, rnd(0.6, 1.5), rnd(0.012, 0.024), 3.2, 0.2, 0.19, 0.19, 0.6, 4); if (Math.random() < 0.12) v.sparks(...p, e.vx * 0.8, e.vy * 0.8, e.vz * 0.8, 2, 0.5, 0.0012);
      }
      if (!e.own) continue; // 乗っている機: 風防の外を火の粉が流れ、炎が席を照らす
      if (Math.random() < dt * 60) { const p = this.at(e, rnd(-0.5, 0.5), rnd(-0.1, 0.35), rnd(0.7, 1.3), P), R = e.R; v.parts.push({ x: p[0], y: p[1], z: p[2], vx: e.vx - R[6] * 0.9 + rnd(-.1, .1), vy: e.vy - R[7] * 0.9 + rnd(-.1, .1), vz: e.vz - R[8] * 0.9 + rnd(-.1, .1), t: 0, life: rnd(0.12, 0.3), size: rnd(0.0004, 0.0009), grow: 0, r: 1, g: 0.6, b: 0.25, a: 2, type: 9, drag: 0, rot: 0, sd: 0 }); }
      if (v.inside && Math.random() < dt * 75) { const p = this.at(e, e.side * rnd(-0.1, 0.42), rnd(-0.06, 0.2), rnd(0.75, 1.15), P), R = e.R, k = rnd(0.35, 0.8), f = Math.random() < 0.62; v.part(...p, e.vx - R[6] * k + rnd(-.05, .05), e.vy - R[7] * k + rnd(-.05, .05), e.vz - R[8] * k + rnd(-.05, .05), rnd(0.07, 0.16), f ? rnd(0.006, 0.013) : rnd(0.012, 0.02), 1.6, f ? 1 : 0.2, f ? 1 : 0.18, f ? 1 : 0.17, f ? 1.3 : 0.7, f ? 2 : 4); } // 機首から上がる炎と煙が、風防をかすめる
      if (Math.random() < dt * 40) v.light(...this.at(e, e.side * 0.35, 0.1, 0.05, P), rnd(0.5, 1.3), [1, 0.42, 0.14], 0.12, 60); v.rig.shake = Math.max(v.rig.shake, 0.18 + 0.3 * e.t / e.dur);
    } L.length = n; v.vip = false;
  }
  draw(setM) {
    const v = this.v; for (const e of this.list) {
      for (const b of e.bits) { const k = v.cols[e.c.fac], fade = Math.min(1, (b.life - e.t) * 2.5); if (!b.R) { v.spr.add(b.x, b.y, b.z, 0.012, 1, 0.5, 0.18, 1.6 * fade, 0); continue; } const m = craftModel(e.c.k, v.w.factions[e.c.fac].style, true), key = 'W' + m.key; if (!v.pools.has(key)) v.pools.set(key, new Pool(m.geo, v.matW, 8, v.dyn, false)); const l = b.m * e.c.len, R = b.R; setM(M, R, b.x - R[6] * l, b.y - R[7] * l, b.z - R[8] * l, 0.01); v.pools.get(key).add(M, k[0] * 0.5, k[1] * 0.5, k[2] * 0.5, 0.95, 1, b.c0, b.c1, e.c.seed + b.m, 1, Math.min(1, e.t / 3), 5); v.spr.add(b.x, b.y, b.z, 0.05, 1, 0.45, 0.15, 0.5 * fade, 0); }
      if (e.done || e.own && v.inside) continue; const px = this.size(e), mn = e.c.len / px, k = v.cols[e.c.fac], fl = 0.6 + 0.4 * Math.random();
      if (px > 2.5) { const near = e.own || px > 55 && e.c.k === 'fighter', m = craftModel(e.c.k, v.w.factions[e.c.fac].style, near); setM(M, e.R, e.x, e.y, e.z, 0.01); v.pool(m.key, () => m.geo, false).add(M, k[0] * 0.6, k[1] * 0.6, k[2] * 0.6, 1, 1, -999, 999, e.c.seed, 1, near ? -0.72 : 0 /* 噴射口の火も消える */, 5); }
      const s = px > 55 ? 0.05 : 0.16; v.lin.add(e.x - e.vx * s, e.y - e.vy * s, e.z - e.vz * s, e.x, e.y, e.z, Math.max(0.008, mn * 0.9), 1, 0.42, 0.12, 0.75 * fl, 1); v.spr.add(e.x, e.y, e.z, Math.max(0.035, mn * 1.4), 1, 0.46, 0.15, 0.8 * fl, 0);
    }
  }
  // 乗っていた機の、いまの位置 (銀河座標) を o に入れる
  place(e, S, o) { o.x = S.x * LU + e.x; o.y = S.y * LU + e.y; o.z = S.z * LU + e.z; return o; }
}
const P = [0, 0, 0];
