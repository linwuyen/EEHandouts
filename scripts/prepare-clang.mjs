#!/usr/bin/env node
/* 只在建置或本機測試時執行：下載固定版本的 @yowasp/clang，核對整個壓縮檔的
 * npm SHA-512，再把瀏覽器需要的檔案放到 game/vendor/clang/（不提交到 Git）。
 * .wasm 與 .tar 以 gzip 存成 .gz：GitHub Pages 不一定會壓縮它們，
 * 所以由頁面自己用 DecompressionStream 解開，傳輸量約 27 MB 而不是 104 MB。
 * 做法比照 scripts/prepare-pdfjs.sh。用法：node scripts/prepare-clang.mjs */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync, gzipSync} from 'node:zlib';

export const CLANG_VERSION = '22.0.0-git20695-13';
const EXPECTED_SHA512_B64 = 'nNIUdoQKrttdSEvO7gpkgczB1fhRtiWEqxYNJHloD9EBf0HBu1bvcYnkTYTmUacXDItRGTFWnogWKnfSe+04Cg==';
const PACKAGE_FILES = ['bundle.js', 'llvm-resources.tar', 'llvm.core.wasm', 'llvm.core2.wasm', 'llvm.core3.wasm', 'llvm.core4.wasm'];
const stored = f => /\.(wasm|tar)$/.test(f) ? f + '.gz' : f;
/* 發布包裡 game/vendor/clang/ 應有的檔案。 */
export const CLANG_FILES = [...PACKAGE_FILES.map(stored), 'VERSION'];
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CLANG_DIR = join(ROOT, 'game', 'vendor', 'clang');

export function clangReady() {
  return CLANG_FILES.every(f => existsSync(join(CLANG_DIR, f))) && readFileSync(join(CLANG_DIR, 'VERSION'), 'utf8').trim() === CLANG_VERSION;
}

export function prepareClang() {
  if (clangReady()) return false;
  const staging = mkdtempSync(join(tmpdir(), 'eehandouts-clang-'));
  try {
    // npm 會沿用使用者的代理與憑證設定；完整性仍由下面自行核對。
    execFileSync('npm', ['pack', '@yowasp/clang@' + CLANG_VERSION, '--pack-destination', staging, '--silent'],
      {stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32'});
    const tgz = readFileSync(join(staging, 'yowasp-clang-' + CLANG_VERSION + '.tgz'));
    const actual = createHash('sha512').update(tgz).digest('base64');
    if (actual !== EXPECTED_SHA512_B64) throw new Error('@yowasp/clang ' + CLANG_VERSION + ' integrity mismatch; refusing to use unverified code');
    const tar = gunzipSync(tgz), found = new Map();
    for (let at = 0; at + 512 <= tar.length;) {
      const name = tar.subarray(at, at + 100).toString('utf8').replace(/\0.*$/s, '');
      if (!name) break;
      const size = parseInt(tar.subarray(at + 124, at + 136).toString('ascii').replace(/[\0 ]/g, ''), 8) || 0;
      const short = name.replace(/^package\/gen\//, '');
      if (name.startsWith('package/gen/') && PACKAGE_FILES.includes(short)) found.set(short, tar.subarray(at + 512, at + 512 + size));
      at += 512 + Math.ceil(size / 512) * 512;
    }
    for (const f of PACKAGE_FILES) if (!found.has(f)) throw new Error('Missing ' + f + ' in the @yowasp/clang package');
    rmSync(CLANG_DIR, {recursive: true, force: true});
    mkdirSync(CLANG_DIR, {recursive: true});
    for (const [f, data] of found) writeFileSync(join(CLANG_DIR, stored(f)), stored(f) === f ? data : gzipSync(data, {level: 9}));
    writeFileSync(join(CLANG_DIR, 'VERSION'), CLANG_VERSION + '\n');
    return true;
  } finally { rmSync(staging, {recursive: true, force: true}); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(prepareClang() ? 'Verified and staged @yowasp/clang ' + CLANG_VERSION + ' in game/vendor/clang' : '@yowasp/clang ' + CLANG_VERSION + ' is already staged');
}
