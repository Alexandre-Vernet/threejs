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
    // janvier (hiver) : beau temps sous 0,45, pluie jusqu'à 0,6, neige au-delà
    const values = [0, 0.5]; // délai minimal (3 min), puis tirage « pluie »
    const clock = new WorldClock({ now: () => now, random: () => values.shift() ?? 0.5 });
    now = 60_000;
    assert.equal(clock.tick(), false);
    assert.equal(clock.weather, 'clear');
    now = 181_000;
    assert.equal(clock.tick(), true);
    assert.equal(clock.weather, 'rain');
  });

  it('suit la saison du calendrier : de la neige en hiver, jamais en été', () => {
    const july = Date.UTC(2026, 6, 14);
    let now = july;
    const summer = new WorldClock({ now: () => now, random: () => 0.99 });
    assert.equal(summer.season, 'summer');
    now += 10 * 60_000;
    summer.tick();
    assert.equal(summer.weather, 'rain');
    now = Date.UTC(2026, 11, 27);
    const winter = new WorldClock({ now: () => now, random: () => 0.99 });
    assert.equal(winter.season, 'winter');
    now += 10 * 60_000;
    winter.tick();
    assert.equal(winter.weather, 'snow');
  });
});
