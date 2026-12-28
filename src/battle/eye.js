// 乗る視点: 飛んでいる自軍の戦闘機の一機 (指定のたびにランダムに選び直す。操縦席か、少し後ろから見る) と、選んだ艦 (艦橋か、艦の後ろから見る)。
// 見るだけなら会戦の進行には関わらない (操縦は pilot.js)。機の抽選に会戦の乱数 (w.rng) を使うと、同じシードの展開が変わってしまうので使わない
import { LU } from '../sim/data.js';
import { fighterEye, LEN } from '../render/fightergeo.js';
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = v => { const l = Math.hypot(...v) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
// 乗っているものごとの見る位置。fov: 画角  rest: 正面を見るときの上下の向き (操縦席は計器の像が、艦の後方は艦と前方の戦場が、画面に収まる向き)
export const SEATS = { fighter: { cockpit: { jp: 'コックピット', fov: 62, rest: -0.075 }, behind: { jp: '後方', fov: 50, rest: 0 } }, bridge: { bridge: { jp: '艦橋', fov: 56, rest: 0 }, behind: { jp: '後方', fov: 50, rest: -0.2 } } };
const LINGER = 1.4, WRECK = 3.2 /* 沈没・撃墜のあと、その場に留まる秒数 */, SINK = 2.6 /* 後方からは、誘爆のあとの大きな爆発 (艦の長さに応じて遅れる) まで見届ける */, FALL = 4.4; // 撃墜されてから爆発するまでの秒数 (1倍速で)

// 前の向き h と、傾きのない上下から、向き (左・上・前) を作る
const level = (h, B) => { const g = Math.hypot(h[0], h[2]) || 1e-3; B[0] = h[2] / g; B[1] = 0; B[2] = -h[0] / g; B[3] = h[1] * B[2]; B[4] = h[2] * B[0] - h[0] * B[2]; B[5] = -h[1] * B[0]; B[6] = h[0]; B[7] = h[1]; B[8] = h[2]; return B; };

export class Eye {
  constructor(app) { this.app = app; this.at = { fighter: 'cockpit', bridge: 'bridge' }; this.off(); } // at: 戦闘機と艦を、それぞれどこから見るか (SEATS の名前)
  get seat() { return this.at[this.k]; }
  get on() { return !!this.k; }
  // k: '' | 'fighter' | 'bridge' (艦)  o: 乗っている機か艦  back: 戻るときの視点
  // 戦闘機の視点にいる間は時間を 1 倍で進め、出たら乗る前の速さに戻す
  pace(on) { const { app } = this; if (on && !this.spd) { this.spd = app.speed; app.speed = 1; } else if (!on && this.spd) { app.speed = this.spd; this.spd = 0; } }
  off() { this.app.pilot.auto(); this.pace(false); this.k = ''; this.o = this.back = null; this.lost = 0; this.fate = ''; this.app.view.ride = null; this.app.view.rig.eye = null; }
  sit(v) { const q = SEATS[this.k]?.[v], F = this.k === 'fighter' && this.app.view.ride; if (!q || this.seat === v || !F && this.fate) return; /* 沈んだ艦の目の位置は、もう決められない */ this.at[this.k] = v; if (F) { if (F.fall?.done) return; /* 爆発を外から見ている間は、次の機から効く */ F.out = v === 'behind'; } const r = this.app.view.rig, e = r.eye; e.fov = r.ef = q.fov; e.zoom = 1; r.g.yaw = r.yaw = 0; r.g.pitch = r.pitch = q.rest; if (!F) this.lens(); this.app.cut = 1; this.app.hud.refresh(); }
  flip() { if (this.k) this.sit(Object.keys(SEATS[this.k]).find(v => v !== this.seat)); }
  get rest() { return SEATS[this.k][this.seat].rest; }
  get falling() { const F = this.app.view.ride?.fall; return this.k === 'fighter' && this.o.dead && this.o.hp <= 0 && !this.o.hard /* その場で爆発する */ && !F?.done; }
  get gone() { const o = this.o; return this.k === 'fighter' ? o.dead ? o.hp <= 0 ? this.falling ? '操縦不能' : '撃墜' : o.orphan > 14 ? '喪失' : '帰艦' : '' : o.dead ? '沈没' : o.sys < 0 ? '戦場を離脱' : ''; }
  board(k, o, get, dist, near) {
    const { app } = this, r = app.view.rig; if (!this.k) { const f = r.fl, p = f && f.get() || r.g; this.back = { x: p.x, y: p.y, z: p.z, dist: r.goal, yaw: f ? f.y0 + f.dy : r.g.yaw, pitch: f ? f.p1 : r.g.pitch, all: !!app.all && r.follow === app.all.get }; }
    this.pace(k === 'fighter'); this.k = k; this.o = o; this.lost = 0; this.fate = ''; app.all = null; app.pending = null; if (k !== 'fighter') { app.pilot.auto(); app.view.ride = null; } r.enter(get, dist, near, SEATS[k][this.seat].fov); r.g.pitch = r.pitch = this.rest; if (k === 'fighter') app.pilot.board(); else this.lens(); app.over.box = null; app.cut = 1; app.hud.refresh(); return true;
  }
  // 自軍の戦闘機から一機を選ぶ。直前の機は除く。戦場の外を向いた機に当たると何も映らないので、敵を追っていて前方に艦が見える機、帰艦中でない機の順に優先する
  fighter() {
    const w = this.app.w, S = w.field, L = S.craft.filter(c => c.k === 'fighter' && c.fac === w.player && !c.dead && c !== this.o), A = L.filter(c => c.st !== 2), B = A.filter(c => c.to && !c.to.dead && S.units.some(u => { const x = u.x - c.x, y = u.y - c.y, z = u.z - c.z, l = Math.hypot(x, y, z); return !u.dead && l < u.len * 45 && x * c.vx + y * c.vy + z * c.vz > 0.85 * l * Math.hypot(c.vx, c.vy, c.vz); })), P = B.length ? B : A.length ? A : L, c = P[Math.floor(Math.random() * P.length)]; return !!c && this.board('fighter', c, this.chase(c), 6, 0.004);
  }
  // 艦の視点。艦橋から始め、後方へは sit で切り替える
  bridge(u) { if (!u || u.dead || u.sys < 0) return false; this.at.bridge = 'bridge'; return this.board('bridge', u, this.helm(u), 1.4, 0.005); }
  // 後方では、艦の全体に影が落ちるように目安の距離を伸ばす。艦橋では、窓のすぐ前の構造物が欠けないように近くから描く
  lens() { const r = this.app.view.rig, l = this.o.len, out = this.seat === 'behind'; r.dist = r.g.dist = Math.max(1.4, l * (out ? 2.2 : 1.3)); r.eye.near = out ? cl(l * 0.02, 0.006, 0.03) : cl(l * 0.003, 0.0014, 0.005); }
  // 艦の目の位置。後方では艦の少し上を中心に見る。艦より遅れて向きを変え、傾きは地平に合わせるので、艦の回頭や傾きが画面の中で見える
  helm(u) {
    const { app } = this, v = app.view, o = {}, q = {}, h = [0, 0, 0], B = new Float64Array(9); let t = -1;
    return () => {
      const p = v.bridge(u, o); if (!p) return null; if (this.at.bridge !== 'behind') { t = -1; o.arm = 0; return o; }
      const R = o.R, k = t < 0 ? 1 : 1 - Math.exp((t - app.now) * (0.9 + app.speed * 0.5)); t = app.now; for (let i = 0; i < 3; i++) h[i] += (R[6 + i] - h[i]) * k; unit(h); level(h, B);
      v.unitPos(u, q); q.y += u.len * 0.13; q.R = B; q.arm = u.len * 1.25; return q;
    };
  }
  // 戦闘機の姿勢と目の位置: 進行方向へ滑らかに向き、旋回の内側へ傾く。真上や真下を向いても上下が跳ねないよう、直前の上向きを引き継ぐ。
  // 後方からの視点は機体より遅れて向きを変え、傾きも浅くするので、旋回する機体が画面の中で動いて見える
  chase(c) {
    const [side, up, fore] = fighterEye(this.app.w.factions[c.fac].style).map(v => v * c.len / LEN);
    const { app } = this, v = app.view, f = [0, 0, 1], n = [0, 1, 0], d = [0, 0, 1], ride = this.app.view.ride = { c, R: new Float64Array(9), f, n, g: 0, out: this.at.fighter === 'behind', fall: null, shot: 0 }, o = { R: ride.R, arm: 0 }, h = [0, 0, 1], B = new Float64Array(9); let t = -1, bank = 0;
    return () => {
      const S = app.w.field, a = v.alpha, dt = t < 0 ? 1e3 : app.now - t, k = 1 - Math.exp(-dt * (2.5 + app.speed * 1.5)), fly = app.pilot.live && app.pilot.fl.c === c; t = app.now;
      if (c.dead) { if (c.hp > 0) return null; if (!ride.fall) ride.fall = v.downed.add(c, ride.R, FALL * app.speed * S.pace); return this.wreck(ride, o, h, dt, [side, up, fore]); }
      if (fly) { for (let i = 0; i < 3; i++) d[i] = f[i]; } /* 操縦中の向きは pilot.js が回す */ else if (Math.hypot(c.vx, c.vy, c.vz) > 0.05) { d[0] = c.vx; d[1] = c.vy; d[2] = c.vz; unit(d); if (dot(d, f) < -0.98 && dt < 1) d[0] += 0.3; } if (!fly) { for (let i = 0; i < 3; i++) f[i] += (d[i] - f[i]) * k; unit(f); n[1] += 1.5 * (1 - Math.exp(-dt * 1.2)); }
      let q = dot(n, f); if (1 - Math.abs(q) / Math.hypot(...n) < 1e-4) { n[2] += 0.1; q = dot(n, f); } for (let i = 0; i < 3; i++) n[i] -= f[i] * q; unit(n);
      const s = [n[1] * f[2] - n[2] * f[1], n[2] * f[0] - n[0] * f[2], n[0] * f[1] - n[1] * f[0]] /* 左 */, w = fly ? -app.pilot.x * 0.6 : cl(dot(d, s) * 2.4, -1.1, 1.1); bank += (w - bank) * (dt > 1 ? 0 : 1 - Math.exp(-dt * (fly ? 5 : 3))); const C = Math.cos(bank), N = Math.sin(bank), R = ride.R; ride.g = bank;
      for (let i = 0; i < 3; i++) { R[i] = s[i] * C - n[i] * N; R[3 + i] = n[i] * C + s[i] * N; R[6 + i] = f[i]; }
      const X = S.x * LU + c.px + (c.x - c.px) * a, Y = S.y * LU + c.py + (c.y - c.py) * a, Z = S.z * LU + c.pz + (c.z - c.pz) * a;
      if (!ride.out) {
        o.R = R; o.arm = 0;
        o.x = X + R[0] * side + R[3] * up + R[6] * fore;
        o.y = Y + R[1] * side + R[4] * up + R[7] * fore;
        o.z = Z + R[2] * side + R[5] * up + R[8] * fore;
        for (let i = 0; i < 3; i++) h[i] = f[i];
        return o;
      }
      const kh = 1 - Math.exp(-dt * (fly ? 5.5 : 1.8 + app.speed)); for (let i = 0; i < 3; i++) h[i] += (f[i] - h[i]) * kh; unit(h); q = dot(n, h); const y = unit(n.map((e, i) => e - h[i] * q)), x = [y[1] * h[2] - y[2] * h[1], y[2] * h[0] - y[0] * h[2], y[0] * h[1] - y[1] * h[0]], b = bank * 0.3, Cb = Math.cos(b), Nb = Math.sin(b); for (let i = 0; i < 3; i++) { B[i] = x[i] * Cb - y[i] * Nb; B[3 + i] = y[i] * Cb + x[i] * Nb; B[6 + i] = h[i]; }
      o.R = B; o.arm = 0.17; o.x = X + B[3] * 0.03; o.y = Y + B[4] * 0.03; o.z = Z + B[5] * 0.03; return o;
    };
  }
  // 撃墜されたあと: 錐もみする操縦席 (か、すぐ後ろ) から見続け、爆発の瞬間に外へ引いて、火球と破片を映す
  wreck(ride, o, h, dt, eye) {
    const { app } = this, S = app.w.field, F = ride.fall, c = ride.c, r = app.view.rig, l = Math.hypot(F.vx, F.vy, F.vz) || 1, R = ride.R; for (let i = 0; i < 9; i++) R[i] = F.R[i]; ride.g = 0; app.view.downed.place(F, S, o); for (const a of ['x', 'y', 'z']) c[a] = c['p' + a] = F[a]; c.vx = F.vx; c.vy = F.vy; c.vz = F.vz;
    if (!F.done && !ride.out) { o.R = R; o.arm = 0; o.x += R[0] * eye[0] + R[3] * eye[1] + R[6] * eye[2]; o.y += R[1] * eye[0] + R[4] * eye[1] + R[7] * eye[2]; o.z += R[2] * eye[0] + R[5] * eye[1] + R[8] * eye[2]; for (let i = 0; i < 3; i++) h[i] = R[6 + i]; return o; }
    if (!F.done && !ride.tilt) { ride.tilt = true; if (Math.abs(r.g.yaw) < 0.3) { r.g.yaw = 0.95 * F.side; r.g.pitch = -0.34; } } // 煙の中に入らないよう、斜め上へ回り込む。見回しで変えられる
    if (F.done && !ride.end) { ride.end = true; ride.out = true; r.g.yaw = r.yaw = 0; r.g.pitch = r.pitch = -0.12; r.eye.fov = r.ef = SEATS.fighter.behind.fov; r.eye.kick = 0; r.eye.zoom = 1; ride.arm = 0.34; }
    const k = 1 - Math.exp(-dt * 2.5); if (!F.done) { h[0] += (F.vx / l - h[0]) * k; h[1] += (F.vy / l - h[1]) * k; h[2] += (F.vz / l - h[2]) * k; unit(h); } const B = level(h, ride.B || (ride.B = new Float64Array(9)));
    ride.arm = (ride.arm || 0.17) + ((F.done ? 0.72 : 0.3) - (ride.arm || 0.17)) * (1 - Math.exp(-dt * (F.done ? 0.9 : 1.5))); o.R = B; o.arm = ride.arm; return o;
  }
  // 乗っている機や艦がいなくなったら、少し留まってから、次の機か元の視点へ移る
  tick(dt) {
    if (!this.k) return; const g = this.gone; if (!g) return; if (this.fate !== g) { this.fate = g; this.app.hud.refresh(); } if (g === '操縦不能') { if (!this.app.paused) this.app.audio.at('alarm', 0, 0); return; } this.lost += dt; if (this.lost < (g === '帰艦' ? 0.3 : g === '撃墜' ? WRECK : g === '沈没' && this.seat === 'behind' ? SINK + this.o.len * 0.65 : LINGER)) return;
    if (this.k === 'fighter' && this.fighter()) return; this.leave();
  }
  // 元の視点へ戻る。艦隊を選んでいれば、いつもどおりその艦隊を中央に映す
  leave() {
    if (!this.k) return; const { app } = this, r = app.view.rig, b = this.back; this.off(); r.jump(b.x, b.y, b.z, b.dist, b.yaw, b.pitch); const get = app.sel && app.track(), p = get && get(); if (p) { r.jump(p.x, p.y, p.z, Math.max(b.dist, app.lens() * 1.6 + 0.4)); r.follow = get; } else if (b.all) app.overview(b.yaw, b.pitch, 1e-3); app.cut = 1; app.hud.refresh();
  }
}
