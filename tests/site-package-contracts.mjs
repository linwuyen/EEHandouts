/* The published package holds every file the pages need and nothing else;
 * the bundled KaTeX is the exact pinned release. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, normalize} from 'node:path';
import {execFileSync} from 'node:child_process';
import {CLANG_FILES} from '../scripts/prepare-clang.mjs';
import {sourceFiles} from '../scripts/build-chapters.mjs';

const sri = f => createHash('sha384').update(readFileSync(f)).digest('base64');
assert.equal(sri('vendor/katex/katex.min.js'), 'a1WQdjRj162i159OYq041X6I4K8NenkrI09LlPmiHg0YOb7CR+wJOraXwK9abpnE', 'KaTeX 0.19.1 JS');
assert.equal(sri('vendor/katex/katex.min.css'), 'WwGtaC6ywCHxA5cstpj/3+xIZvTez8dq2IcBQaXRkenHZ7FVVq1ZROtURwfbtTlG', 'KaTeX 0.19.1 CSS');
const fonts = new Set([...readFileSync('vendor/katex/katex.min.css', 'utf8').matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)].map(m => m[1]));
assert.ok(fonts.size >= 15);
for (const f of fonts) assert.ok(existsSync('vendor/katex/' + f), 'KaTeX font: ' + f);
assert.ok(existsSync('vendor/katex/LICENSE'));

// Build from a copy, so this test never touches a developer's _site.
const dir = mkdtempSync(join(tmpdir(), 'eehandouts-site-'));
try {
  for (const f of execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {encoding: 'utf8'}).split('\n')) {
    if (!f || !existsSync(f) || !statSync(f).isFile()) continue;
    mkdirSync(join(dir, dirname(f)), {recursive: true}); cpSync(f, join(dir, f));
  }
  mkdirSync(join(dir, 'vendor/pdfjs'), {recursive: true});
  for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) writeFileSync(join(dir, 'vendor/pdfjs', f), '//');
  // The compiler is downloaded at build time; without it the build must refuse to package.
  assert.throws(() => execFileSync('bash', [join(dir, 'scripts/build-site.sh')], {stdio: 'pipe'}), /prepare-clang/, 'no compiler, no package');
  mkdirSync(join(dir, 'game/vendor/clang'), {recursive: true});
  for (const f of CLANG_FILES) writeFileSync(join(dir, 'game/vendor/clang', f), '//');
  writeFileSync(join(dir, 'release-sha.txt'), 'abc\n');
  execFileSync('bash', [join(dir, 'scripts/build-site.sh')], {stdio: 'pipe'});
  const site = join(dir, '_site');
  const files = readdirSync(site, {recursive: true}).map(f => f.replaceAll('\\', '/')).filter(f => statSync(join(site, f)).isFile());
  const has = new Set(files);
  assert.ok(has.has('release-sha.txt'), 'deployment check needs the stamped SHA');
  for (const f of sourceFiles()) assert.ok(!has.has(f), f + ' is served by chapter from chapters/, not whole');
  assert.deepEqual(files.filter(f => /(^|\/)(tests|docs|scripts|node_modules|\.git[^/]*)\/|\.md$|package(-lock)?\.json$|\.test\.mjs$/.test(f)), [], 'development files stay out');

  // Every local file named by a page, stylesheet or static import is in the package.
  let checked = 0;
  for (const f of files) {
    if (f.startsWith('vendor/pdfjs/')) continue;
    const text = /\.(html|css|js)$/.test(f) ? readFileSync(join(site, f), 'utf8') : '';
    const refs = f.endsWith('.html') ? [...text.matchAll(/<(?:script|link|img|a)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/g)]
      : f.endsWith('.css') && !f.startsWith('vendor/') ? [...text.matchAll(/url\(["']?([^"')]+)["']?\)/g)]
      : f.startsWith('digital/') || f.startsWith('lower/') ? [...text.matchAll(/^import[^'"]*['"](\.[^'"]+)['"]/gm), ...text.matchAll(/^export[^'"]*from\s*['"](\.[^'"]+)['"]/gm)]
      // The game also loads workers, its header and the compiler through new URL() and import().
      : f.startsWith('game/') && !f.startsWith('game/vendor/') && f.endsWith('.js') ? [...text.matchAll(/^import[^'"]*['"](\.[^'"]+)['"]/gm), ...text.matchAll(/\b(?:import|new URL)\(\s*['"](\.[^'"]+)['"]/g)] : [];
    for (const [, ref] of refs) {
      if (/^(#|[a-z]+:|\/\/)/i.test(ref)) continue;
      let target = normalize(join(dirname(f), ref.split(/[?#]/)[0])).replaceAll('\\', '/');
      if (!target || target === '.' || target.endsWith('/')) target = (target === '.' ? '' : target) + 'index.html';
      checked++; assert.ok(has.has(target), f + ' → ' + ref);
    }
    if (f.endsWith('.html')) assert.doesNotMatch(text, /<(?:script|link)\b[^>]*https?:\/\//, f + ' must not load code or styles from another site');
  }
  assert.ok(checked > 150, 'references checked: ' + checked);
  // The compiler asks for its .wasm and .tar by name; the page fetches the .gz of each.
  for (const f of CLANG_FILES) assert.ok(has.has('game/vendor/clang/' + f), 'compiler file: ' + f);
  for (const f of ['llvm.core.wasm', 'llvm.core2.wasm', 'llvm.core3.wasm', 'llvm.core4.wasm', 'llvm-resources.tar']) assert.ok(CLANG_FILES.includes(f + '.gz'), f + ' is published gzip-compressed');
  assert.deepEqual(files.filter(f => f.startsWith('game/') && /(^|\/)(tests?|node_modules)\/|\.mjs$/.test(f)), [], 'game ships no tests or tooling');
  assert.match(readFileSync(join(site, 'game/phase0.html'), 'utf8'), /<meta name="robots" content="noindex">[\s\S]*測試中/, 'the test page is labelled and not indexed');
  for (const f of files.filter(f => f.endsWith('.html') && !f.startsWith('game/'))) assert.doesNotMatch(readFileSync(join(site, f), 'utf8'), /game\/phase0|phase0\.html/, f + ' must not link to the test page');
  // The burst prototype ships with the game folder but stays unlisted: labelled, not indexed, linked from nowhere.
  for (const f of ['index.html', 'main.js', 'round.js', 'level.js', 'pilot.js', 'render.js', 'audio.js']) assert.ok(has.has('game/burst/' + f), 'burst prototype file: ' + f);
  assert.match(readFileSync(join(site, 'game/burst/index.html'), 'utf8'), /<meta name="robots" content="noindex">[\s\S]*原型/, 'the prototype is labelled and not indexed');
  for (const f of files.filter(f => f.endsWith('.html') && !f.startsWith('game/burst/'))) assert.doesNotMatch(readFileSync(join(site, f), 'utf8'), /game\/burst|burst\//, f + ' must not link to the prototype');
  assert.ok(has.has('vendor/clang-licenses/README.txt') && files.filter(f => f.startsWith('vendor/clang-licenses/')).length >= 14, 'third-party licences ship with the compiler');
  const published = readFileSync('scripts/check-published-head.sh', 'utf8').match(/for asset in ([\s\S]*?); do/)[1].split(/[\s\\]+/).filter(Boolean);
  for (const f of published) assert.ok(has.has(f), 'post-deploy check expects ' + f);
  console.log('PASS site package: ' + files.length + ' files, ' + checked + ' local references');
} finally { rmSync(dir, {recursive: true, force: true}); }
