import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { containsBannedWord, maskBannedWords } from './profanity';

describe('filtre de mots', () => {
  it('laisse passer les mots innocents', () => {
    for (const w of [
      'Bonjour',
      'salopette',
      'bordure',
      'Concorde',
      'culture',
      'computer',
      'Bitterois',
      'Alice',
      'Pascal',
    ]) {
      assert.equal(containsBannedWord(w), false, w);
    }
  });

  it('reconnaît les mots interdits malgré les accents, la casse et le leet', () => {
    for (const w of ['CONNARD', 'enculé', 'put4in', 'saaalope', 'c.o.n', 'Nique', 'putes']) {
      assert.equal(containsBannedWord(w), true, w);
    }
  });

  it('détecte un mot interdit dans un pseudo composé', () => {
    assert.equal(containsBannedWord('xx_connard_xx'), true);
    assert.equal(containsBannedWord('Marie-Claire'), false);
  });

  it('masque les mots interdits dans une phrase', () => {
    assert.equal(maskBannedWords('Salut connard, ça va ?'), 'Salut *******, ça va ?');
    assert.equal(maskBannedWords('Quelle belle salopette !'), 'Quelle belle salopette !');
  });
});
