import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  PROTOCOL_VERSION,
  encode,
  type ClientMessage,
  type ServerMessage,
} from '@rivecourt/shared';
import { WorldClock } from './clock';
import { Hub, type Connection, type Handle } from './hub';

class FakeConn implements Connection {
  received: ServerMessage[] = [];
  closed = false;
  send(msg: ServerMessage) {
    this.received.push(msg);
  }
  close() {
    this.closed = true;
  }
  of<T extends ServerMessage['t']>(t: T) {
    return this.received.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
  }
  last<T extends ServerMessage['t']>(t: T) {
    return this.of(t).at(-1);
  }
}

interface Client {
  conn: FakeConn;
  handle: Handle;
  send(msg: ClientMessage): void;
}

let now = 0;
let hub: Hub;

const hello = (name: string, token = `token-${name}-0000`, avatar = 0): ClientMessage => ({
  t: 'hello',
  v: PROTOCOL_VERSION,
  name,
  avatar,
  token,
});

function client(): Client {
  const conn = new FakeConn();
  const handle = hub.connect(conn);
  return { conn, handle, send: (m) => handle.receive(encode(m)) };
}

function join(name: string, token?: string): Client {
  const c = client();
  c.send(hello(name, token));
  return c;
}

const move = (x: number, z: number): ClientMessage => ({
  t: 'move',
  x,
  y: 0,
  z,
  yaw: 0,
  st: 'walk',
});

beforeEach(() => {
  now = 1_000_000;
  hub = new Hub(
    { maxPlayers: 3, maxQueue: 2, now: () => now },
    new WorldClock({ now: () => now, startHour: 12 }),
  );
});

describe('connexion', () => {
  it('accueille un joueur avec l’état du monde', () => {
    const a = join('Alice');
    const w = a.conn.last('welcome')!;
    assert.equal(w.id, 1);
    assert.equal(w.name, 'Alice');
    assert.equal(w.max, 3);
    assert.equal(w.hour, 12);
    assert.equal(w.weather, 'clear');
    assert.deepEqual(
      w.players.map((p) => p.name),
      ['Alice'],
    );
    assert.equal(hub.online, 1);
  });

  it('prévient les autres joueurs des arrivées et des départs', () => {
    const a = join('Alice');
    const b = join('Bob');
    assert.deepEqual(a.conn.last('join')?.player.name, 'Bob');
    assert.deepEqual(
      b.conn.last('welcome')?.players.map((p) => p.name),
      ['Alice', 'Bob'],
    );
    b.handle.close();
    assert.equal(a.conn.last('leave')?.id, 2);
    assert.equal(hub.online, 1);
  });

  it('refuse une mauvaise version du protocole', () => {
    const c = client();
    c.send({ ...(hello('Alice') as object), v: 99 } as ClientMessage);
    assert.equal(c.conn.last('rejected')?.reason, 'version');
    assert.equal(c.conn.closed, true);
  });

  it('refuse un pseudo invalide ou grossier', () => {
    const c1 = client();
    c1.send(hello('ab'));
    assert.equal(c1.conn.last('rejected')?.reason, 'bad-nickname');
    const c2 = client();
    c2.send(hello('xx_connard_xx'));
    assert.equal(c2.conn.last('rejected')?.reason, 'forbidden-nickname');
  });

  it('refuse un pseudo déjà pris, sans tenir compte de la casse ni des accents', () => {
    join('Éloïse');
    const c = client();
    c.send(hello('eloise'));
    assert.equal(c.conn.last('rejected')?.reason, 'nickname-taken');
  });

  it('remplace l’ancienne session quand le même navigateur se reconnecte', () => {
    const first = join('Alice', 'token-alice-1234');
    const second = join('Alice', 'token-alice-1234');
    assert.equal(first.conn.closed, true);
    assert.equal(second.conn.last('welcome')?.name, 'Alice');
    assert.equal(hub.online, 1);
  });

  it('refuse un message invalide', () => {
    const c = client();
    c.handle.receive('{"t":"hack"}');
    assert.equal(c.conn.last('rejected')?.reason, 'protocol');
    assert.equal(c.conn.closed, true);
  });

  it('répond aux ping', () => {
    const c = client();
    c.send({ t: 'ping', n: 7 });
    assert.equal(c.conn.last('pong')?.n, 7);
  });
});

describe('file d’attente', () => {
  it('met en attente au-delà du plafond puis admet dans l’ordre', () => {
    join('Aaa');
    join('Bbb');
    const c = join('Ccc');
    const d = join('Ddd');
    const e = join('Eee');
    assert.equal(hub.online, 3);
    assert.equal(d.conn.last('queued')?.position, 1);
    assert.equal(e.conn.last('queued')?.position, 2);
    assert.equal(d.conn.of('welcome').length, 0);

    c.handle.close();
    assert.equal(d.conn.of('welcome').length, 1);
    assert.equal(e.conn.last('queued')?.position, 1);
    assert.equal(hub.online, 3);
    assert.equal(hub.queued, 1);
  });

  it('refuse quand la file est pleine', () => {
    for (const n of ['A111', 'B222', 'C333', 'D444', 'E555']) join(n);
    const f = client();
    f.send(hello('F666'));
    assert.equal(f.conn.last('rejected')?.reason, 'full');
  });

  it('retire un joueur qui quitte la file', () => {
    for (const n of ['A111', 'B222', 'C333']) join(n);
    const d = join('D444');
    const e = join('E555');
    d.handle.close();
    assert.equal(e.conn.last('queued')?.position, 1);
    assert.equal(hub.queued, 1);
  });
});

