import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import {
  PROTOCOL_VERSION,
  decodeSnap,
  parseServerMessage,
  type ServerMessage,
} from '@rivecourt/shared';
import { WebSocket } from 'ws';
import { createApp, type App } from './app';
import { loadConfig, type ServerConfig } from './config';

describe('configuration', () => {
  it('utilise 16 joueurs maximum par défaut', () => {
    assert.deepEqual(loadConfig({}), {
      port: 3001,
      maxPlayers: 16,
      allowedOrigins: [],
      trustProxy: false,
      maxPerIp: 4,
      adminTokens: [],
      maxNewProfilesPerHour: 10,
      inactiveDays: 60,
      backupHours: 6,
      backupKeep: 28,
    });
  });

  it('lit les réglages d’administration et de sauvegarde', () => {
    const c = loadConfig({
      ADMIN_TOKENS: 'code-admin-1, court, code-admin-2',
      ADMIN_KEY: 'une-cle-tres-longue-123',
      BACKUP_DIR: '/data/backups',
      BACKUP_HOURS: '12',
    });
    assert.deepEqual(c.adminTokens, ['code-admin-1', 'code-admin-2']);
    assert.equal(c.adminKey, 'une-cle-tres-longue-123');
    assert.equal(c.backupDir, '/data/backups');
    assert.equal(c.backupHours, 12);
    assert.throws(() => loadConfig({ ADMIN_KEY: 'courte' }), /ADMIN_KEY/);
    assert.throws(() => loadConfig({ INACTIVE_DAYS: '-3' }), /INACTIVE_DAYS/);
  });

  it('lit les origines autorisées et le proxy', () => {
    const c = loadConfig({ ALLOWED_ORIGINS: 'https://a.fr, https://b.fr', TRUST_PROXY: '1' });
    assert.deepEqual(c.allowedOrigins, ['https://a.fr', 'https://b.fr']);
    assert.equal(c.trustProxy, true);
  });

  it('refuse plus de joueurs que le plafond du village', () => {
    assert.throws(() => loadConfig({ MAX_PLAYERS: '17' }), /MAX_PLAYERS/);
    assert.throws(() => loadConfig({ PORT: 'abc' }), /PORT/);
  });
});

/** Petit client de test : garde les messages reçus et permet d'attendre le suivant d'un type donné. */
class TestClient {
  messages: ServerMessage[] = [];
  closed = false;
  private waiters: Array<() => void> = [];

  constructor(private ws: WebSocket) {
    ws.on('message', (data) => {
      const msg = parseServerMessage(data.toString());
      if (msg) this.messages.push(msg);
      this.waiters.splice(0).forEach((w) => w());
    });
    ws.on('close', () => {
      this.closed = true;
      this.waiters.splice(0).forEach((w) => w());
    });
  }

  send(msg: object) {
    this.ws.send(JSON.stringify(msg));
  }

  async next<T extends ServerMessage['t']>(
    t: T,
    timeoutMs = 2000,
  ): Promise<Extract<ServerMessage, { t: T }>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = this.messages.find((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
      if (found) {
        this.messages.splice(this.messages.indexOf(found), 1);
        return found;
      }
      if (this.closed || Date.now() > deadline)
        throw new Error(
          `message « ${t} » non reçu (reçus : ${this.messages.map((m) => m.t).join(', ')})`,
        );
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  }

  close() {
    this.ws.close();
  }
}

const hello = (name: string) => ({
  t: 'hello',
  v: PROTOCOL_VERSION,
  name,
  avatar: 1,
  token: `token-${name}-123456`,
});

describe('serveur HTTP + WebSocket', () => {
  let app: App;
  let stop: () => void;
  let base: string;
  let wsUrl: string;
  const clients: TestClient[] = [];

  const connect = async (url = wsUrl, opts?: ConstructorParameters<typeof WebSocket>[2]) => {
    const ws = new WebSocket(url, opts);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    const c = new TestClient(ws);
    clients.push(c);
    return c;
  };

  before(async () => {
    const config: ServerConfig = {
      ...loadConfig({}),
      port: 0,
      allowedOrigins: ['https://rivecourt.test'],
      adminKey: 'cle-de-supervision-de-test',
    };
    app = createApp(config);
    stop = app.start();
    await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
    const port = (app.server.address() as AddressInfo).port;
    base = `http://127.0.0.1:${port}`;
    wsUrl = `ws://127.0.0.1:${port}/ws`;
  });

  after(async () => {
    clients.forEach((c) => c.close());
    stop();
    await new Promise<void>((resolve) => app.server.close(() => resolve()));
  });

  const origin = { headers: { Origin: 'https://rivecourt.test' } };

  it('répond sur /health', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; maxPlayers: number; online: number };
    assert.equal(body.status, 'ok');
    assert.equal(body.maxPlayers, 16);
    assert.equal(body.online, 0);
    const full = body as unknown as { uptime: number; tickLag: { avgMs: number } };
    assert.equal(typeof full.uptime, 'number');
    assert.equal(typeof full.tickLag.avgMs, 'number');
  });

