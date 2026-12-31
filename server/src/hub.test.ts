import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  decodeSnap,
  CAR_SLOTS,
  POND,
  ITEMS,
  PROTOCOL_VERSION,
  QUEST_REWARDS,
  QUEST_REWARDS_V1,
  STARTING_MONEY,
  SPOTS,
  countItem,
  encode,
  nicknameKey,
  type ClientMessage,
  type Progress,
  type ServerMessage,
} from '@rivecourt/shared';
import { WorldClock } from './clock';
import { Hub, type Connection, type Handle } from './hub';
import { MemoryStore, hashToken, newProfile, type Profile } from './store';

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
    { startingMoney: 0, maxPlayers: 3, maxQueue: 2, now: () => now, starterKit: [], rng: () => 0 },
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
      decodeSnap(snapA.p).map((p) => p.id),
      [2],
    );
    assert.equal(decodeSnap(snapA.p)[0]?.x, 10);
    assert.deepEqual(
      decodeSnap(b.conn.last('snap')!.p).map((p) => p.id),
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
    assert.deepEqual(decodeSnap(a.conn.last('snap')!.p), []);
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
    assert.equal(decodeSnap(b.conn.last('snap')!.p)[0]?.x, 29);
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

  it('ne montre pas aux nouveaux arrivants les messages envoyés avant leur connexion', () => {
    const a = join('Alice');
    a.send({ t: 'chat', text: 'premier' });
    const b = join('Bob');
    assert.equal('history' in (b.conn.last('welcome') ?? {}), false);
    assert.equal(b.conn.of('chat').length, 0, 'aucun message ancien reçu');
    // les messages envoyés ensuite lui parviennent normalement
    a.send({ t: 'chat', text: 'second' });
    assert.deepEqual(
      b.conn.of('chat').map((m) => m.text),
      ['second'],
    );
  });
});

describe('signalements', () => {
  it('réduit au silence après trois signalements de joueurs différents', () => {
    const big = new Hub({ startingMoney: 0, maxPlayers: 8, now: () => now });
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

describe('vu par tous', () => {
  it('circuit : un meilleur tour entre au classement commun, diffusé à tous et donné aux nouveaux venus', () => {
    const a = join('Alice');
    const b = join('Bobby');
    a.send({ t: 'lap', time: 42.5 });
    assert.deepEqual(b.conn.last('laps')?.records, [{ name: 'Alice', t: 42.5 }]);
    a.send({ t: 'lap', time: 3 }); // impossible
    assert.deepEqual(b.conn.last('laps')?.records, [{ name: 'Alice', t: 42.5 }]);
    const c = join('Carla');
    assert.deepEqual(c.conn.last('welcome')?.laps, [{ name: 'Alice', t: 42.5 }]);
  });

  it('effets : une fusée tirée près de soi est relayée aux autres (pas à soi, pas de loin)', () => {
    const a = join('Alice');
    const b = join('Bobby');
    a.send(move(10, 10));
    a.send({ t: 'fx', kind: 'rocket', o: [12, 1, 10], d: [1, 0, 0] });
    const fx = b.conn.last('fx');
    assert.deepEqual(fx, { t: 'fx', id: 1, kind: 'rocket', o: [12, 1, 10], d: [1, 0, 0] });
    assert.equal(a.conn.last('fx'), undefined);
    a.send({ t: 'fx', kind: 'confetti', o: [300, 1, 300], d: [1, 0, 0] });
    assert.equal(b.conn.last('fx')?.kind, 'rocket', 'trop loin du joueur : ignoré');
  });

  it('événements : lancés par le serveur pour tous, avec une graine commune', () => {
    const a = join('Alice');
    const b = join('Bobby');
    a.send({ t: 'event', id: 'thief' });
    const ea = a.conn.last('event')!,
      eb = b.conn.last('event')!;
    assert.equal(ea.id, 'thief');
    assert.deepEqual(ea, eb);
    // pas deux demandes de suite pour le même joueur… mais un autre joueur peut lancer le sien
    now += 5_000;
    a.send({ t: 'event', id: 'fire' });
    assert.equal(b.conn.last('event')?.id, 'thief');
    b.send({ t: 'event', id: 'fire' });
    assert.equal(a.conn.last('event')?.id, 'fire');
    // le serveur en lance de lui-même, de temps en temps
    now += 400_000;
    hub.tick();
    const auto = a.conn.last('event')!;
    assert.equal(auto.id, null);
    assert.deepEqual(b.conn.last('event'), auto);
  });
});

describe('profils persistants', () => {
  const connectTo = (h: Hub, name: string, token: string, ip = '1.1.1.1') => {
    const conn = new FakeConn();
    const handle = h.connect(conn, { ip });
    const send = (m: ClientMessage) => handle.receive(encode(m));
    send(hello(name, token));
    return { conn, handle, send };
  };

  it('retrouve l’argent, les poches, les pièces et la position après une déconnexion', () => {
    const store = new MemoryStore();
    const h1 = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    const a = connectTo(h1, 'Alice', 'token-alice-0001');
    assert.equal(a.conn.last('welcome')?.money, 0);
    a.send({ t: 'collect', coin: 3 });
    a.send({ t: 'collect', coin: 4 });
    a.send({ t: 'buy', shop: 'bakery', rid: 1 });
    a.send(move(12.5, -8));
    a.handle.close();

    const h2 = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] }); // « redémarrage » du serveur
    const b = connectTo(h2, 'Alice', 'token-alice-0001');
    const w = b.conn.last('welcome')!;
    assert.equal(w.money, 1);
    assert.deepEqual(w.inventory, [{ id: 'baguette', qty: 1 }]);
    assert.deepEqual(w.collected, [3, 4]);
    assert.deepEqual(w.spawn, { x: 12.5, y: 0, z: -8, yaw: 0 });
  });

  it('cadeau d’accueil : un nouveau profil part avec quelques pièces, une seule fois', () => {
    const store = new MemoryStore();
    const h1 = new Hub({ now: () => now, store, starterKit: [] });
    const a = connectTo(h1, 'Alice', 'token-alice-0001');
    assert.equal(a.conn.last('welcome')?.money, STARTING_MONEY);
    assert.equal(a.conn.last('notice'), undefined);
    a.handle.close();
    const b = connectTo(
      new Hub({ now: () => now, store, starterKit: [] }),
      'Alice',
      'token-alice-0001',
    );
    assert.equal(b.conn.last('welcome')?.money, STARTING_MONEY);
  });

  it('rééquilibrage : un ancien profil reçoit le cadeau et la différence de ses quêtes, avec un message', () => {
    const store = new MemoryStore();
    const old = newProfile(hashToken('token-alice-0001'), 'Alice', 'alice', 0, now);
    old.money = 3;
    old.questsDone = ['pompier'];
    store.create(old);
    const a = connectTo(
      new Hub({ now: () => now, store, starterKit: [] }),
      'Alice',
      'token-alice-0001',
    );
    const bonus = STARTING_MONEY + QUEST_REWARDS['pompier']! - QUEST_REWARDS_V1['pompier']!;
    assert.equal(a.conn.last('welcome')?.money, 3 + bonus);
    assert.match(a.conn.last('notice')!.text, new RegExp(`${bonus} pièces`));
    a.handle.close();
    const b = connectTo(
      new Hub({ now: () => now, store, starterKit: [] }),
      'Alice',
      'token-alice-0001',
    );
    assert.equal(b.conn.last('welcome')?.money, 3 + bonus);
    assert.equal(b.conn.last('notice'), undefined);
  });

  it('ne reprend pas la partie à l’intérieur d’un bâtiment', () => {
    const store = new MemoryStore();
    const h1 = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    const a = connectTo(h1, 'Alice', 'token-alice-0001');
    a.send(move(5, 5));
    a.send(move(3000, 70)); // intérieur
    a.handle.close();
    const b = connectTo(
      new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] }),
      'Alice',
      'token-alice-0001',
    );
    assert.equal(b.conn.last('welcome')?.spawn, null);
  });

  it('réserve le pseudo d’un profil absent', () => {
    const store = new MemoryStore();
    const h = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    connectTo(h, 'Alice', 'token-alice-0001').handle.close();
    const thief = connectTo(h, 'alice', 'token-autre-9999');
    assert.equal(thief.conn.last('rejected')?.reason, 'nickname-taken');
  });

  it('permet de changer de pseudo si le nouveau est libre', () => {
    const store = new MemoryStore();
    const h = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    connectTo(h, 'Alice', 'token-alice-0001').handle.close();
    connectTo(h, 'Bobby', 'token-bobby-0002').handle.close();
    const taken = connectTo(h, 'Bobby', 'token-alice-0001');
    assert.equal(taken.conn.last('rejected')?.reason, 'nickname-taken');
    const renamed = connectTo(h, 'Alicia', 'token-alice-0001');
    assert.equal(renamed.conn.last('welcome')?.name, 'Alicia');
  });

  it('limite la création de profils par adresse IP', () => {
    const h = new Hub({ startingMoney: 0, now: () => now, maxNewProfilesPerHour: 2 });
    connectTo(h, 'Aaa', 'token-aaaa-00001');
    connectTo(h, 'Bbb', 'token-bbbb-00002');
    const c = connectTo(h, 'Ccc', 'token-cccc-00003');
    assert.equal(c.conn.last('rejected')?.reason, 'rate-limited');
    // une autre adresse n'est pas concernée ; une heure plus tard non plus
    assert.equal(
      connectTo(h, 'Ddd', 'token-dddd-00004', '2.2.2.2').conn.last('welcome')?.name,
      'Ddd',
    );
    now += 3_600_001;
    assert.equal(connectTo(h, 'Eee', 'token-eeee-00005').conn.last('welcome')?.name, 'Eee');
  });

  it('sauvegarde de temps en temps pendant la partie', () => {
    const store = new MemoryStore();
    const h = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    const a = connectTo(h, 'Alice', 'token-alice-0001');
    a.send(move(40, 41));
    h.autosave();
    // sans déconnexion : la position est déjà en base
    assert.deepEqual(store.findByToken(hashToken('token-alice-0001'))?.pos, {
      x: 40,
      y: 0,
      z: 41,
      yaw: 0,
    });
  });
});

