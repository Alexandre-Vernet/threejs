import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_PETS, petDef } from '@rivecourt/shared';
import { adopt } from './pets';
import { newProfile } from './store';

const profile = (money: number) => ({ ...newProfile('h', 'Alice', 'alice', 0, 0), money });

describe('adoption', () => {
  it('débite le prix exact et ajoute l’animal', () => {
    const p = profile(100);
    const r = adopt(p, true, 'chien', 0);
    assert.equal(r.ok, true);
    assert.equal(p.money, 100 - petDef('chien')!.price);
    assert.equal(p.pets.length, 1);
    assert.equal(p.pets[0]!.kind, 'chien');
    assert.ok(petDef('chien')!.names.includes(p.pets[0]!.name));
  });

  it('refuse sans maison, sans pièces ou pour une espèce inconnue, sans rien débiter', () => {
    const p = profile(100);
    assert.deepEqual(adopt(p, false, 'chat', 0), { ok: false, error: 'no-home' });
    assert.deepEqual(adopt(p, true, 'licorne', 0), { ok: false, error: 'unknown' });
    const poor = profile(3);
    assert.deepEqual(adopt(poor, true, 'chat', 0), { ok: false, error: 'funds' });
    assert.equal(poor.money, 3);
    assert.equal(p.money, 100);
    assert.equal(p.pets.length, 0);
  });

  it(`au plus ${MAX_PETS} animaux, et des prénoms différents quand c’est possible`, () => {
    const p = profile(1000);
    for (let i = 0; i < MAX_PETS; i++) assert.equal(adopt(p, true, 'chat', 0).ok, true);
    assert.equal(new Set(p.pets.map((x) => x.name)).size, MAX_PETS);
    assert.deepEqual(adopt(p, true, 'chat', 0), { ok: false, error: 'pets-full' });
    assert.equal(p.pets.length, MAX_PETS);
  });
});
