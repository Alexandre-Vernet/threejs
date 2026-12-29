import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  emptyProgress,
  mergeProgress,
  mergeQuests,
  PROGRESS_LIMITS,
  sanitizeProgress,
} from './progress';
import { parseClientMessage } from './protocol';

const place = (id: string) => ({ id, icon: '🎬', label: `Lieu ${id}` });
const quest = (id: string, extra = {}) => ({
  id,
  step: 0,
  count: 0,
  seen: [],
  taken: [],
  ...extra,
});

describe('progression : validation', () => {
  it('refuse ce qui n’est pas un objet', () => {
    for (const v of [null, 3, 'x', [], undefined]) assert.equal(sanitizeProgress(v), null);
  });

  it('complète les parties absentes', () => {
    assert.deepEqual(sanitizeProgress({}), emptyProgress());
  });

  it('écarte les quêtes inconnues, les doublons et les valeurs hors limites', () => {
    const p = sanitizeProgress({
      guide: { done: ['move', 'move', 3, '', 'x'.repeat(99)], closed: 'oui' },
      quests: [
        quest('minou', { taken: [0, 0, 99, -1, 'a'] }),
        quest('minou'),
        quest('inconnue'),
        quest('cahiers', { step: 500 }),
        quest('oeufs', { count: 3, seen: ['a', 'a', 7] }),
        'n’importe quoi',
      ],
      visited: [place('cinema'), place('cinema'), 12, { id: 'x', icon: 3, label: 'y' }],
    })!;
    assert.deepEqual(p.guide, { done: ['move'], closed: false });
    assert.deepEqual(
      p.quests.map((q) => q.id),
      ['minou', 'oeufs'],
    );
    assert.deepEqual(p.quests[0]!.taken, [0]);
    assert.deepEqual(p.quests[1], quest('oeufs', { count: 3, seen: ['a'] }));
    assert.deepEqual(p.visited, [place('cinema')]);
  });

  it('borne la taille de ce qui est conservé', () => {
    const visited = Array.from({ length: 1000 }, (_, i) => place(`lieu${i}`));
    assert.equal(sanitizeProgress({ visited })!.visited.length, PROGRESS_LIMITS.visited);
  });

  it('passe par parseClientMessage', () => {
    const ok = parseClientMessage(
      JSON.stringify({ t: 'progress', progress: { guide: { done: ['move'] } } }),
    );
    assert.deepEqual(ok, {
      t: 'progress',
      progress: { guide: { done: ['move'], closed: false }, quests: [], visited: [] },
    });
    assert.equal(parseClientMessage('{"t":"progress","progress":12}'), null);
    assert.equal(parseClientMessage('{"t":"progress"}'), null);
  });
});

describe('progression : fusion', () => {
  const stored = {
    guide: { done: ['move'], closed: false },
    quests: [quest('minou')],
    visited: [place('cinema')],
  };

  it('sans progression connue, prend celle reçue', () => {
    const incoming = { ...stored, quests: [quest('cahiers')] };
    assert.deepEqual(mergeProgress(null, incoming, []), incoming);
  });

  it('réunit les ensembles qui ne font que grossir', () => {
    const m = mergeProgress(
      stored,
      { guide: { done: ['coin'], closed: true }, quests: [], visited: [place('musee')] },
      [],
    );
    assert.deepEqual(m.guide, { done: ['move', 'coin'], closed: true });
    assert.deepEqual(m.visited, [place('cinema'), place('musee')]);
  });

  it('une liste fermée le reste, même si un appareil en retard l’ignore', () => {
    const closed = { ...stored, guide: { done: ['move'], closed: true } };
    assert.equal(mergeProgress(closed, stored, []).guide.closed, true);
  });

  it('les quêtes en cours s’additionnent, sans les quêtes terminées', () => {
    const incoming = { ...stored, quests: [quest('cahiers'), quest('oeufs')] };
    assert.deepEqual(
      mergeProgress(stored, incoming, ['oeufs']).quests.map((q) => q.id),
      ['minou', 'cahiers'],
    );
  });

  it('chaque quête garde son état le plus avancé', () => {
    const behind = {
      ...stored,
      quests: [quest('minou', { step: 1 }), quest('cahiers', { count: 2 })],
    };
    const ahead = { ...stored, quests: [quest('minou'), quest('cahiers', { count: 3 })] };
    const m = mergeProgress(behind, ahead, []).quests;
    assert.equal(m.find((q) => q.id === 'minou')!.step, 1);
    assert.equal(m.find((q) => q.id === 'cahiers')!.count, 3);
    assert.deepEqual(
      mergeQuests([quest('a1', { taken: [0, 1] })], [quest('a1', { taken: [0] })])[0]!.taken,
      [0, 1],
    );
  });
});
