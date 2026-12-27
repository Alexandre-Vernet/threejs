import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { PROTOCOL_VERSION, POSITION_RATE_HZ } from '@rivecourt/shared';
import type { ServerConfig } from './config';
import { Hub } from './hub';
import { runBackup } from './backup';
import { hashToken, openStore } from './store';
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
  const store = openStore(config.dbPath);
  const hub = new Hub({
    maxPlayers: config.maxPlayers,
    log,
    store,
    maxNewProfilesPerHour: config.maxNewProfilesPerHour,
    adminHashes: config.adminTokens.map(hashToken),
  });
  /** retard de la boucle des positions (ms) : moyenne glissante et pire valeur depuis la dernière lecture */
  const lag = { avg: 0, max: 0 };
  let lastBackup: string | null = null;
  const json = (res: import('node:http').ServerResponse, code: number, body: unknown) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const authorized = (req: IncomingMessage) => {
    if (!config.adminKey) return false;
    const got = Buffer.from(String(req.headers['authorization'] ?? ''));
    const want = Buffer.from(`Bearer ${config.adminKey}`);
    return got.length === want.length && timingSafeEqual(got, want);
  };
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      const tickLag = { avgMs: Math.round(lag.avg * 10) / 10, maxMs: Math.round(lag.max) };
      lag.max = 0;
      return json(res, 200, {
        status: 'ok',
        protocol: PROTOCOL_VERSION,
        maxPlayers: config.maxPlayers,
        online: hub.online,
        queued: hub.queued,
        uptime: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
        tickLag,
        lastBackup,
      });
    }
    if (req.method === 'GET' && req.url === '/admin/status') {
      // supervision détaillée (joueurs, adresses, journal de modération) : réservée à la clé d'administration
      if (!authorized(req)) return json(res, 401, { error: 'non autorisé' });
      return json(res, 200, { ...hub.status(), tickLag: lag, lastBackup });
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
      const period = 1000 / POSITION_RATE_HZ;
      let expected = Date.now() + period;
      const tick = setInterval(() => {
        const late = Math.max(0, Date.now() - expected);
        expected = Date.now() + period;
        lag.avg = lag.avg * 0.98 + late * 0.02;
        lag.max = Math.max(lag.max, late);
        hub.tick();
      }, period);
      const time = setInterval(() => hub.syncTime(), 5000);
      const save = setInterval(() => hub.autosave(), 30_000);
      const backup = () => {
        if (!config.backupDir) return;
        try {
          lastBackup = runBackup(store, config.backupDir, config.backupKeep);
          if (lastBackup) log(`💾 sauvegarde : ${lastBackup}`);
        } catch (e) {
          log(`! échec de la sauvegarde : ${String(e)}`);
        }
      };
      const backups = setInterval(backup, config.backupHours * 3_600_000);
      backup();
      // maisons des joueurs absents depuis longtemps : libérées au démarrage puis toutes les 6 heures
      const purge = () => hub.releaseInactiveHomes(config.inactiveDays);
      purge();
      const purges = setInterval(purge, 6 * 3_600_000);
      return () => {
        clearInterval(tick);
        clearInterval(time);
        clearInterval(save);
        clearInterval(backups);
        clearInterval(purges);
        ws.close();
        hub.shutdown();
      };
    },
  };
}
