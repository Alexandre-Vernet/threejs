import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { sanitizePets } from '@rivecourt/shared';
import type {
  CarPose,
  HomePerm,
  ItemStack,
  PetInfo,
  PlacedFurniture,
  Progress,
} from '@rivecourt/shared';

/** Profil d'un joueur : tout ce qui est conservé d'une visite à l'autre. */
export interface Profile {
  /** SHA-256 du jeton (le jeton lui-même n'est jamais stocké : il tient lieu de mot de passe) */
  tokenHash: string;
  name: string;
  nameKey: string;
  avatar: number;
  money: number;
  inventory: ItemStack[];
  /** garde-meuble : meubles qui ne tenaient pas dans les poches (sans limite de place) */
  storage: ItemStack[];
  /** numéros des pièces dorées déjà ramassées */
  collected: number[];
  /** objets déjà trouvés (poissons, champignons, plats…) */
  collection: string[];
  /** quêtes terminées */
  questsDone: string[];
  /** premiers pas, quêtes en cours, lieux visités (null : aucun appareil ne l'a encore envoyée) */
  progress: Progress | null;
  /** animaux de compagnie (ils vivent dans la maison du joueur) */
  pets: PetInfo[];
  /** dernière place de la voiture du joueur */
  car: CarPose | null;
  /** dernière réclamation de récompense par source (ms) */
  claims: Record<string, number>;
  /** récompenses réclamées sur la dernière heure : [date en ms, montant] */
  earned: [number, number][];
  /** dernière position connue en extérieur */
  pos: { x: number; y: number; z: number; yaw: number } | null;
  createdAt: number;
  lastSeen: number;
}

/** Maison d'un joueur (une parcelle). */
export interface HomeRecord {
  plot: number;
  ownerHash: string;
  owner: string;
  perm: HomePerm;
  /** pseudos admis quand l'accès est réservé */
  allowed: string[];
  furniture: PlacedFurniture[];
  nextUid: number;
  claimedAt: number;
}

/** Lettre dans une boîte aux lettres. */
export interface MailRecord {
  id: number;
  toHash: string;
  from: string;
  text: string;
  item?: string;
  at: number;
}

export interface ProfileStore {
  findByToken(tokenHash: string): Profile | undefined;
  /** vrai si le pseudo (normalisé) appartient à un autre profil que `exceptHash` */
  isNameTaken(nameKey: string, exceptHash?: string): boolean;
  /** crée le profil ; renvoie `false` si le pseudo est pris entre-temps */
  create(profile: Profile): boolean;
  save(profile: Profile): void;
  /** vitrines du musée (communes à tous les joueurs) */
  museum(): { item: string; donor: string }[];
  /** garnit une vitrine ; renvoie `false` si elle l'est déjà */
  addExhibit(item: string, donor: string, at: number): boolean;
  /** maisons habitées */
  homes(): HomeRecord[];
  /** crée ou met à jour une maison */
  saveHome(home: HomeRecord): void;
  deleteHome(plot: number): void;
  mailFor(toHash: string): MailRecord[];
  addMail(mail: Omit<MailRecord, 'id'>): MailRecord;
  /** supprime la lettre si elle est bien à ce destinataire ; renvoie la lettre supprimée */
  deleteMail(id: number, toHash: string): MailRecord | undefined;
  /** profil par pseudo normalisé (`nicknameKey`) */
  findByName(nameKey: string): Profile | undefined;
  /** amis (identifiants de profil) */
  friendsOf(hash: string): string[];
  addFriends(a: string, b: string): void;
  removeFriends(a: string, b: string): void;
  /** demandes d'ami en attente : reçues par `hash`, et envoyées par `hash` */
  requestsTo(hash: string): string[];
  requestsFrom(hash: string): string[];
  addRequest(from: string, to: string): void;
  deleteRequest(from: string, to: string): void;
  /** petit état global du village (projet communautaire…), en JSON */
  getState(key: string): string | undefined;
  setState(key: string, value: string): void;
  /** Copie cohérente de la base dans `path` (SQLite seulement ; sans effet en mémoire). Renvoie `false` sans base. */
  backup(path: string): boolean;
  close(): void;
}

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export function newProfile(
  tokenHash: string,
  name: string,
  nameKey: string,
  avatar: number,
  now: number,
): Profile {
  return {
    tokenHash,
    name,
    nameKey,
    avatar,
    money: 0,
    inventory: [],
    storage: [],
    collected: [],
    collection: [],
    questsDone: [],
    progress: null,
    pets: [],
    car: null,
    claims: {},
    earned: [],
    pos: null,
    createdAt: now,
    lastSeen: now,
  };
}

