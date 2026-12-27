import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CAR_COLORS, CAR_SLOTS, carColor, freeCarSlot } from './cars';
import { MAX_PLAYERS } from './constants';
import { parseClientMessage } from './protocol';

describe('voitures des joueurs', () => {
  it('chaque joueur a une place de parking, toutes distinctes', () => {
    assert.equal(CAR_SLOTS.length, MAX_PLAYERS);
    const keys = new Set(CAR_SLOTS.map((s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`));
    assert.equal(keys.size, CAR_SLOTS.length);
  });

  it('les places sont dans le parking, de chaque côté de l’allée, voitures tournées vers l’allée', () => {
    for (const s of CAR_SLOTS) {
      assert.ok(s.x > -62 && s.x < -30, `x ${s.x}`);
      assert.ok(Math.abs(s.z - 52) > 6 && Math.abs(s.z - 52) < 7, `z ${s.z}`);
      // avant de la voiture = (sin h, cos h) : vers z croissant au nord de l'allée, décroissant au sud
      assert.equal(Math.sign(Math.cos(s.h)), s.z < 52 ? 1 : -1);
    }
  });

  it('la couleur ne dépend que du pseudo', () => {
    assert.equal(carColor('Alice'), carColor('Alice'));
    assert.ok(CAR_COLORS.includes(carColor('Bob')));
    const colors = new Set(['Alice', 'Bob', 'Claire', 'David', 'Éloïse', 'Farid'].map(carColor));
    assert.ok(colors.size >= 3, 'les couleurs varient');
  });

  it('attribue la première place libre', () => {
    assert.equal(freeCarSlot(new Set()), 0);
    assert.equal(freeCarSlot(new Set([0, 1, 3])), 2);
    assert.equal(freeCarSlot(new Set(CAR_SLOTS.map((_, i) => i))), 0);
  });

  it('valide le message « garer »', () => {
    assert.deepEqual(parseClientMessage('{"t":"park","x":10.5,"z":-3,"h":1.2}'), {
      t: 'park',
      x: 10.5,
      z: -3,
      h: 1.2,
    });
    assert.equal(parseClientMessage('{"t":"park","x":1e9,"z":0,"h":0}'), null);
    assert.equal(parseClientMessage('{"t":"park","x":0,"z":0}'), null);
  });
});
