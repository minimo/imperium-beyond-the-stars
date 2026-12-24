// 艦隊: 編隊、経路探索、星系内航行、ハイパーレーン跳躍、任務の遂行
import { SHIPS, STATIONS, LU, MAIN_LINE, COMMANDERS, RANKS } from './data.js';
import { jumpPoint, laneLen } from './galaxy.js';
import { setHeading, savePrev, rangePower, applyTier, approachSpeed } from './units.js';
import { fx } from './combat.js';

const FN = ['第一', '第二', '第三', '第四', '第五', '第六', '第七', '第八', '第九', '第十', '第十一', '第十二', '第十三', '第十四', '第十五', '第十六'];
export function makeFleet(w, fac, sys, units, o = {}) {
  const f = w.factions[fac], mil = units.some(u => u.mil), u0 = units[0];
  const fl = {
    id: w.nextId++, fac, mil, civil: !mil && u0.cls !== 'transport', kind: mil ? 'mil' : u0.cls, name: '', commander: '', ids: [], flag: 0, capital: 0, sys, from: -1, transit: null,
    ax: u0.x, ay: u0.y, az: u0.z, avx: 0, avy: 0, avz: 0, hx: 0, hz: 1, orders: [], path: null, ch: 0, state: 'idle', formation: 'wedge', formUser: false, supply: 100, supplied: true,
    engaged: false, retreat: false, focus: 0, hitT: -99, cruise: 14, role: o.role || '', dead: false, born: w.time, prog: 0, face: null, wait: 0, boost: 1, park: w.rng.range(0, 6.28), lastProg: w.time, gx: 0, gy: 0, gz: 0, pgx: 0, pgy: 0, pgz: 0, manual: false,
  };
  if (mil) { fl.name = f.pirate ? '略奪艦隊' : `${FN[f.fleetNo++ % FN.length]}艦隊`; fl.commander = w.rng.pick(RANKS) + ' ' + w.rng.pick(COMMANDERS); }
  else fl.name = SHIPS[u0.cls].jp;
  for (const u of units) { u.fleet = fl.id; fl.ids.push(u.id); }
  w.fleets.set(fl.id, fl);
  if (sys >= 0) w.systems[sys].fleets.push(fl.id);
  reform(w, fl); globalPos(w, fl); fl.pgx = fl.gx; fl.pgy = fl.gy; fl.pgz = fl.gz;
  return fl;
}
export function removeFleet(w, fl) {
  fl.dead = true; w.fleets.delete(fl.id);
  if (fl.sys >= 0) { const a = w.systems[fl.sys].fleets, i = a.indexOf(fl.id); if (i >= 0) a.splice(i, 1); }
}
export const unitsOf = (w, fl) => { const r = []; for (const id of fl.ids) { const u = w.units.get(id); if (u) r.push(u); } return r; };
export function fleetPower(w, fl) { let p = 0; for (const id of fl.ids) { const u = w.units.get(id); if (u) p += rangePower(u); } return p * (fl.supply < 30 ? 0.75 : 1); }
export function globalPos(w, fl) { // 銀河座標 (LU)
  if (fl.transit) {
    const T = fl.transit, A = w.systems[T.a], B = w.systems[T.b], k = T.d / T.len; jumpPoint(w, T.a, T.b, JP); const x0 = A.x * LU + JP.x, y0 = A.y * LU, z0 = A.z * LU + JP.z; jumpPoint(w, T.b, T.a, JP);
    fl.gx = x0 + (B.x * LU + JP.x - x0) * k; fl.gy = y0 + (B.y * LU - y0) * k; fl.gz = z0 + (B.z * LU + JP.z - z0) * k;
  } else { const S = w.systems[fl.sys]; fl.gx = S.x * LU + fl.ax; fl.gy = S.y * LU + fl.ay; fl.gz = S.z * LU + fl.az; }
}
const JP = { x: 0, y: 0, z: 0 }, PP = { x: 0, y: 0, z: 0 };