describe('économie', () => {
  it('répond à chaque opération avec le portefeuille à jour', () => {
    const a = join('Alice');
    a.send({ t: 'collect', coin: 0 });
    assert.deepEqual(a.conn.last('wallet'), {
      t: 'wallet',
      money: 1,
      inventory: [],
      storage: [],
      ok: true,
    });
    a.send({ t: 'collect', coin: 0 });
    assert.deepEqual(a.conn.last('wallet'), {
      t: 'wallet',
      money: 1,
      inventory: [],
      storage: [],
      ok: false,
      error: 'duplicate',
    });
  });

  it('relie la réponse d’un achat à sa demande et donne l’objet', () => {
    const a = join('Alice');
    a.send({ t: 'collect', coin: 0 });
    a.send({ t: 'earn', source: 'quest:croissants', amount: 8 });
    a.send({ t: 'buy', shop: 'pizza', rid: 42 });
    const w = a.conn.last('wallet')!;
    assert.equal(w.rid, 42);
    assert.equal(w.item, 'pizza');
    assert.equal(w.money, 8);
    assert.deepEqual(w.inventory, [{ id: 'pizza', qty: 1 }]);
  });

  it('refuse un achat sans argent, une dépense trop forte et une récompense inconnue', () => {
    const a = join('Alice');
    a.send({ t: 'buy', shop: 'pizza', rid: 1 });
    assert.equal(a.conn.last('wallet')?.error, 'funds');
    a.send({ t: 'spend', amount: 5, reason: 'voeu' });
    assert.equal(a.conn.last('wallet')?.error, 'funds');
    a.send({ t: 'earn', source: 'pirate:moi', amount: 5 });
    assert.equal(a.conn.last('wallet')?.error, 'unknown');
    assert.equal(a.conn.last('wallet')?.money, 0);
  });

  it('ignore les opérations d’un joueur encore en file d’attente', () => {
    for (const n of ['Aaa', 'Bbb', 'Ccc']) join(n);
    const waiting = join('Ddd');
    waiting.send({ t: 'collect', coin: 1 });
    assert.equal(waiting.conn.of('wallet').length, 0);
  });
});

