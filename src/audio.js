// Web Audio による効果音と生成音楽。外部音源は使わない。
const rnd = (a, b) => a + (b - a) * Math.random(), pick = a => a[Math.floor(Math.random() * a.length)];
const GAP = { auto: 0.07, rail: 0.05, laser: 0.09, main: 0.06, plasma: 0.08, missile: 0.08, sortie: 0.14, shield: 0.07, armor: 0.05, boom: 0.06, bigboom: 0.15, charge: 0.12, lance: 0.2, jump: 0.08, arrive: 0.1, jcharge: 0.4, pulse: 0.05, aam: 0.1, tick: 0.05, locked: 0.3, deny: 0.25, burst: 0.4, dent: 0.12, crack: 0.12, crash: 0.5, alarm: 0.42 };
export class Audio {
  constructor() { this.on = false; this.muted = false; this.last = {}; this.voices = 0; this.war = 0; this.zoom = 0; this.nextChord = 0; this.root = 38 + Math.floor(Math.random() * 6); this.deg = 0; this.hist = []; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const c = this.ctx = new AC(); c.resume?.().catch(() => {}); const cp = c.createDynamicsCompressor(); cp.threshold.value = -18; cp.ratio.value = 5; cp.release.value = 0.35; this.master = c.createGain(); this.master.gain.value = 0; this.master.gain.linearRampToValueAtTime(0.75, c.currentTime + 2.5); this.master.connect(cp); cp.connect(c.destination); this.sfx = c.createGain(); this.sfx.gain.value = 0.85; this.sfx.connect(this.master); this.mus = c.createGain(); this.mus.gain.value = 0.5; this.mus.connect(this.master);
      const n = c.sampleRate * 2; this.noise = c.createBuffer(1, n, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this.brown = c.createBuffer(1, n, c.sampleRate); const e = this.brown.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.03 * (Math.random() * 2 - 1)) / 1.03; e[i] = l * 9; }
      const ir = c.createBuffer(2, c.sampleRate * 3.6, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 2.8); } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.32; this.rev.connect(rg); rg.connect(this.master);
      // 艦内の低い機関音と持続低音
      this.eng = this.loop(this.brown, 'lowpass', 130, 0.0); this.thr = this.loop(this.noise, 'bandpass', 420, 0.0); this.dr = [0, 0.07, 7.02].map((o, i) => { const s = c.createOscillator(), g = c.createGain(); s.type = i < 2 ? 'sawtooth' : 'sine'; s.frequency.value = this.hz(this.root - 12 + o); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 150; g.gain.value = i < 2 ? 0.075 : 0.045; s.connect(f); f.connect(g); g.connect(this.mus); s.start(); return { s, g, f }; }); this.on = true; this.nextChord = c.currentTime + 1;
    } catch (e) { this.ctx = null; console.warn(e); }
  }
  hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  loop(b, t, f, g) { const c = this.ctx, s = c.createBufferSource(); s.buffer = b; s.loop = true; const q = c.createBiquadFilter(); q.type = t; q.frequency.value = f; const a = c.createGain(); a.gain.value = g; s.connect(q); q.connect(a); a.connect(this.sfx); s.start(); return { g: a, f: q }; }
  toggle() { if (!this.ctx) { this.start(); this.muted = false; return; } this.muted = !this.muted; this.master.gain.setTargetAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime, 0.15); }
  // 1 音の合成: ノイズ/発振器 + フィルタ掃引 + 減衰包絡
  voice(o) {
    const c = this.ctx, t = c.currentTime + (o.at || 0), d = o.d, g = c.createGain(), v = Math.max(0.0002, o.v); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + (o.a || 0) + d); let s; if (o.n) { s = c.createBufferSource(); s.buffer = o.n === 2 ? this.brown : this.noise; s.loop = true; s.loopStart = Math.random(); s.playbackRate.value = o.r || 1; } else { s = c.createOscillator(); s.type = o.w || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + d); }
    let x = s; if (o.ft) { const f = c.createBiquadFilter(); f.type = o.ft; f.Q.value = o.q || 0.8; f.frequency.setValueAtTime(o.c, t); if (o.c1) f.frequency.exponentialRampToValueAtTime(o.c1, t + d); x.connect(f); x = f; } x.connect(g); const p = c.createStereoPanner ? c.createStereoPanner() : null; if (p) { p.pan.value = o.p || 0; g.connect(p); p.connect(o.bus || this.sfx); if (o.rv) { const q = c.createGain(); q.gain.value = o.rv; p.connect(q); q.connect(this.rev); } } else g.connect(o.bus || this.sfx); this.voices++; s.onended = () => { this.voices--; s.disconnect(); g.disconnect(); if (p) p.disconnect(); }; s.start(t, o.n ? Math.random() : 0); s.stop(t + (o.a || 0) + d + 0.05);
  }
  at(k, dist, pan, vol = 1) {
    if (!this.on || this.muted || this.ctx.state !== 'running') return; const v = vol / (1 + Math.pow(dist / 11, 1.6)); if (v < 0.02 || this.voices > 56) return; const t = this.ctx.currentTime, g = GAP[k] || 0.05; if (t - (this.last[k] || -9) < g * rnd(0.8, 1.4)) return; this.last[k] = t; const p = Math.max(-0.85, Math.min(0.85, pan)), far = 1 / (1 + dist * 0.06), r = rnd(0.92, 1.08), V = o => this.voice({ p, ...o, v: o.v * v });
    switch (k) {
      case 'rail': V({ n: 1, ft: 'bandpass', c: 2600 * far * r, c1: 300, q: 0.7, d: 0.16, v: 0.32 }); V({ f: 190 * r, f1: 46, d: 0.18, v: 0.34 }); break;
      case 'auto': V({ n: 1, ft: 'bandpass', c: 1700 * far * r, c1: 500, d: 0.05, v: 0.13 }); break;
      case 'main': V({ f: 92 * r, f1: 24, d: 1.0, v: 0.95, rv: 0.4 }); V({ n: 2, ft: 'lowpass', c: 2200 * far, c1: 90, d: 1.1, v: 0.85, rv: 0.5 }); V({ n: 1, ft: 'highpass', c: 1800, d: 0.06, v: 0.3 * far }); break;
      case 'plasma': V({ w: 'sawtooth', f: 320 * r, f1: 70, ft: 'lowpass', c: 1500 * far, c1: 160, d: 0.34, v: 0.22 }); V({ n: 1, ft: 'bandpass', c: 700, c1: 160, d: 0.3, v: 0.16 }); break;
      case 'laser': V({ w: 'triangle', f: 1250 * r, f1: 760, d: 0.42, v: 0.055, a: 0.02 }); V({ w: 'sawtooth', f: 208 * r, f1: 170, ft: 'lowpass', c: 900 * far, d: 0.4, v: 0.075 }); break;
      case 'lance': V({ w: 'sawtooth', f: 66 * r, f1: 50, ft: 'lowpass', c: 1200, c1: 180, d: 1.8, v: 0.5, rv: 0.4 }); V({ f: 860, f1: 420, d: 1.4, v: 0.07 }); break;
      case 'charge': V({ f: 70 * r, f1: 240, d: 1.0, a: 0.55, v: 0.12 }); break;
      case 'missile': V({ n: 1, ft: 'bandpass', c: 420, c1: 1900 * far, d: 0.55, a: 0.05, v: 0.16 }); break;
      case 'sortie': V({ n: 1, ft: 'bandpass', c: 900 * r, c1: 2600 * far, q: 1.1, d: 0.4, a: 0.03, v: 0.13 }); V({ f: 150 * r, f1: 420, d: 0.3, a: 0.02, v: 0.05 }); break;
      case 'shield': V({ f: 610 * r, f1: 280, d: 0.34, v: 0.075, rv: 0.4 }); V({ f: 917 * r, f1: 460, d: 0.22, v: 0.045, rv: 0.4 }); break;
      case 'armor': V({ n: 1, ft: 'bandpass', c: 1300 * far * r, c1: 170, q: 1.2, d: 0.24, v: 0.34 }); V({ w: 'square', f: 210 * r, f1: 70, ft: 'lowpass', c: 700, d: 0.12, v: 0.12 }); break;
      case 'boom': V({ n: 2, ft: 'lowpass', c: 1500 * far * r, c1: 60, d: 1.3, v: 0.95, rv: 0.5 }); V({ f: 78 * r, f1: 27, d: 0.7, v: 0.55 }); break;
      case 'bigboom': V({ n: 2, ft: 'lowpass', c: 2400 * far, c1: 40, d: 3.6, v: 1.5, rv: 0.9 }); V({ f: 58, f1: 17, d: 2.6, v: 1.0 }); V({ n: 1, ft: 'bandpass', c: 900, c1: 90, d: 1.4, v: 0.4, rv: 0.6 }); V({ n: 2, ft: 'lowpass', c: 700, c1: 50, d: 2.4, v: 0.7, at: 0.45, rv: 0.6 }); break;
      // 操縦する戦闘機: レーザー・誘導弾・照準音・拒否音・ブースト・被弾・誘爆・自機の爆発
      case 'pulse': V({ w: 'sawtooth', f: 1900 * r, f1: 240, ft: 'lowpass', c: 5200 * far, c1: 700, d: 0.09, v: 0.085 }); V({ f: 330 * r, f1: 80, d: 0.08, v: 0.10 }); break;
      case 'aam': V({ n: 1, ft: 'bandpass', c: 700, c1: 3200 * far, q: 0.9, d: 0.8, a: 0.02, v: 0.3 }); V({ f: 120, f1: 46, d: 0.25, v: 0.34 }); break;
      case 'tick': V({ w: 'square', f: 1480, ft: 'lowpass', c: 3000, d: 0.035, v: 0.03 }); break;
      case 'locked': V({ w: 'square', f: 1960, ft: 'lowpass', c: 4200, d: 0.3, v: 0.04 }); V({ w: 'square', f: 1960, ft: 'lowpass', c: 4200, d: 0.12, at: 0.34, v: 0.035 }); break;
      case 'deny': V({ w: 'square', f: 220, ft: 'lowpass', c: 900, d: 0.09, v: 0.08 }); V({ w: 'square', f: 196, ft: 'lowpass', c: 900, d: 0.13, at: 0.11, v: 0.08 }); break;
      case 'burst': V({ n: 2, ft: 'lowpass', c: 260, c1: 1900, d: 1.1, a: 0.06, v: 0.75 }); V({ f: 58, f1: 118, d: 0.8, a: 0.05, v: 0.26 }); break;
      case 'dent': V({ n: 1, ft: 'bandpass', c: 900 * r, c1: 200, q: 1.4, d: 0.2, v: 0.5 }); V({ f: 130 * r, f1: 44, d: 0.24, v: 0.5 }); break;
      case 'crack': V({ n: 2, ft: 'lowpass', c: 1900 * r, c1: 120, d: 0.55, v: 0.85, rv: 0.3 }); V({ f: 96 * r, f1: 34, d: 0.4, v: 0.5 }); break;
      case 'crash': V({ n: 2, ft: 'lowpass', c: 3200, c1: 50, d: 2.4, v: 1.5, rv: 0.8 }); V({ f: 74, f1: 20, d: 1.7, v: 1.0 }); V({ n: 1, ft: 'highpass', c: 1500, d: 0.18, v: 0.45 }); break;
      case 'alarm': V({ w: 'square', f: 880, ft: 'lowpass', c: 2200, d: 0.16, v: 0.07 }); V({ w: 'square', f: 660, ft: 'lowpass', c: 2200, d: 0.16, at: 0.19, v: 0.07 }); break;
      case 'jcharge': V({ w: 'sawtooth', f: 48, f1: 170 * r, ft: 'lowpass', c: 180, c1: 1100, d: 0.9, a: 1.3, v: 0.13, rv: 0.4 }); break;
      case 'jump': V({ n: 1, ft: 'bandpass', c: 260, c1: 3600, q: 1.4, d: 0.5, v: 0.34, rv: 0.7 }); V({ f: 420 * r, f1: 34, d: 0.9, v: 0.4, rv: 0.4 }); break;
      case 'arrive': V({ n: 1, ft: 'bandpass', c: 3000, c1: 170, q: 1.2, d: 0.6, v: 0.28, rv: 0.6 }); V({ f: 40, f1: 88, d: 0.5, v: 0.3 }); break;
    }
  }
  // 端末の通知音
  ui(k) { if (!this.on || this.muted || this.ctx.state !== 'running') return; const n = (f, at, v = 0.05, d = 0.35, w = 'sine') => this.voice({ f, d, v, at, w, rv: 0.4 }); if (k === 'click') n(1150, 0, 0.018, 0.05); else if (k === 'order') { n(620, 0, 0.032, 0.08); n(930, 0.07, 0.03, 0.12); } else if (k === 'error') { n(196, 0, 0.05, 0.16, 'triangle'); n(174, 0.12, 0.05, 0.2, 'triangle'); } else if (k === 'done') { n(523, 0, 0.035); n(784, 0.12, 0.035, 0.6); } else if (k === 'capture') { n(262, 0, 0.055, 1.2, 'triangle'); n(392, 0.18, 0.05, 1.2, 'triangle'); n(587, 0.36, 0.045, 1.8, 'triangle'); } else if (k === 'war') { n(98, 0, 0.13, 1.6, 'sawtooth'); n(104, 0.02, 0.09, 1.6, 'sawtooth'); n(147, 0.5, 0.07, 1.8, 'triangle'); } else if (k === 'tech') { n(659, 0, 0.03, 0.6); n(880, 0.1, 0.03, 0.6); n(1318, 0.2, 0.022, 1.1); } }
  // 毎フレーム: 機関音の強さ、和音進行 (反復しない確率的な遷移)
  tick(dt, s) {
    if (!this.on) return; const c = this.ctx, t = c.currentTime; this.war += ((s.war ? 1 : 0) - this.war) * Math.min(1, dt * 0.25); const near = s.tactical ? 1 : 0; this.eng.g.gain.setTargetAtTime(0.05 + 0.20 * near * (0.6 + 0.4 * s.ships), t, 0.6); this.eng.f.frequency.setTargetAtTime(90 + 90 * near, t, 0.8); this.thr.g.gain.setTargetAtTime(0.012 * near * s.ships, t, 0.6); for (const d of this.dr) d.f.frequency.setTargetAtTime(130 + 120 * this.war + 40 * Math.sin(t * 0.11), t, 1);
    if (t < this.nextChord) return; const peace = { 0: [5, 3, 8, 10], 3: [8, 10, 5, 0], 5: [0, 10, 3, 7], 7: [3, 8, 0], 8: [3, 10, 5, 0], 10: [3, 5, 0, 8] }, war = { 0: [1, 8, 5, 6], 1: [0, 8, 5], 5: [1, 6, 0, 8], 6: [5, 0, 1], 8: [1, 5, 7, 0], 7: [0, 8, 1] }, W = this.war > 0.45, M = W ? war : peace; let nx = pick(M[this.deg] || [0]); if (this.hist.slice(-3).includes(nx)) nx = pick(M[this.deg] || [0]); this.hist.push(nx); if (this.hist.length > 6) this.hist.shift(); this.deg = nx; if (Math.random() < 0.04) this.root = 36 + Math.floor(Math.random() * 8);
    const q = W ? pick([[0, 3, 7, 12], [0, 3, 6, 12], [0, 1, 7, 12]]) : pick([[0, 3, 7, 14], [0, 7, 10, 15], [0, 5, 7, 14], [0, 4, 7, 11], [0, 3, 10, 14]]), len = W ? rnd(6, 9) : rnd(9, 15); this.nextChord = t + len * rnd(0.72, 0.95); const base = this.root + nx; this.dr.forEach((d, i) => d.s.frequency.setTargetAtTime(this.hz(this.root - 12 + (nx > 6 ? nx - 12 : nx) + [0, 0.07, 7.02][i]), t, 2.2));
    for (const i of q) { const oct = pick([0, 12, 12, 24]), f = this.hz(base + i + oct); for (const dt2 of [-0.06, 0.05]) this.pad(f * Math.pow(2, dt2 / 12), len, (oct === 24 ? 0.010 : 0.019) * (W ? 1.1 : 1), rnd(-0.6, 0.6), W); }
    if (!W && Math.random() < 0.55) for (let i = 0, n = 1 + Math.floor(rnd(0, 3)); i < n; i++) this.voice({ f: this.hz(base + pick(q) + 36), d: rnd(2, 4), a: 0.02, v: 0.012, at: rnd(1, len * 0.7), p: rnd(-0.7, 0.7), bus: this.mus, rv: 1.2 }); if (W) for (let i = 0, n = Math.floor(len / rnd(0.9, 1.5)); i < n; i++) if (Math.random() < 0.8) this.voice({ f: 58, f1: 33, d: rnd(0.3, 0.6), v: 0.17, at: i * len / n + rnd(0, 0.05), bus: this.mus, rv: 0.4 });
  }
  pad(f, len, v, p, W) { const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), q = c.createBiquadFilter(), a = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); o.type = W ? 'sawtooth' : pick(['triangle', 'sawtooth']); o.frequency.value = f; q.type = 'lowpass'; q.frequency.setValueAtTime(f * 1.2, t); q.frequency.linearRampToValueAtTime(f * rnd(2, 4.5), t + len * 0.5); q.frequency.linearRampToValueAtTime(f * 1.1, t + len * 1.3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * 0.4); g.gain.linearRampToValueAtTime(0, t + len * 1.35); if (a.pan) a.pan.value = p; o.connect(q); q.connect(g); g.connect(a); a.connect(this.mus); a.connect(this.rev); o.start(); o.stop(t + len * 1.4); o.onended = () => { o.disconnect(); q.disconnect(); g.disconnect(); a.disconnect(); }; }
}
