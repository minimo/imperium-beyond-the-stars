// 外交: 感情値・協定・開戦/講和/降伏/同盟
import { TREATY } from './data.js';

export function initDiplo(w) {
  const n = w.factions.length, pi = n - 1; w.op = new Float32Array(256); w.tre = []; w.offers = []; w.border = new Uint8Array(256);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    if (b === pi) { set(w, a, b, 'war', 0); continue; }
    const v = w.rng.range(-22, 18) + (w.factions[a].arch.diplo + w.factions[b].arch.diplo - 1) * 22; w.op[a * 16 + b] = w.op[b * 16 + a] = v; set(w, a, b, v > 30 ? 'friendly' : v < -32 ? 'hostile' : 'neutral', 0);
  }
}
function set(w, a, b, k, dur) { const o = { k, since: w.time, until: dur ? w.time + dur : 0 }; w.tre[a * 16 + b] = w.tre[b * 16 + a] = o; w.war[a * 16 + b] = w.war[b * 16 + a] = k === 'war' ? 1 : 0; }
export function setTreaty(w, a, b, k, dur = 0) { set(w, a, b, k, dur); }

export function declareWar(w, a, b, joined) {
  const A = w.factions[a], B = w.factions[b]; if (!A || !B || a === b || !A.alive || !B.alive || A.pirate || B.pirate) return false; const k = w.treaty(a, b);
  if (['war', 'truce', 'nap', 'trade', 'alliance'].includes(k)) return false;
  set(w, a, b, 'war'); w.wars.push({ id: w.nextId++, a, b, t: w.time, score: 0, end: 0, result: '', heat: w.time, name: `${A.name}・${B.name}戦争` }); if (w.wars.length > 60) w.wars.splice(w.wars.findIndex(x => x.end), 1);
  A.stats.wars++; B.stats.wars++; w.opinion(a, b, -45); w.opinion(b, a, -60); w.log('war', B.capital, [a, b], joined ? `${A.name}が${B.name}との戦争に参戦` : `${A.name}が${B.name}に宣戦布告`, 5);
  if (!joined) for (const C of w.factions) if (C.alive && !C.pirate && C.id !== a && C.id !== b && w.treaty(C.id, b) === 'alliance' && w.treaty(C.id, a) !== 'alliance') { const k2 = w.treaty(C.id, a); if (k2 !== 'war' && (C.id !== w.player || w.playerAuto) && w.rng.chance(0.75)) { if (['nap', 'trade', 'truce'].includes(k2)) set(w, C.id, a, 'neutral'); declareWar(w, C.id, a, true); } }
  // 他国の警戒
  for (const C of w.factions) if (C.alive && !C.pirate && C.id !== a && C.id !== b) w.opinion(C.id, a, -5 - 6 * C.arch.diplo);
  return true;
}
export function makePeace(w, a, b, text, dur = 140) { const r = w.wars.find(x => !x.end && ((x.a === a && x.b === b) || (x.a === b && x.b === a))); if (r) { r.end = w.time; r.result = text; } set(w, a, b, 'truce', dur); w.opinion(a, b, 14); w.opinion(b, a, 14); w.log('peace', w.factions[a].capital, [a, b], `${w.factions[a].name}と${w.factions[b].name}が停戦 (${text})`, 4); }

