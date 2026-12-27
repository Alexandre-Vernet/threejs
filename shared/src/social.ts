/** Vie sociale : amis, émotes, échanges, projet du village. Types et règles partagés par le client et le serveur. */

// ---------- amis ----------

export const MAX_FRIENDS = 30;
export const MAX_PENDING_REQUESTS = 10;

export interface FriendInfo {
  name: string;
  online: boolean;
  /** identifiant de session (si le joueur est en ligne) */
  id?: number;
}

export interface FriendsState {
  friends: FriendInfo[];
  /** pseudos des joueurs qui m'ont demandé en ami */
  requests: string[];
  /** pseudos à qui j'ai envoyé une demande */
  sent: string[];
}

export type FriendOp = 'request' | 'accept' | 'decline' | 'remove';
export const FRIEND_OPS: readonly FriendOp[] = ['request', 'accept', 'decline', 'remove'];

export type FriendError =
  | 'unknown'
  | 'self'
  | 'already'
  | 'limit'
  | 'pending'
  | 'no-request'
  | 'not-friend'
  | 'offline'
  | 'far';

// ---------- émotes ----------

export interface EmoteDef {
  id: string;
  label: string;
  icon: string;
  /** animation du personnage (jouée une fois) */
  clip: string;
}

export const EMOTES: readonly EmoteDef[] = [
  { id: 'wave', label: 'Saluer', icon: '👋', clip: 'interact-right' },
  { id: 'yes', label: 'Approuver', icon: '👍', clip: 'emote-yes' },
  { id: 'no', label: 'Refuser', icon: '🙅', clip: 'emote-no' },
  { id: 'cheer', label: 'Se réjouir', icon: '🎉', clip: 'jump' },
  { id: 'heart', label: 'Envoyer un cœur', icon: '❤️', clip: 'emote-yes' },
];

export const emoteDef = (id: string): EmoteDef | undefined => EMOTES.find((e) => e.id === id);

// ---------- échanges ----------

/** Distance maximale (m) entre deux joueurs pour échanger. */
export const TRADE_RANGE = 12;
/** Délai (ms) pour accepter une invitation à échanger. */
export const TRADE_INVITE_MS = 30_000;
export const TRADE_MAX_STACKS = 8;

export interface TradeOffer {
  items: { id: string; qty: number }[];
  coins: number;
  confirmed: boolean;
}

export interface TradeView {
  /** l'autre joueur */
  with: { id: number; name: string };
  /** `invited` : invitation en attente de réponse ; `open` : échange en cours */
  phase: 'invited' | 'open';
  /** vrai si l'invitation m'est adressée (je dois répondre) */
  incoming: boolean;
  mine: TradeOffer;
  theirs: TradeOffer;
}

export type TradeError =
  | 'far'
  | 'busy'
  | 'unknown'
  | 'invalid'
  | 'missing'
  | 'full'
  | 'declined'
  | 'cancelled'
  | 'expired'
  | 'self';

// ---------- projet du village ----------

export interface ProjectDef {
  id: string;
  name: string;
  icon: string;
  cost: number;
  description: string;
}

/** Projets réalisés l'un après l'autre grâce aux dons de tous les habitants. */
export const PROJECTS: readonly ProjectDef[] = [
  {
    id: 'kiosque',
    name: 'Kiosque à musique',
    icon: '🎶',
    cost: 200,
    description: 'Un kiosque sur la place du marché, pour les concerts de plein air.',
  },
  {
    id: 'guirlandes',
    name: 'Guirlandes lumineuses',
    icon: '✨',
    cost: 300,
    description: 'Des guirlandes entre les lampadaires de la place : le village brille la nuit.',
  },
];

export const FUND_MAX = 100;

export interface ProjectState {
  /** projets terminés */
  done: string[];
  /** projet en cours (absent : tout est terminé) */
  current?: { id: string; funded: number; cost: number };
  /** meilleurs contributeurs du projet en cours */
  top: { name: string; total: number }[];
}
