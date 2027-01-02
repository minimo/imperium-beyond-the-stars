// 会戦の 2D オーバーレイ。引いた視点では艦が点より小さくなるので、艦と艦隊を記号で示す。
// 文字・記号・クリック判定・近接時の耐久力バーは本編の Overlay をそのまま使う
import { Overlay, mix } from '../ui/overlay.js';
import { LU, SHIPS } from '../sim/data.js';
import { aimOf } from './tactics.js';
const FF = '"Hiragino Sans","Yu Gothic UI",system-ui,sans-serif', P = {}, Q = {}, NO = {}, FN = `600 11px ${FF}`, NT = `600 14px ${FF}`, BIG = `700 24px ${FF}`;
const GOLD = 'rgba(240,200,120,.95)', RED = 'rgba(255,100,80,.9)';

export class BattleOverlay extends Overlay {
  draw(dt) {
    const { app } = this, w = app.w, v = app.view, c = this.c, D = v.rig.dist, me = w.player; c.setTransform(this.d, 0, 0, this.d, 0, 0); c.clearRect(0, 0, this.W, this.H); this.picks.length = 0; this.used = []; if (app.cine || app.phase === 'title') return;
    const own = app.selFleets(), any = app.selFleets(true), fSet = new Set(any.map(f => f.id)); for (const f of own) this.line(f);
    if (app.eye.k === 'fighter' && app.eye.fate) { this.aim(w, v); return; } // 墜ちていく間と爆発は、札で隠さない
    if (D >= 26) this.ships(w, v); this.marks(w, v, fSet, D, me); if (D < 26) this.bars(w.field, fSet, D, w.factions[me].intel, me); if (app.eye.k === 'fighter') this.aim(w, v); this.cursor(dt);
  }
  // 命令の吹き出しを置く基準。旗艦に加えて、その上の札も避ける
  anchor(near) { const a = super.anchor(near), r = this.app.view.rig, E = near ?? r.goal, u = this.app.w.units.get(this.app.w.fleets.get(this.app.primary())?.flag); if (!a || !u || E < 26) return a; const z = u.len * this.H / (E * 2 * Math.tan(r.fov(E) * Math.PI / 360)) / 2; return { ...a, l: Math.max(a.l, 40), r: Math.max(a.r, 40), t: Math.max(a.t, z + 34), b: Math.max(a.b, z + 8) }; }
  // 画面上の艦の長さ (CSS px)
  size(len, d) { const v = this.app.view; return len / (d * v.rig.px) * v.ch / v.H; }
  // 艦の記号: 小さく映る艦は点、主力艦は三角。大きく映る艦は上に印だけを付ける
  ships(w, v) {
    const c = this.c, col = w.factions.map(f => mix(f.color)); for (const u of w.field.units) {
      if (u.dead) continue; v.unitPos(u, Q); v.project(Q.x, Q.y, Q.z, P); if (!P.ok || P.x < -20 || P.x > this.W + 20 || P.y < -20 || P.y > this.H + 20) continue;
      const s = this.size(u.len, P.d), big = u.len > 1, y = s > 9 ? P.y - s * 0.4 - 5 : P.y; c.fillStyle = col[u.fac]; c.globalAlpha = big ? 1 : 0.8;
      if (big) { const r = u.len > 2 ? 5 : 3.6, up = u.fac === w.player ? -1 : 1; c.beginPath(); c.moveTo(P.x, y + r * up); c.lineTo(P.x - r, y - r * 0.8 * up); c.lineTo(P.x + r, y - r * 0.8 * up); c.fill(); } else c.fillRect(P.x - 1, y - 1, 2, 2);
      if (s > 6) this.picks.push({ type: 'unit', id: u.id, x: P.x, y: P.y, r: Math.max(8, Math.min(110, s * 0.5)), pri: 0.3 }); else this.picks.push({ type: 'dot', id: u.fleet, unit: u.id, x: P.x, y: P.y, r: 5, pri: -0.5 }); // 点を押しても艦隊を選べる
    } c.globalAlpha = 1;
  }
  // 艦隊の札: 名称・隻数・残存戦力。旗艦の上に置く
  marks(w, v, fSet, D, me) {
    const c = this.c, hov = this.app.hover, hid = hov && this.app.fleetOf(hov), L = [...w.fleets.values()].sort((a, b) => fSet.has(b.id) - fSet.has(a.id) || (b.id === hid) - (a.id === hid) || (b.set === 'dn') - (a.set === 'dn') || (b.fac === me) - (a.fac === me));
    for (const f of L) {
      const u = w.units.get(f.flag), s = fSet.has(f.id), h = f.id === hid; if (!u || u.dead || u === this.app.eye.o) continue; v.unitPos(u, Q); v.project(Q.x, Q.y, Q.z, P); if (!P.ok || P.x < -40 || P.x > this.W + 40 || P.y < -40 || P.y > this.H + 40) continue; const z = this.size(u.len, P.d), x = P.x, y = P.y;
      if (D < 26) { if (s) { const r = Math.max(14, z * 0.5 + 6); c.strokeStyle = GOLD; c.lineWidth = 1.2; c.strokeRect(x - r, y - r, r * 2, r * 2); this.picks.push({ type: 'fleet', id: f.id, x, y, r: 24, pri: 1 }); } continue; }
      const col = w.factions[f.fac].color, top = y - Math.max(13, z * 0.5 + 15);
      if (s || h) { const r = Math.max(10, z * 0.5 + 5); c.strokeStyle = s ? GOLD : 'rgba(190,215,240,.7)'; c.lineWidth = 1.2; c.strokeRect(x - r, y - r, r * 2, r * 2); }
      // 乱戦で札が重なるときは上へずらし、それでも空きがなければバーだけにする
      const k = Math.max(0, Math.min(1, f.kp ?? 1)), t = `${f.name} ${f.ids.length}`; c.font = FN; const tw = c.measureText(t).width, up = [0, 19, 38, 57].find(q => this.free(x - tw / 2 - 2, top - 15 - q, tw + 4, 19)), b = top - (up || 0); for (const q of [-20, 0, 20]) this.picks.push({ type: 'mark', id: f.id, x: x + q, y: b - 5, r: 10, pri: 1 }); if (up) { c.strokeStyle = col; c.globalAlpha = 0.45; c.lineWidth = 1; c.beginPath(); c.moveTo(x, b + 4); c.lineTo(x, top + 3); c.stroke(); c.globalAlpha = 1; } c.fillStyle = 'rgba(2,6,12,.7)'; c.fillRect(x - 15, b, 30, 4); c.fillStyle = col; c.fillRect(x - 14, b + 1, 28 * k, 2); if (up !== undefined || s) this.text(t, x, b - 4, s ? GOLD : mix(col), FN, 'center');
    }
  }
  // 選択中の艦隊の命令: 移動先 (金) と攻撃目標 (赤)
  line(f) {
    const { app } = this, w = app.w, v = app.view, c = this.c, o = f.order, S = w.field, u = w.units.get(f.flag); if (!u) return; let g = null, red = false;
    if (o.k === 'move' || o.k === 'back') g = { x: S.x * LU + o.x, y: S.y * LU + f.y0, z: S.z * LU + o.z }; else if (o.k === 'attack') { const t = aimOf(w, f); if (t) { g = v.unitPos(t, {}); red = true; } } if (!g) return;
    const a = v.unitPos(u, {}), A = v.project(a.x, a.y, a.z, {}), B = v.project(g.x, g.y, g.z, {}); if (!A.ok || !B.ok) return; c.strokeStyle = red ? RED : GOLD; c.lineWidth = 1.3; c.setLineDash([5, 4]); c.lineDashOffset = this.still ? 0 : -app.now * 12; c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.stroke(); c.setLineDash([]); c.beginPath(); if (red) { const r = Math.max(9, this.size(2, B.d)); c.arc(B.x, B.y, r, 0, 6.2832); c.moveTo(B.x - r - 4, B.y); c.lineTo(B.x - r + 3, B.y); c.moveTo(B.x + r - 3, B.y); c.lineTo(B.x + r + 4, B.y); } else c.arc(B.x, B.y, 5, 0, 6.2832); c.stroke();
  }
  // 戦闘機の視点: 狙っている敵の枠。操縦中は、ロックオンの進み具合、画面の外の敵の向き、機首の先、カーソルも示す
  aim(w, v) {
    const { app } = this, { eye, pilot } = app, c = this.c, S = w.field, a = v.alpha, t = eye.o.to, F = pilot.live ? pilot.fl : null, N = pilot.nose(NO), fall = eye.falling; if (eye.fate) { if (fall && N && Math.sin(app.now * 14) > -0.4) this.text('操縦不能', N.x, Math.max(150, N.y - 124), RED, BIG, 'center'); return; }
    const arc = (x, y, r, a0, a1, col, wd) => { c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke(); };
    if (t && !t.dead) {
      v.project(S.x * LU + t.px + (t.x - t.px) * a, S.y * LU + t.py + (t.y - t.py) * a, S.z * LU + t.pz + (t.z - t.pz) * a, P); const { x, y } = P, on = P.ok && x > 0 && x < this.W && y > 0 && y < this.H, r = on ? Math.max(9, Math.min(150, this.size(t.len, P.d) * 0.55 + 4)) : 0, k = r * 0.45, lock = F ? F.lock : 0, full = lock >= 1;
      if (on) {
        c.strokeStyle = RED; c.lineWidth = full ? 2.2 : 1.4; c.beginPath(); for (const i of [-1, 1]) for (const j of [-1, 1]) { c.moveTo(x + i * r, y + j * (r - k)); c.lineTo(x + i * r, y + j * r); c.lineTo(x + i * (r - k), y + j * r); } c.stroke(); const n = t.craft ? t.k === 'bomber' ? '爆撃機' : '戦闘機' : SHIPS[t.cls]?.jp || '施設'; if (t.craft || F) this.text(F ? `${n} ${Math.hypot(t.x - eye.o.x, t.y - eye.o.y, t.z - eye.o.z).toFixed(1)}` : n, x, y + r + 13, RED, FN, 'center');
        // ロックオン: 菱形が縮んで目標に重なると完了
        if (lock > 0.02) { const q = r + 7 + (1 - lock) * 46, col = full ? RED : GOLD, z = full ? Math.PI / 4 : Math.PI / 4 + (1 - lock) * 2.2; c.strokeStyle = col; c.lineWidth = full ? 2.2 : 1.5; c.globalAlpha = 0.35 + 0.65 * lock; c.beginPath(); for (let i = 0; i < 4; i++) { const g = z + i * Math.PI / 2 - Math.PI / 4, X = Math.cos(g), Y = Math.sin(g); c.moveTo(x + X * q - Y * q * 0.32 - X * q * 0.32, y + Y * q + X * q * 0.32 - Y * q * 0.32); c.lineTo(x + X * q, y + Y * q); c.lineTo(x + X * q + Y * q * 0.32 - X * q * 0.32, y + Y * q - X * q * 0.32 - Y * q * 0.32); } c.stroke(); c.globalAlpha = 1; if (full) this.text('ロックオン', x, y - r - 15, RED, FN, 'center'); }
      } else if (F && N) { // 画面の外の目標: 機首の印のまわりに向きを示す
        const R = v.ride.R, d = [t.x - eye.o.x, t.y - eye.o.y, t.z - eye.o.z], X = -(d[0] * R[0] + d[1] * R[1] + d[2] * R[2]), Y = -(d[0] * R[3] + d[1] * R[4] + d[2] * R[5]), l = Math.hypot(X, Y) || 1, q = Math.min(this.W, this.H) * 0.27, ux = X / l, uy = Y / l, x = N.x + ux * q, y = N.y + uy * q; c.fillStyle = RED; c.beginPath(); c.moveTo(x + ux * 11, y + uy * 11); c.lineTo(x - uy * 7, y + ux * 7); c.lineTo(x + uy * 7, y - ux * 7); c.fill();
      }
    }
    if (!F || !N) return; const { x, y } = N, m = app.mouse;
    // 操縦席では照準器の硝子に出るので、後方からの視点だけ、機首の先に照準と残量を描く
    if (v.ride.out) { const G = 'rgba(166,236,255,.9)', D = 'rgba(110,200,240,.28)', e = 1 - F.heat; c.strokeStyle = G; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 9, 0, 6.2832); for (const [i, j] of [[-1, 0], [1, 0], [0, 1]]) { c.moveTo(x + i * 9, y + j * 9); c.lineTo(x + i * 17, y + j * 17); } c.stroke(); arc(x, y, 44, Math.PI * 0.75, Math.PI * 1.25, D, 4); arc(x, y, 44, Math.PI * (1.25 - 0.5 * e), Math.PI * 1.25, F.jam ? RED : e < 0.3 ? GOLD : G, 4); arc(x, y, 44, -Math.PI * 0.25, Math.PI * 0.25, D, 4); arc(x, y, 44, Math.PI * (0.25 - 0.5 * F.fuel), Math.PI * 0.25, F.on ? GOLD : G, 4); this.text('レーザー', x - 52, y + 4, 'rgba(190,225,240,.8)', FN, 'right'); this.text('ブースト', x + 52, y + 4, 'rgba(190,225,240,.8)', FN); this.text(`速度 ${F.v.toFixed(1)}`, x, y + 78, F.on ? GOLD : 'rgba(190,225,240,.8)', FN, 'center'); if (pilot.chase) this.text('自動追尾', x, y + 94, GOLD, FN, 'center'); this.text(`誘導弾 ${F.ammo}`, x, y + 62, F.ammo ? 'rgba(190,225,240,.9)' : GOLD, FN, 'center'); }
    if (pilot.dev === 'mouse' && m && !m.ui && !app.input.drag && !app.paused) { const l = Math.hypot(m.x - x, m.y - y); if (l > 30) { const k = 16 / l; c.strokeStyle = 'rgba(166,236,255,.28)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + (m.x - x) * k, y + (m.y - y) * k); c.lineTo(m.x - (m.x - x) * 9 / l, m.y - (m.y - y) * 9 / l); c.stroke(); } arc(m.x, m.y, 8, 0, 6.2832, 'rgba(200,240,255,.95)', 1.6); c.fillStyle = 'rgba(200,240,255,.95)'; c.fillRect(m.x - 1, m.y - 1, 2, 2); }
    if (pilot.note) this.text(pilot.note.text, x, this.H < 500 ? y + 62 : y - 58, pilot.note.text === '撃墜' ? GOLD : 'rgba(255,170,120,.98)', NT, 'center');
  }
  // 命令の確認表示・範囲選択・ゲームパッドの照準
  cursor(dt) {
    const { app } = this, v = app.view, c = this.c; for (const p of this.ping) { p.t += dt; const g = p.get(); if (!g) continue; v.project(g.x, g.y, g.z, P); if (!P.ok) continue; const k = Math.min(1, p.t / 0.9); c.strokeStyle = p.col; c.globalAlpha = 1 - k; c.lineWidth = 1.5; c.beginPath(); c.arc(P.x, P.y, 26 - 18 * k, 0, 6.2832); c.stroke(); c.globalAlpha = 1; } this.ping = this.ping.filter(p => p.t < 0.9);
    if (this.box) { const b = this.box; c.strokeStyle = 'rgba(170,205,235,.85)'; c.fillStyle = 'rgba(90,140,190,.10)'; c.lineWidth = 1; c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); c.strokeRect(b.x0 + 0.5, b.y0 + 0.5, b.x1 - b.x0, b.y1 - b.y0); }
    if (app.pad.show) { const { x, y } = app.pad; c.strokeStyle = GOLD; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 9, 0, 6.2832); for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { c.moveTo(x + i * 5, y + j * 5); c.lineTo(x + i * 14, y + j * 14); } c.stroke(); }
  }
}