// ---- 編隊 --------------------------------------------------------------
export function reform(w, fl) {
  const U = unitsOf(w, fl); if (!U.length) return;
  U.sort((a, b) => MAIN_LINE.indexOf(a.cls) - MAIN_LINE.indexOf(b.cls) || a.id - b.id);
  fl.flag = U[0].id; fl.capital = U[0].len >= 0.6 ? U[0].id : 0;
  fl.cruise = Math.min(...U.map(u => SHIPS[u.cls].cruise));
  const cap = U.filter(u => u.len > 1), mid = U.filter(u => u.cls === 'cruiser'), esc = U.filter(u => u.cls === 'destroyer' || u.cls === 'frigate'), sc = U.filter(u => u.cls === 'corvette'), etc = U.filter(u => !u.mil);
  const big = cap.length ? Math.max(...cap.map(u => u.len)) : 0, k = cap.length ? 1 + Math.max(0, big - 1.2) * 0.45 : mid.length ? 0.72 : 0.5;
  const set = (u, x, y, z) => { u.slot = { x: x * k, y: y * k, z: z * k }; };
  const pm = i => (i % 2 ? 1 : -1) * Math.ceil(i / 2);
  const F = fl.formation;
  if (F === 'line') {
    cap.forEach((u, i) => set(u, pm(i) * 1.9, 0, 0)); mid.forEach((u, i) => set(u, pm(i) * 1.35 + 0.65, i % 2 ? 0.9 : -0.8, 0.9));
    esc.forEach((u, i) => set(u, pm(i) * 0.95, (i % 3 - 1) * 0.6, 2.5)); sc.forEach((u, i) => set(u, pm(i) * 1.1, (i % 2) * 0.8 - 0.4, 4));
  } else if (F === 'column') {
    let z = 0; cap.forEach((u, i) => { set(u, 0, 0, z); z -= u.len * 1.7 + 0.5; }); mid.forEach((u, i) => set(u, (i % 2 ? 1.3 : -1.3), 0, 0.6 - (i >> 1) * 1.6));
    esc.forEach((u, i) => set(u, (i % 2 ? 2.3 : -2.3), 0.3, 1.6 - (i >> 1) * 1.2)); sc.forEach((u, i) => set(u, (i % 3 - 1) * 0.8, 0.4, 3.4 + (i / 3 | 0) * 0.7));
  } else if (F === 'guard' || F === 'loose') {
    const m = F === 'loose' ? 1.75 : 1; cap.forEach((u, i) => set(u, pm(i) * 1.8 * m, 0, -i * 0.5));
    const ring = (a, r, ph) => a.forEach((u, i) => { const n = a.length, y = n > 1 ? (i / (n - 1) - 0.5) * 1.1 : 0, q = i * 2.39996 + ph, c = Math.sqrt(1 - Math.min(0.9, y * y)); set(u, Math.cos(q) * r * c * m, y * r * 0.7, Math.sin(q) * r * c * m); });
    ring(mid, 2.1 + cap.length * 0.4, 0.4); ring(esc, 3.1 + cap.length * 0.4, 1.1); ring(sc, 4.1 + cap.length * 0.4, 2.2);
  } else { // 楔形
    cap.forEach((u, i) => set(u, pm(i) * 1.9, i ? 0.25 : 0, -Math.ceil(i / 2) * 1.3));
    const o = cap.length ? 1 : 0; mid.forEach((u, i) => { const s = i % 2 ? 1 : -1, n = (i >> 1) + o; set(u, mid.length === 1 && !o ? 0 : s * (0.7 + n * 0.85), 0.2, 1.9 - n * 1.0); });
    const b = mid.length || cap.length ? 1 : 0; esc.forEach((u, i) => { const s = i % 2 ? 1 : -1, n = (i >> 1) + b; set(u, s * (0.5 + n * 0.95 + cap.length * 0.3), -0.25 + (i % 3) * 0.3, 2.9 - n * 0.85); });
    sc.forEach((u, i) => set(u, pm(i) * 0.75, (i % 2) * 0.5 - 0.1, 4.6 - Math.ceil(i / 2) * 0.35));
  }
  etc.forEach((u, i) => set(u, pm(i) * 1.4, 0, -(cap.length + mid.length ? 2.4 : 0) - Math.ceil(i / 2) * 0.8));
}

// ---- 経路探索 (ダイクストラ。危険度・領有・補給を加味) -----------------------
export function canEnter(w, fac, sid, mil) {
  const o = w.systems[sid].owner; if (o < 0 || o === fac) return true;
  if (w.war[fac * 16 + o]) return true;
  const st = w.treaty(fac, o); if (st === 'alliance') return true;
  if (st === 'hostile') return false;
  return !mil;
}
const gd = [], done = [], prevS = [];
export function findPath(w, fac, a, b, o = {}) {
  if (a === b) return [];
  const n = w.systems.length, I = w.factions[fac].intel, mil = o.mil !== false; gd.length = done.length = prevS.length = n; gd.fill(1e9); done.fill(false); prevS.fill(-1); gd[a] = 0;
  for (let it = 0; it < n; it++) {
    let u = -1, m = 1e9; for (let i = 0; i < n; i++) if (!done[i] && gd[i] < m) { m = gd[i]; u = i; }
    if (u < 0) return null; if (u === b) break; done[u] = true;
    for (const v of w.systems[u].lanes) {
      if (done[v]) continue;
      if (v !== b && !canEnter(w, fac, v, mil)) continue;
      if (v === b && !canEnter(w, fac, v, mil) && !o.force) continue;
      let c = laneLen(w, u, v); const q = I[v], ow = w.systems[v].owner;
      if (v !== b || !mil) { const dan = q.foe * Math.max(0, 1 - (w.time - q.t) / 60); if (dan > 0) c += o.safe || !mil ? 500 : 60 + dan * 2; }
      if (ow >= 0 && w.war[fac * 16 + ow]) c += v === b ? 0 : o.safe ? 600 : 110;
      if (q.level < 1) c += 25;
      if (w.factions[fac].supplyMap && !w.factions[fac].supplyMap[v]) c += mil ? 35 : 5;
      if (gd[u] + c < gd[v]) { gd[v] = gd[u] + c; prevS[v] = u; }
    }
  }
  if (prevS[b] < 0) return null;
  const p = []; for (let c = b; c !== a; c = prevS[c]) p.push(c);
  return p.reverse();
}
export function jumpSpeed(w, fl) { const e = w.units.get(fl.flag)?.tier.e || 0; return 21 * [1, 1.15, 1.36, 1.42, 1.75][e] * (fl.cruise < 15 ? 0.88 : 1) * (fl.supply <= 0 ? 0.6 : fl.supply < 30 ? 0.8 : 1); }
export function etaTo(w, fl, target) { // 到着予定 (秒)
  let t = 0, cur = fl.sys; const sp = jumpSpeed(w, fl);
  if (fl.transit) { t += (fl.transit.len - fl.transit.d) / sp / LU; cur = fl.transit.b; }
  if (cur === target) return t;
  const p = findPath(w, fl.fac, cur, target, { mil: fl.mil, force: true }); if (!p) return null;
  for (const v of p) { t += laneLen(w, cur, v) / sp + 3 + w.systems[v].jumpR * 0.95 / fl.cruise; cur = v; }
  return t;
}

