// ゲーム全体の静的データ。距離の単位は星系内 LU、星間 GU (1GU = 40LU)。時間は秒 (1か月 = 10秒)。
export const LU = 40;
export const MONTH = 10;
export const DT = 0.1;
// 会戦の速さ。撃ち合いが起きている星系だけ時間の流れをこの倍率まで緩める (1 で従来の速さ、小さいほどゆっくり)
export const BATTLE_PACE = 0.4;
export const START_YEAR = 2387;
export const POP_UNIT = '億人'; // 人口 1 あたりの単位 (表示用)

export const RES = ['energy', 'minerals', 'alloys', 'food', 'research'];

// ---- 兵器 -------------------------------------------------------------
// vs: [シールド, 装甲, 船体] 倍率。turn: 砲塔旋回 rad/s。arc: 取付面法線からの射界半角。
export const WEAPONS = {
  rail:   { name: 'レールガン',   kind: 'slug',   range: 8,   dmg: 9,   cd: 1.7, speed: 34, spread: 0.012, turn: 1.6, arc: 1.75, vs: [0.8, 1.25, 1.0], size: 1 },
  main:   { name: '重レールガン', kind: 'slug',   range: 14,  dmg: 62,  cd: 5.2, speed: 48, spread: 0.007, turn: 0.55, arc: 1.75, charge: 1.3, vs: [0.8, 1.3, 1.05], size: 2.6, heavy: 1 },
  siege:  { name: '艦首加速砲',   kind: 'slug',   range: 18,  dmg: 240, cd: 11,  speed: 60, spread: 0.004, turn: 0.3, arc: 0.35, charge: 2.6, vs: [0.9, 1.3, 1.1], size: 5, heavy: 2, fixed: 1 },
  auto:   { name: '機関砲',       kind: 'slug',   range: 4.6, dmg: 2.3, cd: 0.34, speed: 24, spread: 0.03, turn: 3.2, arc: 1.9, vs: [0.9, 0.7, 1.1], size: 0.5 },
  laser:  { name: 'レーザー',     kind: 'beam',   range: 8.5, dmg: 9.5, cd: 2.0, dur: 0.45, acc: 0.88, turn: 2.2, arc: 1.85, vs: [0.9, 0.95, 1.05], size: 1 },
  lance:  { name: '重粒子レーザー', kind: 'beam', range: 13,  dmg: 58,  cd: 6.0, dur: 0.9, acc: 0.93, turn: 0.6, arc: 1.8, charge: 1.5, vs: [1.0, 1.0, 1.0], size: 2.6, heavy: 1 },
  plasma: { name: 'プラズマ砲',   kind: 'plasma', range: 7.5, dmg: 26,  cd: 3.4, speed: 13, spread: 0.018, turn: 1.3, arc: 1.75, vs: [1.5, 0.9, 1.0], size: 1.6 },
  missile:{ name: '誘導ミサイル', kind: 'missile', range: 15, dmg: 17,  cd: 6.0, speed: 6.5, accel: 6, turnR: 2.4, hp: 2, life: 7, turn: 9, arc: 3.2, vs: [0.8, 1.0, 1.1], size: 1 },
  torp:   { name: '魚雷',         kind: 'missile', range: 10, dmg: 68,  cd: 10,  speed: 4.2, accel: 3, turnR: 1.3, hp: 5, life: 8, turn: 9, arc: 1.2, vs: [0.7, 1.6, 1.3], size: 2, bigOnly: 1 },
  pd:     { name: '迎撃砲',       kind: 'pd',     range: 3.0, dmg: 1.6, cd: 0.28, acc: 0.42, turn: 7, arc: 2.0, vs: [1, 0.6, 1], size: 0.35 },
  inter:  { name: '迎撃ミサイル', kind: 'inter',  range: 5.5, dmg: 6,   cd: 1.5, acc: 0.8, turn: 9, arc: 3.2, vs: [1, 1, 1], size: 0.5 },
};