const clone = (p: Profile): Profile => structuredClone(p);

/** Stockage en mémoire : pour les tests et le développement sans base. */
export class MemoryStore implements ProfileStore {
  private byHash = new Map<string, Profile>();

  findByToken(tokenHash: string) {
    const p = this.byHash.get(tokenHash);
    return p && clone(p);
  }

  isNameTaken(nameKey: string, exceptHash?: string) {
    for (const p of this.byHash.values())
      if (p.nameKey === nameKey && p.tokenHash !== exceptHash) return true;
    return false;
  }

  create(profile: Profile) {
    if (this.isNameTaken(profile.nameKey)) return false;
    this.byHash.set(profile.tokenHash, clone(profile));
    return true;
  }

  save(profile: Profile) {
    if (this.byHash.has(profile.tokenHash)) this.byHash.set(profile.tokenHash, clone(profile));
  }

  private friendMap = new Map<string, Set<string>>();
  private requestList: [string, string][] = [];
  private stateMap = new Map<string, string>();

  findByName(nameKey: string) {
    for (const p of this.byHash.values()) if (p.nameKey === nameKey) return clone(p);
    return undefined;
  }

  friendsOf(hash: string) {
    return [...(this.friendMap.get(hash) ?? [])];
  }

  addFriends(a: string, b: string) {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const) {
      const set = this.friendMap.get(x) ?? new Set<string>();
      set.add(y);
      this.friendMap.set(x, set);
    }
  }

  removeFriends(a: string, b: string) {
    this.friendMap.get(a)?.delete(b);
    this.friendMap.get(b)?.delete(a);
  }

  requestsTo(hash: string) {
    return this.requestList.filter(([, to]) => to === hash).map(([from]) => from);
  }

  requestsFrom(hash: string) {
    return this.requestList.filter(([from]) => from === hash).map(([, to]) => to);
  }

  addRequest(from: string, to: string) {
    if (!this.requestList.some(([f, t]) => f === from && t === to))
      this.requestList.push([from, to]);
  }

  deleteRequest(from: string, to: string) {
    this.requestList = this.requestList.filter(([f, t]) => !(f === from && t === to));
  }

  getState(key: string) {
    return this.stateMap.get(key);
  }

  setState(key: string, value: string) {
    this.stateMap.set(key, value);
  }

  private homeMap = new Map<number, HomeRecord>();
  private mails: MailRecord[] = [];
  private nextMail = 1;

  homes() {
    return [...this.homeMap.values()].map((h) => structuredClone(h));
  }

  saveHome(home: HomeRecord) {
    this.homeMap.set(home.plot, structuredClone(home));
  }

  deleteHome(plot: number) {
    this.homeMap.delete(plot);
  }

  mailFor(toHash: string) {
    return this.mails.filter((m) => m.toHash === toHash).map((m) => ({ ...m }));
  }

  addMail(mail: Omit<MailRecord, 'id'>) {
    const rec = { ...mail, id: this.nextMail++ };
    this.mails.push(rec);
    return { ...rec };
  }

  deleteMail(id: number, toHash: string) {
    const i = this.mails.findIndex((m) => m.id === id && m.toHash === toHash);
    return i < 0 ? undefined : this.mails.splice(i, 1)[0];
  }

  private exhibits = new Map<string, string>();

  museum() {
    return [...this.exhibits].map(([item, donor]) => ({ item, donor }));
  }

  addExhibit(item: string, donor: string) {
    if (this.exhibits.has(item)) return false;
    this.exhibits.set(item, donor);
    return true;
  }

  backup() {
    return false;
  }

  close() {
    this.byHash.clear();
  }
}

interface Row {
  token_hash: string;
  name: string;
  name_key: string;
  avatar: number;
  money: number;
  inventory: string;
  storage: string | null;
  collected: string;
  collection: string;
  quests: string;
  progress: string | null;
  pets: string | null;
  car: string | null;
  claims: string;
  earned: string;
  x: number | null;
  y: number | null;
  z: number | null;
  yaw: number | null;
  created_at: number;
  last_seen: number;
}

