import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { MAX_FRIENDS, PROJECTS, TRADE_INVITE_MS, TRADE_RANGE, countItem } from '@rivecourt/shared';
import { Friends, Trades, VillageProject, type Trader } from './social';
import { MemoryStore, SqliteStore, newProfile, type Profile, type ProfileStore } from './store';

const make = (store: ProfileStore, name: string): Profile => {
  const p = newProfile(`hash-${name}`, name, name.toLowerCase(), 0, 0);
  store.create(p);
  return p;
};

describe('amis', () => {
  let store: ProfileStore;
  let friends: Friends;
  let alice: Profile, bob: Profile, claire: Profile;
  beforeEach(() => {
    store = new MemoryStore();
    friends = new Friends(store);
    alice = make(store, 'Alice');
    bob = make(store, 'Bob');
    claire = make(store, 'Claire');
  });

  it('une demande puis une acceptation créent une amitié réciproque', () => {
    assert.equal(friends.request(alice, 'bob').ok, true);
    assert.deepEqual(friends.state('hash-Bob', () => undefined).requests, ['Alice']);
    assert.deepEqual(friends.state('hash-Alice', () => undefined).sent, ['Bob']);
    assert.equal(friends.accept(bob, 'Alice').ok, true);
    assert.equal(friends.areFriends('hash-Alice', 'hash-Bob'), true);
    assert.equal(friends.areFriends('hash-Bob', 'hash-Alice'), true);
    assert.deepEqual(friends.state('hash-Bob', () => undefined).requests, []);
  });

  it('une demande croisée vaut acceptation', () => {
    friends.request(alice, 'Bob');
    const r = friends.request(bob, 'Alice');
    assert.equal(r.ok && r.accepted, true);
    assert.equal(friends.areFriends('hash-Alice', 'hash-Bob'), true);
  });

  it('refuse soi-même, un inconnu, un doublon et une demande déjà envoyée', () => {
    assert.deepEqual(friends.request(alice, 'Alice'), { ok: false, error: 'self' });
    assert.deepEqual(friends.request(alice, 'Zorro'), { ok: false, error: 'unknown' });
    friends.request(alice, 'Bob');
    assert.deepEqual(friends.request(alice, 'Bob'), { ok: false, error: 'pending' });
    friends.accept(bob, 'Alice');
    assert.deepEqual(friends.request(alice, 'Bob'), { ok: false, error: 'already' });
  });

  it('on ne peut accepter qu’une demande reçue', () => {
    assert.deepEqual(friends.accept(bob, 'Alice'), { ok: false, error: 'no-request' });
    friends.request(alice, 'Bob');
    assert.deepEqual(friends.accept(claire, 'Alice'), { ok: false, error: 'no-request' });
  });

  it('refuser supprime la demande ; retirer supprime l’amitié des deux côtés', () => {
    friends.request(alice, 'Bob');
    assert.equal(friends.decline(bob, 'Alice').ok, true);
    assert.deepEqual(friends.state('hash-Bob', () => undefined).requests, []);
    friends.request(alice, 'Bob');
    friends.accept(bob, 'Alice');
    assert.equal(friends.remove(alice, 'Bob').ok, true);
    assert.equal(friends.areFriends('hash-Bob', 'hash-Alice'), false);
    assert.deepEqual(friends.remove(alice, 'Bob'), { ok: false, error: 'not-friend' });
  });

  it('affiche la présence : les amis en ligne d’abord', () => {
    for (const n of ['Bob', 'Claire']) {
      friends.request(alice, n);
      friends.accept(n === 'Bob' ? bob : claire, 'Alice');
    }
    const s = friends.state('hash-Alice', (h) => (h === 'hash-Claire' ? 7 : undefined));
    assert.deepEqual(s.friends, [
      { name: 'Claire', online: true, id: 7 },
      { name: 'Bob', online: false },
    ]);
  });

  it('limite le nombre d’amis', () => {
    for (let i = 0; i < MAX_FRIENDS; i++) {
      const p = make(store, `Ami${String(i).padStart(2, '0')}`);
      friends.request(alice, p.name);
      friends.accept(p, 'Alice');
    }
    assert.deepEqual(friends.request(alice, 'Bob'), { ok: false, error: 'limit' });
  });

  it('survit à un redémarrage (SQLite)', () => {
    const db = new SqliteStore(':memory:');
    const a = make(db, 'Alice');
    const b = make(db, 'Bob');
    const f = new Friends(db);
    f.request(a, 'Bob');
    assert.deepEqual(new Friends(db).state('hash-Bob', () => undefined).requests, ['Alice']);
    f.accept(b, 'Alice');
    assert.equal(new Friends(db).areFriends('hash-Alice', 'hash-Bob'), true);
    db.close();
  });
});

