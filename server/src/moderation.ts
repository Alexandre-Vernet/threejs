import type { ProfileStore } from './store';

/** Un joueur banni : par profil (jeton) et, si on la connaît, par adresse IP. */
export interface Ban {
  hash: string;
  name: string;
  ip?: string;
  /** fin du bannissement (ms) ; 0 = définitif */
  until: number;
  reason: string;
  by: string;
  at: number;
}

/** Une entrée du journal de modération (signalements, sanctions, annonces). */
export interface ModEntry {
  at: number;
  by: string;
  action: string;
  target?: string;
  detail?: string;
}

const STATE_KEY = 'moderation';
const LOG_SIZE = 300;

/**
 * Bannissements et journal de modération, conservés dans la base (clé `moderation` de la table d'état) :
 * ils survivent aux redémarrages du serveur.
 */
export class Moderation {
  private bans: Ban[] = [];
  private entries: ModEntry[] = [];

  constructor(
    private readonly store: ProfileStore,
    private readonly now: () => number,
  ) {
    try {
      const raw = store.getState(STATE_KEY);
      if (raw) {
        const data = JSON.parse(raw) as { bans?: Ban[]; log?: ModEntry[] };
        this.bans = Array.isArray(data.bans) ? data.bans : [];
        this.entries = Array.isArray(data.log) ? data.log : [];
      }
    } catch {
      // état illisible : on repart de zéro plutôt que d'empêcher le serveur de démarrer
    }
  }

  private save() {
    this.store.setState(STATE_KEY, JSON.stringify({ bans: this.bans, log: this.entries }));
  }

  private active(): Ban[] {
    const now = this.now();
    const before = this.bans.length;
    this.bans = this.bans.filter((b) => b.until === 0 || b.until > now);
    if (this.bans.length !== before) this.save();
    return this.bans;
  }

  /** Bannissement en cours pour ce profil ou cette adresse. */
  banOf(hash: string, ip?: string): Ban | undefined {
    return this.active().find((b) => b.hash === hash || (!!ip && !!b.ip && b.ip === ip));
  }

  ban(b: Omit<Ban, 'at'>) {
    this.bans = this.active().filter((x) => x.hash !== b.hash);
    this.bans.push({ ...b, at: this.now() });
    this.record({
      by: b.by,
      action: 'ban',
      target: b.name,
      detail: `${b.until ? `jusqu'au ${new Date(b.until).toISOString()}` : 'définitif'} — ${b.reason}`,
    });
  }

  /** Lève le bannissement d'un pseudo ; renvoie `false` s'il n'y en avait pas. */
  unban(nameKey: (name: string) => string, name: string, by: string): boolean {
    const key = nameKey(name);
    const before = this.active().length;
    this.bans = this.bans.filter((b) => nameKey(b.name) !== key);
    if (this.bans.length === before) return false;
    this.record({ by, action: 'unban', target: name });
    return true;
  }

  banList(): Ban[] {
    return [...this.active()];
  }

  record(e: Omit<ModEntry, 'at'>) {
    this.entries.push({ ...e, at: this.now() });
    if (this.entries.length > LOG_SIZE) this.entries.splice(0, this.entries.length - LOG_SIZE);
    this.save();
  }

  log(limit = 50, action?: string): ModEntry[] {
    const list = action ? this.entries.filter((e) => e.action === action) : this.entries;
    return list.slice(-limit);
  }
}

// ---------- commandes d'administration (dans le chat) ----------

export type AdminCommand =
  | { cmd: 'help' }
  | { cmd: 'who' }
  | { cmd: 'announce'; text: string }
  | { cmd: 'mute'; name: string; minutes: number }
  | { cmd: 'unmute'; name: string }
  | { cmd: 'kick'; name: string; reason: string }
  | { cmd: 'ban'; name: string; hours: number; reason: string }
  | { cmd: 'unban'; name: string }
  | { cmd: 'bans' }
  | { cmd: 'reports' }
  | { cmd: 'goto'; name: string }
  | { cmd: 'give'; name: string; amount: number }
  | { cmd: 'unknown'; word: string }
  | { cmd: 'usage'; text: string };

/** Commandes ouvertes à tous les joueurs. */
export const PLAYER_HELP = ['/help — cette aide', '/who — joueurs présents'];

/** Commandes réservées aux administrateurs (jamais montrées aux autres joueurs). */
export const ADMIN_HELP = [
  '/who — joueurs présents (avec adresse et position)',
  '/announce <texte> — bandeau pour tout le village',
  '/mute <pseudo> [minutes=10] · /unmute <pseudo> — couper / rendre le chat',
  '/kick <pseudo> [raison] — expulser',
  '/ban <pseudo> [heures=24, 0 = définitif] [raison] · /unban <pseudo> · /banlist',
  '/reports — derniers signalements',
  '/tp <pseudo> — se téléporter près d’un joueur',
  '/give <pseudo> <pièces> — dédommager un joueur',
];

