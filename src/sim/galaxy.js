// 銀河の手続き生成: 天の川銀河型の棒と渦状腕・空洞・星雲・ハイパーレーン・恒星系の中身・国家の初期配置
import { STARS, PLANETS, STAR_NAMES, NAME_ROOTS, NAME_NEW, NAME_TAIL, ARCHETYPES, COLORS, PIRATE_COLOR, LU } from './data.js';

function makeNames(rng, n) {
  const pool = [], used = new Set();
  const add = s => { if (!used.has(s)) { used.add(s); pool.push(s); } };
  for (const s of rng.shuffle(STAR_NAMES.slice())) add(s);
  const special = [];
  for (const r of NAME_ROOTS) special.push(r + rng.pick(NAME_TAIL));
  for (const r of NAME_NEW) special.push('NEW ' + r);
  rng.shuffle(special);
  const out = [];
  while (out.length < n) {
    const r = rng.next();
    if (r < 0.62 && pool.length) out.push(pool.pop());
    else if (r < 0.85 && special.length) out.push(special.pop());
    else {
      const b = rng.pick(STAR_NAMES), k = rng.next();
      const s = k < 0.35 ? `${b}-${rng.int(12, 480)}` : k < 0.6 ? `${b} ${rng.pick(['PRIME', 'MINOR', 'MAJOR', 'DEEP', 'STATION'])}` : `${b} ${rng.pick(['II', 'III', 'IV', 'VII', 'IX'])}`;
      if (!used.has(s)) { used.add(s); out.push(s); }
    }
  }
  return out;
}

export function planetPos(p, time, out) {
  const a = p.phase + time * p.w;
  out.x = Math.cos(a) * p.orbit; out.z = Math.sin(a) * p.orbit;
  out.y = Math.sin(a + p.node) * p.incl * p.orbit;
  return out;
}

function genPlanets(rng, sys) {
  const S = STARS[sys.star];
  let n = rng.weighted({ 0: 5, 1: 8, 2: 14, 3: 20, 4: 20, 5: 15, 6: 10, 7: 5, 8: 3 }) | 0;
  if (sys.star === 'BH' || sys.star === 'PSR' || sys.star === 'NS') n = Math.min(n, 2);
  let r = sys.starR + rng.range(17, 26);
  if (sys.star === 'BIN') r += 12;
  if (sys.star === 'BH') r += 26;
  const beltAt = n >= 2 && rng.chance(0.55) ? rng.int(1, n) : (rng.chance(0.3) ? n : -1);
  for (let i = 0; i <= n; i++) {
    if (i === beltAt) { sys.belts.push({ r: r + 5, width: rng.range(7, 13), minerals: rng.range(5, 12), seed: rng.int(1, 1e6) }); r += 20; }
    if (i === n) break;
    const heat = S.lum / Math.pow(r / 42, 2);
    const type = heat > 2.4 ? rng.weighted({ lava: 5, barren: 4, toxic: 1 })
      : heat > 1.25 ? rng.weighted({ barren: 3, desert: 4, toxic: 3, lava: 1 })
      : heat > 0.42 ? rng.weighted({ terran: 4, ocean: 2.4, desert: 2.6, toxic: 1, barren: 1.2 })
      : heat > 0.2 ? rng.weighted({ gas: 5, ice: 3, barren: 1, terran: 0.6 })
      : rng.weighted({ gas: 3.4, ice: 5, barren: 1.4 });
    addPlanet(rng, sys, type, r);
    r += rng.range(15, 22) + (type === 'gas' ? 7 : 0);
  }
  sys.extent = Math.max(r, 78);
}
function addPlanet(rng, sys, type, r) {
  const P = PLANETS[type];
  const p = {
    idx: sys.planets.length, type, orbit: r, phase: rng.range(0, 6.283), w: 0.045 / Math.pow(r / 40, 1.5) * 0.14, node: rng.range(0, 6.283), incl: rng.range(0, 0.035),
    r: rng.range(P.r[0], P.r[1]), spin: rng.range(0.012, 0.045) * (rng.chance(0.1) ? -1 : 1), tilt: rng.range(-0.45, 0.45), seed: rng.range(0, 100),
    hab: rng.range(P.hab[0], P.hab[1]), minerals: rng.range(P.min[0], P.min[1]), food: P.food, ring: type === 'gas' ? rng.chance(0.5) : rng.chance(0.05),
    moons: [], colony: null, ruins: false, name: '',
  };
  const mn = type === 'gas' ? rng.int(1, 3) : rng.chance(0.45) ? 1 : 0;
  for (let k = 0; k < mn; k++) p.moons.push({ r: rng.range(0.28, 0.6) * (type === 'gas' ? 1.3 : 1), orbit: p.r * (p.ring ? 2.6 : 1.7) + 1.8 + k * 2.1, phase: rng.range(0, 6.283), w: rng.range(0.02, 0.05), incl: rng.range(-0.2, 0.2), seed: rng.range(0, 100) });
  sys.planets.push(p);
  return p;
}

