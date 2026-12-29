import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DISTRICT_PLOTS,
  DOOR_ZONE,
  HOME_KINDS,
  MAX_HOME_D,
  MAX_HOME_W,
  PLOT_COUNT,
  VILLAGE_PLOTS,
  HOME_D,
  HOME_W,
  STARTER_FURNITURE,
  checkPlacement,
  footprint,
  homeKind,
  plotKind,
  type PlacedFurniture,
} from './housing';
import {
  FURNITURE,
  FURNITURE_GROUPS,
  furnitureDef,
  furnitureSoldBy,
  wallHeightRange,
} from './furniture';
import { ITEMS, SHOP_GOODS, shopGood, shopOffers } from './items';
import { parseClientMessage } from './protocol';

const at = (uid: number, id: string, x: number, z: number, rot = 0): PlacedFurniture => ({
  uid,
  id,
  x,
  z,
  rot,
});

const SHOPS = ['antiques', 'florist', 'hardware', 'books', 'toys', 'pets'];

describe('grand catalogue de décoration', () => {
  it('propose plus de cent articles, répartis dans tous les rayons', () => {
    assert.ok(FURNITURE.length >= 120, `${FURNITURE.length} articles`);
    for (const g of FURNITURE_GROUPS)
      assert.ok(FURNITURE.filter((d) => d.group === g.id).length >= 6, g.id);
  });

  it('couvre les familles demandées : meubles, rideaux, lustres, tapis, ordinateur, bureau, plantes, tableaux', () => {
    for (const id of [
      'sofa',
      'curtain_red',
      'chandelier',
      'rug_round',
      'computer',
      'desk',
      'monstera',
      'painting_sea',
    ])
      assert.ok(furnitureDef(id), id);
  });

  it('chaque article vendu l’est par un commerce qui existe et qui a un article principal', () => {
    for (const d of FURNITURE) {
      if (d.price === undefined) continue;
      assert.ok(d.shop && SHOP_GOODS[d.shop], `${d.id} : commerce ${d.shop}`);
    }
    for (const shop of SHOPS)
      assert.ok(furnitureSoldBy(shop).length >= (shop === 'pets' ? 1 : 5), shop);
  });

  it('les articles d’une même forme se distinguent (couleur ou taille)', () => {
    const seen = new Map<string, string>();
    for (const d of FURNITURE) {
      const key = [
        d.model,
        d.fw,
        d.fd,
        d.tint ?? '',
        d.tint2 ?? '',
        ['painting', 'neonshape'].includes(d.model) ? d.id : '',
      ].join('|');
      assert.equal(seen.get(key), undefined, `${d.id} ressemble à ${seen.get(key)}`);
      seen.set(key, d.id);
    }
  });

  it('les prix restent à la portée des joueurs (de 2 à 40 pièces)', () => {
    for (const d of FURNITURE.filter((d) => d.price !== undefined))
      assert.ok(d.price! >= 2 && d.price! <= 40, d.id);
  });
});