describe('activités', () => {
  const at = (c: Client, x: number, z: number) => c.send(move(x, z));
  const pond = { x: POND.cx + POND.r + 2, z: POND.cz };

  it('offre une canne à un nouveau joueur, une seule fois', () => {
    const h = new Hub({ startingMoney: 0, now: () => now });
    const conn = new FakeConn();
    const handle = h.connect(conn);
    handle.receive(encode(hello('Alice', 'token-alice-0001')));
    assert.deepEqual(conn.last('welcome')?.inventory, [{ id: 'rod', qty: 1, dur: 20 }]);
    handle.close();
    const again = new FakeConn();
    h.connect(again).receive(encode(hello('Alice', 'token-alice-0001')));
    assert.equal(again.last('welcome')?.inventory.length, 1);
  });

  it('mène une partie de pêche complète : lancer, touche, ferrage, prise et collection', () => {
    const h = new Hub({
      startingMoney: 0,
      now: () => now,
      rng: () => 0,
      starterKit: [{ id: 'rod', qty: 1, dur: 20 }],
    });
    const conn = new FakeConn();
    const handle = h.connect(conn);
    const send = (m: ClientMessage) => handle.receive(encode(m));
    send(hello('Alice', 'token-alice-0001'));
    send(move(pond.x, pond.z));
    send({ t: 'fish', op: 'cast' });
    assert.equal(conn.last('fishing')?.state, 'waiting');
    now += 2_000;
    h.tick();
    assert.equal(conn.last('fishing')?.state, 'waiting'); // pas encore
    now += 1_500; // 3,5 s : délai minimal (3 s) dépassé
    h.tick();
    assert.equal(conn.last('fishing')?.state, 'bite');
    send({ t: 'fish', op: 'reel' });
    const w = conn.last('wallet')!;
    assert.equal(w.ok, true);
    assert.equal(w.item, 'gardon');
    assert.equal(w.isNew, true);
    assert.equal(w.inventory.find((i) => i.id === 'rod')?.dur, 19);
    assert.equal(conn.last('fishing')?.state, 'idle');
  });

  it('refuse de pêcher loin de l’étang', () => {
    const h = new Hub({ startingMoney: 0, now: () => now });
    const conn = new FakeConn();
    const handle = h.connect(conn);
    handle.receive(encode(hello('Alice', 'token-alice-0001')));
    handle.receive(encode(move(0, 0)));
    handle.receive(encode({ t: 'fish', op: 'cast' }));
    assert.deepEqual(conn.last('fishing'), { t: 'fishing', state: 'idle', reason: 'far' });
  });

  it('partage les emplacements de cueillette : vidés pour tous, annoncés, puis de retour', () => {
    const a = join('Alice');
    const b = join('Bob');
    const spot = SPOTS[0]!;
    at(a, spot.x, spot.z);
    at(b, spot.x, spot.z);
    a.send({ t: 'gather', spot: spot.id });
    assert.equal(a.conn.last('wallet')?.ok, true);
    b.send({ t: 'gather', spot: spot.id });
    assert.equal(b.conn.last('wallet')?.error, 'depleted');
    hub.tick();
    assert.deepEqual(b.conn.last('spots')?.depleted, [spot.id]);
    assert.deepEqual(join('Claire').conn.last('welcome')?.depleted, [spot.id]);
    now += 10 * 60_000;
    hub.tick();
    assert.deepEqual(a.conn.last('spots')?.depleted, []);
  });

  it('vend les poissons au poissonnier au cours du jour, et rien ailleurs', () => {
    const a = join('Alice');
    a.send({ t: 'cook', recipe: 'inexistante', rid: 1 });
    assert.equal(a.conn.last('wallet')?.error, 'far');
    a.send({ t: 'sell', shop: 'fish', rid: 2 });
    assert.equal(a.conn.last('wallet')?.error, 'nothing');
    a.send({ t: 'sell', shop: 'bank', rid: 3 });
    assert.equal(a.conn.last('wallet')?.error, 'unknown');
  });

  it('refuse de cuisiner loin du feu de camp', () => {
    const a = join('Alice');
    at(a, 0, 0);
    a.send({ t: 'cook', recipe: 'compote', rid: 5 });
    assert.deepEqual(
      [a.conn.last('wallet')?.ok, a.conn.last('wallet')?.error, a.conn.last('wallet')?.rid],
      [false, 'far', 5],
    );
  });
});

describe('quêtes', () => {
  it('versent la récompense une seule fois, et la mémorisent pour le profil', () => {
    const store = new MemoryStore();
    const h1 = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    const conn = new FakeConn();
    const handle = h1.connect(conn);
    const send = (m: ClientMessage) => handle.receive(encode(m));
    send(hello('Alice', 'token-alice-0001'));
    assert.deepEqual(conn.last('welcome')?.questsDone, []);
    send({ t: 'earn', source: 'quest:minou', amount: 12 });
    assert.equal(conn.last('wallet')?.money, 12);
    send({ t: 'earn', source: 'quest:minou', amount: 12 });
    assert.equal(conn.last('wallet')?.error, 'duplicate');
    assert.equal(conn.last('wallet')?.money, 12);
    handle.close();

    // autre appareil / autre session : la quête est déjà faite, pas de nouvelle récompense
    const again = new FakeConn();
    const h2 = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] }).connect(again);
    h2.receive(encode(hello('Alice', 'token-alice-0001')));
    assert.deepEqual(again.last('welcome')?.questsDone, ['minou']);
    h2.receive(encode({ t: 'earn', source: 'quest:minou', amount: 12 }));
    assert.equal(again.last('wallet')?.money, 12);
  });

  it('refusent un montant truqué', () => {
    const a = join('Alice');
    a.send({ t: 'earn', source: 'quest:minou', amount: 20 });
    assert.deepEqual(
      [a.conn.last('wallet')?.ok, a.conn.last('wallet')?.error, a.conn.last('wallet')?.money],
      [false, 'unknown', 0],
    );
  });
});

