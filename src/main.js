// アプリケーション本体: 固定刻みシミュレーションと描画ループ、操作権の引き継ぎ、命令、テスト API
import { World, fleetPower, unitsOf } from './sim/world.js';
import { DT, LU, SHIPS, STATIONS, TECH, TREATY } from './sim/data.js';
import { findPath, etaTo } from './sim/fleet.js';
import { View } from './render/view.js';
import { Overlay } from './ui/overlay.js';
import { Hud, ORD } from './ui/hud.js';
import { Input } from './input.js';
import { Director } from './director.js';
import { Audio } from './audio.js';
import { Saves } from './save.js';
import { Tutorial } from './tutorial.js';
const SPD = [0.5, 1, 2, 4, 8], rnd = (a, b) => a + (b - a) * Math.random(), AUTO_RETURN = 15, RECENTER = 3, AUTOSAVE = 60;
class App {
  constructor() {
    this.err = null; addEventListener('error', e => { this.err = { message: e.message, stack: e.error?.stack?.slice(0, 600) || '' }; }); addEventListener('unhandledrejection', e => { this.err = { message: String(e.reason) }; });
    this.now = 0; this.lastInput = 0; this.lastMove = 0; this.auto = true; this.paused = false; this.speed = 2; this.acc = 0; this.sel = null; this.hover = null; this.pending = null; this.cine = false; this.overLeft = 15; this.pad = { x: innerWidth / 2, y: innerHeight / 2, show: false }; this.simMs = 0; this.errors = 0; this.tab = 0; this.paths = new Map(); this.etas = new WeakMap(); this.runs = 0; this.saves = new Saves(); this.tut = new Tutorial(this); this.played = false; this.saveT = 0;
    this.view = new View(document.getElementById('gl')); this.over = new Overlay(this, document.getElementById('ov')); this.audio = new Audio(); this.dir = new Director(this); this.hud = new Hud(this, document.getElementById('ui')); this.input = new Input(this, document.getElementById('ov')); const h = /seed=(\d+)/.exec(location.hash + location.search); this.load(h ? +h[1] : (Math.random() * 0x7fffffff) | 0); addEventListener('resize', () => this.resize()); this.resize(); this.intro(); if (!h) this.saves.ready.then(() => this.offer()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.autosave(); }); this.prev = performance.now(); this.raf = this.raf.bind(this); requestAnimationFrame(this.raf);
  }
  resize() { const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), d = Math.min(3, devicePixelRatio || 1); this.view.resize(w, h, d); this.over.resize(w, h, Math.min(2, d)); }
  load(seed) { this.enter(new World(seed >>> 0)); }
  enter(w) { this.tut.stop(); this.w = w; this.played = false; this.saveT = 0; this.savedTick = w.tick; this.w.playerAuto = this.auto; if (this.cf && this.view.rig.follow === this.cf) this.view.rig.follow = null; this.cf = null; this.sel = null; this.pending = null; this.hover = null; this.acc = 0; this.overLeft = 15; this.paths.clear(); this.view.setWorld(this.w); this.dir.reset(); this.hud.resetWorld(); this.runs++; }
  intro() { const w = this.w, f = w.factions[w.player], s = w.systems[f.capital], r = this.view.rig; r.jump(s.x * LU * 0.5, 0, s.z * LU * 0.5, 47000, rnd(0, 6.28), 0.95); r.drift = 0.03; this.dir.set('galaxy', {}, 4.2); this.hud.title(); this.hud.refresh(); }
  // 新しい銀河へ: 暗転を挟んで破棄と生成を行う
  newGame(seed, tut) { if (this.trans) return; this.trans = { t: 0, seed: seed ?? (Math.random() * 0x7fffffff) | 0, tut, done: false }; }
  continueGame() { this.w.continued = true; this.w.over = null; this.overLeft = 15; this.hud.refresh(); }
  // ---- セーブ --------------------------------------------------------------
  // 起動時、セーブがあれば「続きから」を、初めてならチュートリアルを勧める。選ばなければ後ろの銀河がそのまま自動で進む
  offer() { if (!this.auto || this.runs > 1 || !this.saves.recent.length && this.tut.seen) return; this.hud.modal = 'start'; this.hud.refresh(); document.querySelector('#modal [data-a=load],#modal [data-a=tutorial]')?.focus(); }
  async saveGame(k) {
    const w = this.w, f = w.factions[w.player], r = this.view.rig, v = { speed: this.speed, paused: this.paused, sel: this.sel, cam: this.auto ? null : { x: r.x, y: r.y, z: r.z, dist: r.dist, yaw: r.yaw, pitch: r.pitch } };
    if (w.over && !w.continued) return { ok: false, error: '決着した銀河は保存できない' }; this.saveT = 0; this.savedTick = w.tick; if (k !== 'auto') this.played = true;
    try { await this.saves.write(k, { name: f.name, color: f.color, time: w.time, systems: f.systems.length }, put => w.save(o => put({ w: o, view: v }))); return { ok: true }; } catch (e) { console.warn('保存に失敗', e); return { ok: false, error: e.name === 'QuotaExceededError' ? '保存先の空きが足りない' : e.message }; }
  }
  // 自分で命令を出した銀河だけを対象にする。起動しただけの銀河で前回の続きを上書きしないため
  async autosave() { const w = this.w; if (!this.played || this.tut.on || this.trans || this.saves.broken || w.over && !w.continued || w.tick === this.savedTick) return; const r = await this.saveGame('auto'); if (!r.ok && !this.saveErr) this.hud.toast('オートセーブに失敗: ' + r.error, 2, -1, true); this.saveErr = !r.ok; }
  // 読み終えてから暗転する。失敗したら今の銀河をそのまま続ける
  async loadGame(k) { if (this.loading) return { ok: false, error: '読み込み中' }; this.loading = true; try { const d = await this.saves.read(k); let w; try { w = World.restore(d.w); } catch (e) { throw new Error('セーブが壊れている', { cause: e }); } this.trans = { t: 0, world: w, view: d.view, done: false }; this.hud.modal = null; this.hud.refresh(); return { ok: true }; } catch (e) { console.warn('読み込みに失敗', e); return { ok: false, error: e.message }; } finally { this.loading = false; } }
  // 保存したときの視点・選択・速度で手動から再開する。自動指揮中の保存には視点がないので、首都を映す
  resume(w, v) {
    this.takeover(); this.enter(w); this.played = true; this.hud.seen = this.dir.seen = w.evNo; this.speed = v.speed; this.paused = v.paused; const r = this.view.rig, f = w.factions[w.player], s = w.systems[f.capital] || w.systems[f.systems[0]] || w.systems[0], c = v.cam || { x: s.x * LU, y: s.y * LU, z: s.z * LU, dist: 14000, yaw: 0.6, pitch: 0.95 };
    r.stop(); r.jump(c.x, c.y, c.z, c.dist, c.yaw, c.pitch); this.sel = v.sel; if (this.sel) this.center(); this.hud.refresh();
  }
  // ---- 操作権 --------------------------------------------------------------
  touchInput() { this.lastInput = this.now; if (this.w.over) this.overLeft = 15; }
  takeover() { if (!this.auto) return; this.auto = false; if (this.hud.modal === 'start') { this.hud.modal = null; this.tut.see(); } this.w.playerAuto = false; this.lastInput = this.now; const r = this.view.rig; if (r.fl) { const f = r.follow, d = Math.exp(r.fl.d1), far = r.fl.hump > 0.8 && r.fl.t < 0.5; if (far) r.stop(); else { r.g.dist = d; } void f; } r.drift = 0; this.hud.open.fleets = this.hud.opened ? this.hud.open.fleets : innerWidth > 860; this.hud.opened = true; this.hud.refresh(); }
  setAuto(v) { if (v === this.auto) return; if (!v) { this.takeover(); return; } this.tut.act('end'); this.auto = true; this.w.playerAuto = true; this.pending = null; this.sel = null; this.cine = false; this.pad.show = false; this.w.offers.length = 0; this.input.keys.clear(); this.dir.start(); this.hud.modal = null; this.hud.refresh(); }
  togglePause() { this.paused = !this.paused; this.touchInput(); this.hud.refresh(); }
  setSpeed(v) { if (!SPD.includes(v)) return false; this.speed = v; this.paused = false; this.hud.refresh(); return true; }
  // ---- 選択 ----------------------------------------------------------------
  select(s) { if (JSON.stringify(s) !== JSON.stringify(this.sel)) this.hud.menu = ''; this.hud.shut = false; this.sel = s; this.watch = false; this.pending = null; if (s) this.center(); else if (this.cf && this.view.rig.follow === this.cf && this.view.rig.dist > 60) this.view.rig.stop(); this.hud.refresh(); }
  // ---- 選択対象を画面中央に映し続ける ----------------------------------------------
  // 複数選択では最後に選んだ艦隊を中央に置く
  primary(s = this.sel) { return s?.type === 'fleets' ? s.ids.includes(s.at) ? s.at : s.ids[0] : undefined; }
  get tracking() { return !!this.sel && !!this.cf && this.view.rig.follow === this.cf; }
  // 選択対象の今の位置。k は位置の取り方 (艦隊は、広域では星系・それ以外では旗艦)。見失った他国の対象は null
  spot(s) {
    const w = this.w, v = this.view, D = v.rig.dist, me = w.player, I = w.factions[me].intel; if (s.type === 'system') return { k: 's', ...v.sysPos(s.id) }; if (s.type === 'planet') return { k: 'p', ...this.pickPos(s) }; const seen = f => f.fac === me || (f.sys >= 0 ? I[f.sys].vis : I[f.transit.a].vis || I[f.transit.b].vis);
    // 艦の位置。星系間の航行中は隊列の中の位置、跳躍を終えて現れるまでは艦隊の位置
    const ship = u => { const f = w.fleets.get(u.fleet); if (f && f.transit) return { k: 't' + u.id, ...v.transitPos(u) }; if (f && u.delay > 0) return { k: 'f' + f.id, ...v.fleetPos(f) }; return u.sys >= 0 ? { k: 'u' + u.id, ...v.unitPos(u) } : null; };
    if (s.type === 'unit') { const u = w.units.get(s.id), f = u && w.fleets.get(u.fleet); return u && !u.dead && (u.fac === me || (f ? seen(f) : u.sys >= 0 && I[u.sys].vis)) ? ship(u) : null; }
    const f = w.fleets.get(this.primary(s)); if (!f || f.dead || !seen(f)) return null; const u = w.units.get(f.flag); if (f.sys >= 0 && D > 2600) return { k: 'w' + f.id, ...v.sysPos(f.sys) }; return u && !u.dead && ship(u) || { k: 'f' + f.id, ...v.fleetPos(f) };
  }
  // 選択対象が動いているか (航行・跳躍準備・交戦・星系内の移動)。この間は自動指揮へ戻さず見届ける
  moving() { const s = this.sel, w = this.w, f = s && w.fleets.get(s.type === 'fleets' ? this.primary() : s.type === 'unit' ? w.units.get(s.id)?.fleet : 0); return !!f && !f.dead && (!!f.transit || !!f.engaged || f.ch > 0 || Math.hypot(f.gx - f.pgx, f.gy - f.pgy, f.gz - f.pgz) > DT); }
  // 注視: 対象へ寄って追い続け、横の命令は閉じる。選び直す (対象をもう一度クリックするなど) か、選択を外すと終わる。注視している間は自動指揮へ戻らない
  get watching() { return !!this.sel && !!this.watch; }
  watchSel() { if (!this.sel || this.auto) return; this.focusSel(); this.watch = true; this.pending = null; this.hud.refresh(); }
  get idle() { return this.now - Math.max(this.lastInput, this.lastMove); }
  // 選択対象を追う関数を作る。位置の取り方が変わる瞬間は差を少しずつ消し、画面が跳ねないようにする
  track() {
    let src = this.sel, k = '', t = this.now, o = { x: 0, y: 0, z: 0 }; this.ck = this.selKey(); const get = () => { if (this.sel) src = this.sel; const q = this.spot(src), p = get.p, d = Math.exp((t - this.now) * (6 + 14 * Math.min(1, Math.hypot(o.x, o.y, o.z) / this.view.rig.dist))); t = this.now; if (!q) return p; for (const a of ['x', 'y', 'z']) { o[a] = p && q.k !== k ? p[a] - q[a] : o[a] * d; q[a] += o[a]; } k = q.k; return get.p = q; }; get.p = null; get.solid = true; return this.cf = get;
  }
  selKey() { const s = this.sel; return s && [s.type, s.id, s.sys, s.idx, this.primary()].join(); }
  // 今の拡大率のまま選択対象を中央へ寄せる。遠い対象へは一度引いてから移る
  center() {
    const r = this.view.rig, s = this.sel, w = this.w; if (this.auto || this.tracking && this.ck === this.selKey()) return; r.stop(); const get = this.track(), p = get(); if (!p) return; const u = s.type === 'unit' ? w.units.get(s.id) : s.type === 'fleets' ? w.units.get(w.fleets.get(this.primary())?.flag) : null, D = Math.max(r.g.dist, s.type === 'system' ? w.systems[s.id].starR * 3.2 : s.type === 'planet' ? w.systems[s.sys].planets[s.idx].r * 3 : u ? u.len * 1.6 + 0.4 : 0);
    if (r.dist < 2600 && Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z) > r.dist * 2.5) r.fly(get, D, r.yaw, r.pitch, 1.8); else { r.follow = get; r.g.dist = D; }
  }
  selFleets(any) { if (this.sel?.type !== 'fleets') return []; const L = this.sel.ids.map(i => this.w.fleets.get(i)).filter(f => f && !f.dead); return any ? L : L.filter(f => f.fac === this.w.player); }
  escape() { if (this.pending) this.pending = null; else if (this.hud.modal) this.hud.modal = null; else if (this.cine) this.cine = false; else this.sel = null; this.over.box = null; this.hud.menu = ''; this.hud.refresh(); }
  cycle(d) { const L = [...this.w.fleets.values()].filter(f => f.fac === this.w.player).sort((a, b) => (b.mil - a.mil) || a.id - b.id); if (!L.length) return; const c = this.sel?.type === 'fleets' ? L.findIndex(f => f.id === this.sel.ids[0]) : d > 0 ? -1 : 0; const f = L[(c + d + L.length) % L.length]; this.select({ type: 'fleets', ids: [f.id] }); if (this.view.rig.mode !== 'galaxy') this.focusSel(); }
  pickPos(p) { const v = this.view, w = this.w; if (p.type === 'system') return v.sysPos(p.id, {}); if (p.type === 'fleet') { const f = w.fleets.get(p.id); return f && v.flagPos(f, {}); } if (p.type === 'unit') { const u = w.units.get(p.id); return u ? u.sys >= 0 ? v.unitPos(u, {}) : v.transitPos(u, {}) : null; } if (p.type === 'planet') { const O = w.planetPos(w.systems[p.sys].planets[p.idx], v.vt, {}), s = v.sysPos(p.sys, {}); return { x: s.x + O.x, y: s.y + O.y, z: s.z + O.z }; } }
  click(x, y, add, touch) {
    const p = this.over.pick(x, y, touch), w = this.w; if (this.pending) { this.resolve(p, add); return null; } if (!p) { if (!add) this.select(null); return null; } this.audio.ui('click');
    if (p.type === 'fleet') { if (add && this.sel?.type === 'fleets') this.select({ type: 'fleets', ids: this.sel.ids.includes(p.id) ? this.sel.ids.filter(i => i !== p.id) : [...this.sel.ids, p.id], at: p.id }); else this.select({ type: 'fleets', ids: [p.id] }); } else if (p.type === 'system') this.select({ type: 'system', id: p.id }); else if (p.type === 'planet') this.select({ type: 'planet', sys: p.sys, idx: p.idx }); else if (p.type === 'unit') { const u = w.units.get(p.id); if (u && !u.st && u.fleet && (this.watching || this.hud.shut || !(this.sel?.type === 'fleets' && this.sel.ids[0] === u.fleet))) this.select({ type: 'fleets', ids: [u.fleet] }); else this.select({ type: 'unit', id: p.id }); } return p;
  }
  boxSelect(b, add) { const w = this.w, L = new Map(); for (const p of this.over.picks) { if (p.x < b.x0 || p.x > b.x1 || p.y < b.y0 || p.y > b.y1) continue; let f = p.type === 'fleet' ? w.fleets.get(p.id) : p.type === 'unit' ? w.fleets.get(w.units.get(p.id)?.fleet) : null; if (f && f.fac === w.player) L.set(f, Math.min(L.get(f) ?? 1e9, Math.hypot(p.x - (b.x0 + b.x1) / 2, p.y - (b.y0 + b.y1) / 2))); } let l = [...L.keys()]; if (l.some(f => f.mil)) l = l.filter(f => f.mil); if (l.length) this.select({ type: 'fleets', ids: [...new Set([...(add && this.sel?.type === 'fleets' ? this.sel.ids : []), ...l.map(f => f.id)])], at: l.reduce((a, f) => L.get(f) < L.get(a) ? f : a).id }); }
  // ---- 視点 ----------------------------------------------------------------
  flySystem(id, d) { const v = this.view, P = v.sysPos(id, {}); v.rig.fly(this.isSel({ type: 'system', id }) ? this.track() : () => P, d || this.near({ type: 'system', id }), v.rig.yaw, d > 2600 ? 0.95 : 0.55); }
  toGalaxy() { const r = this.view.rig, x = r.x, z = r.z; if (this.sel && !this.auto) { r.fly(this.track(), 60000, r.yaw, 1.0); return; } r.fly(() => ({ x: x * 0.5, y: 0, z: z * 0.5 }), 44000, r.yaw, 1.0); r.follow = null; }
  isSel(p) { const s = this.sel; return !!s && !this.auto && (p.type === 'fleet' ? this.primary() === p.id : s.type === p.type && (p.type === 'planet' ? s.sys === p.sys && s.idx === p.idx : s.id === p.id)); }
  // 接近したときの距離。命令の吹き出しの置き場所も、この距離での大きさを見込んで決める
  near(p = this.sel) {
    const w = this.w; if (p.type === 'system') return Math.min(520, 170 + w.systems[p.id].starR * 12); if (p.type === 'planet') return w.systems[p.sys].planets[p.idx].r * 5.7; /* 横に命令の吹き出しが収まる大きさ */ if (p.type === 'unit') return (w.units.get(p.id)?.len ?? 1) * 3.2 + 0.5;
    const g = this.lead(w.fleets.get(p.type === 'fleet' ? p.id : this.primary(p))); return g ? g.len * 4 + 3 : 5;
  }
  // 艦隊へ接近するときに映す艦。星系間の航行中は隊列を映すので、ない
  lead(f) { const w = this.w; return f && f.sys >= 0 ? w.units.get(f.flag) || w.units.get(f.ids[0]) : undefined; }
  focusPick(p) {
    const w = this.w, r = this.view.rig, own = this.isSel(p); if (p.type === 'system') { this.select({ type: 'system', id: p.id }); this.flySystem(p.id); return; } const len = this.near(p); if (p.type === 'unit' && !w.units.has(p.id)) return; if (p.type === 'fleet') { const f = w.fleets.get(p.id), g = this.lead(f); if (!f) return; if (g) p = { type: 'unit', id: g.id }; }
    let last = null; r.fly(own ? this.track() : () => last = this.pickPos(p) || last, len, r.yaw, 0.35);
  }
  // 選択して接近する (ダブルクリックなど)
  focusOn(p) { this.select(p.type === 'fleet' ? { type: 'fleets', ids: [p.id] } : p.type === 'planet' ? { type: 'planet', sys: p.sys, idx: p.idx } : { type: p.type, id: p.id }); this.focusSel(); }
  focusSel(keep) { const s = this.sel; if (!s) return; if (s.type === 'fleets') { if (s.ids.length) this.focusPick({ type: 'fleet', id: this.primary() }); } else if (s.type === 'system') this.flySystem(s.id, keep && this.view.rig.mode === 'galaxy' ? 9000 : 0); else this.focusPick(s); }
  // ---- 命令 (UI・テスト API は必ず World.command を通る) --------------------------
  cmd(name, a, quiet) { const r = this.w.command(this.w.player, name, a); if (!r.ok) { if (!quiet) { this.hud.toast(r.error, 2, -1, true); this.audio.ui('error'); } } else if (!quiet) this.audio.ui('order'); if (r.ok) { this.played = true; this.tut.did(name, a); } return r; }
  arm(k) { this.pending = { k, label: ORD[k] }; }
  resolve(p, queue) { const k = this.pending.k; if (!p) { this.pending = null; this.hud.refresh(); return; } if (!queue) this.pending = null; if (this.issue(k, p, queue) && !queue) { this.center(); this.hud.done(); } this.hud.refresh(); }
  sysOf(p) { const w = this.w; if (!p) return -1; if (p.type === 'system') return p.id; if (p.type === 'planet') return p.sys; if (p.type === 'unit') return w.units.get(p.id)?.sys ?? -1; const f = w.fleets.get(p.id); return f ? (f.sys >= 0 ? f.sys : f.transit.b) : -1; }
  issue(k, p, queue) {
    const w = this.w, L = this.selFleets(), sys = this.sysOf(p); let ok = 0, er = ''; if (sys < 0) return; const tf = p.type === 'fleet' ? w.fleets.get(p.id) : p.type === 'unit' ? w.fleets.get(w.units.get(p.id)?.fleet) : null;
    for (const f of L) { let r; const a = { fleet: f.id, sys, queue }; if (k === 'attack' && tf && tf.fac !== w.player) r = this.cmd('attack', { ...a, target: tf.id }, 1); else if (k === 'escort') { const t = tf && tf.fac === w.player ? tf : null; r = t ? this.cmd('escort', { fleet: f.id, target: t.id, queue }, 1) : { ok: false, error: '護衛する自国艦隊を選択' }; } else if (k === 'resupply') r = tf ? this.cmd('resupply', { fleet: f.id, target: tf.id, queue }, 1) : { ok: false, error: '補給する艦隊を選択' }; else if (k === 'colonize') { const S = w.systems[sys]; let pl = p.type === 'planet' ? p.idx : -1; if (pl < 0) { let b = 0.29; for (const q of S.planets) if (!q.colony && q.type !== 'gas' && q.hab + (w.factions[w.player].mod.hab || 0) > b) { b = q.hab + (w.factions[w.player].mod.hab || 0); pl = q.idx; } } r = this.cmd('colonize', { ...a, planet: pl }, 1); } else if (k === 'trade') { const from = f.sys >= 0 ? f.sys : f.transit.b, base = w.factions[w.player].capital; r = this.cmd('trade', { fleet: f.id, a: base !== sys ? base : from, b: sys, queue }, 1); } else r = this.cmd(k, a, 1); if (r.ok) ok++; else er = r.error; }
    if (ok) { this.audio.ui('order'); const bad = k === 'attack' || k === 'invade'; this.over.ping.push({ t: 0, col: bad ? 'rgba(255,100,80,.95)' : 'rgba(235,195,120,.95)', get: () => this.pickPos(p) || this.view.sysPos(sys, {}) }); } else if (er) { this.hud.toast(er, 2, -1, true); this.audio.ui('error'); } return ok;
  }
  // 右クリック: 対象と艦種から命令を選ぶ
  context(x, y, queue, touch) {
    if (this.pending) { this.pending = null; this.hud.refresh(); return; } const L = this.selFleets(); if (!L.length) { if (this.sel) this.select(null); return; } const p = this.over.pick(x, y, touch); if (!p) return; const w = this.w, me = w.player, sys = this.sysOf(p); if (sys < 0) return; const S = w.systems[sys], lv = w.factions[me].intel[sys].level, war = S.owner >= 0 && w.war[me * 16 + S.owner], ids = this.sel.ids;
    const tf = p.type === 'fleet' ? w.fleets.get(p.id) : p.type === 'unit' && w.units.get(p.id)?.fleet ? w.fleets.get(w.units.get(p.id).fleet) : null; if (tf && ids.includes(tf.id)) return; const groups = {}; for (const f of L) { let k = 'move'; if (tf) k = tf.fac === me ? (f.kind === 'supply' && tf.mil ? 'resupply' : 'escort') : w.war[me * 16 + tf.fac] && f.mil ? 'attack' : 'move'; else if (f.mil) k = war ? 'attack' : 'move'; else if (f.kind === 'science') k = lv < 2 ? 'survey' : 'move'; else if (f.kind === 'builder') k = S.owner < 0 && lv >= 2 ? 'outpost' : 'move'; else if (f.kind === 'colony') k = S.owner === me && S.planets.some(q => !q.colony && q.type !== 'gas' && q.hab + (w.factions[me].mod.hab || 0) >= 0.3) ? 'colonize' : 'move'; else if (f.kind === 'transport') k = war ? 'invade' : 'move'; else if (f.kind === 'miner') k = S.owner === me ? 'mine' : 'move'; else if (f.kind === 'salvager') k = S.wrecks.length ? 'salvage' : 'move'; (groups[k] ||= []).push(f.id); } const s0 = this.sel; let n = 0; for (const k in groups) { this.sel = { type: 'fleets', ids: groups[k] }; n += this.issue(k, p, queue) || 0; } this.sel = s0; if (n && !queue) this.center(); this.hud.refresh();
  }
  // 通った命令の数を返す
  fleetCmd(k, d) { const L = this.selFleets(); let n = 0; const run = (name, a) => { const r = this.cmd(name, a); if (r.ok) n++; return r; }; if (k === 'merge') { const m = L.filter(f => f.mil), t = m[0]; for (const f of m.slice(1)) run('merge', { fleet: f.id, target: t.id }); return n; } for (const f of L) { if (k === 'formation') { if (f.mil) run('formation', { fleet: f.id, formation: d.v }); } else if (k === 'split') { const r = run('split', { fleet: f.id }); if (r.ok) this.sel = { type: 'fleets', ids: [f.id, r.fleet] }; } else run(k, { fleet: f.id }); } return n; }
  path(f, a, b) { const k = f.id + ':' + a + ':' + b, q = this.paths.get(k); if (q && this.now - q.t < 1.5) return q.p; const p = findPath(this.w, f.fac, a, b, { mil: f.mil, force: true }); if (this.paths.size > 80) this.paths.clear(); this.paths.set(k, { t: this.now, p }); return p; }
  eta(f) { const o = f.orders[0]; if (!o || !(o.sys >= 0) || (o.sys === f.sys && !f.transit)) return null; const c = this.etas.get(f); let t; if (c && this.now - c.t < 0.4 && c.o === o.sys) t = c.v; else { t = etaTo(this.w, f, o.sys); this.etas.set(f, { t: this.now, v: t, o: o.sys }); } if (t == null) return null; const m = t / 10; return m < 1 ? '1か月未満' : `約${m.toFixed(0)}か月`; }
  fullscreen() { const d = document; if (d.fullscreenElement) d.exitFullscreen?.(); else d.documentElement.requestFullscreen?.().catch(() => {}); }
  // ---- ループ ---------------------------------------------------------------
  raf(t) { requestAnimationFrame(this.raf); const dt = Math.min(0.1, Math.max(0, (t - this.prev) / 1000)); this.prev = t; try { this.frame(dt); } catch (e) { this.err = { message: e.message, stack: (e.stack || '').slice(0, 900) }; if (this.errors++ < 5) console.error(e); } }
  frame(dt) {
    this.now += dt; const w = this.w; let sdt = 0;
    if (this.trans) { const q = this.trans; q.t += dt; if (!q.done) { this.view.fade = Math.max(0, 1 - q.t / 0.8); if (q.t > 0.85) { q.done = true; const s = this.speed; if (q.world) this.resume(q.world, q.view); else { this.load(q.seed); if (!this.auto) this.speed = s; this.paused = false; this.intro(); if (q.tut) this.tut.start(); } this.lastInput = this.now; this.view.fade = 0; this.view.fadeIn = 1; q.t = 0; } } else { this.view.fade = Math.min(1, q.t / 1.2); if (q.t > 1.2) { this.trans = null; this.view.fade = 1; } } }
    this.saveT += dt; if (this.saveT > AUTOSAVE) this.autosave();
    const over = this.w.over && !this.w.continued; if (!this.paused && !over) { this.acc = Math.min(this.acc + dt * this.speed, 0.9); const t0 = performance.now(); let n = 0; while (this.acc >= DT) { this.w.step(); this.acc -= DT; n++; if (performance.now() - t0 > 22) { this.acc = Math.min(this.acc, DT * 0.99); break; } } if (n) this.simMs += ((performance.now() - t0) / n - this.simMs) * 0.1; sdt = dt * this.speed; }
    if (over) { this.overLeft -= dt; if (this.overLeft <= 0 && !this.trans) { if (!this.auto) this.setAuto(true); this.newGame(); } }
    if (this.auto) { if (!over && !this.paused) this.dir.update(dt); } else if (!this.paused && !over) {
      if (this.watching || this.moving() || this.tut.on) this.lastMove = this.now; if (this.idle > AUTO_RETURN) this.setAuto(true);
      // 視点を手で動かした後は、手が止まったら選択対象へ戻って追い続ける。命令の対象を選んでいる間とメニューに触れている間は待つ
      else if (this.sel && !this.tracking && !this.view.rig.fl && !this.pending && !this.input.drag && !this.hud.hot && this.now - this.lastInput > RECENTER && this.spot(this.sel)) this.center();
    }
    this.tut.tick(dt); this.input.update(dt); if (this.mouse && !this.auto && !this.input.drag && !this.hud.hot) { const h = this.over.pick(this.mouse.x, this.mouse.y); this.hover = h; } else this.hover = null;
    if (this.sel) { if (this.sel.type === 'fleets') { const l = this.sel.ids.filter(i => this.w.fleets.has(i)); if (l.length !== this.sel.ids.length) this.sel = l.length ? { type: 'fleets', ids: l } : null; } else if (this.sel.type === 'unit' && !this.w.units.has(this.sel.id)) this.sel = null; }
    this.view.render(dt, sdt, this.paused || over ? 1 : Math.min(1, this.acc / DT), this.audio); this.over.draw(dt); this.over.cv.style.opacity = this.view.fade ?? 1; this.over.cv.classList.toggle('target', !!this.pending); this.hud.tick(dt); this.hud.place(dt); const tw = this.w; this.audio.tick(dt, { war: tw.factions.some(f => !f.pirate && tw.war[tw.player * 16 + f.id]), tactical: this.view.rig.mode === 'tactical', ships: Math.min(1, this.view.unitCount / 20) });
  }
}
let app; try { app = new App(); } catch (e) { document.getElementById('ui').innerHTML = '<p style="padding:24px;color:#ff9d84">WebGL2を初期化できませんでした。対応ブラウザーで開いてください。</p>'; throw e; }

