// 開始直後の展開を多数のシードで測る (自国の最初の領有・占領・撃沈・研究の時刻)。node tools/first-minute.mjs <from> <n> [上限秒]
import { World } from '../src/sim/world.js';
const [, , a, n, lim = 150] = process.argv; const R = { capture: [], outpost: [], tech: [], survey: [], station: [], ship: [], kill: [] };
for (let i = 0; i < +n; i++) { const w = new World((+a + i) * 7919 + 3), t = {}; let seen = 0; while (w.time < +lim) { w.step(); for (const e of w.events) if (e.n > seen) { seen = e.n; if (e.facs[0] === 0 && t[e.type] === undefined) t[e.type] = w.time; } if (w.stat.killed && t.kill === undefined) t.kill = w.time; } for (const k in R) R[k].push(t[k] ?? 999); }
for (const k in R) { const s = R[k].sort((x, y) => x - y); console.log(k.padEnd(8), 'med', s[s.length >> 1].toFixed(0), 'p90', s[Math.floor(s.length * 0.9)].toFixed(0), '≤80s', s.filter(x => x <= 80).length + '/' + s.length); }
