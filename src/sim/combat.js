// 星系内リアルタイム戦闘。固定刻みで動き、カメラや描画の状態には一切依存しない。
import { SHIPS, STATIONS, WEAPONS, CRAFT, DEF, BATTLE_PACE } from './data.js';
import { FACE, steer, approachSpeed, savePrev, stationPos, basis, rangePower } from './units.js';

// ---- 空間ハッシュ ------------------------------------------------------
const HS = 2048, HM = HS - 1;
class Grid {
  constructor(cell) { this.cell = cell; this.head = new Int32Array(HS).fill(-1); this.next = []; this.items = []; this.used = []; }
  clear() { for (const h of this.used) this.head[h] = -1; this.used.length = 0; this.items.length = 0; this.next.length = 0; }
  h(ix, iy, iz) { return (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & HM; }
  add(o) {
    const CELL = this.cell;
    const h = this.h(Math.floor(o.x / CELL), Math.floor(o.y / CELL), Math.floor(o.z / CELL));
    if (this.head[h] < 0) this.used.push(h);
    this.items.push(o); this.next.push(this.head[h]); this.head[h] = this.items.length - 1;
  }
  query(x, y, z, r, out) {
    out.length = 0; const CELL = this.cell;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL), r2 = r * r;
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > this.items.length) { // 広範囲なら直接走査の方が速い
      for (const o of this.items) { const dx = o.x - x, dy = o.y - y, dz = o.z - z; if (dx * dx + dy * dy + dz * dz < r2) out.push(o); }
      return out;
    }
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++)
      for (let n = this.head[this.h(i, j, k)]; n >= 0; n = this.next[n]) {
        const o = this.items[n];
        if (Math.floor(o.x / CELL) !== i || Math.floor(o.y / CELL) !== j || Math.floor(o.z / CELL) !== k) continue;
        const dx = o.x - x, dy = o.y - y, dz = o.z - z;
        if (dx * dx + dy * dy + dz * dz < r2) out.push(o);
      }
    return out;
  }
}
// 艦と施設・艦載機・ミサイル。艦載機は数が多く密集するので、艦と分けて細かい升目に入れる
const gU = new Grid(5), gC = new Grid(2), gM = new Grid(5), tmp = [], tmp2 = [], P = { x: 0, y: 0, z: 0 };

// 演出の数が上限に近づいたら、艦載機の射撃から省く (主砲や爆発が抜けないように)
export function fx(w, s, o) { if (w.fxSys === s.id && w.fx.length < (o.k === 'cgun' || o.k === 'csh' || o.w === GUN.kind && o.sz === GUN.size ? 350 : 700)) w.fx.push(o); }
const GUN = { ...WEAPONS.auto, size: 0.35 }; // 戦闘機の機関砲。命中の演出だけを艦の機関砲より小さくする

// 目標の優先度: 艦種ごとに得意な相手が違う
const PREF = {
  corvette: { corvette: 1.2, frigate: 1.3, destroyer: 1.2, cruiser: 0.9, battleship: 0.8, carrier: 1.5, dreadnought: 0.8 },
  frigate: { corvette: 1.6, frigate: 1.2, destroyer: 1.2, cruiser: 0.8, battleship: 0.6, carrier: 0.8, dreadnought: 0.6 },
  destroyer: { corvette: 0.8, frigate: 1, destroyer: 1.1, cruiser: 1.6, battleship: 1.9, carrier: 1.8, dreadnought: 2.2 },
  cruiser: { corvette: 1, frigate: 1.2, destroyer: 1.5, cruiser: 1.4, battleship: 1.2, carrier: 1.2, dreadnought: 1.1 },
  battleship: { corvette: 0.4, frigate: 0.7, destroyer: 1, cruiser: 1.6, battleship: 1.8, carrier: 1.5, dreadnought: 1.9 },
  carrier: { corvette: 1, frigate: 1, destroyer: 1.2, cruiser: 1.2, battleship: 1.3, carrier: 1.4, dreadnought: 1.3 },
  dreadnought: { corvette: 0.3, frigate: 0.6, destroyer: 0.9, cruiser: 1.5, battleship: 2, carrier: 1.6, dreadnought: 2.2 },
};
const isFoe = (w, a, b) => w.war[a * 16 + b] === 1;

export function hasHostiles(w, s) {
  let mask = 0, armed = 0;
  for (const u of s.units) { if (u.dead || u.disabled || (u.st && !u.armed)) continue; mask |= 1 << u.fac; if (u.armed) armed |= 1 << u.fac; }
  if (!armed) return false;
  for (let a = 0; a < w.factions.length; a++) if (armed >> a & 1) for (let b = 0; b < w.factions.length; b++) if (mask >> b & 1 && w.war[a * 16 + b]) return true;
  return false;
}

