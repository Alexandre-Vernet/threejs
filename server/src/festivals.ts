import {
  FESTIVAL_NOTICE_MS,
  FISHING_PRIZES,
  HARVEST_BONUS,
  HARVEST_BONUS_MAX,
  activeFestival,
  festivalDef,
  nextFestival,
  type FestivalMessage,
  type FestivalScore,
  type FestivalSlot,
  type FestivalView,
  type Season,
} from '@rivecourt/shared';

interface Entry {
  name: string;
  score: number;
}

export interface FestivalEnd {
  title: string;
  /** classement (concours de pêche) ; `prize` pour le podium */
  scores: (FestivalScore & { hash: string })[];
}

export type FestivalEvent =
  | { type: 'soon'; slot: FestivalSlot }
  | { type: 'start'; slot: FestivalSlot }
  | { type: 'end'; slot: FestivalSlot; result: FestivalEnd };

/**
 * Fêtes du village, calées sur l'heure réelle (toutes les 30 minutes, pour 10 minutes) : concours de pêche
 * (classement, podium récompensé) et fête de la cueillette (une pièce par récolte, plafonnée). Les scores sont
 * gardés par profil : un joueur qui se reconnecte pendant la fête retrouve le sien.
 */
export class Festivals {
  private current: { slot: FestivalSlot; scores: Map<string, Entry> } | null = null;
  private announced = -1;

  constructor(
    private readonly now: () => number,
    private readonly season: () => Season,
  ) {
    const a = activeFestival(this.now());
    // le serveur démarre pendant une fête : elle a lieu, avec des scores vierges
    if (a) this.current = { slot: a, scores: new Map() };
  }

  /** À appeler régulièrement (une fois par seconde suffit). */
  update(): FestivalEvent[] {
    const now = this.now();
    const out: FestivalEvent[] = [];
    const cur = this.current;
    if (cur && now >= cur.slot.endsAt) {
      out.push({ type: 'end', slot: cur.slot, result: this.finish(cur) });
      this.current = null;
    }
    const a = activeFestival(now);
    if (a && (!this.current || this.current.slot.startsAt !== a.startsAt)) {
      this.current = { slot: a, scores: new Map() };
      this.announced = a.startsAt;
      out.push({ type: 'start', slot: a });
    }
    const next = nextFestival(now);
    if (next.startsAt - now <= FESTIVAL_NOTICE_MS && this.announced !== next.startsAt) {
      this.announced = next.startsAt;
      out.push({ type: 'soon', slot: next });
    }
    return out;
  }

  private finish(cur: { slot: FestivalSlot; scores: Map<string, Entry> }): FestivalEnd {
    const def = festivalDef(cur.slot.kind, this.season());
    const scores = [...cur.scores]
      .map(([hash, e]) => ({ hash, name: e.name, score: e.score }))
      .filter((e) => e.score > 0)
      .sort((a, b) => b.score - a.score);
    const result: FestivalEnd = { title: `${def.icon} ${def.title}`, scores };
    if (cur.slot.kind === 'fishing')
      scores.slice(0, FISHING_PRIZES.length).forEach((e, i) => {
        (e as FestivalScore).prize = FISHING_PRIZES[i];
      });
    return result;
  }

  /** Un poisson pêché : compte pour le concours (s'il a lieu). Renvoie le nouveau score. */
  fishCaught(hash: string, name: string): number | undefined {
    if (this.current?.slot.kind !== 'fishing') return undefined;
    return this.bump(hash, name, 1);
  }

  /** Une récolte pendant la fête de la cueillette : pièces à verser (0 au-delà du plafond, ou hors fête). */
  harvested(hash: string, name: string): number {
    if (this.current?.slot.kind !== 'harvest') return 0;
    const before = this.current.scores.get(hash)?.score ?? 0;
    if (before >= HARVEST_BONUS_MAX) return 0;
    const gain = Math.min(HARVEST_BONUS, HARVEST_BONUS_MAX - before);
    this.bump(hash, name, gain);
    return gain;
  }

  private bump(hash: string, name: string, n: number): number {
    const scores = this.current!.scores;
    const e = scores.get(hash) ?? { name, score: 0 };
    e.name = name;
    e.score += n;
    scores.set(hash, e);
    return e.score;
  }

  view(hash: string): FestivalView | null {
    const cur = this.current;
    if (!cur) return null;
    const def = festivalDef(cur.slot.kind, this.season());
    const board = [...cur.scores.values()]
      .filter((e) => e.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((e) => ({ name: e.name, score: e.score }));
    return {
      ...def,
      left: Math.max(0, cur.slot.endsAt - this.now()),
      board: cur.slot.kind === 'fishing' ? board : [],
      mine: cur.scores.get(hash)?.score ?? 0,
    };
  }

  /** Message complet pour un joueur. */
  message(hash: string, extra: Partial<FestivalMessage> = {}): FestivalMessage {
    const now = this.now();
    const next = nextFestival(now);
    const def = festivalDef(next.kind, this.season());
    return {
      t: 'festival',
      state: this.view(hash),
      next: { kind: next.kind, icon: def.icon, title: def.title, in: next.startsAt - now },
      ...extra,
    };
  }
}