// ---- アンカー (編隊の仮想先導点) の移動 -------------------------------------
function go(w, fl, s, x, y, z, dt, mul = 1, vx = 0, vz = 0) {
  let dx = x - fl.ax, dy = y - fl.ay, dz = z - fl.az; const D = Math.hypot(dx, dy, dz);
  // 恒星を横切る場合は迂回する。直行との境目で針路が毎刻み切り替わって艦首が震えないよう、ずらす量は連続的に変える
  const ar = s.starR * (s.star === 'BH' ? 3.4 : 1.5) + 5 + (s.companion ? s.companion.sep : 0), l = Math.hypot(dx, dz);
  if (l > 1) {
    const ux = dx / l, uz = dz / l, t = -(fl.ax * ux + fl.az * uz); // t: 恒星への最接近点までの距離
    if (t > 0 && t < l) {
      let nx = fl.ax + ux * t, nz = fl.az + uz * t; const c = Math.hypot(nx, nz);
      if (c < ar) {
        if (c < 0.5) { nx = -uz; nz = ux; } else { nx /= c; nz /= c; }
        const push = (ar + 6 - c) * Math.min(1, (ar - c) / 4) * Math.min(1, t / 8) ** 2 * Math.min(1, (l - t) / 8);
        dx = ux * t + nx * push; dz = uz * t + nz * push;
      }
    }
  }
  const d = Math.hypot(dx, dy, dz) || 1e-6, a = fl.boost > 1 ? 10 : 6, v = Math.min(fl.cruise * mul, approachSpeed(D, a * 0.8)), k = v / d;
  const tx = dx * k + vx, ty = dy * k, tz = dz * k + vz, ex = tx - fl.avx, ey = ty - fl.avy, ez = tz - fl.avz, e = Math.hypot(ex, ey, ez), m = a * 1.5 * dt, q = e > m ? m / e : 1;
  fl.avx += ex * q; fl.avy += ey * q; fl.avz += ez * q;
  if (D > 1.5) turnTo(fl, dx, dz, dt, 0.9);
  return D;
}
function turnTo(fl, dx, dz, dt, rate) {
  const c = Math.atan2(fl.hx, fl.hz), t = Math.atan2(dx, dz); let e = t - c; e = Math.atan2(Math.sin(e), Math.cos(e));
  const a = c + Math.max(-rate * dt, Math.min(rate * dt, e)); fl.hx = Math.sin(a); fl.hz = Math.cos(a);
}
export function parkSpot(w, s, fl, out) { // 停泊位置: 主要惑星の近傍に艦隊ごとに割り当て
  let p = s.planets.find(q => q.colony) || null;
  if (!p) { const y = s.units.find(u => u.st && u.orb.p >= 0 && u.cls !== 'mining'); if (y) p = s.planets[y.orb.p]; }
  if (!p && s.planets.length) p = s.planets[Math.min(1, s.planets.length - 1)];
  const i = Math.max(0, s.fleets.indexOf(fl.id)), a = fl.park + i * 0.4;
  if (p) { w.planetPos(p, w.time, PP); const r = p.r + 5 + (i % 5) * 2.3; out.x = PP.x + Math.cos(a) * r; out.z = PP.z + Math.sin(a) * r; out.y = PP.y + ((i % 3) - 1) * 1.8 + 1; out.vx = -PP.z * p.w; out.vz = PP.x * p.w; }
  else { const r = s.starR * 1.5 + 22 + i * 3; out.x = Math.cos(a) * r; out.z = Math.sin(a) * r; out.y = 0; out.vx = out.vz = 0; }
  return out;
}
const PK = { x: 0, y: 0, z: 0, vx: 0, vz: 0 };

export function clearJump(fl) { fl.ch = 0; fl.path = null; }
export function setOrders(w, fl, list, queue) {
  if (queue) fl.orders.push(...list); else { fl.orders = list; clearJump(fl); fl.prog = 0; if (!list.length || list[0].k !== 'retreat') fl.retreat = false; }
  fl.lastProg = w.time;
}
function finish(w, fl) { fl.orders.shift(); clearJump(fl); fl.prog = 0; fl.face = null; fl.scan = null; fl.lastProg = w.time; }

export function fleetStep(w, fl, dt) {
  fl.pgx = fl.gx; fl.pgy = fl.gy; fl.pgz = fl.gz;
  if (fl.transit) { transit(w, fl, dt); globalPos(w, fl); return; }
  const s = w.systems[fl.sys]; fl.boost = 1; fl.lastProg += dt * (1 - s.pace); dt *= s.pace; // 会戦中の星系では艦隊の動きも同じだけ緩め、停滞の判定もその分待つ
  if (s.hot && (w.tick + fl.id) % 5 === 0) battleControl(w, fl, s);
  if (!s.hot && fl.engaged) { fl.engaged = false; fl.focus = 0; if (!fl.formUser) { fl.formation = 'wedge'; } reform(w, fl); }
  if (fl.engaged && !fl.retreat && fl.mil) {
    // 交戦中: アンカーは艦隊重心を追う
    let x = 0, y = 0, z = 0, n = 0; for (const id of fl.ids) { const u = w.units.get(id); if (u) { x += u.x; y += u.y; z += u.z; n++; } }
    if (n) { fl.ax += (x / n - fl.ax) * dt; fl.ay += (y / n - fl.ay) * dt; fl.az += (z / n - fl.az) * dt; fl.avx = fl.avy = fl.avz = 0; }
    fl.state = 'combat'; fl.ch = 0; fl.lastProg = w.time;
  } else orderStep(w, fl, s, dt);
  if (!fl.transit && !fl.dead) { fl.ax += fl.avx * dt; fl.ay += fl.avy * dt; fl.az += fl.avz * dt; }
  if (!fl.dead) globalPos(w, fl);
}

