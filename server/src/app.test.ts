import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import { createApp } from './app';
import { loadConfig } from './config';

describe('configuration', () => {
  it('utilise 16 joueurs maximum par défaut', () => {
    assert.deepEqual(loadConfig({}), { port: 3001, maxPlayers: 16 });
  });

  it('refuse plus de joueurs que le plafond du village', () => {
    assert.throws(() => loadConfig({ MAX_PLAYERS: '17' }), /MAX_PLAYERS/);
    assert.throws(() => loadConfig({ PORT: 'abc' }), /PORT/);
  });
});

describe('serveur HTTP', () => {
  let server: Server;
  let base: string;

  before(async () => {
    server = createApp({ port: 0, maxPlayers: 16 });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('répond sur /health', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; maxPlayers: number };
    assert.equal(body.status, 'ok');
    assert.equal(body.maxPlayers, 16);
  });

  it('répond 404 ailleurs', async () => {
    const res = await fetch(`${base}/nope`);
    assert.equal(res.status, 404);
  });
});
