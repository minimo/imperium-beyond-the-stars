// プレイヤーが操縦する戦闘機の飛行と兵器。会戦の 1 刻みごとに combat.js の craftStep から呼ばれる (機の ctl に入れておく)。
// 画面や入力には触れない。向き (f, n) は 1 コマごとに pilot.js が in に従って turn で回す。時間と速度は艦載機と同じ、星系内の時間が基準
import { WEAPONS } from '../sim/data.js';
import { fx, hitCraft, hurt, segHit } from '../sim/combat.js';
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
export const SPEED = { slow: 1.7, cruise: 4.6, max: 7.5, boost: 10.5, rate: 9 } /* rate: 加減速を続けたとき、1 秒に変わる速さ */, TURN = 2.9, ROLL = 5;
export const LASER = { kind: 'claser', range: 5.5, dmg: 1.25, cd: 0.07, cone: 0.085, vs: [1, 0.9, 1.1], size: 0.4, heat: 0.034, cool: 0.5 }; // cone: この角度までのずれは、狙っている敵へ自動で合わせる
export const AAM = { ...WEAPONS.missile, n: 6, load: 5, range: 11, speed: 13, accel: 26, turnR: 7.5, life: 1.8, fuse: 0.2, dmg: 26, foe: 14, size: 1.2 }; // dmg: 艦への威力 foe: 艦載機への威力 load: 1 発の補充にかかる秒数
const GAP = 3.6, TURNIN = 9 /* 自動追尾で、艦載機との間に空ける距離と、小回りのために速さを落とし始める距離 */, LOCK = 0.5, SEEK = 14, HULL = 5; // 照準の完了までの秒数、目標を探す距離、船体に当たったときの傷み (正面から最高速で当たると助からない)

export class Flight {
  // f, n: 機首と上の向き (描画側と同じ配列を共有する)
  constructor(c, f, n) {
    this.c = c; this.f = f; this.n = n; this.in = { x: 0, y: 0, roll: 0, fire: false, msl: false, boost: false, slow: false, acc: 0 }; this.set = SPEED.cruise; /* 加減速で決めた速さ。手を離しても保つ */ this.dry = false; this.chase = false; /* 自動追尾 */ this.go = 0; this.away = null;
    this.v = Math.max(SPEED.slow, Math.hypot(c.vx, c.vy, c.vz)); this.heat = 0; this.jam = false; this.fuel = 1; this.on = false; this.ammo = AAM.n; this.load = 0; this.lock = 0; this.pin = false; this.cd = this.cdm = this.sd = this.scan = this.bump = 0; this.kills = 0; this.deny = this.shots = this.fired = this.hits = 0; this.far = false; this.tough = 0.36;
  }
  get dodge() { return this.on ? 0.35 : 0.8; } // ブースト中は当たりにくい
  get pace() { const v = this.set - SPEED.cruise; return v > 0 ? v / (SPEED.max - SPEED.cruise) : v / (SPEED.cruise - SPEED.slow); } // 決めた速さ。-1: 最も遅い 0: 巡航 1: 最も速い
  get reach() { return LASER.range; }
  get locked() { return this.lock >= 1 && !!this.c.to; }
  // 向きを回す。dt は星系内の時間。x: 右 y: 上 roll: 右へ傾ける (いずれも -1〜1)
  turn(dt) {
    const { f, n } = this, I = this.in, k = TURN * dt * (this.on ? 0.62 : I.slow || this.chase && this.go < 3 ? 1.2 : this.chase ? 1 : 1 - 0.18 * this.pace) /* 遅いほど小回りが利く */, s = [n[1] * f[2] - n[2] * f[1], n[2] * f[0] - n[0] * f[2], n[0] * f[1] - n[1] * f[0]] /* 左 */, r = I.roll * ROLL * dt;
    for (let i = 0; i < 3; i++) f[i] += (n[i] * I.y - s[i] * I.x) * k; unit(f); for (let i = 0; i < 3; i++) n[i] -= s[i] * r;
    if (!I.roll) n[1] += 0.9 * (1 - Math.exp(-dt * 1.6)) * (1 - Math.abs(I.y) * 0.8) * (1 - f[1] * f[1]); // 手を離すと、ゆっくり水平へ戻る
    const q = dot(n, f); for (let i = 0; i < 3; i++) n[i] -= f[i] * q; unit(n);
  }
  bear(o) { const d = [o.x - this.c.x, o.y - this.c.y, o.z - this.c.z], l = Math.hypot(...d) || 1e-6; return { d: l, a: Math.acos(cl(dot(d, this.f) / l, -1, 1)) }; }
  foes(w, s) { const { c } = this, L = [], see = o => { if (o.dead || o.disabled || o.delay > 0 || w.war[c.fac * 16 + o.fac] !== 1) return; const q = this.bear(o); if (q.d < SEEK + (o.craft ? 0 : o.len) && q.a < 1.1) L.push({ o, k: q.a + q.d * 0.05 + (o.craft ? 0 : 0.12) }); }; s.craft.forEach(see); s.units.forEach(see); return L.sort((a, b) => a.k - b.k); }
  aim(t, pin) { if (t !== this.c.to) this.lock = 0; this.c.to = t; this.pin = pin; }
  // 目標を次の敵へ移す
  next(w, s, d = 1) { const L = this.foes(w, s).slice(0, 8), i = L.findIndex(q => q.o === this.c.to); if (!L.length) return false; this.aim(L[(i + d + L.length) % L.length].o, true); return true; }

