import {
  BITE_MAX_MS,
  BITE_MIN_MS,
  CAMPFIRE,
  COOKING_RANGE,
  FISHING_RANGE,
  GATHER_RANGE,
  POND,
  REEL_WINDOW_MS,
  RESPAWN_MS,
  SPOTS,
  SPOT_TOOL,
  pickFish,
  pickSpotLoot,
  type FishingMessage,
  type Weather,
} from '@rivecourt/shared';
import * as economy from './economy';
import type { Profile } from './store';

/** État de la pêche d'un joueur : la touche se fait attendre, puis ça mord (il faut ferrer avant `escapeAt`). */
export type FishState = { phase: 'waiting'; biteAt: number } | { phase: 'bite'; escapeAt: number };

/** Ce dont les activités ont besoin de connaître d'un joueur. */
export interface Actor {
  profile: Profile;
  /** dernière position connue */
  pos?: { x: number; z: number };
  fishing?: FishState;
}

const distance = (a: { x: number; z: number }, x: number, z: number) =>
  Math.hypot(a.x - x, a.z - z);

export const nearPond = (a: Actor) => !!a.pos && distance(a.pos, POND.cx, POND.cz) <= FISHING_RANGE;
export const nearCampfire = (a: Actor) =>
  !!a.pos && distance(a.pos, CAMPFIRE.x, CAMPFIRE.z) <= COOKING_RANGE;

/**
 * Emplacements de cueillette partagés par tous les joueurs : une fois cueilli, un emplacement est vide pour tout
 * le monde jusqu'à ce qu'il repousse.
 */
export class Spots {
  private readyAt = new Map<number, number>();
  private lastKey = '';

  constructor(private now: () => number) {}

  isReady(id: number): boolean {
    return (this.readyAt.get(id) ?? 0) <= this.now();
  }

  /** Vide l'emplacement : il repoussera après le délai propre à son type. */
  deplete(id: number): void {
    const spot = SPOTS[id];
    if (spot) this.readyAt.set(id, this.now() + RESPAWN_MS[spot.kind]);
  }

  depleted(): number[] {
    const now = this.now();
    return [...this.readyAt]
      .filter(([, at]) => at > now)
      .map(([id]) => id)
      .sort((a, b) => a - b);
  }

  /** Renvoie la liste des emplacements vides si elle a changé depuis le dernier appel, sinon `undefined`. */
  changes(): number[] | undefined {
    const now = this.now();
    for (const [id, at] of this.readyAt) if (at <= now) this.readyAt.delete(id);
    const list = this.depleted();
    const key = list.join(',');
    if (key === this.lastKey) return undefined;
    this.lastKey = key;
    return list;
  }
}

/** Cueillette : emplacement existant, prêt et à portée du joueur. */
export function gather(
  a: Actor,
  spots: Spots,
  spotId: number,
  r: number,
  hour = 12,
  weather: Weather = 'clear',
): economy.EcoResult {
  const spot = SPOTS[spotId];
  if (!spot) return { ok: false, error: 'unknown' };
  if (!a.pos || distance(a.pos, spot.x, spot.z) > GATHER_RANGE) return { ok: false, error: 'far' };
  if (!spots.isReady(spotId)) return { ok: false, error: 'depleted' };
  // certains emplacements exigent un outil en bon état (filet, pelle)
  const tool = SPOT_TOOL[spot.kind];
  if (tool && economy.findTool(a.profile, tool) < 0) return { ok: false, error: 'tool' };
  const result = economy.keepCatch(a.profile, pickSpotLoot(spot.kind, r, hour, weather));
  if (!result.ok) return result;
  spots.deplete(spotId);
  const broken = tool ? economy.wearTool(a.profile, tool) : false;
  return broken ? { ...result, broken, tool } : result;
}

/** Lance la ligne : exige une canne en état et d'être près de l'étang. Le poisson mordra dans quelques secondes. */
export function cast(a: Actor, now: number, rnd: () => number): FishingMessage {
  if (a.fishing) return { t: 'fishing', state: a.fishing.phase === 'bite' ? 'bite' : 'waiting' };
  if (economy.findRod(a.profile) < 0) return { t: 'fishing', state: 'idle', reason: 'tool' };
  if (!nearPond(a)) return { t: 'fishing', state: 'idle', reason: 'far' };
  a.fishing = { phase: 'waiting', biteAt: now + BITE_MIN_MS + rnd() * (BITE_MAX_MS - BITE_MIN_MS) };
  return { t: 'fishing', state: 'waiting' };
}

export function cancel(a: Actor): FishingMessage {
  a.fishing = undefined;
  return { t: 'fishing', state: 'idle' };
}

/** Avance le temps : ça mord quand le délai est écoulé, et le poisson s'échappe si on ferre trop tard. */
export function fishTick(a: Actor, now: number): FishingMessage | undefined {
  const f = a.fishing;
  if (!f) return undefined;
  if (f.phase === 'waiting' && now >= f.biteAt) {
    a.fishing = { phase: 'bite', escapeAt: now + REEL_WINDOW_MS };
    return { t: 'fishing', state: 'bite' };
  }
  if (f.phase === 'bite' && now >= f.escapeAt) {
    a.fishing = undefined;
    return { t: 'fishing', state: 'lost', reason: 'late' };
  }
  return undefined;
}

export type ReelOutcome = { message: FishingMessage; result?: economy.EcoResult };

/** Ferrage : trop tôt, le poisson file ; au bon moment, on attrape un poisson (et la canne s'use). */
export function reel(a: Actor, hour: number, weather: Weather, rnd: () => number): ReelOutcome {
  const f = a.fishing;
  if (!f) return { message: { t: 'fishing', state: 'idle' } };
  if (f.phase === 'waiting') {
    a.fishing = undefined;
    return { message: { t: 'fishing', state: 'lost', reason: 'early' } };
  }
  a.fishing = undefined;
  if (!nearPond(a)) return { message: { t: 'fishing', state: 'lost', reason: 'far' } };
  const kept = economy.keepCatch(a.profile, pickFish(hour, weather, rnd()));
  if (!kept.ok) return { message: { t: 'fishing', state: 'lost', reason: 'full' }, result: kept };
  // la canne perd un point à chaque prise
  const broken = economy.wearRod(a.profile);
  return {
    message: { t: 'fishing', state: 'idle' },
    result: broken ? { ...kept, broken, tool: 'rod' } : { ...kept, broken },
  };
}
