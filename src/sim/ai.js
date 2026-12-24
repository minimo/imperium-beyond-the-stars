// 階層化 AI の上位層: 国家 AI (経済・拡張・戦争目標)。艦隊 AI は fleet.js、個艦 AI は combat.js。
// 判断材料は自国の状態と intel (観測済み情報) のみ。
import { SHIPS, STATIONS, STARS, TECHS, TECH, MIL } from './data.js';
import { fleetPower, unitsOf, etaTo } from './fleet.js';
import { stationOutput, popCap } from './economy.js';

export function aiInit(w, f) { f.ai = { goal: '国家体制の確立', targets: [], cool: {}, expandOpts: 9, warCool: 50 + w.rng.range(0, 60), stall: 0, lastAct: 0, log: [], rally: -1, resets: 0 }; }
export const researchOptions = (w, f) => TECHS.filter(t => !f.techs[t.id] && (!t.req || f.techs[t.req]));

const idle = fl => !fl.orders.length || (fl.orders[0].k === 'guard' && fl.state === 'guard');
export function aiTick(w, f, manual) {
  const A = f.ai, own = f.systems, I = f.intel, S = w.systems, C = (n, a) => { const r = w.command(f.id, n, { ...a, by: 'ai' }); if (r.ok) A.lastAct = w.time; return r; };
  const by = { mil: [], science: [], builder: [], colony: [], transport: [], supply: [], miner: [], trader: [], salvager: [] };
  for (const fl of w.fleets.values()) if (fl.fac === f.id) by[fl.kind].push(fl);
  civilRoutine(w, f, by, C, manual); if (manual) return;
  if (f.pirate) return pirateAI(w, f, by, C); if (!own.length) return;
  const cooled = id => (A.cool[id] || 0) > w.time, need = needs(f);
  const enemies = w.factions.filter(g => g.alive && w.war[f.id * 16 + g.id]), atWar = enemies.some(g => !g.pirate);
  watchdog(w, f, by, C);

  // --- 探査 ---
  const busy = new Set(); for (const q of by.science) if (q.orders[0]) busy.add(q.orders[0].sys); let unknown = 0;
  for (let i = 0; i < S.length; i++) if (I[i].level < 2 && w.dist[f.capital >= 0 ? f.capital : own[0]][i] < 12) unknown++;
  for (const fl of by.science) if (!fl.orders.length && fl.sys >= 0) {
    let b = -1, bs = 1e9; for (let i = 0; i < S.length; i++) { if (I[i].level >= 2 || busy.has(i) || cooled(i) || (I[i].foe > 0 && w.time - I[i].t < 90)) continue; const o = I[i].owner; if (o >= 0 && o !== f.id && (w.war[f.id * 16 + o])) continue; const adj = S[i].lanes.some(q => S[q].owner === f.id) ? -2.2 : 0, sc = w.dist[fl.sys][i] + adj + w.rng.next() * 0.4 + (o >= 0 ? 2 : 0); if (sc < bs) { bs = sc; b = i; } }
    if (b >= 0) { const r = C('survey', { fleet: fl.id, sys: b }); if (r.ok) busy.add(b); else A.cool[b] = w.time + 40; } else if (fl.sys !== f.capital && f.capital >= 0) C('move', { fleet: fl.id, sys: f.capital });
  }
  // --- 領土拡張 ---
  const claims = new Set(); for (const q of by.builder) if (q.orders[0]?.k === 'outpost') claims.add(q.orders[0].sys); const cand = [];
  for (const id of new Set(own.flatMap(o => S[o].lanes))) if (I[id].owner < 0 && I[id].level >= 2 && !claims.has(id) && !cooled(id) && !(I[id].foe > 0)) cand.push({ id, v: sysValue(w, f, id, need) });
  cand.sort((a, b) => b.v - a.v); A.expandOpts = cand.length; const canExpand = f.res.minerals > 60 && (f.rate.energy > -6 || f.res.energy > 120);
  for (const fl of by.builder) if (!fl.orders.length && fl.sys >= 0 && canExpand) { let b = null, bs = -1; for (const c of cand) { if (claims.has(c.id)) continue; const sc = c.v / (1.2 + w.dist[fl.sys][c.id]); if (sc > bs) { bs = sc; b = c; } } if (b) { if (C('outpost', { fleet: fl.id, sys: b.id }).ok) claims.add(b.id); else A.cool[b.id] = w.time + 40; } }
  // --- 植民 ---
  const tgtP = new Set(); for (const q of by.colony) if (q.orders[0]) tgtP.add(q.orders[0].sys * 16 + q.orders[0].planet); const sites = [];
  for (const id of own) for (const p of S[id].planets) if (!p.colony && p.type !== 'gas' && p.hab + f.mod.hab >= 0.34 && !tgtP.has(id * 16 + p.idx) && !S[id].siege && I[id].foe <= 0) sites.push({ id, p: p.idx, v: p.hab + p.food * 0.2 });
  sites.sort((a, b) => b.v - a.v); let si = 0; for (const fl of by.colony) if (!fl.orders.length && fl.sys >= 0 && sites[si]) { const t = sites[si++]; C('colonize', { fleet: fl.id, sys: t.id, planet: t.p }); }

  // --- 造船 ---
  const yards = own.filter(id => S[id].units.some(u => (u.cls === 'shipyard' || u.cls === 'megayard') && !u.disabled) && !S[id].siege), qd = {}; let unpaid = 0; const reserve = { alloys: 0, minerals: 0 };
  for (const id of yards) for (const q of S[id].yard || []) { qd[q.cls] = (qd[q.cls] || 0) + 1; if (!q.paid) { unpaid++; const c = SHIPS[q.cls].cost; reserve.alloys += c.alloys || 0; reserve.minerals += c.minerals || 0; } }
  for (const id of yards) (S[id].yard || []).forEach((q, i) => { if (!q.paid && (q.wait || 0) > 30) { C('cancelShip', { sys: id, index: i }); A.poor = w.time + 30; } });
  const cnt = k => (f.counts[k] || 0) + (qd[k] || 0), order = (cls, near, o) => { let b = -1, bs = 1e9; for (const id of yards) { const l = (S[id].yard || []).length; if (l >= 4) continue; const sc = l * 1.6 + (near >= 0 ? w.dist[id][near] : 0) - (S[id].units.some(u => u.cls === 'megayard') ? 2 : 0); if (sc < bs) { bs = sc; b = id; } } return b >= 0 && C('ship', { sys: b, cls, order: o }).ok; };
  const income = f.rate.minerals > -10 && f.res.minerals > 90; let civ = false;
  if (yards.length && unpaid < 1 + yards.length) {
    if (unknown > 2 && cnt('science') < (unknown > 14 || f.arch.sci > 0.7 ? 2 : 1) && income) civ = order('science', -1);
    else if (cand.length && cnt('builder') < 1 + (cand.length > 3 && own.length > 4 ? 1 : 0) + (cand.length > 6 && own.length > 9 ? 1 : 0) && income) civ = order('builder', cand[0].id);
    else if (sites.length > by.colony.filter(q => !q.orders.length).length && cnt('colony') < 1 + (own.length > 8 ? 1 : 0) && f.res.food > 70 && income) civ = order('colony', sites[0].id);
    else if (cnt('miner') < Math.min(3, own.filter(id => S[id].units.some(u => u.cls === 'mining')).length) && income) civ = order('miner', -1);
    else if (f.hubs > 0 && f.partners > 0 && cnt('trader') < Math.min(6, f.hubs * 2 + 1) && income) civ = order('trader', -1);
    else if (cnt('salvager') < 1 && own.some(id => S[id].wrecks.reduce((a, q) => a + q.val, 0) > 40) && income) civ = order('salvager', -1);
    else if (atWar && by.mil.length > 1 && cnt('supply') < 1 + (own.length > 14 ? 1 : 0) && income) civ = order('supply', -1);
  }
  military(w, f, by, C, { enemies, atWar, cooled, cnt, order, yards });
  // 軍艦建造: 脅威と性格に応じた動員水準
  const foeP = enemies.reduce((a, g) => a + (g.pirate ? g.power * 0.3 : g.power), 0), nb = w.factions.filter(g => g.alive && !g.pirate && g !== f && w.border[f.id * 16 + g.id]), nbP = Math.max(0, ...nb.map(g => g.power * (w.treaty(f.id, g.id) === 'alliance' ? 0.2 : w.op[f.id * 16 + g.id] > 20 ? 0.5 : 0.9)));
  const threat = Math.min(2, Math.max(foeP, nbP) / Math.max(30, f.power)); A.threat = threat; const mob = Math.min(1.15, 0.42 + 0.25 * f.arch.mil * (0.5 + f.arch.agg) + (atWar ? 0.42 : 0) + 0.3 * threat);
  const milQ = MIL.reduce((a, c) => a + (qd[c] || 0), 0);
  if (yards.length && !civ && f.capUsed < f.capMax * mob && milQ < 1 + yards.length && unpaid <= yards.length && w.time > (A.poor || 0) && (f.rate.energy > -8 || f.res.energy > 150) && f.res.alloys > 30) {
    let b = null, bs = -9; const tot = MIL.reduce((a, c) => a + cnt(c) * SHIPS[c].cap, 0) || 1, sum = MIL.reduce((a, c) => a + (w.has(f, c) ? f.arch.fleet[c] || 0 : 0), 0);
    for (const c of MIL) { if (!w.has(f, c)) continue; const D = SHIPS[c]; if (c === 'dreadnought' && (cnt(c) > own.length / 9 || f.rate.alloys < 22)) continue; const wait = Math.max(0, D.cost.alloys - f.res.alloys) / Math.max(1, f.rate.alloys) * 10; if (wait > 55) continue; const share = cnt(c) * D.cap / tot, want = (f.arch.fleet[c] || 0) / sum; const sc = want - share + w.rng.next() * 0.12 - wait * 0.002; if (sc > bs) { bs = sc; b = c; } }
    if (b) order(b, atWar ? A.rally : -1);
  }
  if (by.builder.some(q => q.orders[0]?.k === 'outpost' && !q.orders[0].paid)) { reserve.minerals += 130; reserve.alloys += 40; }
  stations(w, f, C, { need, atWar, reserve, threat, yards });
  // --- 研究 ---
  if (!f.research && !f.resQueue.length) {
    const op = researchOptions(w, f); let b = null, bs = -1; for (const t of op) { let v = (f.arch.research[t.br] || 1) * (1 + w.rng.next() * 0.7) / Math.pow(t.cost, 0.62); if (t.id === 'capital') v *= 1.7; if (t.br === 'energy' && f.rate.energy < 5) v *= 1.6; if (t.br === 'planet' && f.rate.food < 2) v *= 1.7; if (atWar && (t.br === 'weapon' || t.br === 'defense')) v *= 1.35; if (t.id === 'ene2' && atWar) v *= 1.4; if (v > bs) { bs = v; b = t; } }
    if (b) C('research', { id: b.id });
  }
}
function needs(f) {
  const n = (r, tgt, low) => Math.max(0, Math.min(2.2, (tgt - f.rate[r]) / Math.max(12, tgt) + (f.res[r] < low ? 0.55 : 0) - (f.res[r] > f.stockCap * 0.6 ? 0.7 : 0))), k = f.systems.length;
  return { energy: n('energy', 14 + k, 90), minerals: n('minerals', 24 + k * 2, 120) * 0.95, alloys: n('alloys', 24 + k * 3, 120) * (0.8 + 0.4 * f.arch.mil), food: n('food', 4 + k * 0.4, 60), research: n('research', 14 + k * 2, 0) * (0.35 + 0.6 * f.arch.sci) };
}
export function sysValue(w, f, id, need) { const s = w.systems[id]; let v = 1 + s.lanes.length * 0.35; for (const p of s.planets) v += (p.hab + f.mod.hab > 0.34 ? 1.6 + p.hab : 0) + p.minerals * 0.09; for (const b of s.belts) v += b.minerals * 0.13; if (s.star === 'BH' || s.star === 'PSR') v += 1; if (need) v += (need.minerals || 0) * 0.5; return v; }

