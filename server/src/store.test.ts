import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { MemoryStore, SqliteStore, hashToken, newProfile, type ProfileStore } from './store';

function suite(
  name: string,
  make: () => { store: ProfileStore; cleanup?: () => void; reopen?: () => ProfileStore },
) {
  describe(name, () => {
    let ctx: ReturnType<typeof make>;
    beforeEach(() => {
      ctx = make();
    });
    afterEach(() => {
      ctx.store.close();
      ctx.cleanup?.();
    });

    it('crée puis retrouve un profil', () => {
      const p = newProfile(hashToken('secret-1'), 'Alice', 'alice', 3, 100);
      assert.equal(ctx.store.create(p), true);
      const found = ctx.store.findByToken(hashToken('secret-1'))!;
      assert.equal(found.name, 'Alice');
      assert.equal(found.avatar, 3);
      assert.equal(ctx.store.findByToken(hashToken('autre')), undefined);
    });

    it('garde les pseudos uniques', () => {
      assert.equal(ctx.store.create(newProfile('h1', 'Éloïse', 'eloise', 0, 0)), true);
      assert.equal(ctx.store.create(newProfile('h2', 'eloise', 'eloise', 0, 0)), false);
      assert.equal(ctx.store.isNameTaken('eloise'), true);
      assert.equal(ctx.store.isNameTaken('eloise', 'h1'), false);
      assert.equal(ctx.store.isNameTaken('bob'), false);
    });

    it('enregistre l’argent, les poches, les pièces, les réclamations et la position', () => {
      const p = newProfile('h1', 'Alice', 'alice', 0, 0);
      ctx.store.create(p);
      p.money = 7;
      p.inventory = [{ id: 'pizza', qty: 2 }];
      p.collected = [1, 5];
      p.collection = ['carpe', 'cepe'];
      p.questsDone = ['croissants'];
      p.pets = [
        { kind: 'chat', name: 'Minou' },
        { kind: 'poissons', name: 'Nemo & Dory' },
      ];
      p.progress = {
        guide: { done: ['move', 'coin'], closed: false },
        quests: [{ id: 'minou', step: 0, count: 0, seen: [], taken: [] }],
        visited: [{ id: 'cinema', icon: '🎬', label: 'Le cinéma' }],
      };
      p.claims = { 'npc:Rita': 123 };
      p.earned = [[5, 2]];
      p.pos = { x: 1.5, y: 0, z: -3, yaw: 2 };
      p.lastSeen = 999;
      ctx.store.save(p);
      assert.deepEqual(ctx.store.findByToken('h1'), p);
    });
  });
}

suite('stockage en mémoire', () => ({ store: new MemoryStore() }));

suite('stockage SQLite', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rivecourt-'));
  return {
    store: new SqliteStore(join(dir, 'test.db')),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
});

describe('musée', () => {
  for (const [name, make] of [
    ['mémoire', () => new MemoryStore()],
    ['SQLite', () => new SqliteStore(':memory:')],
  ] as const) {
    it(`${name} : une vitrine ne se garnit qu'une fois`, () => {
      const s = make();
      assert.deepEqual(s.museum(), []);
      assert.equal(s.addExhibit('carpe', 'Alice', 1), true);
      assert.equal(s.addExhibit('carpe', 'Bob', 2), false);
      assert.equal(s.addExhibit('cepe', 'Bob', 3), true);
      assert.deepEqual(
        s.museum().sort((a, b) => a.item.localeCompare(b.item)),
        [
          { item: 'carpe', donor: 'Alice' },
          { item: 'cepe', donor: 'Bob' },
        ],
      );
      s.close();
    });
  }
});

describe('SQLite : persistance entre deux ouvertures', () => {
  it('retrouve les données après fermeture et réouverture du fichier', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rivecourt-'));
    try {
      const path = join(dir, 'persist.db');
      const a = new SqliteStore(path);
      const p = newProfile('h1', 'Alice', 'alice', 2, 0);
      a.create(p);
      p.money = 42;
      a.save(p);
      a.close();
      const b = new SqliteStore(path);
      assert.equal(b.findByToken('h1')?.money, 42);
      b.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
