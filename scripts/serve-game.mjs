#!/usr/bin/env node
/* 階段 0 的本機測試伺服器：只提供 game/ 底下的檔案，讓同一個 Wi-Fi 的手機開測試頁。
 * 用法：node scripts/serve-game.mjs [埠號]      （預設 8377；設 HOST=127.0.0.1 只給本機用） */
import {createReadStream, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {networkInterfaces} from 'node:os';
import {dirname, extname, join, normalize, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'game');
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.tar': 'application/x-tar', '.h': 'text/plain; charset=utf-8', '.json': 'application/json'};

export function startServer(port = 8377, host = '0.0.0.0') {
  const server = createServer((req, res) => {
    const fail = code => { res.writeHead(code, {'content-type': 'text/plain'}); res.end(String(code)); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return fail(400); }
    if (path === '/') { res.writeHead(302, {location: '/game/phase0.html'}); return res.end(); }
    if (!path.startsWith('/game/')) return fail(404);
    const file = normalize(join(ROOT, path.slice('/game/'.length)));
    if (!file.startsWith(ROOT + sep)) return fail(404);
    let info;
    try { info = statSync(file); } catch { return fail(404); }
    if (!info.isFile() || !TYPES[extname(file)]) return fail(404);
    const vendored = file.startsWith(join(ROOT, 'vendor') + sep), etag = '"' + info.size + '-' + Math.floor(info.mtimeMs) + '"';
    const headers = {'content-type': TYPES[extname(file)], 'content-length': info.size, etag,
      // 編譯器是固定版本，讓瀏覽器長期快取；其餘檔案每次都重新確認。
      'cache-control': vendored ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff'};
    if (req.headers['if-none-match'] === etag) { delete headers['content-length']; res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(port, host, () => resolve(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.argv[2] || 8377), host = process.env.HOST || '0.0.0.0';
  await startServer(port, host);
  console.log('電腦本機： http://127.0.0.1:' + port + '/game/phase0.html');
  if (host === '0.0.0.0') for (const list of Object.values(networkInterfaces())) for (const a of list || []) {
    if (a.family === 'IPv4' && !a.internal) console.log('手機（同一個 Wi-Fi）： http://' + a.address + ':' + port + '/game/phase0.html');
  }
  console.log('按 Ctrl+C 結束。');
}
