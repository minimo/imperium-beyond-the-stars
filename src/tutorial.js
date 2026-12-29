// チュートリアル: 練習用の銀河で、基本の操作を順に試す。案内は上部の帯の 3 段目 (#tut) に出し、押すボタン (hi) と対象の星系 (sys) を光らせる
// 手順は STEPS の並び。show は今の状況に合う案内を返すので、途中で選択を外しても案内がそこへ戻る
// done になると次へ進む。先に済ませた手順と、船を失うなどしてできなくなった手順 (skip) は飛ばす
import { findPath, fleetPower } from './sim/fleet.js';
// 首都の隣に領有できる星系と海賊の根城があり、調査先への道が安全で、放っておいても当分は戦争にならない銀河。src/sim/ を変えたら tools/browser-test.mjs の tutorial で確かめる
export const SEED = 4;
const KEY = 'imperium-tutorial-seen', cl = (v, a, b) => Math.max(a, Math.min(b, v)), touch = () => matchMedia('(pointer: coarse)').matches, tap = () => touch() ? 'タップ' : 'クリック';
// 船を選ぶ → 命令を押す → 星系を選ぶ。ほかの命令を出して横のメニューが閉じていれば、選び直すところへ戻る
const send = (t, kind, what, key, label, sys, why) => !t.opened(kind) ? t.row(t.fleets(kind)[0], what) : t.app.pending?.k !== key ? { text: `${what}の横に命令が出る。「${label}」を押す`, hi: `#pop [data-a=arm][data-k=${key}]` } : { text: `光っている星系を${tap()}する。${why}`, sys };
const STEPS = [
  { id: 'hello', title: t => `${t.f.name}の指導者へ`, next: '始める', show: t => ({ text: `星系を調べ、領土を広げ、敵を退けて、銀河の ${t.goal}% を治めることを目指す。練習用の銀河で、基本の操作を順に試す` }) },
  { id: 'view', title: () => '視点を動かす', begin: t => { const r = t.rig; t.m = { d: r.dist, yaw: r.g.yaw, p: r.panned }; },
    show: t => ({ text: touch() ? '1本指でなぞると移動、2本指で拡大・縮小と回転' : 'ホイールで拡大・縮小、左ドラッグで移動、右ドラッグで回転', chips: [['拡大・縮小', t.m.zoom], ['移動', t.m.pan], ['回転', t.m.rot]] }),
    done: t => { const r = t.rig, m = t.m; if (r.fl) m.d = r.dist; else m.zoom ||= Math.abs(Math.log(r.g.dist / m.d)) > 0.25; m.pan ||= r.panned - m.p > 60; m.rot ||= Math.abs(r.g.yaw - m.yaw) > 0.2; return m.zoom && m.pan && m.rot; } },
  { id: 'capital', title: () => '首都を選ぶ', begin: t => { const P = t.app.view.sysPos(t.home, {}); t.app.select(null); t.rig.fly(() => P, 14000, t.rig.yaw, 0.95); }, show: t => ({ text: `光っている星系が首都 ${t.name(t.home)}。${tap()}して選ぶ`, sys: t.home }), done: t => t.app.sel?.type === 'system' && t.app.sel.id === t.home },
  { id: 'build', title: () => '施設を建てる', done: t => !!t.log.build,
    show: t => { const s = t.app.sel, id = s?.type === 'system' ? s.id : s?.type === 'planet' ? s.sys : -1; if (id < 0 || t.w.systems[id].owner !== t.f.id || t.app.hud.shut) return { text: `光っている首都 ${t.name(t.home)} を${tap()}して選ぶ`, sys: t.home }; return t.app.hud.menu !== 'build' ? { text: '選んだ対象の情報は右に、命令は横に出る。「施設建設」を押す', hi: '#pop [data-a=menu][data-k=build]' } : { text: '「採掘ステーション」を選ぶ。鉱物の産出が増える（ほかの施設でもよい）', hi: '#popl [data-t=mining]' }; } },
  { id: 'time', title: () => '時間を進める', done: t => !t.app.paused, show: () => ({ text: `今は時間が止まっていて、建設も進まない。${touch() ? '' : 'スペースキーか、'}上部の「${innerWidth > 860 ? '一時' : ''}停止」を押して時間を進める`, hi: '#bar [data-a=pause]' }) },
  { id: 'survey', title: () => '星系を調査する', done: t => !!t.log.survey, skip: t => !t.fleets('science').length || t.unknown < 0, show: t => send(t, 'science', '科学調査船', 'survey', '調査', t.unknown, '調べると、惑星や資源が分かる') },
  { id: 'wait', title: () => '時間を速める', done: t => { const s = t.log.survey?.sys; return s === undefined || t.f.intel[s].level >= 2 || !t.fleets('science').some(f => f.orders.some(o => o.k === 'survey')); },
    show: t => { const a = t.app, s = t.log.survey.sys, n = t.f.intel[s].level ? t.name(s) : '未知の星系'; return a.paused ? { text: `時間が止まっている。上部の「8×」で、速めて進める`, hi: '#bar [data-v="8"]' } : a.speed < 4 ? { text: `調査船が${n}へ向かう。上部の「8×」${touch() ? '' : 'か 5 キー'}で、着くまで時間を速める`, hi: '#bar [data-v="8"]' } : { text: `調査船が${n}を調べ終わるのを待つ。終わると 2× に戻る`, sys: s }; } },
  { id: 'outpost', title: () => '領土を広げる', begin: t => { t.app.speed = Math.min(2, t.app.speed); }, done: t => !!t.log.outpost, skip: t => !t.fleets('builder').length || t.free < 0, show: t => send(t, 'builder', '建設船', 'outpost', '前哨基地', t.free, '前哨基地が建つと、その星系が領土になる') },
  { id: 'research', title: () => '研究を選ぶ', done: t => !!t.log.research, skip: t => !t.w.options(t.f).length, show: t => t.app.hud.open.research ? { text: '研究する技術を選ぶ。ひとつ終わるたびに次を選ぶと、産出が増え、艦も強くなっていく', hi: '#l-research [data-a=tech]' } : { text: `左の「研究」を${tap()}して開く`, hi: '#h-research' } },
  { id: 'attack', title: () => '艦隊を動かす', done: t => !!t.log.attack, skip: t => !t.fleets('mil').length || t.lair < 0,
    show: t => { if (!(touch() ? t.opened('mil') : t.picked('mil'))) return t.row(t.fleets('mil').sort((a, b) => fleetPower(t.w, b) - fleetPower(t.w, a))[0], '戦闘艦隊'); const n = t.name(t.lair); return !touch() ? { text: `光っている ${n} は敵の拠点。右クリックで攻撃を命じる（「攻撃」を押してから選んでもよい）`, sys: t.lair } : t.app.pending?.k !== 'attack' ? { text: `隣の ${n} は敵の拠点。「攻撃」を押す`, hi: '#pop [data-a=arm][data-k=attack]' } : { text: `光っている ${n} をタップして、攻撃を命じる`, sys: t.lair }; } },
  { id: 'battle', title: () => '会戦を見届ける', done: t => { const f = t.w.fleets.get(t.log.attack?.fleet); return !f || !f.orders.some(o => o.k === 'attack'); },
    show: t => { const a = t.app, f = t.w.fleets.get(t.log.attack.fleet), S = t.w.systems[t.log.attack.sys]; if (!a.selFleets().includes(f) || a.hud.shut && !a.watching) return t.row(f, '攻撃に向かった艦隊'); if (!a.watching) return { text: `「注視」${touch() ? '' : 'か F キー'}で艦隊に寄り、追い続ける`, hi: '#pop [data-a=focus]' }; return { text: f.engaged ? '会戦が始まった。画面の上に、両軍の戦力の割合が出る' : f.sys === S.id ? '敵を退けて軌道の封鎖を続けると、星系を占領できる' : `${S.name}に着くと会戦が始まる。着くまでは時間を速めてもよい` }; } },
  { id: 'end', title: t => t.quit ? 'チュートリアルを終える' : 'ここまでが基本の操作', show: t => ({ text: (t.quit ? '' : `銀河の ${t.goal}% を治め、敵対する大国がなくなれば勝利。外交やセーブは上部の帯にある。`) + (t.back ? '前の銀河はオートセーブに残っているが、この銀河で続けると、やがて上書きされる' : t.quit ? '' : '15秒間操作しないと、自動の指揮に戻る') }) },
];
export class Tutorial {
  constructor(app) { this.app = app; this.on = false; this.mark = -1; }
  get w() { return this.app.w; } get f() { return this.w.factions[this.w.player]; } get rig() { return this.app.view.rig; } get step() { return STEPS[this.i]; }
  get home() { return this.f.capital >= 0 ? this.f.capital : this.f.systems[0] ?? 0; } get goal() { return Math.round(this.w.victoryInfo().need * 100); } name(id) { return this.w.systems[id].name; }
  // 起動時に一度だけ勧める。記録できない環境では毎回出さない
  get seen() { try { return !!localStorage.getItem(KEY); } catch { return true; } } see() { try { localStorage.setItem(KEY, '1'); } catch { /* 操作方法からは始められる */ } }
  // チュートリアルの間はオートセーブしないので、始める前の銀河に戻れる
  get back() { return this.app.saves.usable('auto'); }
  get total() { return STEPS.length; }
  get info() { return this.on ? { step: this.step.id, index: this.i, total: STEPS.length, target: this.mark } : null; }
  // ---- 開始と終了 ------------------------------------------------------------
  // 進めていた銀河は、オートセーブに残してから始める
  async begin() { const a = this.app, w = a.w; if (a.trans) return { ok: false, error: '銀河を切り替えている' }; if (!this.on && a.played && !a.saves.broken && !(w.over && !w.continued)) { const r = await a.saveGame('auto'); if (!r.ok) return r; } a.newGame(SEED, true); a.hud.modal = null; a.hud.refresh(); return { ok: true }; }
  start() { const a = this.app, P = a.view.sysPos(this.home, {}); this.see(); a.takeover(); a.paused = true; a.speed = 2; this.on = true; this.quit = false; this.log = {}; this.at = {}; this.t = 0; this.aimed = -1; this.rig.fly(() => P, 16000, this.rig.yaw, 0.95, 3); this.rig.drift = 0; this.go(0); }
  // ここまでの命令は練習なので、続けても次に命令を出すまでオートセーブしない
  stop() { if (this.on) this.app.played = false; this.on = false; this.mark = -1; }
  act(k) {
    const a = this.app; if (!this.on || a.trans) return; if (k === 'next') this.go(this.i + 1); else if (k === 'quit' && this.back && !this.quit) { this.quit = true; this.go(STEPS.length - 1); } else if (k === 'new') a.newGame(); else if (k === 'back') a.loadGame('auto').then(r => { if (!r.ok) a.hud.toast('読み込めない: ' + r.error, 2, -1, true); }); else { this.stop(); a.hud.toast('チュートリアルは「操作方法」からやり直せる', 2); }
  }
  // ---- 進行 ---------------------------------------------------------------
  go(i) { for (; ; i++) { this.i = i; this.okT = 0; this.m = {}; const s = STEPS[i]; if (s.id !== 'end' && s.id !== 'view' && (s.done?.(this) || s.skip?.(this))) continue; s.begin?.(this); break; } this.app.hud.refresh(); }
  did(name, a) { if (this.on) this.log[name] = { ...a }; }
  tick(dt) {
    if (!this.on || this.app.trans) return; if (this.w.over) { this.stop(); return; } if (this.okT > 0) { this.okT -= dt; if (this.okT <= 0) this.go(this.i + 1); return; } this.t -= dt; if (this.t > 0) return; this.t = 0.1;
    const s = this.step; if (s.done?.(this)) { this.okT = 1.1; this.app.audio.ui('done'); this.app.hud.refresh(); } else if (s.skip?.(this)) this.go(this.i + 1); else this.aim();
  }
  // 今の案内。済んだ直後は同じ文のまま印を付ける
  get view() {
    if (!this.on) return null; const s = this.step, ok = this.okT > 0; let v = ok ? this.last : s.show(this); if (!ok && this.app.watching && v.hi?.startsWith('#pop')) v = { text: `注視している間は命令が閉じている。対象をもう一度${tap()}すると命令が出る` }; this.last = v; this.mark = ok ? -1 : v.sys ?? -1;
    const btn = s.id !== 'end' ? [['next', s.next || 'とばす', !!s.next], ['quit', 'やめる']] : this.back ? [['back', '前の銀河に戻る', true], ['end', 'この銀河で続ける']] : [['end', 'この銀河で続ける', true], ['new', '新しい銀河で始める']]; return { i: this.i, n: STEPS.length, ok, title: s.title(this), text: v.text, chips: v.chips || [], hi: ok ? '' : v.hi || '', btn };
  }
  // 光らせる星系が画面の外か、パネルの下にあれば、一度だけ視点を引いて回し、中央の真下に置く (左右の欄は上から伸びるので、そこは空いている)
  aim() {
    const id = this.mark, a = this.app, r = this.rig, v = a.view; if (id < 0) { this.aimed = -1; return; } if (id === this.aimed || r.fl) return; this.aimed = id; const P = v.sysPos(id, {}), q = v.project(P.x, P.y, P.z, {}), y0 = a.hud.e.top.offsetHeight;
    if (r.dist > 2600 && q.ok && q.x > 40 && q.x < innerWidth - 40 && q.y > y0 + 30 && q.y < innerHeight - 50 && [-24, 0, 24].every(d => document.elementFromPoint(q.x + d, q.y) === a.over.cv)) return;
    const c = a.sel && a.spot(a.sel) || P, dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz), D = cl(d * 0.82 / (0.24 * 0.55), 14000, 60000); r.fly(a.sel ? a.track() : () => P, D, d > 1 ? Math.atan2(dx, dz) : r.yaw, 0.95);
  }
  // ---- 案内の材料 ------------------------------------------------------------
  fleets(kind) { return [...this.w.fleets.values()].filter(f => f.fac === this.f.id && !f.dead && (kind === 'mil' ? f.mil : f.kind === kind)); }
  picked(kind) { return this.app.selFleets().some(f => kind === 'mil' ? f.mil : f.kind === kind); }
  opened(kind) { return this.picked(kind) && !this.app.hud.shut; } // 横のメニューも開いているか
  row(f, what) { return this.app.hud.open.fleets ? { text: `左の「艦隊」の一覧から、${f.name === what ? what : `${what}「${f.name}」`}を選ぶ`, hi: `#l-fleets [data-id="${f.id}"]` } : { text: `左の「艦隊」を${tap()}して、一覧を開く`, hi: '#h-fleets' }; }
  // 条件に合う、首都から最も近い星系。一度決めたら、合わなくなるまで変えない
  near(k, ok) { const w = this.w, h = this.home, H = w.systems[h]; if (this.at[k] >= 0 && ok(w.systems[this.at[k]])) return this.at[k]; let b = -1, bd = 1e9; for (const s of w.systems) { const d = w.dist[h][s.id] * 1e4 + Math.hypot(s.x - H.x, s.z - H.z); if (d < bd && ok(s)) { bd = d; b = s.id; } } return this.at[k] = b; }
  // 敵の星系を通らずに行けるか
  safe(s) { const w = this.w, me = this.f.id, p = findPath(w, me, this.home, s.id, { mil: false }); return !!p && [s.id, ...p].every(i => !(w.systems[i].owner >= 0 && w.war[me * 16 + w.systems[i].owner])); }
  get unknown() { return this.near('unknown', s => this.f.intel[s.id].level < 2 && this.safe(s)); }
  get free() { return this.near('free', s => s.owner < 0 && this.f.intel[s.id].level >= 2 && this.safe(s)); }
  get lair() { return this.near('lair', s => s.owner >= 0 && !!this.w.war[this.f.id * 16 + s.owner] && this.f.intel[s.id].level > 0); }
}
