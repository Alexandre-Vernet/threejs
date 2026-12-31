import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeSnap, encode, encodeSnap, parseClientMessage, parseServerMessage } from './protocol';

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

describe('messages sociaux', () => {
  const p = (m: object) => parseClientMessage(JSON.stringify(m));

  it('valide les ordres d’amis', () => {
    assert.deepEqual(p({ t: 'friend', op: 'request', name: 'Bob' }), {
      t: 'friend',
      op: 'request',
      name: 'Bob',
    });
    assert.equal(p({ t: 'friend', op: 'ban', name: 'Bob' }), null);
    assert.equal(p({ t: 'friend', op: 'request', name: '' }), null);
    assert.equal(p({ t: 'friend', op: 'request', name: 'x'.repeat(40) }), null);
    assert.deepEqual(p({ t: 'tpfriend', id: 3 }), { t: 'tpfriend', id: 3 });
    assert.equal(p({ t: 'tpfriend', id: 0 }), null);
  });

  it('valide les émotes (noms connus seulement)', () => {
    assert.deepEqual(p({ t: 'emote', name: 'wave' }), { t: 'emote', name: 'wave' });
    assert.equal(p({ t: 'emote', name: 'danse-interdite' }), null);
  });

  it('valide les échanges et les offres', () => {
    assert.deepEqual(p({ t: 'trade', op: 'invite', id: 2 }), { t: 'trade', op: 'invite', id: 2 });
    assert.deepEqual(p({ t: 'trade', op: 'confirm' }), { t: 'trade', op: 'confirm' });
    assert.equal(p({ t: 'trade', op: 'steal' }), null);
    assert.deepEqual(p({ t: 'offer', items: [{ id: 'carpe', qty: 2 }], coins: 5 }), {
      t: 'offer',
      items: [{ id: 'carpe', qty: 2 }],
      coins: 5,
    });
    assert.equal(p({ t: 'offer', items: [{ id: 'carpe', qty: 0 }], coins: 0 }), null);
    assert.equal(p({ t: 'offer', items: [], coins: -1 }), null);
    assert.equal(p({ t: 'offer', items: Array(9).fill({ id: 'carpe', qty: 1 }), coins: 0 }), null);
    assert.equal(p({ t: 'offer', items: 'x', coins: 0 }), null);
  });

  it('valide les dons au projet', () => {
    assert.deepEqual(p({ t: 'fund', amount: 25 }), { t: 'fund', amount: 25 });
    assert.equal(p({ t: 'fund', amount: 0 }), null);
    assert.equal(p({ t: 'fund', amount: 101 }), null);
    assert.equal(p({ t: 'fund', amount: 1.5 }), null);
  });

  it('valide la voiture partagée', () => {
    assert.deepEqual(p({ t: 'ride', op: 'board', id: 4 }), { t: 'ride', op: 'board', id: 4 });
    assert.deepEqual(p({ t: 'ride', op: 'leave' }), { t: 'ride', op: 'leave' });
    assert.deepEqual(p({ t: 'ride', op: 'eject', id: 2 }), { t: 'ride', op: 'eject', id: 2 });
    assert.equal(p({ t: 'ride', op: 'board' }), null);
    assert.equal(p({ t: 'ride', op: 'steal', id: 2 }), null);
  });

  it('accepte l’état « passager » dans les positions', () => {
    assert.equal(p({ t: 'move', x: 1, y: 0, z: 2, yaw: 0, st: 'ride' })?.t, 'move');
  });

  it('valide les frappes dans le ballon', () => {
    assert.deepEqual(p({ t: 'kick', dx: 0.6, dz: -0.8, p: 1 }), {
      t: 'kick',
      dx: 0.6,
      dz: -0.8,
      p: 1,
    });
    assert.equal(p({ t: 'kick', dx: 0, dz: 0, p: 1 }), null);
    assert.equal(p({ t: 'kick', dx: 5, dz: 0, p: 1 }), null);
    assert.equal(p({ t: 'kick', dx: 1, dz: 0, p: -0.5 }), null);
    assert.equal(p({ t: 'kick', dx: 1, dz: 0, p: Number.NaN }), null);
  });

  it('valide les inscriptions à la course', () => {
    assert.deepEqual(p({ t: 'race', op: 'join' }), { t: 'race', op: 'join' });
    assert.deepEqual(p({ t: 'race', op: 'leave' }), { t: 'race', op: 'leave' });
    assert.equal(p({ t: 'race', op: 'win' }), null);
  });

  it('encode les positions en format compact et les relit à l’identique (à 1 cm près)', () => {
    const list = [
      { id: 3, x: 61.234, y: 0.14, z: -48.111, yaw: 1.234, st: 'walk' as const },
      { id: 9, x: -5, y: 2, z: 7, yaw: -3.1, st: 'ride' as const },
    ];
    const p = encodeSnap(list);
    assert.equal(p.length, 12);
    assert.deepEqual(decodeSnap(p), [
      { id: 3, x: 61.23, y: 0.14, z: -48.11, yaw: 1.23, st: 'walk' },
      { id: 9, x: -5, y: 2, z: 7, yaw: -3.1, st: 'ride' },
    ]);
    // nettement plus court que la liste d'objets
    assert.ok(JSON.stringify(p).length < JSON.stringify(list).length / 2);
  });

  it('lit la demande de déménagement', () => {
    assert.deepEqual(parseClientMessage(JSON.stringify({ t: 'claim', plot: 2, move: true })), {
      t: 'claim',
      plot: 2,
      move: true,
    });
    assert.deepEqual(parseClientMessage(JSON.stringify({ t: 'claim', plot: 2, move: 'oui' })), {
      t: 'claim',
      plot: 2,
    });
  });
});