export function systemStep(w, s, dt) {
  const U = s.units;
  if (!U.length && !s.proj.length && !s.missiles.length && !s.craft.length) { s.hot = s.fight = false; s.pace = 1; return; }
  if ((w.tick + s.id) % 5 === 0) {
    const was = s.hot; s.hot = hasHostiles(w, s);
    if (s.hot && !was) for (const u of U) { u.near.length = 0; u.scanT = 0; }
    s.fight = w.time - s.lastHit < (s.hot ? 4 : 2) / s.pace || s.hot && s.fleets.some(id => w.fleets.get(id)?.engaged); // 決着後も最後の爆発が収まるまでは続ける
  }
  // 会戦中はこの星系の時間だけを緩める。以下の dt と速度はすべて星系内の時間 (s.ct) が基準
  s.pace += Math.max(-0.5 * dt, Math.min(0.5 * dt, (s.fight || s.pilot ? BATTLE_PACE : 1) - s.pace)); // pilot: 会戦モードで戦闘機を操縦している間は、撃ち合いが途切れても速さを変えない
  dt *= s.pace; s.ct += dt;
  // 惑星位置 (障害物回避用)
  const pl = s.pp || (s.pp = s.planets.map(() => ({ x: 0, y: 0, z: 0 })));
  for (let i = 0; i < pl.length; i++) w.planetPos(s.planets[i], w.time, pl[i]);
  for (const u of U) {
    savePrev(u);
    if (u.st) { stationPos(w, s, u, w.time, P); u.vx = (P.x - u.x) / dt; u.vy = 0; u.vz = (P.z - u.z) / dt; if (Math.abs(u.vx) + Math.abs(u.vz) > 60) u.vx = u.vz = 0; u.x = P.x; u.y = P.y; u.z = P.z; }
  }
  if (s.hot) {
    gU.clear(); for (const u of U) if (!u.dead && !u.disabled && u.delay <= 0) gU.add(u);
    gC.clear(); for (const c of s.craft) gC.add(c);
  }
  gM.clear(); for (const m of s.missiles) gM.add(m);
  for (let i = 0; i < U.length; i++) {
    const u = U[i]; if (u.dead) continue;
    if (u.delay > 0) { u.delay -= dt; if (u.delay <= 0) { u.delay = 0; fx(w, s, { k: 'arrive', u: u.id, x: u.x, y: u.y, z: u.z, vx: u.vx, vy: u.vy, vz: u.vz, len: u.len }); } continue; }
    if (s.hot) sense(w, s, u, dt);
    if (!u.st) move(w, s, u, dt, pl);
    if (s.hot && !u.disabled && u.wps.length) weapons(w, s, u, dt);
    if (u.sh < u.shMax && w.time - u.lastHit > 7 / s.pace) u.sh = Math.min(u.shMax, u.sh + u.shMax * 0.045 * dt);
    if (u.wing) launch(w, s, u, dt);
  }
  if (s.craft.length) craftStep(w, s, dt);
  if (s.missiles.length) missileStep(w, s, dt);
  if (s.proj.length) projStep(w, s, dt);
  // 死亡ユニットの除去
  let d = false; for (const u of U) if (u.dead) { d = true; break; }
  if (d) s.units = U.filter(u => !u.dead);
}

function sense(w, s, u, dt) {
  u.scanT = (u.scanT || 0) - dt;
  if (u.scanT > 0) return;
  u.scanT = 0.6 + (u.id % 7) * 0.05;
  const r = u.st ? 17 : Math.max(9, (SHIPS[u.cls].ideal || 6) + 7);
  gU.query(u.x, u.y, u.z, r, tmp);
  u.near.length = 0; u.fr.length = 0;
  let best = null, bs = -1;
  const pref = PREF[u.cls], fl = u.fleet ? w.fleets.get(u.fleet) : null;
  for (const o of tmp) {
    if (o === u || o.dead) continue;
    if (!isFoe(w, u.fac, o.fac)) { if (!o.st && u.fr.length < 5) { const d = Math.hypot(o.x - u.x, o.y - u.y, o.z - u.z); if (d < (o.len + u.len) * 1.1 + 0.6) u.fr.push(o); } continue; }
    if (o.st && !o.armed) continue;
    u.near.push(o);
    const d = Math.hypot(o.x - u.x, o.y - u.y, o.z - u.z);
    let sc = (pref && pref[o.cls] || (o.armed ? 1 : 0.25)) / (1 + d / 7) * (1.5 - 0.6 * o.hull / o.hullMax);
    if (o.id === u.tgt) sc *= 1.35;
    if (fl && fl.focus === o.id) sc *= fl.aim || 1.5; // aim: 会戦モードの集中攻撃
    if (sc > bs) { bs = sc; best = o; }
  }
  if (u.near.length > 14) u.near.length = 14;
  if (s.craft.length) { // 迎撃の届く範囲の敵機。主砲が狙う艦が一覧からあふれないように、艦とは分けて数える
    let n = 0; gC.query(u.x, u.y, u.z, 6 + u.len * 0.4, tmp); for (const o of tmp) if (!o.dead && isFoe(w, u.fac, o.fac)) { u.near.push(o); if (++n >= 10) break; }
  }
  u.tgt = best ? best.id : (fl && fl.focus) || 0;
}

