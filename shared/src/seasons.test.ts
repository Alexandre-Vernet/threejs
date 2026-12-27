import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FESTIVAL_DURATION_MS,
  FESTIVAL_PERIOD_MS,
  SEASONS,
  SEASON_IDS,
  activeFestival,
  festivalDef,
  festivalSlot,
  nextFestival,
  seasonOf,
  seasonalWeather,
} from './seasons';

describe('saisons', () => {
  it('suivent les mois du calendrier', () => {
    assert.equal(seasonOf(Date.UTC(2026, 0, 15)), 'winter');
    assert.equal(seasonOf(Date.UTC(2026, 2, 1)), 'spring');
    assert.equal(seasonOf(Date.UTC(2026, 6, 14)), 'summer');
    assert.equal(seasonOf(Date.UTC(2026, 9, 31)), 'autumn');
    assert.equal(seasonOf(Date.UTC(2026, 11, 27)), 'winter');
  });

  it('ont des probabilités de météo cohérentes, sans neige au printemps ni en été', () => {
    for (const id of SEASON_IDS) {
      const w = SEASONS[id].weather;
      assert.ok(Math.abs(w.clear + w.rain + w.snow - 1) < 1e-9, id);
    }
    for (let r = 0; r < 1; r += 0.01) {
      assert.notEqual(seasonalWeather('summer', r), 'snow');
      assert.notEqual(seasonalWeather('spring', r), 'snow');
    }
    assert.equal(seasonalWeather('winter', 0.99), 'snow');
  });
});

describe('calendrier des fêtes', () => {
  const t0 =
    Math.floor(Date.UTC(2026, 11, 27, 10) / (2 * FESTIVAL_PERIOD_MS)) * 2 * FESTIVAL_PERIOD_MS;

  it('alterne concours de pêche et fête de la cueillette toutes les 30 minutes', () => {
    assert.equal(festivalSlot(t0).kind, 'fishing');
    assert.equal(festivalSlot(t0 + FESTIVAL_PERIOD_MS).kind, 'harvest');
    assert.equal(festivalSlot(t0 + 2 * FESTIVAL_PERIOD_MS).kind, 'fishing');
  });

  it('une fête dure 10 minutes, puis on attend la suivante', () => {
    assert.equal(activeFestival(t0 + 1000)?.startsAt, t0);
    assert.equal(activeFestival(t0 + FESTIVAL_DURATION_MS), null);
    assert.equal(nextFestival(t0 + 1000).startsAt, t0 + FESTIVAL_PERIOD_MS);
    assert.equal(nextFestival(t0 + FESTIVAL_DURATION_MS + 1).kind, 'harvest');
  });

  it('change de nom avec la saison', () => {
    assert.equal(festivalDef('harvest', 'autumn').title, 'Fête des récoltes');
    assert.equal(festivalDef('harvest', 'spring').title, 'Fête des fleurs');
    assert.match(festivalDef('fishing', 'winter').title, /glace/);
  });
});
