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
export const PROTOCOL_VERSION = 10;

/** Emplacements dans les poches, et taille maximale d'une pile. */
export const INVENTORY_SLOTS = 20;
export const STACK_MAX = 99;

/** Pièces dorées cachées dans le village : numéros valides (0 → COIN_IDS - 1). */
export const COIN_IDS = 256;