function battleControl(w, fl, s) {
  let best = null, bd = 1e9, minD = 1e9;
  const def = fl.fac === s.owner;
  for (const u of s.units) {
    if (u.dead || u.disabled || u.delay > 0 || !w.war[fl.fac * 16 + u.fac] || (u.st && !u.armed)) continue;
    const d = Math.hypot(u.x - fl.ax, u.y - fl.ay, u.z - fl.az); if (u.armed && d < minD) minD = d;
    const p = d - (u.armed ? 6 : 0) + (u.st ? 14 : 0) - (u.len > 0.9 ? 3 : 0); if (p < bd) { bd = p; best = u; }
  }
  if (!best) { fl.engaged = false; fl.focus = 0; return; }
  fl.focus = best.id; fl.threat = minD;
  if (!fl.mil) { // 非武装船は退避
    if (minD < 24 && !fl.retreat && fl.orders[0]?.k !== 'invade') { const n = safeNeighbor(w, fl, s); if (n >= 0) { fl.saved = fl.orders[0]; setOrders(w, fl, [{ k: 'retreat', sys: n }]); fl.retreat = true; } }
    return;
  }
  const mine = s.pow ? w.sidePower(s, fl.fac) : 1, foe = s.pow ? w.foePower(s, fl.fac) : 0; fl.ratio = mine / Math.max(1, foe);
  const on = minD < 16.5 || w.time - fl.hitT < 2.5 / s.pace;
  const passing = fl.orders[0] && fl.orders[0].k === 'move' && fl.orders[0].sys !== s.id && !on;
  if (on !== fl.engaged && !passing) { fl.engaged = on; }
  if (!fl.formUser) { const f = fl.ratio < 0.75 ? 'guard' : fl.ratio > 1.6 ? 'wedge' : 'line'; if (f !== fl.formation) { fl.formation = f; reform(w, fl); } }
  // 撤退判断: 性格と戦況から決める
  if (!fl.retreat && !w.factions[fl.fac].pirate && foe > 0) {
    const A = w.factions[fl.fac].arch, cap = w.factions[fl.fac].capital === s.id, lim = (fl.manual ? 0.24 : 0.5 - A.agg * 0.2) * (cap && def ? 0.35 : 1);
    if (fl.ratio < lim && w.time - (fl.engT || w.time) > 4 / s.pace) {
      const n = safeNeighbor(w, fl, s); if (n >= 0) { setOrders(w, fl, [{ k: 'retreat', sys: n }]); fl.retreat = true; fl.engaged = false; w.log('retreat', s.id, [fl.fac], `${w.factions[fl.fac].name}の${fl.name}が${s.name}から撤退`, 2, fl.id); }
    }
  }
  if (!fl.engT) fl.engT = w.time;
}
export function safeNeighbor(w, fl, s) {
  let b = -1, bs = -1e9; const inh = inhibited(w, fl, s);
  for (const n of s.lanes) {
    if (inh && fl.from >= 0 && n !== fl.from) continue;
    if (!canEnter(w, fl.fac, n, fl.mil) && n !== fl.from) continue;
    const q = w.systems[n], I = w.factions[fl.fac].intel[n]; let sc = (q.owner === fl.fac ? 50 : 0) + (n === fl.from ? 12 : 0) - Math.min(80, I.foe * 0.5) - (q.owner >= 0 && w.war[fl.fac * 16 + q.owner] ? 40 : 0) + (w.factions[fl.fac].supplyMap?.[n] ? 15 : 0);
    if (sc > bs) { bs = sc; b = n; }
  }
  return b;
}
export function inhibited(w, fl, s) { return s.units.some(u => u.cls === 'inhibitor' && !u.disabled && !u.dead && w.war[u.fac * 16 + fl.fac]); }

