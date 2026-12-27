import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SHOP_GOODS, addToInventory, countItem, earnRule, itemDef } from './items';

describe('catalogue', () => {
  it('a des identifiants uniques et retrouvables', () => {
    const ids = Object.values(SHOP_GOODS).map((d) => d.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(itemDef('baguette')?.name, 'Baguette');
    assert.equal(itemDef('inconnu'), undefined);
  });

  it('associe des règles aux types de récompenses', () => {
    assert.equal(earnRule('npc:Rita')?.cooldown, 24 * 3600);
    assert.equal(earnRule('pirate'), undefined);
  });
});

describe('poches', () => {
  it('empile les objets identiques jusqu’à 99, puis ouvre une nouvelle pile', () => {
    let inv = addToInventory([], 'baguette', 90, 20)!;
    inv = addToInventory(inv, 'baguette', 20, 20)!;
    assert.deepEqual(inv, [
      { id: 'baguette', qty: 99 },
      { id: 'baguette', qty: 11 },
    ]);
    assert.equal(countItem(inv, 'baguette'), 110);
  });

  it('refuse sans rien modifier quand il n’y a plus de place', () => {
    const full = Array.from({ length: 3 }, (_, i) => ({ id: `objet${i}`, qty: 1 }));
    assert.equal(addToInventory(full, 'pizza', 1, 3), null);
    assert.equal(full.length, 3);
    assert.deepEqual(addToInventory(full, 'objet1', 5, 3)?.[1], { id: 'objet1', qty: 6 });
  });
});
