// 会戦のAI指揮官。プレイヤーと同じ命令 (BattleWorld.order) だけで艦隊を動かす。
// 作戦を 1 つ選び、全艦隊が攻撃開始の位置についてから一斉に仕掛ける (ばらばらに着くと 1 個ずつ撃ち減らされる)
import { fleetPower, unitsOf } from '../sim/world.js';
import { SHIPS } from '../sim/data.js';

const START = 5, WAIT = 34, REST = 20; // 動き出すまで、位置につくのを待つ上限、下がって立て直す時間 (秒)
export const PLANS = { wing: '片翼に戦力を集める', pincer: '左右から挟む', center: '中央の総旗艦を突く' };
export class Commander {
  constructor(w, fac, plan) {
    this.w = w; this.fac = fac; this.sd = fac ? 1 : -1; this.plan = plan || w.rng.pick(Object.keys(PLANS)); this.dir = w.rng.chance(0.5) ? 1 : -1; this.go = false; this.solo = w.fleetsOf(0).length === 1 && w.fleetsOf(1).length === 1; this.st = new Map(); for (const f of w.fleetsOf(fac)) this.st.set(f.id, { rest: 0, pulled: false });
  }
  // 1 個艦隊どうしの戦い方。速さの違う艦で突撃するとばらばらに着いて負けるので、隊列のまま射程まで詰めて撃ち合う。足のそろった主力艦と巡洋艦だけの艦隊は突撃する
  duel(f, e) {
    if (!this.near) { const U = unitsOf(this.w, f), v = U.map(u => SHIPS[u.cls].speed), top = this.w.units.get(f.flag), r = this.w.rng; this.near = U.length > 1 && U.every(u => u.len >= 0.6) && Math.max(...v) < Math.min(...v) * 1.5 ? -1 : top.len > 1 && top.cls !== 'carrier' ? r.range(7, 12) : r.range(4, 7); }
    if (this.near < 0) { if (f.order.k !== 'attack') this.give(f, 'attack', { target: e.id }); return; }
    const x = f.ax - e.ax, z = f.az - e.az, d = Math.hypot(x, z) || 1, k = this.near / d; if (d > this.near + 1.5) this.give(f, 'move', { x: e.ax + x * k, z: e.az + z * k }); else if (f.order.k !== 'hold') this.give(f, 'hold');
  }
  give(f, k, a) { return this.w.order(this.fac, f.id, k, a); }
  // 攻撃開始の位置。敵の前列から射程の少し外に、作戦に応じた並びで置く
  stations(L, foes) {
    const F = foes.filter(f => f.set === 'bb').concat(foes).slice(0, Math.max(1, foes.filter(f => f.set === 'bb').length)), z0 = this.sd * Math.max(...F.map(f => f.az * this.sd)), xs = F.map(f => f.ax), lo = Math.min(...xs), hi = Math.max(...xs), mid = (lo + hi) / 2, end = this.dir > 0 ? hi : lo, out = this.sd * 27;
    const B = L.filter(f => f.set === 'bb').sort((a, b) => a.ax - b.ax), n = B.length, wide = A => Math.max(0, ...A.map(f => f.hw)) * 2, g = Math.max(9, wide(B) + 3); // 隣の艦隊と重ならない間隔
    B.forEach((f, i) => {
      let x, z = z0 + out; const c = i - (n - 1) / 2;
      if (this.plan === 'wing') x = end + c * g; else if (this.plan === 'center') x = mid + c * g; else { const s = Math.sign(c) || this.dir; x = (s > 0 ? hi : lo) + s * (Math.abs(c) - 0.5) * g; if (Math.abs(c) === (n - 1) / 2) z = z0 + this.sd * 12; }
      this.at(f, x, z);
    });
    const cx = this.plan === 'center' ? mid : this.plan === 'wing' ? end : this.dir > 0 ? hi : lo; const D = L.filter(f => f.set === 'dn'), h = Math.max(10, wide(D) - 2); D.forEach((f, i) => this.at(f, cx + i * h * -this.dir, z0 + out + this.sd * 4)); L.filter(f => f.set === 'cv').forEach(f => this.at(f, cx, z0 + out + this.sd * 9));
  }
  at(f, x, z) { const r = this.give(f, 'move', { x, z }); this.st.get(f.id).at = r; }
  // 攻撃する艦隊を選ぶ: 近い・傷ついている・味方がすでに狙っている相手を優先して、数で勝る所を作る
  target(f, foes, load) {
    let b = null, bs = -1; for (const e of foes) { const d = Math.hypot(e.ax - f.ax, e.az - f.az), s = (1 + 0.45 * Math.min(3, load.get(e.id) || 0)) * (1.6 - fleetPower(this.w, e) / e.p0) * (this.plan === 'center' && e.set === 'dn' ? 1.5 : 1) * (e.id === f.order.fleet ? 1.5 : 1) / (10 + d); if (s > bs) { bs = s; b = e; } } return b;
  }
  think() {
    const w = this.w, t = w.time; if (t < START) return; const L = w.fleetsOf(this.fac), foes = w.fleetsOf(1 - this.fac); if (!L.length || !foes.length) return; if (this.solo) { this.duel(L[0], foes[0]); return; }
    if (!this.set) { this.set = t; this.stations(L, foes); return; }
    if (!this.go) { const ready = L.filter(f => { const a = this.st.get(f.id).at; return f.order.k !== 'move' || Math.hypot(f.ax - a.x, f.az - a.z) < 5; }).length; if (ready < L.length && t < this.set + WAIT && !L.some(f => f.threat < 16)) return; this.go = true; }
    const load = new Map(); for (const f of L) if (f.order.k === 'attack') load.set(f.order.fleet, (load.get(f.order.fleet) || 0) + 1);
    for (const f of L) {
      const q = this.st.get(f.id); if (q.rest) { if (t < q.rest) continue; q.rest = 0; }
      // 大きく損なわれた艦隊は一度だけ下げ、シールドが戻ってから戦列に戻す
      if (!q.pulled && f.threat < 20 && f.ids.length > 1 && fleetPower(w, f) < f.p0 * 0.3) { q.pulled = true; q.rest = t + REST; this.give(f, 'back'); continue; }
      const e = this.target(f, foes, load); if (e && (f.order.k !== 'attack' || f.order.fleet !== e.id)) { this.give(f, 'attack', { target: e.id }); load.set(e.id, (load.get(e.id) || 0) + 1); }
    }
  }
}