function move(w, s, u, dt, pl) {
  const D = SHIPS[u.cls], fl = w.fleets.get(u.fleet);
  if (!fl) return;
  const engM = 0.25 + 0.75 * u.eng;
  let tx, ty, tz, tvx = 0, tvy = 0, tvz = 0, fx_, fy_, fz_, acc = D.acc * u.spdT * engM, turn = D.turn * u.trnT * engM;
  const tgt = fl.engaged && u.mil && !fl.retreat ? w.units.get(u.tgt) : null;
  const tier = fl.supply < 30 ? (fl.supply <= 0 ? 0.55 : 0.75) : 1;
  if (tgt && !tgt.dead && tgt.sys === s.id && s.hot) {
    // ---- 個艦戦闘機動 ----
    const spd = D.speed * u.spdT * engM * tier;
    let dx = tgt.x - u.x, dy = tgt.y - u.y, dz = tgt.z - u.z; const d = Math.hypot(dx, dy, dz) || 1;
    dx /= d; dy /= d; dz /= d;
    const hurt = u.hull < u.hullMax * 0.34;
    let gx, gy, gz, k = 1;
    if (hurt) { // 損傷艦は後方へ
      gx = -dx; gy = -dy * 0.3; gz = -dz; k = d < 22 ? 1 : 0.1;
      fx_ = d < 14 ? gx : dx; fy_ = 0; fz_ = d < 14 ? gz : dz;
    } else if (u.cls === 'corvette' || u.cls === 'destroyer') {
      const id = D.ideal; // 側面へ回り込み、近づき過ぎたら離脱して再突入
      const sx = -dz * u.side, sz = dx * u.side;
      const wob = Math.sin(s.ct * 1.7 + u.jink);
      if (u.brkT > 0) { u.brkT -= dt; gx = -dx * 0.5 + sx; gy = wob * 0.4 + (u.jink > 3 ? 0.3 : -0.3); gz = -dz * 0.5 + sz; }
      else if (d > id * 1.3) { const f = d > id * 3 ? 0.35 : 0.75; gx = dx + sx * f; gy = dy + wob * 0.25; gz = dz + sz * f; }
      else { gx = dx * 0.35 + sx; gy = dy * 0.4 + wob * 0.5; gz = dz * 0.35 + sz; if (d < id * 0.55 + tgt.len * 0.6) u.brkT = u.cls === 'corvette' ? 1.4 : 2.6; }
      fx_ = gx; fy_ = gy; fz_ = gz; k = 1.05;
    } else if (u.cls === 'frigate') {
      // 最寄りの主力艦に付き、脅威側へ位置取り
      const ch = w.units.get(fl.capital);
      if (ch && !ch.dead && ch !== u && ch.sys === s.id) {
        const a = u.jink; tx = ch.x + dx * 1.6 + Math.cos(a) * 1.7; ty = ch.y + Math.sin(a * 2.3) * 0.9; tz = ch.z + dz * 1.6 + Math.sin(a) * 1.7;
        gx = tx - u.x; gy = ty - u.y; gz = tz - u.z; const g = Math.hypot(gx, gy, gz); k = Math.min(1, g / 1.5); if (g > 1e-3) { gx /= g; gy /= g; gz /= g; }
        if (k > 0.8) { fx_ = gx; fy_ = gy; fz_ = gz; } else { fx_ = dx; fy_ = dy; fz_ = dz; }
      } else { const e = d - D.ideal; k = Math.max(-0.5, Math.min(1, e / 1.5)); gx = dx - dz * u.side * 0.6; gy = dy; gz = dz + dx * u.side * 0.6; fx_ = gx; fy_ = gy; fz_ = gz; }
    } else {
      // 主力艦: 有効射程を維持しながら舷側を見せる
      const e = d - D.ideal; k = Math.max(-0.6, Math.min(1, e / 2.2));
      const lat = 0.42 * u.side; gx = dx * k - dz * lat; gy = dy * 0.6 * k; gz = dz * k + dx * lat; k = 1;
      const yaw = u.cls === 'carrier' ? 1.1 : e > 4 ? 0.1 : 0.5;
      fx_ = dx - dz * u.side * yaw; fy_ = dy * 0.5; fz_ = dz + dx * u.side * yaw;
    }
    const g = Math.hypot(gx, gy, gz) || 1; const v = spd * k * (d > 20 ? 2.4 : 1);
    tvx = gx / g * v; tvy = gy / g * v; tvz = gz / g * v;
    if (d > 20) acc *= 2;
    if (Math.hypot(u.vx, u.vy, u.vz) > v * 1.25 + 0.3) acc = Math.max(acc, 9); // 巡航速度のまま接敵したら逆噴射で戦闘速度まで落とす
  } else {
    // ---- 編隊航行 ----
    const o = u.slot || (u.slot = { x: 0, y: 0, z: 0 });
    const hx = fl.hx, hz = fl.hz;
    tx = fl.ax + o.x * hz + o.z * hx; ty = fl.ay + o.y; tz = fl.az - o.x * hx + o.z * hz;
    let dx = tx - u.x, dy = ty - u.y, dz = tz - u.z; const d = Math.hypot(dx, dy, dz);
    const cru = fl.cruise * (fl.retreat ? 0.6 : fl.boost) * engM * tier * u.spdT, a2 = Math.max(4, D.cruise * 0.45) * fl.boost;
    const vmax = Math.min(cru * 1.35, approachSpeed(d, a2 * 0.55)), k = d > 1e-3 ? vmax / d : 0;
    tvx = fl.avx + dx * k * 0.8; tvy = fl.avy + dy * k * 0.8; tvz = fl.avz + dz * k * 0.8;
    const v = Math.hypot(tvx, tvy, tvz);
    acc = a2 * 1.6; turn = Math.max(turn, 0.32) * 1.35;
    if (v > 0.9 && d > 0.6) { fx_ = tvx; fy_ = tvy * 0.6; fz_ = tvz; } else { fx_ = hx; fy_ = 0; fz_ = hz; }
    if (fl.face) { fx_ = fl.face.x - u.x; fy_ = (fl.face.y - u.y) * 0.5; fz_ = fl.face.z - u.z; }
  }
  // 味方との分離
  if (s.hot) for (const o of u.fr) {
    if (o.dead) continue; // 沈んだ僚艦は、次に見渡すまで一覧に残る
    const dx = u.x - o.x, dy = u.y - o.y, dz = u.z - o.z, d = Math.hypot(dx, dy, dz) || 0.01, need = (u.len + o.len) * 0.75 + 0.15;
    if (d < need) { const f = (need - d) / need * D.speed * 1.4 * Math.min(1, o.len / u.len); tvx += dx / d * f; tvy += (dy / d + (u.id > o.id ? 0.35 : -0.35)) * f; tvz += dz / d * f; }
  }
  // 天体回避
  avoid(u, 0, 0, 0, s.starR * (s.star === 'BH' ? 3.2 : 1.35) + 1.5, tvx, tvy, tvz); tvx = AV[0]; tvy = AV[1]; tvz = AV[2];
  for (let i = 0; i < pl.length; i++) { avoid(u, pl[i].x, pl[i].y, pl[i].z, s.planets[i].r * 1.12 + 0.6, tvx, tvy, tvz); tvx = AV[0]; tvy = AV[1]; tvz = AV[2]; }
  steer(u, tvx, tvy, tvz, fx_, fy_, fz_, acc, turn, dt);
}
const AV = [0, 0, 0];
function avoid(u, bx, by, bz, r, vx, vy, vz) {
  const dx = u.x - bx, dy = u.y - by, dz = u.z - bz, d2 = dx * dx + dy * dy + dz * dz, R = r * 1.7;
  if (d2 < R * R) {
    const d = Math.sqrt(d2) || 0.01, nx = dx / d, ny = dy / d, nz = dz / d, into = vx * nx + vy * ny + vz * nz;
    if (into < 0) { const f = Math.min(1, (R - d) / (R - r)); vx -= nx * into * f; vy -= ny * into * f; vz -= nz * into * f; const sp = -into * f; vx += -nz * sp * 0.8; vz += nx * sp * 0.8; vy += (u.id & 1 ? 0.3 : -0.3) * sp; }
    if (d < r) { u.x = bx + nx * r; u.y = by + ny * r; u.z = bz + nz * r; }
  }
  AV[0] = vx; AV[1] = vy; AV[2] = vz;
}