// ---- 自動テスト用インターフェース ----------------------------------------------------
const V = { star: 'system' };
window.__game = {
  state() {
    const w = app.w, me = w.player, treaty = {}; for (const f of w.factions) { if (f.pirate) continue; treaty[f.id] = {}; for (const g of w.factions) if (g !== f && !g.pirate) treaty[f.id][g.id] = w.treaty(f.id, g.id); }
    return { time: w.time, date: w.date, tick: w.tick, speed: app.speed, paused: app.paused, seed: w.seed, mode: app.auto ? 'auto' : 'manual', run: app.runs, player: me, over: w.over && !w.continued ? { ...w.over } : null,
      nations: w.factions.map(f => { const fl = [...w.fleets.values()].filter(x => x.fac === f.id); let ships = 0, p = 0; for (const x of fl) { ships += x.ids.length; if (x.mil) p += fleetPower(w, x); } return { id: f.id, name: f.name, archetype: f.arch.key, pirate: !!f.pirate, alive: f.alive, color: f.color, capital: f.capital, systems: [...f.systems], resources: { ...f.res }, income: { ...f.rate }, population: f.pop, fleets: fl.length, ships, power: Math.round(p), research: f.research ? { id: f.research.id, progress: f.research.p / TECH[f.research.id].cost } : null, techs: Object.keys(f.techs), diplomacy: treaty[f.id] || {}, goal: f.ai.goal, stats: { ...f.stats } }; }),
      systems: w.systems.map(s => ({ id: s.id, name: s.name, star: s.star, owner: s.owner, planets: s.planets.map(p => ({ index: p.idx, type: p.type, hab: p.hab, colony: p.colony ? { nation: p.colony.fac, pop: p.colony.pop } : null })), lanes: [...s.lanes], intel: w.factions[me].intel[s.id].level, stations: s.units.filter(u => u.st).map(u => u.cls), build: s.build.map(b => ({ type: b.type, progress: b.p || 0, paid: b.paid })), yard: (s.yard || []).map(q => ({ cls: q.cls, progress: q.p, paid: q.paid })), siege: s.siege ? { by: s.siege.by, progress: s.siege.prog } : null, claim: s.claim ? { by: s.claim.fac, progress: s.claim.p } : null })),
      fleets: [...w.fleets.values()].map(f => ({ id: f.id, nation: f.fac, name: f.name, kind: f.kind, system: f.sys, transit: f.transit ? { from: f.transit.a, to: f.transit.b, progress: f.transit.d / f.transit.len } : null, ships: f.ids.length, state: f.state, orders: f.orders.map(o => ({ type: o.k, system: o.sys, fleet: o.fleet })), supply: f.supply, engaged: !!f.engaged, manual: !!f.manual })),
      battles: [...w.battles.values()].map(b => ({ id: b.id, system: b.sys, nations: b.facs, since: b.t0, losses: { ...b.lost } })), saves: { ...app.saves.list }, wars: w.wars.map(x => ({ a: x.a, b: x.b, start: x.t, end: x.end || null, result: x.result })), totals: { ...w.stat }, camera: { mode: app.view.rig.mode, distance: app.view.rig.dist, focus: app.view.focus, x: app.view.rig.x, y: app.view.rig.y, z: app.view.rig.z, shot: app.auto ? app.dir.shot?.kind : null }, selection: app.sel ? { ...app.sel } : null, victory: w.victoryInfo(), offers: w.offers.map(o => ({ ...o })), tutorial: app.tut.info, recentEvents: w.events.slice(-20).map(e => ({ t: e.t, type: e.type, system: e.sys, text: e.text })) };
  },
  act(name, a = {}) {
    const w = app.w, bad = error => ({ ok: false, error }), sysOk = i => w.systems[i] ? null : bad('星系が存在しない'); app.touchInput();
    switch (name) {
      case 'selectSystem': return sysOk(a.sys) || (app.select({ type: 'system', id: a.sys }), { ok: true }); case 'selectFleet': { const ids = (a.fleets || [a.fleet]).filter(i => w.fleets.has(i)); if (!ids.length) return bad('艦隊が存在しない'); app.select({ type: 'fleets', ids }); return { ok: true }; } case 'selectPlanet': if (!w.systems[a.sys]?.planets[a.planet]) return bad('惑星が存在しない'); app.select({ type: 'planet', sys: a.sys, idx: a.planet }); return { ok: true }; case 'deselect': app.select(null); return { ok: true };
      case 'pause': app.paused = true; app.hud.refresh(); return { ok: true }; case 'resume': app.paused = false; app.hud.refresh(); return { ok: true }; case 'speed': return app.setSpeed(a.value ?? a.speed) ? { ok: true } : bad('速度は 0.5/1/2/4/8'); case 'mode': case 'setMode': if (!['auto', 'manual'].includes(a.mode)) return bad('mode は auto / manual'); app.setAuto(a.mode === 'auto'); return { ok: true };
      case 'newGame': app.newGame(a.seed); return { ok: true }; case 'continue': if (!w.over) return bad('終了していない'); app.continueGame(); return { ok: true };
      case 'save': return app.saveGame(String(a.slot ?? 1)); case 'load': return app.loadGame(String(a.slot ?? 1)); case 'tutorial': return app.tut.begin(); // どれも Promise を返す
      case 'camera': { const r = app.view.rig; if (a.fleet !== undefined) { if (!w.fleets.has(a.fleet)) return bad('艦隊が存在しない'); app.focusPick({ type: 'fleet', id: a.fleet }); return { ok: true }; } if (a.mode === 'galaxy') { app.toGalaxy(); return { ok: true }; } const id = a.sys ?? w.factions[w.player].capital; const e = sysOk(id); if (e) return e; if (a.planet !== undefined) { if (!w.systems[id].planets[a.planet]) return bad('惑星が存在しない'); app.focusPick({ type: 'planet', sys: id, idx: a.planet }); return { ok: true }; } if (a.mode === 'tactical') { const u = w.systems[id].units.filter(q => !q.dead && q.delay <= 0).sort((x, y) => (y.mil - x.mil) || y.len - x.len)[0]; if (!u) return bad('対象がいない'); app.focusPick({ type: 'unit', id: u.id }); return { ok: true }; } app.flySystem(id, a.distance); if (a.yaw !== undefined && r.fl) r.fl.dy = a.yaw - r.yaw; return { ok: true }; }
      case 'explore': return app.cmd('survey', a, 1); case 'buildStation': return app.cmd('build', { ...a, type: a.type }, 1); case 'buildShip': return app.cmd('ship', { ...a, cls: a.cls || a.type }, 1);
      default: return app.cmd(name, a, 1);
    }
  },
  diagnostics() { const v = app.view, w = app.w, i = v.r.info; return { fps: +v.fps.toFixed(1), frameMs: +v.ft.toFixed(2), simStepMs: +app.simMs.toFixed(3), drawCalls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, ships: [...w.units.values()].filter(u => !u.st).length, stations: [...w.units.values()].filter(u => u.st).length, visibleUnits: v.unitCount, particles: v.parts.length, sprites: v.spr.last || 0, lines: v.lin.last || 0, quality: +v.quality.toFixed(2), resolution: [v.W, v.H], aiStalls: w.factions.map(f => ({ id: f.id, stall: f.ai.stall, resets: f.ai.resets })), lastError: app.err || w.lastError }; },
};
if (__DEV__) window.__app = app;