describe('catalogue de meubles', () => {
  it('chaque meuble est aussi un objet des poches, avec une emprise valide', () => {
    for (const f of FURNITURE) {
      assert.equal(ITEMS[f.id]?.category, 'furniture', f.id);
      assert.ok(f.fw >= 1 && f.fd >= 1 && f.fw * f.fd <= 15, f.id);
    }
    assert.equal(new Set(FURNITURE.map((f) => f.id)).size, FURNITURE.length);
  });

  it('les meubles vendus ont un prix', () => {
    for (const shop of SHOPS) {
      for (const id of shopOffers(shop).filter((i) => ITEMS[i]!.category === 'furniture'))
        assert.ok(shopGood(shop, id)!.price >= 2, `${shop}/${id}`);
    }
  });

  it('plus d’établi : tout meuble a un prix et un commerce (rien ne se fabrique)', () => {
    for (const f of FURNITURE) {
      assert.ok(f.price !== undefined && f.price >= 2, `${f.id} : prix`);
      assert.ok(f.shop && SHOP_GOODS[f.shop], `${f.id} : commerce`);
    }
  });

  it('le kit d’emménagement ne contient que des meubles vendus', () => {
    for (const s of STARTER_FURNITURE) assert.ok(furnitureDef(s.id)?.price, s.id);
  });

  it('chaque meuble de la boutique est achetable quelque part', () => {
    const sold = new Set(SHOPS.flatMap(shopOffers));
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

  it('le coin nord-ouest est libre (il n’y a plus d’établi)', () => {
    assert.equal(checkPlacement([], 'chair', 0, 0, 0), null);
    assert.equal(checkPlacement([], 'chair', 2, 0, 0), null);
    assert.equal(checkPlacement([], 'sofa', 0, 0, 0), null);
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

describe('placement mural et plafond', () => {
  it('un élément mural se pose contre un mur, le dos tourné vers lui', () => {
    assert.equal(checkPlacement([], 'painting_sea', 5, 0, 0), null); // mur nord
    assert.equal(checkPlacement([], 'painting_sea', 5, 3, 0), 'wall');
    assert.equal(checkPlacement([], 'painting_portrait', 0, 4, 1), null); // mur ouest
    assert.equal(checkPlacement([], 'painting_portrait', 1, 4, 1), 'wall');
    assert.equal(checkPlacement([], 'painting_portrait', HOME_W - 1, 4, 3), null); // mur est
    assert.equal(checkPlacement([], 'painting_portrait', HOME_W - 2, 4, 3), 'wall');
    assert.equal(checkPlacement([], 'painting_sea', 2, HOME_D - 1, 2), null); // mur sud, hors porte
    assert.equal(checkPlacement([], 'painting_sea', 2, HOME_D - 2, 2), 'wall');
  });

  it('un rideau tourné vers le mauvais côté est refusé, une fois tourné il passe', () => {
    assert.equal(checkPlacement([], 'curtain_red', 6, 0, 2), 'wall');
    assert.equal(checkPlacement([], 'curtain_red', 6, 0, 0), null);
    // tourné d'un quart de tour : l'emprise est 1 de large × 2 de profondeur, collée au mur ouest
    assert.equal(checkPlacement([], 'curtain_red', 0, 5, 1), null);
  });

  it('un meuble ne gêne pas un tableau accroché derrière lui, mais deux tableaux se superposent mal', () => {
    const placed = [at(1, 'sofa', 4, 0)];
    assert.equal(checkPlacement(placed, 'painting_landscape', 4, 0, 0), null);
    const wallPlaced = [at(2, 'painting_landscape', 4, 0)];
    assert.equal(checkPlacement(wallPlaced, 'painting_portrait', 5, 0, 0), 'overlap');
    assert.equal(checkPlacement(wallPlaced, 'painting_portrait', 6, 0, 0), null);
  });

  it('la porte réserve aussi le mur', () => {
    assert.equal(checkPlacement([], 'painting_portrait', 1, 0, 0), null);
    assert.equal(checkPlacement([], 'painting_portrait', DOOR_ZONE.x0, HOME_D - 1, 2), 'door');
  });

  it('un lustre est suspendu : il passe au-dessus des meubles et de la porte', () => {
    const placed = [at(1, 'table', 6, 4)];
    assert.equal(checkPlacement(placed, 'chandelier', 6, 4, 0), null);
    assert.equal(checkPlacement([], 'chandelier', DOOR_ZONE.x0, DOOR_ZONE.z0, 0), null);
    assert.equal(checkPlacement([], 'chandelier', 0, 0, 0), null);
    // mais deux lustres ne se superposent pas, et il doit rester dans la pièce
    assert.equal(checkPlacement([at(2, 'chandelier', 6, 4)], 'pendant', 6, 4, 0), 'overlap');
    assert.equal(checkPlacement([], 'chandelier_big', HOME_W - 1, 2, 0), 'bounds');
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
    assert.deepEqual(parseClientMessage('{"t":"adopt","kind":"chat","rid":1}'), {
      t: 'adopt',
      kind: 'chat',
      rid: 1,
    });
    assert.equal(parseClientMessage('{"t":"adopt","kind":"","rid":1}'), null);
    assert.equal(parseClientMessage('{"t":"craft","recipe":"vase","rid":1}'), null);
    assert.deepEqual(parseClientMessage('{"t":"moveFurniture","uid":3,"x":4,"z":2,"rot":1}'), {
      t: 'moveFurniture',
      uid: 3,
      x: 4,
      z: 2,
      rot: 1,
    });
    assert.deepEqual(
      parseClientMessage('{"t":"moveFurniture","uid":3,"x":4,"z":2,"rot":1,"y":-5}'),
      { t: 'moveFurniture', uid: 3, x: 4, z: 2, rot: 1, y: -5 },
    );
    assert.equal(parseClientMessage('{"t":"moveFurniture","uid":3,"x":4,"z":2,"rot":9}'), null);
    assert.equal(parseClientMessage('{"t":"moveFurniture","x":4,"z":2,"rot":1}'), null);
  });
});

describe('types de logement', () => {
  it('les 32 maisons du village, puis le quartier des Tilleuls (tous les types)', () => {
    assert.equal(PLOT_COUNT, VILLAGE_PLOTS + DISTRICT_PLOTS.length);
    for (let p = 0; p < VILLAGE_PLOTS; p++) assert.equal(plotKind(p), 'maison');
    for (const k of Object.keys(HOME_KINDS)) assert.ok(DISTRICT_PLOTS.includes(k as never), k);
    assert.equal(plotKind(PLOT_COUNT - 1), 'chateau');
  });

  it('pièces de largeur paire (porte centrée), plus grandes pour les logements plus grands', () => {
    for (const [k, def] of Object.entries(HOME_KINDS)) {
      assert.equal(def.w % 2, 0, k);
      assert.ok(def.w <= MAX_HOME_W && def.d <= MAX_HOME_D, k);
    }
    const area = (k: keyof typeof HOME_KINDS) => HOME_KINDS[k].w * HOME_KINDS[k].d;
    assert.ok(area('appartement') < area('maison') && area('maison') < area('loft'));
    assert.ok(area('loft') < area('villa') && area('villa') < area('chateau'));
    assert.ok(HOME_KINDS.chateau.maxFurniture > HOME_KINDS.villa.maxFurniture);
  });

  it('le placement suit la taille de la pièce (bords et porte)', () => {
    const chateau = homeKind(PLOT_COUNT - 1);
    assert.equal(checkPlacement([], 'table', 20, 15, 0), 'bounds'); // hors d'une maison
    assert.equal(checkPlacement([], 'table', 20, 15, 0, undefined, chateau), null);
    assert.equal(
      checkPlacement([], 'chair', chateau.w / 2, chateau.d - 1, 0, undefined, chateau),
      'door',
    );
    const flat = HOME_KINDS.appartement;
    assert.equal(checkPlacement([], 'table', flat.w - 1, 0, 0, undefined, flat), 'bounds');
  });

  it('le protocole accepte les cases d’une grande pièce', () => {
    const m = parseClientMessage(
      JSON.stringify({ t: 'place', item: 'table', x: MAX_HOME_W - 2, z: MAX_HOME_D - 3, rot: 0 }),
    );
    assert.equal(m?.t, 'place');
    assert.equal(
      parseClientMessage(
        JSON.stringify({ t: 'place', item: 'table', x: MAX_HOME_W + 1, z: 0, rot: 0 }),
      ),
      null,
    );
  });
});

describe('hauteur des éléments muraux', () => {
  it('la hauteur reste entre le sol et le plafond', () => {
    const roomH = HOME_KINDS.maison.h;
    for (const d of FURNITURE.filter((x) => x.layer === 'wall')) {
      const r = wallHeightRange(d, roomH);
      assert.ok(r.min <= 0 && r.max >= 0, `${d.id} : ${r.min}…${r.max}`);
      assert.equal(
        checkPlacement([], d.id, 4, 0, 0, undefined, { w: HOME_W, d: HOME_D, h: roomH }, r.max),
        null,
        d.id,
      );
      assert.equal(
        checkPlacement([], d.id, 4, 0, 0, undefined, { w: HOME_W, d: HOME_D, h: roomH }, r.min),
        null,
        d.id,
      );
      assert.equal(
        checkPlacement([], d.id, 4, 0, 0, undefined, { w: HOME_W, d: HOME_D, h: roomH }, r.max + 1),
        'height',
        d.id,
      );
      assert.equal(
        checkPlacement([], d.id, 4, 0, 0, undefined, { w: HOME_W, d: HOME_D, h: roomH }, r.min - 1),
        'height',
        d.id,
      );
    }
  });

  it('un plafond plus haut laisse monter plus haut', () => {
    const low = wallHeightRange(furnitureDef('painting_sea')!, 3.4).max;
    const high = wallHeightRange(furnitureDef('painting_sea')!, 5.2).max;
    assert.ok(high > low + 10);
  });

  it('seule une hauteur entière est acceptée, et seulement pour un élément mural', () => {
    assert.equal(checkPlacement([], 'painting_sea', 4, 0, 0, undefined, undefined, 0.5), 'height');
    assert.equal(checkPlacement([], 'table', 4, 4, 0, undefined, undefined, 1), 'height');
    assert.equal(checkPlacement([], 'chandelier', 4, 4, 0, undefined, undefined, 1), 'height');
  });

  it('deux éléments muraux superposés : permis seulement à des hauteurs différentes', () => {
    const placed = [{ ...at(1, 'painting_sea', 4, 0), y: 0 }];
    const size = { w: HOME_W, d: HOME_D, h: 3.4 };
    assert.equal(checkPlacement(placed, 'painting_sea', 4, 0, 0, undefined, size, 0), 'overlap');
    assert.equal(checkPlacement(placed, 'painting_sea', 4, 0, 0, undefined, size, -10), 'overlap');
    assert.equal(checkPlacement(placed, 'poster', 4, 0, 0, undefined, size, -10), null);
    assert.equal(checkPlacement(placed, 'poster', 4, 0, 0, undefined, size, 0), 'overlap');
    // en déplaçant l'élément lui-même, il ne se gêne pas
    assert.equal(checkPlacement(placed, 'painting_sea', 4, 0, 0, 1, size, 3), null);
  });
});

describe('plafond : n’importe où dans la pièce, quelle que soit la rotation', () => {
  it('un lustre se suspend au centre comme sur le pourtour', () => {
    for (const id of ['chandelier', 'pendant', 'hanging_plant', 'candle_chandelier']) {
      for (let rot = 0; rot < 4; rot++) {
        assert.equal(checkPlacement([], id, 7, 5, rot), null, `${id} rot ${rot} au centre`);
        assert.equal(checkPlacement([], id, 2, 2, rot), null, `${id} rot ${rot} ailleurs`);
      }
    }
    // les lustres de grande taille aussi
    assert.equal(checkPlacement([], 'chandelier_big', 6, 4, 1), null);
  });
});