function stations(w, f, C, { need, atWar, reserve, threat, yards }) {
  const S = w.systems, own = f.systems; let active = 0; for (const id of own) active += S[id].build.length; if (active >= 1 + Math.floor(own.length / 4)) return;
  const has = k => own.reduce((a, id) => a + S[id].units.filter(u => u.cls === k).length, 0), col = own.filter(id => S[id].planets.some(p => p.colony)); f.hubs = has('trade'); const free = { minerals: f.res.minerals - reserve.minerals * 0.6, alloys: f.res.alloys - reserve.alloys * 0.5 };
  let b = null, bs = 0.12; const front = id => S[id].lanes.some(q => S[q].owner >= 0 && S[q].owner !== f.id), nYard = has('shipyard'), nDef = has('defense');
  for (const id of own) {
    const s = S[id]; if (s.siege || s.build.length || s.hot) continue; const isCol = col.includes(id), cap = id === f.capital;
    for (const type in STATIONS) {
      if (type === 'outpost' || w.canBuild(f.id, s, type)) continue; const D = STATIONS[type]; if ((D.cost.minerals || 0) > free.minerals || (D.cost.alloys || 0) > free.alloys) continue; const o = stationOutput(s, { cls: type }); let v = 0;
      for (const r in o) v += o[r] > 0 ? o[r] * need[r] / 9 : (f.rate[r] + o[r] < 0 && f.res[r] < 250 ? -2 : o[r] * 0.02); v -= D.up * need.energy * 0.12;
      if (type === 'farm') { const p = s.planets.find(x => x.colony); v = need.food * (0.6 + 0.6 * p.food); }
      if (type === 'solar') v *= 1.1; if (type === 'trade') v = (f.hubs < Math.ceil(col.length / 3) ? 0.5 + f.arch.econ * 0.7 : 0) * (f.partners || cap ? 1 : 0.6);
      if (type === 'shipyard') v = nYard < 1 ? 5 : nYard < 1 + own.length / 7 && isCol ? 0.95 : 0;
      if (type === 'defense') { const c = s.units.filter(u => u.cls === 'defense').length; v = (front(id) ? 0.34 + 0.45 * f.arch.defend : 0.08) * (0.4 + threat) * (isCol || s.lanes.length >= 4 ? 1.3 : 0.7) / (1 + c * 1.6); if (nDef > own.length * (0.25 + 0.5 * f.arch.defend)) v *= 0.25; }
      if (type === 'depot') v = !isCol && front(id) && !s.lanes.some(q => S[q].owner === f.id && S[q].units.some(u => u.cls === 'depot' || u.cls === 'shipyard')) ? 0.42 + (atWar ? 0.4 : 0) : 0;
      if (type === 'inhibitor') v = front(id) && s.lanes.length >= 3 ? 0.2 + 0.35 * f.arch.defend : 0;
      if (D.mega) v = has(type) >= 1 + Math.floor(own.length / 18) ? 0 : f.res.minerals > D.cost.minerals * 1.2 && !atWar || f.res.minerals > D.cost.minerals * 1.7 ? (type === 'habitat' ? 1 : type === 'collector' ? 0.7 + need.energy * 2 : 0.8 + 0.4 * f.arch.mil) : 0;
      if (type === 'habitat' && !isCol) v = 0; if (v > bs * (1 + w.rng.next() * 0.1)) { bs = v; b = { sys: id, type, planet: D.at === 'colony' || type === 'habitat' ? s.planets.findIndex(p => p.colony) : -1 }; }
    }
  }
  if (b) C('build', b);
}

