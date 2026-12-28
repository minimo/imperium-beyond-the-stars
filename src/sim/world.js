// 銀河世界の状態と固定刻み更新。DOM/描画には依存しない。
import { RNG, hashStr } from './rng.js';
import { SHIPS, STATIONS, DEF, TECHS, TECH, STARS, DT, LU, START_YEAR, TREATY, FORMATIONS } from './data.js';
import { genGalaxy, planetPos } from './galaxy.js';
import { makeUnit, fitWing, stationPos, rangePower, basis } from './units.js';
import { systemStep, fx, destroy } from './combat.js';
import { makeFleet, removeFleet, fleetStep, reform, setOrders, unitsOf, fleetPower, findPath, canEnter, globalPos, mergeInto, splitFleet, safeNeighbor } from './fleet.js';
import { econTick, moduleInit } from './economy.js';
import { diploTick, initDiplo, declareWar, propose, setTreaty, accept } from './diplomacy.js';
import { aiTick, aiInit, researchOptions } from './ai.js';

const P = { x: 0, y: 0, z: 0 };
export class World {
  constructor(seed) {
    this.seed = seed; this.rng = new RNG(seed); this.time = 0; this.tick = 0; this.nextId = 1; this.namePtr = 0;
    this.units = new Map(); this.fleets = new Map(); this.events = []; this.evNo = 0; this.fx = []; this.fxSys = -1;
    this.war = new Uint8Array(256); this.battles = new Map(); this.wars = []; this.stat = { jumps: 0, built: 0, killed: 0, captures: 0, colonies: 0, battles: 0 };
    this.over = null; this.continued = false; this.history = []; this.player = 0; this.playerAuto = true; this.planetPos = planetPos; this.lastError = null; this.terrVer = 1; this.histStep = 5;
    genGalaxy(this); this.setup();
  }
  get date() { const m = this.time / 10; return { y: START_YEAR + Math.floor(m / 12), m: 1 + Math.floor(m % 12) }; }
  setup() {
    const n = this.systems.length;
    for (const f of this.factions) {
      Object.assign(f, {
        res: { energy: 260, minerals: 380, alloys: 220, food: 220, research: 0 }, rate: { energy: 0, minerals: 0, alloys: 0, food: 0, research: 0 }, gain: { energy: 0, minerals: 0, alloys: 0, food: 0, research: 0 }, gainAvg: { energy: 0, minerals: 0, alloys: 0, food: 0, research: 0 },
        tier: { w: 0, a: 0, s: 0, e: 0 }, techs: {}, unlock: {}, research: null, resQueue: [], mod: {}, alive: true, pop: 0, power: 0, fleetNo: 0, systems: [], short: { energy: 0, food: 0 }, supplyMap: null, trade: 0, tradeIncome: 0, capUsed: 0, capMax: 10,
        intel: Array.from({ length: n }, () => ({ level: 0, t: -999, foe: 0, stp: 0, owner: -1, vis: false })), stats: { built: 0, kills: 0, lost: 0, captured: 0, lostSys: 0, max: 0, colonies: 0, tech: 0, wars: 0, killTon: 0 },
      });
      moduleInit(f); aiInit(this, f);
    }
    initDiplo(this);
    for (const f of this.factions) if (!f.pirate) this.setupNation(f);
    this.setupPirates();
    for (const s of this.systems) this.powers(s);
    this.refreshSystems();
    for (const f of this.factions) econTick(this, f, 0);
    this.visibility(); this.supplyAll();
  }
  setupNation(f) {
    const r = this.rng, h = this.systems[f.capital], p = h.planets[h.homePlanet];
    h.owner = f.id; f.intel[h.id].level = 2; for (const q of h.lanes) { f.intel[q].level = 2; for (const z of this.systems[q].lanes) if (r.chance(0.45)) f.intel[z].level = 2; }
    p.colony = { fac: f.id, pop: 20, dev: 0.5, unrest: 0, since: 0 };
    this.addStation(h, 'outpost', -1); this.addStation(h, 'shipyard', 1); this.addStation(h, 'mining', -1); this.addStation(h, 'solar', -1); this.addStation(h, 'farm', 1); this.addStation(h, 'factory', 1); this.addStation(h, 'lab', 1); this.addStation(h, 'defense', 1);
    if (f.arch.key === 'federation') this.addStation(h, 'trade', 1);
    if (f.arch.key === 'commune') this.addStation(h, 'defense', 2);
    const extra = f.arch.key === 'hegemony' ? 2 : r.chance(0.5) ? 1 : 0;
    let e = Math.min(extra, h.lanes.filter(q => this.systems[q].owner < 0).length - 2); for (const q of h.lanes) { if (e <= 0) break; const s = this.systems[q]; if (s.owner >= 0 || s.planets.length === 0) continue; s.owner = f.id; this.addStation(s, 'outpost', -1); e--; }
    const spawn = (list, dx) => { this.planetPos(p, 0, P); const a = r.range(0, 6.28); return makeFleet(this, f.id, h.id, list.map((c, i) => makeUnit(this, c, f.id, h.id, P.x + Math.cos(a) * (p.r + 6 + dx) + i * 0.6, P.y, P.z + Math.sin(a) * (p.r + 6 + dx) + i * 0.4))); };
    const A = f.arch.fleet, home = ['battleship', 'cruiser', 'destroyer', 'destroyer', 'frigate', 'frigate', 'corvette', 'corvette', 'corvette'];
    if (A.carrier > 1.3 && r.chance(0.6)) home[0] = 'carrier'; if (A.corvette > 2) home.push('corvette', 'destroyer'); if (f.arch.key === 'empire') home.push('cruiser');
    spawn(home, 0); spawn(['cruiser', 'destroyer', 'frigate', 'corvette', 'corvette'], 4);
    spawn(['science'], 2); if (f.arch.sci > 0.7) spawn(['science'], 3); spawn(['builder'], 1); spawn(['colony'], 3); spawn(['miner'], 5);
    h.yard = [{ cls: 'destroyer', p: 0.72, paid: true }, { cls: 'corvette', p: 0, paid: false }];
    const t = r.pick(f.arch.research.weapon >= 1.8 ? ['wep1', 'eng1'] : ['ind1', 'eng1', 'ene1', 'pla1']); f.research = { id: t, p: TECH[t].cost * 0.66 };
  }
  setupPirates() {
    const r = this.rng, pi = this.factions.length - 1, home = this.factions[this.player].capital, d = this.dist, used = [];
    const pick = (lo, hi, from) => { const c = this.systems.filter(s => s.owner < 0 && !used.includes(s.id) && d[from][s.id] >= lo && d[from][s.id] <= hi && s.star !== 'BH' && this.factions.every(f => f.pirate || d[f.capital][s.id] >= 1)); return c.length ? r.pick(c) : null; };
    const n = r.int(2, 4); const free1 = this.systems[home].lanes.filter(q => this.systems[q].owner < 0).length; const first = (free1 > 1 && pick(1, 1, home)) || pick(2, 2, home);
    const lairs = [first]; if (first) used.push(first.id);
    for (let i = 1; i < n; i++) { const f = r.pick(this.factions.filter(q => !q.pirate && q.id !== this.player)); const s = pick(1, 2, f.capital); if (s) { lairs.push(s); used.push(s.id); } }
    lairs.forEach((s, i) => { if (s) this.pirateLair(s, i === 0); });
  }
  pirateLair(s, first) {
    const pi = this.factions.length - 1; s.owner = pi; this.addStation(s, 'outpost', -1); this.addStation(s, 'mining', -1); if (s.planets.length && !first) { this.addStation(s, 'refinery', 0); this.addStation(s, 'shipyard', s.planets.length > 1 ? 1 : 0); }
    const jp = s.lanes.reduce((a, b) => this.dist[b][this.factions[this.player].capital] < this.dist[a][this.factions[this.player].capital] ? b : a), J = { x: 0, z: 0 }; const N = this.systems[jp], l = Math.hypot(N.x - s.x, N.z - s.z); J.x = (N.x - s.x) / l * s.jumpR * 0.8; J.z = (N.z - s.z) / l * s.jumpR * 0.8;
    const list = first ? ['destroyer', 'frigate', 'corvette', 'corvette', 'corvette'] : ['destroyer', 'corvette', 'corvette', 'frigate'];
    const fl = makeFleet(this, pi, s.id, list.map((c, i) => makeUnit(this, c, pi, s.id, J.x + i * 0.5, 0, J.z)), { role: 'raid' });
    if (first) { setOrders(this, fl, [{ k: 'attack', sys: this.factions[this.player].capital }]); makeFleet(this, pi, s.id, ['corvette', 'corvette'].map((c, i) => makeUnit(this, c, pi, s.id, J.x * 0.35 + i * 0.5, 0, J.z * 0.35))); }
  }

