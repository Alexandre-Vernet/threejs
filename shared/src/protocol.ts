import { AVATAR_COUNT, CHAT_MAX_LENGTH, MAX_COORD } from './constants';

/** Messages échangés entre le client (navigateur) et le serveur, en JSON sur WebSocket. */

export type Weather = 'clear' | 'rain' | 'snow';
export const WEATHERS: readonly Weather[] = ['clear', 'rain', 'snow'];

/** Ce que fait un joueur : détermine l'animation de son avatar chez les autres. */
export const PLAYER_STATES = [
  'idle',
  'walk',
  'run',
  'sit',
  'crouch',
  'jump',
  'fly',
  'car',
] as const;
export type PlayerState = (typeof PLAYER_STATES)[number];

/** Identité publique d'un joueur. */
export interface PlayerInfo {
  id: number;
  name: string;
  avatar: number;
}

/** Position d'un joueur à un instant donné. */
export interface PlayerSnap {
  id: number;
  x: number;
  y: number;
  z: number;
  /** cap (radians) : direction du regard à pied, direction de la voiture en conduite */
  yaw: number;
  st: PlayerState;
}

export interface ChatEntry {
  id: number;
  name: string;
  text: string;
}

export type RejectReason =
  | 'version' // client et serveur n'ont pas la même version du protocole
  | 'bad-nickname' // pseudo invalide (longueur, caractères)
  | 'nickname-taken' // pseudo déjà utilisé par quelqu'un d'autre
  | 'forbidden-nickname' // pseudo interdit (mots grossiers)
  | 'full' // village plein et file d'attente pleine
  | 'protocol'; // message incompréhensible

// ---------- client → serveur ----------

export interface HelloMessage {
  t: 'hello';
  v: number;
  name: string;
  avatar: number;
  /** identifiant aléatoire stocké dans le navigateur : retrouve la session après une coupure */
  token: string;
}

export interface MoveMessage {
  t: 'move';
  x: number;
  y: number;
  z: number;
  yaw: number;
  st: PlayerState;
}

export interface ChatMessage {
  t: 'chat';
  text: string;
}

export interface ReportMessage {
  t: 'report';
  id: number;
  reason: string;
}

export interface PingMessage {
  t: 'ping';
  n: number;
}

export type ClientMessage = HelloMessage | MoveMessage | ChatMessage | ReportMessage | PingMessage;

// ---------- serveur → client ----------

export interface WelcomeMessage {
  t: 'welcome';
  /** identifiant du joueur dans cette session */
  id: number;
  /** pseudo retenu */
  name: string;
  /** tous les joueurs présents (soi-même compris) */
  players: PlayerInfo[];
  max: number;
  hour: number;
  /** heures de jeu écoulées par seconde réelle */
  hps: number;
  weather: Weather;
  history: ChatEntry[];
}

export interface QueuedMessage {
  t: 'queued';
  position: number;
  size: number;
}

export interface RejectedMessage {
  t: 'rejected';
  reason: RejectReason;
  detail?: string;
}

export interface JoinMessage {
  t: 'join';
  player: PlayerInfo;
}

export interface LeaveMessage {
  t: 'leave';
  id: number;
}

export interface SnapMessage {
  t: 'snap';
  players: PlayerSnap[];
}

export interface ChatBroadcast {
  t: 'chat';
  id: number;
  name: string;
  text: string;
}

export interface TimeMessage {
  t: 'time';
  hour: number;
  hps: number;
  weather: Weather;
}

export interface NoticeMessage {
  t: 'notice';
  text: string;
}

export interface PongMessage {
  t: 'pong';
  n: number;
}

export type ServerMessage =
  | WelcomeMessage
  | QueuedMessage
  | RejectedMessage
  | JoinMessage
  | LeaveMessage
  | SnapMessage
  | ChatBroadcast
  | TimeMessage
  | NoticeMessage
  | PongMessage;

// ---------- encodage / validation ----------

export function encode(msg: ServerMessage | ClientMessage): string {
  return JSON.stringify(msg);
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isCoord = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/**
 * Analyse et valide un message reçu d'un client. Renvoie `null` si le message est invalide :
 * le serveur ne fait jamais confiance au contenu reçu.
 */
export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  switch (data['t']) {
    case 'hello': {
      const { v, name, avatar, token } = data;
      if (!isInt(v, 0, 1000) || !isString(name, 64) || !isInt(avatar, 0, AVATAR_COUNT - 1))
        return null;
      if (!isString(token, 64) || token.length < 8) return null;
      return { t: 'hello', v, name, avatar, token };
    }
    case 'move': {
      const { x, y, z, yaw, st } = data;
      if (!isCoord(x) || !isCoord(y) || !isCoord(z)) return null;
      if (typeof yaw !== 'number' || !Number.isFinite(yaw) || Math.abs(yaw) > 1000) return null;
      if (typeof st !== 'string' || !(PLAYER_STATES as readonly string[]).includes(st)) return null;
      return { t: 'move', x, y, z, yaw, st: st as PlayerState };
    }
    case 'chat': {
      const { text } = data;
      if (!isString(text, CHAT_MAX_LENGTH * 4)) return null;
      return { t: 'chat', text };
    }
    case 'report': {
      const { id, reason } = data;
      if (!isInt(id, 1, 1_000_000_000) || !isString(reason, 200)) return null;
      return { t: 'report', id, reason };
    }
    case 'ping': {
      const { n } = data;
      if (!isInt(n, 0, 2 ** 31)) return null;
      return { t: 'ping', n };
    }
    default:
      return null;
  }
}

/** Analyse un message reçu du serveur (le client fait confiance au serveur, mais rejette le JSON invalide). */
export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const data: unknown = JSON.parse(raw);
    return isObject(data) && typeof data['t'] === 'string'
      ? (data as unknown as ServerMessage)
      : null;
  } catch {
    return null;
  }
}