describe('progression synchronisée', () => {
  const place = (id: string) => ({ id, icon: '🎬', label: `Lieu ${id}` });
  const progress = (over: Partial<Progress> = {}): Progress => ({
    guide: { done: ['move', 'talk'], closed: false },
    quests: [{ id: 'cahiers', step: 0, count: 0, seen: [], taken: [1] }],
    visited: [place('cinema'), place('ferris')],
    ...over,
  });
  const open = (store: MemoryStore, token = 'token-alice-0001') => {
    const conn = new FakeConn();
    const handle = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] }).connect(
      conn,
    );
    const send = (m: ClientMessage) => handle.receive(encode(m));
    send(hello('Alice', token));
    return { conn, handle, send };
  };

  it('est vide pour un nouveau profil, puis retrouvée sur un autre appareil', () => {
    const store = new MemoryStore();
    const phone = open(store);
    assert.equal(phone.conn.last('welcome')?.progress, null);
    phone.send({ t: 'progress', progress: progress() });
    phone.handle.close();

    const pc = open(store);
    assert.deepEqual(pc.conn.last('welcome')?.progress, progress());
  });

  it('réunit les premiers pas et les lieux visités de deux appareils', () => {
    const store = new MemoryStore();
    const a = open(store);
    a.send({ t: 'progress', progress: progress() });
    a.send({
      t: 'progress',
      progress: progress({
        guide: { done: ['coin'], closed: true },
        quests: [],
        visited: [place('musee')],
      }),
    });
    a.handle.close();
    const w = open(store).conn.last('welcome')!.progress!;
    assert.deepEqual(w.guide, { done: ['move', 'talk', 'coin'], closed: true });
    assert.deepEqual(w.visited, [place('cinema'), place('ferris'), place('musee')]);
    // une quête en cours ne disparaît que par sa fin
    assert.deepEqual(
      w.quests.map((q) => q.id),
      ['cahiers'],
    );
  });

  it('ne garde pas une quête déjà terminée côté serveur', () => {
    const store = new MemoryStore();
    const a = open(store);
    a.send({ t: 'earn', source: 'quest:cahiers', amount: 8 });
    a.send({ t: 'progress', progress: progress() });
    a.handle.close();
    assert.deepEqual(open(store).conn.last('welcome')?.progress?.quests, []);
  });

  it('écarte les quêtes inconnues et ignore un message mal formé', () => {
    const store = new MemoryStore();
    const a = open(store);
    a.send({
      t: 'progress',
      progress: progress({
        quests: [
          { id: 'inventee', step: 0, count: 0, seen: [], taken: [] },
          { id: 'minou', step: 0, count: 0, seen: [], taken: [] },
        ],
      }),
    });
    a.handle.receive('{"t":"progress","progress":"n’importe quoi"}');
    assert.equal(a.conn.closed, true, 'message invalide : la connexion est refusée');
    a.handle.close();
    assert.deepEqual(
      open(store)
        .conn.last('welcome')
        ?.progress?.quests.map((q) => q.id),
      ['minou'],
    );
  });

  it('limite le rythme des envois', () => {
    const store = new MemoryStore();
    const a = open(store);
    for (let i = 0; i < 30; i++)
      a.send({ t: 'progress', progress: progress({ visited: [place(`lieu${i}`)] }) });
    a.handle.close();
    const v = open(store).conn.last('welcome')!.progress!.visited;
    assert.ok(v.length >= 1 && v.length < 30, `${v.length} envois pris en compte`);
  });
});

describe('musée', () => {
  const withItems = (items: { id: string; qty: number }[]) => {
    const store = new MemoryStore();
    const h = new Hub({ startingMoney: 0, now: () => now, store, starterKit: items });
    const open = (name: string, token: string) => {
      const conn = new FakeConn();
      const handle = h.connect(conn);
      const send = (m: ClientMessage) => handle.receive(encode(m));
      send(hello(name, token));
      return { conn, send, handle };
    };
    return { h, open, store };
  };

  it('expose le spécimen pour tous, cite le donateur et verse la récompense', () => {
    const { open } = withItems([{ id: 'carpe', qty: 2 }]);
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    assert.deepEqual(a.conn.last('welcome')?.museum, []);
    a.send({ t: 'donate', item: 'carpe', rid: 7 });
    const w = a.conn.last('wallet')!;
    assert.deepEqual([w.ok, w.rid, w.gained, w.money], [true, 7, 6, 6]);
    assert.deepEqual(w.inventory, [{ id: 'carpe', qty: 1 }]);
    assert.deepEqual(b.conn.last('museum')?.exhibits, [{ item: 'carpe', donor: 'Alice' }]);
    assert.deepEqual(open('Claire', 'token-claire-0003').conn.last('welcome')?.museum, [
      { item: 'carpe', donor: 'Alice' },
    ]);
  });

  it('refuse une vitrine déjà garnie sans prendre l’objet du deuxième joueur', () => {
    const { open } = withItems([{ id: 'carpe', qty: 1 }]);
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'donate', item: 'carpe', rid: 1 });
    b.send({ t: 'donate', item: 'carpe', rid: 2 });
    const w = b.conn.last('wallet')!;
    assert.deepEqual([w.ok, w.error, w.money], [false, 'duplicate', 0]);
    assert.deepEqual(w.inventory, [{ id: 'carpe', qty: 1 }]);
  });

  it('garde les vitrines après un redémarrage du serveur', () => {
    const { open, store } = withItems([{ id: 'cepe', qty: 1 }]);
    open('Alice', 'token-alice-0001').send({ t: 'donate', item: 'cepe', rid: 1 });
    const again = new Hub({ startingMoney: 0, now: () => now, store });
    const conn = new FakeConn();
    again.connect(conn).receive(encode(hello('Bobby', 'token-bobby-0002')));
    assert.deepEqual(conn.last('welcome')?.museum, [{ item: 'cepe', donor: 'Alice' }]);
  });

  it('refuse un objet qu’on n’a pas ou qui ne s’expose pas', () => {
    const { open } = withItems([{ id: 'botte', qty: 1 }]);
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'donate', item: 'carpe', rid: 1 });
    assert.equal(a.conn.last('wallet')?.error, 'nothing');
    a.send({ t: 'donate', item: 'botte', rid: 2 });
    assert.equal(a.conn.last('wallet')?.error, 'unknown');
    assert.equal(a.conn.of('museum').length, 0);
  });
});