function military(w, f, by, C, X) {
  const A = f.ai, S = w.systems, I = f.intel, { enemies, atWar, cooled } = X; const P = new Map(); let total = 0; for (const fl of by.mil) { const p = fleetPower(w, fl); P.set(fl.id, p); total += p; }
  const at = fl => fl.sys >= 0 ? fl.sys : fl.transit.b, used = new Set();
  // 集結点: 脅威に最も近い自国の拠点
  if (A.rally < 0 || S[A.rally].owner !== f.id || w.tick % 300 < 20) { let b = f.capital >= 0 ? f.capital : f.systems[0], bs = -1; for (const id of f.systems) { let sc = (S[id].units.some(u => u.cls === 'shipyard' || u.cls === 'depot') ? 1.2 : 0) + (id === f.capital ? 0.8 : 0); for (const q of S[id].lanes) { const o = I[q].owner; if (o >= 0 && o !== f.id) sc += w.war[f.id * 16 + o] ? 1.6 : 0.25; } if (id === A.rally) sc += 2.6; if (sc > bs) { bs = sc; b = id; } } A.rally = b; }
  for (const fl of by.mil) { // 損耗艦隊の後送
    if (fl.retreat || fl.engaged || fl.transit) { if (fl.retreat) used.add(fl.id); continue; } const U = unitsOf(w, fl); let h = 0, m = 0; for (const u of U) { h += u.hull + u.arm; m += u.hullMax + u.armMax; } const r = h / m, k = fl.orders[0]?.k;
    if (k === 'repair') { if (r > 0.93 || !f.systems.length || (fl.state === 'repair' && f.res.minerals < 5)) C('stop', { fleet: fl.id }); else used.add(fl.id); }
    else if (k === 'refit') { if (S[at(fl)].hot) C('stop', { fleet: fl.id }); else used.add(fl.id); }
    else if ((r < 0.58 || (fl.supply < 22 && !fl.supplied)) && !(S[at(fl)].siege?.by === f.id && r > 0.35 && fl.supply > 5)) { if (w.nearestBase(f.id, at(fl)) >= 0 && C('repair', { fleet: fl.id }).ok) used.add(fl.id); }
  }
  // 防衛
  const thr = []; for (const id of f.systems) if (I[id].foe > 0 || S[id].siege) thr.push({ id, p: I[id].foe, v: (id === f.capital ? 5 : 0) + (S[id].planets.some(p => p.colony) ? 3 : 1) }); for (const id of f.systems) if (!(I[id].foe > 0)) for (const q of S[id].lanes) if (I[q].vis && I[q].foe > 60 && S[q].owner !== f.id && !thr.some(t => t.id === id) && (id === f.capital)) thr.push({ id, p: I[q].foe * 0.7, v: 2 });
  for (const s of w.systems) if (s.owner >= 0 && s.owner !== f.id && w.treaty(s.owner, f.id) === 'alliance' && s.siege && I[s.id].vis) thr.push({ id: s.id, p: I[s.id].foe, v: 0.6 });
  thr.sort((a, b) => b.v - a.v); A.defending = null;
  for (const t of thr) {
    let sum = S[t.id].owner === f.id ? S[t.id].stPow || 0 : 0; const c = by.mil.filter(fl => !used.has(fl.id)).map(fl => ({ fl, d: w.dist[at(fl)][t.id] })).filter(o => o.d <= (t.v >= 5 ? 7 : t.v >= 3 ? 3 : 2) && (o.fl.orders[0]?.k !== 'attack' || (t.v >= 5 && o.d <= 4) || (t.v >= 3 && o.d <= 1 && !S[at(o.fl)].siege))).sort((a, b) => a.d - b.d), pick = [];
    for (const o of c) { pick.push(o.fl); sum += P.get(o.fl.id); if (sum > t.p * 1.35) break; } if (sum < t.p * (t.v >= 5 ? 0.35 : 0.7)) continue; if (!A.defending && pick.length) A.defending = t.id;
    for (const fl of pick) { used.add(fl.id); if (at(fl) === t.id && !fl.transit) { if (fl.orders.length && fl.orders[0].k !== 'guard') C('guard', { fleet: fl.id, sys: t.id }); } else if (!(fl.orders[0]?.k === 'guard' && fl.orders[0].sys === t.id)) C('guard', { fleet: fl.id, sys: t.id }); }
  }
  // 攻勢: 既存目標の継続
  A.targets = A.targets.filter(t => { const s = S[t.sys], o = I[t.sys].owner; t.end += 2 * (1 - s.pace); /* 会戦で時間が緩んだ分だけ期限を延ばす (この処理は 2 秒ごと) */ const fl = t.fleets.map(i => w.fleets.get(i)).filter(q => q && !used.has(q.id)); t.fleets = fl.map(q => q.id);
    if (o === f.id || s.owner === f.id) { fl.forEach(q => C('stop', { fleet: q.id })); return false; } if (o < 0 && I[t.sys].vis || o >= 0 && !w.war[f.id * 16 + o]) { fl.forEach(q => C('stop', { fleet: q.id })); return false; }
    if (s.siege && s.siege.by !== f.id && I[t.sys].vis && !w.war[f.id * 16 + s.siege.by] && s.siege.by !== f.id) { A.cool[t.sys] = w.time + 60; fl.forEach(q => C('stop', { fleet: q.id })); return false; }
    if (!fl.length) { A.cool[t.sys] = w.time + 45; return false; } const p = fl.reduce((a, q) => a + P.get(q.id), 0); if (I[t.sys].vis && I[t.sys].foe > p * 1.7 && !fl.some(q => q.engaged)) { A.cool[t.sys] = w.time + 50; fl.forEach(q => C('move', { fleet: q.id, sys: A.rally })); return false; }
    if (w.time > t.end && !(s.siege?.by === f.id)) { A.cool[t.sys] = w.time + 60; fl.forEach(q => C('stop', { fleet: q.id })); return false; }
    fl.forEach(q => used.add(q.id)); const need = I[t.sys].foe * (1.35 - 0.3 * f.arch.agg);
    if (t.phase === 'gather') { const here = fl.filter(q => q.sys === t.stage && q.state !== 'moving' || q.sys === t.stage && Math.hypot(q.avx, q.avz) < 3); const hp = here.reduce((a, q) => a + P.get(q.id), 0); if (here.length === fl.length || hp > Math.max(need, t.est) * 1.1 || (w.time - t.t > 45 && hp > need)) { t.phase = 'strike'; here.forEach(q => C('attack', { fleet: q.id, sys: t.sys })); t.fleets = here.map(q => q.id); fl.filter(q => !here.includes(q)).forEach(q => C('attack', { fleet: q.id, sys: t.sys })); t.fleets = fl.map(q => q.id); } }
    else for (const q of fl) if (!q.orders.length && !q.retreat) C('attack', { fleet: q.id, sys: t.sys });
    // 占領部隊の手配
    { const go = s.siege?.by === f.id && s.siege.prog >= 0.2, cols = I[t.sys].level >= 2 || I[t.sys].vis ? s.planets.filter(p => p.colony && p.colony.fac === s.owner) : []; if (cols.length) { let g = 0; for (const p of cols) g += (p.colony.gar ?? 10 + p.colony.pop * 0.9) * 1.2 - (s.siege?.troops[p.idx] || 0) * 1.05; let have = 0; for (const q of by.transport) if (q.orders[0]?.sys === t.sys || !q.orders.length) { have += unitsOf(w, q).reduce((a, u) => a + u.troops, 0); if (q.orders.length && q.orders[0].k === 'invade') continue; if (q.sys >= 0 && !q.retreat && go) C('invade', { fleet: q.id, sys: t.sys }); else if (!q.orders.length && q.sys >= 0 && q.sys !== t.stage && S[t.stage].owner === f.id) C('move', { fleet: q.id, sys: t.stage }); } for (const id of X.yards) for (const y of S[id].yard || []) if (y.cls === 'transport') have += 60; if (have < g && X.cnt('transport') < 5) X.order('transport', t.stage); } }
    return true; });
  for (const q of by.transport) if (q.orders[0]?.k === 'invade' && q.state === 'waiting' && w.time - q.lastProg > 25) { const h = w.nearestBase(f.id, at(q)); if (h >= 0 && h !== q.sys) C('move', { fleet: q.id, sys: h }); }
  // 進行中の攻勢へ増援を送る
  for (const t of A.targets) { if (t.phase !== 'strike') continue; let p = 0; for (const i of t.fleets) p += P.get(i) || 0; const nd = Math.max(I[t.sys].foe, t.est) * 1.8; for (const fl of by.mil.filter(q => !used.has(q.id) && !q.engaged && q.supply > 45 && idle(q) && w.dist[at(q)][t.sys] <= 6)) { if (p > nd) break; if (C('attack', { fleet: fl.id, sys: t.sys }).ok) { t.fleets.push(fl.id); used.add(fl.id); p += P.get(fl.id); } } }
  // 新目標の評価: 価値 × 成功確率 ÷ 距離
  const free = by.mil.filter(fl => !used.has(fl.id) && !fl.engaged && fl.supply > 45 && idle(fl)); const fp = free.reduce((a, fl) => a + P.get(fl.id), 0), maxT = by.mil.length > 5 && enemies.filter(g => !g.pirate).length !== 1 ? 2 : 1;
  if (free.length && A.targets.length < maxT && enemies.length) {
    let best = null, bs = 0.05; const from = at(free.reduce((a, b) => P.get(b.id) > P.get(a.id) ? b : a));
    for (let i = 0; i < S.length; i++) {
      const o = I[i].owner; if (o < 0 || !w.war[f.id * 16 + o] || cooled(i) || A.targets.some(t => t.sys === i)) continue; const G = w.factions[o]; let hop = 9; for (const id of f.systems) hop = Math.min(hop, w.dist[id][i]); if (hop > 2 || (hop > 1 && !f.supplyMap[i] && !S[i].lanes.some(q => f.supplyMap[q]))) continue;
      const age = w.time - I[i].t; let est = I[i].foe; if (age > 15) est = Math.max(est, 15 + G.power / Math.max(1, G.systems.length) * 0.8); est = Math.max(12, est); for (const q of S[i].lanes) if (I[q].vis && q !== i) est += I[q].foe * 0.25; const ratio = fp / est, win = Math.max(0, Math.min(1, (ratio - (1.02 - 0.35 * f.arch.agg)) * 1.5)); if (win <= 0) continue;
      let v = sysValue(w, f, i, null) * 0.5 + (S[i].planets.some(p => p.colony) ? 3 : 0) + (i === G.capital ? 3 : 0); if (I[i].vis) for (const u of S[i].units) if (u.st) v += u.cls === 'shipyard' ? 1.5 : u.cls === 'depot' ? 0.8 : 0.2; if (G.pirate) v *= atWar ? 0.5 : 1.1; if (!f.supplyMap[i] && !S[i].lanes.some(q => f.supplyMap[q])) v *= 0.4;
      const sc = v * win / (1 + hop * 0.9 + w.dist[from][i] * 0.35) * (1 + 0.15 * w.rng.next()); if (sc > bs) { bs = sc; best = { sys: i, est }; }
    }
    if (best) {
      const c = free.map(fl => ({ fl, d: w.dist[at(fl)][best.sys] })).sort((a, b) => a.d - b.d); let sum = 0; const pick = []; for (const o of c) { pick.push(o.fl); sum += P.get(o.fl.id); if (sum > best.est * (2.6 - 0.6 * f.arch.agg) && sum > 60) break; }
      let stage = -1, sd = 1e9; const lead = pick.reduce((a, b) => P.get(b.id) > P.get(a.id) ? b : a); for (const id of f.systems) { const d = w.dist[id][best.sys] * 2 + w.dist[id][at(lead)] * 1.2; if (d < sd && !S[id].siege) { sd = d; stage = id; } } if (stage >= 0) { const t = { sys: best.sys, est: best.est, t: w.time, fleets: pick.map(q => q.id), stage, phase: 'gather', end: w.time + 130 + 20 * w.dist[at(pick[pick.length - 1])][best.sys] }; if (pick.length === 1) { t.phase = 'strike'; if (!C('attack', { fleet: pick[0].id, sys: best.sys }).ok) { A.cool[best.sys] = w.time + 60; t.phase = 'x'; } } else pick.forEach(q => { if (q.sys !== stage) C('move', { fleet: q.id, sys: stage }); }); if (t.phase !== 'x') { A.targets.push(t); pick.forEach(q => used.add(q.id)); } }
    }
  }
  // 残り: 合流・改装・再配置
  const rest = by.mil.filter(fl => !used.has(fl.id) && !fl.engaged && fl.sys >= 0 && idle(fl)); for (const fl of rest) {
    if (fl.dead) continue; const s = S[fl.sys], m = rest.find(q => q !== fl && !q.dead && q.sys === fl.sys && q.ids.length + fl.ids.length <= 15 && q.ids.length >= fl.ids.length); if (m) { C('merge', { fleet: fl.id, target: m.id }); fl.role = ''; m.role = 'rally'; rest.splice(rest.indexOf(m), 1); continue; }
    if (!thr.length && f.res.alloys > 160 && !A.targets.length && s.units.some(u => u.cls === 'shipyard' || u.cls === 'megayard')) { const ft = f.tier.w + f.tier.a + f.tier.s + f.tier.e, U = unitsOf(w, fl); if (U.some(u => ft - (u.tier.w + u.tier.a + u.tier.s + u.tier.e) >= 2)) { C('refit', { fleet: fl.id }); continue; } }
    if (fl.sys !== A.rally && w.time - (fl.rallyT || -99) > 40) { fl.rallyT = w.time; if (fl.ids.length >= 3 || w.dist[fl.sys][A.rally] < 5) C('move', { fleet: fl.id, sys: A.rally }); }
  }
  const T = A.targets[0]; const nm = i => S[i].name; const war = enemies.filter(g => !g.pirate);
  A.goal = A.defending !== null && A.defending !== undefined ? `${nm(A.defending)}の防衛` : T ? (T.phase === 'gather' ? `${nm(T.sys)}侵攻に向け集結中` : S[T.sys].siege?.by === f.id ? `${nm(T.sys)}の占領` : `${nm(T.sys)}への侵攻`) : war.length ? `対${war[0].name}戦の戦力再建` : A.expandOpts > 0 ? '周辺星系への進出' : A.threat > 1 ? '軍備の拡張' : '国力の充実';
}

