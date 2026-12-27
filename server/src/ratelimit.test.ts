import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TokenBucket } from './ratelimit';

describe('seau à jetons', () => {
  it('autorise une rafale puis bloque', () => {
    const now = 0;
    const b = new TokenBucket(3, 1, () => now);
    assert.deepEqual([b.take(), b.take(), b.take(), b.take()], [true, true, true, false]);
  });

  it('se recharge avec le temps, sans dépasser sa capacité', () => {
    let now = 0;
    const b = new TokenBucket(2, 1, () => now);
    b.take();
    b.take();
    assert.equal(b.take(), false);
    now = 1000;
    assert.equal(b.take(), true);
    assert.equal(b.take(), false);
    now = 100_000;
    assert.deepEqual([b.take(), b.take(), b.take()], [true, true, false]);
  });
});
