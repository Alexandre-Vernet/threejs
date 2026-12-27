import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { ItemStack } from '@rivecourt/shared';

/** Profil d'un joueur : tout ce qui est conservé d'une visite à l'autre. */
export interface Profile {
  /** SHA-256 du jeton (le jeton lui-même n'est jamais stocké : il tient lieu de mot de passe) */
  tokenHash: string;
  name: string;
  nameKey: string;
  avatar: number;
  money: number;
  inventory: ItemStack[];
  /** numéros des pièces dorées déjà ramassées */
  collected: number[];
  /** objets déjà trouvés (poissons, champignons, plats…) */
  collection: string[];
  /** quêtes terminées */
  questsDone: string[];
  /** dernière réclamation de récompense par source (ms) */
  claims: Record<string, number>;
  /** récompenses réclamées sur la dernière heure : [date en ms, montant] */
  earned: [number, number][];
  /** dernière position connue en extérieur */
  pos: { x: number; y: number; z: number; yaw: number } | null;
  createdAt: number;
  lastSeen: number;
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
    collected: [],
    collection: [],
    questsDone: [],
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

  private exhibits = new Map<string, string>();

  museum() {
    return [...this.exhibits].map(([item, donor]) => ({ item, donor }));
  }

  addExhibit(item: string, donor: string) {
    if (this.exhibits.has(item)) return false;
    this.exhibits.set(item, donor);
    return true;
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
  collected: string;
  collection: string;
  quests: string;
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
        claims     TEXT NOT NULL DEFAULT '{}',
        earned     TEXT NOT NULL DEFAULT '[]',
        x REAL, y REAL, z REAL, yaw REAL,
        created_at INTEGER NOT NULL,
        last_seen  INTEGER NOT NULL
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
      collected: parse<number[]>(row.collected, []),
      collection: parse<string[]>(row.collection, []),
      questsDone: parse<string[]>(row.quests, []),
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
          `INSERT INTO profiles (token_hash, name, name_key, avatar, money, inventory, collected, collection, quests, claims, earned, x, y, z, yaw, created_at, last_seen)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          p.tokenHash,
          p.name,
          p.nameKey,
          p.avatar,
          p.money,
          JSON.stringify(p.inventory),
          JSON.stringify(p.collected),
          JSON.stringify(p.collection),
          JSON.stringify(p.questsDone),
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
        `UPDATE profiles SET name = ?, name_key = ?, avatar = ?, money = ?, inventory = ?, collected = ?, collection = ?, quests = ?, claims = ?, earned = ?,
           x = ?, y = ?, z = ?, yaw = ?, last_seen = ? WHERE token_hash = ?`,
      )
      .run(
        p.name,
        p.nameKey,
        p.avatar,
        p.money,
        JSON.stringify(p.inventory),
        JSON.stringify(p.collected),
        JSON.stringify(p.collection),
        JSON.stringify(p.questsDone),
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

  close() {
    this.db.close();
  }
}

/** Choisit le stockage : fichier SQLite si un chemin est donné, sinon mémoire (les données ne survivent pas à un redémarrage). */
export function openStore(path: string | undefined): ProfileStore {
  return path ? new SqliteStore(path) : new MemoryStore();
}
