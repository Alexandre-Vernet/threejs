/** Constantes de jeu partagées entre le client et le serveur. */

/** Nombre maximal de joueurs connectés en même temps dans le village. */
export const MAX_PLAYERS = 16;

/** Fréquence d'envoi des positions (messages par seconde). */
export const POSITION_RATE_HZ = 12;

/** Longueur autorisée d'un pseudo. */
export const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 16;

/** Version du protocole réseau : à incrémenter à chaque changement incompatible. */
export const PROTOCOL_VERSION = 1;
