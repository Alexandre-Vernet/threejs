import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  FESTIVAL_PERIOD_MS,
  FISHING_PRIZES,
  FOOT_WIN,
  HARVEST_BONUS_MAX,
  PITCH,
  PROTOCOL_VERSION,
  RACE_CHECKPOINTS,
  RACE_COUNTDOWN_MS,
  RACE_DESK,
  RACE_FINISH_CP,
  RACE_LAPS,
  RACE_LOBBY_MS,
  RACE_PRIZES,
  RIDE_SEATS,
  encode,
  type ClientMessage,
  type ServerMessage,
} from '@rivecourt/shared';
import { WorldClock } from './clock';
import { Festivals } from './festivals';
import { Hub, type Connection, type Handle } from './hub';
import { Football, Races, Rides } from './minigames';
import { MemoryStore } from './store';

// ---------------------------------------------------------------------------------------------------
// voiture partagée
// ---------------------------------------------------------------------------------------------------

describe('voiture partagée (règles)', () => {
  const car = { x: 10, z: 10, h: 0 };

  it('fait monter jusqu’à trois passagers, puis refuse', () => {
    const rides = new Rides();
    for (let i = 0; i < RIDE_SEATS; i++) {
      const r = rides.board(10 + i, 1, { x: 12, z: 10 }, car, false);
      assert.deepEqual(r, { ok: true, seat: i });
    }
    assert.deepEqual(rides.board(20, 1, { x: 12, z: 10 }, car, false), {
      ok: false,
      error: 'full',
    });
  });

  it('refuse le propriétaire, un joueur trop loin, au volant ou déjà passager', () => {
    const rides = new Rides();
    assert.deepEqual(rides.board(1, 1, { x: 10, z: 10 }, car, false), { ok: false, error: 'self' });
    assert.deepEqual(rides.board(2, 1, { x: 30, z: 10 }, car, false), { ok: false, error: 'far' });
    assert.deepEqual(rides.board(2, 1, { x: 11, z: 10 }, car, true), { ok: false, error: 'busy' });
    rides.board(2, 1, { x: 11, z: 10 }, car, false);
    assert.deepEqual(rides.board(2, 3, { x: 11, z: 10 }, car, false), { ok: false, error: 'busy' });
  });

  it('libère la place quand un passager descend, et tous quand la voiture disparaît', () => {
    const rides = new Rides();
    rides.board(2, 1, { x: 11, z: 10 }, car, false);
    rides.board(3, 1, { x: 11, z: 10 }, car, false);
    assert.equal(rides.leave(2), 1);
    assert.deepEqual(rides.board(4, 1, { x: 11, z: 10 }, car, false), { ok: true, seat: 0 });
    assert.deepEqual(rides.dropCar(1).sort(), [3, 4]);
    assert.equal(rides.seatOf(3), undefined);
  });
});

// ---------------------------------------------------------------------------------------------------
// football
// ---------------------------------------------------------------------------------------------------

describe('football', () => {
  let t = 0;
  const run = (f: Football, seconds: number) => {
    const out = [];
    for (let i = 0; i < seconds * 12; i++) {
      t += 1000 / 12;
      out.push(f.step(1 / 12));
    }
    return out;
  };

  it('refuse une frappe de loin, accepte une frappe au contact', () => {
    const f = new Football(() => t);
    assert.equal(f.kick('Alice', { x: PITCH.cx + 5, y: 0, z: PITCH.cz }, 1, 0, 1), false);
    assert.equal(f.kick('Alice', { x: PITCH.cx - 1, y: 0, z: PITCH.cz }, 1, 0, 1), true);
    assert.ok(f.ball.vx > 10);
  });

  it('le ballon ralentit et s’arrête, sans sortir du terrain', () => {
    const f = new Football(() => t);
    f.kick('Alice', { x: PITCH.cx, y: 0, z: PITCH.cz + 1 }, 0, -1, 1);
    run(f, 20);
    assert.equal(f.moving, false);
    assert.ok(Math.abs(f.ball.z - PITCH.cz) <= PITCH.d / 2 + 2);
  });

  it('compte un but dans la cage est pour les Bleus, puis replace le ballon au centre', () => {
    const f = new Football(() => t);
    f.ball.x = PITCH.cx + PITCH.w / 2 - 3;
    f.kick('Alice', { x: f.ball.x - 1, y: 0, z: PITCH.cz }, 1, 0, 0.6);
    const goal = run(f, 2).find((s) => s.goal);
    assert.equal(goal?.goal, 'e');
    assert.equal(goal?.by, 'Alice');
    assert.deepEqual(f.score, [1, 0]);
    run(f, 3);
    assert.equal(f.ball.x, PITCH.cx);
    assert.equal(f.ball.z, PITCH.cz);
  });

  it(`un match se termine à ${FOOT_WIN} buts, puis le score repart de zéro`, () => {
    const f = new Football(() => t);
    let win;
    for (let g = 0; g < FOOT_WIN; g++) {
      f.ball.x = PITCH.cx - PITCH.w / 2 + 3;
      f.kick('Bob', { x: f.ball.x + 1, y: 0, z: PITCH.cz }, -1, 0, 0.6);
      win ??= run(f, 2).find((s) => s.win)?.win;
      run(f, 3);
    }
    assert.equal(win, 'e');
    assert.deepEqual(f.score, [0, 0]);
  });
});

