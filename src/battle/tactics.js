// 戦場の中での艦隊の動き。命令 (fl.order) に従って編隊の基準点 (ax, ay, az) を動かし、個艦の機動と射撃は本編の combat.js に任せる。
// fl.engaged が偽なら艦は隊列を保ったまま射程内の敵を撃ち、真なら各艦が目標 (fl.focus) へ向かって自由に機動する
import { SHIPS } from '../sim/data.js';
import { approachSpeed } from '../sim/units.js';
import { globalPos, reform, unitsOf } from '../sim/fleet.js';

const AIM = 8; // 集中攻撃で、命じられた艦をほかの敵より優先する倍率
export const ORDER = { hold: 'その場を維持', move: '移動', attack: '集中攻撃', free: '自由戦闘', back: '後退', flee: '敗走' };
const turnTo = (fl, dx, dz, a) => { const c = Math.atan2(fl.hx, fl.hz), t = Math.atan2(dx, dz), e = Math.atan2(Math.sin(t - c), Math.cos(t - c)), n = c + Math.max(-a, Math.min(a, e)); fl.hx = Math.sin(n); fl.hz = Math.cos(n); };

// 集中攻撃の目標。命じた艦が沈んだら同じ艦隊の旗艦へ移り、艦隊ごといなくなれば null
export function aimOf(w, fl) { const o = fl.order, u = o.unit && w.units.get(o.unit); if (u && !u.dead) return u; const t = w.fleets.get(o.fleet); return t && !t.dead && w.units.get(t.flag) || null; }

// 最寄りの敵と、近くの敵の重心 (隊列を向ける方角) を調べる
function scan(w, fl, s) {
  let b = null, bd = 1e9; const L = []; for (const u of s.units) { if (u.dead || !w.war[fl.fac * 16 + u.fac]) continue; const d = Math.hypot(u.x - fl.ax, u.y - fl.ay, u.z - fl.az); L.push(d, u); if (d < bd) { bd = d; b = u; } }
  fl.foe = b ? b.id : 0; fl.threat = bd; fl.ex = fl.ez = 0; let n = 0; for (let i = 0; i < L.length; i += 2) if (L[i] < bd + 9) { fl.ex += L[i + 1].x; fl.ez += L[i + 1].z; n++; } if (n) { fl.ex /= n; fl.ez /= n; }
}

export function tacStep(w, fl, s, dt) {
  fl.pgx = fl.gx; fl.pgy = fl.gy; fl.pgz = fl.gz; dt *= s.pace; if ((w.tick + fl.id) % 5 === 0 || !fl.foe) scan(w, fl, s);
  const U = unitsOf(w, fl); if (!U.length) return; let o = fl.order, slow = 9; for (const u of U) slow = Math.min(slow, SHIPS[u.cls].speed);
  // 隊列で進む速さは最も遅い艦に合わせる。敵の近くでは戦闘速度まで落とす
  const top = 3 * Math.sqrt(slow), v = top * (0.5 + 0.5 * Math.max(0, Math.min(1, (fl.threat - 17) / 14))); fl.cruise = top + 0.9; fl.boost = 1;
  let goal = null, eng = false, t = null;
  if (o.k === 'attack') { t = aimOf(w, fl); if (!t) o = fl.order = { k: 'free' }; }
  if (o.k === 'attack') { fl.focus = t.id; fl.aim = AIM; const d = Math.hypot(t.x - fl.ax, t.y - fl.ay, t.z - fl.az); eng = d < (fl.engaged ? 20 : 14); if (!eng) goal = near(fl, t, 9); }
  else if (o.k === 'free') { t = w.units.get(fl.foe); fl.focus = t ? t.id : 0; fl.aim = 0; eng = !!t && (fl.threat < (fl.engaged ? 20 : 16) || w.time - fl.hitT < 2.5 / s.pace); if (t && !eng) goal = near(fl, t, 9); }
  else { fl.focus = 0; fl.aim = 0; if (o.k === 'move' || o.k === 'back') goal = o; }
  if (fl.engaged !== eng) { fl.engaged = eng; if (!eng) { fl.avx = fl.avy = fl.avz = 0; reform(w, fl); fl.cruise = top + 0.9; } }
  if (eng) { // 各艦が散って戦う間、基準点は艦隊の重心を追う
    let x = 0, y = 0, z = 0; for (const u of U) { x += u.x; y += u.y; z += u.z; } const n = U.length, k = Math.min(1, dt * 1.5); fl.ax += (x / n - fl.ax) * k; fl.ay += (y / n - fl.ay) * k; fl.az += (z / n - fl.az) * k; fl.avx = fl.avy = fl.avz = 0; if (fl.ex) turnTo(fl, fl.ex - fl.ax, fl.ez - fl.az, 0.3 * dt);
  } else {
    let tx = 0, ty = 0, tz = 0, far = false; if (goal) {
      const dx = goal.x - fl.ax, dy = (goal.y ?? fl.y0) - fl.ay, dz = goal.z - fl.az, d = Math.hypot(dx, dy, dz) || 1e-6, q = Math.min(v, approachSpeed(d, 1.1)) / d; tx = dx * q; ty = dy * q; tz = dz * q;
      if (goal === o && d < 0.35) fl.order = { k: 'hold' }; else if (o.k !== 'back' && Math.hypot(dx, dz) > 6) { far = true; turnTo(fl, dx, dz, 0.45 * dt); }
    }
    const ex = tx - fl.avx, ey = ty - fl.avy, ez = tz - fl.avz, e = Math.hypot(ex, ey, ez), m = 1.6 * dt, q = e > m ? m / e : 1; fl.avx += ex * q; fl.avy += ey * q; fl.avz += ez * q;
    fl.ax += fl.avx * dt; fl.ay += fl.avy * dt; fl.az += fl.avz * dt;
    if (o.k === 'flee') turnTo(fl, 0, fl.fac ? 1 : -1, 0.9 * dt); else if (!far && fl.foe && fl.threat < 60) turnTo(fl, fl.ex - fl.ax, fl.ez - fl.az, 0.3 * dt);
  }
  fl.state = o.k; globalPos(w, fl);
}
// 目標 t の手前 r の位置
function near(fl, t, r) { const dx = t.x - fl.ax, dz = t.z - fl.az, d = Math.hypot(dx, dz) || 1; return { x: t.x - dx / d * r, y: t.y, z: t.z - dz / d * r }; }