describe('maisons', () => {
  const village = () => {
    const store = new MemoryStore();
    const h = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    const open = (name: string, token: string) => {
      const conn = new FakeConn();
      const handle = h.connect(conn);
      const send = (m: ClientMessage) => handle.receive(encode(m));
      send(hello(name, token));
      return { conn, send, handle };
    };
    /** crée un profil à l'avance (le Hub le retrouve à la connexion) */
    const seed = (name: string, token: string, patch: Partial<Profile>) =>
      store.create({
        ...newProfile(hashToken(token), name, nicknameKey(name), 0, now),
        ...patch,
      });
    return { h, open, store, seed };
  };

  it('absent depuis 60 jours, poches pleines : la maison est libérée, les meubles l’attendent au garde-meuble', () => {
    const { h, open, store } = village();
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'claim', plot: 3 });
    a.send({ t: 'place', item: 'table', x: 3, z: 3, rot: 0 });
    a.send({ t: 'place', item: 'bed', x: 6, z: 1, rot: 0 });
    a.handle.close();
    const p = store.findByToken(hashToken('token-alice-0001'))!;
    p.inventory = Array.from({ length: 20 }, (_, i) => ({ id: `objet${i}`, qty: 1 }));
    store.save(p);
    now += 61 * 86_400_000;
    assert.equal(h.releaseInactiveHomes(60), 1);
    const back = open('Alice', 'token-alice-0001');
    const w = back.conn.last('welcome')!;
    assert.equal(w.myHome, null);
    assert.deepEqual(w.storage.map((s) => s.id).sort(), ['bed', 'table']);
    assert.equal(w.inventory.length, 20, 'les poches n’ont rien perdu');
  });

  it('emménager : le village entier voit l’écriteau, le joueur reçoit meubles et courrier', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    assert.equal(a.conn.last('welcome')?.myHome, null);
    a.send({ t: 'claim', plot: 3 });
    assert.deepEqual(a.conn.last('homeResult'), {
      t: 'homeResult',
      op: 'claim',
      ok: true,
      plot: 3,
    });
    assert.deepEqual(b.conn.last('homes')?.homes, [{ plot: 3, owner: 'Alice' }]);
    assert.ok(a.conn.last('wallet')!.inventory.some((s) => s.id === 'bed'));
    assert.equal(a.conn.last('mailbox')?.mails[0]?.from, 'Le maire');
    assert.equal(a.conn.last('home')?.view.mine, true);
    // un nouveau venu voit la maison, le propriétaire se reconnaît à sa reconnexion
    const c = open('Claire', 'token-claire-0003');
    assert.deepEqual(c.conn.last('welcome')?.homes, [{ plot: 3, owner: 'Alice' }]);
    a.handle.close();
    assert.equal(open('Alice', 'token-alice-0001').conn.last('welcome')?.myHome, 3);
  });

  it('refuse une deuxième maison et une maison prise', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'claim', plot: 3 });
    b.send({ t: 'claim', plot: 3 });
    assert.equal(b.conn.last('homeResult')?.error, 'taken');
    a.send({ t: 'claim', plot: 4 });
    assert.equal(a.conn.last('homeResult')?.error, 'has-home');
  });

  it('déménager : le visiteur de l’ancienne maison est reconduit dehors, le village voit le changement', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'claim', plot: 3 });
    b.send({ t: 'visit', plot: 3 });
    a.send({ t: 'claim', plot: 6, move: true });
    assert.deepEqual(a.conn.last('homeResult'), {
      t: 'homeResult',
      op: 'claim',
      ok: true,
      plot: 6,
    });
    assert.deepEqual(b.conn.last('homes')?.homes, [{ plot: 6, owner: 'Alice' }]);
    assert.equal(b.conn.last('homeResult')?.op, 'evicted');
    assert.equal(a.conn.last('home')?.view.plot, 6);
  });

  it('décorer : le propriétaire et les visiteurs voient chaque changement', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'claim', plot: 3 });
    b.send({ t: 'visit', plot: 3 });
    assert.equal(b.conn.last('home')?.view.mine, false);
    a.send({ t: 'place', item: 'table', x: 3, z: 3, rot: 0 });
    assert.deepEqual(b.conn.last('home')?.view.furniture, [
      { uid: 1, id: 'table', x: 3, z: 3, rot: 0 },
    ]);
    assert.deepEqual(a.conn.last('home')?.view.furniture, [
      { uid: 1, id: 'table', x: 3, z: 3, rot: 0 },
    ]);
    assert.equal(
      a.conn.last('wallet')?.inventory.some((s) => s.id === 'table'),
      false,
    );
    // le visiteur ne peut pas décorer chez les autres
    b.send({ t: 'place', item: 'chair', x: 7, z: 3, rot: 0 });
    assert.equal(b.conn.last('homeResult')?.error, 'no-home');
    // et une fois sorti, il ne reçoit plus les changements
    b.send({ t: 'leaveHome' });
    const before = b.conn.of('home').length;
    a.send({ t: 'pickup', uid: 1 });
    assert.equal(b.conn.of('home').length, before);
    assert.deepEqual(a.conn.last('home')?.view.furniture, []);
  });

  it('accès : fermé ou réservé aux pseudos de la liste', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    const c = open('Claire', 'token-claire-0003');
    a.send({ t: 'claim', plot: 3 });
    a.send({ t: 'settings', perm: 'closed', allowed: [] });
    b.send({ t: 'visit', plot: 3 });
    assert.equal(b.conn.last('homeResult')?.error, 'locked');
    a.send({ t: 'settings', perm: 'friends', allowed: ['bobby'] });
    b.send({ t: 'visit', plot: 3 });
    assert.equal(b.conn.last('home')?.view.plot, 3);
    c.send({ t: 'visit', plot: 3 });
    assert.equal(c.conn.last('homeResult')?.error, 'locked');
    assert.equal(c.conn.of('home').length, 0);
    assert.deepEqual(a.conn.last('home')?.view.allowed, ['bobby']);
  });

  it('partir : les meubles reviennent, les visiteurs sont reconduits dehors, la maison se libère', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'claim', plot: 3 });
    a.send({ t: 'place', item: 'table', x: 3, z: 3, rot: 0 });
    b.send({ t: 'visit', plot: 3 });
    a.send({ t: 'release' });
    assert.equal(
      a.conn.last('wallet')?.inventory.some((s) => s.id === 'table'),
      true,
    );
    assert.deepEqual(b.conn.last('homes')?.homes, []);
    assert.equal(b.conn.last('homeResult')?.op, 'evicted');
    b.send({ t: 'claim', plot: 3 });
    assert.equal(b.conn.last('homeResult')?.ok, true);
  });

  it('courrier : la lettre arrive en direct, l’objet joint se récupère', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'claim', plot: 3 });
    // Bobby a un cadeau en poche
    b.send({ t: 'collect', coin: 0 });
    b.send({ t: 'buy', shop: 'pizza', rid: 1 });
    b.send({ t: 'mail', plot: 3, text: 'Bienvenue au village !', item: 'pizza' });
    assert.equal(b.conn.last('homeResult')?.ok, true);
    const box = a.conn.last('mailbox')!.mails;
    const letter = box.find((m) => m.from === 'Bobby')!;
    assert.deepEqual([letter.text, letter.item], ['Bienvenue au village !', 'pizza']);
    a.send({ t: 'mailTake', id: letter.id });
    assert.equal(
      a.conn.last('wallet')?.inventory.some((s) => s.id === 'pizza'),
      true,
    );
    assert.equal(
      a.conn.last('mailbox')?.mails.some((m) => m.from === 'Bobby'),
      false,
    );
    // pas plus de deux lettres d'affilée
    b.send({ t: 'mail', plot: 3, text: 'deux' });
    b.send({ t: 'mail', plot: 3, text: 'trois' });
    assert.equal(b.conn.last('homeResult')?.error, 'cooldown');
  });

  it('le propriétaire qui change de pseudo garde sa maison et l’écriteau suit', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'claim', plot: 3 });
    a.handle.close();
    open('Alicia', 'token-alice-0001');
    assert.deepEqual(b.conn.last('homes')?.homes, [{ plot: 3, owner: 'Alicia' }]);
  });

  it('vendre un objet des poches : 100 % du prix, accepté s’il y en a assez, refusé sinon', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'claim', plot: 3 }); // le kit d'emménagement : 2 chaises
    a.send({ t: 'sellItem', item: 'chair', qty: 1, rid: 5 });
    const ok = a.conn.last('wallet')!;
    assert.equal(ok.ok, true);
    assert.equal(ok.rid, 5);
    assert.equal(ok.money, ITEMS['chair']!.price);
    assert.equal(countItem(ok.inventory, 'chair'), 1);
    a.send({ t: 'sellItem', item: 'chair', qty: 4, rid: 6 });
    assert.deepEqual(
      [a.conn.last('wallet')!.ok, a.conn.last('wallet')!.error, a.conn.last('wallet')!.rid],
      [false, 'nothing', 6],
    );
    assert.equal(countItem(a.conn.last('wallet')!.inventory, 'chair'), 1);
  });

  it('animalerie : il faut une maison, de la place et des pièces ; l’animal rejoint la maison', () => {
    const { open, seed, store } = village();
    seed('Alice', 'token-alice-0001', { money: 60 });
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'adopt', kind: 'chat', rid: 1 });
    assert.equal(a.conn.last('wallet')?.error, 'no-home');
    assert.equal(a.conn.last('wallet')?.money, 60, 'rien n’est débité sans maison');
    a.send({ t: 'claim', plot: 3 });
    a.send({ t: 'adopt', kind: 'licorne', rid: 2 });
    assert.equal(a.conn.last('wallet')?.error, 'unknown');
    a.send({ t: 'adopt', kind: 'chat', rid: 3 });
    const w = a.conn.last('wallet')!;
    assert.equal(w.ok, true);
    assert.equal(w.money, 60 - 26);
    assert.equal(w.pet?.kind, 'chat');
    // la maison est renvoyée avec l'animal
    assert.deepEqual(a.conn.last('home')?.view.pets, [w.pet]);
    // …et il est gardé dans le profil
    a.handle.close();
    const again = open('Alice', 'token-alice-0001');
    again.send({ t: 'visit', plot: 3 });
    assert.deepEqual(
      again.conn.last('home')?.view.pets.map((p) => p.kind),
      ['chat'],
    );
    assert.equal(store.findByToken(hashToken('token-alice-0001'))?.pets.length, 1);
  });

  it('animalerie : solde insuffisant, et au plus quatre animaux', () => {
    const { open, seed } = village();
    seed('Alice', 'token-alice-0001', { money: 5 });
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'claim', plot: 3 });
    a.send({ t: 'adopt', kind: 'chien', rid: 1 });
    assert.equal(a.conn.last('wallet')?.error, 'funds');
    assert.equal(a.conn.last('wallet')?.money, 5);
    seed('Bobby', 'token-bobby-0002', { money: 500 });
    const b = open('Bobby', 'token-bobby-0002');
    b.send({ t: 'claim', plot: 4 });
    for (let i = 0; i < 4; i++) {
      now += 1000;
      b.send({ t: 'adopt', kind: 'hamster', rid: 10 + i });
      assert.equal(b.conn.last('wallet')?.ok, true, `animal ${i + 1}`);
    }
    now += 1000;
    b.send({ t: 'adopt', kind: 'hamster', rid: 20 });
    assert.equal(b.conn.last('wallet')?.error, 'pets-full');
    assert.equal(b.conn.last('wallet')?.money, 500 - 4 * 8);
  });

  it('déplacer un meuble : la maison est renvoyée, les poches ne changent pas', () => {
    const { open, seed } = village();
    seed('Alice', 'token-alice-0001', { inventory: [{ id: 'table', qty: 1 }] });
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'claim', plot: 3 });
    a.send({ t: 'place', item: 'table', x: 3, z: 3, rot: 0 });
    const uid = a.conn.last('home')!.view.furniture[0]!.uid;
    const wallets = a.conn.of('wallet').length;
    a.send({ t: 'moveFurniture', uid, x: 6, z: 4, rot: 1 });
    assert.deepEqual(
      a.conn.last('home')?.view.furniture.map((f) => [f.x, f.z, f.rot]),
      [[6, 4, 1]],
    );
    assert.equal(a.conn.last('homeResult')?.ok, true);
    assert.equal(a.conn.of('wallet').length, wallets, 'aucune opération sur les poches');
    // refus : hors de la pièce
    a.send({ t: 'moveFurniture', uid, x: 20, z: 4, rot: 0 });
    assert.equal(a.conn.last('homeResult')?.error, 'bounds');
    assert.deepEqual(
      a.conn.last('home')?.view.furniture.map((f) => [f.x, f.z]),
      [[6, 4]],
    );
  });

  it('plus d’établi : le message craft est refusé', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    a.handle.receive('{"t":"craft","recipe":"vase","rid":1}');
    assert.equal(a.conn.last('rejected')?.reason, 'protocol');
  });
});

