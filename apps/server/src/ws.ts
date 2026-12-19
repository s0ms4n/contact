import websocket from '@fastify/websocket';
import type { FastifyInstance } from 'fastify';
import { clientMessageSchema, type ServerMessage } from '@contact/shared';
import type { Conn, TableManager } from './tables.js';

const MAX_PAYLOAD = 64 * 1024;
const BURST = 60;
const REFILL_PER_SEC = 40;
const HEARTBEAT_MS = 25_000;

/** `GET /ws` (upgrade). Authenticated by the session cookie; all game traffic goes through here. */
export async function registerWs(app: FastifyInstance, mgr: TableManager) {
  await app.register(websocket, { options: { maxPayload: MAX_PAYLOAD } });

  app.get('/ws', { websocket: true }, (socket, req) => {
    const user = req.user;
    if (!user) {
      socket.close(4401, 'unauthenticated');
      return;
    }
    const conn: Conn = {
      userId: user.id,
      send: (m: ServerMessage) => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m));
      },
    };
    let alive = true;
    socket.on('pong', () => (alive = true));
    const beat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    beat.unref?.();

    // Token bucket: bursts are fine, a sustained flood is not.
    let tokens = BURST;
    let last = Date.now();
    let strikes = 0;

    let queue: Promise<unknown> = Promise.resolve();
    mgr.connect(user, conn);

    socket.on('message', (raw: Buffer) => {
      const now = Date.now();
      tokens = Math.min(BURST, tokens + ((now - last) / 1000) * REFILL_PER_SEC);
      last = now;
      if (tokens < 1) {
        conn.send({ t: 'error', code: 'rate-limited', message: 'Slow down' });
        if (++strikes > 50) socket.close(4429, 'rate limited');
        return;
      }
      tokens -= 1;

      let json: unknown;
      try {
        json = JSON.parse(raw.toString());
      } catch {
        return conn.send({ t: 'error', code: 'bad-json', message: 'Messages must be JSON' });
      }
      const msg = clientMessageSchema.safeParse(json);
      if (!msg.success) {
        const reqId =
          typeof (json as { reqId?: unknown })?.reqId === 'string'
            ? (json as { reqId: string }).reqId
            : undefined;
        return conn.send({
          t: 'error',
          code: 'bad-message',
          message: 'Invalid message',
          reqId,
          issues: msg.error.issues,
        });
      }
      // One message at a time per connection: a client may send `table.deck` then `table.ready` back to back,
      // and the second must see the effect of the first (loading a deck awaits the database).
      queue = queue
        .then(() => mgr.handle(user, msg.data, conn))
        .catch((e) => app.log.error(e, 'ws handler failed'));
    });

    socket.on('close', () => {
      clearInterval(beat);
      mgr.disconnect(user, conn);
    });
    socket.on('error', () => socket.terminate());
  });
}
