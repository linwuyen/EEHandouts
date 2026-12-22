#!/usr/bin/env node
/*
 * Auto-discovering test runner: finds tests/*.mjs instead of a hand-maintained list.
 *
 *   node scripts/run-tests.mjs ci        # Node-only contracts + workbench node:test suites
 *   node scripts/run-tests.mjs browser   # Playwright suites (needs the static server)
 *   node scripts/run-tests.mjs all       # both, Node first
 *   node scripts/run-tests.mjs --list    # print the discovered classification
 *   node scripts/run-tests.mjs ci adc    # only files whose name contains "adc"
 *   node scripts/run-tests.mjs --jobs=3 tests/a.mjs tests/b.mjs   # exactly these files, 3 at a time
 *
 * Parallel runs start files in the given order (longest first is fastest) and print
 * each file's output as one block when it finishes. Every file runs even after a failure.
 *
 * A file is a browser suite when it imports from 'playwright'. tests/release-guard.mjs
 * always runs first. `npm test` keeps the explicit lists that release-guard.mjs
 * audits; tests/test-inventory.mjs fails if a new test file is missing from them.
 */
import {readdirSync, readFileSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';

const IMPORTS_PLAYWRIGHT = /from\s+['"]playwright['"]/;
// Needs Firefox and WebKit; run explicitly with `npm run test:cross-browser`.
export const CROSS_BROWSER_ONLY = ['cross-browser.mjs'];
export function discover(dir = 'tests') {
  const files = readdirSync(dir).filter(f => f.endsWith('.mjs') && !CROSS_BROWSER_ONLY.includes(f)).sort();
  const browser = [], node = [];
  for (const f of files) (IMPORTS_PLAYWRIGHT.test(readFileSync(dir + '/' + f, 'utf8')) ? browser : node).push(f);
  const first = node.indexOf('release-guard.mjs');
  if (first > 0) node.unshift(...node.splice(first, 1));
  return {node, browser};
}

/** Run files `jobs` at a time; resolves to the files that did not exit with 0. */
export async function runParallel(files, jobs, write = s => process.stdout.write(s)) {
  const queue = [...files], failed = [];
  const runOne = file => new Promise(resolve => {
    const start = Date.now(), chunks = [];
    const child = spawn(process.execPath, [file], {stdio: ['ignore', 'pipe', 'pipe']});
    child.stdout.on('data', c => chunks.push(c));
    child.stderr.on('data', c => chunks.push(c));
    child.on('error', err => chunks.push(Buffer.from(String(err))));
    child.on('close', code => {
      if (code !== 0) failed.push(file);
      write('\n▶ ' + file + ' — ' + (code === 0 ? 'passed' : 'FAILED') + ' in ' + Math.round((Date.now() - start) / 1000) + ' s\n' + Buffer.concat(chunks));
      resolve();
    });
  });
  await Promise.all(Array.from({length: Math.min(jobs, files.length)}, async () => {
    while (queue.length) await runOne(queue.shift());
  }));
  return failed;
}
// Sets exitCode instead of calling process.exit() so piped output is fully written.
function report(total, failed) {
  console.log('\n' + (total - failed.length) + '/' + total + ' test files passed');
  if (failed.length) { console.error('Failed:\n  ' + failed.join('\n  ')); process.exitCode = 1; }
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const args = process.argv.slice(2);
  const {node, browser} = discover();
  if (args.includes('--list')) {
    console.log('Node (' + node.length + '):\n  ' + node.join('\n  '));
    console.log('Browser (' + browser.length + '):\n  ' + browser.join('\n  '));
    process.exit(0);
  }
  if (args.some(a => a.startsWith('--jobs'))) {
    const jobs = Number(args[0].slice('--jobs='.length)), files = args.slice(1);
    if (!/^--jobs=[1-9]\d*$/.test(args[0]) || !files.length || files.some(f => !/^tests\/[\w.-]+\.mjs$/.test(f))) {
      console.error('usage: run-tests.mjs --jobs=N tests/<file>.mjs ...'); process.exit(2);
    }
    report(files.length, await runParallel(files, jobs));
  } else runSuites(args);
}

function runSuites(args) {
  const {node, browser} = discover();
  const mode = args[0] || 'all', filter = args[1] || '';
  if (!['ci', 'browser', 'all'].includes(mode)) { console.error('mode must be ci, browser or all'); process.exit(2); }
  const pick = list => list.filter(f => f.includes(filter)).map(f => 'tests/' + f);
  // workbench/tests/*.test.mjs run through the existing node:test wrapper.
  const workbench = mode !== 'browser' && 'test-workbench.mjs'.includes(filter) ? ['scripts/test-workbench.mjs'] : [];
  const files = (mode === 'browser' ? [] : pick(node).concat(workbench)).concat(mode === 'ci' ? [] : pick(browser));
  const failed = [];
  for (const f of files) {
    console.log('\n▶ ' + f);
    const r = spawnSync(process.execPath, [f], {stdio: 'inherit'});
    if (r.status !== 0) failed.push(f);
  }
  report(files.length, failed);
}
