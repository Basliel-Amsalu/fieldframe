import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../server/worker.js';
import { localDb } from './local-db.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(root, 'dist');
mkdirSync(join(root, '.data'), { recursive: true });
const db = localDb(join(root, '.data', 'fieldframe.sqlite'));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const assets = {
  async fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    const file = resolve(dist, `.${path}`);
    const target = file.startsWith(dist + '\\') || file.startsWith(dist + '/') ? file : '';
    const final = target && existsSync(target) && statSync(target).isFile() ? target : join(dist, 'index.html');
    if (!existsSync(final)) return new Response('Run npm run build first.', { status: 503 });
    return new Response(readFileSync(final), { headers: { 'Content-Type': mime[extname(final)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' } });
  },
};

const port = Number(process.env.PORT ?? 4188);
createServer(async (incoming, outgoing) => {
  const chunks = [];
  for await (const chunk of incoming) chunks.push(chunk);
  const request = new Request(`http://127.0.0.1:${port}${incoming.url}`, { method: incoming.method, headers: incoming.headers, body: ['GET', 'HEAD'].includes(incoming.method) ? undefined : Buffer.concat(chunks) });
  const response = await worker.fetch(request, { DB: db, ASSETS: assets });
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`Fieldframe local demo: http://127.0.0.1:${port}`));
