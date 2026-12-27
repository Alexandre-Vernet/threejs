import {
  FUND_MAX,
  INVENTORY_SLOTS,
  ITEMS,
  MAX_FRIENDS,
  MAX_PENDING_REQUESTS,
  PROJECTS,
  TRADE_INVITE_MS,
  TRADE_MAX_STACKS,
  TRADE_RANGE,
  addToInventory,
  countItem,
  nicknameKey,
  removeFromInventory,
  type FriendError,
  type FriendsState,
  type ItemStack,
  type ProjectDef,
  type ProjectState,
  type TradeError,
  type TradeOffer,
  type TradeView,
} from '@rivecourt/shared';
import type { Profile, ProfileStore } from './store';

// ---------- amis ----------

export type FriendResult =
  { ok: true; other: Profile; accepted?: boolean } | { ok: false; error: FriendError };
const failF = (error: FriendError): { ok: false; error: FriendError } => ({ ok: false, error });

/** Liste d'amis : demandes, acceptation, retrait. L'amitié est réciproque et conservée dans la base. */
export class Friends {
  constructor(private store: ProfileStore) {}

  areFriends(a: string, b: string): boolean {
    return this.store.friendsOf(a).includes(b);
  }

  request(me: Profile, targetName: string): FriendResult {
    const target = this.store.findByName(nicknameKey(targetName));
    if (!target) return failF('unknown');
    if (target.tokenHash === me.tokenHash) return failF('self');
    if (this.areFriends(me.tokenHash, target.tokenHash)) return failF('already');
    // il m'avait déjà demandé : c'est une acceptation
    if (this.store.requestsTo(me.tokenHash).includes(target.tokenHash))
      return this.accept(me, target.name);
    if (this.store.requestsFrom(me.tokenHash).includes(target.tokenHash)) return failF('pending');
    if (this.store.friendsOf(me.tokenHash).length >= MAX_FRIENDS) return failF('limit');
    if (this.store.requestsTo(target.tokenHash).length >= MAX_PENDING_REQUESTS)
      return failF('limit');
    this.store.addRequest(me.tokenHash, target.tokenHash);
    return { ok: true, other: target };
  }

  accept(me: Profile, name: string): FriendResult {
    const other = this.store.findByName(nicknameKey(name));
    if (!other || !this.store.requestsTo(me.tokenHash).includes(other.tokenHash))
      return failF('no-request');
    if (
      this.store.friendsOf(me.tokenHash).length >= MAX_FRIENDS ||
      this.store.friendsOf(other.tokenHash).length >= MAX_FRIENDS
    )
      return failF('limit');
    this.store.deleteRequest(other.tokenHash, me.tokenHash);
    this.store.deleteRequest(me.tokenHash, other.tokenHash);
    this.store.addFriends(me.tokenHash, other.tokenHash);
    return { ok: true, other, accepted: true };
  }

  decline(me: Profile, name: string): FriendResult {
    const other = this.store.findByName(nicknameKey(name));
    if (!other || !this.store.requestsTo(me.tokenHash).includes(other.tokenHash))
      return failF('no-request');
    this.store.deleteRequest(other.tokenHash, me.tokenHash);
    return { ok: true, other };
  }

  remove(me: Profile, name: string): FriendResult {
    const other = this.store.findByName(nicknameKey(name));
    if (!other || !this.areFriends(me.tokenHash, other.tokenHash)) return failF('not-friend');
    this.store.removeFriends(me.tokenHash, other.tokenHash);
    return { ok: true, other };
  }

  /** Liste d'amis d'un joueur ; `presence` donne l'identifiant de session d'un joueur en ligne. */
  state(hash: string, presence: (hash: string) => number | undefined): FriendsState {
    const name = (h: string) => this.store.findByToken(h)?.name;
    const friends = this.store
      .friendsOf(hash)
      .map((h) => ({ name: name(h), id: presence(h) }))
      .filter((f): f is { name: string; id: number | undefined } => !!f.name)
      .map((f) => ({
        name: f.name,
        online: f.id !== undefined,
        ...(f.id !== undefined ? { id: f.id } : {}),
      }))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
    return {
      friends,
      requests: this.store
        .requestsTo(hash)
        .map(name)
        .filter((n): n is string => !!n),
      sent: this.store
        .requestsFrom(hash)
        .map(name)
        .filter((n): n is string => !!n),
    };
  }

  /** Identifiants de profil des amis (pour les prévenir d'une arrivée, d'un départ…). */
  friendHashes(hash: string): string[] {
    return this.store.friendsOf(hash);
  }
}

