// 艦隊の構成: 規模ごとの初期の構成、編集の上限、構成から決まる艦隊の種類・隊列の幅・戦力。
// 1 個艦隊は { 艦種: 隻数 }、軍はその配列。0 隻の艦隊は出撃しない
import { SHIPS, MAIN_LINE } from '../sim/data.js';
import { reform } from '../sim/fleet.js';
import { rangePower } from '../sim/units.js';

export const TOUGH = 1.7; // 艦の耐久の倍率。本編より長く持ちこたえさせて、艦隊を動かす時間を作る
export const SETS = {
  dn: { label: '総旗艦艦隊', ships: { dreadnought: 1, cruiser: 2, destroyer: 3, frigate: 5 } },
  bb: { label: '戦艦艦隊', ships: { battleship: 2, cruiser: 3, destroyer: 4, frigate: 3, corvette: 4 } },
  cv: { label: '空母艦隊', ships: { carrier: 2, cruiser: 1, destroyer: 2, frigate: 5 } },
};
// 規模は艦隊の数を決める
export const SIZES = { single: { jp: '1vs1', plan: { bb: 1 } }, normal: { jp: '標準', plan: { dn: 1, bb: 5, cv: 1 } }, large: { jp: '大規模', plan: { dn: 2, bb: 7, cv: 1 } } };
export const LIMIT = { ships: 30, big: 8 }; // 1 個艦隊の隻数と、そのうち主力艦 (戦艦・空母・ドレッドノート) の数の上限。横列が戦場に収まり、大規模でも滑らかに動く範囲

const isBig = k => SHIPS[k].len > 1, LABEL = { cruiser: '巡洋艦隊', destroyer: '駆逐艦隊', frigate: 'フリゲート艦隊', corvette: 'コルベット艦隊' };
export const count = s => MAIN_LINE.reduce((a, k) => a + (s[k] || 0), 0), bigs = s => MAIN_LINE.reduce((a, k) => a + (isBig(k) ? s[k] || 0 : 0), 0), total = army => army.reduce((a, s) => a + count(s), 0);
export const canAdd = (s, k) => count(s) < LIMIT.ships && (!isBig(k) || bigs(s) < LIMIT.big), same = (a, b) => MAIN_LINE.every(k => (a[k] || 0) === (b[k] || 0));
export const baseArmy = size => Object.entries(SIZES[size].plan).flatMap(([k, n]) => Array.from({ length: n }, () => ({ ...SETS[k].ships })));
// 外から渡された構成を、艦隊の数と上限に合わせる。1 隻もなければ初期の構成にする
export function cleanArmy(army, size) {
  const base = baseArmy(size); if (!Array.isArray(army)) return base;
  const r = base.map((_, i) => { const s = {}; for (const k of MAIN_LINE) for (let n = Math.min(LIMIT.ships, Math.floor(+army[i]?.[k]) || 0); n > 0 && canAdd(s, k); n--) s[k] = (s[k] || 0) + 1; return s; }); return total(r) ? r : base;
}
// 最も大きい艦で決まる艦隊の種類。並べる位置とAIの使い方が変わる: dn=総旗艦 cv=空母 bb=そのほか (前列)
export function kindOf(s) { const top = MAIN_LINE.find(k => s[k]), k = top === 'dreadnought' ? 'dn' : top === 'carrier' ? 'cv' : 'bb'; return { k, label: LABEL[top] || SETS[k].label }; }
// 初期の隊列 (横列) の幅の半分
export function span(s) { const units = new Map(); for (const cls of MAIN_LINE) for (let i = 0; i < (s[cls] || 0); i++) units.set(units.size + 1, { id: units.size + 1, cls, len: SHIPS[cls].len, mil: true }); reform({ units }, { ids: [...units.keys()], formation: 'line' }); return Math.max(0, ...[...units.values()].map(u => Math.abs(u.slot.x))); }
// 無傷での戦力。会戦の画面に出る値と同じ計算
const might = {}; for (const k of MAIN_LINE) { const D = SHIPS[k]; might[k] = rangePower({ wps: D.mounts.map(m => ({ k: m.w })), wing: D.wing && { fighter: D.wing[0], bomber: D.wing[1] }, dmgT: 1, wep: 1, hull: D.hull * TOUGH, arm: D.armor * TOUGH, sh: D.shield * TOUGH }); }
export const strength = army => army.reduce((a, s) => a + MAIN_LINE.reduce((p, k) => p + (s[k] || 0) * might[k], 0), 0);

// 種類ごとの列に並べる。x は戦場の中央からの位置、j は列の中での順番、half は最も長い列の端の艦隊までの距離
const GAP = 12.5, WIDE = 26;
export function arrange(army) {
  const L = army.map((ships, i) => ({ ships, i, hw: span(ships), ...(count(ships) ? kindOf(ships) : {}) })).filter(q => q.k); let half = 0;
  for (const k of ['dn', 'bb', 'cv']) { const R = L.filter(q => q.k === k), gap = k !== 'bb' && R.length < 3 ? WIDE : GAP; let x = 0; R.forEach((q, j) => { if (j) x += Math.max(gap, R[j - 1].hw + q.hw + 2); q.j = j; q.x = x; }); for (const q of R) q.x -= x / 2; half = Math.max(half, x / 2); }
  return { fleets: L, half, hw: Math.max(...L.map(q => q.hw)) };
}
