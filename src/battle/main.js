// 会戦モードの本体: 開始画面 (背景はAIどうしの会戦) → 会戦 → 結果。描画・入力・音は本編のものを使う
import * as THREE from 'three';
import { BattleWorld } from './world.js';
import { SETS, SIZES, baseArmy, canAdd, cleanArmy, count, same, total } from './army.js';
import { ARCHETYPES, DT, LU } from '../sim/data.js';
import { View } from '../render/view.js';
import { Input } from '../input.js';
import { Audio } from '../audio.js';
import { BattleOverlay } from './overlay.js';
import { BattleHud } from './hud.js';
import { Eye, SEATS } from './eye.js';
import { Pilot } from './pilot.js';
import { hitCraft } from '../sim/combat.js';
import { Cockpit } from '../render/cockpit.js';
const SPD = [0.5, 1, 2, 4, 8], rnd = (a, b) => a + (b - a) * Math.random(), RECENTER = 3, V = new THREE.Vector3(), newSeed = () => (Math.random() * 0x7fffffff) | 0;

class BattleApp {
  constructor() {
    this.err = null; addEventListener('error', e => { this.err = { message: e.message, stack: e.error?.stack?.slice(0, 600) || '' }; }); addEventListener('unhandledrejection', e => { this.err = { message: String(e.reason) }; });
    this.now = 0; this.lastInput = 0; this.auto = false; this.paused = false; this.speed = 2; this.acc = 0; this.sel = null; this.hover = null; this.pending = null; this.watch = false; this.cine = false; this.pad = { x: innerWidth / 2, y: innerHeight / 2, show: false }; this.simMs = 0; this.errors = 0; this.phase = 'title'; this.after = 0; this.runs = 0; this.shotT = 0;
    const q = new URLSearchParams((location.hash || location.search).slice(1)), nation = (k, d) => ARCHETYPES.some(a => a.key === q.get(k)) ? q.get(k) : d; this.seed = q.has('seed') ? +q.get('seed') >>> 0 : null; this.opt = { me: nation('me', 'empire'), foe: nation('foe', 'republic'), size: SIZES[q.get('size')] ? q.get('size') : 'normal' }; this.armies = {}; for (const k in SIZES) this.armies[k] = [baseArmy(k), null]; // 規模ごとの [自軍, 敵軍] の構成。敵軍が null なら自軍と同じ
    const $ = id => document.getElementById(id); this.view = new View($('gl'), { lines: 16000 }); this.view.reveal = true; this.view.pit = new Cockpit(); this.pilot = new Pilot(this); this.eye = new Eye(this); this.ship = 0; /* 選んだ艦隊のうち、押した艦 */ this.cut = 0; /* 視点を切り替えた直後の暗さ */ this.over = new BattleOverlay(this, $('ov')); this.audio = new Audio(); this.hud = new BattleHud(this, $('ui')); this.input = new Input(this, $('ov')); const zoom = this.input.zoom; this.input.zoom = (k, x, y) => { if (this.all && x !== undefined) { this.view.rig.stop(); this.all = null; } zoom.call(this.input, k, x, y); }; // 全体の視点からは、カーソルの位置へ向かって拡大する
    addEventListener('resize', () => this.resize()); this.resize(); this.demo(); this.prev = performance.now(); this.raf = this.raf.bind(this); requestAnimationFrame(this.raf);
  }
  resize() { const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), d = Math.min(3, devicePixelRatio || 1); this.view.resize(w, h, d); this.over.resize(w, h, Math.min(2, d)); }
  // ---- 場面 ----------------------------------------------------------------
  enter(w) { this.w = w; const r = this.view.rig; this.eye.off(); this.ship = 0; this.cut = 0; r.stop(); r.max = Math.max(330, w.area.w * 4); /* 構成を増やすと戦場が広がるので、引ける距離も合わせる */ this.cf = null; this.sel = null; this.pending = null; this.hover = null; this.watch = false; this.cine = false; this.paused = false; this.acc = 0; this.after = 0; this.over.ping.length = 0; this.view.setWorld(w); this.hud.resetWorld(); this.runs++; }
  fadeTo(run) { if (this.trans) { if (!this.trans.done) this.trans.run = run; return; } this.trans = { t: 0, run, done: false }; } // 暗転を挟んで切り替える
  // 開始画面の背景。接敵するところまで進めておく
  demo() { this.phase = 'title'; const w = new BattleWorld({ ...this.opt, size: this.opt.size === 'single' ? 'normal' : this.opt.size, seed: newSeed(), auto: true }); this.enter(w); for (let i = 0; i < 700 && !w.field.fight; i++) w.step(); for (let i = 0; i < 80; i++) w.step(); this.shotT = 0; this.hud.refresh(); }
  title() { if (this.phase === 'title') return; this.fadeTo(() => this.demo()); }
  choose(k, v) { if (this.opt[k] === v) return; this.opt[k] = v; if (k !== 'size') this.fadeTo(() => this.demo()); this.hud.refresh(); } // 国家を選び直すと、背景の艦もその形になる
  // ---- 艦隊の構成の編集 (開始画面) ----------------------------------------------
  army(side, size = this.opt.size) { const A = this.armies[size]; return A[side] || A[0]; }
  // k: add=艦種 v を n 隻増減 set=例 v の構成にする all=その軍の全艦隊を同じ構成にする same=敵軍を自軍と同じにする reset=両軍を初期の構成に戻す
  edit(k, side = 0, i = 0, v, n = 0) {
    const size = this.opt.size, A = this.armies[size]; if (k === 'reset') { this.armies[size] = [baseArmy(size), null]; return true; } if (k === 'same') { A[1] = null; return true; }
    const L = this.army(side).map(s => ({ ...s })), s = L[i]; if (!s) return false; if (k === 'add') { if (n > 0 ? !canAdd(s, v) : !s[v] || total(L) < 2) return false; s[v] = (s[v] || 0) + n; } else if (k === 'set') L[i] = { ...SETS[v].ships }; else if (k === 'all') { if (!count(s)) return false; L.fill(s); } A[side] = L.map(q => ({ ...q })); return true;
  }
  edited(size = this.opt.size) { const A = this.armies[size], B = baseArmy(size); return A.some(L => L && L.some((s, i) => !same(s, B[i]))); }
  start(o = {}) { this.fadeTo(() => { this.enter(new BattleWorld({ ...this.opt, army: this.armies[this.opt.size], seed: o.seed ?? this.seed ?? newSeed() })); this.phase = 'fight'; this.speed = 2; this.opening(); this.hud.refresh(); }); return { ok: true }; }
  // 自軍の総旗艦の後ろから始め、戦場の全体が見える高さまで引く
  opening() { const w = this.w, r = this.view.rig, f = w.fleetsOf(w.player)[0], u = w.units.get(f.flag), p = this.view.unitPos(u, {}); r.jump(p.x, p.y, p.z, 9, Math.PI + 0.55, 0.2); this.overview(Math.PI + 0.25, 0.72, 5); }
  middle() { const S = this.w.field, A = this.w.area; return { x: S.x * LU + A.x, y: S.y * LU, z: S.z * LU }; }
  // 全体の視点: 両軍の艦隊がすべて収まる中心と距離。戦いの進みに合わせて動かし続け、手で動かしたら (移動・拡大) やめる
  frameAll(yaw = this.view.rig.yaw, pitch = this.view.rig.pitch) {
    const L = [...this.w.fleets.values()], m = this.middle(); if (!L.length) return { ...m, dist: 90 }; const c = Math.cos(yaw), n = Math.sin(yaw), A = this.w.area; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const f of L) { const x = f.ax - A.x, a = x * c - f.az * n, b = x * n + f.az * c, e = Math.max(0, f.hw - 6); /* 幅の広い艦隊の端まで入れる */ a0 = Math.min(a0, a - e); a1 = Math.max(a1, a + e); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const a = (a0 + a1) / 2, b = (b0 + b1) / 2, t = Math.tan(21 * Math.PI / 180), H = 1 - 2 * this.hud.e.top.offsetHeight / innerHeight, w = (a1 - a0) / 2 + 7, h = ((b1 - b0) / 2 + 7) * Math.max(0.3, Math.sin(Math.abs(pitch))), dep = (b1 - b0) / 2 * Math.cos(pitch); return { x: m.x + a * c + b * n, y: m.y, z: m.z - a * n + b * c, dist: Math.max(34, Math.min(this.view.rig.max * 0.97, Math.max(w / (t * innerWidth / innerHeight * (innerWidth > 860 ? 0.68 : 0.94)), h / (t * H)) + dep * 0.8)) };
  }
  overview(yaw, pitch, dur) { const r = this.view.rig, p = this.frameAll(yaw, pitch); let t = this.now; const get = () => { const q = r.fl ? this.frameAll(yaw, pitch) : this.frameAll(), k = 1 - Math.exp((t - this.now) * 0.9); t = this.now; for (const a of ['x', 'y', 'z']) p[a] += (q[a] - p[a]) * k; return p; }; this.all = { get, dist: p.dist }; r.fly(get, p.dist, yaw, pitch, dur); }
  keepAll(r, dt) { const A = this.all; if (!A || r.follow !== A.get) { this.all = null; return; } if (r.fl) return; if (Math.abs(r.g.dist / A.dist - 1) > 1e-3) { A.dist = 0; return; } A.dist = r.g.dist += (this.frameAll().dist - r.g.dist) * (1 - Math.exp(-dt * 0.5)); }
  // 開始画面のカメラ: 撃ち合っている主力艦を順に映す
  shot(dt) {
    this.shotT -= dt; const w = this.w, v = this.view, r = v.rig; if (this.shotT > 0 && this.star && !this.star.dead && !this.star.left) return; const L = w.field.units.filter(u => u.len > 1 && !u.dead && u !== this.star), H = L.filter(u => w.time - u.lastHit < 6), u = (H.length ? H : L)[Math.floor(Math.random() * (H.length || L.length))]; if (!u) return;
    this.star = u; this.shotT = rnd(8, 11); const t = w.units.get(u.tgt), a = t ? Math.atan2(u.x - t.x, u.z - t.z) + rnd(0.5, 1.1) * (Math.random() < 0.5 ? 1 : -1) : rnd(0, 6.28), last = {}, dist = u.len * 2.2 + rnd(3, 6), low = dist * (innerHeight > innerWidth ? 0.2 : 0.05) /* 下に出る設定の板に隠れないよう、艦を画面の上寄りに映す */, get = () => { if (u.sys >= 0 && v.unitPos(u, last)) last.y -= low; return last; }; const p = get(); r.jump(p.x, p.y, p.z, dist, a, rnd(0.12, 0.4)); r.follow = get; r.drift = rnd(0.02, 0.04) * (Math.random() < 0.5 ? 1 : -1);
  }
  // ---- Input から呼ばれる操作 --------------------------------------------------
  touchInput() { this.lastInput = this.now; }
  takeover() {}
  togglePause() { if (this.phase !== 'fight') return; this.paused = !this.paused; this.touchInput(); this.hud.refresh(); }
  setSpeed(v) { if (!SPD.includes(v)) return false; if (this.phase === 'fight') { this.speed = v; this.paused = false; this.hud.refresh(); } return true; }
  fullscreen() { const d = document; if (d.fullscreenElement) d.exitFullscreen?.(); else d.documentElement.requestFullscreen?.().catch(() => {}); }
  escape() { if (this.pending) this.pending = null; else if (this.hud.modal) this.hud.modal = null; else if (this.cine) this.cine = false; else if (this.eye.on) this.eye.leave(); else this.select(null); this.over.box = null; this.hud.menu = ''; this.hud.refresh(); }
  // ---- 選択 (艦隊だけ。敵の艦隊も選べるが命令は出せない) -------------------------------
  select(ids, at, ship = 0) { if (this.phase !== 'fight') return; this.eye.leave(); this.ship = ship; const L = (ids || []).filter(i => this.w.fleets.has(i)); if (L.join() !== this.sel?.ids.join()) this.hud.menu = ''; this.hud.shut = false; this.watch = false; this.pending = null; this.sel = L.length ? { type: 'fleets', ids: L, at } : null; if (this.sel) this.center(); else if (this.cf && this.view.rig.follow === this.cf) this.view.rig.stop(); this.hud.refresh(); }
  selectAll() { this.select(this.w.fleetsOf(this.w.player).map(f => f.id)); }
  toggle(id) { const L = this.selFleets().map(f => f.id); this.select(L.includes(id) ? L.filter(i => i !== id) : [...L, id], id); }
  selFleets(any) { const L = (this.sel?.ids || []).map(i => this.w.fleets.get(i)).filter(f => f && !f.dead); return any ? L : L.filter(f => f.fac === this.w.player); }
  primary(s = this.sel) { return s ? s.ids.includes(s.at) ? s.at : s.ids[0] : undefined; }
  isSel(p) { return !!this.sel && this.primary() === this.fleetOf(p); }
  fleetOf(p) { return p.type === 'unit' ? this.w.units.get(p.id)?.fleet : p.id; } // 札・点・枠はどれも艦隊を指す
  cycle(d) { if (this.pilot.riding) { this.pilot.next(d); return; } const L = this.w.fleetsOf(this.w.player); if (!L.length) return; const c = L.findIndex(f => f.id === this.primary()); this.select([L[c < 0 ? d > 0 ? 0 : L.length - 1 : (c + d + L.length) % L.length].id]); }
  click(x, y, add, touch) {
    if (this.phase !== 'fight') return null; if (this.pilot.riding) { if (!this.pilot.on) this.pilot.take(touch ? 'touch' : 'mouse'); return null; } /* 戦闘機の視点では、艦を選ばず操縦を引き継ぐ */ const p = this.over.pick(x, y, touch); if (this.pending) { this.resolve(x, y, p); return null; } if (!p) { if (!add && !this.eye.on) this.select(null); return null; } this.audio.ui('click'); const id = this.fleetOf(p); if (add && this.w.fleets.get(id)?.fac === this.w.player && this.selFleets().length) this.toggle(id); else this.select([id], id, p.type === 'unit' ? p.id : p.unit); return p;
  }
  boxSelect(b, add) { if (this.pilot.riding) return; const w = this.w, L = new Set(add ? this.selFleets().map(f => f.id) : []); for (const p of this.over.picks) { if (p.x < b.x0 || p.x > b.x1 || p.y < b.y0 || p.y > b.y1) continue; const f = w.fleets.get(this.fleetOf(p)); if (f && f.fac === w.player) L.add(f.id); } if (L.size) this.select([...L]); }
  // ---- 命令 ----------------------------------------------------------------
  command(k, a = {}, quiet) { let n = 0, er = ''; for (const f of this.selFleets()) { const r = this.w.order(this.w.player, f.id, k, a); if (r.ok) n++; else er = r.error; } if (!quiet || !n) this.report(n, er); this.hud.refresh(); return n; }
  report(n, er) { if (n) this.audio.ui('order'); else if (er) { this.hud.toast(er, 2, -1, true); this.audio.ui('error'); } }
  arm(k) { this.pending = { k }; }
  resolve(x, y, p) { const k = this.pending.k, foe = p && this.foe(p); if (k === 'attack' && !foe) { this.pending = null; this.hud.refresh(); return; } this.pending = null; if (k === 'attack' ? this.attack(p) : this.moveTo(x, y)) this.hud.done(); this.hud.refresh(); }
  foe(p) { const f = this.w.fleets.get(this.fleetOf(p)); return f && f.fac !== this.w.player ? f : null; }
  // 画面上の点が指す、戦場の面 (高さ 0) の位置。水平線より上なら null
  ground(x, y) { const S = this.w.field, r = this.view.rig, c = r.cam; V.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(c).sub(c.position).normalize(); let h = r.y + c.position.y - S.y * LU; if (this.eye.on && V.y < 0) h = Math.max(1.5, Math.abs(h)); /* 艦に乗っているときは目が戦場の面とほぼ同じ高さか、面より下にある。下を指せば、いつもその方角の先になるようにする */ const t = -h / V.y; return t > 0 && t < 2500 ? { x: r.x + c.position.x + V.x * t - S.x * LU, z: r.z + c.position.z + V.z * t - S.z * LU } : null; }
  // 複数の艦隊は、互いの位置関係を保ったまま動かす。通った命令の数を返す (attack も同じ)
  moveTo(x, y) {
    const L = this.selFleets(), g = this.ground(x, y), w = this.w; if (!L.length) return 0; if (!g) { this.report(0, '移動先は戦場の面を指す'); return 0; } let cx = 0, cz = 0; for (const f of L) { cx += f.ax / L.length; cz += f.az / L.length; } let n = 0, er = '';
    for (const f of L) { const r = w.order(w.player, f.id, 'move', { x: g.x + f.ax - cx, z: g.z + f.az - cz }); if (!r.ok) { er = r.error; continue; } n++; const S = w.field, p = { x: S.x * LU + r.x, y: S.y * LU + f.y0, z: S.z * LU + r.z }; this.over.ping.push({ t: 0, col: 'rgba(235,195,120,.95)', get: () => p }); } this.report(n, er); if (n) this.center(); this.hud.refresh(); return n;
  }
  attack(p) { const f = this.foe(p), w = this.w, u = p.type === 'unit' ? p.id : 0, n = this.command('attack', { target: f.id, unit: u }, true); if (!n) return 0; this.report(n); this.over.ping.push({ t: 0, col: 'rgba(255,100,80,.95)', get: () => { const q = w.units.get(u || f.flag); return q && !q.dead ? this.view.unitPos(q, {}) : null; } }); this.center(); return n; }
  context(x, y, queue, touch) { if (this.phase !== 'fight') return; if (this.pilot.riding) { if (!this.pilot.on) this.pilot.take(touch ? 'touch' : 'mouse'); return; } if (this.pending) { this.pending = null; this.hud.refresh(); return; } if (!this.selFleets().length) { if (this.sel) this.select(null); return; } const p = this.over.pick(x, y, touch); if (p && this.foe(p)) this.attack(p); else this.moveTo(x, y); }
  // ---- 視点: 選んだ艦隊の旗艦を中央に映し続ける -------------------------------------
  pickPos(p) { const w = this.w, u = w.units.get(p.type === 'unit' ? p.id : w.fleets.get(p.id)?.flag); return u && u.sys >= 0 ? this.view.unitPos(u, {}) : null; }
  spot(s) { const f = this.w.fleets.get(this.primary(s)), u = f && this.w.units.get(f.flag); return u && u.sys >= 0 ? { k: u.id, ...this.view.unitPos(u, {}) } : null; }
  get tracking() { return !!this.sel && !!this.cf && this.view.rig.follow === this.cf; }
  get watching() { return !!this.sel && this.watch; }
  // 選択対象を追う関数。旗艦が沈んで別の艦に移るときは、差を少しずつ消して画面が跳ねないようにする
  track() {
    let src = this.sel, k = 0, t = this.now; const o = { x: 0, y: 0, z: 0 }; this.ck = this.primary(); const get = () => { if (this.sel) src = this.sel; const q = this.spot(src), p = get.p, d = Math.exp((t - this.now) * 5); t = this.now; if (!q) return p; for (const a of ['x', 'y', 'z']) { o[a] = p && q.k !== k ? p[a] - q[a] : o[a] * d; q[a] += o[a]; } k = q.k; return get.p = q; }; get.p = null; get.solid = true; return this.cf = get;
  }
  center() { const r = this.view.rig; if (this.eye.on || this.tracking && this.ck === this.primary()) return; const E = r.goal; r.stop(); const get = this.track(); if (!get()) return; r.follow = get; r.g.dist = Math.max(E, this.lens() * 1.6 + 0.4); }
  lens() { const u = this.w.units.get(this.w.fleets.get(this.primary())?.flag); return u ? u.len : 1; }
  near() { return this.lens() * 4 + 3; } // 接近したときの距離
  focusSel() { if (!this.sel) return; this.eye.leave(); const r = this.view.rig; r.fly(this.track(), this.near(), r.yaw, 0.35); }
  focusOn(p) { if (this.phase !== 'fight') return; const id = this.fleetOf(p); if (!this.sel?.ids.includes(id)) this.select([id]); this.focusSel(); }
  watchSel() { if (!this.sel) return; this.focusSel(); this.watch = true; this.pending = null; this.hud.refresh(); }
  // 通知・履歴の行から、起きた所へ視点を移す。場所の記録がなければ、関わる艦隊を選ぶ
  canVisit(e) { return !!e.at || this.w.fleets.has(e.fleet); }
  visit(n) { const e = this.w.events.find(e => e.n === n), S = this.w.field, r = this.view.rig; if (!e || this.phase !== 'fight') return; if (!e.at) { this.select([e.fleet]); return; } const p = { x: S.x * LU + e.at.x, y: S.y * LU + e.at.y, z: S.z * LU + e.at.z }; this.select(null); this.all = null; r.fly(() => p, 20, r.yaw, Math.max(0.35, Math.min(0.9, r.pitch)), 1.6); }
  // 艦橋から見る艦: 押した艦。札や一覧から選んだときと、その艦がもういないときは旗艦
  aboard() { const w = this.w, u = w.units.get(this.ship); return u && !u.dead && this.sel?.ids.includes(u.fleet) ? u : w.units.get(w.fleets.get(this.primary())?.flag); }
  toBridge() { return this.phase === 'fight' && !!this.sel && this.eye.bridge(this.aboard()); }
  toFighter() { if (this.phase !== 'fight') return false; const re = this.eye.k === 'fighter' && !this.eye.fate, ok = this.eye.fighter(); if (!ok) this.report(0, re ? 'ほかに飛んでいる戦闘機がない' : '自軍の戦闘機がまだ飛んでいない'); return ok; }
  key(c) { if (c === 'KeyV') this.toFighter(); else if (c === 'KeyC') this.eye.flip(); else if (this.pilot.riding) this.pilot.key(c); else if (c === 'KeyB') this.toBridge(); }
  // ゲームパッドの SELECT と START。START は開始画面と結果の画面では会戦を始める
  padKey(i) { if (i === 8) { this.toFighter(); return true; } if (this.phase !== 'title' && !(this.w.done && this.after > 0.8)) return false; if (!this.trans) this.start(); return true; }
  toGalaxy() { if (this.phase !== 'fight') return; this.eye.leave(); const r = this.view.rig, p = Math.max(0.6, Math.min(1.2, r.pitch)); if (this.sel) r.fly(this.track(), this.frameAll(r.yaw, p).dist * 1.25, r.yaw, p, 1.6); else this.overview(r.yaw, p, 1.6); }
  // ---- ループ ---------------------------------------------------------------
  raf(t) { requestAnimationFrame(this.raf); const dt = Math.min(0.1, Math.max(0, (t - this.prev) / 1000)); this.prev = t; try { this.frame(dt); } catch (e) { this.err = { message: e.message, stack: (e.stack || '').slice(0, 900) }; if (this.errors++ < 5) console.error(e); } }
  frame(dt) {
    this.now += dt; let sdt = 0; if (this.trans) { const q = this.trans; q.t += dt; if (!q.done) { this.view.fade = Math.max(0, 1 - q.t / 0.45); if (q.t > 0.5) { q.done = true; q.t = 0; q.run(); this.view.fade = 0; this.view.fadeIn = 1; } } else { this.view.fade = Math.min(1, q.t / 0.8); if (q.t > 0.8) { this.trans = null; this.view.fade = 1; } } } else if (this.cut > 0) { this.cut = Math.max(0, this.cut - dt / 0.4); this.view.fade = 1 - this.cut ** 2; }
    const w = this.w, fight = this.phase === 'fight', sp = fight ? this.speed : 1; if (!this.paused) { this.acc = Math.min(this.acc + dt * sp, 0.9); const t0 = performance.now(); let n = 0; while (this.acc >= DT) { w.step(); this.acc -= DT; n++; if (performance.now() - t0 > 22) { this.acc = Math.min(this.acc, DT * 0.99); break; } } if (n) this.simMs += ((performance.now() - t0) / n - this.simMs) * 0.1; sdt = dt * sp; }
    if (w.done) this.after += dt; if (!fight) { if (this.after > 3 && !this.trans) this.fadeTo(() => this.demo()); else this.shot(dt); }
    if (this.sel) { const L = this.sel.ids.filter(i => w.fleets.has(i)); if (L.length !== this.sel.ids.length) { const lead = this.primary(); this.sel = L.length ? { type: 'fleets', ids: L, at: this.sel.at } : null; if (this.sel && lead !== this.primary()) this.center(); this.hud.refresh(); } }
    this.eye.tick(dt); const r = this.view.rig, eye = this.eye.on; if (this.watching || eye) this.lastInput = this.now; else if (this.sel && !this.paused && !this.tracking && !r.fl && !this.pending && !this.input.drag && !this.hud.hot && this.now - this.lastInput > RECENTER && this.spot(this.sel)) this.center();
    this.input.update(dt); if (fight && !eye) { this.keepAll(r, dt); this.fence(r); } this.pilot.update(dt, sdt * w.field.pace); this.hover = fight && !this.pilot.riding && this.mouse && !this.input.drag && !this.hud.hot ? this.over.pick(this.mouse.x, this.mouse.y) : null;
    this.view.render(dt, sdt, this.paused ? 1 : Math.min(1, this.acc / DT), this.audio); this.over.draw(dt); this.over.cv.style.opacity = this.view.fade ?? 1; this.over.cv.classList.toggle('target', !!this.pending); this.over.cv.classList.toggle('fly', this.pilot.live && this.pilot.dev === 'mouse' && !this.paused); this.hud.tick(dt); this.hud.place(dt); this.audio.tick(dt, { war: !w.over, tactical: r.mode === 'tactical', ships: Math.min(1, this.view.unitCount / 20) });
  }
  // 視点が戦場から離れすぎないようにする
  fence(r) { if (r.follow || r.fl) return; const m = this.middle(), A = this.w.area, X = A.w + 25, Z = A.d + 25; r.g.x = Math.max(m.x - X, Math.min(m.x + X, r.g.x)); r.g.z = Math.max(m.z - Z, Math.min(m.z + Z, r.g.z)); }
}
let app; try { app = new BattleApp(); } catch (e) { document.getElementById('ui').innerHTML = '<p style="padding:24px;color:#ff9d84">WebGL2を初期化できませんでした。対応ブラウザーで開いてください。</p>'; throw e; }

