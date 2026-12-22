/* Every tests/*.mjs must run in `npm test`, in the right suite.
 * test:ci must not need a browser; test:browser holds every Playwright suite. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {existsSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {discover, runParallel, CROSS_BROWSER_ONLY} from '../scripts/run-tests.mjs';

const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts;
const {node, browser} = discover();
const listed = s => new Set([...scripts[s].matchAll(/tests\/([\w.-]+\.mjs)/g)].map(m => m[1]));
const ci = listed('test:ci'), br = listed('test:browser');
assert.deepEqual(node.filter(f => !ci.has(f)), [], 'Node tests missing from test:ci');
assert.deepEqual(browser.filter(f => !br.has(f)), [], 'Playwright tests missing from test:browser');
assert.deepEqual([...ci].filter(f => !node.includes(f)), [], 'test:ci lists a missing or browser test');
assert.deepEqual([...br].filter(f => !browser.includes(f)), [], 'test:browser lists a missing or Node-only test');
CROSS_BROWSER_ONLY.forEach(f => {
  assert.ok(existsSync('tests/' + f), 'cross-browser-only file exists: ' + f);
  assert.ok(scripts['test:cross-browser'].includes('tests/' + f), f + ' must stay in test:cross-browser');
});
assert.match(scripts.test, /test:ci.*test:browser/, 'npm test runs both suites');
assert.match(scripts['test:browser'], /^node scripts\/run-tests\.mjs --jobs=\d+( tests\/[\w.-]+\.mjs)+$/, 'browser suites run through the parallel runner');
assert.equal(br.size, scripts['test:browser'].match(/ tests\//g).length, 'no browser suite is listed twice');

// The parallel runner must run every file, report each failure and exit non-zero.
const dir = mkdtempSync(join(tmpdir(), 'eehandouts-runner-'));
try {
  const file = (name, body) => { const p = join(dir, name); writeFileSync(p, body); return p; };
  const files = [file('fail.mjs', 'console.error("why");process.exit(3)'), file('killed.mjs', 'process.kill(process.pid,"SIGKILL")'), file('ok.mjs', 'console.log("fine")'), join(dir, 'missing.mjs')];
  let out = '';
  const failed = await runParallel(files, 2, s => { out += s; });
  assert.deepEqual(failed.sort(), [files[0], files[1], files[3]].sort());
  assert.match(out, /why/); assert.match(out, /fine/);
} finally { rmSync(dir, {recursive: true, force: true}); }
const cli = (...a) => spawnSync(process.execPath, ['scripts/run-tests.mjs', ...a], {encoding: 'utf8'}).status;
assert.equal(cli('--jobs=2', 'tests/no-such-file.mjs'), 1, 'a failing file fails the command');
for (const bad of [['--jobs=0', 'tests/smoke.mjs'], ['--jobs=2'], ['--jobs', 'tests/smoke.mjs']]) assert.equal(cli(...bad), 2, 'usage error: ' + bad);
console.log('PASS test inventory:', JSON.stringify({node: node.length, browser: browser.length}));