// 天の川銀河の腕。off は棒の向きからの角度、start は棒の長さに対する始点、end は銀河半径に対する終点、amp は濃さ。描画側 (render/galaxydisc.js) と共有する
export const ARMS = [
  { off: 0, start: 0.92, end: 1.28, amp: 1 },                    // たて・ケンタウルス腕 (主腕)
  { off: Math.PI * 0.5, start: 1.12, end: 1.24, amp: 0.55 },     // いて・りゅうこつ腕
  { off: Math.PI, start: 0.92, end: 1.28, amp: 1 },              // ペルセウス腕 (主腕)
  { off: Math.PI * 1.5, start: 1.12, end: 1.24, amp: 0.55 },     // じょうぎ・はくちょう腕
  { off: Math.PI * 0.75, start: 1.55, end: 0.74, amp: 0.42 },    // オリオン腕 (太陽系のある短い腕)
];
// 半径 r (R を 1 とする) で腕が棒からどれだけ巻いているか: 対数螺旋
export const armAngle = (G, r) => G.twist * Math.log(r / G.bar);

export function genGalaxy(w) {
  const rng = w.rng;
  const n = rng.int(66, 92), R = 620;
  // twist = -1 / tan(腕の傾き)。傾き 12〜13.5 度、銀河の北側から見て外へ反時計回りに開く
  const bar = rng.range(0.29, 0.33), twist = -rng.range(4.2, 4.7), rot = rng.range(0, 6.283);
  const voids = [], nebulae = [];
  for (let i = 0; i < 3; i++) { const a = rng.range(0, 6.283), d = rng.range(0.45, 0.85) * R; voids.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: rng.range(70, 120) }); }
  for (let i = 0; i < 4; i++) { const a = rng.range(0, 6.283), d = rng.range(0.25, 0.85) * R; nebulae.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: rng.range(80, 135), hue: rng.next() }); }
  const G = w.galaxy = { R, bar, twist, rot, voids, nebulae };
  const pts = [];
  const pitch = 1 / Math.hypot(1, twist); // 腕に直角な距離への換算
  const armDist = (x, z) => {
    const r = Math.hypot(x, z) / R, a = Math.atan2(z, x);
    if (r < bar * 1.1 && Math.abs(Math.sin(a - rot)) * r < bar * 0.42) return 0;
    let best = 1e9;
    for (const A of ARMS) { if (r < bar * A.start || r > A.end) continue; const d = a - rot - A.off - armAngle(G, r); best = Math.min(best, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * r * R * pitch); }
    return best;
  };
  let guard = 0;
  while (pts.length < n && guard++ < 60000) {
    const r = R * Math.pow(rng.next(), 0.62), a = rng.range(0, 6.283), x = Math.cos(a) * r, z = Math.sin(a) * r;
    const relax = 1 - Math.min(0.35, guard / 60000);
    if (voids.some(v => Math.hypot(v.x - x, v.z - z) < v.r * relax)) continue;
    const ad = armDist(x, z);
    if (r > R * 0.12 && rng.next() > Math.exp(-ad * ad / (2 * 32 * 32)) + 0.12) continue;
    const dmin = (44 + 34 * (r / R)) * relax;
    if (pts.some(p => Math.hypot(p.x - x, p.z - z) < dmin)) continue;
    pts.push({ x, z, y: rng.gauss() * 26 * (1 - 0.4 * r / R) });
  }
  pts.sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
  const names = makeNames(rng, pts.length);
  w.systems = pts.map((p, i) => ({
    id: i, name: names[i], x: p.x, y: p.y, z: p.z, star: 'G', starR: 10, starSeed: rng.range(0, 100), planets: [], belts: [], lanes: [], extent: 90,
    owner: -1, outpostId: 0, special: null, nebula: nebulae.findIndex(q => Math.hypot(q.x - p.x, q.z - p.z) < q.r),
    units: [], fleets: [], proj: [], missiles: [], craft: [], wrecks: [], build: [], siege: null, battle: null, hot: false, fight: false, pace: 1, ct: 0, lastHit: -99, calmT: 0, comet: rng.chance(0.3) ? { a: rng.range(70, 120), e: rng.range(0.6, 0.8), phase: rng.range(0, 6.28), w: 0.012, tilt: rng.range(-0.5, 0.5), dir: rng.range(0, 6.28) } : null,
  }));
  const S = w.systems;

  // --- ハイパーレーン: ガブリエルグラフ + 最小全域木で連結を保証 ---
  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
  const edges = [];
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const mx = (S[i].x + S[j].x) / 2, mz = (S[i].z + S[j].z) / 2, r2 = d2(S[i], S[j]) / 4;
    let ok = true;
    for (let k = 0; k < S.length && ok; k++) if (k !== i && k !== j && (S[k].x - mx) ** 2 + (S[k].z - mz) ** 2 < r2) ok = false;
    if (ok) edges.push({ i, j, d: Math.sqrt(r2 * 4) });
  }
  edges.sort((a, b) => a.d - b.d);
  const par = S.map((_, i) => i), find = x => par[x] === x ? x : (par[x] = find(par[x]));
  const link = (i, j) => { if (!S[i].lanes.includes(j)) { S[i].lanes.push(j); S[j].lanes.push(i); } };
  const rest = [];
  for (const e of edges) { const a = find(e.i), b = find(e.j); if (a !== b) { par[a] = b; link(e.i, e.j); } else rest.push(e); }
  // 一部だけ残すことでチョークポイントを作る
  for (const e of rest) {
    if (S[e.i].lanes.length >= 5 || S[e.j].lanes.length >= 5) continue;
    if (e.d < 130 && rng.chance(0.56)) link(e.i, e.j);
    else if (e.d < 210 && rng.chance(0.16)) link(e.i, e.j);
  }
  // 外縁を回る長距離航路 (敵領土の迂回路)
  let long = 0;
  for (let q = 0; q < 200 && long < 3; q++) {
    const i = rng.int(S.length >> 1, S.length - 1), j = rng.int(S.length >> 1, S.length - 1);
    const d = Math.sqrt(d2(S[i], S[j]));
    if (i === j || d < 190 || d > 330 || S[i].lanes.length > 3 || S[j].lanes.length > 3 || S[i].lanes.includes(j)) continue;
    link(i, j); long++;
  }
  w.laneList = [];
  for (const s of S) for (const j of s.lanes) if (j > s.id) w.laneList.push({ a: s.id, b: j, len: Math.sqrt(d2(s, S[j]) + (s.y - S[j].y) ** 2) });

  // --- 恒星の種類 ---
  const wt = {}; for (const k in STARS) wt[k] = STARS[k].w;
  for (const s of S) s.star = rng.weighted(wt);
  S[0].star = 'BH'; S[0].name = 'SAGITTARIUS CORE';
  const cand = rng.shuffle(S.slice(4).map(s => s.id));
  for (let i = 0; i < 3; i++) S[cand.pop()].star = 'BIN';
  for (let i = 0; i < 2; i++) S[cand.pop()].star = 'PSR';
  if (rng.chance(0.7)) S[cand.pop()].star = 'BH';
  for (const s of S) {
    s.starR = rng.range(...STARS[s.star].r);
    if (s.star === 'BIN') s.companion = { r: s.starR * rng.range(0.45, 0.75), type: rng.pick(['M', 'K', 'F', 'WD']), sep: s.starR * 2.5, w: 0.07 };
    genPlanets(rng, s);
    if (rng.chance(0.09) && s.planets.length) { s.special = 'ruins'; rng.pick(s.planets).ruins = true; }
    s.rich = rng.chance(0.14);
    if (s.rich) { for (const p of s.planets) p.minerals *= 1.8; for (const b of s.belts) b.minerals *= 1.8; }
  }

  // --- 国家の配置 ---
  const nf = rng.int(5, 8);
  const dist = bfsAll(w);
  const homes = [];
  const ok = S.filter(s => s.lanes.length >= 2 && Math.hypot(s.x, s.z) > R * 0.25 && !['BH', 'PSR', 'NS', 'BIN'].includes(s.star));
  homes.push(rng.pick(ok).id);
  while (homes.length < nf) {
    let best = null, bv = -1;
    for (const s of ok) { if (homes.includes(s.id)) continue; const v = Math.min(...homes.map(h => dist[h][s.id])) + rng.next() * 0.9; if (v > bv) { bv = v; best = s; } }
    homes.push(best.id);
  }
  rng.shuffle(homes);
  const arch = rng.shuffle(ARCHETYPES.slice()), cols = rng.shuffle(COLORS.slice());
  w.factions = [];
  for (let i = 0; i < nf; i++) {
    const A = arch[i], k = rng.int(0, A.names.length - 1);
    w.factions.push({ id: i, arch: A, name: A.names[k], en: A.en[k], color: cols[i].hex, style: A.style, capital: homes[i], pirate: false });
    const h = S[homes[i]];
    h.star = rng.pick(['G', 'F', 'K', 'G']); h.starR = rng.range(...STARS[h.star].r); h.special = null; h.nebula = -1;
    h.planets.length = 0; h.belts.length = 0;
    addPlanet(rng, h, rng.pick(['lava', 'barren']), h.starR + 17);
    const home = addPlanet(rng, h, rng.pick(['terran', 'terran', 'ocean']), h.starR + 34); home.hab = 1; home.r = 3.6; home.ring = false;
    if (!home.moons.length) home.moons.push({ r: 0.75, orbit: 9.5, phase: rng.range(0, 6), w: 0.03, incl: 0.1, seed: rng.range(0, 99) });
    addPlanet(rng, h, rng.pick(['desert', 'ice', 'barren']), h.starR + 53);
    h.belts.push({ r: h.starR + 69, width: 10, minerals: 9, seed: rng.int(1, 1e6) });
    addPlanet(rng, h, 'gas', h.starR + 92);
    h.extent = h.starR + 112;
    h.homePlanet = 1;
  }
  w.factions.push({ id: nf, arch: { key: 'pirate', type: '宇宙海賊', style: 'scrap', trait: '略奪', agg: 1, expand: 0, econ: 0.3, sci: 0, defend: 0.5, diplo: 0, mil: 1, research: {}, fleet: { corvette: 3, frigate: 1, destroyer: 1.4 } }, name: '宇宙海賊', en: 'PIRATES', color: PIRATE_COLOR, style: 'scrap', capital: -1, pirate: true });
  for (const s of S) {
    s.jumpR = s.extent + 14;
    s.planets.forEach((p, i) => { p.name = s.name + ' ' + 'bcdefghij'[i]; });
    if (s.nebula >= 0) s.nebHue = nebulae[s.nebula].hue;
  }
  w.dist = bfsAll(w);
}

function bfsAll(w) {
  const S = w.systems, D = [];
  for (const s of S) {
    const d = new Int16Array(S.length).fill(99); d[s.id] = 0; const q = [s.id];
    for (let h = 0; h < q.length; h++) for (const j of S[q[h]].lanes) if (d[j] === 99) { d[j] = d[q[h]] + 1; q.push(j); }
    D.push(d);
  }
  return D;
}

// 星系 a から b へ向かうジャンプ地点 (星系内座標)
export function jumpPoint(w, a, b, out) {
  const A = w.systems[a], B = w.systems[b], dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz) || 1;
  out.x = dx / d * A.jumpR; out.z = dz / d * A.jumpR; out.y = 0;
  return out;
}
export const laneLen = (w, a, b) => { const A = w.systems[a], B = w.systems[b]; return Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z); };
export { LU };
