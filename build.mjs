// すべてを 1 つの index.html に束ねる (three.js 本体も埋め込み、外部依存なし)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const dev = process.argv.includes('--dev');
const r = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', target: 'es2021', minify: !dev, write: false, legalComments: 'inline', charset: 'utf8', define: { __DEV__: String(dev) } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const css = existsSync('src/ui/style.css') ? readFileSync('src/ui/style.css', 'utf8') : '';
const html = readFileSync('src/index.template.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
writeFileSync(dev ? 'dev.html' : 'index.html', html);
console.log((dev ? 'dev.html' : 'index.html') + ' ' + (html.length / 1024).toFixed(0) + ' KB');
