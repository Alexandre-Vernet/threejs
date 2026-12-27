import { createServer, type Server } from 'node:http';
import { PROTOCOL_VERSION } from '@rivecourt/shared';
import type { ServerConfig } from './config';

/** Serveur HTTP : pour l'instant seulement une sonde de santé. Le WebSocket arrive en phase 1. */
export function createApp(config: ServerConfig): Server {
  return createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ status: 'ok', protocol: PROTOCOL_VERSION, maxPlayers: config.maxPlayers }),
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Introuvable');
  });
}