  // 自動追尾: 狙っている敵へ機首を向け続け、間合いを保つ (in の x・y と、速さ go を決める)。撃つのはプレイヤー。a: 描画の補間
  follow(w, s, a = 1) {
    const { c, f, n } = this, I = this.in; let t = c.to; I.x = I.y = 0; this.go = 0;
    if (!t || t.dead || t.disabled || !t.craft && t.sys !== s.id) { // 倒したか見失ったら、いちばん近い敵へ
      let b = null, bs = 1e9; for (const L of [s.craft, s.units]) for (const o of L) { if (o.dead || o.disabled || o.delay > 0 || w.war[c.fac * 16 + o.fac] !== 1) continue; const g = this.bear(o), k = g.d + g.a * 2 + (o.craft ? 0 : 4); if (k < bs) { bs = k; b = o; } } this.away = null; if (!b) return false; this.aim(b, true); t = b;
    }
    const at = (o, k, p) => o[p] + (o[k] - o[p]) * a, x = at(c, 'x', 'px'), y = at(c, 'y', 'py'), z = at(c, 'z', 'pz'), D = [at(t, 'x', 'px') - x, at(t, 'y', 'py') - y, at(t, 'z', 'pz') - z], d = Math.hypot(...D) || 1e-6, len = t.craft ? 0 : t.len, vt = Math.hypot(t.vx || 0, t.vy || 0, t.vz || 0); unit(D);
    this.go = t.craft ? cl(vt + (d - GAP) * 1.8, SPEED.slow, SPEED.max) : cl(vt + (d - len * 0.6 - 2.6) * 1.1, 2.4, SPEED.max);
    // 艦へは、ぶつかる前に横へ抜け、離れてから向き直る
    if (!t.craft) { if (this.away && d > len * 0.6 + 5) this.away = null; else if (!this.away && d < len * 0.6 + 1.7) { const q = dot(f, D), p = f.map((v, i) => v - D[i] * q); this.away = unit(Math.hypot(...p) > 0.05 ? p : [...n]); } } else this.away = null;
    if (this.away) { for (let i = 0; i < 3; i++) D[i] = this.away[i] - D[i] * 0.7; unit(D); this.go = SPEED.max; }
    // 行く手をふさぐ艦や天体をよける
    const look = this.v * 0.8, dodge = (ox, oy, oz, r, reach) => { const e = [ox - x, oy - y, oz - z], l = dot(e, f); if (l < -r || l > look + reach) return; const p = f.map((v, i) => e[i] - v * l), h = Math.hypot(...p); if (h > r) return; const k = 2.4 * (1 - h / r) * (1 - Math.max(0, l - reach) / look), q = h > 0.02 ? p.map(v => -v / h) : n; for (let i = 0; i < 3; i++) D[i] += q[i] * k; };
    for (const o of s.units) if (o !== t && !o.dead && !(o.delay > 0) && Math.abs(o.x - x) + Math.abs(o.y - y) + Math.abs(o.z - z) < 14 + o.len * 2) dodge(o.x, o.y, o.z, o.len * 0.55 + 0.35, o.len * 0.55); if (s.starR) dodge(0, 0, 0, s.starR * 1.6 + 2, s.starR * 1.6 + 2); (s.pp || []).forEach((p, i) => { const r = s.planets[i].r * 1.12 + 1; dodge(p.x, p.y, p.z, r, r); });
    const r = -(D[0] * (n[1] * f[2] - n[2] * f[1]) + D[1] * (n[2] * f[0] - n[0] * f[2]) + D[2] * (n[0] * f[1] - n[1] * f[0])), u = dot(D, n), h = Math.hypot(r, u), e = Math.atan2(h, dot(D, f)), g = Math.min(1, e * 7); if (t.craft && d < TURNIN) this.go = SPEED.slow + (this.go - SPEED.slow) * cl(1.35 - e * 1.1, 0, 1); /* 大きく外れたら、速さを落として小回りする */ if (h > 1e-4) { I.x = r / h * g; I.y = u / h * g; } else if (dot(D, f) < 0) I.x = 1; return true;
  }