// ---- 兵器 --------------------------------------------------------------
function mountPos(u, q, out) {
  const L = u.len, R = u.R, n = FACE[q.s], z = q.z * L, off = u.st ? L * 0.3 : L * 0.1, x = n[0] * off, y = n[1] * off;
  out.x = u.x + R[0] * x + R[3] * y + R[6] * z; out.y = u.y + R[1] * x + R[4] * y + R[7] * z; out.z = u.z + R[2] * x + R[5] * y + R[8] * z;
  return out;
}
const M0 = { x: 0, y: 0, z: 0 };
function inArc(u, q, W, o) { // 射程と射界の判定
  const dx = o.x - u.x, dy = o.y - u.y, dz = o.z - u.z, d = Math.hypot(dx, dy, dz);
  if (d - o.len * 0.4 > W.range) return false;
  if (W.arc > 3) return true;
  const n = FACE[q.s], R = u.R;
  const c = ((R[0] * dx + R[1] * dy + R[2] * dz) * n[0] + (R[3] * dx + R[4] * dy + R[5] * dz) * n[1] + (R[6] * dx + R[7] * dy + R[8] * dz) * n[2]) / (d || 1);
  return c > Math.cos(W.arc);
}
function weapons(w, s, u, dt) {
  const fl = u.fleet ? w.fleets.get(u.fleet) : null, sup = fl ? (fl.supply <= 0 ? 0.55 : fl.supply < 30 ? 0.8 : 1) : 1;
  const rate = (0.35 + 0.65 * u.wep) * (sup < 1 ? 0.85 : 1);
  for (const q of u.wps) {
    const W = WEAPONS[q.k];
    if (q.cd > 0) q.cd -= dt * rate;
    q.scan -= dt;
    if (W.kind === 'pd' || W.kind === 'inter') { pointDefense(w, s, u, q, W, dt); continue; }
    let t = q.tgt ? w.units.get(q.tgt) : null;
    if (t && (t.dead || t.disabled || t.sys !== s.id || t.delay > 0)) t = null;
    if (q.scan <= 0) {
      q.scan = 0.5; const p = w.units.get(u.tgt);
      if (p && !p.dead && !p.disabled && p.sys === s.id && p.delay <= 0 && isFoe(w, u.fac, p.fac) && inArc(u, q, W, p) && !(W.bigOnly && p.len < 0.35)) t = p;
      else if (!t || !inArc(u, q, W, t)) { t = null; for (const o of u.near) if (!o.craft && !o.dead && !o.disabled && o.sys === s.id && !(W.bigOnly && o.len < 0.35) && inArc(u, q, W, o)) { t = o; break; } }
      q.tgt = t ? t.id : 0;
    }
    if (!t) { q.ch = 0; slew(q, 0, 0, 1, W.turn * 0.4, dt); continue; }
    // 見越し角
    mountPos(u, q, M0);
    let dx = t.x - M0.x, dy = t.y - M0.y, dz = t.z - M0.z; const d = Math.hypot(dx, dy, dz) || 0.01;
    if (W.speed && W.kind !== 'missile') { const tt = d / W.speed; dx += t.vx * tt; dy += t.vy * tt; dz += t.vz * tt; }
    const R = u.R, l = 1 / (Math.hypot(dx, dy, dz) || 1); dx *= l; dy *= l; dz *= l;
    const lx = R[0] * dx + R[1] * dy + R[2] * dz, ly = R[3] * dx + R[4] * dy + R[5] * dz, lz = R[6] * dx + R[7] * dy + R[8] * dz;
    const al = slew(q, lx, ly, lz, W.turn, dt);
    if (q.cd > 0) continue;
    if (W.kind !== 'missile' && al < (W.fixed ? 0.985 : 0.996)) continue;
    if (!inArc(u, q, W, t)) { q.ch = 0; continue; }
    if (W.charge) {
      if (q.ch <= 0) { q.ch = W.charge; fx(w, s, { k: 'charge', u: u.id, q: q.i, dur: W.charge, sz: W.size, w: q.k }); continue; }
      q.ch -= dt; if (q.ch > 0) continue; q.ch = 0;
    }
    q.cd = W.cd * w.rng.range(0.92, 1.12);
    fire(w, s, u, q, W, t, dx, dy, dz, d, u.dmgT * sup);
  }
}
function slew(q, x, y, z, rate, dt) {
  const dot = Math.min(1, q.ax * x + q.ay * y + q.az * z);
  if (dot > 0.99999) return dot;
  const ang = Math.acos(Math.max(-1, dot)), k = Math.min(1, rate * dt / Math.max(1e-4, ang));
  q.ax += (x - q.ax) * k; q.ay += (y - q.ay) * k; q.az += (z - q.az) * k;
  let l = Math.hypot(q.ax, q.ay, q.az); if (l < 0.05) { q.ax = 0.3; q.ay = 0.9; q.az = 0.1; l = 1; }
  q.ax /= l; q.ay /= l; q.az /= l;
  return q.ax * x + q.ay * y + q.az * z;
}
function fire(w, s, u, q, W, t, dx, dy, dz, d, mul) {
  s.lastFire = w.time;
  const r = w.rng, foe = u.fac;
  if (W.kind === 'slug' || W.kind === 'plasma') {
    const sp = W.spread; dx += r.gauss() * sp; dy += r.gauss() * sp; dz += r.gauss() * sp;
    s.proj.push({ k: q.k, x: M0.x, y: M0.y, z: M0.z, px: M0.x, py: M0.y, pz: M0.z, vx: dx * W.speed + u.vx, vy: dy * W.speed + u.vy, vz: dz * W.speed + u.vz, life: W.range * 1.35 / W.speed, dmg: W.dmg * mul, src: u.id, fac: foe, tgt: t.id, tw: u.tier.w });
    fx(w, s, { k: 'muzzle', u: u.id, q: q.i, w: q.k, sz: W.size });
    if (W.heavy && !u.st) { const k = W.heavy * 0.12; u.vx -= dx * k; u.vy -= dy * k; u.vz -= dz * k; } // 反動
  } else if (W.kind === 'beam') {
    const ev = Math.min(0.5, Math.hypot(t.vx, t.vz) * 0.09 / (0.3 + t.len));
    const hit = r.next() < W.acc - ev;
    const h = surf(t, M0, r);
    fx(w, s, { k: 'beam', u: u.id, q: q.i, w: q.k, t: t.id, lx: h.x, ly: h.y, lz: h.z, dur: W.dur, hit, sz: W.size, tw: u.tier.w });
    if (hit) hurt(w, s, t, W.dmg * mul, W, u, h);
  } else {
    const R = u.R, n = FACE[q.s], px = R[0] * n[0] + R[3] * n[1], py = R[1] * n[0] + R[4] * n[1], pz = R[2] * n[0] + R[5] * n[1];
    const salvo = q.k === 'missile' ? 2 : 1;
    for (let i = 0; i < salvo; i++) s.missiles.push({ k: q.k, x: M0.x, y: M0.y, z: M0.z, px: M0.x, py: M0.y, pz: M0.z, vx: u.vx + px * 1.4 + r.gauss() * 0.5, vy: u.vy + py * 1.4 + r.gauss() * 0.4, vz: u.vz + pz * 1.4 + r.gauss() * 0.5, life: W.life, hp: W.hp, dmg: W.dmg * mul / salvo * (salvo > 1 ? 1.1 : 1), src: u.id, fac: foe, tgt: t.id, id: w.nextId++, dead: false, spin: r.range(0, 6.28), len: 0.1 });
    fx(w, s, { k: 'launch', u: u.id, q: q.i, w: q.k });
  }
}
// 艦の表面上の着弾点 (ローカル座標)
const HP = { x: 0, y: 0, z: 0 };
function surf(t, from, r) {
  const R = t.R, dx = from.x - t.x, dy = from.y - t.y, dz = from.z - t.z, L = t.len;
  let lx = R[0] * dx + R[1] * dy + R[2] * dz, ly = R[3] * dx + R[4] * dy + R[5] * dz; const l = Math.hypot(lx, ly) || 1;
  HP.x = lx / l * L * (t.st ? 0.3 : 0.09); HP.y = ly / l * L * (t.st ? 0.25 : 0.08); HP.z = r.range(-0.38, 0.38) * L; if (t.st) HP.z *= 0.5;
  return HP;
}
function pointDefense(w, s, u, q, W, dt) {
  if (q.cd > 0) return;
  if (!s.missiles.length && !s.craft.length && W.kind === 'inter') return;
  gM.query(u.x, u.y, u.z, W.range + u.len * 0.4, tmp2);
  let b = null, bd = 1e9;
  for (const m of tmp2) { if (m.dead || !isFoe(w, u.fac, m.fac)) continue; const d = (m.x - u.x) ** 2 + (m.y - u.y) ** 2 + (m.z - u.z) ** 2 - (m.tgt === u.id ? 3 : 0); if (d < bd) { bd = d; b = m; } }
  if (!b) for (const o of u.near) { if (!o.craft || o.dead) continue; const d = (o.x - u.x) ** 2 + (o.y - u.y) ** 2 + (o.z - u.z) ** 2; if (d < W.range * W.range && d < bd) { bd = d; b = o; } }
  if (!b && W.kind === 'pd') { // 近接した艦艇にも射撃
    for (const o of u.near) if (!o.craft && !o.dead && !o.disabled && o.len < 0.45 && inArc(u, q, W, o)) { b = o; break; }
    if (b) { q.cd = W.cd * 1.6; const h = surf(b, u, w.rng); const hit = w.rng.chance(W.acc); fx(w, s, { k: 'pd', u: u.id, q: q.i, x: b.x, y: b.y, z: b.z, hit }); if (hit) hurt(w, s, b, W.dmg * u.dmgT * 0.6, W, u, h); }
    return;
  }
  if (!b) return;
  q.cd = W.cd * w.rng.range(0.8, 1.2) / (0.4 + 0.6 * u.wep);
  const hit = w.rng.chance(W.acc * (b.craft ? CRAFT[b.k].evade * (b.ctl ? b.ctl.dodge : 1) : 1));
  fx(w, s, { k: W.kind === 'inter' ? 'inter' : 'pd', u: u.id, q: q.i, x: b.x, y: b.y, z: b.z, hit });
  if (hit && b.craft) hitCraft(w, s, b, W.dmg * u.dmgT, W.kind === 'inter'); else if (hit) { b.hp -= W.dmg * u.dmgT; if (b.hp <= 0 && !b.dead) { b.dead = true; fx(w, s, { k: 'pop', x: b.x, y: b.y, z: b.z, sz: 0.08 }); } }
}

