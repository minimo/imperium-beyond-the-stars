// 描画なしでシミュレーションを走らせ、進行・決定性・勝敗・性能を確認する
import { World } from '../src/sim/world.js';
const [,, mode = 'run', a1 = '1', a2 = '1200'] = process.argv;
const fmt = t => `${String(Math.floor(t / 60)).padStart(2)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
if (mode === 'run') {
  const w = new World(+a1), T = +a2; let last = 0, t0 = performance.now(), worst = 0;
  while (w.time < T && !w.over) { const a = performance.now(); w.step(); worst = Math.max(worst, performance.now() - a); for (const e of w.events) if (e.n > last) { last = e.n; if (e.imp >= (+process.argv[5] || 3)) console.log(fmt(e.t), e.type.padEnd(9), e.text); }
    if (w.tick % (+process.argv[6] || 1200) === 0) console.log('---', fmt(w.time), w.factions.map(f => `${f.id}${f.arch.key.slice(0, 4)} s${f.systems.length} p${f.power | 0} u${f.capUsed | 0}/${f.capMax | 0} E${f.res.energy | 0}(${f.rate.energy | 0}) M${f.res.minerals | 0}(${f.rate.minerals | 0}) A${f.res.alloys | 0}(${f.rate.alloys | 0}) F${f.res.food | 0}(${f.rate.food | 0}) R${f.rate.research | 0} t${f.stats.tech}`).join('\n     '), '\n     units', w.units.size, 'fleets', w.fleets.size); }
  const ms = performance.now() - t0; console.log('end', fmt(w.time), w.over, 'wall', (ms / 1000).toFixed(1) + 's', 'ms/step', (ms / w.tick).toFixed(3), 'worst', worst.toFixed(1), w.stat, 'resets', w.factions.map(f => f.ai.resets).join());
}
if (mode === 'one') { // 1 シードを走らせ要約を 1 行で返す (many から並列に呼ばれる)
  const s = +a1, w = new World(s * 7919), first = {}, n0 = {}; let n = 0; const snap = []; const t0 = performance.now();
  while (w.time < +a2 && !w.over) { w.step(); for (const e of w.events) if (e.n > n) { n = e.n; n0[e.type] = (n0[e.type] || 0) + 1; if (e.facs.includes(0) || ['war', 'fall'].includes(e.type)) first[e.type] ??= Math.round(e.t); } if (w.tick % 6000 === 0) snap.push(`${w.units.size}u/${w.factions.reduce((a, f) => a + (f.capUsed | 0), 0)}c/${w.fleets.size}f`); }
  const f = w.factions[0]; console.log(`#${s}`.padEnd(4), `n${w.systems.length} f${w.factions.length - 1}`, (w.over ? (w.over.win ? 'WIN ' : 'LOSE') + ' ' + fmt(w.over.t) : 'running   '), f.arch.key.padEnd(10), 'sys', w.factions.map(q => q.alive ? q.systems.length : 'x').join('/').padEnd(24), `kill${w.stat.killed} cap${w.stat.captures} war${n0.war || 0} fall${n0.fall || 0} mega${n0.mega || 0} tech${w.factions.map(q => q.stats.tech).join(',')} rst${w.factions.reduce((a, q) => a + q.ai.resets, 0)}`, snap.join(' '), `${((performance.now() - t0) / w.tick).toFixed(2)}ms`, '\n     first:', ['outpost', 'battle', 'sunk', 'capture', 'colony', 'tech', 'survey', 'station', 'ship', 'war', 'fall'].map(k => `${k}=${first[k] ?? '-'}`).join(' '));
}
if (mode === 'many') { // シードごとに別プロセスで並列実行
  const { spawn } = await import('node:child_process'), os = await import('node:os'); const q = Array.from({ length: +a1 }, (_, i) => i + 1), out = []; const lanes = Math.max(1, Math.min(6, os.cpus().length - 3));
  const run = async () => { while (q.length) { const s = q.shift(); await new Promise(r => { const c = spawn(process.execPath, [process.argv[1], 'one', s, a2]); let b = ''; c.stdout.on('data', d => b += d); c.stderr.on('data', d => b += d); c.on('close', code => { out.push([s, b.trim() + (code ? ' EXIT ' + code : '')]); r(); }); }); } };
  await Promise.all(Array.from({ length: lanes }, run)); out.sort((a, b) => a[0] - b[0]).forEach(o => console.log(o[1]));
}
if (mode === 'det') { const h = seed => { const w = new World(seed); while (w.time < +a2) w.step(); let s = 0; for (const u of w.units.values()) s += u.x * 3 + u.hull; return s + ':' + w.units.size + ':' + w.evNo; }; const A = h(+a1), B = h(+a1); console.log(A, B, A === B ? 'DETERMINISTIC' : 'MISMATCH'); }
if (mode === 'save') { // 保存して復元した銀河が、元の銀河と寸分たがわず進むか。復元側は別スレッド (画面を開き直したときと同じく、モジュールの状態が空) で進める
  const { Worker } = await import('node:worker_threads'), { isDeepStrictEqual: same } = await import('node:util'), w = new World(+a1), N = 600; let bad = 0;
  const diff = (a, b, p = 'w') => { if (same(a, b)) return null; if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return `${p}: ${a} / ${b}`; const A = a instanceof Map ? Object.fromEntries(a) : a, B = b instanceof Map ? Object.fromEntries(b) : b; for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) { const d = diff(A[k], B[k], p + '.' + k); if (d) return d; } return p + ': 並び順'; };
  for (let i = 1; i <= 4; i++) { while (w.time < +a2 * i / 4) w.step(); const t = w.time, hot = w.battles.size, o = w.save(structuredClone), far = new Promise((r, x) => new Worker(new URL(import.meta.url), { argv: ['restored'], workerData: { o, N } }).on('message', r).on('error', x)); for (let k = 0; k < N; k++) w.step(); const tidy = o => World.restore(o).save(structuredClone), d = diff(tidy(w.save(structuredClone)), tidy(await far)); /* 近くの艦の一覧に残る、もういない艦の番号は比べない */ if (d) bad++; console.log(`seed ${a1} t=${t.toFixed(0)} 会戦${hot} 艦と施設${o.units.size} ${d ? 'MISMATCH ' + d : `復元後 ${N} 刻み一致`}`); }
  process.exitCode = bad ? 1 : 0;
}
if (mode === 'restored') { const { parentPort, workerData } = await import('node:worker_threads'), w = World.restore(workerData.o); for (let k = 0; k < workerData.N; k++) w.step(); parentPort.postMessage(w.save(structuredClone)); }
