import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_PETS, PETS, petDef, sanitizePets } from './pets';

describe('animaux de compagnie', () => {
  it('chaque espèce a un prix, un nom et des prénoms', () => {
    assert.ok(PETS.length >= 6);
    assert.equal(new Set(PETS.map((p) => p.id)).size, PETS.length);
    for (const p of PETS) {
      assert.ok(p.price >= 2, p.id);
      assert.ok(p.icon && p.name && p.blurb, p.id);
      assert.ok(p.names.length >= 3, p.id);
      assert.ok(
        p.names.every((n) => n.length > 0 && n.length <= 40),
        p.id,
      );
    }
  });

  it('couvre chat, chien, lapin et poissons', () => {
    for (const id of ['chat', 'chien', 'lapin', 'poissons']) assert.ok(petDef(id), id);
    assert.equal(petDef('poissons')?.roams, false);
    assert.equal(petDef('chat')?.roams, true);
  });

  it('nettoie une liste lue en base', () => {
    const list = sanitizePets([
      { kind: 'chat', name: 'Minou' },
      { kind: 'licorne', name: 'Rêve' },
      { kind: 'chien', name: '' },
      { kind: 'lapin' },
      'n’importe quoi',
      ...Array.from({ length: 10 }, (_, i) => ({ kind: 'hamster', name: `H${i}` })),
    ]);
    assert.equal(list.length, MAX_PETS);
    assert.deepEqual(list[0], { kind: 'chat', name: 'Minou' });
    assert.deepEqual(sanitizePets(null), []);
    assert.deepEqual(sanitizePets({}), []);
  });
});