// ---------------------------------------------------------------------------------------------------
// course
// ---------------------------------------------------------------------------------------------------

/** Fait passer la voiture `id` par tous les points de contrôle de `laps` tours. */
function drive(races: Races, id: number, laps = RACE_LAPS) {
  const n = RACE_CHECKPOINTS.length;
  for (let k = 0; k < laps * n; k++) {
    const [x, z] = RACE_CHECKPOINTS[(RACE_FINISH_CP + 1 + k) % n]!;
    races.move(id, x, z, true);
  }
}

describe('course entre joueurs (règles)', () => {
  let t = 0;
  let races: Races;
  const desk = { x: RACE_DESK.x, z: RACE_DESK.z };
  beforeEach(() => {
    t = 0;
    races = new Races(() => t);
  });

  it('inscription près de la tour seulement', () => {
    assert.equal(races.join({ id: 1, name: 'A', hash: 'a', pos: { x: 0, z: 0 } }), 'far');
    assert.equal(races.join({ id: 1, name: 'A', hash: 'a', pos: desk }), undefined);
    assert.equal(races.phase, 'lobby');
  });

  it('annule la course faute de deuxième pilote', () => {
    races.join({ id: 1, name: 'A', hash: 'a', pos: desk });
    t += RACE_LOBBY_MS;
    assert.equal(races.update(), 'cancelled');
    assert.equal(races.phase, null);
  });

  it('déroule une course complète : départ, points de contrôle, arrivée et podium', () => {
    races.join({ id: 1, name: 'A', hash: 'a', pos: desk });
    races.join({ id: 2, name: 'B', hash: 'b', pos: desk });
    t += RACE_LOBBY_MS;
    assert.equal(races.update(), 'start');
    // pendant le compte à rebours, rouler ne compte pas
    drive(races, 1, 1);
    assert.equal(races.view()!.racers[0]!.progress, 0);
    t += RACE_COUNTDOWN_MS;
    assert.equal(races.update(), 'go');
    // les points de contrôle doivent être pris dans l'ordre
    races.move(1, ...RACE_CHECKPOINTS[8]!, true);
    assert.equal(races.view()!.racers.find((r) => r.id === 1)!.progress, 0);
    t += 60_000;
    drive(races, 2);
    t += 5_000;
    drive(races, 1);
    assert.equal(races.update(), 'finished');
    const v = races.view()!;
    assert.deepEqual(
      v.racers.map((r) => [r.name, r.time, r.prize]),
      [
        ['B', 60_000, RACE_PRIZES[0]],
        ['A', 65_000, RACE_PRIZES[1]],
      ],
    );
    assert.deepEqual(
      races.prizes().map((p) => p.hash),
      ['b', 'a'],
    );
  });

  it('un pilote qui abandonne n’est pas classé ; la course finit quand les autres arrivent', () => {
    races.join({ id: 1, name: 'A', hash: 'a', pos: desk });
    races.join({ id: 2, name: 'B', hash: 'b', pos: desk });
    t += RACE_LOBBY_MS;
    races.update();
    t += RACE_COUNTDOWN_MS;
    races.update();
    races.leave(1);
    drive(races, 2);
    assert.equal(races.update(), 'finished');
    assert.deepEqual(
      races.prizes().map((p) => p.name),
      ['B'],
    );
  });

  it('refuse les inscriptions une fois la course lancée', () => {
    races.join({ id: 1, name: 'A', hash: 'a', pos: desk });
    races.join({ id: 2, name: 'B', hash: 'b', pos: desk });
    t += RACE_LOBBY_MS;
    races.update();
    assert.equal(races.join({ id: 3, name: 'C', hash: 'c', pos: desk }), 'busy');
  });
});