function civilRoutine(w, f, by, C, manual) {
  const S = w.systems, own = f.systems; f.partners = 0;
  const hubs = own.filter(id => S[id].units.some(u => u.cls === 'trade' && !u.disabled)), ends = []; for (const id of own) if (S[id].planets.some(p => p.colony)) ends.push(id);
  for (const g of w.factions) if (g !== f && g.alive && !g.pirate && ['trade', 'alliance', 'friendly'].includes(w.treaty(f.id, g.id)) && g.capital >= 0) ends.push(g.capital); f.hubs = hubs.length; f.partners = hubs.length ? ends.length - 1 : 0;
  for (const fl of by.trader) if (!fl.orders.length && fl.sys >= 0 && hubs.length && !fl.retreat) { const a = w.rng.pick(hubs), c = ends.filter(e => e !== a && w.dist[a][e] <= 9); if (c.length) { c.sort((x, y) => w.dist[a][y] - w.dist[a][x]); C('trade', { fleet: fl.id, a, b: w.rng.chance(0.6) ? c[0] : w.rng.pick(c) }); } }
  const mines = own.filter(id => S[id].units.some(u => u.cls === 'mining' && !u.disabled) && !S[id].siege); for (const fl of by.miner) if (!fl.orders.length && fl.sys >= 0 && mines.length) { const load = {}; for (const q of by.miner) if (q.orders[0]) load[q.orders[0].sys] = (load[q.orders[0].sys] || 0) + 1; const m = mines.slice().sort((a, b) => (load[a] || 0) * 3 + w.dist[fl.sys][a] - (load[b] || 0) * 3 - w.dist[fl.sys][b])[0]; C('mine', { fleet: fl.id, sys: m }); }
  if (manual) return;
  for (const fl of by.salvager) if (!fl.orders.length && fl.sys >= 0) { let b = -1, bv = 14; for (let i = 0; i < S.length; i++) { if (!f.intel[i].vis || S[i].hot || w.dist[fl.sys][i] > 4 || (S[i].owner >= 0 && S[i].owner !== f.id && !w.war[f.id * 16 + S[i].owner])) continue; const v = S[i].wrecks.reduce((a, q) => a + q.val, 0) / (1 + w.dist[fl.sys][i] * 0.5); if (v > bv) { bv = v; b = i; } } if (b >= 0) C('salvage', { fleet: fl.id, sys: b }); }
  for (const fl of by.supply) if (!fl.orders.length) { const t = by.mil.filter(q => !q.supplied && q.supply < 70 && !q.retreat).sort((a, b) => a.supply - b.supply)[0]; if (t) C('resupply', { fleet: fl.id, target: t.id }); }
}

