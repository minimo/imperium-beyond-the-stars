// 艦船・施設ユニットの生成と基礎物理
import { SHIPS, STATIONS, WEAPONS, SHIP_NAMES } from './data.js';
import { planetPos } from './galaxy.js';

const N = { T: [0, 1, 0], B: [0, -1, 0], L: [1, 0, 0], R: [-1, 0, 0], F: [0, 0, 1] };
export const FACE = N;

export function applyTier(u, f, keepRatio = false) {
  const D = SHIPS[u.cls] || STATIONS[u.cls], t = u.tier = { ...f.tier };
  const hr = keepRatio ? u.hull / u.hullMax : 1, ar = keepRatio && u.armMax ? u.arm / u.armMax : 1;
  const am = [1, 1.15, 1.35, 1.65][t.a], sm = [1, 1.2, 1.5][t.s];
  u.hullMax = D.hull * am; u.armMax = D.armor * am; u.shMax = D.shield * sm; u.flat = D.flat * (1 + t.a * 0.12);
  u.hull = u.hullMax * hr; u.arm = u.armMax * ar; u.sh = u.shMax;
  u.dmgT = [1, 1.15, 1.32, 1.55, 1.85][t.w];
  u.spdT = [1, 1.08, 1.12, 1.18, 1.4][t.e]; u.trnT = t.e >= 3 ? 1.2 : 1;
}
export const newWing = D => D.wing ? { fighter: D.wing[0], bomber: D.wing[1], rel: 0, back: [] } : null; // 艦載機: 艦内の機数、次に発艦できるまでの秒数、整備・補充中の機
// 艦載機が今の搭載数に足りなければ補う。craft はこの艦から出撃中の機
export function fitWing(u, craft = []) {
  const D = SHIPS[u.cls]; if (!D?.wing) return; const g = u.wing ||= { fighter: 0, bomber: 0, rel: 0, back: [] };
  ['fighter', 'bomber'].forEach((k, i) => { const n = g[k] + g.back.filter(b => b.k === k).length + craft.filter(c => c.k === k).length; g[k] += Math.max(0, D.wing[i] - n); });
}
export function makeUnit(w, cls, fac, sys, x, y, z, st) {
  const D = st ? STATIONS[cls] : SHIPS[cls];
  const u = {
    id: w.nextId++, cls, fac, st: !!st, mil: !!D.mil, fleet: 0, sys, x, y, z, vx: 0, vy: 0, vz: 0, qx: 0, qy: 0, qz: 0, qw: 1,
    px: x, py: y, pz: z, pqx: 0, pqy: 0, pqz: 0, pqw: 1, R: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), turnV: 0, thr: 0, rcs: 0,
    len: st ? D.size : D.len, eng: 1, wep: 1, lastHit: -99, tgt: 0, near: [], fr: [], wps: [], delay: 0, name: '', kills: 0, dead: false, disabled: false, rot: w.rng.range(0, 6.28), side: w.rng.chance(0.5) ? 1 : -1, jink: w.rng.range(0, 6.28), refit: 0, cargo: 0, wing: null, born: w.time, phase: w.rng.range(0, 6.28), captureT: 0,
  };
  applyTier(u, w.factions[fac]);
  D.mounts.forEach((m, i) => {
    const n = N[m.s];
    u.wps.push({ k: m.w, z: m.z, s: m.s, cd: w.rng.range(0, 1.5), ch: 0, ax: m.s === 'F' ? 0 : n[0] * 0.0, ay: 0, az: 1, tgt: 0, tk: 0, scan: w.rng.range(0, 0.3), i });
  });
  u.armed = u.wps.some(q => { const W = WEAPONS[q.k]; return W.kind !== 'pd' && W.kind !== 'inter'; });
  if (!st && D.len >= 0.6 && D.mil) u.name = SHIP_NAMES[(w.namePtr++ * 7 + u.id) % SHIP_NAMES.length];
  u.wing = newWing(D);
  if (cls === 'transport') u.troops = 60;
  w.units.set(u.id, u);
  if (sys >= 0) w.systems[sys].units.push(u);
  return u;
}
export function basis(u) {
  const { qx: x, qy: y, qz: z, qw: w, R } = u;
  R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y + w * z); R[2] = 2 * (x * z - w * y);
  R[3] = 2 * (x * y - w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z + w * x);
  R[6] = 2 * (x * z + w * y); R[7] = 2 * (y * z - w * x); R[8] = 1 - 2 * (x * x + y * y);
}
export function setHeading(u, dx, dy, dz) {
  const h = Math.atan2(dx, dz), p = -Math.asin(Math.max(-1, Math.min(1, dy)));
  const cy = Math.cos(h / 2), sy = Math.sin(h / 2), cp = Math.cos(p / 2), sp = Math.sin(p / 2);
  u.qw = cy * cp; u.qx = cy * sp; u.qy = sy * cp; u.qz = -sy * sp;
  basis(u);
}
export function savePrev(u) { u.px = u.x; u.py = u.y; u.pz = u.z; u.pqx = u.qx; u.pqy = u.qy; u.pqz = u.qz; u.pqw = u.qw; }

