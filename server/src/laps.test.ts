import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LAP_BOARD_SIZE, LAP_MIN_SECONDS } from '@rivecourt/shared';
import { LapBoard } from './laps';
import { MemoryStore } from './store';

describe('meilleurs tours du circuit', () => {
  it('un temps par joueur, son meilleur, du plus rapide au plus lent', () => {
    const board = new LapBoard(new MemoryStore());
    assert.equal(board.submit('Toto', 'a', 40, 1), true);
    assert.equal(board.submit('Lulu', 'b', 35, 2), true);
    assert.equal(board.submit('Toto', 'a', 45, 3), false, 'moins bon : ignoré');
    assert.equal(board.submit('Toto', 'a', 30, 4), true);
    assert.deepEqual(board.records(), [
      { name: 'Toto', t: 30 },
      { name: 'Lulu', t: 35 },
    ]);
  });

  it('refuse les temps impossibles', () => {
    const board = new LapBoard(new MemoryStore());
    assert.equal(board.submit('Triche', 'x', LAP_MIN_SECONDS - 1, 0), false);
    assert.equal(board.submit('Triche', 'x', NaN, 0), false);
    assert.deepEqual(board.records(), []);
  });

  it('garde le classement après un redémarrage, limité à l’affichage', () => {
    const store = new MemoryStore();
    const board = new LapBoard(store);
    for (let i = 0; i < LAP_BOARD_SIZE + 4; i++) board.submit(`P${i}`, `k${i}`, 60 - i, i);
    const again = new LapBoard(store);
    assert.equal(again.records().length, LAP_BOARD_SIZE);
    assert.equal(again.records()[0]!.name, `P${LAP_BOARD_SIZE + 3}`);
  });

  it('le record suit le joueur qui change de pseudo', () => {
    const board = new LapBoard(new MemoryStore());
    board.submit('Toto', 'a', 30, 0);
    board.rename('a', 'Titi');
    assert.equal(board.records()[0]!.name, 'Titi');
  });
});
