#!/usr/bin/env node
/* 把 game/burst/ 與它用到的引擎打包成單一 HTML，方便在手機上直接試玩（不必先部署）。
 *   node scripts/bundle-burst.mjs <輸出.html>
 * 只做一件事：把每個模組包成一個函式，import/export 改成區域變數，照相依順序排進一個 <script>。
 * 產物不進 Git，也不放進發布包。 */
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function bundleBurst() {
  const order = [], sources = new Map();
  const visit = file => {
    if (sources.has(file)) return;
    let code = readFileSync(join(ROOT, file), 'utf8');
    sources.set(file, null);
    const names = [];
    code = code.replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?$/gm, (_, list, ref) => {
      const dep = normalize(join(dirname(file), ref)).replaceAll('\\', '/');
      visit(dep);
      return 'const {' + list.replace(/(\w+)\s+as\s+(\w+)/g, '$1: $2') + '} = __modules[' + JSON.stringify(dep) + '];';
    });
    code = code.replace(/^export\s+(const|let|function|class)\s+(\w+)/gm, (_, kind, name) => { names.push(name); return kind + ' ' + name; });
    code = code.replace(/^export\s*\{([^}]*)\};?$/gm, (_, list) => { for (const n of list.split(',')) if (n.trim()) names.push(n.trim()); return ''; });
    if (/^\s*(import|export)\b/m.test(code)) throw new Error(file + ': an import or export form the bundler does not handle');
    sources.set(file, '__modules[' + JSON.stringify(file) + '] = (() => {\n' + code + '\nreturn {' + [...new Set(names)].join(', ') + '};\n})();');
    order.push(file);
  };
  visit('game/burst/main.js');
  const script = '"use strict";\nconst __modules = {};\n' + order.map(f => sources.get(f)).join('\n');
  let html = readFileSync(join(ROOT, 'game/burst/index.html'), 'utf8');
  const tag = '<script type="module" src="main.js"></script>';
  if (!html.includes(tag)) throw new Error('index.html no longer loads main.js the expected way');
  html = html.replace(tag, () => '<script type="module">\n' + script.replaceAll('</script', '<\\/script') + '\n</script>');
  return {html, script, modules: order};
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const out = process.argv[2];
  if (!out) { console.error('usage: bundle-burst.mjs <output.html>'); process.exit(2); }
  const {html, modules} = bundleBurst();
  writeFileSync(out, html);
  console.log('Wrote ' + out + ' (' + Math.round(html.length / 1024) + ' KB, ' + modules.length + ' modules)');
}