// 残り距離 d で止まれる接近速度。遠くでは減速度 a の停止曲線、近くでは距離に比例させる
// (停止曲線だけだと目標のそばで 1 刻みに距離以上進み、毎刻み行き過ぎて振動する)
const NEAR_GAIN = 4;
export function approachSpeed(d, a) {
  const d0 = a / (NEAR_GAIN * NEAR_GAIN);
  return d < d0 ? d * NEAR_GAIN : Math.sqrt(2 * a * (d - d0 / 2));
}

// 目標速度 (dvx..) と艦首方向 (fx..) に向けて、質量を感じる加減速と旋回で更新する
export function steer(u, tvx, tvy, tvz, fx, fy, fz, accel, turnMax, dt) {
  const R = u.R;
  let ax = tvx - u.vx, ay = tvy - u.vy, az = tvz - u.vz;
  const am = Math.hypot(ax, ay, az);
  if (am > 1e-5) {
    const along = (ax * R[6] + ay * R[7] + az * R[8]) / am;
    const lim = accel * (along > 0 ? 0.45 + 0.55 * along : 0.45 - 0.2 * along) * dt;
    const k = am > lim ? lim / am : 1;
    u.vx += ax * k; u.vy += ay * k; u.vz += az * k;
    const want = am > lim ? Math.max(0, along) : 0.25 * Math.max(0, along);
    u.thr += (want - u.thr) * Math.min(1, dt * 3);
    u.brk = am > lim && along < -0.2 ? 1 : 0;
  } else u.thr *= 1 - Math.min(1, dt * 2);
  u.x += u.vx * dt; u.y += u.vy * dt; u.z += u.vz * dt;
  const fl = Math.hypot(fx, fy, fz);
  if (fl > 1e-4) {
    fx /= fl; fy /= fl; fz /= fl;
    let cx = R[7] * fz - R[8] * fy, cy = R[8] * fx - R[6] * fz, cz = R[6] * fy - R[7] * fx;
    let sl = Math.hypot(cx, cy, cz); const dot = R[6] * fx + R[7] * fy + R[8] * fz;
    if (sl < 1e-4 && dot < 0) { cx = 0; cy = 1; cz = 0; sl = 1; }
    const ang = Math.atan2(sl, dot), wv = Math.min(turnMax, ang * 1.6);
    const da = turnMax * 1.4 * dt, old = u.turnV;
    u.turnV += Math.max(-da * 2, Math.min(da, wv - u.turnV));
    u.rcs = Math.abs(u.turnV - old) > da * 0.5 && ang > 0.05 ? (cy > 0 ? 1 : -1) : 0;
    const step = Math.min(ang, u.turnV * dt);
    if (sl > 1e-5 && step > 1e-6) {
      const s = Math.sin(step / 2) / sl, c = Math.cos(step / 2);
      mulq(u, cx * s, cy * s, cz * s, c);
    }
    // ロールを水平へ戻しつつ旋回方向へわずかに傾ける
    basis(u);
    const bank = -Math.max(-0.5, Math.min(0.5, cy * u.turnV * 1.1));
    const roll = Math.atan2(R[1], R[4]) - bank;
    const rs = Math.max(-1, Math.min(1, -roll)) * Math.min(1, turnMax * dt) * 0.5;
    if (Math.abs(rs) > 1e-5 && Math.abs(R[7]) < 0.95) mulq(u, R[6] * Math.sin(rs / 2), R[7] * Math.sin(rs / 2), R[8] * Math.sin(rs / 2), Math.cos(rs / 2));
  }
  const l = 1 / Math.hypot(u.qx, u.qy, u.qz, u.qw); u.qx *= l; u.qy *= l; u.qz *= l; u.qw *= l;
  basis(u);
}
function mulq(u, x, y, z, w) {
  const { qx, qy, qz, qw } = u;
  u.qx = w * qx + x * qw + y * qz - z * qy;
  u.qy = w * qy - x * qz + y * qw + z * qx;
  u.qz = w * qz + x * qy - y * qx + z * qw;
  u.qw = w * qw - x * qx - y * qy - z * qz;
}

// 施設の軌道位置
const pp = { x: 0, y: 0, z: 0 };
export function stationPos(w, s, u, time, out) {
  const o = u.orb, a = o.ph + time * o.w;
  let bx = 0, by = 0, bz = 0;
  if (o.p >= 0) { planetPos(s.planets[o.p], time, pp); bx = pp.x; by = pp.y; bz = pp.z; }
  out.x = bx + Math.cos(a) * o.r; out.z = bz + Math.sin(a) * o.r; out.y = by + o.y;
  return out;
}
export function rangePower(u) { // 総戦力評価 (火力×耐久の幾何平均)
  if (u.dead || u.disabled) return 0;
  let d = 0;
  for (const q of u.wps) { const W = WEAPONS[q.k]; d += W.dmg / W.cd * (W.kind === 'pd' ? 0.4 : W.kind === 'inter' ? 0.2 : 1); }
  if (u.wing) d += (u.wing.fighter * 1.2 + u.wing.bomber * 3);
  d *= u.dmgT * (0.5 + 0.5 * u.wep);
  return Math.sqrt(d * (u.hull + u.arm * 1.2 + u.sh)) * 0.55;
}
