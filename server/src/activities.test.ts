import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  POND,
  ROD_DURABILITY,
  SPOTS,
  addToInventory,
  RESPAWN_MS,
  itemDef,
  type ItemStack,
} from '@rivecourt/shared';
import { Spots, cancel, cast, fishTick, gather, reel, type Actor } from './activities';
import { newProfile } from './store';

const rod = (dur = ROD_DURABILITY): ItemStack => ({ id: 'rod', qty: 1, dur });
const atPond = { x: POND.cx + POND.r + 2, z: POND.cz };

let now = 0;
let a: Actor;
beforeEach(() => {
  now = 1_000_000;
  const profile = newProfile('h', 'Alice', 'alice', 0, 0);
  profile.inventory = [rod()];
  a = { profile, pos: { ...atPond } };
});

describe('pêche', () => {
  it('exige une canne et d’être près de l’étang', () => {
    a.profile.inventory = [];
    assert.deepEqual(
      cast(a, now, () => 0),
      { t: 'fishing', state: 'idle', reason: 'tool' },
    );
    a.profile.inventory = [rod()];
    a.pos = { x: 100, z: 100 };
    assert.deepEqual(
      cast(a, now, () => 0),
      { t: 'fishing', state: 'idle', reason: 'far' },
    );
    assert.equal(a.fishing, undefined);
  });

  it('une canne cassée (0 point) ne sert plus', () => {
    a.profile.inventory = [rod(0)];
    assert.equal(cast(a, now, () => 0).reason, 'tool');
  });

  it('ça mord après un délai tiré au sort, puis le poisson s’échappe si on tarde', () => {
    assert.equal(cast(a, now, () => 0).state, 'waiting'); // délai minimal : 3 s
    assert.equal(fishTick(a, now + 2900), undefined);
    assert.deepEqual(fishTick(a, now + 3000), { t: 'fishing', state: 'bite' });
    assert.equal(fishTick(a, now + 3500), undefined);
    assert.deepEqual(fishTick(a, now + 3000 + 1600), {
      t: 'fishing',
      state: 'lost',
      reason: 'late',
    });
    assert.equal(a.fishing, undefined);
  });

  it('ferrer trop tôt fait fuir le poisson sans abîmer la canne', () => {
    cast(a, now, () => 0);
    const out = reel(a, 12, 'clear', () => 0);
    assert.deepEqual(out.message, { t: 'fishing', state: 'lost', reason: 'early' });
    assert.equal(a.profile.inventory[0]?.dur, ROD_DURABILITY);
  });

  it('ferrer au bon moment donne un poisson du tableau, enregistre la collection et use la canne', () => {
    cast(a, now, () => 0);
    fishTick(a, now + 3000);
    const out = reel(a, 12, 'clear', () => 0); // tirage 0 : premier poisson du tableau = gardon
    assert.equal(out.message.state, 'idle');
    assert.deepEqual(out.result, { ok: true, item: 'gardon', isNew: true, broken: false });
    assert.equal(a.profile.inventory.find((s) => s.id === 'gardon')?.qty, 1);
    assert.equal(a.profile.inventory.find((s) => s.id === 'rod')?.dur, ROD_DURABILITY - 1);
    assert.deepEqual(a.profile.collection, ['gardon']);
  });

  it('la deuxième prise de la même espèce n’est plus « nouvelle »', () => {
    for (let i = 0; i < 2; i++) {
      cast(a, now, () => 0);
      fishTick(a, now + 3000);
      const out = reel(a, 12, 'clear', () => 0);
      assert.equal(out.result?.ok && out.result.isNew, i === 0);
    }
    assert.equal(a.profile.inventory.find((s) => s.id === 'gardon')?.qty, 2);
  });

  it('la canne se casse à la dernière prise et disparaît des poches', () => {
    a.profile.inventory = [rod(1)];
    cast(a, now, () => 0);
    fishTick(a, now + 3000);
    const out = reel(a, 12, 'clear', () => 0);
    assert.equal(out.result?.ok && out.result.broken, true);
    assert.equal(
      a.profile.inventory.some((s) => s.id === 'rod'),
      false,
    );
  });

  it('le poisson est perdu si les poches sont pleines (la canne n’est pas abîmée)', () => {
    let inv: ItemStack[] = [rod()];
    for (let i = 0; i < 19; i++) inv = addToInventory(inv, `objet${i}`, 1, 99)!;
    a.profile.inventory = inv;
    cast(a, now, () => 0);
    fishTick(a, now + 3000);
    const out = reel(a, 12, 'clear', () => 0);
    assert.deepEqual(out.message, { t: 'fishing', state: 'lost', reason: 'full' });
    assert.deepEqual(out.result, { ok: false, error: 'full' });
    assert.equal(a.profile.inventory[0]?.dur, ROD_DURABILITY);
  });

  it('s’éloigner de l’étang avant de ferrer fait perdre la prise', () => {
    cast(a, now, () => 0);
    fishTick(a, now + 3000);
    a.pos = { x: 0, z: 0 };
    assert.deepEqual(reel(a, 12, 'clear', () => 0).message, {
      t: 'fishing',
      state: 'lost',
      reason: 'far',
    });
  });

  it('annuler range la canne', () => {
    cast(a, now, () => 0);
    assert.equal(cancel(a).state, 'idle');
    assert.equal(a.fishing, undefined);
  });
});

