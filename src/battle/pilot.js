// 戦闘機の操縦。マウス・キーボード・ゲームパッド・タッチの入力を、乗っている機の飛行 (flight.js) へ渡す。
// 乗った直後は自動操縦で、最初の操作で引き継ぐ。引き継がない限り、会戦の展開には関わらない
import { AAM, Flight, LASER } from './flight.js';
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), curve = v => Math.sign(v) * Math.abs(v) ** 1.5, SPD = [0.5, 1, 2, 4, 8], KEY = 'imperium-pitch'; // 上下の向き。'0' なら、上へ動かすと機首が上がる
const STEER = /^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/, HOLD = /^Key[ZXF]$/;
const TELL = { mouse: '操縦中：カーソルで旋回（上下は逆、I で切り替え）　左ボタン レーザー　右ボタン 誘導弾　Shift ブースト', key: '操縦中：矢印・WASD 旋回　Z レーザー　X 誘導弾　Shift ブースト　F 減速', pad: '操縦中：左スティック 旋回　○ 加速　× 減速　△ ブースト　R2 レーザー　R1 誘導弾　L2 敵を自動追尾', touch: '操縦中：なぞって旋回（上下は逆）　敵を正面に入れると連射　2本目の指でタップ 誘導弾・長押し ブースト' };