  // ---- 保存と復元 -----------------------------------------------------------
  // 状態を put へ渡す。put はその場で複製すること (IndexedDB の put や structuredClone。後から複製すると途中の刻みが混ざる)。
  // 近くの艦の一覧 (near・fr) は艦どうしを直に指し、失われた艦まで芋づるで残るので、渡す間だけ番号に置き換える。描画へ渡す演出 (fx) は含めない
  save(put) {
    const L = new Set(this.units.values()), old = []; for (const s of this.systems) for (const u of s.units) L.add(u);
    for (const u of L) { old.push(u, u.near, u.fr); u.near = u.near.map(o => o.id); u.fr = u.fr.map(o => o.id); }
    try { const { planetPos: _, ...o } = this; return put(Object.assign(o, { fx: [], fxSys: -1 })); } finally { for (let i = 0; i < old.length; i += 3) { old[i].near = old[i + 1]; old[i].fr = old[i + 2]; } }
  }
  // save で複製した状態から銀河を作り直す (o はそのまま使われる)
  static restore(o) {
    const w = Object.assign(Object.create(World.prototype), o, { planetPos }), L = new Set(w.units.values()), at = new Map(w.units); Object.setPrototypeOf(w.rng, RNG.prototype);
    for (const s of w.systems) { for (const u of s.units) { L.add(u); at.set(u.id, u); } for (const c of s.craft) at.set(c.id, c); }
    const out = new Map(); for (const s of w.systems) for (const c of s.craft) if (!c.dead) { if (!out.has(c.home)) out.set(c.home, []); out.get(c.home).push(c); } // 母艦が去った星系に残っている機も数える
    for (const u of L) fitWing(u, out.get(u.id)); // 搭載数が今より少なかったころのセーブ
    for (const u of L) for (const k of ['near', 'fr']) u[k] = u[k].map(i => at.get(i)).filter(Boolean); return w;
  }

