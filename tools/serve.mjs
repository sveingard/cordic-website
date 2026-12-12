#!/usr/bin/env node
/* Local preview of public/ that behaves like Cloudflare Pages for this site:
 * /why-cordic serves why-cordic.html, unknown paths get 404.html. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const PORT = Number(process.env.PORT || 8788);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain' };

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const tries = url.endsWith('/') ? [url + 'index.html'] : [url, url + '.html', url + '/index.html'];
  for (const t of tries) {
    const f = path.join(OUT, path.normalize(t));
    if (f.startsWith(OUT) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      return fs.createReadStream(f).pipe(res);
    }
  }
  res.writeHead(404, { 'Content-Type': TYPES['.html'] });
  fs.createReadStream(path.join(OUT, '404.html')).pipe(res);
}).listen(PORT, () => console.log(`Preview: http://localhost:${PORT}`));