// 停滞検知: 正常な移動・建造は state/lastProg で除外し、本当に進まない命令だけを再評価する
function watchdog(w, f, by, C) {
  const A = f.ai; A.stall = 0;
  for (const k in by) for (const fl of by[k]) {
    if (fl.transit || fl.engaged || !fl.orders.length || fl.manual && w.time - fl.lastProg < 90) continue; const o = fl.orders[0], age = w.time - fl.lastProg, stuck = fl.state === 'blocked' || fl.state === 'waiting', lim = stuck ? 18 : o.k === 'attack' ? 70 : 55;
    if (age > 6 && stuck) A.stall++; if (age > lim && !['guard', 'trade', 'mine', 'repair', 'refit', 'escort'].includes(o.k)) { C('stop', { fleet: fl.id }); if (o.sys !== undefined) A.cool[o.sys] = w.time + 60; fl.lastProg = w.time; A.resets++; }
  }
  if (w.time - A.lastAct > 40) { A.targets = []; A.cool = {}; A.lastAct = w.time; A.resets++; }
}

function pirateAI(w, f, by, C) {
  const S = w.systems, I = f.intel; f.ai.goal = '略奪';
  const yards = f.systems.filter(id => S[id].units.some(u => u.cls === 'shipyard' && !u.disabled)); for (const id of yards) if (!(S[id].yard || []).length && f.capUsed < 16 + 6 * f.systems.length && f.res.alloys > 40) C('ship', { sys: id, cls: w.rng.pick(['corvette', 'corvette', 'destroyer', 'frigate']) });
  for (const fl of by.mil) {
    if (fl.engaged || fl.retreat || !idle(fl) || fl.sys < 0) continue; const p = fleetPower(w, fl), m = by.mil.find(q => q !== fl && q.sys === fl.sys && idle(q)); if (m && m.ids.length + fl.ids.length < 9 && !m.dead) { C('merge', { fleet: fl.id, target: m.id }); continue; }
    if (S[fl.sys].owner === f.id && p > 45 && w.rng.chance(0.09)) { let b = -1, bs = 0; for (const q of S[fl.sys].lanes) for (const i of [q, ...S[q].lanes]) { const o = S[i].owner; if (o < 0 || o === f.id || !I[q].vis) continue; const e = I[i].vis ? I[i].foe : 60, sc = p / (e + 20) * w.rng.range(0.6, 1.2) * (S[i].units.length ? 1.2 : 1); if (sc > bs && sc > 0.55) { bs = sc; b = i; } } if (b >= 0) C('attack', { fleet: fl.id, sys: b }); }
    else if (S[fl.sys].owner !== f.id && f.systems.length) C('move', { fleet: fl.id, sys: f.systems.slice().sort((a, b) => w.dist[fl.sys][a] - w.dist[fl.sys][b])[0] });
  }
}
