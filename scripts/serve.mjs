// خادم ثابت بسيط لمعاينة نسخة الإنتاج (out/).
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'out');
const port = Number(process.argv[3] ?? process.env.PORT ?? 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

function resolveFile(pathname) {
  const decoded = decodeURIComponent(pathname.split('?')[0]);
  const safe = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  let target = join(root, safe);
  if (!target.startsWith(root)) return null;
  if (existsSync(target) && statSync(target).isDirectory()) {
    target = join(target, 'index.html');
  }
  if (existsSync(target) && statSync(target).isFile()) return target;
  if (!extname(target)) {
    const html = `${target}.html`;
    if (existsSync(html)) return html;
    const index = join(target, 'index.html');
    if (existsSync(index)) return index;
  }
  return null;
}

const server = createServer((req, res) => {
  const pathname = req.url ?? '/';
  let file = resolveFile(pathname);
  if (!file) {
    const notFound = join(root, '404.html');
    res.statusCode = 404;
    if (existsSync(notFound)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      createReadStream(notFound).pipe(res);
    } else {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('404');
    }
    return;
  }
  const ext = extname(file);
  res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
  if (ext === '.html' || file.endsWith('sw.js') || ext === '.webmanifest') {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (file.includes(`${root}${join('/', '_next', 'static')}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=3600');
  }
  createReadStream(file).pipe(res);
});

server.listen(port, '0.0.0.0', () => {
  console.log(`YAWMI static preview: http://localhost:${port} (root: ${root})`);
});