// ---------------------------------------------------------------------------------------------------
// fêtes du village
// ---------------------------------------------------------------------------------------------------

describe('fêtes du village', () => {
  // créneau pair (concours de pêche) qui commence à 10 h UTC le 27 décembre 2026
  const base =
    Math.floor(Date.UTC(2026, 11, 27, 10) / (2 * FESTIVAL_PERIOD_MS)) * 2 * FESTIVAL_PERIOD_MS;

  it('annonce, lance puis clôt le concours de pêche avec son podium', () => {
    let t = base - FESTIVAL_PERIOD_MS + 20 * 60_000; // la fête précédente est finie
    const f = new Festivals(
      () => t,
      () => 'winter',
    );
    assert.deepEqual(f.update(), []);
    t = base - 60_000;
    assert.deepEqual(
      f.update().map((e) => e.type),
      ['soon'],
    );
    t = base + 1000;
    assert.deepEqual(
      f.update().map((e) => e.type),
      ['start'],
    );
    for (const [hash, n] of [
      ['a', 3],
      ['b', 5],
      ['c', 1],
      ['d', 2],
    ] as const)
      for (let i = 0; i < n; i++) f.fishCaught(hash, hash.toUpperCase());
    assert.equal(
      f.harvested('a', 'A'),
      0,
      'pas de bonus de cueillette pendant le concours de pêche',
    );
    assert.equal(f.view('a')!.mine, 3);
    t = base + 10 * 60_000;
    const end = f.update().find((e) => e.type === 'end');
    assert.ok(end && end.type === 'end');
    assert.deepEqual(
      end.result.scores.map((s) => [s.name, s.prize]),
      [
        ['B', FISHING_PRIZES[0]],
        ['A', FISHING_PRIZES[1]],
        ['D', FISHING_PRIZES[2]],
        ['C', undefined],
      ],
    );
    assert.equal(f.view('a'), null);
  });

  it('la fête de la cueillette verse une pièce par récolte, jusqu’au plafond', () => {
    const t = base + FESTIVAL_PERIOD_MS + 1000;
    const f = new Festivals(
      () => t,
      () => 'winter',
    );
    assert.equal(f.view('a')?.kind, 'harvest');
    assert.equal(f.view('a')?.title, "Marché d'hiver");
    let total = 0;
    for (let i = 0; i < HARVEST_BONUS_MAX + 5; i++) total += f.harvested('a', 'A');
    assert.equal(total, HARVEST_BONUS_MAX);
    assert.equal(f.fishCaught('a', 'A'), undefined);
  });
});

// ---------------------------------------------------------------------------------------------------
// intégration au serveur
// ---------------------------------------------------------------------------------------------------

class FakeConn implements Connection {
  received: ServerMessage[] = [];
  send(msg: ServerMessage) {
    this.received.push(msg);
  }
  close() {}
  last<T extends ServerMessage['t']>(t: T) {
    return this.received.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t).at(-1);
  }
}

interface Client {
  conn: FakeConn;
  handle: Handle;
  send(msg: ClientMessage): void;
}

