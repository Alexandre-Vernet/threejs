import {
  LAP_MAX_SECONDS,
  LAP_MIN_SECONDS,
  LAP_BOARD_SIZE,
  type LapRecord,
} from '@rivecourt/shared';
import type { ProfileStore } from './store';

const STATE_KEY = 'laps';

interface StoredLap extends LapRecord {
  /** clé du pseudo : un seul temps (le meilleur) par joueur */
  key: string;
  at: number;
}

/**
 * Meilleurs tours du circuit, communs à tout le village et gardés d'un redémarrage à l'autre : un temps par joueur
 * (son meilleur), les `LAP_BOARD_SIZE` meilleurs affichés sur le panneau du circuit chez tout le monde.
 */
export class LapBoard {
  private laps: StoredLap[] = [];

  constructor(private store: ProfileStore) {
    try {
      const raw = JSON.parse(store.getState(STATE_KEY) ?? '[]') as unknown;
      if (Array.isArray(raw))
        this.laps = raw.filter(
          (l): l is StoredLap =>
            !!l &&
            typeof l.name === 'string' &&
            typeof l.key === 'string' &&
            typeof l.t === 'number' &&
            l.t >= LAP_MIN_SECONDS,
        );
    } catch {
      this.laps = [];
    }
    this.sort();
  }

  /** Le classement tel qu'il est affiché (du meilleur au moins bon). */
  records(): LapRecord[] {
    return this.laps.slice(0, LAP_BOARD_SIZE).map(({ name, t }) => ({ name, t }));
  }

  /**
   * Un tour bouclé par un joueur. Renvoie vrai si le classement affiché a changé (à diffuser). Un temps impossible
   * (trop court, trop long) est ignoré.
   */
  submit(name: string, key: string, t: number, now: number): boolean {
    if (!Number.isFinite(t) || t < LAP_MIN_SECONDS || t > LAP_MAX_SECONDS) return false;
    const time = Math.round(t * 1000) / 1000;
    const mine = this.laps.find((l) => l.key === key);
    if (mine && mine.t <= time) return false;
    const before = JSON.stringify(this.records());
    if (mine) Object.assign(mine, { name, t: time, at: now });
    else this.laps.push({ name, key, t: time, at: now });
    this.sort();
    // on garde un peu plus que l'affichage, pour qu'un joueur qui progresse puisse y entrer
    this.laps = this.laps.slice(0, LAP_BOARD_SIZE * 5);
    this.store.setState(STATE_KEY, JSON.stringify(this.laps));
    return JSON.stringify(this.records()) !== before;
  }

  /** Changement de pseudo : le record suit le joueur. */
  rename(key: string, name: string) {
    const mine = this.laps.find((l) => l.key === key);
    if (mine) mine.name = name;
  }

  private sort() {
    this.laps.sort((a, b) => a.t - b.t || a.at - b.at);
  }
}
