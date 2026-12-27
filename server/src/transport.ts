import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { encode } from '@rivecourt/shared';
import { WebSocket, WebSocketServer } from 'ws';
import type { ServerConfig } from './config';
import type { Hub } from './hub';

const HEARTBEAT_MS = 15_000;
/** une connexion qui n'a pas envoyé son « hello » dans ce délai est coupée */
const HELLO_TIMEOUT_MS = 10_000;
const MAX_MESSAGE_BYTES = 2048;

export const WS_PATH = '/ws';

/** Adresse du client (derrière nginx : premier élément de X-Forwarded-For). */
export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? 'inconnue';
}

/** Branche le WebSocket (`/ws`) sur le serveur HTTP et relie chaque connexion au Hub. */
export function attachWebSocket(
  server: Server,
  hub: Hub,
  config: ServerConfig,
  log: (line: string) => void = () => undefined,
) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const perIp = new Map<string, number>();

  const deny = (socket: Duplex, status: string) => {
    socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  };

  server.on('upgrade', (req, socket, head) => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== WS_PATH) return deny(socket, '404 Not Found');
    const origin = req.headers.origin;
    if (config.allowedOrigins.length && (!origin || !config.allowedOrigins.includes(origin))) {
      log(`origine refusée : ${origin ?? 'aucune'}`);
      return deny(socket, '403 Forbidden');
    }
    const ip = clientIp(req, config.trustProxy);
    if ((perIp.get(ip) ?? 0) >= config.maxPerIp) {
      log(`trop de connexions depuis ${ip}`);
      return deny(socket, '429 Too Many Requests');
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
      wss.emit('connection', ws, req, ip);
    });
  });

  wss.on('connection', (ws: WebSocket, _req: IncomingMessage, ip: string) => {
    let alive = true;
    ws.on('pong', () => (alive = true));
    const handle = hub.connect(
      {
        send: (msg) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(encode(msg));
        },
        close: () => {
          // laisse partir le dernier message (« rejected ») avant de fermer
          setTimeout(() => ws.close(1000), 50);
        },
      },
      { ip },
    );
    const helloTimer = setTimeout(() => ws.close(4000, 'hello attendu'), HELLO_TIMEOUT_MS);
    ws.on('message', (data, isBinary) => {
      if (isBinary) return ws.close(1003, 'binaire non supporté');
      clearTimeout(helloTimer);
      handle.receive(data.toString('utf8'));
    });
    ws.on('close', () => {
      clearTimeout(helloTimer);
      const n = (perIp.get(ip) ?? 1) - 1;
      if (n <= 0) perIp.delete(ip);
      else perIp.set(ip, n);
      handle.close();
    });
    ws.on('error', () => ws.terminate());
    const beat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, HEARTBEAT_MS);
    ws.on('close', () => clearInterval(beat));
  });

  return {
    wss,
    close: () => {
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}