const parse = <T>(json: string, fallback: T): T => {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
};

/** Stockage SQLite (module `node:sqlite` intégré à Node : aucune dépendance native à compiler). */
export class SqliteStore implements ProfileStore {
  private db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS profiles (
        token_hash TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        name_key   TEXT NOT NULL UNIQUE,
        avatar     INTEGER NOT NULL,
        money      INTEGER NOT NULL DEFAULT 0,
        inventory  TEXT NOT NULL DEFAULT '[]',
        collected  TEXT NOT NULL DEFAULT '[]',
        collection TEXT NOT NULL DEFAULT '[]',
        quests     TEXT NOT NULL DEFAULT '[]',
        car        TEXT,
        claims     TEXT NOT NULL DEFAULT '{}',
        earned     TEXT NOT NULL DEFAULT '[]',
        x REAL, y REAL, z REAL, yaw REAL,
        created_at INTEGER NOT NULL,
        last_seen  INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS homes (
        plot INTEGER PRIMARY KEY,
        owner_hash TEXT NOT NULL UNIQUE,
        owner TEXT NOT NULL,
        perm TEXT NOT NULL,
        allowed TEXT NOT NULL DEFAULT '[]',
        furniture TEXT NOT NULL DEFAULT '[]',
        next_uid INTEGER NOT NULL DEFAULT 1,
        claimed_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mail (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        to_hash TEXT NOT NULL,
        from_name TEXT NOT NULL,
        text TEXT NOT NULL,
        item TEXT,
        at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS friends (
        a TEXT NOT NULL,
        b TEXT NOT NULL,
        PRIMARY KEY (a, b)
      );
      CREATE TABLE IF NOT EXISTS friend_requests (
        from_hash TEXT NOT NULL,
        to_hash TEXT NOT NULL,
        PRIMARY KEY (from_hash, to_hash)
      );
      CREATE TABLE IF NOT EXISTS village_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS museum (
        item TEXT PRIMARY KEY,
        donor TEXT NOT NULL,
        donated_at INTEGER NOT NULL
      );
    `);
    // bases créées avant l'ajout de la collection
    const columns = this.db.prepare('PRAGMA table_info(profiles)').all() as unknown as {
      name: string;
    }[];
    if (!columns.some((c) => c.name === 'collection'))
      this.db.exec("ALTER TABLE profiles ADD COLUMN collection TEXT NOT NULL DEFAULT '[]'");
    if (!columns.some((c) => c.name === 'quests'))
      this.db.exec("ALTER TABLE profiles ADD COLUMN quests TEXT NOT NULL DEFAULT '[]'");
    if (!columns.some((c) => c.name === 'progress'))
      this.db.exec('ALTER TABLE profiles ADD COLUMN progress TEXT');
    if (!columns.some((c) => c.name === 'pets'))
      this.db.exec('ALTER TABLE profiles ADD COLUMN pets TEXT');
    if (!columns.some((c) => c.name === 'car'))
      this.db.exec('ALTER TABLE profiles ADD COLUMN car TEXT');
    if (!columns.some((c) => c.name === 'storage'))
      this.db.exec('ALTER TABLE profiles ADD COLUMN storage TEXT');
  }

  findByToken(tokenHash: string) {
    const row = this.db
      .prepare('SELECT * FROM profiles WHERE token_hash = ?')
      .get(tokenHash) as unknown as Row | undefined;
    if (!row) return undefined;
    return {
      tokenHash: row.token_hash,
      name: row.name,
      nameKey: row.name_key,
      avatar: row.avatar,
      money: row.money,
      inventory: parse<ItemStack[]>(row.inventory, []),
      storage: row.storage ? parse<ItemStack[]>(row.storage, []) : [],
      collected: parse<number[]>(row.collected, []),
      collection: parse<string[]>(row.collection, []),
      questsDone: parse<string[]>(row.quests, []),
      progress: row.progress ? parse<Progress | null>(row.progress, null) : null,
      pets: row.pets ? sanitizePets(parse<unknown>(row.pets, [])) : [],
      car: row.car ? parse<CarPose | null>(row.car, null) : null,
      claims: parse<Record<string, number>>(row.claims, {}),
      earned: parse<[number, number][]>(row.earned, []),
      pos:
        row.x === null || row.y === null || row.z === null
          ? null
          : { x: row.x, y: row.y, z: row.z, yaw: row.yaw ?? 0 },
      createdAt: row.created_at,
      lastSeen: row.last_seen,
    } satisfies Profile;
  }

  isNameTaken(nameKey: string, exceptHash = '') {
    const row = this.db
      .prepare('SELECT 1 AS taken FROM profiles WHERE name_key = ? AND token_hash != ?')
      .get(nameKey, exceptHash);
    return row !== undefined;
  }

  create(p: Profile) {
    try {
      this.db
        .prepare(
          `INSERT INTO profiles (token_hash, name, name_key, avatar, money, inventory, storage, collected, collection, quests, progress, pets, car, claims, earned, x, y, z, yaw, created_at, last_seen)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          p.tokenHash,
          p.name,
          p.nameKey,
          p.avatar,
          p.money,
          JSON.stringify(p.inventory),
          JSON.stringify(p.storage),
          JSON.stringify(p.collected),
          JSON.stringify(p.collection),
          JSON.stringify(p.questsDone),
          p.progress ? JSON.stringify(p.progress) : null,
          JSON.stringify(p.pets),
          p.car ? JSON.stringify(p.car) : null,
          JSON.stringify(p.claims),
          JSON.stringify(p.earned),
          p.pos?.x ?? null,
          p.pos?.y ?? null,
          p.pos?.z ?? null,
          p.pos?.yaw ?? null,
          p.createdAt,
          p.lastSeen,
        );
      return true;
    } catch (e) {
      if (String(e).includes('UNIQUE')) return false;
      throw e;
    }
  }

