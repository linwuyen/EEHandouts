/* Runs the node:test suites of the 下冊 volume (lower/tests/*.test.mjs):
 * the teaching models behind its labs, hand-checked exercise answers, and a sweep of every lab. */
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd = fileURLToPath(new URL('../lower/', import.meta.url));
const files = readdirSync(cwd + 'tests').filter(f => /^[a-z0-9-]+\.test\.mjs$/.test(f)).sort().map(f => 'tests/' + f);
if (files.length < 6) throw Error('Expected one model test file per chapter (6), found ' + files.length);
const r = spawnSync(process.execPath, ['--test', ...files], {cwd, stdio: 'inherit'});
if (r.error) throw r.error;
if (r.status === 0) console.log('PASS lower model suites:', files.length, 'files');
process.exit(r.status ?? 1);
