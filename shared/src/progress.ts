import { QUEST_REWARDS } from './quests';

/**
 * Progression « légère » d'un joueur, conservée côté serveur pour qu'elle suive le compte d'un appareil à l'autre :
 * objectifs des premiers pas, quêtes en cours (étape, compteurs, objets ramassés) et lieux visités.
 * Rien de tout cela ne rapporte de l'argent (les récompenses restent validées une à une par le serveur) : on garde
 * donc une validation simple, qui borne surtout la taille de ce qui est stocké.
 */

/** Une quête en cours telle que le client la suit. */
export interface QuestProgress {
  id: string;
  step: number;
  count: number;
  seen: string[];
  taken: number[];
}

/** Un lieu découvert : de quoi refaire son badge sur un autre appareil. */
export interface PlaceVisit {
  id: string;
  icon: string;
  label: string;
}

export interface GuideProgress {
  /** objectifs des « premiers pas » déjà accomplis */
  done: string[];
  /** le joueur a fini ou fermé la liste : elle ne revient plus */
  closed: boolean;
}

export interface Progress {
  guide: GuideProgress;
  quests: QuestProgress[];
  /** lieux découverts (badges sous l'horloge) */
  visited: PlaceVisit[];
}

export const PROGRESS_LIMITS = {
  guide: 24,
  quests: 24,
  visited: 300,
  idLength: 40,
} as const;

export const emptyProgress = (): Progress => ({
  guide: { done: [], closed: false },
  quests: [],
  visited: [],
});

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Liste de chaînes courtes, sans doublon, bornée. */
const strings = (v: unknown, max: number, len: number = PROGRESS_LIMITS.idLength): string[] => {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const s of v) {
    if (typeof s === 'string' && s.length > 0 && s.length <= len) out.add(s);
    if (out.size >= max) break;
  }
  return [...out];
};

function places(v: unknown): PlaceVisit[] {
  if (!Array.isArray(v)) return [];
  const out = new Map<string, PlaceVisit>();
  for (const p of v) {
    if (!isObject(p)) continue;
    const { id, icon, label } = p;
    if (typeof id !== 'string' || id.length === 0 || id.length > PROGRESS_LIMITS.idLength) continue;
    if (
      typeof icon !== 'string' ||
      icon.length > 16 ||
      typeof label !== 'string' ||
      label.length > 80
    )
      continue;
    if (!out.has(id)) out.set(id, { id, icon, label });
    if (out.size >= PROGRESS_LIMITS.visited) break;
  }
  return [...out.values()];
}

const int = (v: unknown, min: number, max: number): number | undefined =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : undefined;

function sanitizeQuest(v: unknown): QuestProgress | null {
  if (!isObject(v) || typeof v['id'] !== 'string' || !(v['id'] in QUEST_REWARDS)) return null;
  const step = int(v['step'], 0, 20);
  if (step === undefined) return null;
  const taken = Array.isArray(v['taken'])
    ? [...new Set(v['taken'].filter((n): n is number => int(n, 0, 20) !== undefined))].slice(0, 10)
    : [];
  return {
    id: v['id'],
    step,
    count: int(v['count'], 0, 999) ?? 0,
    seen: strings(v['seen'], 30, 80),
    taken,
  };
}

/**
 * Nettoie une progression reçue : renvoie `null` si ce n'est pas du tout une progression, sinon une version bornée
 * (quêtes inconnues, doublons et valeurs hors limites écartés).
 */
export function sanitizeProgress(raw: unknown): Progress | null {
  if (!isObject(raw)) return null;
  const guide = isObject(raw['guide']) ? raw['guide'] : {};
  const quests: QuestProgress[] = [];
  if (Array.isArray(raw['quests'])) {
    for (const q of raw['quests'].slice(0, PROGRESS_LIMITS.quests * 2)) {
      const s = sanitizeQuest(q);
      if (s && !quests.some((x) => x.id === s.id)) quests.push(s);
      if (quests.length >= PROGRESS_LIMITS.quests) break;
    }
  }
  return {
    guide: {
      done: strings(guide['done'], PROGRESS_LIMITS.guide),
      closed: guide['closed'] === true,
    },
    quests,
    visited: places(raw['visited']),
  };
}

const union = (a: readonly string[], b: readonly string[], max: number) =>
  [...new Set([...a, ...b])].slice(0, max);

/** Avancement d'une quête, pour garder la plus avancée quand deux appareils ont chacun la leur. */
const advance = (q: QuestProgress): number =>
  q.step * 1_000_000 + q.count * 1000 + q.taken.length * 20 + q.seen.length;

/** Réunit deux listes de quêtes en cours : chaque quête garde son état le plus avancé ; les quêtes terminées disparaissent. */
export function mergeQuests(
  a: readonly QuestProgress[],
  b: readonly QuestProgress[],
  questsDone: readonly string[] = [],
): QuestProgress[] {
  const out = new Map<string, QuestProgress>();
  for (const q of [...a, ...b]) {
    if (questsDone.includes(q.id)) continue;
    const cur = out.get(q.id);
    if (!cur || advance(q) > advance(cur)) out.set(q.id, q);
  }
  return [...out.values()].slice(0, PROGRESS_LIMITS.quests);
}

const mergePlaces = (a: readonly PlaceVisit[], b: readonly PlaceVisit[]): PlaceVisit[] => {
  const out = new Map<string, PlaceVisit>();
  for (const p of [...a, ...b]) if (!out.has(p.id)) out.set(p.id, p);
  return [...out.values()].slice(0, PROGRESS_LIMITS.visited);
};

/**
 * Fusionne ce que le client envoie avec ce que le serveur connaît. Les ensembles qui ne font que grossir (premiers
 * pas, lieux visités) sont réunis : un appareil en retard ne fait jamais perdre une étape à l'autre. Une quête en
 * cours ne disparaît que par sa fin (le serveur sait alors qu'elle est terminée) : on garde l'état le plus avancé de
 * chacune, sans celles déjà terminées.
 */
export function mergeProgress(
  stored: Progress | null,
  incoming: Progress,
  questsDone: readonly string[],
): Progress {
  const base = stored ?? emptyProgress();
  return {
    guide: {
      done: union(base.guide.done, incoming.guide.done, PROGRESS_LIMITS.guide),
      closed: base.guide.closed || incoming.guide.closed,
    },
    quests: mergeQuests(base.quests, incoming.quests, questsDone),
    visited: mergePlaces(base.visited, incoming.visited),
  };
}
