import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

/**
 * Serves the built web app (`apps/web/dist`) from the same port as the API, so one container is the whole product.
 * Unknown paths fall back to index.html (client-side routes), except under /api and /ws, which stay real 404s.
 * Does nothing when the folder does not exist (development uses Vite instead).
 */
export function registerWeb(app: FastifyInstance, webDir: string): boolean {
  const root = resolve(webDir);
  if (!existsSync(join(root, 'index.html'))) return false;

  const send = (reply: import('fastify').FastifyReply, file: string) => {
    const hashed = file.includes(`${sep}assets${sep}`); // Vite fingerprints everything under assets/
    return reply
      .header('content-type', TYPES[extname(file)] ?? 'application/octet-stream')
      .header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache')
      .send(createReadStream(file));
  };

  app.setNotFoundHandler((req, reply) => {
    let path: string;
    try {
      path = decodeURIComponent((req.raw.url ?? '/').split('?')[0]!);
    } catch {
      return reply.code(400).send({ error: 'bad-url' }); // e.g. /%E0
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply.code(404).send({ error: 'not-found' });
    if (path.startsWith('/api/') || path === '/ws') return reply.code(404).send({ error: 'not-found' });
    const file = normalize(join(root, path));
    // never serve anything outside the web folder, however the path is spelled
    if (file === root || file.startsWith(root + sep)) {
      try {
        if (statSync(file).isFile()) return send(reply, file);
      } catch {
        /* not a file: fall through */
      }
    }
    // a missing asset is a 404, not the app shell (otherwise a stale tab gets HTML where it expects JavaScript)
    if (extname(path)) return reply.code(404).send({ error: 'not-found' });
    return send(reply, join(root, 'index.html'));
  });
  return true;
}
