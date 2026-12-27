import { createServer, type Server } from 'node:http';
import { PROTOCOL_VERSION, POSITION_RATE_HZ } from '@rivecourt/shared';
import type { ServerConfig } from './config';
import { Hub } from './hub';
import { openStore } from './store';
import { attachWebSocket } from './transport';

export interface App {
  server: Server;
  hub: Hub;
  /** démarre les boucles (positions, horloge) ; renvoie une fonction d'arrêt */
  start(): () => void;
}

/** Serveur du village : sonde de santé HTTP + WebSocket `/ws`. */
export function createApp(
  config: ServerConfig,
  log: (line: string) => void = () => undefined,
): App {
  const hub = new Hub({ maxPlayers: config.maxPlayers, log, store: openStore(config.dbPath) });
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          protocol: PROTOCOL_VERSION,
          maxPlayers: config.maxPlayers,
          online: hub.online,
          queued: hub.queued,
        }),
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Introuvable');
  });
  const ws = attachWebSocket(server, hub, config, log);
  server.on('close', () => ws.close());

  return {
    server,
    hub,
    start() {
      const tick = setInterval(() => hub.tick(), 1000 / POSITION_RATE_HZ);
      const time = setInterval(() => hub.syncTime(), 5000);
      const save = setInterval(() => hub.autosave(), 30_000);
      return () => {
        clearInterval(tick);
        clearInterval(time);
        clearInterval(save);
        ws.close();
        hub.shutdown();
      };
    },
  };
}
