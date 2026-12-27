import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CRAFTS,
  DOOR_ZONE,
  FURNITURE,
  HOME_D,
  HOME_W,
  STARTER_FURNITURE,
  checkPlacement,
  footprint,
  furnitureDef,
  type PlacedFurniture,
} from './housing';
import { ITEMS, shopGood, shopOffers } from './items';
import { parseClientMessage } from './protocol';

const at = (uid: number, id: string, x: number, z: number, rot = 0): PlacedFurniture => ({
  uid,
  id,
  x,
  z,
  rot,
});

describe('catalogue de meubles', () => {
  it('chaque meuble est aussi un objet des poches, avec une emprise valide', () => {
    for (const f of FURNITURE) {
      assert.equal(ITEMS[f.id]?.category, 'furniture', f.id);
      assert.ok(f.fw >= 1 && f.fd >= 1 && f.fw * f.fd <= 6, f.id);
    }
    assert.equal(new Set(FURNITURE.map((f) => f.id)).size, FURNITURE.length);
  });

  it('les meubles vendus ont un prix, ceux de l’établi n’en ont pas', () => {
    for (const shop of ['antiques', 'florist', 'hardware']) {
      for (const id of shopOffers(shop).filter((i) => ITEMS[i]!.category === 'furniture'))
        assert.ok(shopGood(shop, id)!.price >= 3, `${shop}/${id}`);
    }
    for (const c of CRAFTS) assert.equal(furnitureDef(c.furniture)?.price, undefined, c.id);
  });

  it('les recettes de l’établi utilisent des objets existants', () => {
    for (const c of CRAFTS) {
      assert.ok(furnitureDef(c.furniture), c.id);
      for (const id of Object.keys(c.needs)) assert.ok(ITEMS[id], `${c.id} : ${id}`);
    }
  });

  it('le kit d’emménagement ne contient que des meubles vendus', () => {
    for (const s of STARTER_FURNITURE) assert.ok(furnitureDef(s.id)?.price, s.id);
  });

  it('chaque meuble de la boutique est achetable quelque part', () => {
    const sold = new Set(['antiques', 'florist', 'hardware'].flatMap(shopOffers));
    for (const f of FURNITURE.filter((f) => f.price !== undefined)) assert.ok(sold.has(f.id), f.id);
  });
});

describe('placement', () => {
  it('accepte un meuble dans la pièce', () => {
    assert.equal(checkPlacement([], 'table', 3, 3, 0), null);
  });

  it('tourne l’emprise d’un quart de tour', () => {
    assert.deepEqual(footprint(furnitureDef('bed')!, 0), { w: 2, d: 3 });
    assert.deepEqual(footprint(furnitureDef('bed')!, 1), { w: 3, d: 2 });
  });

  it('refuse de sortir de la pièce, selon la rotation', () => {
    assert.equal(checkPlacement([], 'table', HOME_W - 1, 0, 0), 'bounds'); // 2 cases de large
    assert.equal(checkPlacement([], 'table', HOME_W - 2, 0, 0), null);
    assert.equal(checkPlacement([], 'bed', 0, HOME_D - 2, 0), 'bounds'); // 3 cases de profondeur
    assert.equal(checkPlacement([], 'bed', 0, HOME_D - 3, 0), null);
    assert.equal(checkPlacement([], 'bed', HOME_W - 2, 0, 1), 'bounds'); // tourné : 3 de large
    assert.equal(checkPlacement([], 'chair', -1, 0, 0), 'bounds');
  });

  it('laisse la porte dégagée', () => {
    assert.equal(checkPlacement([], 'chair', DOOR_ZONE.x0, DOOR_ZONE.z0, 0), 'door');
    assert.equal(checkPlacement([], 'chair', DOOR_ZONE.x0 - 1, DOOR_ZONE.z0, 0), null);
    assert.equal(checkPlacement([], 'sofa', DOOR_ZONE.x0 - 1, HOME_D - 1, 0), 'door');
  });

  it('laisse la place de l’établi', () => {
    assert.equal(checkPlacement([], 'chair', 0, 0, 0), 'reserved');
    assert.equal(checkPlacement([], 'chair', 2, 0, 0), 'reserved');
    assert.equal(checkPlacement([], 'chair', 3, 0, 0), null);
    assert.equal(checkPlacement([], 'chair', 0, 1, 0), null);
  });

  it('refuse deux meubles au même endroit', () => {
    const placed = [at(1, 'table', 4, 4)];
    assert.equal(checkPlacement(placed, 'chair', 4, 4, 0), 'overlap');
    assert.equal(checkPlacement(placed, 'chair', 5, 4, 0), 'overlap');
    assert.equal(checkPlacement(placed, 'chair', 6, 4, 0), null);
    assert.equal(checkPlacement(placed, 'chair', 4, 5, 0), null);
  });

  it('un tapis passe sous les meubles, mais pas sous un autre tapis', () => {
    const placed = [at(1, 'rug', 3, 3)];
    assert.equal(checkPlacement(placed, 'table', 4, 3, 0), null);
    assert.equal(checkPlacement(placed, 'rug', 4, 4, 0), 'overlap');
  });

  it('ignore un meuble (déplacement) et refuse les valeurs invalides', () => {
    const placed = [at(1, 'table', 4, 4)];
    assert.equal(checkPlacement(placed, 'table', 4, 4, 0, 1), null);
    assert.equal(checkPlacement([], 'trampoline', 1, 1, 0), 'unknown');
    assert.equal(checkPlacement([], 'chair', 1, 1, 4), 'rotation');
    assert.equal(checkPlacement([], 'chair', 1.5, 1, 0), 'bounds');
  });
});