  step(w, s, c, dt) {
    const I = this.in, f = this.f; this.cd -= dt; this.cdm -= dt; this.scan -= dt; this.bump -= dt; c.st = 0; c.orphan = 0;
    // 速さ: ブーストは燃料が続く間だけ効き、燃料は時間がたつと戻る。使い切ったら、押し直すまで効かない
    if (!this.chase) this.set = cl(this.set + I.acc * SPEED.rate * dt, SPEED.slow, SPEED.max); if (!I.boost) this.dry = false; else if (this.on && this.fuel <= 0) this.dry = true; this.on = I.boost && !this.dry && this.fuel > (this.on ? 0 : 0.12); this.fuel = cl(this.fuel + dt * (this.on ? -0.4 : 0.2), 0, 1); const go = this.on ? SPEED.boost : I.slow ? SPEED.slow : this.chase && this.go ? I.acc ? I.acc > 0 ? SPEED.max : SPEED.slow : this.go : this.set; this.v += (go - this.v) * (1 - Math.exp(-dt * (this.on ? 5 : 2.6)));
    const k = 1 - Math.exp(-dt * 7); c.vx += (f[0] * this.v - c.vx) * k; c.vy += (f[1] * this.v - c.vy) * k; c.vz += (f[2] * this.v - c.vz) * k; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    this.crash(w, s, c); if (c.dead) return; this.fence(w, c, dt);
    // 目標: 自動で選んだ敵が正面から外れたら選び直す。自分で選んだ目標は、いなくなるか遠く離れるまで変えない
    const t = c.to, q = t && !t.dead && !t.disabled && (t.craft || t.sys === s.id) ? this.bear(t) : null; if (!q || q.d > (this.chase ? 1e9 : this.pin ? 20 : SEEK + 2) || !this.pin && q.a > 0.5) { if (!q) this.aim(null, false); if (this.scan <= 0) { this.scan = 0.12; const b = this.foes(w, s)[0]; if (b) this.aim(b.o, false); else if (t) this.aim(null, false); } }
    // ロックオン: 正面の枠に捉え続けると照準が合う。合ったあとは少し外れても保つ
    const g = c.to && this.bear(c.to), ok = g && this.ammo > 0 && g.d < AAM.range + (c.to.craft ? 0 : c.to.len * 0.4) && g.a < (this.lock >= 1 ? 0.5 : 0.26); this.lock = cl(this.lock + (ok ? dt / LOCK : -dt / 0.22), 0, 1);
    if (this.ammo < AAM.n && (this.load += dt) >= AAM.load) { this.load = 0; this.ammo++; }
    if (I.msl) { I.msl = false; if (this.cdm > 0) { /* 発射の間隔 */ } else if (this.locked && this.ammo > 0) this.launch(w, s, c); else this.deny++; }
    const fire = I.fire && !this.jam; if (fire && this.cd <= 0) { this.cd = LASER.cd; this.heat += LASER.heat; if (this.heat >= 1) { this.heat = 1; this.jam = true; } this.shoot(w, s, c); } else if (!fire) this.heat = Math.max(0, this.heat - LASER.cool * dt); if (this.jam && this.heat < 0.3) this.jam = false;
  }
  // レーザー: 機首の先を一直線に撃つ。狙っている敵が正面にいれば、そちらへ向ける
  shoot(w, s, c) {
    const t = c.to, d = [...this.f], g = t && this.bear(t); if (g && g.d < LASER.range + (t.len || 0) * 0.4 && g.a < LASER.cone + (t.craft ? 0 : 0.03)) { d[0] = t.x - c.x; d[1] = t.y - c.y; d[2] = t.z - c.z; unit(d); }
    const R = LASER.range, p = { px: c.x, py: c.y, pz: c.z, x: c.x + d[0] * R, y: c.y + d[1] * R, z: c.z + d[2] * R }; let b = null, bl = R;
    for (const o of s.craft) { if (o.dead || w.war[c.fac * 16 + o.fac] !== 1) continue; const x = o.x - c.x, y = o.y - c.y, z = o.z - c.z, l = x * d[0] + y * d[1] + z * d[2]; if (l > 0 && l < bl && x * x + y * y + z * z - l * l < 0.0081) { b = o; bl = l; } }
    for (const o of s.units) { if (o.dead || o.disabled || o.delay > 0 || w.war[c.fac * 16 + o.fac] !== 1) continue; const h = segHit(p, o) * R; if (h < bl) { b = o; bl = h; } }
    this.shots++; this.sd ^= 1; const x = c.x + d[0] * bl, y = c.y + d[1] * bl, z = c.z + d[2] * bl; fx(w, s, { k: 'las', c, sd: this.sd ? 1 : -1, to: b, x, y, z }); if (!b) return; this.hits++;
    if (b.craft) { if (hitCraft(w, s, b, LASER.dmg * c.dm)) this.kills++; return; }
    const A = b.R, ex = x - b.x, ey = y - b.y, ez = z - b.z; hurt(w, s, b, LASER.dmg * c.dm, LASER, w.units.get(c.home) || c, { x: A[0] * ex + A[1] * ey + A[2] * ez, y: A[3] * ex + A[4] * ey + A[5] * ez, z: A[6] * ex + A[7] * ey + A[8] * ez }); if (b.dead) this.kills++;
  }
  launch(w, s, c) {
    const t = c.to, f = this.f, n = this.n, sd = this.ammo & 1 ? 1 : -1, l = [n[1] * f[2] - n[2] * f[1], n[2] * f[0] - n[0] * f[2], n[0] * f[1] - n[1] * f[0]], o = i => (l[i] * sd * 0.3 - n[i] * 0.15) * c.len; this.ammo--; this.cdm = 0.22; this.lock = 0.35; this.fired++;
    const m = { k: 'missile', W: AAM, by: this, to: t.craft ? t : null, x: c.x + o(0), y: c.y + o(1), z: c.z + o(2), vx: c.vx + f[0] * 2 + l[0] * sd * 0.6, vy: c.vy + f[1] * 2 + l[1] * sd * 0.6, vz: c.vz + f[2] * 2 + l[2] * sd * 0.6, life: AAM.life, hp: 4, dmg: (t.craft ? AAM.foe : AAM.dmg) * c.dm, src: c.home, fac: c.fac, tgt: t.craft ? 0 : t.id, id: w.nextId++, dead: false, spin: 0, len: 0.05 }; m.px = m.x; m.py = m.y; m.pz = m.z; s.missiles.push(m); fx(w, s, { k: 'aam', c, x: m.x, y: m.y, z: m.z });
  }
  // 艦に当たると、速さに応じて傷んで弾かれる。強く当たれば、その場で爆発する。惑星へは入れない
  crash(w, s, c) {
    if (this.bump <= 0) for (const u of s.units) {
      if (u.dead || u.delay > 0 || Math.abs(u.x - c.x) + Math.abs(u.y - c.y) + Math.abs(u.z - c.z) > u.len * 2 + 1 || u.id === c.home && c.t > 0 || segHit(c, u) > 1) continue;
      const R = u.R, h = cl((c.px - u.x) * R[6] + (c.py - u.y) * R[7] + (c.pz - u.z) * R[8], -u.len * 0.38, u.len * 0.38), N = unit([c.px - u.x - R[6] * h, c.py - u.y - R[7] * h, c.pz - u.z - R[8] * h]), v = Math.max(0, -((c.vx - u.vx) * N[0] + (c.vy - u.vy) * N[1] + (c.vz - u.vz) * N[2])), i = Math.max(0, -dot(this.f, N));
      this.bump = 0.25; c.x = c.px + N[0] * 0.05; c.y = c.py + N[1] * 0.05; c.z = c.pz + N[2] * 0.05; if (hitCraft(w, s, c, (v / SPEED.boost) ** 2 * HULL * 6 * c.dm + 0.4, true)) return; for (let j = 0; j < 3; j++) this.f[j] += N[j] * i * 1.5; unit(this.f); this.v *= 0.5; c.vx = u.vx + this.f[0] * this.v; c.vy = u.vy + this.f[1] * this.v; c.vz = u.vz + this.f[2] * this.v; fx(w, s, { k: 'scrape', c, x: c.x - N[0] * 0.06, y: c.y - N[1] * 0.06, z: c.z - N[2] * 0.06 }); break;
    }
    const pl = s.pp || []; for (let i = -1; i < pl.length; i++) { const p = i < 0 ? { x: 0, y: 0, z: 0 } : pl[i], r = i < 0 ? s.starR * 1.6 + 1 : s.planets[i].r * 1.12 + 0.3, x = c.x - p.x, y = c.y - p.y, z = c.z - p.z, d = Math.hypot(x, y, z) || 1; if (d < r) { c.x = p.x + x / d * r; c.y = p.y + y / d * r; c.z = p.z + z / d * r; } }
  }
  // 戦場から離れすぎたら、機首を中央へ戻していく
  fence(w, c, dt) { const A = w.area; if (!A) return; const x = Math.abs(c.x - A.x) - A.w - 18, z = Math.abs(c.z) - A.d - 18, y = Math.abs(c.y) - 34, o = Math.max(x, y, z); this.far = o > 0; if (o <= 0) return; const d = unit([A.x - c.x, -c.y, -c.z]), k = cl(o / 8, 0.15, 1) * dt * 4; for (let i = 0; i < 3; i++) this.f[i] += d[i] * k + (i === 1 ? 1e-3 : 0); unit(this.f); }
}