  // ---- 更新 ---------------------------------------------------------------
  step() {
    const dt = DT; this.tick++; this.time = this.tick * dt;
    for (const fl of this.fleets.values()) if (!fl.dead) fleetStep(this, fl, dt);
    for (const s of this.systems) systemStep(this, s, dt);
    const T = this.tick;
    if (T % 10 === 0) this.strategic();
    for (const f of this.factions) if (f.alive && T % 20 === (f.id * 3) % 20) { if (f.id !== this.player || this.playerAuto) aiTick(this, f); else aiTick(this, f, true); }
    if (T % 50 === 25) diploTick(this);
  }
  strategic() {
    for (const s of this.systems) { this.powers(s); this.siege(s); this.construction(s); this.battleTrack(s); this.cleanup(s); }
    if (this.terrDirty) { this.terrDirty = false; this.refreshSystems(); }
    const sec = Math.round(this.time);
    if (sec % 2 === 0) { this.visibility(); }
    if (sec % 3 === 0) this.supplyAll();
    for (const f of this.factions) if (f.alive) { econTick(this, f, 1); this.researchTick(f); }
    this.supplyTick();
    if (sec % this.histStep === 0) { this.history.push({ t: this.time, n: this.factions.map(f => f.systems.length) }); if (this.history.length > 260) { this.history = this.history.filter((_, i) => i % 2 === 0); this.histStep *= 2; } }
    if (sec % 45 === 0 && this.rng.chance(0.4)) this.newPirates();
    this.checkEnd();
  }
  newPirates() { // 無主の辺境に新たな海賊が根城を構える
    const pi = this.factions.length - 1; if (this.factions[pi].systems.length >= 3) return;
    const c = this.systems.filter(s => s.owner < 0 && s.planets.length && !s.units.length && s.star !== 'BH'); if (c.length < 6) return; const s = this.rng.pick(c); this.pirateLair(s, false); this.terrDirty = true; this.log('pirate', s.id, [pi], `${s.name}に宇宙海賊が集結`, 1);
  }
  powers(s) { const a = s.pow || (s.pow = new Float32Array(16)); a.fill(0); s.stPow = 0; for (const u of s.units) if (u.armed && !u.disabled && !u.dead) { const p = rangePower(u); a[u.fac] += p; if (u.st) s.stPow += p; } }
  sidePower(s, fac) { let p = 0; for (let i = 0; i < this.factions.length; i++) if (s.pow[i] && (i === fac || this.treaty(i, fac) === 'alliance')) p += s.pow[i]; return p; }
  foePower(s, fac) { let p = 0; for (let i = 0; i < this.factions.length; i++) if (s.pow[i] && this.war[fac * 16 + i]) p += s.pow[i]; return p; }
  refreshSystems() { for (const f of this.factions) f.systems = []; for (const s of this.systems) if (s.owner >= 0) this.factions[s.owner].systems.push(s.id); for (const f of this.factions) f.stats.max = Math.max(f.stats.max, f.systems.length); this.terrVer++; }
  battleTrack(s) {
    let b = s.battle;
    if (s.hot && this.time - s.lastHit < 4 / s.pace) {
      if (!b) { b = s.battle = { id: this.nextId++, sys: s.id, t0: this.time, last: this.time, lost: {}, big: 0 }; this.battles.set(b.id, b); this.stat.battles++; const fs = this.factions.filter(f => s.pow[f.id] > 0).map(f => f.id); b.facs = fs; this.log('battle', s.id, fs, `${s.name}で艦隊戦が発生`, 3); }
      b.last = this.time; b.pow = Array.from(s.pow); b.size = b.pow.reduce((a, c) => a + c, 0);
    } else if (b && this.time - b.last > 5 / s.pace) {
      this.battles.delete(b.id); s.battle = null; const win = b.facs.filter(i => s.pow[i] > 0); const lost = Object.values(b.lost).reduce((a, c) => a + c, 0);
      if (lost > 0) this.log('battleEnd', s.id, win, `${s.name}の戦闘終結 — 喪失 ${lost}隻`, 2);
    }
  }
  cleanup(s) {
    for (const q of s.wrecks) { const t = this.time - q.t; q.x = q.x0 + q.vx * t; q.y = q.y0 + q.vy * t; q.z = q.z0 + q.vz * t; }
    if (s.wrecks.length) s.wrecks = s.wrecks.filter(q => !q.gone && this.time - q.t < 150);
    if (s.claim && this.time - s.claim.t > 2) s.claim = null;
  }
  siege(s) {
    const own = s.owner; if (own < 0) { s.siege = null; return; }
    const F = this.factions.length; let by = -1, bp = 0, def = 0;
    for (let i = 0; i < F; i++) { if (!s.pow[i]) continue; if (this.war[own * 16 + i]) { let mob = 0; for (const u of s.units) if (u.fac === i && u.mil && !u.dead) { mob = 1; break; } if (mob && s.pow[i] * (s.siege?.by === i ? 1e6 : 1) > bp) { bp = s.pow[i] * (s.siege?.by === i ? 1e6 : 1); by = i; } } else if (i === own || this.treaty(i, own) === 'alliance') def += s.pow[i]; }
    let g = s.siege;
    if (by < 0) { if (g) { g.prog -= 0.05; if (g.prog <= 0) { if (g.prog0) this.log('hold', s.id, [own], `${s.name}の防衛に成功`, 2); s.siege = null; } } return; }
    if (!g || g.by !== by) { if (def > 0) return; g = s.siege = { by, prog: 0, troops: {}, t0: this.time, moved: true }; this.log('siege', s.id, [by, own], `${this.factions[by].name}が${s.name}を軌道封鎖`, 3); }
    if (def > 0) { g.moved = false; g.contested = true; return; } g.contested = false; g.moved = false; g.prog0 = 1;
    const cols = s.planets.filter(p => p.colony && p.colony.fac === own), need = 10 + cols.length * 4, lim = cols.length ? 0.6 : 1;
    if (g.prog < lim) { g.prog = Math.min(lim, g.prog + 1 / need); g.moved = true; }
    for (const p of cols) {
      const c = p.colony; c.unrest = Math.min(1, c.unrest + 0.02); if (c.gar === undefined) c.gar = 10 + c.pop * 0.9; c.gar = Math.max(4, c.gar - 0.25);
      const tr = g.troops[p.idx] || 0; if (tr > 0) { g.moved = true; const k = this.rng.range(0.1, 0.17); g.troops[p.idx] = Math.max(0, tr - c.gar * k); c.gar -= tr * k * 1.1; if (c.gar <= 0) { c.fac = by; c.pop *= 0.8; c.unrest = 1; delete c.gar; this.log('invade', s.id, [by, own], `${this.factions[by].name}が${p.name}を占領`, 3); } }
    }
    if (g.prog >= lim && !cols.length) this.capture(s, by);
  }
  capture(s, by) {
    const old = s.owner, F = this.factions[by], O = this.factions[old]; s.owner = by; s.siege = null; s.build = []; s.yard = null; s.constr = null; this.terrDirty = true;
    for (const u of s.units) if (u.st && u.fac === old) { u.fac = by; if (u.disabled) { u.disabled = false; u.hull = u.hullMax * 0.3; u.sh = 0; } u.wps.forEach(q => { q.tgt = 0; }); u.tgt = 0; }
    for (const p of s.planets) if (p.colony) { p.colony.fac = by; delete p.colony.gar; }
    F.intel[s.id].level = 2; F.stats.captured++; O.stats.lostSys++; this.stat.captures++; this.powers(s);
    this.log('capture', s.id, [by, old], `${F.name}が${s.name}を占領`, 4); this.refreshSystems(); this.terrDirty = false; this.onWarScore(by, old, 6);
    if (O.capital === s.id) { const c = this.systems.filter(q => q.owner === old && q.planets.some(p => p.colony)); O.capital = c.length ? c.sort((a, b) => popOf(b) - popOf(a))[0].id : (O.systems[0] ?? -1); if (!O.pirate) this.log('capital', s.id, [by, old], `${O.name}の首都${s.name}が陥落`, 5); }
    if (!O.systems.length) this.eliminate(old, by);
  }
  eliminate(id, by, how = '滅亡') {
    const f = this.factions[id]; if (!f.alive || f.pirate) return; f.alive = false; f.fate = how; f.endT = this.time;
    for (const fl of [...this.fleets.values()]) if (fl.fac === id) { for (const u of unitsOf(this, fl)) { u.dead = true; this.units.delete(u.id); } if (fl.sys >= 0) this.systems[fl.sys].units = this.systems[fl.sys].units.filter(u => !u.dead); fl.ids = []; removeFleet(this, fl); }
    for (const w of this.wars) if (!w.end && (w.a === id || w.b === id)) { w.end = this.time; w.result = how; }
    for (let i = 0; i < 16; i++) if (!this.factions[i]?.pirate) this.war[id * 16 + i] = this.war[i * 16 + id] = 0;
    this.log('fall', this.factions[by]?.capital ?? 0, [id, by], `${f.name}が${how}`, 5);
  }
  annex(id, by) { // 降伏による併合
    const f = this.factions[id]; f.surrenderedTo = by;
    for (const s of this.systems) if (s.owner === id) { s.owner = by; s.siege = null; s.build = []; s.yard = null; s.constr = null; for (const u of s.units) if (u.st && u.fac === id) { u.fac = by; if (u.disabled) { u.disabled = false; u.hull = u.hullMax * 0.4; } } for (const p of s.planets) if (p.colony) { p.colony.fac = by; p.colony.unrest = 0.6; delete p.colony.gar; } this.factions[by].intel[s.id].level = 2; this.factions[by].stats.captured++; }
    this.refreshSystems(); this.eliminate(id, by, '降伏');
  }

