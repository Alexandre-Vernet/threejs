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

export const ADMIN_HELP = [
  '/qui — joueurs présents',
  '/annonce <texte> — bandeau pour tout le village',
  '/muet <pseudo> [minutes=10] · /parle <pseudo>',
  '/expulse <pseudo> [raison]',
  '/bannit <pseudo> [heures=24, 0 = définitif] [raison] · /gracie <pseudo> · /bannis',
  '/signalements — derniers signalements',
  '/va <pseudo> — se téléporter près d’un joueur',
  '/donne <pseudo> <pièces> — dédommager un joueur',
];

/**
 * Lit une commande tapée dans le chat (`/annonce Bonjour`). Les pseudos peuvent contenir des espaces : on les
 * écrit alors entre guillemets (`/muet "Jean Paul" 5`).
 */
export function parseCommand(text: string): AdminCommand | null {
  if (!text.startsWith('/')) return null;
  const words: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  const body = text.slice(1);
  while ((m = re.exec(body))) words.push(m[1] ?? m[2]!);
  const [word = '', ...args] = words;
  const rest = (from: number) => args.slice(from).join(' ').trim();
  const name = args[0];
  const num = (v: string | undefined, def: number) => {
    if (v === undefined) return def;
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : NaN;
  };
  switch (word.toLowerCase()) {
    case 'aide':
    case 'help':
      return { cmd: 'help' };
    case 'qui':
    case 'who':
      return { cmd: 'who' };
    case 'annonce': {
      const t = rest(0);
      return t ? { cmd: 'announce', text: t } : { cmd: 'usage', text: '/annonce <texte>' };
    }
    case 'muet': {
      const minutes = num(args[1], 10);
      if (!name || Number.isNaN(minutes)) return { cmd: 'usage', text: '/muet <pseudo> [minutes]' };
      return { cmd: 'mute', name, minutes };
    }
    case 'parle':
      return name ? { cmd: 'unmute', name } : { cmd: 'usage', text: '/parle <pseudo>' };
    case 'expulse':
      return name
        ? { cmd: 'kick', name, reason: rest(1) || 'expulsé par la modération' }
        : { cmd: 'usage', text: '/expulse <pseudo> [raison]' };
    case 'bannit': {
      // l'argument d'heures est facultatif : « /bannit Bob insultes » = 24 h
      const hasHours = args[1] !== undefined && !Number.isNaN(num(args[1], 0));
      const hours = hasHours ? num(args[1], 24) : 24;
      if (!name) return { cmd: 'usage', text: '/bannit <pseudo> [heures] [raison]' };
      return {
        cmd: 'ban',
        name,
        hours,
        reason: rest(hasHours ? 2 : 1) || 'comportement inapproprié',
      };
    }
    case 'gracie':
      return name ? { cmd: 'unban', name } : { cmd: 'usage', text: '/gracie <pseudo>' };
    case 'bannis':
      return { cmd: 'bans' };
    case 'signalements':
      return { cmd: 'reports' };
    case 'va':
      return name ? { cmd: 'goto', name } : { cmd: 'usage', text: '/va <pseudo>' };
    case 'donne': {
      const amount = num(args[1], NaN);
      if (!name || !Number.isInteger(amount) || amount < 1 || amount > 1000)
        return { cmd: 'usage', text: '/donne <pseudo> <pièces (1 à 1000)>' };
      return { cmd: 'give', name, amount };
    }
    default:
      return { cmd: 'unknown', word };
  }
}