// 砲座: [兵器, z(-0.5..0.5, +が艦首), 面 T/B/L/R/F]
const m = (w, z, s) => ({ w, z, s });
export const SHIPS = {
  corvette:   { jp: 'コルベット', short: 'CV', mil: 1, len: 0.20, hull: 34,  armor: 14,  flat: 0,   shield: 14,  cruise: 24, speed: 2.7, acc: 3.2, turn: 2.3, cost: { alloys: 32, minerals: 10 }, time: 9,  up: 0.6, cap: 1, ideal: 2.4,
    mounts: [m('auto', 0.18, 'T'), m('auto', 0.1, 'B'), m('missile', -0.1, 'T')] },
  frigate:    { jp: 'フリゲート', short: 'FF', mil: 1, len: 0.29, hull: 70,  armor: 34,  flat: 0.3, shield: 30,  cruise: 21, speed: 1.9, acc: 1.9, turn: 1.5, cost: { alloys: 52, minerals: 15 }, time: 15, up: 0.9, cap: 2, ideal: 4,
    mounts: [m('laser', 0.22, 'T'), m('pd', 0.05, 'T'), m('pd', 0.05, 'B'), m('pd', -0.18, 'L'), m('pd', -0.18, 'R'), m('inter', -0.08, 'T')] },
  destroyer:  { jp: '駆逐艦', short: 'DD', mil: 1, len: 0.40, hull: 115, armor: 58,  flat: 0.6, shield: 42,  cruise: 21, speed: 1.7, acc: 1.5, turn: 1.15, cost: { alloys: 84, minerals: 25 }, time: 21, up: 1.4, cap: 3, ideal: 5.2,
    mounts: [m('rail', 0.24, 'T'), m('rail', -0.02, 'T'), m('rail', 0.12, 'B'), m('torp', 0.3, 'L'), m('torp', 0.3, 'R'), m('pd', -0.2, 'T')] },
  cruiser:    { jp: '巡洋艦', short: 'CA', mil: 1, len: 0.62, hull: 250, armor: 150, flat: 1.2, shield: 100, cruise: 19, speed: 1.15, acc: 0.8, turn: 0.65, cost: { alloys: 165, minerals: 45 }, time: 34, up: 2.6, cap: 6, ideal: 6.4, wing: [10, 0],
    mounts: [m('rail', 0.3, 'T'), m('rail', 0.17, 'T'), m('plasma', 0.02, 'L'), m('plasma', 0.02, 'R'), m('laser', 0.1, 'B'), m('laser', -0.16, 'B'), m('missile', -0.12, 'T'), m('missile', -0.2, 'T'), m('pd', -0.28, 'L'), m('pd', -0.28, 'R')] },
  battleship: { jp: '戦艦', short: 'BB', mil: 1, len: 1.10, hull: 720, armor: 560, flat: 2.6, shield: 280, cruise: 17, speed: 0.72, acc: 0.34, turn: 0.28, cost: { alloys: 380, minerals: 110 }, time: 68, up: 5.8, cap: 14, ideal: 10, tech: 'capital', wing: [20, 0],
    mounts: [m('main', 0.33, 'T'), m('main', 0.2, 'T'), m('main', -0.2, 'T'), m('main', 0.18, 'B'), m('laser', 0.08, 'L'), m('laser', 0.08, 'R'), m('laser', -0.08, 'L'), m('laser', -0.08, 'R'), m('missile', -0.05, 'B'), m('missile', -0.14, 'B'), m('pd', 0.24, 'L'), m('pd', 0.24, 'R'), m('pd', -0.3, 'L'), m('pd', -0.3, 'R')] },
  carrier:    { jp: '空母', short: 'CVN', mil: 1, len: 1.20, hull: 620, armor: 320, flat: 1.8, shield: 260, cruise: 17, speed: 0.74, acc: 0.34, turn: 0.28, cost: { alloys: 400, minerals: 120 }, time: 72, up: 6.2, cap: 14, ideal: 15, tech: 'carrier', wing: [40, 25],
    mounts: [m('laser', 0.34, 'T'), m('laser', 0.3, 'B'), m('inter', -0.1, 'T'), m('inter', -0.2, 'T'), m('pd', 0.2, 'L'), m('pd', 0.2, 'R'), m('pd', -0.25, 'L'), m('pd', -0.25, 'R'), m('pd', -0.3, 'T'), m('pd', -0.3, 'B')] },
  dreadnought:{ jp: 'ドレッドノート', short: 'DN', mil: 1, len: 2.30, hull: 2700, armor: 2300, flat: 4.2, shield: 1000, cruise: 15, speed: 0.46, acc: 0.15, turn: 0.13, cost: { alloys: 1250, minerals: 420 }, time: 170, up: 17, cap: 40, ideal: 11.5, tech: 'dreadnought', wing: [40, 0],
    mounts: [m('siege', 0.49, 'F'), m('main', 0.34, 'T'), m('main', 0.25, 'T'), m('main', 0.16, 'T'), m('main', -0.18, 'T'), m('main', -0.27, 'T'), m('lance', 0.26, 'B'), m('lance', 0.1, 'B'), m('lance', -0.14, 'B'), m('laser', 0.2, 'L'), m('laser', 0.2, 'R'), m('laser', 0.0, 'L'), m('laser', 0.0, 'R'), m('missile', -0.05, 'T'), m('missile', -0.09, 'T'), m('missile', -0.05, 'B'), m('pd', 0.3, 'L'), m('pd', 0.3, 'R'), m('pd', -0.32, 'L'), m('pd', -0.32, 'R')] },
  // 非戦闘艦
  science:    { jp: '科学調査船', short: 'SCI', len: 0.30, hull: 60,  armor: 10, flat: 0, shield: 30, cruise: 24, speed: 2.2, acc: 1.8, turn: 1.4, cost: { minerals: 60, alloys: 20 }, time: 12, up: 0.5, cap: 0, ideal: 9, mounts: [] },
  builder:    { jp: '建設船', short: 'CON', len: 0.42, hull: 90, armor: 20, flat: 0, shield: 20, cruise: 17, speed: 1.4, acc: 1.0, turn: 0.8, cost: { minerals: 80, alloys: 15 }, time: 12, up: 0.5, cap: 0, ideal: 9, mounts: [] },
  colony:     { jp: '植民船', short: 'COL', len: 0.80, hull: 140, armor: 30, flat: 0, shield: 40, cruise: 15, speed: 0.9, acc: 0.5, turn: 0.4, cost: { minerals: 110, alloys: 40, food: 60 }, time: 18, up: 1, cap: 0, ideal: 9, mounts: [] },
  transport:  { jp: '輸送艦', short: 'TRP', len: 0.44, hull: 130, armor: 60, flat: 0.5, shield: 50, cruise: 17, speed: 1.4, acc: 1.1, turn: 0.8, cost: { alloys: 55, food: 25 }, time: 12, up: 0.9, cap: 1, ideal: 9, mounts: [m('pd', 0.1, 'T')] },
  supply:     { jp: '補給艦', short: 'SUP', len: 0.62, hull: 140, armor: 30, flat: 0, shield: 40, cruise: 17, speed: 1.2, acc: 0.9, turn: 0.6, cost: { minerals: 90, alloys: 30 }, time: 13, up: 0.8, cap: 0, ideal: 9, mounts: [m('pd', 0.1, 'T')] },
  miner:      { jp: '採掘船', short: 'MIN', len: 0.34, hull: 60, armor: 20, flat: 0, shield: 0, cruise: 15, speed: 1.3, acc: 1.0, turn: 0.9, cost: { minerals: 45, alloys: 8 }, time: 8, up: 0.3, cap: 0, ideal: 9, mounts: [] },
  trader:     { jp: '交易船', short: 'TRD', len: 0.66, hull: 80, armor: 14, flat: 0, shield: 20, cruise: 21, speed: 1.4, acc: 0.9, turn: 0.6, cost: { minerals: 70, alloys: 10 }, time: 10, up: 0.3, cap: 0, ideal: 9, mounts: [] },
  salvager:   { jp: '回収船', short: 'SAL', len: 0.36, hull: 80, armor: 20, flat: 0, shield: 10, cruise: 17, speed: 1.4, acc: 1.0, turn: 0.9, cost: { minerals: 55, alloys: 10 }, time: 9, up: 0.3, cap: 0, ideal: 9, mounts: [] },
};
export const MIL = Object.keys(SHIPS).filter(k => SHIPS[k].mil);
export const CIVIL = Object.keys(SHIPS).filter(k => !SHIPS[k].mil);
export const MAIN_LINE = ['dreadnought', 'battleship', 'carrier', 'cruiser', 'destroyer', 'frigate', 'corvette'];

