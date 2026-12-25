/* 把 game/dungeon/ 併成單一 HTML（給私人 Artifact 試玩用）：node scripts/build-dungeon.mjs [輸出路徑]
 * 每個檔案包進自己的函式作用域（檔案之間同名的頂層變數不會相撞），import/export 改成物件傳遞；
 * 不壓縮、不改寫其餘內容。併完會用 node --check 驗語法，有錯就不輸出。 */
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, basename} from 'node:path';
import {execFileSync} from 'node:child_process';

const DIR = 'game/dungeon/';
const IMPORT = /^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?[ \t]*$/gm;
function wrap(path, src, wanted) {
  let body = src.replace(IMPORT, (_, list, from) => 'const {' + list.trim() + "} = __mod['" + basename(from) + "'];");
  body = body.replace(/^export\s+(const|let|function\*?|class)\s/gm, '$1 ');
  if (/^\s*(import|export)\b/m.test(body)) throw new Error(path + ': an import/export form the bundler does not understand');
  // 交出其他檔案向它要的每個名字；少了任何一個，啟動時就會丟 ReferenceError（冒煙測試會抓到）
  return '// ---- ' + path + ' ----\n__mod[' + JSON.stringify(basename(path)) + '] = (() => {\n' + body + '\nreturn {' + [...wanted].join(', ') + '};\n})();\n';
}
/** extra：額外併入的模組路徑（測試用的自動玩家）；patchMain：測試副本在 main.js 上加讀狀態的鉤子。 */
export function bundle({extra = [], patchMain = s => s, tail = ''} = {}) {
  const files = [DIR + 'sim.js', DIR + 'audio.js', DIR + 'render.js', ...extra, DIR + 'main.js'];
  const src = files.map(f => f.endsWith('main.js') ? patchMain(readFileSync(f, 'utf8')) : readFileSync(f, 'utf8')), wanted = {};
  for (const text of src) for (const [, list, from] of text.matchAll(IMPORT)) for (const n of list.split(',')) (wanted[basename(from)] ||= new Set()).add(n.trim());
  for (const [i, f] of files.entries()) for (const [, , from] of src[i].matchAll(IMPORT)) if (!files.slice(0, i).some(x => basename(x) === basename(from))) throw new Error(f + ' imports ' + from + ', which is not bundled before it');
  const js = 'const __mod = {};\n' + files.map((f, i) => wrap(f, src[i], wanted[basename(f)] || [])).join('\n') + tail;
  const tmp = mkdtempSync(join(tmpdir(), 'dungeon-bundle-'));
  try { writeFileSync(join(tmp, 'bundle.mjs'), js); execFileSync(process.execPath, ['--check', join(tmp, 'bundle.mjs')], {stdio: 'pipe'}); }
  catch (e) { throw new Error('bundled script does not parse:\n' + (e.stderr || e)); }
  finally { rmSync(tmp, {recursive: true, force: true}); }
  const tag = '<script type="module" src="./main.js"></script>', page = readFileSync(DIR + 'index.html', 'utf8');
  if (page.split(tag).length !== 2) throw new Error('index.html must load ./main.js exactly once');
  return page.replace(tag, () => '<script type="module">\n' + js.replace(/<\/script/g, '<\\/script') + '</script>');
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const out = process.argv[2] || '_site/dungeon-single.html', html = bundle();
  writeFileSync(out, html);
  console.log('wrote ' + out + ' (' + (html.length / 1024).toFixed(0) + ' KB)');
}
