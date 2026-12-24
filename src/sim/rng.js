// シード付き疑似乱数 (sfc32)。シミュレーションの乱数は必ずここを通す。
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export class RNG {
  constructor(seed) {
    const s = typeof seed === 'string' ? hashStr(seed) : seed >>> 0;
    this.a = 0x9e3779b9 ^ s; this.b = 0x243f6a88 + s | 0; this.c = 0xb7e15162 ^ (s << 7); this.d = 1;
    for (let i = 0; i < 20; i++) this.next();
  }
  next() {
    const t = (this.a + this.b | 0) + this.d | 0;
    this.d = this.d + 1 | 0;
    this.a = this.b ^ this.b >>> 9;
    this.b = this.c + (this.c << 3) | 0;
    this.c = this.c << 21 | this.c >>> 11;
    this.c = this.c + t | 0;
    return (t >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  weighted(obj) {
    let sum = 0; for (const k in obj) sum += Math.max(0, obj[k]);
    let r = this.next() * sum, last = null;
    for (const k in obj) { const v = Math.max(0, obj[k]); if (v <= 0) continue; last = k; r -= v; if (r <= 0) return k; }
    return last;
  }
  gauss() { return (this.next() + this.next() + this.next() + this.next() - 2) * 0.86; }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(0, i);[a[i], a[j]] = [a[j], a[i]]; } return a; }
}
