import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_PLAYERS } from './constants';
import { nicknameKey, normalizeNickname, validateNickname } from './nickname';

describe('constantes', () => {
  it('limite le village à 16 joueurs', () => {
    assert.equal(MAX_PLAYERS, 16);
  });
});

describe('pseudo', () => {
  it('accepte un pseudo correct, accents compris', () => {
    assert.equal(validateNickname('Éloïse'), null);
    assert.equal(validateNickname('Alex_42'), null);
  });

  it('refuse un pseudo trop court ou trop long', () => {
    assert.equal(validateNickname('ab'), 'too-short');
    assert.equal(validateNickname('a'.repeat(17)), 'too-long');
  });

  it('refuse les caractères spéciaux', () => {
    assert.equal(validateNickname('Alex<script>'), 'invalid-chars');
    assert.equal(validateNickname('Alex😀'), 'invalid-chars');
  });

  it('nettoie les espaces', () => {
    assert.equal(normalizeNickname('  Marie   Curie '), 'Marie Curie');
  });

  it('compare sans tenir compte de la casse ni des accents', () => {
    assert.equal(nicknameKey('Éloïse'), nicknameKey('eloise'));
    assert.notEqual(nicknameKey('Marie'), nicknameKey('Maria'));
  });
});
