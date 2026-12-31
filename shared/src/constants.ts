/** Constantes de jeu partagées entre le client et le serveur. */

/** Nombre maximal de joueurs connectés en même temps dans le village. */
export const MAX_PLAYERS = 16;

/** Joueurs en attente (file d'attente) acceptés au-delà du plafond. */
export const MAX_QUEUE = 32;

/** Fréquence d'envoi des positions (messages par seconde). */
export const POSITION_RATE_HZ = 12;

/** Longueur autorisée d'un pseudo. */
export const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 16;

/** Nombre d'avatars au choix (modèles de personnages : 6 féminins + 6 masculins). */
export const AVATAR_COUNT = 12;

/** Longueur maximale d'un message de chat (caractères). */
export const CHAT_MAX_LENGTH = 140;

/** Rayon (m) dans lequel un joueur reçoit les positions des autres. */
export const INTEREST_RADIUS = 160;

/** Valeur absolue maximale acceptée pour une coordonnée (les intérieurs sont à x ≥ 3000). */
export const MAX_COORD = 5000;

/** Version du protocole réseau : à incrémenter à chaque changement incompatible. */
export const PROTOCOL_VERSION = 13;

/** Emplacements dans les poches, et taille maximale d'une pile. */
export const INVENTORY_SLOTS = 20;
export const STACK_MAX = 99;

/** Pièces dorées cachées dans le village : numéros valides (0 → COIN_IDS - 1). */
export const COIN_IDS = 256;

/**
 * Circuit : bornes d'un temps au tour crédible (s) et taille du classement commun. La piste fait 441 m et la voiture
 * plafonne à 34 m/s (13 s au mieux ; le pilote fantôme boucle en 13,4 s) : en dessous de 10 s, c'est de la triche.
 */
export const LAP_MIN_SECONDS = 10;
export const LAP_MAX_SECONDS = 900;
export const LAP_BOARD_SIZE = 10;

/**
 * Effets visibles de tous (actions du clic, feu d'artifice du maire) : relayés par le serveur aux autres joueurs.
 * `show` : le grand feu d'artifice de la place.
 */
export const FX_KINDS = [
  'snow',
  'bubbles',
  'confetti',
  'rocket',
  'lantern',
  'balloon',
  'flowers',
  'show',
] as const;
export type FxKind = (typeof FX_KINDS)[number];

/** Événements aléatoires du village (voleur, arc-en-ciel…), lancés pour tous par le serveur. */
export const VILLAGE_EVENTS = [
  'stars',
  'balloons',
  'thief',
  'rainbow',
  'fire',
  'coins',
  'ufo',
] as const;
/** Délai entre deux événements aléatoires (s). */
export const EVENT_GAP_MIN = 110;
export const EVENT_GAP_MAX = 200;
