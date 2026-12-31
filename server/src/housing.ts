import {
  ITEMS,
  MAILBOX_CAPACITY,
  MAIL_MAX_LENGTH,
  MAX_ALLOWED,
  PLOT_COUNT,
  STARTER_FURNITURE,
  addToInventory,
  addToStorage,
  takeFromStorage,
  checkPlacement,
  homeKind,
  furnitureDef,
  nicknameKey,
  normalizeNickname,
  removeFromInventory,
  validateNickname,
  type HomeError,
  type HomePerm,
  type HomeSummary,
  type HomeView,
  type MailInfo,
  type PetInfo,
} from '@rivecourt/shared';
import { maskBannedWords } from './profanity';
import type { HomeRecord, MailRecord, Profile, ProfileStore } from './store';

/** Marque (dans `Profile.claims`) : le kit de meubles de bienvenue a déjà été offert à ce profil. */
const KIT_CLAIM = 'home:kit';

export type HomeResult<T = object> = ({ ok: true } & T) | { ok: false; error: HomeError };
const fail = (error: HomeError): { ok: false; error: HomeError } => ({ ok: false, error });

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/** Texte d'une lettre : espaces nettoyés, longueur limitée, mots interdits masqués. */
function cleanMail(raw: string): string {
  const text = raw
    .replace(CONTROL_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAIL_MAX_LENGTH);
  return maskBannedWords(text);
}

/**
 * Maisons des joueurs : parcelles, meubles, accès, courrier. Aucune connexion réseau ici : le Hub reçoit les ordres,
 * appelle ces méthodes (qui modifient le profil et la maison) et diffuse le résultat.
 */
export class Housing {
  private homes = new Map<number, HomeRecord>();

  constructor(
    private store: ProfileStore,
    private now: () => number,
    /** les amis du propriétaire entrent aussi dans une maison réglée sur « amis » */
    private areFriends: (a: string, b: string) => boolean = () => false,
  ) {
    for (const h of store.homes()) this.homes.set(h.plot, h);
  }

  get(plot: number): HomeRecord | undefined {
    return this.homes.get(plot);
  }

  /** Toutes les maisons habitées. */
  all(): HomeRecord[] {
    return [...this.homes.values()];
  }

  /** Supprime une maison dont le propriétaire n'existe plus (profil effacé). */
  drop(plot: number) {
    this.homes.delete(plot);
    this.store.deleteHome(plot);
  }

  byOwner(ownerHash: string): HomeRecord | undefined {
    for (const h of this.homes.values()) if (h.ownerHash === ownerHash) return h;
    return undefined;
  }

  summaries(): HomeSummary[] {
    return [...this.homes.values()]
      .map((h) => ({ plot: h.plot, owner: h.owner }))
      .sort((a, b) => a.plot - b.plot);
  }

  /** Vue d'une maison pour `viewerHash` : le propriétaire voit aussi la liste des pseudos admis. */
  view(home: HomeRecord, viewerHash: string, pets: PetInfo[] = []): HomeView {
    const mine = home.ownerHash === viewerHash;
    return {
      plot: home.plot,
      owner: home.owner,
      perm: home.perm,
      furniture: home.furniture.map((f) => ({ ...f })),
      mine,
      pets: pets.map((p) => ({ ...p })),
      ...(mine ? { allowed: [...home.allowed] } : {}),
    };
  }

  /** Le propriétaire change de pseudo : l'écriteau suit. Renvoie vrai si quelque chose a changé. */
  rename(ownerHash: string, name: string): boolean {
    const h = this.byOwner(ownerHash);
    if (!h || h.owner === name) return false;
    h.owner = name;
    this.store.saveHome(h);
    return true;
  }

  /** Accès : le propriétaire entre toujours ; sinon selon le réglage (ouvert, liste de pseudos, fermé). */
  canVisit(home: HomeRecord, visitorHash: string, visitorName: string): boolean {
    if (home.ownerHash === visitorHash || home.perm === 'open') return true;
    if (home.perm === 'closed') return false;
    if (this.areFriends(home.ownerHash, visitorHash)) return true;
    const key = nicknameKey(visitorName);
    return home.allowed.some((n) => nicknameKey(n) === key);
  }

  visit(plot: number, visitorHash: string, visitorName: string): HomeResult<{ home: HomeRecord }> {
    const home = this.homes.get(plot);
    if (!home) return fail('unknown');
    if (!this.canVisit(home, visitorHash, visitorName)) return fail('locked');
    return { ok: true, home };
  }

  // ---------- emménager / partir ----------

