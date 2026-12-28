// 本編を index.html に、会戦モードを battle/index.html に束ねる (three.js 本体も埋め込み、外部依存なし)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
const dev = process.argv.includes('--dev'), name = dev ? 'dev.html' : 'index.html', read = f => existsSync(f) ? readFileSync(f, 'utf8') : '';
// 戦闘機の外装と操縦席 (art/fighter、art/cockpit) は圧縮して埋め込み、開くときに戻す
const glb = { name: 'glb', setup(b) { b.onLoad({ filter: /\.glb$/ }, a => ({ contents: deflateRawSync(readFileSync(a.path), { level: 9 }), loader: 'binary' })); } };
const PAGES = [
  { entry: 'src/main.js', out: name, css: ['src/ui/style.css'] },
  { entry: 'src/battle/main.js', out: 'battle/' + name, css: ['src/ui/style.css', 'src/battle/battle.css'], title: 'IMPERIUM: 会戦' },
];
await Promise.all(PAGES.map(async p => {
  const r = await build({ entryPoints: [p.entry], bundle: true, format: 'esm', target: 'es2022', minify: !dev, write: false, legalComments: 'inline', charset: 'utf8', define: { __DEV__: String(dev) }, loader: { '.webp': 'dataurl' }, plugins: [glb] });
  const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  let html = readFileSync('src/index.template.html', 'utf8'); if (p.title) html = html.replace(/<title>.*?<\/title>/, `<title>${p.title}</title>`);
  html = html.replace('/*CSS*/', () => p.css.map(read).join('\n')).replace('/*JS*/', () => js);
  mkdirSync('battle', { recursive: true }); writeFileSync(p.out, html); console.log(p.out + ' ' + (html.length / 1024).toFixed(0) + ' KB');
}));