/** Commandes que tout le monde peut taper ; les autres demandent d'être administrateur. */
export const isPlayerCommand = (c: AdminCommand) => c.cmd === 'help' || c.cmd === 'who';

interface Word {
  text: string;
  quoted: boolean;
}

/**
 * Lit une commande tapée dans le chat (`/announce Bonjour`). Un pseudo peut contenir des espaces : `isName` dit si un
 * texte est un pseudo connu, et on prend alors le plus long pseudo possible (`/mute Jean Paul 5` vise « Jean Paul »).
 * Les guillemets restent acceptés (`/mute "Jean Paul" 5`).
 */
export function parseCommand(
  text: string,
  isName?: (name: string) => boolean,
): AdminCommand | null {
  if (!text.startsWith('/')) return null;
  const words: Word[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  const body = text.slice(1);
  while ((m = re.exec(body)))
    words.push(m[1] !== undefined ? { text: m[1], quoted: true } : { text: m[2]!, quoted: false });
  const [first, ...argWords] = words;
  const word = first?.text ?? '';
  const raw = argWords.map((w) => w.text);
  /** Pseudo en tête des arguments : nombre de mots qu'il occupe, et le reste des arguments. */
  const lead = (): { name: string | undefined; rest: string[] } => {
    const head = argWords[0];
    if (!head) return { name: undefined, rest: [] };
    if (!head.quoted && isName) {
      for (let n = Math.min(argWords.length, 4); n >= 2; n--) {
        const candidate = argWords.slice(0, n);
        if (candidate.some((w) => w.quoted)) continue;
        const name = candidate.map((w) => w.text).join(' ');
        if (isName(name)) return { name, rest: raw.slice(n) };
      }
    }
    return { name: head.text, rest: raw.slice(1) };
  };
  const num = (v: string | undefined, def: number) => {
    if (v === undefined) return def;
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : NaN;
  };
  const joined = (list: string[]) => list.join(' ').trim();
  switch (word.toLowerCase()) {
    case 'help':
      return { cmd: 'help' };
    case 'who':
      return { cmd: 'who' };
    case 'announce': {
      const t = joined(raw);
      return t ? { cmd: 'announce', text: t } : { cmd: 'usage', text: '/announce <texte>' };
    }
    case 'mute': {
      const { name, rest } = lead();
      const minutes = num(rest[0], 10);
      if (!name || Number.isNaN(minutes)) return { cmd: 'usage', text: '/mute <pseudo> [minutes]' };
      return { cmd: 'mute', name, minutes };
    }
    case 'unmute': {
      const { name } = lead();
      return name ? { cmd: 'unmute', name } : { cmd: 'usage', text: '/unmute <pseudo>' };
    }
    case 'kick': {
      const { name, rest } = lead();
      return name
        ? { cmd: 'kick', name, reason: joined(rest) || 'expulsé par la modération' }
        : { cmd: 'usage', text: '/kick <pseudo> [raison]' };
    }
    case 'ban': {
      const { name, rest } = lead();
      // l'argument d'heures est facultatif : « /ban Bob insultes » = 24 h
      const hasHours = rest[0] !== undefined && !Number.isNaN(num(rest[0], 0));
      const hours = hasHours ? num(rest[0], 24) : 24;
      if (!name) return { cmd: 'usage', text: '/ban <pseudo> [heures] [raison]' };
      return {
        cmd: 'ban',
        name,
        hours,
        reason: joined(rest.slice(hasHours ? 1 : 0)) || 'comportement inapproprié',
      };
    }
    case 'unban': {
      const { name } = lead();
      return name ? { cmd: 'unban', name } : { cmd: 'usage', text: '/unban <pseudo>' };
    }
    case 'banlist':
      return { cmd: 'bans' };
    case 'reports':
      return { cmd: 'reports' };
    case 'tp': {
      const { name } = lead();
      return name ? { cmd: 'goto', name } : { cmd: 'usage', text: '/tp <pseudo>' };
    }
    case 'give': {
      const { name, rest } = lead();
      const amount = num(rest[0], NaN);
      if (!name || !Number.isInteger(amount) || amount < 1 || amount > 1000)
        return { cmd: 'usage', text: '/give <pseudo> <pièces (1 à 1000)>' };
      return { cmd: 'give', name, amount };
    }
    default:
      return { cmd: 'unknown', word };
  }
}