  claim(p: Profile, plot: number): HomeResult<{ home: HomeRecord; firstHome: boolean }> {
    if (!Number.isInteger(plot) || plot < 0 || plot >= PLOT_COUNT) return fail('unknown');
    if (this.byOwner(p.tokenHash)) return fail('has-home');
    if (this.homes.has(plot)) return fail('taken');
    // le kit de meubles n'est offert qu'une fois par profil : sinon, quitter puis reprendre une maison en boucle
    // fabriquerait des meubles à volonté (qu'on peut ensuite offrir par courrier ou échanger)
    const firstHome = !p.claims[KIT_CLAIM];
    if (firstHome) {
      // le kit doit tenir dans les poches : tout ou rien
      let inventory = p.inventory;
      for (const s of STARTER_FURNITURE) {
        const next = addToInventory(inventory, s.id, s.qty);
        if (!next) return fail('full');
        inventory = next;
      }
      p.inventory = inventory;
      p.claims[KIT_CLAIM] = this.now();
    }
    const home: HomeRecord = {
      plot,
      ownerHash: p.tokenHash,
      owner: p.name,
      perm: 'open',
      allowed: [],
      furniture: [],
      nextUid: 1,
      claimedAt: this.now(),
    };
    this.homes.set(plot, home);
    this.store.saveHome(home);
    this.store.addMail({
      toHash: p.tokenHash,
      from: 'Le maire',
      text: firstHome
        ? 'Bienvenue chez vous ! Voici quelques meubles pour commencer. Posez-les avec le mode décoration (touche F), et achetez-en d’autres chez les commerçants du village (et adoptez un animal à l’animalerie !).'
        : 'Bienvenue dans votre nouveau logement ! Vos meubles sont dans vos poches : installez-les avec le mode décoration (touche F).',
      at: this.now(),
    });
    return { ok: true, home, firstHome };
  }

  /**
   * Déménagement : quitte la maison actuelle (meubles rendus dans les poches) et prend celle-ci, en une seule
   * opération. Rien ne change si la nouvelle maison n'est pas libre ou si les meubles ne tiennent pas dans les poches.
   */
  move(
    p: Profile,
    plot: number,
  ): HomeResult<{ home: HomeRecord; old: HomeRecord; stored: number }> {
    if (!Number.isInteger(plot) || plot < 0 || plot >= PLOT_COUNT) return fail('unknown');
    const current = this.byOwner(p.tokenHash);
    if (!current) return fail('no-home');
    if (current.plot === plot) return fail('invalid');
    if (this.homes.has(plot)) return fail('taken');
    const left = this.release(p);
    if (!left.ok) return left;
    const r = this.claim(p, plot);
    if (!r.ok) return r; // impossible ici : la maison est libre et le kit déjà reçu
    return { ok: true, home: r.home, old: left.home, stored: left.stored };
  }

  /**
   * Quitte la maison : les meubles reviennent dans les poches tant qu'il y a de la place, le reste part au
   * garde-meuble (sans limite). Partir, déménager ou perdre sa maison après une longue absence ne bloque donc jamais.
   */
  release(p: Profile): HomeResult<{ home: HomeRecord; stored: number }> {
    const home = this.byOwner(p.tokenHash);
    if (!home) return fail('no-home');
    let stored = 0;
    for (const f of home.furniture) {
      const next = addToInventory(p.inventory, f.id, 1);
      if (next) p.inventory = next;
      else {
        p.storage = addToStorage(p.storage ?? [], f.id, 1);
        stored++;
      }
    }
    p.claims[KIT_CLAIM] ??= home.claimedAt; // maisons prises avant l'arrivée de cette marque : le kit a été donné
    this.homes.delete(home.plot);
    this.store.deleteHome(home.plot);
    return { ok: true, home, stored };
  }

  // ---------- décoration ----------

  place(
    p: Profile,
    itemId: string,
    x: number,
    z: number,
    rot: number,
    y = 0,
  ): HomeResult<{ home: HomeRecord }> {
    const home = this.byOwner(p.tokenHash);
    if (!home) return fail('no-home');
    if (!furnitureDef(itemId)) return fail('unknown');
    const kind = homeKind(home.plot);
    if (home.furniture.length >= kind.maxFurniture) return fail('limit');
    const err = checkPlacement(home.furniture, itemId, x, z, rot, undefined, kind, y);
    if (err) return fail(err);
    // les poches d'abord, puis le garde-meuble
    const inventory = removeFromInventory(p.inventory, itemId, 1);
    if (inventory) p.inventory = inventory;
    else {
      const storage = takeFromStorage(p.storage ?? [], itemId);
      if (!storage) return fail('missing');
      p.storage = storage;
    }
    home.furniture.push({ uid: home.nextUid++, id: itemId, x, z, rot, ...(y ? { y } : {}) });
    this.store.saveHome(home);
    return { ok: true, home };
  }