  // ---- 建設 ---------------------------------------------------------------
  slotFor(s, type, planet) {
    const D = STATIONS[type], r = this.rng, inRing = s.units.filter(u => u.st).length; let p = -1, rad, y = r.range(-0.4, 0.4);
    if (D.at === 'star') { const base = s.starR * (s.star === 'BH' ? 3.6 : 1.6) + 10 + (s.companion ? s.companion.sep : 0); rad = type === 'collector' ? base + 2 : base + (type === 'solar' ? -3 : 1) + (inRing % 3) * 1.4; }
    else if (D.at === 'belt' && s.belts.length) { rad = s.belts[0].r + r.range(-2, 2); y = 1.8; }
    else {
      const col = s.planets.findIndex(q => q.colony); p = planet >= 0 && s.planets[planet] ? planet : D.at === 'belt' ? s.planets.reduce((a, b) => b.minerals > a.minerals ? b : a, s.planets[0])?.idx ?? -1 : col >= 0 ? col : Math.min(s.planets.length - 1, Math.max(0, s.planets.findIndex(q => q.type !== 'gas')));
      if (p < 0) { rad = s.starR * 1.6 + 16 + inRing * 1.5; } else { const q = s.planets[p], k = s.units.filter(u => u.st && u.orb.p === p).length; rad = q.r * (q.ring ? 2.5 : 1) + D.size * 0.7 + 1.7 + k * 1.15; if (D.mega) rad = q.r * (q.ring ? 2.6 : 1.2) + D.size + 4; }
    }
    return { p, r: rad, ph: r.range(0, 6.28), w: p >= 0 ? 0.09 / Math.sqrt(rad) * 0.5 : 0.045 / Math.pow(rad / 40, 1.5) * 0.14, y };
  }
  canBuild(fid, s, type) {
    const D = STATIONS[type], f = this.factions[fid]; if (!D || type === 'outpost') return '建設できない施設';
    if (s.owner !== fid) return '自国の星系ではない'; if (D.tech && !f.unlock[D.tech]) return '技術が未解禁';
    const cnt = s.units.filter(u => u.st && u.cls === type).length + s.build.filter(b => b.type === type).length; if (cnt >= D.max) return '上限に達している';
    if (D.at === 'colony' && !s.planets.some(p => p.colony)) return '植民地が必要'; if (D.at === 'planet' && !s.planets.length) return '惑星が必要';
    if (D.at === 'belt' && !s.belts.length && !s.planets.length) return '鉱物資源がない'; if (type === 'solar' && s.star === 'BH') return '恒星光がない';
    if (type === 'collector' && s.star === 'BH') return '恒星光がない'; return null;
  }
  addStation(s, type, planet, orb) {
    const o = orb || this.slotFor(s, type, planet); const u = makeUnit(this, type, s.owner, s.id, 0, 0, 0, true); u.orb = o; stationPos(this, s, u, this.time, P); u.x = u.px = P.x; u.y = u.py = P.y; u.z = u.pz = P.z; basis(u); return u;
  }
  construction(s) {
    if (s.owner < 0) return; const f = this.factions[s.owner], calm = !this.foePower(s, s.owner), sp = f.mod.build * (f.short.energy ? 0.55 : 1);
    const b = s.build[0];
    if (b && calm) {
      const D = STATIONS[b.type]; if (!b.paid) { if (this.pay(f, D.cost)) { b.paid = true; b.orb = this.slotFor(s, b.type, b.planet); s.constr = { type: b.type, orb: b.orb, p: 0 }; } else b.wait = (b.wait || 0) + 1; }
      if (b.paid) { b.p = (b.p || 0) + sp / D.time; if (s.constr) s.constr.p = b.p; if (b.p >= 1) { const u = this.addStation(s, b.type, b.planet, b.orb); s.constr = null; s.build.shift(); fx(this, s, { k: 'built', x: u.x, y: u.y, z: u.z, len: u.len }); this.log(D.mega ? 'mega' : 'station', s.id, [f.id], `${s.name}に${D.jp}が完成`, D.mega ? 5 : 1); } }
    }
    const yards = s.units.filter(u => (u.cls === 'shipyard' || u.cls === 'megayard') && !u.disabled); if (!yards.length) { if (s.yard && s.yard.length && !s.units.some(u => u.cls === 'shipyard' || u.cls === 'megayard')) s.yard = null; return; }
    if (!s.yard) s.yard = []; const slots = yards.reduce((a, u) => a + (u.cls === 'megayard' ? 3 : 1), 0), fast = yards.some(u => u.cls === 'megayard') ? 1.4 : 1;
    for (let i = 0; i < Math.min(slots, s.yard.length); i++) {
      const q = s.yard[i], D = SHIPS[q.cls]; if (!q.paid) { if (this.pay(f, D.cost)) q.paid = true; else { q.wait = (q.wait || 0) + 1; continue; } }
      if (!q.y || !yards.some(u => u.id === q.y)) q.y = (yards.find(u => !s.yard.some(z => z !== q && z.y === u.id)) || yards[yards.length - 1]).id;
      q.p += sp * fast / D.time; if (q.p >= 1) { s.yard.splice(i--, 1); this.launch(f, s, q); }
    }
  }
  launch(f, s, q) {
    const y = this.units.get(q.y) || s.units.find(u => u.st), D = SHIPS[q.cls], u = makeUnit(this, q.cls, f.id, s.id, y.x, y.y - y.len * 0.05, y.z); f.stats.built++; this.stat.built++; fx(this, s, { k: 'built', x: u.x, y: u.y, z: u.z, len: u.len });
    const g = D.mil ? s.fleets.map(i => this.fleets.get(i)).find(x => x.fac === f.id && x.mil && !x.engaged && x.ids.length < 14 && (q.fleet === x.id || (!x.orders.length || x.orders[0].k === 'guard') && (x.role === 'rally' || !x.role))) : null;
    if (g) { u.fleet = g.id; g.ids.push(u.id); reform(this, g); } else { const nf = makeFleet(this, f.id, s.id, [u], { role: D.mil ? 'rally' : '' }); if (q.order && !D.mil) setOrders(this, nf, [q.order]); }
    this.log('ship', s.id, [f.id], `${s.name}造船所で${D.jp}${u.name ? '「' + u.name + '」' : ''}が就役`, q.cls === 'dreadnought' ? 5 : u.len > 1 ? 3 : 1, u.fleet);
  }
  foundOutpost(fid, s, a, r) {
    s.owner = fid; const u = this.addStation(s, 'outpost', -1, { p: -1, r, ph: a - this.time * 0.045 / Math.pow(r / 40, 1.5) * 0.14, w: 0.045 / Math.pow(r / 40, 1.5) * 0.14, y: 0 }); fx(this, s, { k: 'built', x: u.x, y: u.y, z: u.z, len: u.len });
    this.refreshSystems(); this.log('outpost', s.id, [fid], `${this.factions[fid].name}が${s.name}を領有`, 3);
  }
  foundColony(fid, s, p, pop) { p.colony = { fac: fid, pop, dev: 0.08, unrest: 0, since: this.time }; this.factions[fid].stats.colonies++; this.stat.colonies++; this.log('colony', s.id, [fid], `${this.factions[fid].name}が${p.name}に植民地を設立`, 4); }