function projStep(w, s, dt) {
  const A = s.proj; let n = 0;
  for (let i = 0; i < A.length; i++) {
    const p = A[i]; p.life -= dt; p.px = p.x; p.py = p.y; p.pz = p.z;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    // 線分と艦体の判定なので高速弾も貫通しない
    const r = Math.hypot(p.x - p.px, p.y - p.py, p.z - p.pz) / 2 + 1.4;
    let hit = null, hs = 2;
    if (s.hot) { gU.query((p.x + p.px) / 2, (p.y + p.py) / 2, (p.z + p.pz) / 2, r, tmp);
      for (const o of tmp) { if (o.dead || !isFoe(w, p.fac, o.fac)) continue; const h = segHit(p, o); if (h < hs) { hs = h; hit = o; } } }
    if (hit) {
      const x = p.px + (p.x - p.px) * hs, y = p.py + (p.y - p.py) * hs, z = p.pz + (p.z - p.pz) * hs, R = hit.R, dx = x - hit.x, dy = y - hit.y, dz = z - hit.z;
      HP.x = R[0] * dx + R[1] * dy + R[2] * dz; HP.y = R[3] * dx + R[4] * dy + R[5] * dz; HP.z = R[6] * dx + R[7] * dy + R[8] * dz;
      hurt(w, s, hit, p.dmg, WEAPONS[p.k], w.units.get(p.src) || p, HP); continue;
    }
    if (p.life > 0) A[n++] = p;
  }
  A.length = n;
}
// 線分 (px→x) と 艦軸カプセルの最近接。命中時は線分パラメータ、外れは 9
function segHit(p, o) {
  const L = o.len * (o.st ? 0.12 : 0.38), rad = o.len * (o.st ? 0.3 : 0.13) + 0.02, R = o.R;
  const ax = p.px - (o.x - R[6] * L), ay = p.py - (o.y - R[7] * L), az = p.pz - (o.z - R[8] * L);
  const ux = p.x - p.px, uy = p.y - p.py, uz = p.z - p.pz, vx = R[6] * 2 * L, vy = R[7] * 2 * L, vz = R[8] * 2 * L;
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * ax + vy * ay + vz * az, c = ux * ax + uy * ay + uz * az, b = ux * vx + uy * vy + uz * vz;
  const den = a * e - b * b; let sN = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0, tN = (b * sN + f) / e;
  if (tN < 0) { tN = 0; sN = Math.max(0, Math.min(1, -c / (a || 1))); } else if (tN > 1) { tN = 1; sN = Math.max(0, Math.min(1, (b - c) / (a || 1))); }
  const dx = ax + ux * sN - vx * tN, dy = ay + uy * sN - vy * tN, dz = az + uz * sN - vz * tN;
  if (dx * dx + dy * dy + dz * dz > rad * rad) return 9;
  return Math.max(0, sN - rad / Math.sqrt(a || 1) * 0.7);
}
function missileStep(w, s, dt) {
  const A = s.missiles; let n = 0;
  for (let i = 0; i < A.length; i++) {
    const m = A[i]; if (m.dead) continue;
    const W = m.W || (m.bomb ? BOMB : WEAPONS[m.k]); /* W・to・by: 操縦する戦闘機の誘導弾の性能・狙う艦載機・撃った機 (battle/flight.js) */ m.life -= dt; m.px = m.x; m.py = m.y; m.pz = m.z;
    let t = m.to && !m.to.dead ? m.to : w.units.get(m.tgt);
    if (!t || t.dead || t.disabled || !t.craft && t.sys !== s.id) { // 目標喪失時は近くの敵へ再捕捉
      t = null; if (s.hot && !m.re) { m.re = 1; gU.query(m.x, m.y, m.z, 5, tmp); for (const o of tmp) if (!o.dead && isFoe(w, m.fac, o.fac)) { t = o; m.tgt = o.id; m.re = 0; break; } }
    }
    const v = Math.hypot(m.vx, m.vy, m.vz) || 0.01; let dx = m.vx / v, dy = m.vy / v, dz = m.vz / v;
    if (t) {
      let gx = t.x - m.x, gy = t.y - m.y, gz = t.z - m.z; const d = Math.hypot(gx, gy, gz) || 0.01, tt = d / W.speed * 0.8;
      gx += t.vx * tt; gy += t.vy * tt; gz += t.vz * tt; const g = Math.hypot(gx, gy, gz) || 0.01; gx /= g; gy /= g; gz /= g;
      const wob = m.W ? 0 : Math.sin(s.ct * 5 + m.spin) * 0.12; gy += wob;
      const ang = Math.acos(Math.max(-1, Math.min(1, dx * gx + dy * gy + dz * gz))), k = Math.min(1, W.turnR * dt / Math.max(0.01, ang));
      dx += (gx - dx) * k; dy += (gy - dy) * k; dz += (gz - dz) * k; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    }
    const nv = Math.min(W.speed, v + W.accel * dt); m.vx = dx * nv; m.vy = dy * nv; m.vz = dz * nv;
    m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
    if (t && t.craft) { if (passBy(m, t) < W.fuse) { if (hitCraft(w, s, t, m.dmg, true)) m.by.kills++; else fx(w, s, { k: 'pop', x: m.x, y: m.y, z: m.z, sz: 0.1 }); continue; } }
    else if (t && segHit(m, t) < 2) {
      const R = t.R, ex = m.x - t.x, ey = m.y - t.y, ez = m.z - t.z; HP.x = R[0] * ex + R[1] * ey + R[2] * ez; HP.y = R[3] * ex + R[4] * ey + R[5] * ez; HP.z = R[6] * ex + R[7] * ey + R[8] * ez;
      hurt(w, s, t, m.dmg, W, w.units.get(m.src) || m, HP); if (t.dead && m.by) m.by.kills++; continue;
    }
    if (m.life > 0) A[n++] = m; else fx(w, s, { k: 'pop', x: m.x, y: m.y, z: m.z, sz: 0.05 });
  }
  A.length = n;
}
// 線分 (px→x) を通った弾と、艦載機との最も近い距離
function passBy(m, t) { const ux = m.x - m.px, uy = m.y - m.py, uz = m.z - m.pz, ax = t.x - m.px, ay = t.y - m.py, az = t.z - m.pz, k = Math.max(0, Math.min(1, (ax * ux + ay * uy + az * uz) / (ux * ux + uy * uy + uz * uz || 1))); return Math.hypot(ax - ux * k, ay - uy * k, az - uz * k); }
const BOMB = { ...WEAPONS.torp, speed: 5, turnR: 2, life: 2.5, size: 1.6 };