// ---------- échanges ----------

/** Ce que l'échange a besoin de connaître d'un joueur connecté. */
export interface Trader {
  id: number;
  name: string;
  profile: Profile;
  pos?: { x: number; z: number };
}

interface Trade {
  a: Trader;
  b: Trader;
  phase: 'invited' | 'open';
  expiresAt: number;
  offers: Map<number, TradeOffer>;
}

export type TradeResult =
  { ok: true; trade: Trade; done?: boolean } | { ok: false; error: TradeError };
const failT = (error: TradeError): { ok: false; error: TradeError } => ({ ok: false, error });

const emptyOffer = (): TradeOffer => ({ items: [], coins: 0, confirmed: false });
const near = (a: Trader, b: Trader) =>
  !!a.pos && !!b.pos && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) <= TRADE_RANGE;

/** Échanges entre deux joueurs proches : chacun propose des objets et des pièces ; quand les deux confirment, tout change de main en une fois. */
export class Trades {
  private byPlayer = new Map<number, Trade>();

  constructor(private now: () => number) {}

  tradeOf(id: number): Trade | undefined {
    return this.byPlayer.get(id);
  }

  invite(a: Trader, b: Trader): TradeResult {
    if (a.id === b.id) return failT('self');
    if (this.byPlayer.has(a.id) || this.byPlayer.has(b.id)) return failT('busy');
    if (!near(a, b)) return failT('far');
    const trade: Trade = {
      a,
      b,
      phase: 'invited',
      expiresAt: this.now() + TRADE_INVITE_MS,
      offers: new Map([
        [a.id, emptyOffer()],
        [b.id, emptyOffer()],
      ]),
    };
    this.byPlayer.set(a.id, trade);
    this.byPlayer.set(b.id, trade);
    return { ok: true, trade };
  }

  accept(who: Trader): TradeResult {
    const t = this.byPlayer.get(who.id);
    if (!t || t.phase !== 'invited' || t.b.id !== who.id) return failT('unknown');
    if (!near(t.a, t.b)) {
      this.end(t);
      return failT('far');
    }
    t.phase = 'open';
    return { ok: true, trade: t };
  }

  /** Refus d'une invitation, ou annulation d'un échange par l'un des deux. Renvoie l'échange supprimé. */
  close(who: number): Trade | undefined {
    const t = this.byPlayer.get(who);
    if (t) this.end(t);
    return t;
  }

  offer(who: Trader, items: { id: string; qty: number }[], coins: number): TradeResult {
    const t = this.byPlayer.get(who.id);
    if (!t || t.phase !== 'open') return failT('unknown');
    if (items.length > TRADE_MAX_STACKS) return failT('invalid');
    // fusionne les doublons ; refuse les outils (leur durabilité n'est pas échangeable) et les objets inconnus
    const merged = new Map<string, number>();
    for (const it of items) {
      const def = ITEMS[it.id];
      if (!def || def.durability !== undefined || !Number.isInteger(it.qty) || it.qty < 1)
        return failT('invalid');
      merged.set(it.id, (merged.get(it.id) ?? 0) + it.qty);
    }
    for (const [id, qty] of merged)
      if (countItem(who.profile.inventory, id) < qty) return failT('missing');
    if (!Number.isInteger(coins) || coins < 0 || coins > who.profile.money) return failT('missing');
    t.offers.set(who.id, {
      items: [...merged].map(([id, qty]) => ({ id, qty })),
      coins,
      confirmed: false,
    });
    // modifier une offre annule les confirmations : on ne signe que ce qu'on a vu
    for (const o of t.offers.values()) o.confirmed = false;
    return { ok: true, trade: t };
  }

  confirm(who: Trader): TradeResult {
    const t = this.byPlayer.get(who.id);
    if (!t || t.phase !== 'open') return failT('unknown');
    t.offers.get(who.id)!.confirmed = true;
    if (![...t.offers.values()].every((o) => o.confirmed)) return { ok: true, trade: t };
    if (!near(t.a, t.b)) {
      this.end(t);
      return failT('far');
    }
    const err = this.execute(t);
    this.end(t);
    return err ? failT(err) : { ok: true, trade: t, done: true };
  }