  pay(f, cost) { for (const k in cost) if (f.res[k] < cost[k]) return false; for (const k in cost) f.res[k] -= cost[k]; return true; }

  // ---- 情報の霧・補給 --------------------------------------------------------
  visibility() {
    for (const f of this.factions) for (const q of f.intel) q.vis = false;
    const see = (f, sid, deep) => { const q = f.intel[sid], s = this.systems[sid]; if (deep && q.level < 1) { q.level = 1; if (!f.pirate && f.id === this.player && this.time > 1) this.log('discover', sid, [f.id], `新たな星系 ${s.name} を発見`, 1); } if (q.level < 1) return; q.vis = true; q.t = this.time; q.owner = s.owner; q.foe = this.foePower(s, f.id); q.stp = s.owner >= 0 && this.war[f.id * 16 + s.owner] ? s.stPow : 0; };
    for (const s of this.systems) { if (s.owner < 0) continue; const f = this.factions[s.owner]; see(f, s.id, true); for (const n of s.lanes) see(f, n, true); }
    for (const fl of this.fleets.values()) if (fl.sys >= 0) { const f = this.factions[fl.fac]; see(f, fl.sys, true); if (fl.kind === 'science') for (const n of this.systems[fl.sys].lanes) see(f, n, true); }
  }
  surveyed(fid, s) {
    const f = this.factions[fid], q = f.intel[s.id]; q.level = 2; for (const n of s.lanes) if (f.intel[n].level < 1) f.intel[n].level = 1; f.gain.research += 10;
    let txt = `${s.name}の調査完了 — ${STARS[s.star].jp}・惑星${s.planets.length}`;
    if (s.special === 'ruins' && !s.looted) { s.looted = true; f.gain.research += 90; txt = `${s.name}で古代文明の遺跡を発見 (研究 +90)`; } else if (s.star === 'BH' || s.star === 'PSR' || s.star === 'NS') { f.gain.research += 40; txt = `${s.name}で${STARS[s.star].jp}を観測 (研究 +40)`; }
    if (f.research) f.research.p += 0; this.log('survey', s.id, [fid], txt, s.looted ? 3 : 2);
  }
  supplyAll() {
    for (const f of this.factions) {
      if (!f.alive) continue; const n = this.systems.length, d = new Float32Array(n).fill(99), lim = 2 + (f.mod.supply || 0) + (f.pirate ? 1 : 0), q = [];
      for (const id of f.systems) { const s = this.systems[id]; if ((this.foePower(s, f.id) <= s.pow[f.id]) && (s.planets.some(p => p.colony && p.colony.fac === f.id) || s.units.some(u => u.st && !u.disabled && (u.cls === 'depot' || u.cls === 'shipyard' || u.cls === 'megayard')))) { d[id] = 0; q.push(id); } }
      while (q.length) { let bi = 0; for (let i = 1; i < q.length; i++) if (d[q[i]] < d[q[bi]]) bi = i; const c = q.splice(bi, 1)[0]; for (const v of this.systems[c].lanes) { const s = this.systems[v], foe = this.foePower(s, f.id), mine = s.pow[f.id]; if (foe > 0 && mine < foe) continue; const own = s.owner === f.id || (s.owner >= 0 && this.treaty(s.owner, f.id) === 'alliance'); const nd = d[c] + (own ? 0.4 : s.owner >= 0 && !this.war[f.id * 16 + s.owner] && !this.factions[s.owner].pirate ? 1.5 : 1); if (nd <= lim && nd < d[v] - 0.01) { d[v] = nd; q.push(v); } } }
      f.supplyMap = Array.from(d, x => x <= lim ? 1 : 0);
    }
  }
  supplyTick() {
    for (const fl of this.fleets.values()) {
      if (!fl.mil) continue; const f = this.factions[fl.fac], sid = fl.sys >= 0 ? fl.sys : fl.transit.b, ok = f.supplyMap[sid], was = fl.supplied; fl.supplied = !!ok;
      const pace = fl.sys >= 0 ? this.systems[fl.sys].pace : 1; if (ok) fl.supply = Math.min(100, fl.supply + (fl.engaged ? 0.6 * pace : 5)); else fl.supply = Math.max(0, fl.supply - (fl.engaged ? 0.8 * pace : 0.42));
      if (was && !ok && !f.pirate) this.log('supply', sid, [fl.fac], `${fl.name}への補給線が途絶`, 1, fl.id);
      if (fl.sys < 0) continue; const s = this.systems[fl.sys], heal = !s.hot && ok && (s.owner === fl.fac);
      const yard = heal && s.units.some(u => u.st && !u.disabled && (u.cls === 'shipyard' || u.cls === 'megayard' || u.cls === 'depot'));
      for (const id of fl.ids) { const u = this.units.get(id); if (!u) continue;
        if (fl.supply <= 0 && !fl.engaged) { u.hull = Math.max(u.hullMax * 0.2, u.hull - u.hullMax * 0.002); continue; }
        if (s.hot) continue; const need = (u.hullMax - u.hull) + (u.armMax - u.arm); if (need > 0.5 && (yard || (ok && fl.supply > 60))) { const r = (yard ? 0.022 : 0.003) * (u.hullMax + u.armMax), g = Math.min(need, r), c = g * (u.len > 1 ? 0.1 : 0.14); if (f.res.alloys >= c * 0.4 && f.res.minerals >= c) { f.res.alloys -= c * 0.4; f.res.minerals -= c; const h = Math.min(g, u.hullMax - u.hull); u.hull += h; u.arm = Math.min(u.armMax, u.arm + g - h); } }
        if (yard) { u.eng = Math.min(1, u.eng + 0.04); u.wep = Math.min(1, u.wep + 0.04); } else if (ok) { u.eng = Math.min(1, u.eng + 0.006); u.wep = Math.min(1, u.wep + 0.006); }
      }
    }
    for (const s of this.systems) if (!s.hot && s.owner >= 0) for (const u of s.units) if (u.st && (u.disabled || u.hull < u.hullMax || u.arm < u.armMax) && this.time - u.lastHit > 12 && !s.siege) { u.hull = Math.min(u.hullMax, u.hull + u.hullMax * 0.012); u.arm = Math.min(u.armMax, u.arm + u.armMax * 0.01); if (u.disabled && u.hull > u.hullMax * 0.4) u.disabled = false; u.eng = u.wep = Math.min(1, u.wep + 0.02); }
  }