describe('échanges', () => {
  let now = 0;
  let trades: Trades;
  let a: Trader, b: Trader;
  beforeEach(() => {
    now = 1000;
    trades = new Trades(() => now);
    const pa = newProfile('ha', 'Alice', 'alice', 0, 0);
    const pb = newProfile('hb', 'Bob', 'bob', 0, 0);
    pa.inventory = [
      { id: 'carpe', qty: 3 },
      { id: 'rod', qty: 1, dur: 5 },
    ];
    pa.money = 10;
    pb.inventory = [{ id: 'pizza', qty: 2 }];
    pb.money = 4;
    a = { id: 1, name: 'Alice', profile: pa, pos: { x: 0, z: 0 } };
    b = { id: 2, name: 'Bob', profile: pb, pos: { x: 3, z: 4 } };
  });

  const openTrade = () => {
    trades.invite(a, b);
    trades.accept(b);
  };

  it('invitation puis acceptation ouvrent l’échange', () => {
    const r = trades.invite(a, b);
    assert.equal(r.ok && r.trade.phase, 'invited');
    assert.equal(trades.accept(a).ok, false, 'l’invitant ne peut pas accepter pour l’autre');
    const ok = trades.accept(b);
    assert.equal(ok.ok && ok.trade.phase, 'open');
  });

  it('refuse trop loin, déjà occupé, ou soi-même', () => {
    b.pos = { x: TRADE_RANGE + 1, z: 0 };
    assert.deepEqual(trades.invite(a, b), { ok: false, error: 'far' });
    b.pos = { x: 1, z: 1 };
    trades.invite(a, b);
    const c: Trader = {
      id: 3,
      name: 'Claire',
      profile: newProfile('hc', 'Claire', 'claire', 0, 0),
      pos: { x: 0, z: 0 },
    };
    assert.deepEqual(trades.invite(c, b), { ok: false, error: 'busy' });
    assert.deepEqual(trades.invite(a, a), { ok: false, error: 'self' });
  });

  it('échange objets et pièces quand les deux confirment', () => {
    openTrade();
    assert.equal(trades.offer(a, [{ id: 'carpe', qty: 2 }], 5).ok, true);
    assert.equal(trades.offer(b, [{ id: 'pizza', qty: 1 }], 0).ok, true);
    assert.equal(trades.confirm(a).ok, true);
    const done = trades.confirm(b);
    assert.equal(done.ok && done.done, true);
    assert.equal(countItem(a.profile.inventory, 'carpe'), 1);
    assert.equal(countItem(a.profile.inventory, 'pizza'), 1);
    assert.equal(countItem(b.profile.inventory, 'carpe'), 2);
    assert.equal(countItem(b.profile.inventory, 'pizza'), 1);
    assert.deepEqual([a.profile.money, b.profile.money], [5, 9]);
    assert.equal(trades.tradeOf(1), undefined, 'l’échange est terminé');
  });

  it('modifier son offre annule les confirmations', () => {
    openTrade();
    trades.offer(a, [{ id: 'carpe', qty: 1 }], 0);
    trades.confirm(a);
    trades.confirm(b);
    // déjà exécuté ici ; refaisons : B confirme, puis A change son offre
    openTrade();
    trades.offer(a, [{ id: 'carpe', qty: 1 }], 0);
    trades.confirm(b);
    trades.offer(a, [{ id: 'carpe', qty: 2 }], 0);
    const view = trades.view(trades.tradeOf(1)!, 1);
    assert.equal(view.theirs.confirmed, false);
    assert.equal(view.mine.confirmed, false);
  });

  it('refuse ce qu’on n’a pas, les outils et un solde insuffisant', () => {
    openTrade();
    assert.deepEqual(trades.offer(a, [{ id: 'carpe', qty: 9 }], 0), {
      ok: false,
      error: 'missing',
    });
    assert.deepEqual(trades.offer(a, [{ id: 'rod', qty: 1 }], 0), { ok: false, error: 'invalid' });
    assert.deepEqual(trades.offer(a, [{ id: 'inconnu', qty: 1 }], 0), {
      ok: false,
      error: 'invalid',
    });
    assert.deepEqual(trades.offer(a, [], 99), { ok: false, error: 'missing' });
  });

  it('tout ou rien : poches pleines chez le receveur, rien ne bouge', () => {
    openTrade();
    b.profile.inventory = Array.from({ length: 20 }, (_, i) => ({ id: `objet${i}`, qty: 1 }));
    trades.offer(a, [{ id: 'carpe', qty: 1 }], 3);
    trades.confirm(a);
    const r = trades.confirm(b);
    assert.deepEqual(r, { ok: false, error: 'full' });
    assert.equal(countItem(a.profile.inventory, 'carpe'), 3);
    assert.equal(a.profile.money, 10);
    assert.equal(b.profile.money, 4);
  });

  it('un objet qui disparaît des poches pendant l’échange fait échouer sans rien déplacer', () => {
    openTrade();
    trades.offer(a, [{ id: 'carpe', qty: 3 }], 0);
    a.profile.inventory = [];
    trades.confirm(a);
    assert.deepEqual(trades.confirm(b), { ok: false, error: 'missing' });
    assert.equal(b.profile.inventory.length, 1);
  });

  it('annule l’échange et expire les invitations ou les joueurs éloignés', () => {
    trades.invite(a, b);
    assert.equal(trades.close(2)?.a.id, 1);
    assert.equal(trades.tradeOf(1), undefined);
    trades.invite(a, b);
    now += TRADE_INVITE_MS + 1;
    assert.equal(trades.expire().length, 1);
    openTrade();
    b.pos = { x: 200, z: 0 };
    assert.equal(trades.expire().length, 1);
  });
});