describe('voitures', () => {
  const village = () => {
    const store = new MemoryStore();
    const h = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    const open = (name: string, token: string) => {
      const conn = new FakeConn();
      const handle = h.connect(conn);
      const send = (m: ClientMessage) => handle.receive(encode(m));
      send(hello(name, token));
      return { conn, send, handle };
    };
    return { h, open };
  };

  it('chaque joueur reçoit sa propre place de parking', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    const ca = a.conn.last('welcome')!.car;
    const cb = b.conn.last('welcome')!.car;
    assert.notDeepEqual(ca, cb);
    assert.deepEqual(ca, CAR_SLOTS[0]);
    assert.deepEqual(cb, CAR_SLOTS[1]);
  });

  it('les voitures des autres joueurs sont annoncées à l’arrivée et en direct', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    assert.deepEqual(b.conn.last('welcome')?.cars, [{ id: 1, ...CAR_SLOTS[0]! }]);
    assert.deepEqual(a.conn.last('car')?.car, { id: 2, ...CAR_SLOTS[1]! });
  });

  it('une voiture garée reste visible de tous, à la place choisie', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'park', x: 12.5, z: -4, h: 1.5 });
    assert.deepEqual(b.conn.last('car')?.car, { id: 1, x: 12.5, z: -4, h: 1.5 });
    assert.deepEqual(
      open('Claire', 'token-claire-0003')
        .conn.last('welcome')
        ?.cars.find((c) => c.id === 1),
      { id: 1, x: 12.5, z: -4, h: 1.5 },
    );
  });

  it('au volant, la voiture suit le joueur ; elle est retrouvée à la prochaine visite', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'move', x: 30, y: 0, z: 40, yaw: 2, st: 'car' });
    a.send({ t: 'move', x: 31, y: 0, z: 41, yaw: 2.1, st: 'car' });
    a.send({ t: 'park', x: 31, z: 41, h: 2.1 });
    a.handle.close();
    const again = open('Alice', 'token-alice-0001');
    assert.deepEqual(again.conn.last('welcome')?.car, { x: 31, z: 41, h: 2.1 });
  });

  it('à pied, la position du joueur ne déplace pas sa voiture', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'move', x: 99, y: 0, z: 99, yaw: 0, st: 'walk' });
    a.handle.close();
    assert.deepEqual(open('Alice', 'token-alice-0001').conn.last('welcome')?.car, CAR_SLOTS[0]);
  });
});