// 艦載機。各艦の搭載数は SHIPS の wing: [戦闘機, 爆撃機]。sh: シールド (爆撃機にはない)。evade は迎撃砲と迎撃ミサイルの命中率に掛ける倍率 (小さいほど落とされにくい)
export const CRAFT = {
  fighter: { len: 0.075, hp: 5, sh: 2.5, speed: 4.4, acc: 9, dmg: 1.5, cd: 0.2, range: 2.2, ammo: 40, evade: 0.22 },
  bomber:  { len: 0.10, hp: 12, speed: 3.3, acc: 6, dmg: 26, cd: 1.0, range: 1.8, ammo: 2, evade: 0.2 },
};

// ---- 施設 -------------------------------------------------------------
// at: star=恒星周回 planet=任意の惑星軌道 colony=植民惑星 belt=小惑星帯/鉱物惑星  max=星系あたり上限
export const STATIONS = {
  outpost:   { jp: '前哨基地', size: 0.7, hull: 180, armor: 80, flat: 1, shield: 60, cost: { minerals: 80, alloys: 20 }, time: 9, up: 0.6, max: 1, at: 'star', mounts: [m('laser', 0.2, 'T'), m('pd', 0, 'B')] },
  mining:    { jp: '採掘ステーション', size: 0.6, hull: 120, armor: 30, flat: 0, shield: 0, cost: { minerals: 60 }, time: 8, up: 0.6, max: 3, at: 'belt', mounts: [] },
  solar:     { jp: '太陽光発電施設', size: 1.0, hull: 90, armor: 10, flat: 0, shield: 0, cost: { minerals: 55 }, time: 8, up: 0.1, max: 2, at: 'star', mounts: [] },
  refinery:  { jp: '軌道精錬所', size: 0.9, hull: 160, armor: 40, flat: 0, shield: 0, cost: { minerals: 100 }, time: 12, up: 1.5, max: 2, at: 'planet', mounts: [] },
  farm:      { jp: '農業プラント', size: 0.6, hull: 100, armor: 10, flat: 0, shield: 0, cost: { minerals: 55 }, time: 8, up: 0.6, max: 3, at: 'colony', mounts: [] },
  factory:   { jp: '工業コンプレックス', size: 0.9, hull: 180, armor: 60, flat: 0, shield: 0, cost: { minerals: 120 }, time: 13, up: 1.8, max: 2, at: 'colony', mounts: [] },
  lab:       { jp: '研究施設', size: 0.6, hull: 100, armor: 10, flat: 0, shield: 0, cost: { minerals: 95 }, time: 12, up: 1.4, max: 2, at: 'planet', mounts: [] },
  trade:     { jp: '交易拠点', size: 0.9, hull: 160, armor: 30, flat: 0, shield: 30, cost: { minerals: 110, alloys: 15 }, time: 12, up: 0.5, max: 1, at: 'colony', mounts: [m('pd', 0, 'T')] },
  shipyard:  { jp: '造船所', size: 1.7, hull: 420, armor: 150, flat: 1, shield: 100, cost: { minerals: 170, alloys: 50 }, time: 18, up: 1.8, max: 1, at: 'planet', mounts: [m('pd', 0.3, 'T'), m('pd', -0.3, 'T'), m('laser', 0, 'T')] },
  depot:     { jp: '補給ステーション', size: 0.8, hull: 200, armor: 60, flat: 0, shield: 40, cost: { minerals: 90, alloys: 10 }, time: 10, up: 0.8, max: 1, at: 'planet', mounts: [m('pd', 0, 'T')] },
  defense:   { jp: '防衛ステーション', size: 1.2, hull: 460, armor: 380, flat: 2, shield: 220, cost: { minerals: 70, alloys: 130 }, time: 18, up: 2, max: 3, at: 'planet',
    mounts: [m('main', 0.25, 'T'), m('main', -0.25, 'T'), m('missile', 0.1, 'T'), m('missile', -0.1, 'T'), m('laser', 0.2, 'B'), m('laser', -0.2, 'B'), m('laser', 0, 'L'), m('laser', 0, 'R'), m('pd', 0.3, 'L'), m('pd', 0.3, 'R'), m('pd', -0.3, 'L'), m('pd', -0.3, 'R')] },
  inhibitor: { jp: '跳躍妨害施設', size: 0.9, hull: 260, armor: 120, flat: 1, shield: 120, cost: { minerals: 80, alloys: 90 }, time: 16, up: 2.5, max: 1, at: 'star', tech: 'inhibitor', mounts: [m('pd', 0, 'T')] },
  megayard:  { jp: '巨大軌道造船所', size: 5.0, hull: 1800, armor: 900, flat: 2, shield: 600, cost: { minerals: 700, alloys: 500 }, time: 90, up: 9, max: 1, at: 'planet', tech: 'mega', mega: 1, mounts: [m('pd', 0.3, 'T'), m('pd', -0.3, 'T'), m('laser', 0.1, 'T'), m('laser', -0.1, 'B')] },
  habitat:   { jp: '環状居住施設', size: 6.0, hull: 1500, armor: 400, flat: 1, shield: 400, cost: { minerals: 1000, alloys: 350 }, time: 100, up: 6, max: 1, at: 'planet', tech: 'mega', mega: 1, mounts: [m('pd', 0.3, 'T'), m('pd', -0.3, 'T')] },
  collector: { jp: '恒星エネルギー採集施設', size: 7.0, hull: 1200, armor: 200, flat: 0, shield: 200, cost: { minerals: 900, alloys: 450 }, time: 110, up: 0, max: 1, at: 'star', tech: 'mega', mega: 1, mounts: [] },
};
export const DEF = k => SHIPS[k] || STATIONS[k];