// ---- 損傷 --------------------------------------------------------------
export function hurt(w, s, u, dmg, W, src, h) {
  if (u.dead || u.disabled) return;
  if (s.nebula >= 0) dmg *= 0.92;
  u.lastHit = w.time; s.lastHit = w.time; let part = 0;
  const fl = u.fleet && w.fleets.get(u.fleet); if (fl) fl.hitT = w.time;
  if (u.sh > 0) {
    const d = dmg * W.vs[0];
    if (u.sh >= d) { u.sh -= d; dmg = 0; } else { dmg *= 1 - u.sh / d; u.sh = 0; }
    part = 1;
  }
  if (dmg > 0) {
    part = 2;
    if (u.arm > 0) {
      const eff = Math.max(dmg * 0.2, dmg - u.flat) * W.vs[1];
      if (u.arm >= eff) { u.arm -= eff; dmg = Math.max(0, dmg - u.flat) * 0.12; } else { dmg *= 1 - u.arm / eff; u.arm = 0; }
    }
    if (dmg > 0) {
      const d = dmg * W.vs[2]; u.hull -= d;
      if (u.hull < u.hullMax * 0.75) part = 3;
      const p = d / u.hullMax;
      if (w.rng.chance(p * 3)) u.eng = Math.max(0.05, u.eng - w.rng.range(0.1, 0.35));
      if (w.rng.chance(p * 3)) u.wep = Math.max(0.1, u.wep - w.rng.range(0.1, 0.3));
    }
  }
  fx(w, s, { k: 'hit', u: u.id, x: h.x, y: h.y, z: h.z, part, sz: W.size, w: W.kind, wx: src ? src.x : 0, wy: src ? src.y : 0, wz: src ? src.z : 0 });
  if (u.hull <= 0) {
    if (u.st && u.cls !== 'defense') { u.hull = 1; u.disabled = true; u.sh = 0; u.arm = 0; fx(w, s, { k: 'disable', u: u.id, x: u.x, y: u.y, z: u.z, len: u.len }); w.onDisabled(s, u, src); }
    else destroy(w, s, u, src);
  }
}
export function destroy(w, s, u, src) {
  u.dead = true; w.units.delete(u.id);
  const D = DEF(u.cls), big = u.len > 0.9 ? 4 : u.len > 0.5 ? 3 : u.len > 0.33 ? 2 : 1, val = (D.cost.alloys || 0) * 0.28 + (D.cost.minerals || 0) * 0.1;
  const r = w.rng, wr = { id: w.nextId++, x: u.x, y: u.y, z: u.z, x0: u.x, y0: u.y, z0: u.z, vx: Math.max(-0.12, Math.min(0.12, u.vx * 0.12)) * s.pace, vy: u.vy * 0.08 * s.pace, vz: Math.max(-0.12, Math.min(0.12, u.vz * 0.12)) * s.pace, t: w.time, pace: s.pace, cls: u.cls, fac: u.fac, st: u.st, len: u.len, val, tier: u.tier, pieces: [], q: [u.qx, u.qy, u.qz, u.qw] };
  for (let i = 0; i < big; i++) wr.pieces.push({ vx: r.gauss() * 0.13, vy: r.gauss() * 0.1, vz: (i / Math.max(1, big - 1) - 0.5) * 0.24 + r.gauss() * 0.04, ax: r.gauss(), ay: r.gauss(), az: r.gauss(), w: r.range(0.05, 0.28) });
  s.wrecks.push(wr); if (s.wrecks.length > (w.wreckMax || 40)) s.wrecks.shift();
  fx(w, s, { k: 'die', u: u.id, wr: wr.id, x: u.x, y: u.y, z: u.z, vx: u.vx, vy: u.vy, vz: u.vz, len: u.len, st: u.st, cls: u.cls });
  w.onDestroyed(s, u, src);
}

