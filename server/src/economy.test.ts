import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { buy, collect, earn, spend } from './economy';
import { newProfile, type Profile } from './store';

let p: Profile;
beforeEach(() => {
  p = newProfile('hash', 'Alice', 'alice', 0, 0);
});

describe('dépenses', () => {
  it('refuse si le solde est insuffisant et ne passe jamais en négatif', () => {
    p.money = 2;
    assert.deepEqual(spend(p, 3), { ok: false, error: 'funds' });
    assert.equal(p.money, 2);
    assert.deepEqual(spend(p, 2), { ok: true });
    assert.equal(p.money, 0);
  });

  it('refuse les montants invalides', () => {
    p.money = 10;
    for (const a of [0, -1, 1.5, NaN]) assert.equal(spend(p, a).ok, false);
    assert.equal(p.money, 10);
  });
});

describe('récompenses', () => {
  it('accepte une source connue dans la limite de son plafond', () => {
    assert.deepEqual(earn(p, 'quest:facteur', 5, 1000), { ok: true });
    assert.equal(p.money, 5);
    assert.equal(earn(p, 'quest:autre', 21, 1000).ok, false);
  });

  it('refuse une source inconnue', () => {
    assert.deepEqual(earn(p, 'hack:moi', 5, 0), { ok: false, error: 'unknown' });
    assert.equal(p.money, 0);
  });

  it('impose un délai entre deux réclamations de la même source', () => {
    assert.equal(earn(p, 'npc:Rita', 1, 0).ok, true);
    assert.deepEqual(earn(p, 'npc:Rita', 1, 60_000), { ok: false, error: 'cooldown' });
    assert.equal(earn(p, 'npc:Rita', 1, 25 * 3600_000).ok, true);
    assert.equal(earn(p, 'npc:Marc', 1, 60_000).ok, true);
  });

  it('plafonne les gains par heure glissante', () => {
    let now = 0;
    let total = 0;
    for (let i = 0; i < 20; i++) {
      now += 1000;
      if (earn(p, `quest:q${i}`, 20, now).ok) total += 20;
    }
    assert.equal(total, 120);
    assert.deepEqual(earn(p, 'quest:encore', 1, now), { ok: false, error: 'limit' });
    // une heure plus tard, c'est de nouveau possible
    assert.equal(earn(p, 'quest:plus-tard', 1, now + 3600_000 + 1).ok, true);
  });
});

describe('pièces dorées', () => {
  it('ne rapporte qu’une fois par pièce', () => {
    assert.deepEqual(collect(p, 4), { ok: true });
    assert.deepEqual(collect(p, 4), { ok: false, error: 'duplicate' });
    assert.equal(p.money, 1);
    assert.deepEqual(collect(p, 4000), { ok: false, error: 'unknown' });
  });
});

describe('achats', () => {
  it('débite le prix du catalogue et remplit les poches', () => {
    p.money = 2;
    assert.deepEqual(buy(p, 'bakery'), { ok: true, item: 'baguette' });
    assert.deepEqual(buy(p, 'bakery'), { ok: true, item: 'baguette' });
    assert.equal(p.money, 0);
    assert.deepEqual(p.inventory, [{ id: 'baguette', qty: 2 }]);
    assert.deepEqual(buy(p, 'bakery'), { ok: false, error: 'funds' });
  });

  it('refuse un commerce sans article et des poches pleines (sans débiter)', () => {
    p.money = 5;
    assert.deepEqual(buy(p, 'bank'), { ok: false, error: 'unknown' });
    p.inventory = Array.from({ length: 20 }, (_, i) => ({ id: `autre${i}`, qty: 1 }));
    assert.deepEqual(buy(p, 'pizza'), { ok: false, error: 'full' });
    assert.equal(p.money, 5);
  });
});