// ---- 恒星 -------------------------------------------------------------
export const STARS = {
  G:       { jp: '黄色主系列星', w: 26, r: [9, 11.5], col: [1.0, 0.82, 0.55], lum: 1.0, act: 0.5, temp: 5800 },
  K:       { jp: '橙色主系列星', w: 14, r: [8, 10], col: [1.0, 0.66, 0.36], lum: 0.8, act: 0.55, temp: 4500 },
  M:       { jp: '赤色矮星', w: 22, r: [5, 7], col: [1.0, 0.42, 0.2], lum: 0.55, act: 0.95, temp: 3200 },
  F:       { jp: '白色主系列星', w: 9, r: [10, 12.5], col: [0.95, 0.95, 1.0], lum: 1.25, act: 0.35, temp: 7200 },
  B:       { jp: '青色巨星', w: 7, r: [16, 21], col: [0.55, 0.72, 1.0], lum: 2.0, act: 0.4, temp: 17000 },
  RG:      { jp: '赤色巨星', w: 7, r: [20, 26], col: [1.0, 0.36, 0.14], lum: 1.3, act: 0.8, temp: 3500 },
  WD:      { jp: '白色矮星', w: 5, r: [2.4, 3.2], col: [0.86, 0.93, 1.0], lum: 0.7, act: 0.1, temp: 12000 },
  NS:      { jp: '中性子星', w: 2, r: [1.4, 1.8], col: [0.62, 0.8, 1.0], lum: 0.6, act: 0.05, temp: 90000 },
  PSR:     { jp: 'パルサー', w: 0, r: [1.4, 1.8], col: [0.6, 0.78, 1.0], lum: 0.7, act: 0.05, temp: 90000 },
  BIN:     { jp: '連星系', w: 0, r: [7.5, 9.5], col: [1.0, 0.76, 0.46], lum: 1.4, act: 0.6, temp: 5400 },
  BH:      { jp: 'ブラックホール', w: 0, r: [5, 6], col: [1.0, 0.72, 0.42], lum: 0.8, act: 0, temp: 0 },
};