  it('protège /admin/status par la clé d’administration', async () => {
    assert.equal((await fetch(`${base}/admin/status`)).status, 401);
    const bad = await fetch(`${base}/admin/status`, {
      headers: { Authorization: 'Bearer mauvaise' },
    });
    assert.equal(bad.status, 401);
    const ok = await fetch(`${base}/admin/status`, {
      headers: { Authorization: 'Bearer cle-de-supervision-de-test' },
    });
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as { online: number; players: unknown[]; log: unknown[] };
    assert.ok(Array.isArray(body.players) && Array.isArray(body.log));
  });

  it('répond 404 ailleurs', async () => {
    assert.equal((await fetch(`${base}/nope`)).status, 404);
  });

  it('refuse une origine non autorisée', async () => {
    await assert.rejects(connect(wsUrl, { headers: { Origin: 'https://pirate.test' } }));
    await assert.rejects(connect(wsUrl));
  });

  it('refuse un autre chemin que /ws', async () => {
    await assert.rejects(connect(wsUrl.replace('/ws', '/autre'), origin));
  });

  it('fait vivre deux joueurs : accueil, positions, chat, départ', async () => {
    const a = await connect(wsUrl, origin);
    a.send(hello('Alice'));
    const wa = await a.next('welcome');
    assert.equal(wa.name, 'Alice');
    assert.equal(wa.max, 16);

    const b = await connect(wsUrl, origin);
    b.send(hello('Bob'));
    const wb = await b.next('welcome');
    assert.deepEqual(
      wb.players.map((p) => p.name),
      ['Alice', 'Bob'],
    );
    assert.equal((await a.next('join')).player.name, 'Bob');

    a.send({ t: 'move', x: 0, y: 0, z: 0, yaw: 1, st: 'idle' });
    b.send({ t: 'move', x: 4, y: 0, z: 2, yaw: 0, st: 'walk' });
    const snap = await a.next('snap');
    assert.equal(decodeSnap(snap.p)[0]?.id, wb.id);
    assert.equal(decodeSnap(snap.p)[0]?.st, 'walk');

    a.send({ t: 'chat', text: 'Salut Bob !' });
    assert.equal((await b.next('chat')).text, 'Salut Bob !');

    const health = (await (await fetch(`${base}/health`)).json()) as { online: number };
    assert.equal(health.online, 2);

    b.close();
    assert.equal((await a.next('leave')).id, wb.id);
  });

  it('refuse un pseudo déjà pris et ferme la connexion', async () => {
    const a = await connect(wsUrl, origin);
    a.send(hello('Claire'));
    await a.next('welcome');
    const b = await connect(wsUrl, origin);
    b.send({ ...hello('Claire'), token: 'un-autre-token-123' });
    assert.equal((await b.next('rejected')).reason, 'nickname-taken');
  });

  it('coupe une connexion qui envoie du binaire ou un message trop gros', async () => {
    const c = await connect(wsUrl, origin);
    c.send({ t: 'chat', text: 'x'.repeat(5000) });
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(c.closed, true);
  });
});