// 目的の星系へ向かう。到着済みなら true
function travel(w, fl, s, target, dt) {
  if (s.id === target) return true;
  if (!fl.path || !fl.path.length || fl.path[fl.path.length - 1] !== target || !s.lanes.includes(fl.path[0])) {
    fl.path = findPath(w, fl.fac, s.id, target, { mil: fl.mil, safe: fl.civil || fl.kind === 'transport', force: fl.orders[0]?.k === 'attack' || fl.retreat });
    if (!fl.path) { fl.noPath = (fl.noPath || 0) + 1; w.orderFail(fl, 'path'); finish(w, fl); return false; }
  }
  let nx = fl.path[0];
  const inh = inhibited(w, fl, s); if (inh && fl.from >= 0 && nx !== fl.from && !fl.retreat) { fl.state = 'blocked'; park(w, fl, s, dt); return false; }
  jumpPoint(w, s.id, nx, JP);
  if (fl.ch > 0) {
    fl.state = 'charging'; fl.ch -= dt / (inh ? 2 : 1); fl.avx *= 0.9; fl.avy *= 0.9; fl.avz *= 0.9; turnTo(fl, JP.x, JP.z, dt, 1.5);
    if (fl.ch <= 0) depart(w, fl, s, nx);
    return false;
  }
  fl.state = 'moving'; if (!s.hot && !s.fight) fl.boost = 2; const d = go(w, fl, s, JP.x, (fl.id % 5 - 2) * 1.2, JP.z, dt, fl.retreat ? (s.hot && fl.threat < 15 ? 0.3 : 0.7) : fl.boost);
  if (d < 3) { // 隊形が整うまで待つ
    let n = 0, ok = 0; for (const id of fl.ids) { const u = w.units.get(id); if (!u) continue; n++; if (Math.hypot(u.x - fl.ax, u.y - fl.ay, u.z - fl.az) < 9) ok++; }
    if (ok >= n * 0.7 || (fl.wait += dt) > 9) { const e = w.units.get(fl.flag)?.tier.e || 0; fl.ch = fl.chMax = e >= 2 ? 1.9 : 2.8; fl.wait = 0; for (const id of fl.ids) fx(w, s, { k: 'jcharge', u: id, dur: fl.ch }); }
  }
  return false;
}
function depart(w, fl, s, nx) {
  const len = (laneLen(w, s.id, nx) * LU - s.jumpR - w.systems[nx].jumpR);
  for (const id of fl.ids) { const u = w.units.get(id); if (!u) continue; fx(w, s, { k: 'jump', x: u.x, y: u.y, z: u.z, dx: fl.hx, dz: fl.hz, len: u.len, u: id }); u.sys = -1; const a = s.units, i = a.indexOf(u); if (i >= 0) a.splice(i, 1); }
  const i = s.fleets.indexOf(fl.id); if (i >= 0) s.fleets.splice(i, 1);
  fl.transit = { a: s.id, b: nx, d: 0, len: Math.max(200, len) }; fl.from = s.id; fl.sys = -1; fl.engaged = false; fl.engT = 0; fl.state = 'transit'; fl.lastProg = w.time;
  w.stat.jumps++;
}
function transit(w, fl, dt) {
  const T = fl.transit; T.d += jumpSpeed(w, fl) * LU * dt;
  if (T.d < T.len) return;
  const s = w.systems[T.b]; jumpPoint(w, T.b, T.a, JP); const l = Math.hypot(JP.x, JP.z), ix = -JP.x / l, iz = -JP.z / l;
  fl.transit = null; fl.sys = s.id; s.fleets.push(fl.id); fl.ax = JP.x + ix * 6; fl.az = JP.z + iz * 6; fl.ay = (fl.id % 5 - 2) * 1.2; fl.hx = ix; fl.hz = iz; fl.avx = ix * 14; fl.avz = iz * 14; fl.avy = 0; fl.state = 'moving'; fl.ch = 0; fl.lastProg = w.time;
  if (fl.path && fl.path[0] === s.id) fl.path.shift();
  let i = 0; for (const id of fl.ids) {
    const u = w.units.get(id); if (!u) continue; const o = u.slot;
    u.sys = s.id; u.x = fl.ax + o.x * iz + o.z * ix; u.y = fl.ay + o.y; u.z = fl.az - o.x * ix + o.z * iz; u.vx = ix * 18; u.vy = 0; u.vz = iz * 18; u.turnV = 0; setHeading(u, ix, 0, iz); savePrev(u); u.delay = 0.05 + i++ * 0.14; u.thr = 0; u.near.length = 0; u.fr.length = 0; u.tgt = 0; s.units.push(u);
  }
  w.onArrive(fl, s);
  if (fl.retreat && (!s.hot || s.owner === fl.fac)) { fl.retreat = false; if (fl.orders[0]?.k === 'retreat') finish(w, fl); if (fl.saved && !fl.orders.length) { fl.orders.push({ k: 'wait', t: 8 }, fl.saved); } fl.saved = null; }
}
function park(w, fl, s, dt) { parkSpot(w, s, fl, PK); const d = go(w, fl, s, PK.x, PK.y, PK.z, dt, 0.7, PK.vx, PK.vz); if (d < 1.5) turnTo(fl, PK.vx || -PK.z, PK.vz || PK.x, dt, 0.25); return d; }

// ---- 任務 --------------------------------------------------------------
function near(w, fl, s, p, off, dt) { // 惑星近傍へ移動
  w.planetPos(p, w.time, PP); const a = fl.park, r = p.r + off; return go(w, fl, s, PP.x + Math.cos(a) * r, PP.y + 0.5, PP.z + Math.sin(a) * r, dt, 1, -PP.z * p.w, PP.x * p.w);
}
export function beltPoint(b, a, out) { out.x = Math.cos(a) * b.r; out.z = Math.sin(a) * b.r; out.y = Math.sin(a * 3) * 1.2; return out; }