// ---- 自動テスト用インターフェース ----------------------------------------------------
window.__game = {
  state() {
    const w = app.w, r = app.view.rig; return { phase: app.phase, ready: !app.trans, time: w.time, tick: w.tick, speed: app.speed, paused: app.paused, seed: w.seed, run: app.runs, option: { ...app.opt, army: [0, 1].map(i => app.army(i)) }, size: w.opt.size, player: w.player, over: w.over && { ...w.over }, done: w.done, area: { ...w.area },
      sides: w.factions.map(f => ({ id: f.id, name: f.name, style: f.style, ships: w.alive(f.id), start: w.n0[f.id], power: w.pw[f.id] / w.p0[f.id], kills: f.stats.kills, lost: f.stats.lost })), plan: w.staff[1]?.plan,
      fleets: [...w.fleets.values()].map(f => ({ id: f.id, side: f.fac, name: f.name, kind: f.set, label: f.label, ships: f.ids.length, classes: f.ids.reduce((a, i) => { const k = w.units.get(i)?.cls; if (k) a[k] = (a[k] || 0) + 1; return a; }, {}), x: f.ax, z: f.az, order: { ...f.order }, formation: f.formation, engaged: f.engaged, threat: f.threat })), selection: app.sel ? [...app.sel.ids] : null, camera: { mode: r.mode, distance: r.dist, tracking: app.tracking, eye: app.eye.on ? { kind: app.eye.k, id: app.eye.o.id, seat: app.eye.seat, manual: app.pilot.on, side: app.eye.o.fac, lost: app.eye.fate } : null }, recentEvents: w.events.slice(-20).map(e => ({ n: e.n, t: e.t, type: e.type, text: e.text, at: e.at })) };
  },
  act(name, a = {}) {
    app.touchInput(); const bad = error => ({ ok: false, error }); switch (name) {
      case 'start': if (a.me) app.opt.me = a.me; if (a.foe) app.opt.foe = a.foe; if (SIZES[a.size]) app.opt.size = a.size; if (a.army) app.armies[app.opt.size] = [cleanArmy(a.army[0], app.opt.size), a.army[1] ? cleanArmy(a.army[1], app.opt.size) : null]; return app.start({ seed: a.seed }); case 'title': app.title(); return { ok: true }; case 'select': app.select(a.fleets || [a.fleet]); return app.sel ? { ok: true } : bad('艦隊が存在しない'); case 'deselect': app.select(null); return { ok: true }; case 'fighter': return app.toFighter() ? { ok: true } : bad('戦闘機が飛んでいない'); case 'bridge': return app.toBridge() ? { ok: true } : bad('艦隊を選んでいない'); case 'leave': app.eye.leave(); return { ok: true }; case 'seat': if (!SEATS[app.eye.k]?.[a.value]) return bad('戦闘機の視点では cockpit / behind、艦の視点では bridge / behind を指定する'); app.eye.sit(a.value); return { ok: true }; case 'pilot': if (!a.value) { app.pilot.auto(); return { ok: true }; } return app.pilot.take('key') ? { ok: true } : bad('戦闘機の視点ではない');
      case 'pause': app.paused = true; app.hud.refresh(); return { ok: true }; case 'resume': app.paused = false; app.hud.refresh(); return { ok: true }; case 'speed': return app.setSpeed(a.value) ? { ok: true } : bad('速度は 0.5/1/2/4/8');
      default: return app.w.order(app.w.player, a.fleet, name, a);
    }
  },
  diagnostics() { const v = app.view, i = v.r.info; return { fps: +v.fps.toFixed(1), frameMs: +v.ft.toFixed(2), simStepMs: +app.simMs.toFixed(3), drawCalls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, visibleUnits: v.unitCount, particles: v.parts.length, sprites: v.spr.last || 0, lines: v.lin.last || 0, lineMax: v.lin.max, quality: +v.quality.toFixed(2), resolution: [v.W, v.H], lastError: app.err || app.w.lastError }; },
};
if (__DEV__) { window.__app = app; app.hitCraft = hitCraft; }
