import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ITEMS,
  MUSEUM_ITEMS,
  SHOP_BUYS,
  SHOP_GOODS,
  addToInventory,
  countItem,
  dayIndex,
  earnRule,
  itemDef,
  marketFactor,
  removeFromInventory,
  sellPrice,
  sellableIn,
  shopGood,
  shopOffers,
} from './items';
import { RECIPES, SPOTS, fishTable, pickFish } from './activities';

describe('catalogue', () => {
  it('relie chaque commerce à un objet existant, avec un prix', () => {
    for (const [shop, id] of Object.entries(SHOP_GOODS)) {
      assert.ok(ITEMS[id], `${shop} → ${id}`);
      assert.ok(shopGood(shop)!.price >= 1);
    }
    const ids = Object.values(SHOP_GOODS);
    assert.equal(new Set(ids).size, ids.length);
  });

  it('retrouve un objet par son identifiant', () => {
    assert.equal(itemDef('baguette')?.name, 'Baguette');
    assert.equal(itemDef('inconnu'), undefined);
  });

  it('associe des règles aux types de récompenses', () => {
    assert.equal(earnRule('npc:Rita')?.cooldown, 24 * 3600);
    assert.equal(earnRule('pirate'), undefined);
  });

  it('les commerces n’achètent que des familles qui existent et qui se revendent', () => {
    for (const cats of Object.values(SHOP_BUYS)) {
      for (const c of cats)
        assert.ok(
          Object.values(ITEMS).some((i) => i.category === c && i.sell),
          c,
        );
    }
  });

  it('les recettes utilisent des objets existants et rapportent plus que leurs ingrédients', () => {
    for (const r of RECIPES) {
      assert.ok(ITEMS[r.dish]?.sell, r.id);
      const inputs = Object.entries(r.needs).reduce(
        (n, [id, q]) => n + (ITEMS[id]!.sell ?? 0) * q,
        0,
      );
      assert.ok(ITEMS[r.dish]!.sell! > inputs, `${r.id} doit être rentable`);
    }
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

  it('n’empile jamais les outils : chaque canne a sa durabilité', () => {
    const inv = addToInventory(addToInventory([], 'rod', 1, 20)!, 'rod', 1, 20)!;
    assert.deepEqual(inv, [
      { id: 'rod', qty: 1, dur: 20 },
      { id: 'rod', qty: 1, dur: 20 },
    ]);
  });

  it('retire des objets en vidant les petites piles d’abord', () => {
    const inv = [
      { id: 'pomme', qty: 5 },
      { id: 'pomme', qty: 2 },
      { id: 'rose', qty: 1 },
    ];
    assert.deepEqual(removeFromInventory(inv, 'pomme', 3), [
      { id: 'pomme', qty: 4 },
      { id: 'rose', qty: 1 },
    ]);
    assert.equal(removeFromInventory(inv, 'pomme', 8), null);
    assert.equal(countItem(inv, 'pomme'), 7);
  });
});

describe('marché', () => {
  it('le cours est le même pour tous un jour donné et reste entre 0,7 et 1,5', () => {
    for (let d = 20000; d < 20100; d++) {
      for (const c of ['fish', 'fruit', 'flower', 'mushroom', 'dish'] as const) {
        const f = marketFactor(c, d);
        assert.equal(f, marketFactor(c, d));
        assert.ok(f >= 0.7 && f <= 1.5);
      }
    }
  });

  it('le cours varie d’un jour à l’autre', () => {
    const values = new Set(Array.from({ length: 60 }, (_, d) => marketFactor('fish', 20000 + d)));
    assert.ok(values.size >= 4);
  });

  it('un objet sans valeur ne se vend pas ; les autres valent au moins 1 pièce', () => {
    assert.equal(sellPrice('botte', 0), 0);
    assert.equal(sellPrice('baguette', 0), 0);
    for (let d = 0; d < 50; d++) assert.ok(sellPrice('gardon', d) >= 1);
  });

  it('calcule le total d’une vente par famille', () => {
    const day = dayIndex(1_700_000_000_000);
    const inv = [
      { id: 'carpe', qty: 2 },
      { id: 'pomme', qty: 3 },
      { id: 'botte', qty: 1 },
    ];
    const fish = sellableIn(inv, ['fish'], day);
    assert.equal(fish.stacks.length, 1);
    assert.equal(fish.total, sellPrice('carpe', day) * 2);
  });
});

describe('boutiques à plusieurs articles', () => {
  it('la quincaillerie vend la canne, le filet, la pelle, des luminaires et de l’électroménager', () => {
    const offers = shopOffers('hardware');
    assert.deepEqual(offers.slice(0, 3), ['rod', 'net', 'shovel']);
    for (const id of ['lamp', 'chandelier', 'fridge', 'computer'])
      assert.ok(offers.includes(id), id);
    assert.equal(new Set(offers).size, offers.length, 'aucun doublon');
    assert.equal(shopGood('hardware')?.item.id, 'rod');
    assert.deepEqual(
      [
        shopGood('hardware', 'net')?.price,
        shopGood('hardware', 'shovel')?.price,
        shopGood('hardware', 'rod')?.price,
      ],
      [3, 3, 4],
    );
  });

  it('refuse un article que le commerce ne vend pas', () => {
    assert.equal(shopGood('hardware', 'pizza'), undefined);
    assert.equal(shopGood('bakery', 'rod'), undefined);
    assert.equal(shopGood('bakery', 'baguette')?.price, 1);
  });

  it('les outils ont une durabilité et ne s’empilent pas', () => {
    for (const id of ['rod', 'net', 'shovel']) assert.ok(ITEMS[id]!.durability && ITEMS[id]!.price);
  });

  it('chaque famille rapportée au village a un acheteur', () => {
    const bought = new Set(Object.values(SHOP_BUYS).flat());
    for (const cat of [
      'fish',
      'fruit',
      'mushroom',
      'flower',
      'dish',
      'insect',
      'fossil',
      'farm',
    ] as const)
      assert.ok(bought.has(cat), cat);
  });

  it('le musée expose 32 espèces et plats', () => {
    assert.equal(MUSEUM_ITEMS.length, 32);
  });
});

describe('pêche', () => {
  it('les anguilles ne mordent que la nuit, les brochets abondent sous la pluie', () => {
    assert.ok(!fishTable(12, 'clear').some((f) => f.item === 'anguille'));
    assert.ok(fishTable(23, 'clear').some((f) => f.item === 'anguille'));
    const brochet = (w: 'clear' | 'rain') =>
      fishTable(12, w).find((f) => f.item === 'brochet')!.weight;
    assert.ok(brochet('rain') > brochet('clear'));
  });

  it('le tirage couvre tout le tableau et reste dedans', () => {
    assert.equal(pickFish(12, 'clear', 0), 'gardon');
    assert.equal(pickFish(23, 'clear', 0.999999), 'anguille');
    for (let i = 0; i < 100; i++) assert.ok(ITEMS[pickFish(12, 'snow', i / 100)]);
  });
});

describe('emplacements de cueillette', () => {
  it('sont déterministes et loin de l’étang', () => {
    assert.equal(SPOTS.length, 63);
    for (const s of SPOTS.filter(
      (s) => ['flower', 'fruit', 'insect'].includes(s.kind) && s.x < -30 && s.z < 0,
    )) {
      assert.ok(Math.hypot(s.x + 80, s.z + 62) > 17, `${s.kind} ${s.id} dans l'étang`);
    }
  });
});