export const PLANETS = {
  terran: { jp: '地球型惑星', r: [2.6, 3.6], hab: [0.8, 1], min: [2, 5], food: 1.0 },
  ocean:  { jp: '海洋惑星', r: [2.8, 3.9], hab: [0.62, 0.85], min: [1, 4], food: 1.15 },
  desert: { jp: '砂漠惑星', r: [2.2, 3.2], hab: [0.35, 0.6], min: [4, 8], food: 0.4 },
  ice:    { jp: '氷結惑星', r: [2.0, 3.2], hab: [0.2, 0.42], min: [3, 7], food: 0.3 },
  barren: { jp: '岩石惑星', r: [1.3, 2.3], hab: [0, 0.1], min: [5, 10], food: 0 },
  lava:   { jp: '溶岩惑星', r: [1.6, 2.7], hab: [0, 0.02], min: [8, 14], food: 0 },
  toxic:  { jp: '温室惑星', r: [2.4, 3.4], hab: [0.03, 0.15], min: [4, 8], food: 0 },
  gas:    { jp: 'ガス巨星', r: [5.4, 8.2], hab: [0, 0], min: [1, 3], food: 0 },
};

// ---- 国家の類型 --------------------------------------------------------
export const ARCHETYPES = [
  { key: 'empire', type: '帝国', style: 'bastion', trait: '軍国主義', names: ['ヴァルカン帝国', 'アウレリア帝国', 'ドラヴァ帝国'], en: ['VALKAN IMPERIUM', 'AURELIAN IMPERIUM', 'DRAVA IMPERIUM'],
    agg: 0.85, expand: 0.6, econ: 0.45, sci: 0.4, defend: 0.5, diplo: 0.25, mil: 1.3, research: { weapon: 3, defense: 2, engine: 1.4, industry: 1.2, planet: 0.7, energy: 0.8 }, fleet: { corvette: 1, frigate: 1, destroyer: 1.6, cruiser: 2, battleship: 2.6, carrier: 0.6, dreadnought: 1.6 } },
  { key: 'republic', type: '共和国', style: 'lance', trait: '技術研究', names: ['カリスト共和国', 'ミネルヴァ共和国', 'エイダ共和国'], en: ['CALLISTO REPUBLIC', 'MINERVA REPUBLIC', 'ADA REPUBLIC'],
    agg: 0.4, expand: 0.55, econ: 0.6, sci: 1.0, defend: 0.55, diplo: 0.65, mil: 0.95, research: { weapon: 1.4, defense: 1.4, engine: 1.8, industry: 1.4, planet: 1.2, energy: 1.8 }, fleet: { corvette: 1.2, frigate: 1.5, destroyer: 1.6, cruiser: 1.8, battleship: 1.2, carrier: 1.4, dreadnought: 1 } },
  { key: 'federation', type: '連邦', style: 'modular', trait: '交易重視', names: ['ヘリオス通商連邦', 'オルト連邦', 'リム通商連邦'], en: ['HELIOS FEDERATION', 'ORTO FEDERATION', 'RIM FEDERATION'],
    agg: 0.28, expand: 0.6, econ: 1.0, sci: 0.6, defend: 0.6, diplo: 0.9, mil: 0.9, research: { weapon: 1, defense: 1.3, engine: 1.4, industry: 2.6, planet: 1.6, energy: 1.6 }, fleet: { corvette: 1.2, frigate: 2, destroyer: 1.3, cruiser: 1.6, battleship: 1, carrier: 1.8, dreadnought: 0.7 } },
  { key: 'commune', type: '共同体', style: 'carapace', trait: '防衛主義', names: ['ノルン共同体', 'テラノヴァ共同体', 'シグナス共同体'], en: ['NORN COMMUNE', 'TERRA NOVA COMMUNE', 'CYGNUS COMMUNE'],
    agg: 0.2, expand: 0.4, econ: 0.75, sci: 0.65, defend: 1.0, diplo: 0.75, mil: 0.95, research: { weapon: 1.2, defense: 2.8, engine: 0.9, industry: 1.6, planet: 1.8, energy: 1.2 }, fleet: { corvette: 0.8, frigate: 2, destroyer: 1, cruiser: 2, battleship: 1.8, carrier: 1, dreadnought: 0.8 } },
  { key: 'hegemony', type: '覇権国', style: 'arrow', trait: '領土拡張', names: ['サイラス覇権国', 'タルタロス覇権国', 'ゼノン覇権国'], en: ['CYRUS HEGEMONY', 'TARTARUS HEGEMONY', 'ZENON HEGEMONY'],
    agg: 0.72, expand: 1.0, econ: 0.55, sci: 0.4, defend: 0.35, diplo: 0.35, mil: 1.15, research: { weapon: 2, defense: 1.2, engine: 2, industry: 1.7, planet: 1.5, energy: 0.9 }, fleet: { corvette: 2, frigate: 1, destroyer: 2.2, cruiser: 1.8, battleship: 1.5, carrier: 1, dreadnought: 1 } },
  { key: 'synod', type: '教導院', style: 'curve', trait: 'エネルギー兵器', names: ['ルミナ教導院', 'セレネ教導院', 'エーテル教導院'], en: ['LUMINA SYNOD', 'SELENE SYNOD', 'AETHER SYNOD'],
    agg: 0.5, expand: 0.5, econ: 0.5, sci: 0.85, defend: 0.6, diplo: 0.4, mil: 1.05, research: { weapon: 1.8, defense: 1.8, engine: 1.2, industry: 0.9, planet: 1, energy: 2.4 }, fleet: { corvette: 1.2, frigate: 1.2, destroyer: 1.2, cruiser: 2.4, battleship: 1.6, carrier: 1, dreadnought: 1.1 } },
  { key: 'combine', type: '企業連合', style: 'block', trait: '工業主義', names: ['クロノス企業連合', 'ハイペリオン企業連合', 'アトラス企業連合'], en: ['KRONOS COMBINE', 'HYPERION COMBINE', 'ATLAS COMBINE'],
    agg: 0.45, expand: 0.75, econ: 0.95, sci: 0.5, defend: 0.5, diplo: 0.5, mil: 1.0, research: { weapon: 1.2, defense: 1.2, engine: 1, industry: 3, planet: 1.2, energy: 1.6 }, fleet: { corvette: 1, frigate: 1.4, destroyer: 1.4, cruiser: 1.8, battleship: 1.5, carrier: 1.5, dreadnought: 1.2 } },
  { key: 'khanate', type: '星海汗国', style: 'blade', trait: '機動戦', names: ['ボルテ星海汗国', 'スルド星海汗国', 'テングリ星海汗国'], en: ['BORTE KHANATE', 'SULD KHANATE', 'TENGRI KHANATE'],
    agg: 0.78, expand: 0.7, econ: 0.4, sci: 0.35, defend: 0.3, diplo: 0.3, mil: 1.2, research: { weapon: 2, defense: 0.9, engine: 2.8, industry: 1.1, planet: 0.7, energy: 1 }, fleet: { corvette: 2.6, frigate: 1, destroyer: 2.6, cruiser: 1.8, battleship: 0.9, carrier: 0.9, dreadnought: 0.6 } },
];
export const COLORS = [ // 領土色 (彩度を抑えた識別色)
  { hex: '#4f8fd6', jp: '群青' }, { hex: '#c9563f', jp: '赤錆' }, { hex: '#d2a13c', jp: '琥珀' }, { hex: '#58a986', jp: '翡翠' },
  { hex: '#9a78cc', jp: '藤' }, { hex: '#5fb7c4', jp: '水浅葱' }, { hex: '#c77a9f', jp: '薔薇' }, { hex: '#9aa65a', jp: '苔' },
];
export const PIRATE_COLOR = '#8d8578';

