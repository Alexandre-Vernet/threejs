import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import {
  PROTOCOL_VERSION,
  encode,
  type ClientMessage,
  type ServerMessage,
} from '@rivecourt/shared';
import { runBackup } from './backup';
import { WorldClock } from './clock';
import { Hub, type Connection, type Handle } from './hub';
import { Moderation, parseCommand } from './moderation';
import { MemoryStore, SqliteStore, hashToken, type ProfileStore } from './store';

describe('commandes de modération (lecture)', () => {
  it('lit les arguments, les pseudos entre guillemets et les valeurs par défaut', () => {
    assert.deepEqual(parseCommand('/mute Bob'), { cmd: 'mute', name: 'Bob', minutes: 10 });
    assert.deepEqual(parseCommand('/mute "Jean Paul" 5'), {
      cmd: 'mute',
      name: 'Jean Paul',
      minutes: 5,
    });
    assert.deepEqual(parseCommand('/ban Bob insultes répétées'), {
      cmd: 'ban',
      name: 'Bob',
      hours: 24,
      reason: 'insultes répétées',
    });
    assert.deepEqual(parseCommand('/ban Bob 0 triche'), {
      cmd: 'ban',
      name: 'Bob',
      hours: 0,
      reason: 'triche',
    });
    assert.deepEqual(parseCommand('/announce Fête ce soir !'), {
      cmd: 'announce',
      text: 'Fête ce soir !',
    });
    assert.equal(parseCommand('bonjour'), null);
    assert.equal(parseCommand('/give Bob beaucoup')?.cmd, 'usage');
    assert.equal(parseCommand('/xyz')?.cmd, 'unknown');
    // les anciennes commandes françaises n'existent plus
    assert.equal(parseCommand('/muet Bob')?.cmd, 'unknown');
    assert.equal(parseCommand('/aide')?.cmd, 'unknown');
  });

  it('comprend les pseudos à espaces sans guillemets, en prenant le plus long pseudo connu', () => {
    const known = new Set(['Jean', 'Jean Paul', 'Marie Anne Claire']);
    const isName = (n: string) => known.has(n);
    assert.deepEqual(parseCommand('/mute Jean Paul 5', isName), {
      cmd: 'mute',
      name: 'Jean Paul',
      minutes: 5,
    });
    assert.deepEqual(parseCommand('/mute Jean 5', isName), {
      cmd: 'mute',
      name: 'Jean',
      minutes: 5,
    });
    assert.deepEqual(parseCommand('/kick Jean Paul triche', isName), {
      cmd: 'kick',
      name: 'Jean Paul',
      reason: 'triche',
    });
    assert.deepEqual(parseCommand('/ban Marie Anne Claire 2 insultes', isName), {
      cmd: 'ban',
      name: 'Marie Anne Claire',
      hours: 2,
      reason: 'insultes',
    });
    assert.deepEqual(parseCommand('/give Jean Paul 50', isName), {
      cmd: 'give',
      name: 'Jean Paul',
      amount: 50,
    });
    assert.deepEqual(parseCommand('/tp Jean Paul', isName), { cmd: 'goto', name: 'Jean Paul' });
    assert.deepEqual(parseCommand('/unban Jean Paul', isName), { cmd: 'unban', name: 'Jean Paul' });
    // « Jean » suivi d'une raison qui n'est pas un pseudo : on ne mange pas la raison
    assert.deepEqual(parseCommand('/kick Jean spam répété', isName), {
      cmd: 'kick',
      name: 'Jean',
      reason: 'spam répété',
    });
    // pseudo inconnu : le premier mot (le serveur dira qu'il n'est pas en ligne)
    assert.deepEqual(parseCommand('/mute Inconnu 5', isName), {
      cmd: 'mute',
      name: 'Inconnu',
      minutes: 5,
    });
    // les guillemets marchent toujours
    assert.deepEqual(parseCommand('/mute "Jean Paul" 7'), {
      cmd: 'mute',
      name: 'Jean Paul',
      minutes: 7,
    });
  });
});

