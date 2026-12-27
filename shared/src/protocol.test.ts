import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encode, parseClientMessage, parseServerMessage } from './protocol';

const hello = { t: 'hello', v: 1, name: 'Alex', avatar: 3, token: 'abcdef123456' };

describe('protocole : messages client', () => {
  it('accepte un hello valide', () => {
    assert.deepEqual(parseClientMessage(JSON.stringify(hello)), hello);
  });

  it('refuse un hello avec un avatar hors limites ou un jeton trop court', () => {
    assert.equal(parseClientMessage(JSON.stringify({ ...hello, avatar: 12 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...hello, avatar: -1 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...hello, token: 'abc' })), null);
  });

  it('accepte une position valide et refuse les valeurs aberrantes', () => {
    const move = { t: 'move', x: 1.5, y: 0, z: -20, yaw: 3.1, st: 'walk' };
    assert.deepEqual(parseClientMessage(JSON.stringify(move)), move);
    assert.equal(parseClientMessage(JSON.stringify({ ...move, x: 1e9 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...move, x: null })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...move, st: 'teleport' })), null);
    assert.equal(parseClientMessage('{"t":"move","x":"1","y":0,"z":0,"yaw":0,"st":"idle"}'), null);
  });

  it('valide le chat, le signalement et le ping', () => {
    assert.deepEqual(parseClientMessage('{"t":"chat","text":"Bonjour"}'), {
      t: 'chat',
      text: 'Bonjour',
    });
    assert.equal(parseClientMessage(JSON.stringify({ t: 'chat', text: 'x'.repeat(2000) })), null);
    assert.deepEqual(parseClientMessage('{"t":"report","id":4,"reason":"spam"}'), {
      t: 'report',
      id: 4,
      reason: 'spam',
    });
    assert.equal(parseClientMessage('{"t":"report","id":0,"reason":"spam"}'), null);
    assert.deepEqual(parseClientMessage('{"t":"ping","n":7}'), { t: 'ping', n: 7 });
  });

  it('refuse le JSON invalide, les types inconnus et les non-objets', () => {
    assert.equal(parseClientMessage('pas du json'), null);
    assert.equal(parseClientMessage('[1,2]'), null);
    assert.equal(parseClientMessage('null'), null);
    assert.equal(parseClientMessage('{"t":"hack"}'), null);
    assert.equal(parseClientMessage('{}'), null);
  });
});

describe('protocole : messages serveur', () => {
  it('encode puis décode un message', () => {
    const msg = { t: 'leave', id: 5 } as const;
    assert.deepEqual(parseServerMessage(encode(msg)), msg);
  });

  it('refuse un message sans type', () => {
    assert.equal(parseServerMessage('{"id":5}'), null);
    assert.equal(parseServerMessage('nope'), null);
  });
});

describe('protocole : économie', () => {
  it('valide dépenses, récompenses, pièces et achats', () => {
    assert.deepEqual(parseClientMessage('{"t":"spend","amount":3,"reason":"voeu"}'), {
      t: 'spend',
      amount: 3,
      reason: 'voeu',
    });
    assert.equal(parseClientMessage('{"t":"spend","amount":-3,"reason":"x"}'), null);
    assert.equal(parseClientMessage('{"t":"spend","amount":1.5,"reason":"x"}'), null);
    assert.deepEqual(parseClientMessage('{"t":"earn","source":"quest:abc","amount":4}'), {
      t: 'earn',
      source: 'quest:abc',
      amount: 4,
    });
    assert.equal(parseClientMessage('{"t":"earn","source":"q","amount":4}'), null);
    assert.deepEqual(parseClientMessage('{"t":"collect","coin":12}'), { t: 'collect', coin: 12 });
    assert.equal(parseClientMessage('{"t":"collect","coin":999}'), null);
    assert.deepEqual(parseClientMessage('{"t":"buy","shop":"bakery","rid":5}'), {
      t: 'buy',
      shop: 'bakery',
      rid: 5,
    });
    assert.equal(parseClientMessage('{"t":"buy","shop":"","rid":5}'), null);
  });
});
