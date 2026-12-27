/** Saisons et fêtes du village : calendrier commun, calculé à partir de l'heure réelle (client et serveur). */

import type { Weather } from './protocol';

// ---------- saisons ----------

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASON_IDS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

export interface SeasonDef {
  id: Season;
  name: string;
  icon: string;
  /** probabilités de beau temps, de pluie et de neige à chaque changement de météo (somme = 1) */
  weather: Readonly<Record<Weather, number>>;
}

export const SEASONS: Readonly<Record<Season, SeasonDef>> = {
  spring: {
    id: 'spring',
    name: 'Printemps',
    icon: '🌸',
    weather: { clear: 0.6, rain: 0.4, snow: 0 },
  },
  summer: { id: 'summer', name: 'Été', icon: '☀️', weather: { clear: 0.82, rain: 0.18, snow: 0 } },
  autumn: {
    id: 'autumn',
    name: 'Automne',
    icon: '🍂',
    weather: { clear: 0.5, rain: 0.45, snow: 0.05 },
  },
  winter: {
    id: 'winter',
    name: 'Hiver',
    icon: '❄️',
    weather: { clear: 0.45, rain: 0.15, snow: 0.4 },
  },
};

/** Saison du calendrier réel (hémisphère nord, par mois entiers, en temps universel). */
export function seasonOf(ms: number): Season {
  const m = new Date(ms).getUTCMonth(); // 0 = janvier
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}

/** Tire une météo selon la saison (`r` dans [0, 1)). */
export function seasonalWeather(season: Season, r: number): Weather {
  const w = SEASONS[season].weather;
  if (r < w.clear) return 'clear';
  if (r < w.clear + w.rain) return 'rain';
  return w.snow > 0 ? 'snow' : 'rain';
}

// ---------- fêtes du village ----------

export type FestivalKind = 'fishing' | 'harvest';

/** Une fête commence toutes les 30 minutes (à l'heure pile et à la demie) et dure 10 minutes. */
export const FESTIVAL_PERIOD_MS = 30 * 60_000;
export const FESTIVAL_DURATION_MS = 10 * 60_000;
/** Annonce envoyée à tous les joueurs avant le début. */
export const FESTIVAL_NOTICE_MS = 2 * 60_000;

/** Concours de pêche : récompenses du podium (le plus de poissons pêchés pendant la fête). */
export const FISHING_PRIZES: readonly number[] = [15, 10, 5];
/** Fête de la cueillette : pièce offerte à chaque récolte, dans la limite de ce plafond par joueur et par fête. */
export const HARVEST_BONUS = 1;
export const HARVEST_BONUS_MAX = 10;

export interface FestivalDef {
  kind: FestivalKind;
  icon: string;
  title: string;
  sub: string;
}

/** Nom et description d'une fête, selon la saison. */
export function festivalDef(kind: FestivalKind, season: Season): FestivalDef {
  if (kind === 'fishing')
    return {
      kind,
      icon: '🎣',
      title: season === 'winter' ? 'Concours de pêche sous la glace' : 'Concours de pêche',
      sub: `Pêchez le plus de poissons à l'étang : ${FISHING_PRIZES.join(', ')} 🪙 pour le podium.`,
    };
  const names: Record<Season, [string, string]> = {
    spring: ['🌸', 'Fête des fleurs'],
    summer: ['🍓', 'Fête des fruits'],
    autumn: ['🍂', 'Fête des récoltes'],
    winter: ['🎄', "Marché d'hiver"],
  };
  const [icon, title] = names[season];
  return {
    kind,
    icon,
    title,
    sub: `Chaque cueillette ou récolte rapporte +${HARVEST_BONUS} 🪙 (jusqu'à ${HARVEST_BONUS_MAX}).`,
  };
}

export interface FestivalSlot {
  kind: FestivalKind;
  startsAt: number;
  endsAt: number;
}

/** Fête du créneau qui contient `ms` (elle peut être finie ou pas encore commencée : comparer avec `startsAt`/`endsAt`). */
export function festivalSlot(ms: number): FestivalSlot {
  const n = Math.floor(ms / FESTIVAL_PERIOD_MS);
  const startsAt = n * FESTIVAL_PERIOD_MS;
  return {
    kind: n % 2 === 0 ? 'fishing' : 'harvest',
    startsAt,
    endsAt: startsAt + FESTIVAL_DURATION_MS,
  };
}

/** Fête en cours à l'instant `ms`, ou `null`. */
export function activeFestival(ms: number): FestivalSlot | null {
  const s = festivalSlot(ms);
  return ms < s.endsAt ? s : null;
}

/** Prochaine fête qui n'a pas encore commencé. */
export function nextFestival(ms: number): FestivalSlot {
  return festivalSlot(festivalSlot(ms).startsAt + FESTIVAL_PERIOD_MS);
}

export interface FestivalScore {
  name: string;
  score: number;
  prize?: number;
}

/** État d'une fête vu par un joueur (durées en ms, pour ne pas dépendre de l'horloge du navigateur). */
export interface FestivalView {
  kind: FestivalKind;
  icon: string;
  title: string;
  sub: string;
  /** temps restant avant la fin */
  left: number;
  /** classement (concours de pêche) */
  board: FestivalScore[];
  /** mon score */
  mine: number;
}
