// 自動観戦カメラ: 出来事に重要度を与え、銀河・星系・戦術の視点を切り替える
import { LU, STATIONS } from './sim/data.js';
const rnd = (a, b) => a + (b - a) * Math.random(), cl = (v, a, b) => Math.max(a, Math.min(b, v));
export class Director {
  constructor(app) { this.app = app; this.reset(); }
  reset() { this.seen = 0; this.t = 0; this.dur = 0; this.shot = null; this.lastSys = new Map(); this.queue = []; this.run = 0; this.warm = 0; }
  get w() { return this.app.w; } get v() { return this.app.view; }
  sees(sid) { return this.w.factions[this.w.player].intel[sid]?.vis; }
  start() { this.t = 99; this.dur = 0; this.shot = null; }
  update(dt) {
    const w = this.w, me = w.player; this.t += dt;
    for (const e of w.events) { if (e.n <= this.seen) continue; this.seen = e.n; if (e.sys < 0) continue; const mine = e.facs.includes(me); if (!mine && !this.sees(e.sys)) continue; let v = e.imp + (mine ? 1.2 : 0); if (['tech', 'discover', 'supply', 'diplo', 'offer', 'wipe', 'battleEnd', 'stlost'].includes(e.type)) v *= 0.3; if (e.type === 'ship' && e.imp < 3) v *= 0.6; this.queue.push({ v, t: w.time, real: performance.now() / 1000, e }); }
    const now = performance.now() / 1000; if (this.queue.length > 40) this.queue.splice(0, 20); this.queue = this.queue.filter(q => now - q.real < 14);
    const b = this.bestBattle(), s = this.shot; if (s && s.fit && !this.v.rig.fl) { const g = this.v.rig.g; g.dist += (s.fit() - g.dist) * Math.min(1, dt * 0.6); } let cut = this.t > this.dur; if (s && s.kind === 'battle' && (!w.battles.has(s.b) || this.lost(s))) { if (this.t > 3.2) cut = true; } if (s && s.kind !== 'battle' && b && b.v > 5 && this.t > 3.5 && !(s.kind === 'event' && s.v > b.v)) cut = true; if (s && s.unit && !w.units.has(s.unit) && this.t > 2.4) cut = true;
    if (cut && !this.v.rig.fl) this.next(b); this.speed();
  }
  lost(s) { const w = this.w, S = w.systems[s.sys]; if (!S.battle) return true; if (!s.unit) return false; const u = w.units.get(s.unit); if (!u || u.sys !== s.sys) return true; return !S.units.some(z => !z.dead && z.armed && !z.disabled && w.war[z.fac * 16 + u.fac] && Math.hypot(z.x - u.x, z.z - u.z) < 16); }
  bestBattle() { const w = this.w; let r = null; const now = performance.now() / 1000; for (const b of w.battles.values()) { const S = w.systems[b.sys]; if (!this.sees(b.sys) && !(S.pow[w.player] > 0)) continue; const pow = b.pow || S.pow, mine = pow[w.player] > 0, sides = Array.from(pow).filter(x => x > 0).sort((a, c) => c - a), bal = sides.length > 1 ? sides[1] / sides[0] : 0; let v = 3 + Math.log2(1 + (b.size || 0) / 60) * 1.4 + (mine ? 2 : 0) + bal * 2 + (w.time - b.big < 6 ? 1.5 : 0); const L = this.lastSys.get(b.sys); if (L) v -= Math.max(0, 5 - (now - L) * 0.16); if (this.shot?.kind === 'battle' && this.shot.b === b.id) v += this.shot.n < 7 ? 2.5 : -2.5; if (!r || v > r.v) r = { v, b, S }; } return r; }
  next(b) {
    const w = this.w, me = w.player, prev = this.shot, now = performance.now() / 1000; if (prev && prev.sys >= 0) this.lastSys.set(prev.sys, now); this.t = 0; const stay = prev && prev.kind === 'battle' && w.battles.has(prev.b);
    // 戦闘直後や接近が続いた後は銀河全体の情勢を見せる
    const after = prev && prev.kind === 'battle' && !w.battles.has(prev.b); if (this.run >= (stay ? 9 : 5) || (after && !(b && b.v > 7)) || !prev) return this.galaxy(prev);
    let q = null; for (const x of this.queue) { let v = x.v - (now - x.real) * 0.12; const L = this.lastSys.get(x.e.sys); if (L && now - L < 25) v -= 1.6; if (!q || v > q.k) { q = x; q.k = v; } }
    if (b && (!q || b.v >= q.k)) return this.battle(b, prev); if (q && q.k > 2.6) { this.queue = this.queue.filter(x => x !== q); if (this.event(q)) return; }
    const r = Math.random(); if (prev.kind !== 'galaxy') return this.galaxy(prev); if (r < 0.42 && this.travel()) return; if (r < 0.75 && this.home()) return; if (this.survey()) return; this.home() || this.galaxy(prev);
  }
  set(kind, o, dur) { this.shot = { kind, sys: -1, ...o }; this.dur = dur; this.t = 0; this.run = kind === 'galaxy' ? 0 : this.run + 1; }
  sunYaw(x, z, k) { return Math.atan2(-x, -z) + k; }
  galaxy(prev) {
    const w = this.w, f = w.factions[w.player], rig = this.v.rig; let cx = 0, cz = 0, n = 0, R = 0; const near = Math.random() < 0.62; for (const id of f.systems) { const s = w.systems[id]; cx += s.x; cz += s.z; n++; } if (n) { cx /= n; cz /= n; for (const id of f.systems) R = Math.max(R, Math.hypot(w.systems[id].x - cx, w.systems[id].z - cz)); } if (prev && prev.sys >= 0 && near) { const s = w.systems[prev.sys]; cx = cx * 0.5 + s.x * 0.5; cz = cz * 0.5 + s.z * 0.5; } if (!near) { cx *= 0.3; cz *= 0.3; }
    const d = near ? Math.max(15000, Math.min(34000, (R + 150) * LU * 3.1)) : rnd(42000, 54000); const P = { x: cx * LU, y: 0, z: cz * LU }; rig.fly(() => P, d, rig.yaw + rnd(-0.5, 0.5), rnd(0.75, 1.1)); rig.drift = rnd(0.012, 0.03) * (Math.random() < 0.5 ? 1 : -1); this.set('galaxy', {}, prev ? rnd(9.5, 13) : 5.5);
  }
  // 撃ち合いの中心と広がり。両陣営の重心の中間を追うので、数の多い側だけに寄らず敵味方が画面に入る
  arena(S, u) {
    const w = this.w, v = this.v, c = v.unitPos(u, {}), q = {}, foe = (a, b) => w.war[a.fac * 16 + b.fac]; let L = [], r = 6, tm = 0, last = 0;
    const scan = () => { const A = S.units.filter(z => !z.dead && !z.disabled && z.armed && z.delay <= 0); L = A.filter(z => { v.unitPos(z, q); return Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < 18 && A.some(o => foe(z, o) && Math.hypot(o.x - z.x, o.y - z.y, o.z - z.z) < 18); }); };
    const at = () => {
      const now = performance.now() / 1000, dt = last ? Math.min(0.1, now - last) : 9; if (last && now === last) return c; last = now; if (now > tm) { tm = now + 0.5; scan(); }
      const sides = new Map(); for (const z of L) { if (z.dead || z.sys !== S.id) continue; v.unitPos(z, q); const k = sides.get(z.fac) || { x: 0, y: 0, z: 0, n: 0 }; k.x += q.x; k.y += q.y; k.z += q.z; k.n++; sides.set(z.fac, k); } if (!sides.size) return c;
      let x = 0, y = 0, z = 0; for (const k of sides.values()) { x += k.x / k.n; y += k.y / k.n; z += k.z / k.n; } const n = sides.size, e = Math.min(1, dt * 0.8); c.x += (x / n - c.x) * e; c.y += (y / n - c.y) * e; c.z += (z / n - c.z) * e;
      const D = []; for (const o of L) if (!o.dead && o.sys === S.id) { v.unitPos(o, q); D.push(Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z)); } D.sort((a, b) => a - b); if (D.length) r += (D[Math.floor((D.length - 1) * 0.8)] - r) * e; return c;
    };
    at(); return { at, dist: () => cl(r * 2 + 1.6, 5.5, 20) };
  }
  battle(q, prev) {
    const w = this.w, S = q.S, v = this.v, rig = v.rig, same = prev && prev.kind === 'battle' && prev.b === q.b.id, n = same ? prev.n + 1 : 0; const us = S.units.filter(u => !u.dead && !u.disabled && u.armed && u.delay <= 0), foes = new Map(); const foe = u => { let b = null, bd = 99; for (const z of us) if (w.war[z.fac * 16 + u.fac]) { const d = Math.hypot(z.x - u.x, z.y - u.y, z.z - u.z); if (d < bd) { bd = d; b = z; } } foes.set(u, { b, bd }); return bd; }; const pool = us.filter(u => foe(u) < 18 && (!u.st || w.time - u.lastHit < 8)); if (!pool.length) { this.lastSys.set(S.id, performance.now() / 1000); return this.galaxy(prev); }
    const score = u => u.len * 3 + (w.time - u.lastHit < 4 ? 1 : 0) + (u.fac === w.player ? 0.7 : 0) + (u.st ? -5 : 0) + Math.random() * 1.2 - (prev && prev.unit === u.id ? 2.5 : 0) + Math.max(0, 6 - foes.get(u).bd) * 0.7 + Math.min(3, pool.filter(z => z !== u && Math.hypot(z.x - u.x, z.z - u.z) < 4).length * 0.3); let u = null, bs = -99; for (const z of pool) { const k = score(z); if (k > bs) { bs = k; u = z; } }
    // 全景 → 艦尾越し → 全景 → 舷側 の順に繰り返し、寄った後は必ず全体の位置関係へ戻す
    const e = foes.get(u).b || u, id = u.id, ang = Math.atan2(e.x - u.x, e.z - u.z), mode = n % 4, wide = mode % 2 === 0; let D, yaw, pt, get, fit = null;
    if (wide) { const A = this.arena(S, u); get = A.at; fit = A.dist; D = fit(); pt = rnd(0.42, 0.62); }
    else { const last = v.unitPos(u, {}); get = () => { const z = w.units.get(id); return z && z.sys === S.id ? v.unitPos(z, last) : last; }; D = u.len * (mode === 1 ? 3.6 : 3) + 1.1; pt = mode === 1 ? rnd(0.2, 0.34) : rnd(0.12, 0.3); }
    // 両軍を左右に見る向き。撮影中は同じ側に留まり、敵味方の左右が入れ替わらないようにする
    const near = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), ref = same ? rig.yaw : this.sunYaw(u.x, u.z, 0), sd = near(ang + 1.45, ref) < near(ang - 1.45, ref) ? 1 : -1; yaw = mode === 1 ? ang + Math.PI - sd * rnd(0.35, 0.6) : ang + sd * rnd(1.25, 1.6);
    rig.fly(get, D, yaw, pt, same ? rnd(2.6, 3.2) : undefined); rig.drift = rnd(0.012, 0.03) * (Math.random() < 0.5 ? 1 : -1); this.set('battle', { sys: S.id, b: q.b.id, n, unit: wide ? 0 : id, fit, v: q.v }, wide ? rnd(12, 15) + (same ? 0 : 3) : rnd(8, 10));
  }
  event(q) {
    const w = this.w, e = q.e, S = w.systems[e.sys], v = this.v, rig = v.rig; if (e.type === 'battle' || e.type === 'siege' || e.type === 'invade') { if (S.battle && this.sees(S.id)) { this.battle({ S, b: S.battle, v: q.v }, this.shot); return true; } }
    const st = e.type === 'outpost' ? 'outpost' : e.type === 'mega' || e.type === 'station' ? null : ''; if (e.type === 'colony' || e.type === 'invade') { const p = S.planets.find(p => p.colony && e.text.includes(p.name)) || S.planets.find(p => p.colony); if (p) { this.planet(S, p, 'event', q.v); return true; } }
    if (e.type === 'ship') { const fl = w.fleets.get(e.fleet), u = fl && w.units.get(fl.ids[fl.ids.length - 1]); if (u && u.sys === S.id) { this.unit(u, 'event', q.v, 8); return true; } return false; }
    if (e.type === 'outpost' || e.type === 'station' || e.type === 'mega') { const c = S.units.filter(u => u.st && (st === null ? e.text.includes(STATIONS[u.cls].jp) : u.cls === 'outpost')); const u = c[c.length - 1]; if (u) { this.unit(u, 'event', q.v, e.type === 'mega' ? 11 : 7.5); return true; } }
    if (['capture', 'siege', 'capital', 'fall', 'war', 'peace', 'annex'].includes(e.type)) { const P = v.sysPos(S.id, {}); rig.fly(() => P, rnd(9000, 13000), rig.yaw + 0.4, 0.85); rig.drift = 0.03; this.set('event', { sys: S.id, v: q.v }, 8); return true; }
    this.system(S, 'event', q.v); return true;
  }
  system(S, kind, v, dur = 9) { const P = this.v.sysPos(S.id, {}), rig = this.v.rig; rig.fly(() => P, Math.min(420, 150 + S.starR * 9), rig.yaw + rnd(-0.8, 0.8), rnd(0.35, 0.6)); rig.drift = 0.03; this.set(kind, { sys: S.id, v }, dur); }
  planet(S, p, kind, v, dur = 9) { const w = this.w, T = this.v, O = {}, get = () => { w.planetPos(p, T.vt, O); return { x: S.x * LU + O.x, y: S.y * LU + O.y, z: S.z * LU + O.z }; }; get(); T.rig.fly(get, p.r * rnd(4.2, 6), this.sunYaw(O.x, O.z, rnd(0.9, 1.9) * (Math.random() < 0.5 ? 1 : -1)), rnd(0.12, 0.4)); T.rig.drift = rnd(0.02, 0.04); this.set(kind, { sys: S.id, v }, dur); }
  unit(u, kind, v, dur) { const w = this.w, V = this.v, id = u.id, last = V.unitPos(u, {}), get = () => { const z = w.units.get(id); return z && z.sys >= 0 && !z.dead ? V.unitPos(z, last) : last; }; V.rig.fly(get, u.len * rnd(2.8, 4.2) + 0.5, this.sunYaw(u.x, u.z, rnd(0.6, 1.5) * (Math.random() < 0.5 ? 1 : -1)), rnd(0.15, 0.42)); V.rig.drift = rnd(0.03, 0.06) * (Math.random() < 0.5 ? 1 : -1); this.set(kind, { sys: u.sys, unit: id, v }, dur); }
  travel() { const w = this.w, c = [...w.fleets.values()].filter(f => f.fac === w.player && f.transit && f.transit.d / f.transit.len < 0.45); if (!c.length) return false; c.sort((a, b) => (b.mil ? b.ids.length : 0) - (a.mil ? a.ids.length : 0)); const fl = c[0], V = this.v, id = fl.id, last = V.fleetPos(fl, {}), T = fl.transit, A = w.systems[T.a], B = w.systems[T.b], a = Math.atan2(B.x - A.x, B.z - A.z); const get = () => { const f = w.fleets.get(id); return f && f.transit ? V.fleetPos(f, last) : last; }; const u = w.units.get(fl.flag), L = u ? u.len : 0.5; V.rig.fly(get, L * 3 + 1.6 + Math.sqrt(fl.ids.length) * 0.7, a + rnd(0.5, 1.1) * (Math.random() < 0.5 ? 1 : -1), rnd(0.15, 0.35)); V.rig.drift = 0.05; this.set('travel', { fleet: id }, 7); return true; }
  home() { const w = this.w, f = w.factions[w.player], c = f.systems.map(i => w.systems[i]); if (!c.length) return false; const S = c[Math.floor(Math.random() * c.length)], r = Math.random(), cap = w.systems[f.capital]; const yd = c.find(s => s.yard && s.yard.some(q => q.p > 0.15 && q.p < 0.8)); if (r < 0.4 && yd) { const u = yd.units.find(u => u.id === yd.yard.find(q => q.p > 0.1)?.y) || yd.units.find(u => u.cls === 'shipyard'); if (u) { this.unit(u, 'home', 2, 8); return true; } } const pl = S.planets.filter(p => p.colony || p.ring || p.type !== 'barren'); if (r < 0.75 && pl.length) { this.planet(S, pl[Math.floor(Math.random() * pl.length)], 'home', 2, 8); return true; } this.system(Math.random() < 0.5 && cap ? cap : S, 'home', 2, 8); return true; }
  survey() { const w = this.w, c = [...w.fleets.values()].filter(f => f.fac === w.player && f.sys >= 0 && (f.kind === 'science' || f.kind === 'builder') && f.orders.length && f.state !== 'idle'); if (!c.length) return false; const u = w.units.get(c[Math.floor(Math.random() * c.length)].ids[0]); if (!u) return false; this.unit(u, 'survey', 2, 7.5); return true; }
  // 自動操作中の時間速度: 会戦は等速、銀河の情勢は加速
  speed() { const rig = this.v.rig, m = rig.mode; let s = m === 'galaxy' ? 4 : m === 'system' ? 2 : 1; const k = this.shot; if (k && k.kind === 'battle') s = 1; else if (k && m === 'tactical') s = 1; if (this.w.battles.size && m === 'galaxy') s = 2; if (this.w.time < 45) s = Math.min(s, 2); this.app.speed = s; }
}