describe('vie sociale', () => {
  const village = (kit: { id: string; qty: number }[] = []) => {
    const store = new MemoryStore();
    const h = new Hub({ startingMoney: 0, now: () => now, store, starterKit: kit });
    const open = (name: string, token: string) => {
      const conn = new FakeConn();
      const handle = h.connect(conn);
      const send = (m: ClientMessage) => handle.receive(encode(m));
      send(hello(name, token));
      return { conn, send, handle, token };
    };
    const profile = (token: string) => store.findByToken(hashToken(token))!;
    /** crée un profil à l'avance (le Hub le retrouve à la connexion) */
    const seed = (name: string, token: string, patch: Partial<Profile>) =>
      store.create({
        ...newProfile(hashToken(token), name, nicknameKey(name), 0, now),
        ...patch,
      });
    return { h, open, store, profile, seed };
  };
  const stand = (c: { send(m: ClientMessage): void }, x: number, z: number) => c.send(move(x, z));
  const befriend = (
    a: ReturnType<ReturnType<typeof village>['open']>,
    b: typeof a,
    nameB: string,
    nameA: string,
  ) => {
    a.send({ t: 'friend', op: 'request', name: nameB });
    b.send({ t: 'friend', op: 'accept', name: nameA });
  };

  it('demande d’ami : l’autre est prévenu en direct, puis la liste est mise à jour des deux côtés', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'friend', op: 'request', name: 'bobby' });
    assert.deepEqual(b.conn.last('friends')?.state.requests, ['Alice']);
    assert.deepEqual(a.conn.last('friends')?.state.sent, ['Bobby']);
    assert.match(b.conn.last('notice')!.text, /Alice/);
    b.send({ t: 'friend', op: 'accept', name: 'Alice' });
    assert.deepEqual(a.conn.last('friends')?.state.friends, [
      { name: 'Bobby', online: true, id: 2 },
    ]);
    assert.deepEqual(b.conn.last('friends')?.state.friends, [
      { name: 'Alice', online: true, id: 1 },
    ]);
  });

  it('renvoie l’erreur quand la demande échoue', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    a.send({ t: 'friend', op: 'request', name: 'Personne' });
    assert.deepEqual(a.conn.last('friendResult'), {
      t: 'friendResult',
      op: 'request',
      ok: false,
      error: 'unknown',
      name: 'Personne',
    });
  });

  it('la présence des amis suit leur arrivée et leur départ', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    befriend(a, b, 'Bobby', 'Alice');
    b.handle.close();
    assert.equal(a.conn.last('friends')?.state.friends[0]?.online, false);
    const b2 = open('Bobby', 'token-bobby-0002');
    assert.equal(a.conn.last('friends')?.state.friends[0]?.online, true);
    assert.match(a.conn.last('notice')!.text, /Bobby est en ligne/);
    assert.equal(b2.conn.last('welcome')?.friends.friends[0]?.name, 'Alice');
  });

  it('rejoindre un ami : téléportation à côté de lui, refusée s’il n’est pas ami ou s’il est dans un bâtiment', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    const c = open('Claire', 'token-claire-0003');
    stand(a, 0, 0);
    stand(b, 40, 25);
    stand(c, 5, 5);
    a.send({ t: 'tpfriend', id: 2 });
    assert.equal(a.conn.last('friendResult')?.error, 'offline', 'pas encore amis');
    befriend(a, b, 'Bobby', 'Alice');
    a.send({ t: 'tpfriend', id: 2 });
    const tp = a.conn.last('teleport')!;
    assert.ok(Math.hypot(tp.x - 40, tp.z - 25) < 3);
    assert.equal(a.conn.last('friendResult')?.ok, true);
    stand(b, 3000, 3000); // Bobby est entré dans un bâtiment
    a.send({ t: 'tpfriend', id: 2 });
    assert.equal(a.conn.last('friendResult')?.error, 'far');
    a.send({ t: 'tpfriend', id: 3 });
    assert.equal(a.conn.last('friendResult')?.error, 'offline');
  });

  it('la maison réglée sur « amis » accueille les amis du propriétaire sans les inscrire', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'claim', plot: 2 });
    a.send({ t: 'settings', perm: 'friends', allowed: [] });
    b.send({ t: 'visit', plot: 2 });
    assert.equal(b.conn.last('homeResult')?.error, 'locked');
    befriend(a, b, 'Bobby', 'Alice');
    b.send({ t: 'visit', plot: 2 });
    assert.equal(b.conn.last('home')?.view.plot, 2);
  });

  it('émote : diffusée à tous, avec une cadence limitée et des noms connus seulement', () => {
    const { open } = village();
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    a.send({ t: 'emote', name: 'wave' });
    assert.deepEqual(b.conn.last('emote'), { t: 'emote', id: 1, name: 'wave' });
    a.send({ t: 'emote', name: 'wave' });
    a.send({ t: 'emote', name: 'wave' });
    a.send({ t: 'emote', name: 'wave' });
    assert.equal(b.conn.of('emote').length, 2, 'rafale de 2 puis limite');
    a.send({ t: 'emote', name: 'inconnue' });
    assert.equal(a.conn.closed, true, 'une émote inconnue est un message invalide');
    assert.equal(b.conn.of('emote').length, 2);
  });

  const tradeSetup = () => {
    const v = village();
    v.seed('Alice', 'token-alice-0001', { money: 20, inventory: [{ id: 'carpe', qty: 3 }] });
    v.seed('Bobby', 'token-bobby-0002', { money: 0 });
    const a = v.open('Alice', 'token-alice-0001');
    const b = v.open('Bobby', 'token-bobby-0002');
    stand(a, 10, 10);
    stand(b, 12, 10);
    return { ...v, a, b };
  };

  it('échange complet : invitation, offres, double confirmation, poches et pièces mises à jour', () => {
    const { a, b, profile } = tradeSetup();
    a.send({ t: 'trade', op: 'invite', id: 2 });
    assert.equal(a.conn.last('tradeState')?.state?.incoming, false);
    assert.equal(b.conn.last('tradeState')?.state?.incoming, true);
    b.send({ t: 'trade', op: 'accept' });
    assert.equal(a.conn.last('tradeState')?.state?.phase, 'open');
    a.send({ t: 'offer', items: [{ id: 'carpe', qty: 2 }], coins: 5 });
    assert.deepEqual(b.conn.last('tradeState')?.state?.theirs.items, [{ id: 'carpe', qty: 2 }]);
    a.send({ t: 'trade', op: 'confirm' });
    assert.equal(b.conn.last('tradeState')?.state?.theirs.confirmed, true);
    b.send({ t: 'trade', op: 'confirm' });
    assert.equal(a.conn.last('tradeState')?.event, 'done');
    assert.equal(b.conn.last('tradeState')?.state, null);
    assert.equal(profile(a.token).money, 15);
    assert.equal(profile(b.token).money, 5);
    assert.equal(b.conn.last('wallet')?.inventory.find((s) => s.id === 'carpe')?.qty, 2);
    assert.equal(a.conn.last('wallet')?.inventory.find((s) => s.id === 'carpe')?.qty, 1);
  });

  it('refuse d’inviter quelqu’un de trop loin ; le refus et l’annulation préviennent l’autre', () => {
    const { a, b } = tradeSetup();
    stand(b, 200, 10);
    a.send({ t: 'trade', op: 'invite', id: 2 });
    assert.equal(a.conn.last('tradeState')?.event, 'far');
    stand(b, 12, 10);
    a.send({ t: 'trade', op: 'invite', id: 2 });
    b.send({ t: 'trade', op: 'decline' });
    assert.equal(a.conn.last('tradeState')?.event, 'declined');
    a.send({ t: 'trade', op: 'invite', id: 2 });
    b.send({ t: 'trade', op: 'accept' });
    a.send({ t: 'trade', op: 'cancel' });
    assert.equal(b.conn.last('tradeState')?.event, 'cancelled');
    assert.equal(b.conn.last('tradeState')?.state, null);
  });

  it('un offre impossible est refusée sans fermer l’échange ; rien ne bouge', () => {
    const { a, b, profile } = tradeSetup();
    a.send({ t: 'trade', op: 'invite', id: 2 });
    b.send({ t: 'trade', op: 'accept' });
    a.send({ t: 'offer', items: [{ id: 'carpe', qty: 50 }], coins: 0 });
    const st = a.conn.last('tradeState')!;
    assert.equal(st.event, 'missing');
    assert.equal(st.state?.phase, 'open');
    a.send({ t: 'offer', items: [], coins: 999 });
    assert.equal(a.conn.last('tradeState')?.event, 'missing');
    assert.equal(profile(a.token).money, 20);
  });

  it('un joueur qui s’éloigne ou se déconnecte met fin à l’échange', () => {
    const { h, a, b } = tradeSetup();
    a.send({ t: 'trade', op: 'invite', id: 2 });
    b.send({ t: 'trade', op: 'accept' });
    stand(b, 300, 10);
    h.tick();
    assert.equal(a.conn.last('tradeState')?.event, 'far');
    stand(b, 12, 10);
    a.send({ t: 'trade', op: 'invite', id: 2 });
    b.send({ t: 'trade', op: 'accept' });
    b.handle.close();
    assert.equal(a.conn.last('tradeState')?.event, 'cancelled');
    a.send({ t: 'trade', op: 'invite', id: 2 });
    assert.equal(a.conn.last('tradeState')?.event, 'unknown');
  });

  it('les invitations sans réponse expirent', () => {
    const { h, a } = tradeSetup();
    a.send({ t: 'trade', op: 'invite', id: 2 });
    now += 31_000;
    h.tick();
    assert.equal(a.conn.last('tradeState')?.event, 'expired');
  });

  it('projet du village : dons débités, annoncés à tous, puis projet suivant', () => {
    const v = village();
    v.seed('Alice', 'token-alice-0001', { money: 500 });
    v.seed('Bobby', 'token-bobby-0002', { money: 3 });
    const a = v.open('Alice', 'token-alice-0001');
    const b = v.open('Bobby', 'token-bobby-0002');
    const profile = v.profile;
    a.send({ t: 'fund', amount: 100 });
    assert.equal(profile(a.token).money, 400);
    assert.deepEqual(b.conn.last('project')?.donor, { name: 'Alice', amount: 100 });
    assert.equal(b.conn.last('project')?.state.current?.funded, 100);
    a.send({ t: 'fund', amount: 100 });
    assert.match(b.conn.last('notice')!.text, /Kiosque/);
    assert.deepEqual(b.conn.last('project')?.state.done, ['kiosque']);
    assert.equal(b.conn.last('project')?.state.current?.id, 'guirlandes');
    // pas assez d'argent
    b.send({ t: 'fund', amount: 10 });
    assert.equal(b.conn.last('wallet')?.error, 'funds');
    assert.equal(profile(b.token).money, 3);
  });

  it('les amis et le projet survivent à un redémarrage du serveur', () => {
    const { open, store, seed } = village();
    seed('Alice', 'token-alice-0001', { money: 100 });
    const a = open('Alice', 'token-alice-0001');
    const b = open('Bobby', 'token-bobby-0002');
    befriend(a, b, 'Bobby', 'Alice');
    a.send({ t: 'fund', amount: 40 });
    const h2 = new Hub({ startingMoney: 0, now: () => now, store, starterKit: [] });
    const conn = new FakeConn();
    const hd = h2.connect(conn);
    hd.receive(encode(hello('Alice', 'token-alice-0001')));
    const w = conn.last('welcome')!;
    assert.equal(w.friends.friends[0]?.name, 'Bobby');
    assert.equal(w.project.current?.funded, 40);
  });
});
