// 会戦モードの世界。本編の World を継承し、1 つの星系に両軍を並べて戦わせる。
// 銀河の生成 (背景の星空と星系) と戦闘の計算は本編のまま使い、内政・外交・補給・星系間の移動は動かさない
import { World, fleetPower, unitsOf } from '../sim/world.js';
import { ARCHETYPES, COLORS, DT, FORMATIONS, MAIN_LINE, SHIPS } from '../sim/data.js';
import { makeUnit, rangePower, setHeading, savePrev } from '../sim/units.js';
import { makeFleet, reform } from '../sim/fleet.js';
import { systemStep, fx } from '../sim/combat.js';
import { tacStep, aimOf } from './tactics.js';
import { Commander } from './commander.js';
import { TOUGH, arrange, cleanArmy } from './army.js';

export const ROUT = 0.2; // 残存戦力が開始時のこの割合を切った側が敗走する
// シールドの回復が火力を上回って決着しない構成がある。長引いたらシールドを弱めていき (始まりと、なくなるまでの秒数)、時間切れで残存戦力の割合が低い側を敗走させる
const WEAR = 300, FADE = 120; export const TIMEUP = 600;
const FRONT = 36, DEEP = 72, ROW = { bb: FRONT, dn: FRONT + 9, cv: FRONT + 17 }; // 中央から前列までの距離、戦場の奥行き (中央から)、艦隊の種類ごとの列の位置

export class BattleWorld extends World {
  // army: [自軍, 敵軍] の構成 (army.js)。敵軍を省くと自軍と同じ。auto: 自軍 (0) もAIが指揮する (開始画面の背景)
  constructor({ seed = 1, me = 'empire', foe = 'republic', size = 'normal', army = [], auto = false } = {}) {
    super(seed >>> 0); this.opt = { seed: seed >>> 0, me, foe, size }; const n = this.systems.length;
    this.factions = [me, foe].map((key, id) => {
      const A = ARCHETYPES.find(a => a.key === key) || ARCHETYPES[id], k = id && me === foe ? 1 : 0;
      return { id, arch: A, name: A.names[k], en: A.en[k], color: COLORS[id].hex, style: A.style, pirate: false, alive: true, capital: 0, systems: [], fleetNo: 0, mod: {}, tier: { w: 0, a: 0, s: 0, e: 0 }, stats: { kills: 0, lost: 0, killTon: 0 }, intel: Array.from({ length: n }, () => ({ level: 2, vis: true, foe: 0, t: 0, owner: -1, stp: 0 })) };
    });
    this.war[1] = this.war[16] = 1; this.roster = [[], []]; this.track = []; this.rout = null; this.done = false; this.away = [0, 1].map(() => ({ n: 0, p: 0 })); /* 敗走して戦場を離れた艦の数と戦力 */ this.wreckMax = 110;
    const own = cleanArmy(army[0], size), L = [own, army[1] ? cleanArmy(army[1], size) : own].map(arrange); this.stage(Math.max(L[0].half, L[1].half), Math.max(L[0].hw, L[1].hw)); for (const f of this.factions) this.deploy(f, L[f.id].fleets);
    this.powers(this.field); this.p0 = [0, 1].map(i => this.power(i)); this.pw = [...this.p0]; this.n0 = this.roster.map(r => r.length); this.record();
    this.staff = [auto ? new Commander(this, 0) : null, new Commander(this, 1)];
  }
  // 出来事の記録 (左下の通知と履歴)。1 戦の分はすべて残す。at は起きた場所 (星系内の座標)、fleet は関わる艦隊
  log(type, sys, facs, text, imp = 1, fleet = 0, at = this.sink?.at) {
    if (type === 'wipe' && this.rout) return; /* 敗走中は艦が跳躍して去るので、残りが沈んでも「全滅」とは知らせない */ this.events.push({ n: ++this.evNo, t: this.time, type, sys, facs, text: type === 'sunk' ? this.sink.text : text, imp, fleet, at: at || null });
  }
  // 本編が知らせるのは主力艦の轟沈だけなので、ほかの艦の沈没も加え、どの艦隊の艦かも書く
  onDestroyed(s, u, src) {
    const fl = this.fleets.get(u.fleet), big = u.len > 1; this.sink = { at: { x: u.x, y: u.y, z: u.z }, text: `${this.factions[u.fac].name} ${fl ? fl.name : ''}の${SHIPS[u.cls].jp}${u.name ? `「${u.name}」` : ''}が${big ? '轟沈' : '沈没'}` };
    if (!big) this.log('lost', s.id, [u.fac], this.sink.text, 1); super.onDestroyed(s, u, src); this.sink = null;
  }
  // 戦況の節目を記録する
  watch(s) {
    if (!this.met) { const u = s.units.find(u => u.lastHit > 0); if (u) { this.met = true; this.log('contact', s.id, [], '両軍が交戦を開始', 3, 0, { x: u.x, y: u.y, z: u.z }); } } if (this.over) return;
    for (const fl of this.fleets.values()) if (!fl.half && fleetPower(this, fl) < fl.p0 * 0.5) { fl.half = true; this.log('half', s.id, [fl.fac], `${this.factions[fl.fac].name} ${fl.name}の戦力が半分を切った`, 3, fl.id); }
    if (!this.worn && this.time > WEAR) { this.worn = true; this.log('wear', s.id, [], '戦いが長引き、両軍のシールドが弱まり始めた', 3); } if (!this.last && this.time > TIMEUP - 60) { this.last = true; this.log('last', s.id, [], '時間切れまであと1分', 3); }
  }
  setup() {} // 本編の国家の初期配置 (World の constructor から呼ばれる) は行わない