  // ---- 研究 ---------------------------------------------------------------
  researchTick(f) {
    if (f.pirate) return; if (!f.research) { if (f.resQueue.length) this.startResearch(f, f.resQueue.shift()); return; }
    const r = Math.max(0, f.res.research); f.res.research = 0; f.research.p += r; const T = TECH[f.research.id];
    if (f.research.p >= T.cost) { const over = f.research.p - T.cost; this.completeTech(f, T); f.research = null; f.res.research = Math.min(over, 60); if (f.resQueue.length) this.startResearch(f, f.resQueue.shift()); }
  }
  startResearch(f, id) { const T = TECH[id]; if (!T || f.techs[id] || (T.req && !f.techs[T.req]) || f.research?.id === id) return false; f.partial = f.partial || {}; if (f.research) f.partial[f.research.id] = f.research.p; f.research = { id, p: f.partial[id] || 0 }; return true; }
  completeTech(f, T) {
    f.techs[T.id] = this.time; f.stats.tech++; for (const k in T.fx) { const v = T.fx[k]; if ('wase'.includes(k) && k.length === 1) f.tier[k] += v; else if (k === 'unlock') { f.unlock[v] = true; f.unlock[T.id] = true; } else f.mod[k] = (f.mod[k] || 0) + v; }
    this.log('tech', f.capital, [f.id], `${f.name}が「${T.jp}」を開発`, f.id === this.player ? 3 : 1);
  }
  has(f, cls) { const D = SHIPS[cls]; return !D.tech || !!f.unlock[D.tech]; }

  // ---- 外交補助 ------------------------------------------------------------
  treaty(a, b) { return this.tre[a * 16 + b]?.k || 'neutral'; }
  onWarScore(win, lose, v) { const r = this.wars.find(x => !x.end && ((x.a === win && x.b === lose) || (x.b === win && x.a === lose))); if (r) { r.score += r.a === win ? v : -v; r.heat = this.time; } }