// ---- 艦載機の発艦・攻撃・帰艦 (空母・ドレッドノート・戦艦・巡洋艦) -----------------------------------
const leaving = fl => !!fl && (fl.retreat || fl.order?.k === 'flee'); // 退却・敗走する艦隊は発艦させず、出ている機を呼び戻す
function launch(w, s, u, dt) {
  const g = u.wing; g.rel -= dt;
  for (let i = g.back.length - 1; i >= 0; i--) { g.back[i].t -= dt; if (g.back[i].t <= 0) { g[g.back[i].k]++; g.back.splice(i, 1); } }
  if (!s.hot || g.rel > 0 || u.disabled || leaving(w.fleets.get(u.fleet))) return;
  const t = w.units.get(u.tgt); if (!t || t.dead || t.sys !== s.id) return;
  if (Math.hypot(t.x - u.x, t.y - u.y, t.z - u.z) > 26) return;
  const k = g.fighter > 0 && (g.fighter >= g.bomber) ? 'fighter' : g.bomber > 0 ? 'bomber' : g.fighter > 0 ? 'fighter' : null;
  if (!k) return;
  g[k]--; g.rel = Math.min(0.45, 6 / (SHIPS[u.cls].wing[0] + SHIPS[u.cls].wing[1])); /* 搭載数の多い艦ほど続けざまに出し、全機が 6 秒ほどで出払う */ const C = CRAFT[k], R = u.R, sd = (g.fighter + g.bomber) & 1 ? 1 : -1;
  s.craft.push({ craft: true, id: w.nextId++, k, fac: u.fac, home: u.id, x: u.x + R[0] * sd * u.len * 0.13, y: u.y + R[1] * sd * u.len * 0.13, z: u.z + R[2] * sd * u.len * 0.13, px: u.x, py: u.y, pz: u.z, vx: u.vx + R[6] * 1.5 + R[0] * sd * 0.6, vy: u.vy + R[7] * 1.5, vz: u.vz + R[8] * 1.5 + R[2] * sd * 0.6, hp: C.hp * u.dmgT, sh: (C.sh || 0) * u.dmgT, shMax: (C.sh || 0) * u.dmgT, hitT: -9, len: C.len, ammo: C.ammo, cd: w.rng.range(0, 0.5), tgt: 0, st: 0, t: 1.6, seed: w.rng.range(0, 6.28), slot: (g.fighter + g.bomber) % 6, dead: false, dm: u.dmgT, scan: 0 });
  const c = s.craft[s.craft.length - 1]; fx(w, s, { k: 'sortie', x: c.x, y: c.y, z: c.z, vx: c.vx, vy: c.vy, vz: c.vz });
}
const SEEK_BIG = [[gU, 15]], SEEK = [...SEEK_BIG, [gC, 8]]; // 艦載機が目標を探す範囲。爆撃機は艦だけを狙う
function lostCraft(w, c) { const h = w.units.get(c.home); if (h && h.wing) h.wing.back.push({ k: c.k, t: 45 }); } // 補充には時間がかかる
// 艦載機への命中: シールド、機体の順に削る。落としたら true。hard: 強い一撃なので、空走せずにその場で爆発する (演出だけの違い)
const REST = 3, REGEN = 0.35; // 撃たれなくなってから戻り始めるまでの秒数と、1 秒に戻る割合
export function hitCraft(w, s, c, dmg, hard) {
  if (c.dead) return false; if (c.ctl) dmg *= c.ctl.tough; c.hitT = s.ct;
  if (c.sh > 0) { const d = Math.min(c.sh, dmg); c.sh -= d; dmg -= d; fx(w, s, { k: 'csh', c }); }
  if (dmg <= 0) return false; c.hp -= dmg; if (c.hp > 0) return false; downCraft(w, s, c, hard); return true;
}
export function downCraft(w, s, c, hard) { c.dead = true; c.hp = Math.min(0, c.hp); c.hard = !!hard; lostCraft(w, c); fx(w, s, { k: 'down', c }); }
function craftStep(w, s, dt) {
  const A = s.craft; let n = 0;
  for (let i = 0; i < A.length; i++) {
    const c = A[i]; if (c.dead) continue;
    const C = CRAFT[c.k]; c.px = c.x; c.py = c.y; c.pz = c.z; c.t -= dt; c.cd -= dt; c.scan -= dt;
    if (c.sh < c.shMax && s.ct - c.hitT > REST) c.sh = Math.min(c.shMax, c.sh + c.shMax * REGEN * dt);
    if (c.ctl) { c.ctl.step(w, s, c, dt); if (!c.dead) A[n++] = c; continue; } // プレイヤーが操縦している機 (battle/flight.js)
    const home = w.units.get(c.home), homeOk = home && !home.dead && home.sys === s.id;
    if (!homeOk) { c.orphan = (c.orphan || 0) + dt; if (c.orphan > 14 || !s.hot) { c.dead = true; lostCraft(w, c); /* 母艦が星系を離れただけなら、あとで補充される */ fx(w, s, { k: 'pop', x: c.x, y: c.y, z: c.z, sz: 0.06 }); continue; } }
    if (c.scan <= 0 && s.hot && c.st !== 2) { // 目標選択
      c.scan = 1.2; let b = null, bs = -1;
      for (const [G, r] of c.k === 'fighter' ? SEEK : SEEK_BIG) for (const o of G.query(c.x, c.y, c.z, r, tmp)) {
        if (o.dead || !isFoe(w, c.fac, o.fac)) continue; const d = Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z);
        const pr = c.k === 'fighter' ? (o.craft ? (o.k === 'bomber' ? 3 : 2) : o.len < 0.45 ? 1 : 0.6) : o.craft ? 0 : Math.min(3, 0.4 + o.len * 1.6);
        const sc = pr / (1 + d / 6); if (sc > bs) { bs = sc; b = o; }
      }
      if (!b && homeOk) { const o = w.units.get(home.tgt); if (o && !o.dead && o.sys === s.id) b = o; } // 近くに敵がいなければ、母艦の目標へ向かう
      c.to = b; if (!b && c.t < 0 || homeOk && leaving(w.fleets.get(home.fleet))) c.st = 2;
    }
    let t = c.to; if (t && (t.dead || t.disabled || (!t.craft && t.sys !== s.id))) t = c.to = null;
    if (c.ammo <= 0 || !s.hot) c.st = 2;
    let gx = c.vx, gy = c.vy, gz = c.vz, v = C.speed;
    if (c.st === 2 && homeOk) { // 帰艦
      gx = home.x - c.x; gy = home.y - c.y; gz = home.z - c.z; const d = Math.hypot(gx, gy, gz);
      if (d < home.len * 0.35 + 0.1) { c.dead = true; /* 追っていた敵機が、もういない機を撃ち続けないように */ home.wing.back.push({ k: c.k, t: 9 }); continue; }
      if (d < 1.5) v = Math.max(1.2, v * 0.5);
    } else if (t && c.t < 0) {
      gx = t.x - c.x; gy = t.y - c.y; gz = t.z - c.z; const d = Math.hypot(gx, gy, gz) || 0.01;
      if (c.st === 0) { // 編隊を組んで接近
        if (c.k === 'fighter' && !t.craft && d < C.range + 2.5) v *= 0.5; // 艦を撃つ間は速度を落とし、一度の接近で続けて撃つ
        gx += Math.cos(c.slot * 1.05) * Math.min(1, d * 0.12); gy += Math.sin(c.slot * 2.1) * Math.min(0.6, d * 0.08);
        const fd = (gx * c.vx + gy * c.vy + gz * c.vz) / (d * (Math.hypot(c.vx, c.vy, c.vz) || 1));
        if (d < C.range + (t.len || 0) * 0.4 && fd > 0.8 && c.cd <= 0) {
          c.cd = C.cd; c.ammo--;
          if (c.k === 'fighter') {
            fx(w, s, { k: 'cgun', x: c.x, y: c.y, z: c.z, tx: t.x, ty: t.y, tz: t.z });
            if (w.rng.chance(0.55)) { if (t.craft) { if (!t.ctl || w.rng.chance(t.ctl.dodge)) hitCraft(w, s, t, C.dmg * c.dm); } else { const h = surf(t, c, w.rng); hurt(w, s, t, C.dmg * c.dm, GUN, home || c, h); } }
          } else {
            s.missiles.push({ k: 'torp', bomb: 1, x: c.x, y: c.y, z: c.z, px: c.x, py: c.y, pz: c.z, vx: c.vx, vy: c.vy, vz: c.vz, life: 2.5, hp: 2.5, dmg: C.dmg * c.dm, src: c.home, fac: c.fac, tgt: t.id, id: w.nextId++, dead: false, spin: 0, len: 0.07 });
            fx(w, s, { k: 'claunch', x: c.x, y: c.y, z: c.z });
          }
        }
        if (d < 0.5 + (t.len || 0) * 0.55) { c.st = 1; c.br = (c.k === 'fighter' ? 0.7 : 1.1) + w.rng.next(); c.bx = w.rng.gauss(); c.by = w.rng.gauss(); c.bz = w.rng.gauss(); }
      } else { c.br -= dt; gx = c.vx + c.bx * 3 - gx / d * 2; gy = c.vy * 0.5 + c.by * 2 - gy / d * 2; gz = c.vz + c.bz * 3 - gz / d * 2; if (c.br <= 0) c.st = 0; }
    }
    if ((w.tick + c.id) % 2 === 0 || c.ax === undefined) { avoid2(s, c); c.ax = AV[0]; c.ay = AV[1]; c.az = AV[2]; } // 機数が多いので 2 刻みに 1 回だけ調べ直す
    const g = Math.hypot(gx, gy, gz) || 1, k = Math.min(1, C.acc * dt / C.speed);
    c.vx += (gx / g * v - c.vx) * k + c.ax * dt * 6; c.vy += (gy / g * v - c.vy) * k + c.ay * dt * 6; c.vz += (gz / g * v - c.vz) * k + c.az * dt * 6;
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    A[n++] = c;
  }
  A.length = n;
}
const NEAR = [[gU, 1.3], [gC, 0.2]];
function avoid2(s, c) { // 大型艦と天体への衝突回避
  AV[0] = AV[1] = AV[2] = 0;
  if (s.hot) for (const [G, q] of NEAR) for (const o of G.query(c.x, c.y, c.z, q, tmp2)) { if (o === c || o.dead) continue; const dx = c.x - o.x, dy = c.y - o.y, dz = c.z - o.z, d = Math.hypot(dx, dy, dz) || 0.01, r = o.craft ? 0.2 : o.len * 0.42; if (d < r) { const f = (r - d) / r; AV[0] += dx / d * f; AV[1] += dy / d * f; AV[2] += dz / d * f; } }
  const pl = s.pp; for (let i = 0; i < pl.length; i++) { const r = s.planets[i].r * 1.1, dx = c.x - pl[i].x, dy = c.y - pl[i].y, dz = c.z - pl[i].z, d = Math.hypot(dx, dy, dz); if (d < r + 0.6) { AV[0] += dx / d * 2; AV[1] += dy / d * 2; AV[2] += dz / d * 2; } }
}
export { rangePower, basis, segHit };
