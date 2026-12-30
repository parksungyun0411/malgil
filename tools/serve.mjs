// 로컬 확인용 정적 서버. GitHub Pages 처럼 하위 경로(/malgil/)에서 연다. 실행: npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = '/malgil/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };

export function serve(port = 0) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/' || path === BASE.slice(0, -1)) return res.writeHead(302, { location: BASE }).end();
    const rel = normalize(path.slice(BASE.length) || 'index.html');
    if (!path.startsWith(BASE) || rel.startsWith('..')) return res.writeHead(404).end();
    try {
      const body = await readFile(join(ROOT, rel));
      res.writeHead(200, { 'content-type': `${TYPES[extname(rel)] ?? 'application/octet-stream'}; charset=utf-8` }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}${BASE}` })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serve(Number(process.env.PORT ?? 8130));
  console.log(url);
}