describe('bannissements', () => {
  it('expirent tout seuls et survivent à un redémarrage (base SQLite)', () => {
    let now = 1000;
    const store = new SqliteStore(':memory:');
    const m = new Moderation(store, () => now);
    m.ban({ hash: 'h1', name: 'Bob', ip: '1.2.3.4', until: 5000, reason: 'test', by: 'Admin' });
    assert.equal(m.banOf('h1')?.name, 'Bob');
    assert.equal(m.banOf('autre', '1.2.3.4')?.name, 'Bob', 'même adresse');
    const reopened = new Moderation(store, () => now);
    assert.equal(reopened.banOf('h1')?.reason, 'test');
    now = 6000;
    assert.equal(reopened.banOf('h1'), undefined);
    assert.equal(reopened.log(10, 'ban').length, 1);
  });
});

// ---------------------------------------------------------------------------------------------------

class FakeConn implements Connection {
  received: ServerMessage[] = [];
  closed = false;
  send(msg: ServerMessage) {
    this.received.push(msg);
  }
  close() {
    this.closed = true;
  }
  last<T extends ServerMessage['t']>(t: T) {
    return this.received.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t).at(-1);
  }
}

describe('administration sur le serveur', () => {
  let now = 0;
  let hub: Hub;
  let store: ProfileStore;
  const ADMIN = 'code-admin-secret-1';
  const join = (name: string, token = `token-${name}-0000`, ip = `10.0.0.${name.length}`) => {
    const conn = new FakeConn();
    const handle: Handle = hub.connect(conn, { ip });
    const send = (m: ClientMessage) => handle.receive(encode(m));
    send({ t: 'hello', v: PROTOCOL_VERSION, name, avatar: 0, token });
    return { conn, handle, send };
  };
  const say = (c: { send: (m: ClientMessage) => void }, text: string) => {
    now += 2000; // reste sous la limite de débit du chat
    c.send({ t: 'chat', text });
  };

  beforeEach(() => {
    now = Date.UTC(2026, 11, 27, 12);
    store = new MemoryStore();
    hub = new Hub(
      { now: () => now, store, adminHashes: [hashToken(ADMIN)] },
      new WorldClock({ now: () => now }),
    );
  });

  it('l’accueil dit qui est administrateur (seul à pouvoir voler)', () => {
    assert.equal(join('Bob').conn.last('welcome')!.admin, false);
    assert.equal(join('Modo', ADMIN).conn.last('welcome')!.admin, true);
  });

  it('refuse les commandes aux joueurs ordinaires (et ne les diffuse pas)', () => {
    const bob = join('Bob');
    const alice = join('Alice');
    say(bob, '/kick Alice');
    assert.match(bob.conn.last('notice')!.text, /inconnue/);
    assert.equal(alice.conn.closed, false);
    assert.equal(alice.conn.last('chat'), undefined);
  });

  it('/help : un joueur ordinaire ne voit pas les commandes d’administration, un administrateur les voit', () => {
    const bob = join('Bob');
    const admin = join('Modo', ADMIN);
    say(bob, '/help');
    const bobLines = bob.conn.received
      .filter((m) => m.t === 'notice')
      .map((m) => (m as { text: string }).text);
    assert.ok(bobLines.some((l) => l.startsWith('/help')));
    assert.ok(bobLines.some((l) => l.startsWith('/who')));
    assert.ok(
      !bobLines.some((l) =>
        ['/ban', '/kick', '/mute', '/give', '/tp', '/announce'].some((c) => l.includes(c)),
      ),
      bobLines.join(' | '),
    );
    say(admin, '/help');
    const adminLines = admin.conn.received
      .filter((m) => m.t === 'notice')
      .map((m) => (m as { text: string }).text);
    for (const c of [
      '/ban',
      '/kick',
      '/mute',
      '/give',
      '/tp',
      '/announce',
      '/unban',
      '/banlist',
      '/reports',
    ])
      assert.ok(
        adminLines.some((l) => l.includes(c)),
        `${c} manque dans l'aide admin`,
      );
  });

  it('/who : un joueur ordinaire ne voit que les pseudos, pas les adresses', () => {
    const bob = join('Bob');
    join('Alice');
    say(bob, '/who');
    const text = bob.conn.last('notice')!.text;
    assert.match(text, /Bob/);
    assert.match(text, /Alice/);
    assert.ok(!text.includes('10.0.0'));
  });

  it('les commandes visent un pseudo à espaces, sans guillemets', () => {
    const admin = join('Modo', ADMIN);
    const jp = join('Jean Paul');
    say(admin, '/kick Jean Paul spam');
    assert.equal(jp.conn.last('rejected')?.reason, 'kicked');
    const ma = join('Marie Anne');
    say(admin, '/ban Marie Anne 1 test');
    assert.equal(ma.conn.last('rejected')?.reason, 'banned');
    say(admin, '/unban Marie Anne');
    assert.match(admin.conn.last('notice')!.text, /n'est plus banni/);
  });

  it('un administrateur annonce, réduit au silence, expulse', () => {
    const admin = join('Modo', ADMIN);
    const bob = join('Bob');
    say(admin, '/announce Bienvenue à tous');
    assert.equal(bob.conn.last('notice')?.text, '📢 Bienvenue à tous');
    say(admin, '/mute Bob 5');
    say(bob, 'coucou');
    assert.match(bob.conn.last('notice')!.text, /silence|désactivé/);
    say(admin, '/kick Bob spam');
    assert.equal(bob.conn.last('rejected')?.reason, 'kicked');
    assert.equal(bob.conn.closed, true);
  });

  it('un joueur banni ne peut plus revenir, même sous un autre pseudo, jusqu’à la grâce', () => {
    const admin = join('Modo', ADMIN);
    const bob = join('Bob');
    say(admin, '/ban Bob 2 insultes');
    assert.equal(bob.conn.last('rejected')?.reason, 'banned');
    assert.match(bob.conn.last('rejected')!.detail!, /insultes/);
    const again = join('Robert', 'token-Bob-0000', '10.0.9.9');
    assert.equal(again.conn.last('rejected')?.reason, 'banned');
    say(admin, '/unban Bob');
    const back = join('Bob');
    assert.equal(back.conn.last('welcome')?.name, 'Bob');
  });

  it('le bannissement expire', () => {
    const admin = join('Modo', ADMIN);
    join('Bob');
    say(admin, '/ban Bob 1 test');
    now += 3_700_000;
    assert.ok(join('Bob').conn.last('welcome'));
  });

  it('les signalements sont consignés pour la modération', () => {
    const admin = join('Modo', ADMIN);
    const bob = join('Bob');
    const welcome = bob.conn.last('welcome')!;
    const alice = join('Alice');
    alice.send({ t: 'report', id: welcome.id, reason: 'propos déplacés' });
    say(admin, '/reports');
    assert.match(admin.conn.last('notice')!.text, /Alice → Bob : propos déplacés/);
    assert.ok(hub.status().log.some((e) => e.action === 'report'));
  });

  it('libère la maison d’un joueur absent depuis longtemps (meubles rendus)', () => {
    const bob = join('Bob');
    bob.send({ t: 'claim', plot: 3 });
    bob.handle.close();
    assert.equal(hub.releaseInactiveHomes(60), 0, 'absent depuis peu : la maison reste');
    now += 61 * 86_400_000;
    assert.equal(hub.releaseInactiveHomes(60), 1);
    assert.equal(store.homes().length, 0);
    const p = store.findByToken(hashToken('token-Bob-0000'))!;
    assert.ok(p.inventory.length > 1, 'le kit de meubles revient dans les poches');
  });
});

describe('sauvegardes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rv-backup-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('écrivent une copie lisible de la base et ne gardent que les plus récentes', () => {
    const store = new SqliteStore(join(dir, 'live.db'));
    store.setState('cle', 'valeur');
    const out = join(dir, 'backups');
    let path = '';
    for (let i = 0; i < 4; i++) path = runBackup(store, out, 2, Date.UTC(2026, 11, 27, i))!;
    assert.equal(readdirSync(out).length, 2);
    assert.ok(existsSync(path));
    const copy = new SqliteStore(path);
    assert.equal(copy.getState('cle'), 'valeur');
    copy.close();
    store.close();
  });

  it('ne font rien sans base SQLite', () => {
    assert.equal(runBackup(new MemoryStore(), join(dir, 'mem'), 2), null);
  });
});