  /** Échange effectif : tout ou rien (objets en poche, place suffisante, solde suffisant). */
  private execute(t: Trade): TradeError | null {
    const oa = t.offers.get(t.a.id)!,
      ob = t.offers.get(t.b.id)!;
    const pa = t.a.profile,
      pb = t.b.profile;
    const swap = (
      from: Profile,
      give: TradeOffer,
      to: Profile,
      get: TradeOffer,
    ): { inv: ItemStack[]; money: number } | TradeError => {
      let inv = from.inventory;
      for (const it of give.items) {
        const next = removeFromInventory(inv, it.id, it.qty);
        if (!next) return 'missing';
        inv = next;
      }
      for (const it of get.items) {
        const next = addToInventory(inv, it.id, it.qty, INVENTORY_SLOTS);
        if (!next) return 'full';
        inv = next;
      }
      const money = from.money - give.coins + get.coins;
      if (money < 0) return 'missing';
      void to;
      return { inv, money };
    };
    const ra = swap(pa, oa, pb, ob);
    const rb = swap(pb, ob, pa, oa);
    if (typeof ra === 'string') return ra;
    if (typeof rb === 'string') return rb;
    pa.inventory = ra.inv;
    pa.money = ra.money;
    pb.inventory = rb.inv;
    pb.money = rb.money;
    return null;
  }

  /** Invitations laissées sans réponse trop longtemps, et échanges dont les joueurs se sont éloignés. */
  expire(): Trade[] {
    const out: Trade[] = [];
    for (const t of new Set(this.byPlayer.values())) {
      if (
        (t.phase === 'invited' && this.now() > t.expiresAt) ||
        (t.phase === 'open' && !near(t.a, t.b))
      ) {
        this.end(t);
        out.push(t);
      }
    }
    return out;
  }

  private end(t: Trade) {
    this.byPlayer.delete(t.a.id);
    this.byPlayer.delete(t.b.id);
  }

  view(t: Trade, forId: number): TradeView {
    const me = t.a.id === forId ? t.a : t.b;
    const other = me === t.a ? t.b : t.a;
    const copy = (o: TradeOffer): TradeOffer => ({
      items: o.items.map((i) => ({ ...i })),
      coins: o.coins,
      confirmed: o.confirmed,
    });
    return {
      with: { id: other.id, name: other.name },
      phase: t.phase,
      incoming: t.phase === 'invited' && t.b.id === forId,
      mine: copy(t.offers.get(me.id)!),
      theirs: copy(t.offers.get(other.id)!),
    };
  }
}

// ---------- projet du village ----------

interface StoredProject {
  done: string[];
  funded: number;
  /** total donné par chaque joueur (identifiant de profil) au projet en cours */
  donors: Record<string, number>;
}

/** Projets du village financés par les dons de tous : kiosque, guirlandes… (état conservé dans la base). */
export class VillageProject {
  private data: StoredProject;

  constructor(private store: ProfileStore) {
    let loaded: Partial<StoredProject> = {};
    try {
      loaded = JSON.parse(store.getState('project') ?? '{}') as Partial<StoredProject>;
    } catch {
      /* état illisible : on repart de zéro */
    }
    this.data = {
      done: loaded.done ?? [],
      funded: loaded.funded ?? 0,
      donors: loaded.donors ?? {},
    };
  }

  private currentDef(): ProjectDef | undefined {
    return PROJECTS.find((p) => !this.data.done.includes(p.id));
  }

  state(): ProjectState {
    const cur = this.currentDef();
    const top = Object.entries(this.data.donors)
      .map(([hash, total]) => ({ name: this.store.findByToken(hash)?.name ?? '?', total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
    return {
      done: [...this.data.done],
      ...(cur ? { current: { id: cur.id, funded: this.data.funded, cost: cur.cost } } : {}),
      top,
    };
  }

  /** Don de pièces : plafonné à ce qu'il reste à financer. Renvoie le montant réellement donné. */
  fund(
    p: Profile,
    amount: number,
  ):
    | { ok: true; given: number; completed?: ProjectDef }
    | { ok: false; error: 'unknown' | 'funds' } {
    const cur = this.currentDef();
    if (!cur || !Number.isInteger(amount) || amount < 1 || amount > FUND_MAX)
      return { ok: false, error: 'unknown' };
    const given = Math.min(amount, cur.cost - this.data.funded);
    if (given < 1) return { ok: false, error: 'unknown' };
    if (p.money < given) return { ok: false, error: 'funds' };
    p.money -= given;
    this.data.funded += given;
    this.data.donors[p.tokenHash] = (this.data.donors[p.tokenHash] ?? 0) + given;
    let completed: ProjectDef | undefined;
    if (this.data.funded >= cur.cost) {
      completed = cur;
      this.data.done.push(cur.id);
      this.data.funded = 0;
      this.data.donors = {};
    }
    this.store.setState('project', JSON.stringify(this.data));
    return { ok: true, given, ...(completed ? { completed } : {}) };
  }
}