// ---- 技術 -------------------------------------------------------------
export const BRANCH = { engine: '推進技術', weapon: '兵器技術', defense: '防御技術', industry: '産業技術', planet: '惑星開発', energy: 'エネルギー技術' };
const t = (id, br, tier, jp, desc, fx, req) => ({ id, br, tier, jp, desc, fx, req, cost: [0, 60, 170, 400, 780, 1350][tier] });
export const TECHS = [
  t('eng1', 'engine', 1, '核融合パルス推進', '亜光速・跳躍速度 +15%', { e: 1 }),
  t('eng2', 'engine', 2, '位相跳躍ドライブ', '跳躍速度 +20%、充填短縮', { e: 1 }, 'eng1'),
  t('eng3', 'engine', 3, '慣性制御機関', '旋回・加速 +20%', { e: 1 }, 'eng2'),
  t('eng4', 'engine', 4, '反物質推進', '全速度 +25%', { e: 1 }, 'eng3'),
  t('wep1', 'weapon', 1, '超伝導レールガン', '兵器威力 +15%', { w: 1 }),
  t('capital', 'weapon', 2, '主力艦建造', '戦艦を解禁', { unlock: 'battleship' }, 'wep1'),
  t('wep2', 'weapon', 2, '収束プラズマ', '兵器威力 +15%', { w: 1 }, 'wep1'),
  t('wep3', 'weapon', 3, '重粒子兵器', '兵器威力 +18%', { w: 1 }, 'wep2'),
  t('dreadnought', 'weapon', 4, '超弩級艦', 'ドレッドノートを解禁', { unlock: 'dreadnought' }, 'capital'),
  t('wep4', 'weapon', 5, '反物質弾頭', '兵器威力 +20%', { w: 1 }, 'wep3'),
  t('def1', 'defense', 1, '複合装甲', '装甲・船体 +15%', { a: 1 }),
  t('shd1', 'defense', 2, '偏向シールド', 'シールド +20%', { s: 1 }, 'def1'),
  t('inhibitor', 'defense', 2, '跳躍妨害場', '跳躍妨害施設を解禁', { unlock: 'inhibitor' }, 'def1'),
  t('def2', 'defense', 3, '反応装甲', '装甲・船体 +18%', { a: 1 }, 'shd1'),
  t('shd2', 'defense', 4, '多層シールド', 'シールド +25%', { s: 1 }, 'def2'),
  t('def3', 'defense', 5, '縮退物質装甲', '装甲・船体 +22%', { a: 1 }, 'shd2'),
  t('ind1', 'industry', 1, '自動採掘', '鉱物産出 +20%', { minerals: 0.2 }),
  t('carrier', 'industry', 2, '艦載機運用', '空母を解禁', { unlock: 'carrier' }, 'ind1'),
  t('ind2', 'industry', 2, 'ナノ精錬', '合金産出 +20%', { alloys: 0.2 }, 'ind1'),
  t('ind3', 'industry', 3, 'モジュラー造船', '建造速度 +30%', { build: 0.3 }, 'ind2'),
  t('mega', 'industry', 4, '巨大構造物工学', '巨大構造物を解禁', { unlock: 'mega' }, 'ind3'),
  t('ind4', 'industry', 5, '自己増殖工廠', '合金・鉱物 +25%', { alloys: 0.25, minerals: 0.25 }, 'mega'),
  t('pla1', 'planet', 1, '水耕農業', '食料 +25%', { food: 0.25 }),
  t('pla2', 'planet', 2, '環境適応', '居住適性 +0.15', { hab: 0.15 }, 'pla1'),
  t('pla3', 'planet', 3, '軌道都市', '人口上限・成長 +25%', { pop: 0.25 }, 'pla2'),
  t('pla4', 'planet', 4, '惑星改造', '居住適性 +0.2、食料 +20%', { hab: 0.2, food: 0.2 }, 'pla3'),
  t('ene1', 'energy', 1, '高効率集光', 'エネルギー +20%', { energy: 0.2 }),
  t('ene2', 'energy', 2, '長距離兵站網', '補給範囲 +1', { supply: 1 }, 'ene1'),
  t('ene3', 'energy', 3, '量子計算網', '研究 +25%', { research: 0.25 }, 'ene2'),
  t('ene4', 'energy', 4, '零点エネルギー', 'エネルギー +30%、補給範囲 +1', { energy: 0.3, supply: 1 }, 'ene3'),
];
export const TECH = Object.fromEntries(TECHS.map(x => [x.id, x]));

