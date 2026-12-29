/* 把 game/swarm/ 併成單一 HTML（給私人 Artifact 試玩用）：node scripts/build-swarm.mjs [輸出路徑]
 * 只做串接：拿掉模組之間的 import/export，不壓縮、不改寫，方便對照原始碼。 */
import {readFileSync, writeFileSync} from 'node:fs';
const dir = 'game/swarm/', out = process.argv[2] || '_site/swarm-single.html';
const strip = f => readFileSync(dir + f, 'utf8').replace(/^import\s[^;]+;\n/gm, '').replace(/^export\s+/gm, '');
const js = ['sim.js', 'audio.js', 'render.js', 'main.js'].map(f => '// ---- ' + f + ' ----\n' + strip(f)).join('\n');
if (/^\s*(import|export)\s/m.test(js)) throw new Error('an import/export survived bundling');
const html = readFileSync(dir + 'index.html', 'utf8').replace('<script type="module" src="./main.js"></script>', () => '<script type="module">\n' + js.replace(/<\/script/g, '<\\/script') + '</script>');
if (html.includes('src="./main.js"')) throw new Error('script tag not replaced');
writeFileSync(out, html);
console.log('wrote ' + out + ' (' + (html.length / 1024).toFixed(0) + ' KB)');