export class Pilot {
  constructor(app) { this.app = app; this.on = false; this.fl = null; this.dev = 'mouse'; this.told = new Set(); this.kills = 0; this.note = null; this.chase = false; this.free = false; this.invert = true; /* 上へ動かすと機首が下がる (操縦桿と同じ) */ try { this.invert = localStorage.getItem(KEY) !== '0'; } catch { /* 保存できない環境では、初めの向きのまま */ } this.clear(); }
  clear() { this.b0 = false; this.msl = false; this.p = null; this.tp = new Map(); this.x = this.y = 0; }
  get riding() { return this.app.eye?.k === 'fighter'; } // 戦闘機の視点にいる
  get live() { return !!this.fl && !this.fl.c.dead; } // 操縦している
  // ---- 引き継ぎと自動操縦 ------------------------------------------------------
  take(dev) {
    const { app } = this; if (!this.riding || app.eye.o.dead || app.phase !== 'fight') return false; this.dev = dev; if (!this.on) { this.on = true; this.kills = 0; this.clear(); }
    if (!this.fl) this.attach(); if (!this.told.has(dev)) { this.told.add(dev); app.hud.toast(TELL[dev], 5); } app.audio.ui('order'); app.hud.refresh(); return true;
  }
  auto() { this.detach(); this.on = this.chase = false; this.clear(); const { app } = this; if (app.view.rig.eye) app.view.rig.eye.kick = 0; }
  toggle() { if (this.on) { this.auto(); this.app.audio.ui('order'); this.app.hud.refresh(); } else this.take(this.dev); }
  // 自動追尾 (L2): 狙っている敵を追う舵と速さを任せる。撃つのとブーストは自分で行う。スティックか操縦のキーを動かすと手動に戻る
  hunt(on) { const F = this.fl; if (!F) return; this.chase = F.chase = on; this.free = false; F.away = null; if (on && F.c.to) F.pin = true; this.say(on ? '自動追尾' : '手動操縦', 1.2); this.app.audio.ui('order'); this.app.hud.refresh(); }
  attach() { const { app } = this, r = app.view.ride, c = r.c, F = this.fl = c.flight || (c.flight = new Flight(c, r.f, r.n)); F.f = r.f; F.n = r.n; F.chase = this.chase; c.ctl = F; app.w.field.pilot = true; this.was = { hp: c.hp, sh: c.sh, on: false, jam: false, deny: F.deny, lk: 0, fired: F.fired, kills: F.kills, ammo: F.ammo }; this.beep = 0; }
  detach() { const F = this.fl; if (!F) return; F.c.ctl = null; F.chase = false; F.c.st = 0; Object.assign(F.in, { x: 0, y: 0, roll: 0, fire: false, msl: false, boost: false, slow: false, acc: 0 }); this.fl = null; if (this.app.w) this.app.w.field.pilot = false; }
  board() { this.detach(); this.b0 = this.msl = false; this.sel = 0; if (this.on) this.attach(); } // 別の機に乗り移った
  // ---- 入力 (Input から呼ばれる) ------------------------------------------------
  down(e) {
    if (!this.live) return false; if (e.pointerType === 'touch') { this.dev = 'touch'; this.tp.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), lead: !this.tp.size }); return true; }
    if (e.button === 1) return false; this.dev = 'mouse'; if (e.button === 0) this.b0 = true; else if (e.button === 2) this.msl = true; return true;
  }
  move(e) { const q = this.tp.get(e.pointerId); if (!q) { if (this.live && e.pointerType !== 'touch' && Math.abs(e.movementX) + Math.abs(e.movementY) > 1) this.dev = 'mouse'; return false; } q.x = e.clientX; q.y = e.clientY; return true; }
  up(e) { const q = this.tp.get(e.pointerId); if (q) { this.tp.delete(e.pointerId); if (!q.lead && performance.now() - q.t < 260) this.msl = true; return true; } if (e.button === 0 && this.b0) { this.b0 = false; return true; } return false; }
  // 押している間だけ効くキー。操縦していなければ引き継ぐ
  holds(c) { if (!this.riding || !(STEER.test(c) || HOLD.test(c))) return false; if (!this.live) this.take('key'); if (c === 'KeyX') this.msl = true; if (!c.startsWith('Shift') && !HOLD.test(c)) this.dev = 'key'; return true; }
  key(c) { if (c === 'KeyR') this.next(1); else if (c === 'KeyP') this.toggle(); else if (c === 'KeyI') this.flip(); }
  next(d) { const { app } = this; if (!this.live) return; app.audio.ui('click'); if (!this.fl.next(app.w, app.w.field, d)) this.say('前方に敵がいない'); }
  flip() { this.invert = !this.invert; try { localStorage.setItem(KEY, this.invert ? '1' : '0'); } catch { /* 保存できない環境では、この画面の間だけ効く */ } this.app.hud.toast(`操縦の上下: 上へ動かすと機首が${this.invert ? '下がる' : '上がる'}`, 2); }
  // ボタンの番号: 0 × 1 ○ 2 □ 3 △ 4 L1 5 R1 6 L2 7 R2 8 SELECT 9 START 11 右スティックの押し込み 12-15 十字の上下左右
  pad(ax, b, hit, g) {
    const { app } = this; if (!this.riding) return false; this.gp = g; const [x = 0, y = 0, lx = 0, ly = 0] = ax, fly = x || y || b[0] || b[1] || b[3] || b[5] || b[7] || b[14] || b[15]; if (fly && !this.live) this.take('pad'); if (x || y) this.dev = 'pad';
    this.p = { x: curve(x), y: -curve(y), lx, ly, roll: (b[15] ? 1 : 0) - (b[14] ? 1 : 0), fire: b[7], boost: b[3], acc: (b[1] ? 1 : 0) - (b[0] ? 1 : 0), t: app.now }; if (hit(5)) this.msl = true; if (hit(4)) this.next(1); if (hit(6) && (this.live || this.take('pad'))) { this.dev = 'pad'; this.hunt(!this.chase); } if (hit(2)) app.eye.flip(); if (hit(11)) this.flip(); if (hit(9) && !app.padKey(9)) app.togglePause(); const now = performance.now(); if (hit(8)) this.sel = now; else if (this.sel && !b[8]) { this.sel = 0; app.toFighter(); } else if (this.sel && now - this.sel > 600) { this.sel = 0; app.escape(); return true; } /* 短く押すと別の機へ、長く押すと元の視点へ */ const i = SPD.indexOf(app.speed); if (hit(12)) app.setSpeed(SPD[Math.min(4, i + 1)]); if (hit(13)) app.setSpeed(SPD[Math.max(0, i - 1)]); return true;
  }
  rumble(a, b, ms) { try { this.gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: a, weakMagnitude: b })?.catch?.(() => {}); } catch { /* 振動のないパッド */ } }
  say(text, t = 1.3) { this.note = { text, t }; }
  // 機首の先が画面のどこに映るか
  nose(o = {}) { const { app } = this, r = app.view.ride, g = app.view.rig, e = g.eye?.p; if (!r || !e) return null; app.view.project(e.x + r.f[0] * 9, e.y + r.f[1] * 9, e.z + r.f[2] * 9, o); return o.d > 0 ? o : null; }

  // ---- 毎フレーム。bdt は星系内の時間 ---------------------------------------------
  update(dt, bdt) {
    if (this.note && (this.note.t -= dt) <= 0) this.note = null; if (!this.riding) return; const { app } = this, r = app.view.rig, K = app.input.keys, F = this.fl, pit = app.eye.rest; if (!F) return;
    if (F.c.dead) { if (this.was) { this.was = null; this.kills += F.kills - (F.got || 0); F.got = F.kills; this.rumble(1, 1, 700); this.clear(); r.eye.kick = 0; } return; }
    const k = (...L) => L.some(c => K.has(c)) ? 1 : 0, pd = this.p && app.now - this.p.t < 0.2 ? this.p : null, kx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), ky = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), I = F.in; let x = 0, y = 0, rate = 9;
    if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; rate = 6; } else if (pd && (pd.x || pd.y)) { x = pd.x; y = pd.y; rate = 16; }
    else if (this.dev === 'touch') { const q = [...this.tp.values()].find(q => q.lead); if (q) { x = (q.x - q.x0) / 85; y = (q.y0 - q.y) / 85; rate = 14; } }
    else if (this.dev === 'mouse' && app.mouse && !app.mouse.ui && !app.input.drag && !app.hud.modal) { const n = this.nose(); if (n) { const R = Math.min(innerWidth, innerHeight) * 0.4, dx = (app.mouse.x - n.x) / R, dy = (n.y - app.mouse.y) / R, l = Math.hypot(dx, dy), m = cl((l - 0.05) / 0.95, 0, 1) ** 1.25; if (l > 0) { x = dx / l * m; y = dy / l * m; } rate = 14; } }
    if (this.chase) { const s = kx || ky || pd && Math.hypot(pd.x, pd.y) > 0.08; if (!s) this.free = true; else if (this.free) this.hunt(false); /* 押したときにスティックが倒れていても、一度戻すまでは追尾を続ける */ }
    if (this.invert) y = -y; if (this.chase) { if (!F.follow(app.w, app.w.field, app.view.alpha)) this.say('敵がいない', 0.3); x = I.x; y = I.y; rate = 22; } const l = Math.max(1, Math.hypot(x, y)), e = 1 - Math.exp(-dt * rate); this.x += (x / l - this.x) * e; this.y += (y / l - this.y) * e; I.x = this.x; I.y = this.y; I.roll = cl(k('KeyE') - k('KeyQ') + (pd?.roll || 0), -1, 1);
    const hold = [...this.tp.values()].some(q => !q.lead && performance.now() - q.t > 260), t = F.c.to, g = t && F.bear(t), sight = this.dev === 'touch' && this.tp.size > 0 && g && g.d < LASER.range && g.a < LASER.cone;
    I.fire = !!(this.b0 || k('KeyZ') || pd?.fire || sight); I.boost = !!(k('ShiftLeft', 'ShiftRight') || pd?.boost || hold); I.slow = !!k('KeyF'); I.acc = pd?.acc || 0; if (this.msl) { I.msl = true; this.msl = false; }
    if (bdt > 0) F.turn(bdt);
    // 見回し: 右スティックか中ボタンのドラッグ。離すと正面へ戻る
    if (pd && (pd.lx || pd.ly)) { r.g.yaw = pd.lx * 2.2; r.g.pitch = pit - pd.ly * 1.1; } else if (!app.input.drag) { const q = 1 - Math.exp(-dt * 9); r.g.yaw -= r.g.yaw * q; r.g.pitch += (pit - r.g.pitch) * q; }
    r.eye.kick = (r.eye.kick || 0) + ((F.on ? 11 : I.slow ? -3 : F.pace * (F.pace > 0 ? 4 : 3)) - (r.eye.kick || 0)) * (1 - Math.exp(-dt * 5)); if (F.on) r.shake = Math.max(r.shake, 0.12);
    this.react(dt, F);
  }
  // 音・振動・短い知らせ
  react(dt, F) {
    const { app } = this, c = F.c, W = this.was, au = app.audio, s = (n, v = 1) => au.at(n, 0, 0, v); if (F.on && !W.on) { s('burst'); this.rumble(0.25, 0.5, 220); } W.on = F.on;
    if (F.jam && !W.jam) { this.say('レーザー過熱'); s('deny'); } W.jam = F.jam; if (F.deny !== W.deny) { W.deny = F.deny; this.say(!F.ammo ? '誘導弾の補充待ち' : F.c.to ? 'ロックオンが済んでいない' : '目標がない'); s('deny'); } if (F.fired !== W.fired) { W.fired = F.fired; this.rumble(0.5, 0.3, 160); }
    if (F.lock >= 1 && W.lk < 1) s('locked'); else if (F.lock > 0.02 && F.lock < 1 && F.lock > W.lk && (this.beep -= dt) <= 0) { this.beep = 0.2 - 0.1 * F.lock; s('tick'); } W.lk = F.lock;
    if (c.hp < W.hp) { this.rumble(0.8, 0.6, 200); s('dent'); } else if (c.sh < W.sh) this.rumble(0.25, 0.4, 90); W.hp = c.hp; W.sh = c.sh; if (F.kills > W.kills) { W.kills = F.kills; this.say('撃墜', 1.1); au.ui('done'); } if (F.far) this.say('戦場の外。中央へ戻る', 0.3);
  }
  get score() { return this.kills + (this.fl ? this.fl.kills - (this.fl.got || 0) : 0); }
}
export { AAM };