describe('mini-jeux et voiture partagée sur le serveur', () => {
  let now = 0;
  let hub: Hub;
  const join = (name: string): Client => {
    const conn = new FakeConn();
    const handle = hub.connect(conn);
    const c = { conn, handle, send: (m: ClientMessage) => handle.receive(encode(m)) };
    c.send({ t: 'hello', v: PROTOCOL_VERSION, name, avatar: 0, token: `token-${name}-0000` });
    return c;
  };
  const at = (c: Client, x: number, z: number, st: 'walk' | 'car' | 'ride' = 'walk', yaw = 0) =>
    c.send({ t: 'move', x, y: 0, z, yaw, st });

  beforeEach(() => {
    now = Date.UTC(2026, 11, 27, 10, 15);
    const clock = new WorldClock({ now: () => now });
    hub = new Hub(
      { startingMoney: 0, now: () => now, store: new MemoryStore(), maxNewProfilesPerHour: 100 },
      clock,
    );
  });

  it('envoie la saison, la fête et le ballon à l’arrivée', () => {
    const a = join('Alice');
    assert.equal(a.conn.last('welcome')?.season, 'winter');
    assert.ok(a.conn.last('festival'));
    assert.ok(a.conn.last('ball'));
  });

  it('un passager monte, suit la voiture, puis est déposé à côté en descendant', () => {
    const a = join('Alice');
    const b = join('Bob');
    at(a, 10, 10, 'car');
    at(b, 12, 10);
    b.send({ t: 'ride', op: 'board', id: 1 });
    assert.equal(b.conn.last('ride')?.state?.driver, 'Alice');
    assert.deepEqual(
      a.conn.last('ride')?.state?.riders.map((r) => r.name),
      ['Bob'],
    );
    at(a, 40, 10, 'car', Math.PI / 2);
    at(b, 40, 10, 'ride');
    b.send({ t: 'ride', op: 'leave' });
    const tp = b.conn.last('teleport')!;
    assert.ok(Math.hypot(tp.x - 40, tp.z - 10) < 3);
    assert.equal(b.conn.last('ride')?.state, null);
    assert.equal(a.conn.last('ride')?.state, null);
  });

  it('le conducteur peut faire descendre un passager ; son départ libère tout le monde', () => {
    const a = join('Alice');
    const b = join('Bob');
    const c = join('Claire');
    at(a, 10, 10, 'car');
    at(b, 12, 10);
    at(c, 11, 11);
    b.send({ t: 'ride', op: 'board', id: 1 });
    now += 3000;
    c.send({ t: 'ride', op: 'board', id: 1 });
    a.send({ t: 'ride', op: 'eject', id: 2 });
    assert.equal(b.conn.last('ride')?.event, 'ejected');
    a.handle.close();
    assert.equal(c.conn.last('ride')?.event, 'driver-left');
  });

  it('refuse de monter dans une voiture trop loin', () => {
    const a = join('Alice');
    const b = join('Bob');
    at(a, 10, 10, 'car');
    at(b, 60, 10);
    b.send({ t: 'ride', op: 'board', id: 1 });
    assert.equal(b.conn.last('ride')?.event, 'far');
  });

  it('frappe validée près du ballon : l’état est diffusé aux joueurs proches du terrain', () => {
    const a = join('Alice');
    at(a, PITCH.cx - 1, PITCH.cz);
    a.send({ t: 'kick', dx: 1, dz: 0, p: 1 });
    const ball = a.conn.last('ball')!;
    assert.ok(ball.b.vx > 10);
  });

  it('une course à deux : inscription, départ, arrivée et récompense versée', () => {
    const a = join('Alice');
    const b = join('Bob');
    at(a, RACE_DESK.x, RACE_DESK.z);
    at(b, RACE_DESK.x + 2, RACE_DESK.z);
    a.send({ t: 'race', op: 'join' });
    assert.equal(b.conn.last('race')?.event, 'open');
    now += 3000;
    b.send({ t: 'race', op: 'join' });
    now += RACE_LOBBY_MS;
    hub.tick();
    assert.equal(a.conn.last('race')?.event, 'start');
    now += RACE_COUNTDOWN_MS + 1000;
    hub.tick();
    assert.equal(a.conn.last('race')?.state?.phase, 'racing');
    const money = a.conn.last('wallet')?.money ?? 0;
    const n = RACE_CHECKPOINTS.length;
    for (let k = 0; k < RACE_LAPS * n; k++) {
      const [x, z] = RACE_CHECKPOINTS[(RACE_FINISH_CP + 1 + k) % n]!;
      now += 60; // reste sous la limite de débit des positions
      at(a, x, z, 'car');
    }
    now += 2000;
    hub.tick();
    // Bob n'arrive pas : la course se termine après le délai de grâce
    now += 61_000;
    hub.tick();
    assert.equal(a.conn.last('race')?.event, 'finished');
    assert.equal(a.conn.last('wallet')?.money, money + RACE_PRIZES[0]!);
  });
});