  save(p: Profile) {
    this.db
      .prepare(
        `UPDATE profiles SET name = ?, name_key = ?, avatar = ?, money = ?, inventory = ?, storage = ?, collected = ?, collection = ?, quests = ?, progress = ?, pets = ?, car = ?, claims = ?, earned = ?,
           x = ?, y = ?, z = ?, yaw = ?, last_seen = ? WHERE token_hash = ?`,
      )
      .run(
        p.name,
        p.nameKey,
        p.avatar,
        p.money,
        JSON.stringify(p.inventory),
        JSON.stringify(p.storage),
        JSON.stringify(p.collected),
        JSON.stringify(p.collection),
        JSON.stringify(p.questsDone),
        p.progress ? JSON.stringify(p.progress) : null,
        JSON.stringify(p.pets),
        p.car ? JSON.stringify(p.car) : null,
        JSON.stringify(p.claims),
        JSON.stringify(p.earned),
        p.pos?.x ?? null,
        p.pos?.y ?? null,
        p.pos?.z ?? null,
        p.pos?.yaw ?? null,
        p.lastSeen,
        p.tokenHash,
      );
  }

  homes() {
    const rows = this.db.prepare('SELECT * FROM homes ORDER BY plot').all() as unknown as {
      plot: number;
      owner_hash: string;
      owner: string;
      perm: HomePerm;
      allowed: string;
      furniture: string;
      next_uid: number;
      claimed_at: number;
    }[];
    return rows.map((r): HomeRecord => ({
      plot: r.plot,
      ownerHash: r.owner_hash,
      owner: r.owner,
      perm: r.perm,
      allowed: parse<string[]>(r.allowed, []),
      furniture: parse<PlacedFurniture[]>(r.furniture, []),
      nextUid: r.next_uid,
      claimedAt: r.claimed_at,
    }));
  }

  saveHome(h: HomeRecord) {
    this.db
      .prepare(
        `INSERT INTO homes (plot, owner_hash, owner, perm, allowed, furniture, next_uid, claimed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(plot) DO UPDATE SET owner_hash = excluded.owner_hash, owner = excluded.owner, perm = excluded.perm,
           allowed = excluded.allowed, furniture = excluded.furniture, next_uid = excluded.next_uid`,
      )
      .run(
        h.plot,
        h.ownerHash,
        h.owner,
        h.perm,
        JSON.stringify(h.allowed),
        JSON.stringify(h.furniture),
        h.nextUid,
        h.claimedAt,
      );
  }

  deleteHome(plot: number) {
    this.db.prepare('DELETE FROM homes WHERE plot = ?').run(plot);
  }