// 相手国 AI が提案を受け入れるか
function evalOffer(w, from, to, k) {
  const F = w.factions[from], T = w.factions[to], op = w.op[to * 16 + from], cur = w.treaty(from, to), D = T.arch.diplo;
  if (k === 'peace') { if (cur !== 'war') return false; const r = warOf(w, from, to), sc = r ? (r.a === to ? r.score : -r.score) : 0, dur = w.time - (r?.t || 0); const ratio = T.power / Math.max(1, F.power); return sc < -4 || dur > 240 + 160 * T.arch.agg || (ratio < 0.7 && dur > 80) || (sc > 20 && dur > 140 && T.arch.agg < 0.5); }
  if (cur === 'war' || cur === 'truce') return false; const common = w.factions.some(c => !c.pirate && c.alive && w.war[from * 16 + c.id] && w.war[to * 16 + c.id]) ? 22 : 0;
  if (k === 'nap') return op + 30 * D + common > 4; if (k === 'trade') return op + 34 * T.arch.econ > 18; if (k === 'alliance') return op + common + (F.power / Math.max(1, T.power) > 0.5 ? 8 : -8) > 46; if (k === 'friendly') return op > 8; return false;
}
const warOf = (w, a, b) => w.wars.find(x => !x.end && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
export function propose(w, from, to, k) {
  const T = w.factions[to], F = w.factions[from]; if (!T || !T.alive || T.pirate || from === to || !['peace', 'nap', 'trade', 'alliance', 'friendly'].includes(k)) return '提案できない'; const cur = w.treaty(from, to); if (cur === k) return '締結済み'; if (k === 'peace' && cur !== 'war') return '交戦していない'; if (k !== 'peace' && (cur === 'war' || cur === 'truce')) return '交戦または停戦中'; if ((k === 'nap' && (cur === 'trade' || cur === 'alliance')) || (k === 'trade' && cur === 'alliance')) return '上位の協定がある';
  if (to === w.player && !w.playerAuto) { if (!w.offers.some(o => o.from === from)) { w.offers.push({ from, k, until: w.time + 45 }); w.log('offer', F.capital, [from, to], `${F.name}が${k === 'peace' ? '停戦' : TREATY[k]}を提案`, 3); } return false; }
  if (!evalOffer(w, from, to, k)) { w.opinion(to, from, -1.5); return false; } accept(w, from, to, k); return true;
}
export function accept(w, from, to, k) {
  const F = w.factions[from], T = w.factions[to]; if (k === 'peace') { makePeace(w, from, to, '白紙和平'); return; }
  set(w, from, to, k, { nap: 200, trade: 260, alliance: 420 }[k] || 0); w.opinion(from, to, 10); w.opinion(to, from, 10); w.log('diplo', F.capital, [from, to], `${F.name}と${T.name}が${TREATY[k]}を締結`, k === 'alliance' ? 4 : 2);
}

export function diploTick(w) {
  const n = w.factions.length, N = w.systems.length, B = w.border; B.fill(0); w.offers = w.offers.filter(o => o.until > w.time && w.factions[o.from].alive);
  for (const L of w.laneList) { const a = w.systems[L.a].owner, b = w.systems[L.b].owner; if (a >= 0 && b >= 0 && a !== b) { B[a * 16 + b] += 2; B[b * 16 + a] += 2; } }
  // 無主の星系を1つ挟んだ相手も国境を争う
  for (const s of w.systems) if (s.owner < 0 || w.factions[s.owner].pirate) for (const x of s.lanes) for (const y of s.lanes) { const a = w.systems[x].owner, b = w.systems[y].owner; if (a >= 0 && b >= 0 && a !== b) B[a * 16 + b]++; }
  const alive = w.factions.filter(f => f.alive && !f.pirate), top = alive.reduce((a, b) => b.power + b.systems.length * 25 > a.power + a.systems.length * 25 ? b : a, alive[0]); if (alive.length < 2) return;
  const avg = alive.reduce((a, f) => a + f.power, 0) / alive.length, late = Math.min(2, w.time / 1000), dominance = top.systems.length / N, era = Math.max(0, Math.min(1, (w.time - 700) / 1300)); // era: 長期化に伴う国力の疲弊
  for (const a of alive) {
    for (const b of alive) {
      if (a === b) continue; const i = a.id * 16 + b.id, k = w.treaty(a.id, b.id), T = w.tre[i], bd = Math.min(4, B[i] * 0.6);
      let t = (a.arch.diplo + b.arch.diplo - 1) * 16 - bd * (4 + 5 * a.arch.expand) - late * 6; if (k === 'trade') t += 28; if (k === 'nap') t += 14; if (k === 'alliance') t += 42; if (k === 'war') t -= 50; if (b === top && dominance > 0.22) t -= 24 * a.arch.diplo + 30 * (dominance - 0.2);
      if (a !== top && b !== top && dominance > 0.24) t += 22; for (const c of alive) if (c !== a && c !== b && w.war[a.id * 16 + c.id] && w.war[b.id * 16 + c.id]) t += 24;
      // 国境への艦隊配備は緊張を高める
      let mass = 0; if (bd) for (const sid of b.systems) if (w.systems[sid].pow[b.id] > 90 && w.systems[sid].lanes.some(q => w.systems[q].owner === a.id)) mass++; t -= Math.min(16, mass * 5);
      w.op[i] += (t - w.op[i]) * 0.035 + w.rng.gauss() * 0.7;
      if (a.id > b.id) continue; if (T.until && w.time > T.until) set(w, a.id, b.id, 'neutral'); const m = (w.op[i] + w.op[b.id * 16 + a.id]) / 2;
      if (k === 'neutral' && m > 34) set(w, a.id, b.id, 'friendly'); else if (k === 'neutral' && m < -36) { set(w, a.id, b.id, 'hostile'); w.log('diplo', a.capital, [a.id, b.id], `${a.name}と${b.name}の関係が敵対的に`, 1); } else if (k === 'friendly' && m < 12) set(w, a.id, b.id, 'neutral'); else if (k === 'hostile' && m > -18) set(w, a.id, b.id, 'neutral');
    }
  }
  for (const a of alive) {
    if (!a.alive || (a.id === w.player && !w.playerAuto)) continue; const A = a.arch, wars = alive.filter(b => w.war[a.id * 16 + b.id]), enemyP = wars.reduce((s, b) => s + b.power, 0), agg = A.agg * (0.75 + 0.35 * late);
    // --- 降伏・講和 ---
    for (const b of wars) {
      if (!a.alive || !b.alive) continue; const r = warOf(w, a.id, b.id); if (!r) continue; const sc = r.a === a.id ? r.score : -r.score, dur = w.time - r.t, ratio = a.power / Math.max(1, enemyP), frac = a.systems.length / Math.max(1, a.stats.max);
      const capLost = a.stats.lostSys > 0 && (a.capital < 0 || a.systems.length <= 2);
      if (a.id !== w.player && sc < -8 && ((capLost && ratio < 0.6 + 0.2 * era) || (frac < 0.5 + 0.22 * era && ratio < 0.35 + 0.3 * era) || (sc < -45 + 24 * era && ratio < 0.3 + 0.25 * era)) && b.power === Math.max(...wars.map(x => x.power))) { r.end = w.time; r.result = `${a.name}の降伏`; w.log('surrender', a.capital >= 0 ? a.capital : b.capital, [a.id, b.id], `${a.name}が${b.name}に降伏`, 5); w.annex(a.id, b.id); break; }
      if (dur > 60 && sc < -14 && ratio < 0.6 && w.rng.chance(0.12 + 0.12 * A.diplo)) { // 領土割譲による停戦
        const c = a.systems.filter(id => id !== a.capital && w.systems[id].lanes.some(q => w.systems[q].owner === b.id)); const acc = b.id !== w.player || w.playerAuto; const greed = b.arch.agg * 0.55 + (ratio < 0.25 ? 0.25 : 0) + (alive.length <= 3 ? 0.3 : 0) + era * 0.35; if (acc && c.length && !w.rng.chance(greed)) { const k = Math.min(c.length, sc < -30 ? 3 : 2); for (let i = 0; i < k; i++) cede(w, w.systems[c[i]], b.id); makePeace(w, a.id, b.id, `${a.name}が${k}星系を割譲`, 170); continue; }
        if (!acc) propose(w, a.id, b.id, 'peace');
      }
      const stale = w.time - r.heat; if (dur > 200 + 160 * era && ((Math.abs(sc) < 10 && w.rng.chance(0.05 + 0.08 * A.diplo)) || stale > 120) && w.rng.chance(0.5)) propose(w, a.id, b.id, 'peace');
    }
    if (!a.alive) continue; if (w.time < 45) continue;
    // --- 開戦 --- 勝算・国境・資源競争・性格
    if (wars.length < (agg > 0.7 ? 2 : 1) + (era > 0.8 && a === top ? 1 : 0) && w.time > (a.ai.warCool || 0)) {
      let best = null, bs = 0; for (const b of alive) {
        const k = w.treaty(a.id, b.id); if (a === b || !(k === 'neutral' || k === 'hostile' || k === 'friendly' && alive.length < 4) || !B[a.id * 16 + b.id]) continue; let foe = b.power * (0.92 + 0.16 * w.rng.next()); for (const c of alive) if (c !== a && c !== b && w.treaty(c.id, b.id) === 'alliance') foe += c.power * 0.6; let me = a.power; for (const c of alive) if (c !== a && c !== b && w.war[c.id * 16 + b.id]) me += c.power * 0.4;
        const ratio = me / Math.max(20, foe + enemyP), want = 1.12 - agg * 0.5; if (ratio < want) continue;
        const blocked = a.ai.expandOpts === 0 ? 0.35 : 0, sc = agg * 0.8 + (ratio - want) * 0.5 - w.op[a.id * 16 + b.id] / 110 + blocked + (k === 'hostile' ? 0.25 : 0) + (b.systems.length > a.systems.length ? 0.1 : 0) + late * 0.22; if (sc > bs) { bs = sc; best = b; }
      }
      if (best && bs > 0.48 - 0.12 * late && w.rng.chance(0.07 + 0.2 * agg + 0.06 * late)) { declareWar(w, a.id, best.id); a.ai.warCool = w.time + 100; continue; }
    }
    // --- 協定 ---
    if (w.rng.chance((0.1 + 0.16 * A.diplo) * (1.1 - 0.4 * late))) {
      const c = alive.filter(b => b !== a && ['neutral', 'friendly', 'nap', 'trade'].includes(w.treaty(a.id, b.id))); if (!c.length) continue; const b = w.rng.pick(c), op = w.op[a.id * 16 + b.id], k = w.treaty(a.id, b.id), threat = b !== top && a !== top && (dominance > 0.22 || top.power > avg * 1.6);
      if (alive.length > 3 && (threat || wars.length) && op > 24 - 18 * A.diplo && k !== 'alliance') propose(w, a.id, b.id, 'alliance'); else if (op > 8 && A.econ > 0.4 && k !== 'trade') propose(w, a.id, b.id, 'trade'); else if (op > -14 && (wars.length || A.defend > 0.5) && k === 'neutral') propose(w, a.id, b.id, 'nap');
    }
    // 終盤や関係悪化では協定が破綻する
    for (const b of alive) if (b !== a) { const k = w.treaty(a.id, b.id), op = w.op[a.id * 16 + b.id], age = w.time - w.tre[a.id * 16 + b.id].since; if (['nap', 'trade', 'alliance'].includes(k) && age > 80 && (op < -14 || (alive.length <= 3 && age > 200 && w.rng.chance(0.1)) || (late > 1 && w.rng.chance(0.008 + 0.012 * agg)))) { set(w, a.id, b.id, 'neutral'); w.opinion(b.id, a.id, -24); w.log('diplo', a.capital, [a.id, b.id], `${a.name}が${b.name}との${TREATY[k]}を破棄`, 2); } }
    // 同盟国の戦争へ参戦
    for (const b of alive) if (b !== a && w.treaty(a.id, b.id) === 'alliance') for (const c of alive) if (c !== a && w.war[b.id * 16 + c.id] && ['neutral', 'hostile'].includes(w.treaty(a.id, c.id)) && wars.length < 1 && a.power + b.power > c.power * 0.9 && w.rng.chance(0.1)) { declareWar(w, a.id, c.id, true); break; }
  }
}
function cede(w, s, to) { const old = s.owner; s.owner = to; s.siege = null; s.build = []; s.constr = null; s.yard = null; for (const u of s.units) if (u.st && u.fac === old) u.fac = to; for (const p of s.planets) if (p.colony) { p.colony.fac = to; p.colony.unrest = 0.5; delete p.colony.gar; } w.factions[to].intel[s.id].level = 2; w.refreshSystems(); }