function orderStep(w, fl, s, dt) {
  const o = fl.orders[0], f = w.factions[fl.fac]; fl.face = null;
  if (!o) {
    fl.state = 'idle';
    if (s.hot && fl.mil && fl.focus && !fl.retreat) return approach(w, fl, s, dt);
    park(w, fl, s, dt); return;
  }
  const tick1 = w.tick % 10 === fl.id % 10;
  switch (o.k) {
    case 'wait': fl.state = 'idle'; park(w, fl, s, dt); if ((o.t -= dt) <= 0) finish(w, fl); return;
    case 'retreat': if (travel(w, fl, s, o.sys, dt)) { fl.retreat = false; finish(w, fl); } return;
    case 'move': case 'guard':
      if (!travel(w, fl, s, o.sys, dt)) return;
      if (s.hot && fl.mil && fl.focus) { fl.state = 'moving'; return approach(w, fl, s, dt); }
      { const d = park(w, fl, s, dt); fl.state = d > 4 ? 'moving' : 'guard'; if (d < 6 && (o.k === 'move' || fl.orders.length > 1)) finish(w, fl); } return;
    case 'attack': {
      if (o.fleet) { const t = w.fleets.get(o.fleet); if (!t || !w.war[fl.fac * 16 + t.fac]) return finish(w, fl); if (tick1 && f.intel[t.sys >= 0 ? t.sys : t.transit.b]?.vis) o.sys = t.sys >= 0 ? t.sys : t.transit.b; }
      if (!travel(w, fl, s, o.sys, dt)) return;
      if (s.hot && fl.focus) { fl.state = 'moving'; return approach(w, fl, s, dt); }
      const war = s.owner >= 0 && s.owner !== fl.fac && w.war[fl.fac * 16 + s.owner];
      if (!war || o.fleet) { if (!s.hot) finish(w, fl); return; }
      fl.state = 'siege'; park(w, fl, s, dt); if (s.siege && s.siege.moved) fl.lastProg = w.time; return;
    }
    case 'escort': { const t = w.fleets.get(o.fleet); if (!t) return finish(w, fl); const ts = t.transit ? t.transit.b : t.sys; if (!travel(w, fl, s, ts, dt)) return; if (s.hot && fl.focus) return approach(w, fl, s, dt); fl.state = 'escort'; go(w, fl, s, t.ax + 5, t.ay + 1, t.az + 4, dt); fl.lastProg = w.time; return; }
    case 'merge': { const t = w.fleets.get(o.fleet); if (!t || t.fac !== fl.fac || t === fl) return finish(w, fl); const ts = t.transit ? t.transit.b : t.sys; if (!travel(w, fl, s, ts, dt)) return; if (t.sys !== s.id) return; fl.state = 'moving'; if (go(w, fl, s, t.ax, t.ay, t.az, dt) < 7) mergeInto(w, fl, t); return; }
    case 'survey': {
      if (!travel(w, fl, s, o.sys, dt)) return; const I = f.intel[s.id];
      if (I.level >= 2) return finish(w, fl);
      if (!fl.scan) { fl.scan = { list: s.planets.map((p, i) => i), t: 0 }; if (s.belts.length) fl.scan.list.push(-1); if (!fl.scan.list.length) fl.scan.list.push(-2); fl.scan.n = fl.scan.list.length; if (fl.scan.list.length > 4) fl.scan.list.length = 4, fl.scan.n = 4; }
      const c = fl.scan.list[0]; let d;
      if (c >= 0) { d = near(w, fl, s, s.planets[c], 3.2, dt); w.planetPos(s.planets[c], w.time, PP); }
      else if (c === -1) { beltPoint(s.belts[0], fl.park, PP); d = go(w, fl, s, PP.x, PP.y + 2, PP.z, dt); }
      else { const r = s.starR * 2 + 12; PP.x = PP.y = PP.z = 0; d = go(w, fl, s, Math.cos(fl.park) * r, 1, Math.sin(fl.park) * r, dt); }
      fl.state = d < 2.5 ? 'survey' : 'moving'; if (d < 2.5) { fl.face = { x: PP.x, y: PP.y, z: PP.z }; fl.scan.t += dt * (1 + 0.25 * f.arch.sci); if ((w.tick & 7) === 0) fx(w, s, { k: 'scan', u: fl.flag, x: PP.x, y: PP.y, z: PP.z, r: c >= 0 ? s.planets[c].r : 1.2 }); if (fl.scan.t > 2.0) { fl.scan.t = 0; fl.scan.list.shift(); fl.lastProg = w.time; } }
      fl.prog = 1 - fl.scan.list.length / fl.scan.n + fl.scan.t / 2 / fl.scan.n;
      if (!fl.scan.list.length) { w.surveyed(fl.fac, s); finish(w, fl); } return;
    }
    case 'outpost': {
      if (!travel(w, fl, s, o.sys, dt)) return;
      if (s.owner >= 0) { w.orderFail(fl, 'owned'); return finish(w, fl); }
      const a = o.a ?? (o.a = fl.park), r = s.starR * (s.star === 'BH' ? 3.6 : 1.6) + 10 + (s.companion ? s.companion.sep : 0); const x = Math.cos(a) * r, z = Math.sin(a) * r, d = go(w, fl, s, x * 1.12, 0.6, z * 1.12, dt);
      if (d > 3) { fl.state = 'moving'; return; }
      if (s.hot) { fl.state = 'blocked'; return; }
      if (!o.paid) { if (!w.pay(f, STATIONS.outpost.cost)) { fl.state = 'waiting'; return; } o.paid = true; }
      fl.state = 'build'; fl.face = { x, y: 0, z }; o.p = (o.p || 0) + dt * f.mod.build / STATIONS.outpost.time; fl.prog = o.p; s.claim = { fac: fl.fac, p: o.p, x, z, t: w.time }; fl.lastProg = w.time;
      if ((w.tick % 6) === 0) fx(w, s, { k: 'weld', u: fl.flag, x, y: 0, z, r: 0.5 });
      if (o.p >= 1) { s.claim = null; w.foundOutpost(fl.fac, s, a, r); finish(w, fl); } return;
    }
    case 'colonize': {
      if (!travel(w, fl, s, o.sys, dt)) return; const p = s.planets[o.planet];
      if (!p || p.colony || (s.owner !== fl.fac)) { w.orderFail(fl, 'colony'); return finish(w, fl); }
      const d = near(w, fl, s, p, 2.4, dt); if (d > 2.5) { fl.state = 'moving'; return; }
      fl.state = 'colonize'; w.planetPos(p, w.time, PP); o.p = (o.p || 0) + dt / 7; fl.prog = o.p; fl.lastProg = w.time;
      if ((w.tick % 9) === 0) fx(w, s, { k: 'shuttle', u: fl.flag, x: PP.x, y: PP.y, z: PP.z, r: p.r });
      if (o.p >= 1) { w.foundColony(fl.fac, s, p, 4); consume(w, fl); } return;
    }
    case 'invade': {
      if (!travel(w, fl, s, o.sys, dt)) return;
      if (s.owner < 0 || !w.war[fl.fac * 16 + s.owner]) return finish(w, fl);
      const p = s.planets.find(q => q.colony && q.colony.fac !== fl.fac); if (!p || !s.siege || s.siege.by !== fl.fac) { fl.state = 'waiting'; park(w, fl, s, dt); return; }
      const d = near(w, fl, s, p, 2.2, dt); if (d > 3) { fl.state = 'moving'; return; }
      fl.state = 'invade'; w.planetPos(p, w.time, PP); o.p = (o.p || 0) + dt / 4; fl.prog = o.p; fl.lastProg = w.time;
      if ((w.tick % 3) === 0) fx(w, s, { k: 'shuttle', u: fl.ids[w.tick / 3 % fl.ids.length | 0], x: PP.x, y: PP.y, z: PP.z, r: p.r, mil: 1 });
      if (o.p >= 1) { let tr = 0; for (const u of unitsOf(w, fl)) tr += u.troops || 0; s.siege.troops[p.idx] = (s.siege.troops[p.idx] || 0) + tr; w.log('land', s.id, [fl.fac, s.owner], `${w.factions[fl.fac].name}軍が${p.name}に降下`, 3); consume(w, fl); } return;
    }
    case 'repair': if (!travel(w, fl, s, o.sys, dt)) return; fl.state = 'repair'; { const y = s.units.find(u => u.cls === 'megayard' || u.cls === 'shipyard' || u.cls === 'depot'); if (y) go(w, fl, s, y.x + Math.cos(fl.park) * (y.len * 0.6 + 3), y.y + 1, y.z + Math.sin(fl.park) * (y.len * 0.6 + 3), dt, 0.7); else park(w, fl, s, dt); } return;
    case 'refit': {
      if (!travel(w, fl, s, o.sys, dt)) return; fl.state = 'refit'; const y = s.units.find(u => (u.cls === 'megayard' || u.cls === 'shipyard') && !u.disabled && u.fac === fl.fac);
      if (!y) return finish(w, fl); go(w, fl, s, y.x + Math.cos(fl.park) * (y.len * 0.6 + 2.5), y.y + 1, y.z + Math.sin(fl.park) * (y.len * 0.6 + 2.5), dt, 0.7);
      const u = unitsOf(w, fl).find(u => tierSum(u.tier) < tierSum(f.tier)); if (!u) { w.log('refit', s.id, [fl.fac], `${fl.name}の改装が完了`, 1); return finish(w, fl); }
      if (!u.refit) { const c = SHIPS[u.cls].cost.alloys * 0.13; if (!w.pay(f, { alloys: c })) { if ((o.w = (o.w || 0) + dt) > 25) finish(w, fl); return; } u.refit = 0.001; }
      u.refit += dt / (SHIPS[u.cls].time * 0.28); fl.lastProg = w.time; if ((w.tick % 6) === 0) fx(w, s, { k: 'weld', u: y.id, x: u.x, y: u.y, z: u.z, r: u.len * 0.4 });
      if (u.refit >= 1) { u.refit = 0; applyTier(u, f, true); } return;
    }
    case 'salvage': {
      if (!travel(w, fl, s, o.sys, dt)) return; let b = null, bd = 1e9; for (const q of s.wrecks) if (q.val > 1) { const d = Math.hypot(q.x - fl.ax, q.y - fl.ay, q.z - fl.az); if (d < bd) { bd = d; b = q; } }
      if (!b) return finish(w, fl);
      const d = go(w, fl, s, b.x + 0.7, b.y + 0.4, b.z, dt); fl.state = d < 1.5 ? 'salvage' : 'moving';
      if (d < 1.5) { fl.face = { x: b.x, y: b.y, z: b.z }; const g = Math.min(b.val, dt * 9); b.val -= g; f.res.alloys += g; f.gain.alloys += g; fl.lastProg = w.time; if ((w.tick % 6) === 0) fx(w, s, { k: 'weld', u: fl.flag, x: b.x, y: b.y, z: b.z, r: 0.2 }); if (b.val <= 1) b.gone = true; }
      return;
    }
    case 'mine': {
      if (!travel(w, fl, s, o.sys, dt)) return; const st = s.units.find(u => u.cls === 'mining' && u.fac === fl.fac && !u.disabled); if (!st || s.owner !== fl.fac) return finish(w, fl);
      const u = w.units.get(fl.flag); if (!o.full) { let p; if (s.belts.length) { beltPoint(s.belts[0], (o.a ?? (o.a = fl.park)), PP); p = PP; } else if (!s.planets.length) { return finish(w, fl); } else { const q = s.planets.reduce((a, b) => b.minerals > a.minerals ? b : a); w.planetPos(q, w.time, PP); PP.x += q.r + 1.6; p = PP; }
        const d = go(w, fl, s, p.x, p.y + 0.5, p.z, dt); fl.state = d < 2 ? 'mine' : 'moving'; if (d < 2) { fl.face = { x: p.x, y: p.y - 0.4, z: p.z + 0.4 }; o.t = (o.t || 0) + dt; if ((w.tick % 5) === 0) fx(w, s, { k: 'mine', u: fl.flag, x: p.x, y: p.y - 0.3, z: p.z + 0.5 }); if (o.t > 6) { o.full = true; o.t = 0; o.a += 0.35; } } u.cargo = Math.min(1, (o.t || 0) / 6); }
      else { const d = go(w, fl, s, st.x + 1.1, st.y + 0.3, st.z, dt); fl.state = 'haul'; if (d < 1.6) { o.t += dt; if (o.t > 1.2) { const g = 5 * (1 + f.mod.minerals * 0.5); f.res.minerals += g; f.gain.minerals += g; o.full = false; o.t = 0; u.cargo = 0; } } }
      fl.lastProg = w.time; return;
    }
    case 'trade': {
      const A = o.at ? o.b : o.a; if (!travel(w, fl, s, A, dt)) { fl.state = fl.state === 'moving' ? 'trade' : fl.state; return; }
      const hub = s.units.find(u => u.cls === 'trade') || s.units.find(u => u.st); let d; if (hub) d = go(w, fl, s, hub.x + 1.3, hub.y + 0.3, hub.z, dt); else d = park(w, fl, s, dt);
      fl.state = 'trade'; if (d < 2.5) { o.t = (o.t || 0) + dt; if (o.t > 2.5) { o.t = 0; o.at = !o.at; w.tradeArrive(fl, o); clearJump(fl); fl.lastProg = w.time; } } return;
    }
    case 'resupply': {
      const t = w.fleets.get(o.fleet); if (!t || t.fac !== fl.fac) return finish(w, fl);
      if (fl.cargo === undefined) fl.cargo = 160;
      if (fl.cargo <= 5) { const h = w.nearestBase(fl.fac, s.id); if (h < 0) return finish(w, fl); if (!travel(w, fl, s, h, dt)) return; park(w, fl, s, dt); fl.cargo = 160; return finish(w, fl); }
      const ts = t.transit ? t.transit.b : t.sys; if (!travel(w, fl, s, ts, dt)) return; if (t.sys !== s.id) return;
      const d = go(w, fl, s, t.ax - t.hx * 3, t.ay + 0.6, t.az - t.hz * 3, dt); fl.state = d < 7 ? 'resupply' : 'moving'; if (d < 7) { const g = Math.min(fl.cargo, 100 - t.supply, dt * 14); if (g > 0) { t.supply += g; fl.cargo -= g; if ((w.tick % 8) === 0) fx(w, s, { k: 'weld', u: fl.flag, x: t.ax, y: t.ay, z: t.az, r: 0.6 }); } if (t.supply > 96) finish(w, fl); } fl.lastProg = w.time; return;
    }
    default: finish(w, fl);
  }
}
const tierSum = t => t.w + t.a + t.s + t.e;
function approach(w, fl, s, dt) {
  const t = w.units.get(fl.focus); if (!t || t.dead) { fl.focus = 0; return; }
  const d = Math.hypot(t.x - fl.ax, t.y - fl.ay, t.z - fl.az) || 1; if (!fl.mil) return;
  let near = d; // 最寄りの武装した敵との距離。fl.threat は 5 刻みごとの値で、そのまま使うと速度が段々に変わってカクつく
  for (const u of s.units) if (u.armed && !u.dead && !u.disabled && u.delay <= 0 && w.war[fl.fac * 16 + u.fac]) near = Math.min(near, Math.hypot(u.x - fl.ax, u.y - fl.ay, u.z - fl.az));
  const v = 1.5 + Math.sqrt(Math.max(0, near - 15) * 6); // 射程に入る頃には戦闘速度まで落ちているように減速する
  go(w, fl, s, t.x - (t.x - fl.ax) / d * 9, t.y, t.z - (t.z - fl.az) / d * 9, dt, Math.min(0.85, v / fl.cruise)); fl.state = 'intercept'; fl.lastProg = w.time;
}
function consume(w, fl) { for (const u of unitsOf(w, fl)) { u.dead = true; w.units.delete(u.id); } fl.ids.length = 0; removeFleet(w, fl); }
export function mergeInto(w, a, b) {
  for (const id of a.ids) { const u = w.units.get(id); if (u) { u.fleet = b.id; b.ids.push(id); } }
  b.supply = (b.supply * (b.ids.length - a.ids.length) + a.supply * a.ids.length) / b.ids.length; a.ids = []; removeFleet(w, a); reform(w, b);
}
export function splitFleet(w, fl, ids) {
  const mv = ids.map(i => w.units.get(i)).filter(u => u && u.fleet === fl.id); if (!mv.length || mv.length >= fl.ids.length || fl.transit) return null;
  fl.ids = fl.ids.filter(i => !ids.includes(i)); const n = makeFleet(w, fl.fac, fl.sys, mv, {}); n.ax = fl.ax + 3; n.ay = fl.ay; n.az = fl.az + 3; n.hx = fl.hx; n.hz = fl.hz; n.supply = fl.supply; n.from = fl.from; reform(w, fl); return n;
}