describe('protocole : hauteur murale et suppression d’objet', () => {
  it('place : la hauteur est facultative, entière et bornée', () => {
    const base = { t: 'place', item: 'painting_sea', x: 4, z: 0, rot: 0 };
    assert.deepEqual(parseClientMessage(JSON.stringify(base)), base);
    assert.deepEqual(parseClientMessage(JSON.stringify({ ...base, y: -7 })), { ...base, y: -7 });
    assert.equal(parseClientMessage(JSON.stringify({ ...base, y: 1.5 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...base, y: 500 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...base, y: '3' })), null);
  });

  it('lap, fx, event : valeurs bornées, sortes connues', () => {
    const P = (m: unknown) => parseClientMessage(JSON.stringify(m));
    assert.deepEqual(P({ t: 'lap', time: 41.2 }), { t: 'lap', time: 41.2 });
    assert.equal(P({ t: 'lap', time: -1 }), null);
    assert.equal(P({ t: 'lap', time: '40' }), null);
    const fx = { t: 'fx', kind: 'rocket', o: [1, 2, 3], d: [0, 0, 1] };
    assert.deepEqual(P(fx), fx);
    assert.equal(P({ ...fx, kind: 'bombe' }), null);
    assert.equal(P({ ...fx, d: [0, 0, 9] }), null);
    assert.equal(P({ ...fx, o: [1, 2] }), null);
    assert.deepEqual(P({ t: 'event', id: 'thief' }), { t: 'event', id: 'thief' });
    assert.equal(P({ t: 'event', id: 'apocalypse' }), null);
  });

  it('sellItem : objet, quantité positive et identifiant de demande', () => {
    const m = { t: 'sellItem', item: 'carpe', qty: 3, rid: 12 };
    assert.deepEqual(parseClientMessage(JSON.stringify(m)), m);
    assert.equal(parseClientMessage(JSON.stringify({ ...m, qty: 0 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...m, qty: -2 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...m, qty: 2.5 })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...m, item: '' })), null);
    assert.equal(parseClientMessage(JSON.stringify({ ...m, rid: 'x' })), null);
  });
});