describe('projet du village', () => {
  let store: ProfileStore;
  let project: VillageProject;
  let alice: Profile;
  beforeEach(() => {
    store = new MemoryStore();
    project = new VillageProject(store);
    alice = make(store, 'Alice');
    alice.money = 1000;
  });

  it('commence par le premier projet', () => {
    const s = project.state();
    assert.deepEqual(s.done, []);
    assert.deepEqual(s.current, { id: PROJECTS[0]!.id, funded: 0, cost: PROJECTS[0]!.cost });
  });

  it('prélève les dons et plafonne à ce qu’il reste à financer', () => {
    assert.deepEqual(project.fund(alice, 50), { ok: true, given: 50 });
    assert.equal(alice.money, 950);
    assert.equal(project.state().current?.funded, 50);
    for (let i = 0; i < 3; i++) project.fund(alice, 50);
    const last = project.fund(alice, 100); // il ne reste que 0... le projet suivant commence
    assert.equal(last.ok, true);
  });

  it('termine un projet, puis passe au suivant avec une jauge à zéro', () => {
    let completed: string | undefined;
    while (!completed) {
      const r = project.fund(alice, 100);
      assert.equal(r.ok, true);
      if (r.ok && r.completed) completed = r.completed.id;
    }
    assert.equal(completed, PROJECTS[0]!.id);
    const s = project.state();
    assert.deepEqual(s.done, [PROJECTS[0]!.id]);
    assert.equal(s.current?.id, PROJECTS[1]!.id);
    assert.equal(s.current?.funded, 0);
    assert.equal(alice.money, 1000 - PROJECTS[0]!.cost, 'pas de pièce perdue au-delà du coût');
  });

  it('refuse sans argent, montant invalide, ou quand tout est fini', () => {
    alice.money = 2;
    assert.deepEqual(project.fund(alice, 5), { ok: false, error: 'funds' });
    assert.deepEqual(project.fund(alice, 0), { ok: false, error: 'unknown' });
    alice.money = 10_000;
    for (let i = 0; i < 30; i++) project.fund(alice, 100);
    assert.equal(project.state().current, undefined);
    assert.deepEqual(project.fund(alice, 5), { ok: false, error: 'unknown' });
  });

  it('classe les meilleurs donateurs et se souvient de tout après un redémarrage', () => {
    const bob = make(store, 'Bob');
    bob.money = 100;
    project.fund(alice, 30);
    project.fund(bob, 60);
    assert.deepEqual(project.state().top, [
      { name: 'Bob', total: 60 },
      { name: 'Alice', total: 30 },
    ]);
    assert.deepEqual(new VillageProject(store).state().current?.funded, 90);
  });
});
