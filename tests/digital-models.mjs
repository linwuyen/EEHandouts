/* Runs the node:test suites of the 數位控制與量測 volume (digital/tests/*.test.mjs):
 * PI closed loop, Bode/poles, polynomial roots, measurement math, exercises and viz logic. */
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd = fileURLToPath(new URL('../digital/', import.meta.url));
const files = readdirSync(cwd + 'tests').filter(f => /^[a-z0-9-]+\.test\.mjs$/.test(f)).sort().map(f => 'tests/' + f);
if (files.length < 7) throw Error('Expected at least 7 digital model test files, found ' + files.length);
const r = spawnSync(process.execPath, ['--test', ...files], {cwd, stdio: 'inherit'});
if (r.error) throw r.error;
if (r.status === 0) console.log('PASS digital model suites:', files.length, 'files');
process.exit(r.status ?? 1);