  // 戦場にする星系を選び、両軍の間に天体が入らないように惑星をどける
  stage(half, hw) {
    const r = this.rng, s = this.field = r.pick(this.systems.filter(q => !['BH', 'PSR', 'NS', 'BIN'].includes(q.star) && q.planets.length > 1));
    const w = half + Math.max(34, hw + 14), x = s.starR * 1.5 + w + 12; this.area = { x, w, d: DEEP }; s.lanes = []; s.jumpR = Math.max(s.jumpR, 260, x + w + 60); // 視点を戦場の端へ動かしても、この星系を映し続ける
    s.battle = { id: this.nextId++, sys: s.id, t0: 0, last: 0, lost: {}, big: 0, facs: [0, 1] };
    const A = this.area, blocked = p => { const X = Math.cos(p.phase) * p.orbit, Z = Math.sin(p.phase) * p.orbit, m = p.r * (p.ring ? 2.6 : 1.7) + 3; return Math.abs(X - A.x) < A.w + m && Math.abs(Z) < A.d + m; };
    for (const p of s.planets) { p.w *= 0.02; const d = r.chance(0.5) ? 0.1 : -0.1; for (let i = 0; i < 63 && blocked(p); i++) p.phase += d; }
    s.planets = s.planets.filter(p => !blocked(p)); s.planets.forEach((p, i) => { p.idx = i; });
    s.belts = s.belts.filter(b => Math.abs(b.r - A.x) > A.w + b.width);
  }
  // 前列に戦艦、その後ろに総旗艦、最後尾に空母を置く。自軍は手前 (z が負) から奥を向く
  deploy(f, L) {
    const sd = f.id ? 1 : -1; for (const { ships, i, k, label, hw, x, j } of L) {
      const X = this.area.x + x, Y = k === 'bb' ? (j % 2 ? 1.6 : -1.2) : k === 'dn' ? 0.6 : 2.4, Z = sd * ROW[k], U = [];
      for (const cls of MAIN_LINE) for (let n = 0; n < (ships[cls] || 0); n++) { const u = makeUnit(this, cls, f.id, this.field.id, X, Y, Z); for (const p of ['hull', 'hullMax', 'arm', 'armMax', 'sh', 'shMax']) u[p] *= TOUGH; u.sh0 = u.shMax; u.tier.w = f.id ? 0 : 1; U.push(u); } // tier.w は光線と弾の色だけを決める (威力は makeUnit で決まっている)
      f.fleetNo = i; /* 出撃しない艦隊があっても、番号は編集画面と同じにする */ const fl = makeFleet(this, f.id, this.field.id, U); Object.assign(fl, { label, set: k, hw, hx: 0, hz: -sd, ax: X, ay: Y, az: Z, y0: Y, formUser: true, order: { k: 'hold' }, foe: 0, threat: 99, aim: 0 }); this.shape(fl, 'line');
      for (const u of U) { const o = u.slot; u.x = fl.ax + o.x * fl.hz; u.y = fl.ay + o.y; u.z = fl.az + o.z * fl.hz; setHeading(u, 0, 0, -sd); savePrev(u); } fl.p0 = fleetPower(this, fl); fl.n0 = U.length; this.roster[f.id].push(...U);
    }
  }
  shape(fl, v) { fl.formation = v; reform(this, fl); }
  power(fac) { let p = 0; for (const fl of this.fleets.values()) if (fl.fac === fac) p += fleetPower(this, fl); return p; }
  fleetsOf(fac) { return [...this.fleets.values()].filter(f => f.fac === fac && !f.dead); }
  alive(fac) { let n = 0; for (const u of this.field.units) if (u.fac === fac && !u.dead) n++; return n; }
  record() { this.track.push([this.time, this.pw[0] / this.p0[0], this.pw[1] / this.p0[1]]); if (this.track.length > 400) this.track = this.track.filter((_, i) => i % 2 === 0); }