export const FORMATIONS = { wedge: '楔形陣形', line: '横列陣形', guard: '防御陣形', column: '縦列陣形', loose: '分散陣形' };
export const TREATY = { neutral: '中立', friendly: '友好', nap: '不可侵条約', trade: '交易協定', alliance: '同盟', hostile: '敵対', war: '戦争', truce: '停戦' };
export const COMMANDERS = ['レイヴン', 'アシュフォード', '神楽坂', 'ヴォルコフ', 'サンティアゴ', 'オコンクォ', '東雲', 'リンドクヴィスト', 'ハッサン', 'モロー', '黒羽', 'ファルケンハイン', 'チャンドラ', 'オルテガ', '御堂', 'カルヴァート', 'ナカムラ', 'ウィンザー', 'ザイツェフ', 'アドラー', 'メンデス', '李', 'エーデル', 'バラク', '鷹司', 'ノヴァク'];
export const RANKS = ['准将', '少将', '中将', '大将'];
export const SHIP_NAMES = ['INDOMITABLE', 'AEGIS', 'PERSEVERANCE', 'NEMESIS', 'HORIZON', 'VIGILANT', 'ECLIPSE', 'TEMPEST', 'ARCTURUS', 'RESOLUTE', 'HYDRA', 'ORION', 'DAUNTLESS', 'PHALANX', 'SOVEREIGN', 'VALIANT', 'EXETER', 'ACHILLES', 'CASSANDRA', 'LEVIATHAN', 'SENTINEL', 'WARSPITE', 'REQUIEM', 'AURORA', 'INVICTUS', 'BELLEROPHON', 'NIGHTFALL', 'PROMETHEUS', 'SOLACE', 'IRONCLAD', 'MERIDIAN', 'TITANIA', 'OBERON', 'HELIOS', 'VANGUARD', 'KESTREL', 'ZENITH', 'BASTION', 'HARBINGER', 'SERAPH'];