  mailFor(toHash: string) {
    const rows = this.db
      .prepare(
        'SELECT id, to_hash, from_name, text, item, at FROM mail WHERE to_hash = ? ORDER BY id',
      )
      .all(toHash) as unknown as {
      id: number;
      to_hash: string;
      from_name: string;
      text: string;
      item: string | null;
      at: number;
    }[];
    return rows.map((r): MailRecord => ({
      id: r.id,
      toHash: r.to_hash,
      from: r.from_name,
      text: r.text,
      ...(r.item ? { item: r.item } : {}),
      at: r.at,
    }));
  }

  addMail(mail: Omit<MailRecord, 'id'>) {
    const r = this.db
      .prepare('INSERT INTO mail (to_hash, from_name, text, item, at) VALUES (?, ?, ?, ?, ?)')
      .run(mail.toHash, mail.from, mail.text, mail.item ?? null, mail.at);
    return { ...mail, id: Number(r.lastInsertRowid) };
  }

  deleteMail(id: number, toHash: string) {
    const found = this.mailFor(toHash).find((m) => m.id === id);
    if (!found) return undefined;
    this.db.prepare('DELETE FROM mail WHERE id = ? AND to_hash = ?').run(id, toHash);
    return found;
  }

  findByName(nameKey: string) {
    const row = this.db
      .prepare('SELECT token_hash FROM profiles WHERE name_key = ?')
      .get(nameKey) as unknown as { token_hash: string } | undefined;
    return row ? this.findByToken(row.token_hash) : undefined;
  }

  friendsOf(hash: string) {
    return (
      this.db.prepare('SELECT b FROM friends WHERE a = ?').all(hash) as unknown as { b: string }[]
    ).map((r) => r.b);
  }

  addFriends(a: string, b: string) {
    const ins = this.db.prepare('INSERT OR IGNORE INTO friends (a, b) VALUES (?, ?)');
    ins.run(a, b);
    ins.run(b, a);
  }

  removeFriends(a: string, b: string) {
    this.db
      .prepare('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)')
      .run(a, b, b, a);
  }

  requestsTo(hash: string) {
    return (
      this.db
        .prepare('SELECT from_hash FROM friend_requests WHERE to_hash = ?')
        .all(hash) as unknown as { from_hash: string }[]
    ).map((r) => r.from_hash);
  }

  requestsFrom(hash: string) {
    return (
      this.db
        .prepare('SELECT to_hash FROM friend_requests WHERE from_hash = ?')
        .all(hash) as unknown as { to_hash: string }[]
    ).map((r) => r.to_hash);
  }

  addRequest(from: string, to: string) {
    this.db
      .prepare('INSERT OR IGNORE INTO friend_requests (from_hash, to_hash) VALUES (?, ?)')
      .run(from, to);
  }

  deleteRequest(from: string, to: string) {
    this.db
      .prepare('DELETE FROM friend_requests WHERE from_hash = ? AND to_hash = ?')
      .run(from, to);
  }

  getState(key: string) {
    const row = this.db
      .prepare('SELECT value FROM village_state WHERE key = ?')
      .get(key) as unknown as { value: string } | undefined;
    return row?.value;
  }

  setState(key: string, value: string) {
    this.db
      .prepare(
        'INSERT INTO village_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      )
      .run(key, value);
  }

  museum() {
    const rows = this.db
      .prepare('SELECT item, donor FROM museum ORDER BY donated_at')
      .all() as unknown as { item: string; donor: string }[];
    return rows.map((r) => ({ item: r.item, donor: r.donor }));
  }

  addExhibit(item: string, donor: string, at: number) {
    const r = this.db
      .prepare('INSERT OR IGNORE INTO museum (item, donor, donated_at) VALUES (?, ?, ?)')
      .run(item, donor, at);
    return Number(r.changes) > 0;
  }

  backup(path: string) {
    // VACUUM INTO écrit une copie compacte et cohérente, même pendant que le serveur écrit
    this.db.exec(`VACUUM INTO '${path.replace(/'/g, "''")}'`);
    return true;
  }

  close() {
    this.db.close();
  }
}

/** Choisit le stockage : fichier SQLite si un chemin est donné, sinon mémoire (les données ne survivent pas à un redémarrage). */
export function openStore(path: string | undefined): ProfileStore {
  return path ? new SqliteStore(path) : new MemoryStore();
}