  step() {
    const s = this.field, T = ++this.tick; this.time = T * DT;
    for (const fl of this.fleets.values()) if (!fl.dead) tacStep(this, fl, s, DT);
    systemStep(this, s, DT); if (this.rout) this.flee(s, DT * s.pace);
    if (T % 10 === 0) { this.powers(s); this.cleanup(s); if (this.time > WEAR) for (const u of s.units) { u.shMax = u.sh0 * Math.max(0.001, 1 - (this.time - WEAR) / FADE); u.sh = Math.min(u.sh, u.shMax); } this.pw = [0, 1].map(i => this.power(i) + this.away[i].p); this.watch(s); if (T % 20 === 0 && !this.done) this.record(); if (!this.over) this.judge(); }
    if (!this.over) for (const c of this.staff) if (c && T % 20 === c.fac * 7) c.think();
  }
  judge() {
    const k = [0, 1].map(i => this.pw[i] / this.p0[i]), l = k[0] <= k[1] ? 0 : 1, late = this.time >= TIMEUP; if (k[l] >= ROUT && !late) return;
    this.over = { win: l !== this.player, loser: l, t: this.time, late }; this.log('rout', this.field.id, [l], `${late ? '時間切れ。' : ''}${this.factions[l].name}軍が敗走`, 5);
    this.rout = { t: 0, list: this.field.units.filter(u => u.fac === l).map(u => ({ u, at: 2.6 + this.rng.range(0, 3.4) + u.len, on: false })) };
    for (const fl of this.fleets.values()) fl.order = { k: fl.fac === l ? 'flee' : 'hold' };
  }
  // 敗走: 残った艦が背を向け、順に跳躍して戦場を離れる
  flee(s, dt) {
    const R = this.rout; R.t += dt; R.list = R.list.filter(q => {
      const u = q.u; if (u.dead) return false; if (!q.on && R.t > q.at - 1.6) { q.on = true; fx(this, s, { k: 'jcharge', u: u.id, dur: 1.6 }); } if (R.t < q.at) return true;
      const fl = this.fleets.get(u.fleet); fx(this, s, { k: 'jump', x: u.x, y: u.y, z: u.z, dx: u.R[6], dz: u.R[8], len: u.len, u: u.id }); const A = this.away[u.fac]; A.n++; A.p += rangePower(u); u.left = true; u.sys = -1; this.units.delete(u.id); s.units = s.units.filter(o => o !== u);
      if (fl) { fl.ids = fl.ids.filter(i => i !== u.id); if (!fl.ids.length) { fl.dead = true; this.fleets.delete(fl.id); s.fleets = s.fleets.filter(i => i !== fl.id); } else if (fl.flag === u.id) reform(this, fl); } return false;
    });
    if (!R.list.length && R.t > 7.5) this.done = true;
  }

  // ---- 命令 (AI・プレイヤー・テスト API の共通経路) --------------------------------
  order(fac, id, k, a = {}) {
    const bad = error => ({ ok: false, error }), fl = this.fleets.get(id); if (!fl || fl.dead) return bad('艦隊が存在しない'); if (fl.fac !== fac) return bad('自軍の艦隊ではない'); if (this.over) return bad('会戦は決着した');
    switch (k) {
      case 'move': { if (!Number.isFinite(a.x) || !Number.isFinite(a.z)) return bad('移動先が不正'); const p = this.clamp(a.x, a.z); fl.order = { k, ...p }; return { ok: true, ...p }; }
      case 'attack': { const u = a.unit ? this.units.get(a.unit) : null, t = this.fleets.get(a.target ?? u?.fleet); if (!t || t.dead || a.unit && !u) return bad('目標が存在しない'); if (!this.war[fac * 16 + t.fac]) return bad('敵の艦隊ではない'); fl.order = { k, fleet: t.id, unit: u ? u.id : 0 }; fl.focus = aimOf(this, fl).id; return { ok: true }; }
      case 'free': case 'hold': fl.order = { k }; return { ok: true };
      // 敵の方を向いたまま自陣の側へ下がる
      case 'back': { const sd = fac ? 1 : -1; fl.order = { k, ...this.clamp(fl.ax, fl.az + sd * 24) }; return { ok: true }; }
      case 'formation': if (!FORMATIONS[a.formation]) return bad('不明な陣形'); this.shape(fl, a.formation); return { ok: true };
      default: return bad('不明な命令: ' + k);
    }
  }
  clamp(x, z) { const A = this.area; return { x: Math.max(A.x - A.w, Math.min(A.x + A.w, x)), z: Math.max(-A.d, Math.min(A.d, z)) }; }
}
export { fleetPower, unitsOf };
