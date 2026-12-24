/* One HTML-escaping helper for the whole site: escape-html.js.
 * A private copy once dropped the apostrophe from its table and nothing noticed. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

await import('../escape-html.js');
const esc = globalThis.EE_ESC;
assert.equal(esc(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
assert.equal(esc("it's"), 'it&#39;s', 'apostrophes are escaped, never dropped');
assert.equal(esc(null), ''); assert.equal(esc(undefined), '');
assert.equal(esc(0), '0'); assert.equal(esc(false), 'false'); assert.equal(esc(12.5), '12.5');
assert.equal(esc('電感 ΔI ≤ 0.3 A'), '電感 ΔI ≤ 0.3 A', 'other text is untouched');
assert.doesNotMatch(esc('&<>"\''), /undefined|[<>"']/);

/* workbench/ is imported from another repository and locked by hash (scripts/circuit-buck-source-lock.json);
 * its files keep their own helpers. vendor/ is third-party. */
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {encoding: 'utf8'}).split('\n')
  .filter(f => /\.(js|mjs|html)$/.test(f) && !/^(workbench|vendor|tests|scripts|node_modules|_site|guides)\//.test(f) && !f.startsWith('game/vendor/'));
assert.ok(files.length > 40, 'site scripts found: ' + files.length);
const users = [];
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  if (f !== 'escape-html.js') {
    assert.doesNotMatch(text, /&(?:amp|quot|#39);['"`]/, f + ' has its own escaping table: use EE_ESC from escape-html.js');
    assert.doesNotMatch(text, /replace\(\/\[[^\]]*[&<>][^\]]*\]\/g/, f + ' escapes HTML itself: use EE_ESC from escape-html.js');
  }
  if (/\bEE_ESC\b/.test(text) && f !== 'escape-html.js') users.push(f);
}
assert.ok(users.length >= 9, 'scripts using the shared helper: ' + users.join(', '));

// A page that runs one of those scripts loads the helper first.
const pages = files.filter(f => f.endsWith('.html'));
let checked = 0;
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="\.\/([^"]+)"/g)].map(m => m[1]);
  const first = scripts.findIndex(s => users.includes(s));
  if (first < 0) continue;
  const helper = scripts.indexOf('escape-html.js');
  assert.ok(helper >= 0 && helper < first, page + ' must load escape-html.js before ' + scripts[first]);
  checked++;
}
assert.ok(checked >= 4, 'pages checked: ' + checked);
console.log('PASS escape contracts: ' + users.length + ' scripts share one helper, ' + checked + ' pages load it first');