  // ---- 通知フック -----------------------------------------------------------
  onDestroyed(s, u, src) {
    this.stat.killed++; const F = this.factions[u.fac], K = src && src.fac !== undefined ? this.factions[src.fac] : null; F.stats.lost++; if (K) { K.stats.kills++; const v = (DEF(u.cls).cost.alloys || 10); K.stats.killTon += v; this.onWarScore(K.id, u.fac, v / 160); if (src.kills !== undefined) src.kills++; }
    if (s.battle) { s.battle.lost[u.fac] = (s.battle.lost[u.fac] || 0) + 1; if (u.len > 1) s.battle.big = this.time; }
    if (u.len > 1 && !u.st) this.log('sunk', s.id, [u.fac, K ? K.id : -1], `${F.name}の${SHIPS[u.cls].jp}「${u.name}」轟沈`, 4); else if (u.st) this.log('stlost', s.id, [u.fac], `${s.name}の${DEF(u.cls).jp}が破壊された`, 2);
    if (u.fleet) { const fl = this.fleets.get(u.fleet); if (fl) { fl.ids = fl.ids.filter(i => i !== u.id); if (!fl.ids.length) { removeFleet(this, fl); if (fl.mil) this.log('wipe', s.id, [u.fac], `${F.name} ${fl.name}が全滅`, 3); } else if (fl.flag === u.id) { const f0 = fl.formation; reform(this, fl); } } }
  }
  onDisabled(s, u, src) { if (u.cls === 'outpost' || u.cls === 'shipyard') this.log('disable', s.id, [u.fac], `${s.name}の${DEF(u.cls).jp}が機能停止`, 2); if (src && src.fac !== undefined) this.onWarScore(src.fac, u.fac, 0.5); }
  onArrive(fl, s) { const f = this.factions[fl.fac], q = f.intel[s.id]; if (q.level < 1) { q.level = 1; if (f.id === this.player) this.log('discover', s.id, [f.id], `新たな星系 ${s.name} に到達`, 2); } if (fl.mil && fl.ids.length >= 4 && s.owner >= 0 && s.owner !== f.id && this.war[f.id * 16 + s.owner]) this.log('incursion', s.id, [f.id, s.owner], `${f.name} ${fl.name}が${s.name}に侵入`, 2, fl.id); }
  tradeArrive(fl, o) { const f = this.factions[fl.fac], h = this.dist[o.a][o.b]; let v = (9 + h * 3.5) * (1 + (f.mod.trade || 0)); f.res.energy += v; f.gain.energy += v; f.tradeIncome += v; const S = this.systems[o.at ? o.b : o.a]; if (S && S.owner >= 0 && S.owner !== f.id) { const g = this.factions[S.owner]; g.res.energy += v * 0.5; g.gain.energy += v * 0.5; } }
  orderFail(fl, why) { fl.failT = this.time; fl.failWhy = why; }
  nearestBase(fid, from) { let b = -1, bd = 99; for (const id of this.factions[fid].systems) { const s = this.systems[id]; if (s.units.some(u => u.st && !u.disabled && (u.cls === 'shipyard' || u.cls === 'megayard' || u.cls === 'depot')) && this.dist[from][id] < bd && !s.siege) { bd = this.dist[from][id]; b = id; } } return b; }
  log(type, sys, facs, text, imp = 1, fleet = 0) { this.events.push({ n: ++this.evNo, t: this.time, type, sys, facs, text, imp, fleet }); if (this.events.length > 240) this.events.splice(0, 60); }

  // ---- 勝敗 ---------------------------------------------------------------
  victoryInfo(id = this.player) {
    const f = this.factions[id], n = this.systems.length, share = f.systems.length / n; const rivals = this.factions.filter(g => !g.pirate && g.id !== id && g.alive && ['war', 'hostile'].includes(this.treaty(g.id, id)) && g.systems.length >= n * 0.12);
    return { share, need: 0.42, rivals: rivals.map(g => g.id), subdued: this.factions.filter(g => !g.pirate && !g.alive).length };
  }
  checkEnd() {
    if (this.over || this.continued) return; const f = this.factions[this.player], v = this.victoryInfo();
    if (!f.systems.length || !f.alive) this.over = { win: false, t: this.time }; else if (v.share >= v.need && !v.rivals.length && v.subdued) this.over = { win: true, t: this.time };
    if (this.over) this.log('end', f.capital >= 0 ? f.capital : 0, [f.id], this.over.win ? `${f.name}が銀河の覇権を確立` : `${f.name}は歴史から消えた`, 5);
  }

