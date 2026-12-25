#!/usr/bin/env node
/* Check one chapter while writing it:
 *   node scripts/check-chapter.mjs <volume-config.js> <chapter-data.js> <dir with labs.js and exercises.js>
 * e.g. node scripts/check-chapter.mjs digital-data.js digital-loop-data.js digital/loop */
import {checkChapterFiles} from '../tests/helpers/chapter-contract.mjs';

const [config, data, dir] = process.argv.slice(2);
if (!config || !data || !dir) { console.error('usage: node scripts/check-chapter.mjs <volume-config.js> <chapter-data.js> <dir>'); process.exit(2); }
// A volume config may list chapter files that do not exist yet; only the one named here is loaded.
const r = await checkChapterFiles({config, data, dir});
console.log(`PASS ${r.chapter.id}: ${r.lessons} lessons, ${r.formulas} formulas, ${r.labs} labs, ${r.exercises} exercises`);