export const STAR_NAMES = ['ALTAIR', 'KEPLER', 'EREBUS', 'VEGA', 'RIGEL', 'DENEB', 'ANTARES', 'SPICA', 'PROCYON', 'CAPELLA', 'REGULUS', 'ACHERNAR', 'BELLATRIX', 'CASTOR', 'POLLUX', 'MIRA', 'ALGOL', 'SIRRAH', 'MIZAR', 'ALCOR', 'HADAR', 'ACRUX', 'NUNKI', 'SADR', 'NAOS', 'IZAR', 'TARAZED', 'GIENAH', 'ZOSMA', 'ELECTRA', 'MAIA', 'ATLAS', 'HYPERION', 'JANUS', 'CHARON', 'NYX', 'THEMIS', 'ASTRAEA', 'OSIRIS', 'ANUBIS', 'SEKHMET', 'TARTARUS', 'ELYSIUM', 'AVALON', 'ASGARD', 'VALHALLA', 'CARTHAGE', 'ITHACA', 'TROY', 'CORINTH', 'SOLARIS', 'TANNHAUSER', 'CYGNUS', 'LYRA', 'DRACO', 'VELA', 'CORVUS', 'PAVONIS', 'ERIDANI', 'CETI'];
export const NAME_ROOTS = ['TITAN', 'HERMES', 'ATHENA', 'HECATE', 'ORPHEUS', 'DAEDALUS', 'PILGRIM', 'WIDOW', 'SAINT', 'EMPEROR', 'WANDERER', 'HERALD'];
export const NAME_NEW = ['EDEN', 'KYOTO', 'GENEVA', 'CAIRO', 'ARCADIA', 'HOPE', 'LISBON', 'DELPHI', 'SAMARKAND'];
export const NAME_TAIL = ["'S GATE", "'S REACH", "'S REST", "'S CROWN", "'S FALL"];