describe('messages des maisons', () => {
  it('valident les ordres de décoration', () => {
    assert.deepEqual(parseClientMessage('{"t":"place","item":"chair","x":3,"z":2,"rot":1}'), {
      t: 'place',
      item: 'chair',
      x: 3,
      z: 2,
      rot: 1,
    });
    assert.equal(parseClientMessage('{"t":"place","item":"chair","x":3,"z":2,"rot":9}'), null);
    assert.equal(parseClientMessage('{"t":"place","item":"chair","x":-1,"z":2,"rot":0}'), null);
    assert.deepEqual(parseClientMessage('{"t":"claim","plot":5}'), { t: 'claim', plot: 5 });
    assert.equal(parseClientMessage('{"t":"claim","plot":99}'), null);
    assert.deepEqual(parseClientMessage('{"t":"visit","plot":0}'), { t: 'visit', plot: 0 });
    assert.deepEqual(parseClientMessage('{"t":"release"}'), { t: 'release' });
    assert.deepEqual(parseClientMessage('{"t":"pickup","uid":7}'), { t: 'pickup', uid: 7 });
  });

  it('valident les réglages et le courrier', () => {
    assert.deepEqual(parseClientMessage('{"t":"settings","perm":"friends","allowed":["Bob"]}'), {
      t: 'settings',
      perm: 'friends',
      allowed: ['Bob'],
    });
    assert.equal(parseClientMessage('{"t":"settings","perm":"vip","allowed":[]}'), null);
    assert.equal(
      parseClientMessage(
        JSON.stringify({ t: 'settings', perm: 'friends', allowed: Array(13).fill('x') }),
      ),
      null,
    );
    assert.deepEqual(parseClientMessage('{"t":"mail","plot":2,"text":"Coucou"}'), {
      t: 'mail',
      plot: 2,
      text: 'Coucou',
    });
    assert.deepEqual(parseClientMessage('{"t":"mail","plot":2,"text":"Cadeau","item":"pizza"}'), {
      t: 'mail',
      plot: 2,
      text: 'Cadeau',
      item: 'pizza',
    });
    assert.deepEqual(parseClientMessage('{"t":"mailTake","id":4}'), { t: 'mailTake', id: 4 });
    assert.deepEqual(parseClientMessage('{"t":"craft","recipe":"vase","rid":1}'), {
      t: 'craft',
      recipe: 'vase',
      rid: 1,
    });
  });
});
