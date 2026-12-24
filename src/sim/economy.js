// 経済: 産出・維持費・人口・交易。毎秒 1 回更新 (表示値は「月あたり」= 10 秒)。
import { SHIPS, STATIONS, STARS, MONTH } from './data.js';
import { rangePower } from './units.js';

export function moduleInit(f) { f.mod = { energy: 0, minerals: 0, alloys: 0, food: 0, research: 0, build: 1, hab: 0, pop: 0, supply: 0, trade: f.arch.econ > 0.9 ? 0.25 : 0 }; }
export const popCap = (f, s, p) => { const hab = Math.min(1.1, p.hab + f.mod.hab); let c = Math.max(3, hab * 26 * (p.r / 3)) * (1 + f.mod.pop); if (s.units.some(u => u.cls === 'habitat' && !u.disabled && u.orb.p === p.idx)) c += 45; return c; };

export function stationOutput(s, u) { // 施設1基の月産
  const lum = STARS[s.star].lum;
  switch (u.cls) {
    case 'outpost': return { energy: 3, minerals: 1.5 };
    case 'mining': { const m = s.belts.length ? Math.max(...s.belts.map(b => b.minerals)) : Math.max(4, ...s.planets.map(p => p.minerals)); return { minerals: m * 1.3 }; }
    case 'solar': return { energy: 13 * Math.sqrt(lum) };
    case 'refinery': return { minerals: -6, alloys: 6.5 };
    case 'factory': return { minerals: -8, alloys: 11 };
    case 'lab': return { research: 7 };
    case 'trade': return { energy: 7 };
    case 'collector': return { energy: 95 * Math.sqrt(lum) };
    case 'habitat': return { research: 12, energy: 6 };
    case 'megayard': return {};
    default: return {};
  }
}
export function systemOutput(w, s, f) {
  const o = { energy: 0, minerals: 0, alloys: 0, food: 0, research: 0 };
  for (const u of s.units) if (u.st && !u.disabled && u.fac === s.owner) {
    const q = stationOutput(s, u); for (const k in q) o[k] += q[k] * (q[k] > 0 ? 1 + (f.mod[k] || 0) : 1); o.energy -= STATIONS[u.cls].up;
    if (u.cls === 'farm') { const p = s.planets.find(x => x.colony); o.food += 11 * (p ? 0.45 + 0.65 * p.food : 0.5) * (1 + f.mod.food); }
  }
  for (const p of s.planets) if (p.colony && p.colony.fac === s.owner) {
    const c = p.colony, e = c.pop * (1 - 0.6 * c.unrest); o.energy += e * 0.17 * (1 + f.mod.energy); o.minerals += e * 0.15 * (1 + f.mod.minerals); o.alloys += e * 0.16 * (1 + f.mod.alloys); o.research += e * 0.17 * (1 + f.mod.research); o.food += e * 0.34 * p.food * (1 + f.mod.food) - c.pop * 0.29;
  }
  if (s.star === 'BH' || s.star === 'PSR' || s.star === 'NS') o.research += 4;
  return o;
}
export function econTick(w, f, dt) {
  const o = { energy: 0, minerals: 0, alloys: 0, food: 0, research: 0 }; let pop = 0, cap = f.pirate ? 14 : 38, yards = 0, cols = 0;
  for (const id of f.systems) {
    const s = w.systems[id], q = systemOutput(w, s, f), k = s.siege || (s.hot && w.foePower(s, f.id) > s.pow[f.id]) ? 0.25 : 1; for (const r in q) o[r] += q[r] > 0 ? q[r] * k : q[r];
    for (const u of s.units) if (u.st && u.fac === f.id) { if (u.cls === 'shipyard') cap += 4; else if (u.cls === 'megayard') cap += 12; else if (u.cls === 'defense') cap += 1; }
    cap += 1.1;
    for (const p of s.planets) if (p.colony && p.colony.fac === f.id) {
      const c = p.colony; cols++; const pc = popCap(f, s, p);
      if (dt) {
        c.unrest = Math.max(0, c.unrest - (s.siege ? 0 : 0.006)); if (c.gar !== undefined && !s.siege) { c.gar += 0.3; if (c.gar > 10 + c.pop * 0.9) delete c.gar; }
        const g = f.short.food ? -0.004 : 0.0085 * (1 - c.pop / pc) * (1 - c.unrest); c.pop = Math.max(1, c.pop * (1 + g * dt));
        const n = s.units.reduce((a, u) => a + (u.st && u.orb.p === p.idx ? 1 : 0), 0); const dev = Math.min(1, c.pop / 42 + n * 0.045); c.dev += (dev - c.dev) * 0.05;
      } pop += c.pop; cap += c.pop * 0.12;
    }
  }
  let used = 0, up = 0, power = 0; const counts = {};
  for (const fl of w.fleets.values()) if (fl.fac === f.id) for (const id of fl.ids) { const u = w.units.get(id); if (!u) continue; const D = SHIPS[u.cls]; used += D.cap; up += D.up * (u.mil ? 0.72 : 0.8); counts[u.cls] = (counts[u.cls] || 0) + 1; if (u.mil) power += rangePower(u); }
  const n = f.systems.length, over = Math.max(0, used / cap - 1); f.upFleet = up * (1 + over * 1.5); f.upAdmin = Math.pow(n, 1.35) * 0.34 + cols * 0.8;
  if (f.pirate) { f.upFleet *= 0.5; f.upAdmin = 0; o.energy += 4 * n; }
  else if (f.capital >= 0) { o.energy += 13; o.minerals += 7; o.alloys += 5; o.food += 3; o.research += 5; } // 首都行政府の基礎産出
  o.energy -= f.upFleet + f.upAdmin; o.food -= used * 0.02;
  f.pop = pop; f.power = power; f.capUsed = used; f.capMax = cap; f.counts = counts; f.cols = cols; f.base = o;
  for (const r in o) { f.gainAvg[r] += (f.gain[r] * MONTH - f.gainAvg[r]) * 0.06; if (r === 'research') f.res.research += f.gain[r]; f.gain[r] = 0; f.rate[r] = o[r] + f.gainAvg[r]; }
  if (!dt) return; const eff = f.short.energy ? 0.75 : 1;
  for (const r in o) f.res[r] += o[r] * (o[r] > 0 && r !== 'energy' ? eff : 1) / MONTH * dt;
  // 鉱物不足なら精錬は止まる
  if (f.res.minerals < 0) { f.res.alloys = Math.max(0, f.res.alloys + f.res.minerals * 0.9); f.res.minerals = 0; }
  const lim = 600 + 70 * n; f.stockCap = lim; for (const r of ['energy', 'minerals', 'alloys', 'food']) f.res[r] = Math.min(lim, f.res[r]);
  const se = f.short.energy; if (f.res.energy < 0) { f.res.energy = 0; f.short.energy = 1; } else if (f.res.energy > 25) f.short.energy = 0;
  if (!se && f.short.energy && f.id === w.player) w.log('short', f.capital, [f.id], 'エネルギー不足 — 施設効率が低下', 2);
  const sf = f.short.food; if (f.res.food < 0) { f.res.food = 0; f.short.food = 1; } else if (f.res.food > 15) f.short.food = 0;
  if (!sf && f.short.food && f.id === w.player) w.log('short', f.capital, [f.id], '食料不足 — 人口が減少', 2);
}
