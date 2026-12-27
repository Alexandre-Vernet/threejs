import { seasonOf, seasonalWeather, type Season, type Weather } from '@rivecourt/shared';

/** Heures de jeu par seconde réelle : 24 h de jeu = 10 minutes (comme dans le jeu solo). */
export const DEFAULT_HPS = 1 / 25;

export interface ClockOptions {
  startHour?: number;
  hps?: number;
  now?: () => number;
  random?: () => number;
}

/**
 * Horloge et météo du village, communes à tous les joueurs. Le temps avance en continu côté serveur ;
 * les clients se recalent régulièrement sur `hour()`.
 */
export class WorldClock {
  weather: Weather = 'clear';
  readonly hps: number;
  private readonly startHour: number;
  private readonly startedAt: number;
  private nextWeatherAt: number;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(opts: ClockOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
    this.hps = opts.hps ?? DEFAULT_HPS;
    this.startHour = opts.startHour ?? 10.5;
    this.startedAt = this.now();
    this.nextWeatherAt = this.startedAt + this.nextDelay();
  }

  /** Heure du jour (0 → 24). */
  hour(): number {
    const elapsed = (this.now() - this.startedAt) / 1000;
    return (this.startHour + elapsed * this.hps) % 24;
  }

  /** Saison du calendrier réel : elle règle la météo (pas de neige en été…). */
  get season(): Season {
    return seasonOf(this.now());
  }

  /** À appeler régulièrement : change la météo de temps en temps, selon la saison. Renvoie `true` si elle a changé. */
  tick(): boolean {
    if (this.now() < this.nextWeatherAt) return false;
    this.nextWeatherAt = this.now() + this.nextDelay();
    const before = this.weather;
    this.weather = seasonalWeather(this.season, this.random());
    return this.weather !== before;
  }

  /** Entre 3 et 7 minutes avant le prochain changement de météo. */
  private nextDelay(): number {
    return (180 + this.random() * 240) * 1000;
  }
}