  /**
   * Déplace un meuble déjà posé : mêmes règles de pose que pour un meuble neuf (l'ancien emplacement est libre), sans
   * toucher aux poches ni au plafond de meubles.
   */
  moveFurniture(
    p: Profile,
    uid: number,
    x: number,
    z: number,
    rot: number,
    y = 0,
  ): HomeResult<{ home: HomeRecord }> {
    const home = this.byOwner(p.tokenHash);
    if (!home) return fail('no-home');
    const piece = home.furniture.find((f) => f.uid === uid);
    if (!piece) return fail('unknown');
    const err = checkPlacement(home.furniture, piece.id, x, z, rot, uid, homeKind(home.plot), y);
    if (err) return fail(err);
    piece.x = x;
    piece.z = z;
    piece.rot = rot;
    if (y) piece.y = y;
    else delete piece.y;
    this.store.saveHome(home);
    return { ok: true, home };
  }

  pickup(p: Profile, uid: number): HomeResult<{ home: HomeRecord }> {
    const home = this.byOwner(p.tokenHash);
    if (!home) return fail('no-home');
    const piece = home.furniture.find((f) => f.uid === uid);
    if (!piece) return fail('unknown');
    // poches pleines : le meuble rangé part au garde-meuble
    const inventory = addToInventory(p.inventory, piece.id, 1);
    if (inventory) p.inventory = inventory;
    else p.storage = addToStorage(p.storage ?? [], piece.id, 1);
    home.furniture = home.furniture.filter((f) => f.uid !== uid);
    this.store.saveHome(home);
    return { ok: true, home };
  }

  settings(p: Profile, perm: HomePerm, allowed: string[]): HomeResult<{ home: HomeRecord }> {
    const home = this.byOwner(p.tokenHash);
    if (!home) return fail('no-home');
    const seen = new Set<string>();
    const names: string[] = [];
    for (const raw of allowed) {
      const name = normalizeNickname(raw);
      const key = nicknameKey(name);
      if (validateNickname(name) !== null || seen.has(key) || key === nicknameKey(home.owner))
        continue;
      seen.add(key);
      names.push(name);
      if (names.length >= MAX_ALLOWED) break;
    }
    home.perm = perm;
    home.allowed = names;
    this.store.saveHome(home);
    return { ok: true, home };
  }

  // ---------- courrier ----------

  mailbox(ownerHash: string): MailInfo[] {
    return this.store.mailFor(ownerHash).map((m) => ({
      id: m.id,
      from: m.from,
      text: m.text,
      at: m.at,
      ...(m.item ? { item: m.item } : {}),
    }));
  }

  /** Dépose une lettre (et un objet, une unité) dans la boîte d'une maison habitée. */
  sendMail(
    sender: Profile,
    plot: number,
    rawText: string,
    itemId?: string,
  ): HomeResult<{ toHash: string }> {
    const home = this.homes.get(plot);
    if (!home) return fail('unknown');
    const text = cleanMail(rawText);
    if (!text && !itemId) return fail('invalid');
    if (this.store.mailFor(home.ownerHash).length >= MAILBOX_CAPACITY) return fail('limit');
    if (itemId) {
      const def = ITEMS[itemId];
      if (!def || def.durability || def.category === 'tool') return fail('invalid');
      const inventory = removeFromInventory(sender.inventory, itemId, 1);
      if (!inventory) return fail('missing');
      sender.inventory = inventory;
    }
    this.store.addMail({
      toHash: home.ownerHash,
      from: sender.name,
      text,
      ...(itemId ? { item: itemId } : {}),
      at: this.now(),
    });
    return { ok: true, toHash: home.ownerHash };
  }

  /** Ramasse l'objet joint à une lettre (la lettre disparaît) ; sans pièce jointe, supprime simplement la lettre. */
  takeMail(p: Profile, id: number): HomeResult<{ item?: string }> {
    const mail = this.store.mailFor(p.tokenHash).find((m) => m.id === id);
    if (!mail) return fail('unknown');
    if (mail.item) {
      const inventory = addToInventory(p.inventory, mail.item, 1);
      if (!inventory) return fail('full');
      p.inventory = inventory;
    }
    this.store.deleteMail(id, p.tokenHash);
    return { ok: true, ...(mail.item ? { item: mail.item } : {}) };
  }

  deleteMail(p: Profile, id: number): HomeResult {
    return this.store.deleteMail(id, p.tokenHash) ? { ok: true } : fail('unknown');
  }
}

export type { MailRecord };
