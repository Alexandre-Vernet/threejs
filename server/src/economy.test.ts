import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { QUEST_REWARDS, countItem } from '@rivecourt/shared';
import { buy, claimQuest, collect, discard, donate, earn, spend } from './economy';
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
    assert.deepEqual(earn(p, 'event:pluie', 5, 1000), { ok: true });
    assert.equal(p.money, 5);
    assert.equal(earn(p, 'event:autre', 6, 1000).ok, false);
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
    for (let i = 0; i < 30; i++) {
      now += 1000;
      if (earn(p, `event:e${i}`, 5, now).ok) total += 5;
    }
    assert.equal(total, 120);
    assert.deepEqual(earn(p, 'event:encore', 1, now), { ok: false, error: 'limit' });
    // une heure plus tard, c'est de nouveau possible
    assert.equal(earn(p, 'event:plus-tard', 1, now + 3600_000 + 1).ok, true);
  });
});

describe('quêtes', () => {
  it('verse la récompense de la table, une seule fois par profil', () => {
    assert.deepEqual(earn(p, 'quest:pompier', 4, 0), { ok: true });
    assert.equal(p.money, 4);
    assert.deepEqual(p.questsDone, ['pompier']);
    assert.deepEqual(earn(p, 'quest:pompier', 4, 10_000_000), { ok: false, error: 'duplicate' });
    assert.equal(p.money, 4);
  });

  it('refuse un montant différent de la table et une quête inconnue', () => {
    assert.deepEqual(earn(p, 'quest:pompier', 20, 0), { ok: false, error: 'unknown' });
    assert.deepEqual(earn(p, 'quest:pompier', 1, 0), { ok: false, error: 'unknown' });
    assert.deepEqual(earn(p, 'quest:inventee', 2, 0), { ok: false, error: 'unknown' });
    assert.equal(p.money, 0);
    assert.deepEqual(p.questsDone, []);
  });

  it('les quêtes ne comptent pas dans le plafond horaire des autres gains', () => {
    for (const id of ['croissants', 'ordonnance', 'bouquet', 'gertrude'])
      assert.equal(claimQuest(p, id).ok, true);
    assert.equal(earn(p, 'event:x', 5, 0).ok, true);
  });

  it('le total de toutes les quêtes est borné', () => {
    let total = 0;
    for (const [id, reward] of Object.entries(QUEST_REWARDS)) {
      assert.equal(claimQuest(p, id).ok, true);
      total += reward;
    }
    assert.equal(p.money, total);
    // une fois toutes terminées, plus rien à gagner de ce côté
    for (const id of Object.keys(QUEST_REWARDS)) assert.equal(claimQuest(p, id).ok, false);
    assert.ok(total <= 60);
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

  it('vend la décoration dans cinq commerces, chacun avec ses rayons', () => {
    p.money = 200;
    assert.deepEqual(buy(p, 'antiques', 'sofa_red'), { ok: true, item: 'sofa_red' });
    assert.deepEqual(buy(p, 'antiques', 'curtain_blue'), { ok: true, item: 'curtain_blue' });
    assert.deepEqual(buy(p, 'hardware', 'chandelier'), { ok: true, item: 'chandelier' });
    assert.deepEqual(buy(p, 'hardware', 'computer'), { ok: true, item: 'computer' });
    assert.deepEqual(buy(p, 'florist', 'monstera'), { ok: true, item: 'monstera' });
    assert.deepEqual(buy(p, 'books', 'desk'), { ok: true, item: 'desk' });
    assert.deepEqual(buy(p, 'toys', 'teddy'), { ok: true, item: 'teddy' });
    assert.equal(p.money, 200 - 14 - 6 - 18 - 22 - 6 - 12 - 6);
    // un article d'un autre commerce n'est pas à vendre ici
    assert.deepEqual(buy(p, 'florist', 'desk'), { ok: false, error: 'unknown' });
    assert.deepEqual(buy(p, 'antiques', 'chandelier'), { ok: false, error: 'unknown' });
  });

  it('refuse un commerce sans article et des poches pleines (sans débiter)', () => {
    p.money = 5;
    assert.deepEqual(buy(p, 'bank'), { ok: false, error: 'unknown' });
    p.inventory = Array.from({ length: 20 }, (_, i) => ({ id: `autre${i}`, qty: 1 }));
    assert.deepEqual(buy(p, 'pizza'), { ok: false, error: 'full' });
    assert.equal(p.money, 5);
  });
});

describe('musée', () => {
  it('retire le spécimen des poches et verse la récompense', () => {
    p.inventory = [{ id: 'carpe', qty: 2 }];
    assert.deepEqual(donate(p, 'carpe'), { ok: true, gained: 6 }); // carpe : 3 × 2
    assert.deepEqual(p.inventory, [{ id: 'carpe', qty: 1 }]);
    assert.equal(p.money, 6);
  });

  it('la récompense minimale est de 3 pièces', () => {
    p.inventory = [{ id: 'mure', qty: 1 }]; // mûre : 1 × 2 = 2 → 3
    assert.deepEqual(donate(p, 'mure'), { ok: true, gained: 3 });
    assert.deepEqual(p.inventory, []);
  });

  it('refuse ce que l’on n’a pas, ce qui ne s’expose pas et ce qui n’existe pas', () => {
    assert.deepEqual(donate(p, 'carpe'), { ok: false, error: 'nothing' });
    p.inventory = [
      { id: 'baguette', qty: 1 },
      { id: 'rod', qty: 1, dur: 5 },
      { id: 'botte', qty: 1 },
    ];
    for (const id of ['baguette', 'rod', 'botte', 'inconnu'])
      assert.deepEqual(donate(p, id), { ok: false, error: 'unknown' }, id);
    assert.equal(p.money, 0);
    assert.equal(p.inventory.length, 3);
  });
});

describe('jeter un objet', () => {
  it('retire des poches la quantité demandée, en entamant les plus petites piles', () => {
    p.inventory = [
      { id: 'carpe', qty: 5 },
      { id: 'carpe', qty: 2 },
      { id: 'rose', qty: 1 },
    ];
    assert.deepEqual(discard(p, 'carpe', 3), { ok: true });
    assert.equal(countItem(p.inventory, 'carpe'), 4);
    assert.equal(countItem(p.inventory, 'rose'), 1);
  });

  it('refuse un objet inconnu ou une quantité qu’on n’a pas, sans rien modifier', () => {
    p.inventory = [{ id: 'carpe', qty: 2 }];
    assert.deepEqual(discard(p, 'licorne', 1), { ok: false, error: 'unknown' });
    assert.deepEqual(discard(p, 'carpe', 3), { ok: false, error: 'nothing' });
    assert.deepEqual(p.inventory, [{ id: 'carpe', qty: 2 }]);
  });

  it('jette aussi un meuble', () => {
    p.inventory = [{ id: 'sofa', qty: 1 }];
    assert.equal(discard(p, 'sofa', 1).ok, true);
    assert.deepEqual(p.inventory, []);
  });
});