describe('positions', () => {
  it('envoie à chacun les joueurs proches, pas lui-même', () => {
    const a = join('Alice');
    const b = join('Bob');
    a.send(move(0, 0));
    b.send(move(10, 5));
    hub.tick();
    const snapA = a.conn.last('snap')!;
    assert.deepEqual(
      snapA.players.map((p) => p.id),
      [2],
    );
    assert.equal(snapA.players[0]?.x, 10);
    assert.deepEqual(
      b.conn.last('snap')!.players.map((p) => p.id),
      [1],
    );
  });

  it('n’envoie pas les joueurs lointains (zone d’intérêt)', () => {
    const a = join('Alice');
    const b = join('Bob');
    a.send(move(0, 0));
    b.send(move(3000, 0)); // intérieur d'un bâtiment
    hub.tick();
    assert.equal(a.conn.of('snap').length, 0);
    assert.equal(b.conn.of('snap').length, 0);
  });

  it('envoie une liste vide quand un joueur s’éloigne, puis se tait', () => {
    const a = join('Alice');
    const b = join('Bob');
    a.send(move(0, 0));
    b.send(move(10, 0));
    hub.tick();
    b.send(move(3000, 0));
    hub.tick();
    assert.deepEqual(a.conn.last('snap')!.players, []);
    const count = a.conn.of('snap').length;
    hub.tick();
    assert.equal(a.conn.of('snap').length, count);
  });

  it('limite le débit des positions', () => {
    const a = join('Alice');
    const b = join('Bob');
    b.send(move(10, 0));
    for (let i = 0; i < 200; i++) a.send(move(i, 0)); // rafale sans temps qui passe
    hub.tick();
    // seuls les 30 premiers messages sont pris en compte (capacité du seau) : x vaut 29 au plus
    assert.equal(b.conn.last('snap')!.players[0]?.x, 29);
  });
});

describe('chat', () => {
  it('diffuse un message à tout le monde, expéditeur compris', () => {
    const a = join('Alice');
    const b = join('Bob');
    a.send({ t: 'chat', text: '  Bonjour   tout le monde  ' });
    assert.equal(a.conn.last('chat')?.text, 'Bonjour tout le monde');
    assert.equal(b.conn.last('chat')?.name, 'Alice');
  });

  it('masque les mots interdits', () => {
    const a = join('Alice');
    a.send({ t: 'chat', text: 'espèce de connard' });
    assert.equal(a.conn.last('chat')?.text, 'espèce de *******');
  });

  it('limite la longueur et ignore les messages vides', () => {
    const a = join('Alice');
    a.send({ t: 'chat', text: '   ' });
    assert.equal(a.conn.of('chat').length, 0);
    a.send({ t: 'chat', text: 'x'.repeat(300) });
    assert.equal(a.conn.last('chat')?.text.length, 140);
  });

  it('bloque le spam : débit limité et doublons', () => {
    const a = join('Alice');
    for (let i = 0; i < 6; i++) a.send({ t: 'chat', text: `message ${i}` });
    assert.equal(a.conn.of('chat').length, 3);
    assert.match(a.conn.last('notice')!.text, /Doucement/);
    now += 10_000;
    a.send({ t: 'chat', text: 'encore' });
    a.send({ t: 'chat', text: 'encore' });
    assert.equal(a.conn.of('chat').length, 4);
    assert.match(a.conn.last('notice')!.text, /déjà envoyé/);
  });

  it('donne l’historique récent aux nouveaux arrivants', () => {
    const a = join('Alice');
    a.send({ t: 'chat', text: 'premier' });
    const b = join('Bob');
    assert.deepEqual(
      b.conn.last('welcome')?.history.map((h) => h.text),
      ['premier'],
    );
  });
});

describe('signalements', () => {
  it('réduit au silence après trois signalements de joueurs différents', () => {
    const big = new Hub({ maxPlayers: 8, now: () => now });
    const mk = (name: string) => {
      const conn = new FakeConn();
      const handle = big.connect(conn);
      handle.receive(encode(hello(name)));
      return { conn, send: (m: ClientMessage) => handle.receive(encode(m)) };
    };
    const vilain = mk('Vilain');
    const reporters = ['Rep111', 'Rep222', 'Rep333'].map(mk);
    const vid = vilain.conn.last('welcome')!.id;
    for (const rep of reporters) rep.send({ t: 'report', id: vid, reason: 'insultes' });
    vilain.send({ t: 'chat', text: 'bonjour' });
    assert.equal(vilain.conn.of('chat').length, 0);
    assert.match(vilain.conn.last('notice')!.text, /silence|désactivé/);
    // le silence se termine au bout de 10 minutes
    now += 11 * 60_000;
    vilain.send({ t: 'chat', text: 'pardon' });
    assert.equal(vilain.conn.of('chat').length, 1);
  });

  it('ignore un double signalement du même joueur et l’auto-signalement', () => {
    const a = join('Alice');
    join('Bob');
    a.send({ t: 'report', id: 1, reason: 'moi' });
    a.send({ t: 'report', id: 2, reason: 'spam' });
    a.send({ t: 'report', id: 2, reason: 'spam' });
    assert.match(a.conn.last('notice')!.text, /déjà signalé/);
  });
});

describe('horloge', () => {
  it('diffuse l’heure et la météo', () => {
    const a = join('Alice');
    now += 25_000; // 1 heure de jeu
    hub.syncTime();
    const t = a.conn.last('time')!;
    assert.equal(Math.round(t.hour * 100) / 100, 13);
    assert.equal(t.weather, 'clear');
  });
});