describe('cueillette partagée', () => {
  it('donne un objet du bon type, vide l’emplacement pour tous, puis il repousse', () => {
    const spots = new Spots(() => now);
    const spot = SPOTS[0]!;
    a.pos = { x: spot.x, z: spot.z };
    const first = gather(a, spots, spot.id, 0);
    assert.equal(first.ok, true);
    const item = first.ok ? first.item! : '';
    assert.equal(
      a.profile.inventory.some((s) => s.id === item),
      true,
    );
    assert.equal(itemDef(item)?.collectible, true);

    // un deuxième joueur arrive juste après : il trouve l'emplacement vide
    const bob: Actor = {
      profile: newProfile('h2', 'Bob', 'bob', 0, 0),
      pos: { x: spot.x, z: spot.z },
    };
    assert.deepEqual(gather(bob, spots, spot.id, 0), { ok: false, error: 'depleted' });
    assert.deepEqual(spots.depleted(), [spot.id]);

    now += RESPAWN_MS[spot.kind];
    assert.equal(gather(bob, spots, spot.id, 0).ok, true);
  });

  it('refuse de cueillir de loin ou un emplacement inexistant', () => {
    const spots = new Spots(() => now);
    const spot = SPOTS[0]!;
    a.pos = { x: spot.x + 30, z: spot.z };
    assert.deepEqual(gather(a, spots, spot.id, 0), { ok: false, error: 'far' });
    assert.deepEqual(gather(a, spots, 200, 0), { ok: false, error: 'unknown' });
    assert.equal(spots.depleted().length, 0);
  });

  it('signale les changements une seule fois', () => {
    const spots = new Spots(() => now);
    assert.equal(spots.changes(), undefined);
    spots.deplete(1);
    assert.deepEqual(spots.changes(), [1]);
    assert.equal(spots.changes(), undefined);
    now += RESPAWN_MS[SPOTS[1]!.kind];
    assert.deepEqual(spots.changes(), []);
  });

  it('les emplacements du village sont valides et uniques', () => {
    assert.equal(SPOTS.length, 63);
    assert.equal(new Set(SPOTS.map((s) => s.id)).size, SPOTS.length);
    assert.deepEqual(
      new Set(SPOTS.map((s) => s.kind)),
      new Set([
        'flower',
        'fruit',
        'mushroom',
        'insect',
        'fossil',
        'egg',
        'milk',
        'cabbage',
        'sunflower',
        'wheat',
      ]),
    );
  });
});

describe('outils et récoltes variées', () => {
  const spotOf = (kind: string) => SPOTS.find((s) => s.kind === kind)!;
  const put = (spot: { x: number; z: number }) => {
    a.pos = { x: spot.x, z: spot.z };
  };

  it('le filet est nécessaire pour les insectes, la pelle pour les fossiles', () => {
    const spots = new Spots(() => now);
    for (const [kind, tool] of [
      ['insect', 'net'],
      ['fossil', 'shovel'],
    ] as const) {
      const spot = spotOf(kind);
      put(spot);
      a.profile.inventory = [];
      assert.deepEqual(gather(a, spots, spot.id, 0), { ok: false, error: 'tool' }, kind);
      assert.equal(spots.isReady(spot.id), true, 'un essai sans outil ne vide pas l’emplacement');
      a.profile.inventory = [{ id: tool, qty: 1, dur: 15 }];
      assert.equal(gather(a, spots, spot.id, 0).ok, true, kind);
    }
  });

  it('l’outil s’use à chaque récolte et disparaît quand il casse', () => {
    const spots = new Spots(() => now);
    const spot = spotOf('fossil');
    put(spot);
    a.profile.inventory = [{ id: 'shovel', qty: 1, dur: 1 }];
    const r = gather(a, spots, spot.id, 0);
    assert.equal(r.ok && r.broken, true);
    assert.equal(r.ok && r.tool, 'shovel');
    assert.equal(
      a.profile.inventory.some((s) => s.id === 'shovel'),
      false,
    );
  });

  it('les insectes dépendent de l’heure et de la météo', () => {
    const spots = new Spots(() => now);
    const spot = spotOf('insect');
    put(spot);
    const catchAt = (hour: number, weather: 'clear' | 'rain', r: number) => {
      a.profile.inventory = [{ id: 'net', qty: 1, dur: 15 }];
      const res = gather(a, new Spots(() => now), spot.id, r, hour, weather);
      return res.ok ? res.item : res.error;
    };
    void spots;
    assert.equal(catchAt(12, 'clear', 0), 'papillon');
    assert.equal(catchAt(23, 'clear', 0), 'luciole');
    assert.equal(catchAt(12, 'rain', 0.999), 'escargot');
  });

  it('les produits de la ferme se récoltent à mains nues et repoussent', () => {
    const spots = new Spots(() => now);
    for (const [kind, item] of [
      ['egg', 'oeuf'],
      ['milk', 'lait'],
      ['cabbage', 'chou'],
      ['sunflower', 'tournesol'],
      ['wheat', 'ble'],
    ] as const) {
      const spot = spotOf(kind);
      put(spot);
      a.profile.inventory = [];
      const res = gather(a, spots, spot.id, 0.5);
      assert.deepEqual(res.ok && res.item, item);
    }
  });
});
