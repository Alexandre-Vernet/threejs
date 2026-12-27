import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { WorldClock } from './clock';

describe('horloge du monde', () => {
  it('avance à la vitesse demandée et reboucle à 24 h', () => {
    let now = 0;
    const clock = new WorldClock({ startHour: 10, hps: 1, now: () => now });
    assert.equal(clock.hour(), 10);
    now = 5000;
    assert.equal(clock.hour(), 15);
    now = 20_000;
    assert.equal(clock.hour(), 6);
  });

  it('change la météo après le délai, pas avant', () => {
    let now = 0;
    const values = [0, 0.7]; // délai minimal (3 min), puis tirage « pluie »
    const clock = new WorldClock({ now: () => now, random: () => values.shift() ?? 0.7 });
    now = 60_000;
    assert.equal(clock.tick(), false);
    assert.equal(clock.weather, 'clear');
    now = 181_000;
    assert.equal(clock.tick(), true);
    assert.equal(clock.weather, 'rain');
  });
});
