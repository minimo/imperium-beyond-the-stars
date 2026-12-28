// 開発用: 任意の視点を撮影する。node tools/shot.mjs <entry> <out> "<js>"
import { chromium } from 'playwright-core'; import { build } from 'esbuild'; import { homedir } from 'node:os'; import { mkdirSync, writeFileSync } from 'node:fs';
const [, , entry, ...pairs] = process.argv; mkdirSync('shots', { recursive: true });
const r = await build({ entryPoints: [entry], loader: { '.glb': 'binary', '.webp': 'dataurl' }, bundle: true, format: 'esm', write: false, define: { __DEV__: 'true' } });
writeFileSync('shots/t.html', '<!DOCTYPE html><meta charset=utf-8><body style="background:#000"><canvas id=gl></canvas><script type="module">' + r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');
const b = await chromium.launch({ executablePath: homedir() + '/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/' + (process.env.CH || 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 810 } }); let ne = 0; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { if (ne++ < 6) console.log(m.type(), m.text().slice(0, 1800)); } }); p.on('pageerror', e => { if (ne++ < 8) console.log('ERR', e.stack.slice(0, 700)); });
await p.goto('file://' + process.cwd() + '/shots/t.html'); await p.waitForTimeout(500);
for (let i = 0; i < pairs.length; i += 2) { const t = Date.now(); const v = await p.evaluate(s => { const r = eval(s); return r === undefined ? null : r; }, pairs[i + 1]).catch(e => 'EVAL ' + e.message.slice(0, 500)); if (v !== null) console.log(pairs[i], JSON.stringify(v)); await p.screenshot({ path: `shots/${pairs[i]}.png` }); console.log(pairs[i], Date.now() - t + 'ms'); }
await b.close();