  // ---- 命令 (AI・プレイヤー・テスト API の共通経路) ------------------------------
  command(fid, name, a = {}) {
    const f = this.factions[fid], bad = e => ({ ok: false, error: e }), ok = (o = {}) => ({ ok: true, ...o }); if (!f || !f.alive) return bad('国家が存在しない');
    const fl = a.fleet !== undefined ? this.fleets.get(a.fleet) : null, s = a.sys !== undefined ? this.systems[a.sys] : null; if (a.sys !== undefined && !s) return bad('星系が存在しない');
    const need = () => !fl ? '艦隊が存在しない' : fl.fac !== fid ? '自国の艦隊ではない' : null;
    const give = o => { setOrders(this, fl, [o], a.queue); if (a.by !== 'ai') fl.manual = true; else fl.manual = false; return ok({ order: o.k, eta: s ? undefined : null }); };
    const route = tid => { const c = fl.transit ? fl.transit.b : fl.sys; return c === tid || findPath(this, fid, c, tid, { mil: fl.mil, force: name === 'attack' }); };
    let e;
    switch (name) {
      case 'move': case 'guard': if ((e = need())) return bad(e); if (!s) return bad('目的地がない'); if (!canEnter(this, fid, s.id, fl.mil)) return bad('国境が閉鎖されている'); if (!route(s.id)) return bad('経路がない'); return give({ k: name, sys: s.id });
      case 'attack': { if ((e = need())) return bad(e); if (!fl.mil) return bad('戦闘艦隊ではない'); if (a.target) { const t = this.fleets.get(a.target); if (!t) return bad('目標が存在しない'); if (!this.war[fid * 16 + t.fac]) return bad('交戦状態にない'); const ts = t.sys >= 0 ? t.sys : t.transit.b; if (!f.intel[ts].vis) return bad('目標を捕捉していない'); return give({ k: 'attack', fleet: t.id, sys: ts }); } if (!s) return bad('目標がない'); if (s.owner >= 0 && s.owner !== fid && !this.war[fid * 16 + s.owner]) return bad('交戦状態にない'); if (!route(s.id)) return bad('経路がない'); return give({ k: 'attack', sys: s.id }); }
      case 'survey': if ((e = need())) return bad(e); if (fl.kind !== 'science') return bad('科学調査船が必要'); if (f.intel[s.id].level >= 2) return bad('調査済み'); if (!route(s.id)) return bad('経路がない'); return give({ k: 'survey', sys: s.id });
      case 'outpost': if ((e = need())) return bad(e); if (fl.kind !== 'builder') return bad('建設船が必要'); if (s.owner >= 0) return bad('既に領有されている'); if (f.intel[s.id].level < 2) return bad('調査が完了していない'); if (!route(s.id)) return bad('経路がない'); return give({ k: 'outpost', sys: s.id });
      case 'colonize': { if ((e = need())) return bad(e); if (fl.kind !== 'colony') return bad('植民船が必要'); if (s.owner !== fid) return bad('先に領有が必要'); const p = s.planets[a.planet]; if (!p || p.colony) return bad('対象惑星が不適'); if (p.hab + (f.mod.hab || 0) < 0.3 || p.type === 'gas') return bad('居住適性が不足'); if (!route(s.id)) return bad('経路がない'); return give({ k: 'colonize', sys: s.id, planet: a.planet }); }
      case 'invade': if ((e = need())) return bad(e); if (fl.kind !== 'transport') return bad('輸送艦が必要'); if (s.owner < 0 || !this.war[fid * 16 + s.owner]) return bad('交戦状態にない'); return give({ k: 'invade', sys: s.id });
      case 'salvage': if ((e = need())) return bad(e); if (fl.kind !== 'salvager') return bad('回収船が必要'); return give({ k: 'salvage', sys: s.id });
      case 'mine': if ((e = need())) return bad(e); if (fl.kind !== 'miner') return bad('採掘船が必要'); return give({ k: 'mine', sys: s.id });
      case 'trade': if ((e = need())) return bad(e); if (fl.kind !== 'trader') return bad('交易船が必要'); if (!this.systems[a.a] || !this.systems[a.b] || a.a === a.b) return bad('交易路が不正'); return give({ k: 'trade', a: a.a, b: a.b, at: 0 });
      case 'resupply': if ((e = need())) return bad(e); if (fl.kind !== 'supply') return bad('補給艦が必要'); return give({ k: 'resupply', fleet: a.target });
      case 'repair': case 'refit': { if ((e = need())) return bad(e); const c = fl.sys >= 0 ? fl.sys : fl.transit.b, t = s ? s.id : this.nearestBase(fid, c); if (t < 0) return bad('修理施設がない'); return give({ k: name, sys: t }); }
      case 'escort': case 'merge': { if ((e = need())) return bad(e); const t = this.fleets.get(a.target); if (!t || t.fac !== fid || t === fl) return bad('対象が不正'); if (name === 'merge' && (!t.mil || !fl.mil)) return bad('合流できない艦隊'); return give({ k: name, fleet: t.id }); }
      case 'split': { if ((e = need())) return bad(e); const n = splitFleet(this, fl, a.units || fl.ids.filter((_, i) => i % 2)); return n ? ok({ fleet: n.id }) : bad('分割できない'); }
      case 'retreat': { if ((e = need())) return bad(e); if (fl.sys < 0) return bad('航行中'); const n = safeNeighbor(this, fl, this.systems[fl.sys]); if (n < 0) return bad('退路がない'); setOrders(this, fl, [{ k: 'retreat', sys: n }]); fl.retreat = true; fl.engaged = false; return ok(); }
      case 'stop': if ((e = need())) return bad(e); setOrders(this, fl, []); fl.manual = a.by !== 'ai'; return ok();
      case 'formation': if ((e = need())) return bad(e); if (!FORMATIONS[a.formation]) return bad('不明な陣形'); fl.formation = a.formation; fl.formUser = a.by !== 'ai'; reform(this, fl); return ok();
      case 'build': { if (!s) return bad('星系がない'); if ((e = this.canBuild(fid, s, a.type))) return bad(e); if (s.build.length >= 5) return bad('建設予約が満杯'); s.build.push({ type: a.type, planet: a.planet ?? -1, p: 0, paid: false }); return ok(); }
      case 'cancelBuild': { if (!s || s.owner !== fid) return bad('自国の星系ではない'); const b = s.build[a.index]; if (!b) return bad('予約がない'); if (b.paid) { for (const k in STATIONS[b.type].cost) f.res[k] += STATIONS[b.type].cost[k] * 0.5; s.constr = null; } s.build.splice(a.index, 1); return ok(); }
      case 'ship': { if (!s || s.owner !== fid) return bad('自国の星系ではない'); if (!SHIPS[a.cls]) return bad('不明な艦種'); if (!this.has(f, a.cls)) return bad('技術が未解禁'); if (!s.units.some(u => u.cls === 'shipyard' || u.cls === 'megayard')) return bad('造船所がない'); s.yard = s.yard || []; if (s.yard.length >= 8) return bad('建造予約が満杯'); s.yard.push({ cls: a.cls, p: 0, paid: false, order: a.order }); return ok(); }
      case 'cancelShip': { if (!s || s.owner !== fid || !s.yard || !s.yard[a.index]) return bad('予約がない'); const q = s.yard[a.index]; if (q.paid) for (const k in SHIPS[q.cls].cost) f.res[k] += SHIPS[q.cls].cost[k] * 0.5; s.yard.splice(a.index, 1); return ok(); }
      case 'research': { const T = TECH[a.id]; if (!T) return bad('不明な技術'); if (f.techs[a.id]) return bad('研究済み'); if (T.req && !f.techs[T.req]) return bad('前提技術が不足'); if (a.queue) { f.resQueue.push(a.id); return ok(); } return this.startResearch(f, a.id) ? ok() : bad('研究中'); }
      case 'declareWar': return declareWar(this, fid, a.target) ? ok() : bad('宣戦できない');
      case 'propose': { const r = propose(this, fid, a.target, a.treaty); return r === true ? ok({ accepted: true }) : r === false ? ok({ accepted: false }) : bad(r); }
      case 'answer': { const i = this.offers.findIndex(o => o.from === a.target); if (i < 0) return bad('提案がない'); const o = this.offers.splice(i, 1)[0]; if (a.accept) { const c = this.treaty(fid, o.from); if (o.k === 'peace' ? c !== 'war' : c === 'war' || c === 'truce') return bad('情勢が変わった'); accept(this, o.from, fid, o.k); } else this.opinion(o.from, fid, -4); return ok(); }
      case 'breakTreaty': { const k = this.treaty(fid, a.target); if (!['nap', 'trade', 'alliance', 'friendly'].includes(k)) return bad('破棄できる協定がない'); setTreaty(this, fid, a.target, 'neutral'); this.opinion(a.target, fid, -35); this.log('diplo', f.capital, [fid, a.target], `${f.name}が${this.factions[a.target].name}との${TREATY[k]}を破棄`, 2); return ok(); }
      default: return bad('不明な命令: ' + name);
    }
  }
  opinion(a, b, d) { const i = a * 16 + b; this.op[i] = Math.max(-100, Math.min(100, this.op[i] + d)); return this.op[i]; }
  options(f) { return researchOptions(this, f); }
}
export const popOf = s => s.planets.reduce((a, p) => a + (p.colony ? p.colony.pop : 0), 0);
export { fleetPower, unitsOf };
