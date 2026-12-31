import {
  AVATAR_COUNT,
  CHAT_MAX_LENGTH,
  COIN_IDS,
  FX_KINDS,
  MAX_COORD,
  VILLAGE_EVENTS,
  type FxKind,
} from './constants';
import type { CarInfo, CarPose } from './cars';
import { FRIEND_OPS, FUND_MAX, TRADE_MAX_STACKS, emoteDef } from './social';
import type {
  FriendError,
  FriendOp,
  FriendsState,
  ProjectState,
  TradeError,
  TradeView,
} from './social';
import {
  HOME_PERMS,
  MAIL_MAX_LENGTH,
  MAX_ALLOWED,
  MAX_HOME_D,
  MAX_HOME_W,
  PLOT_COUNT,
} from './housing';
import type { HomeError, HomePerm, HomeSummary, HomeView, MailInfo } from './housing';
import type { ItemStack } from './items';
import type { PetInfo } from './pets';
import type { BallState, GoalSide, RaceView, RideError, RideView } from './minigames';
import type { FestivalKind, FestivalScore, FestivalView, Season } from './seasons';
import { sanitizeProgress } from './progress';
import type { Progress } from './progress';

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
  // passager d'une voiture : l'avatar est caché dans la voiture du conducteur
  'ride',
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

export type RejectReason =
  | 'version' // client et serveur n'ont pas la même version du protocole
  | 'bad-nickname' // pseudo invalide (longueur, caractères)
  | 'nickname-taken' // pseudo déjà utilisé par quelqu'un d'autre
  | 'forbidden-nickname' // pseudo interdit (mots grossiers)
  | 'full' // village plein et file d'attente pleine
  | 'rate-limited' // trop de nouveaux profils créés depuis cette adresse
  | 'banned' // profil ou adresse bannis par la modération (`detail` : fin et raison)
  | 'kicked' // expulsé par la modération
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

/** Dépense de pièces décidée par le joueur (vœu à la fontaine, don au maire…) : le serveur refuse si le solde est insuffisant. */
export interface SpendMessage {
  t: 'spend';
  amount: number;
  reason: string;
}

/** Récompense réclamée (quête, événement, course…) : plafonnée et limitée dans le temps par le serveur (voir `EARN_RULES`). */
export interface EarnMessage {
  t: 'earn';
  source: string;
  amount: number;
}

/** Ramassage d'une pièce dorée du village (une seule fois par joueur et par pièce). */
export interface CollectMessage {
  t: 'collect';
  coin: number;
}

/** Achat de l'article d'un commerce ; la réponse (`wallet`) reprend le `rid` pour être reliée à la demande. */
export interface BuyMessage {
  t: 'buy';
  shop: string;
  rid: number;
  /** article choisi quand le commerce en propose plusieurs (la quincaillerie) ; sinon celui du comptoir */
  item?: string;
}

/** Cueillette d'un emplacement du village (champignons, fruits, fleurs) : partagé, il repousse avec le temps. */
export interface GatherMessage {
  t: 'gather';
  spot: number;
}

/** Pêche à l'étang : lancer, ferrer (quand ça mord) ou ranger la canne. */
export interface FishMessage {
  t: 'fish';
  op: 'cast' | 'reel' | 'cancel';
}

/** Vend, dans un commerce, tout ce qu'il achète (au cours du jour). */
export interface SellMessage {
  t: 'sell';
  shop: string;
  rid: number;
}

/** Cuisine une recette au feu de camp. */
export interface CookMessage {
  t: 'cook';
  recipe: string;
  rid: number;
}

/** Offre un spécimen au musée du village : exposé pour tous si la vitrine est encore vide (récompense à la clé). */
export interface DonateMessage {
  t: 'donate';
  item: string;
  rid: number;
}

/** Emménager dans une maison libre (une seule maison par joueur). */
export interface ClaimMessage {
  t: 'claim';
  plot: number;
  /** déménager : quitter sa maison actuelle (meubles rendus) pour celle-ci */
  move?: boolean;
}

/** Quitter sa maison (les meubles reviennent dans les poches). */
export interface ReleaseMessage {
  t: 'release';
}

/** Demande à entrer dans une maison habitée : le serveur répond `home` (accès accordé) ou `homeResult` (refus). */
export interface VisitMessage {
  t: 'visit';
  plot: number;
}

/** Le joueur ressort de la maison qu'il visitait. */
export interface LeaveHomeMessage {
  t: 'leaveHome';
}

/** Pose un meuble des poches dans sa maison. */
export interface PlaceMessage {
  t: 'place';
  item: string;
  x: number;
  z: number;
  rot: number;
  /** élément mural : décalage de hauteur par rapport à sa position d'origine, en dm (absent = 0) */
  y?: number;
}

/** Déplace un meuble déjà posé (position, rotation, hauteur) sans passer par les poches. */
export interface MoveFurnitureMessage {
  t: 'moveFurniture';
  uid: number;
  x: number;
  z: number;
  rot: number;
  y?: number;
}

/** Range un meuble posé (il revient dans les poches). */
export interface PickupMessage {
  t: 'pickup';
  uid: number;
}

/** Vend des objets des poches, à 100 % de leur prix d'achat (`resalePrice`). */
export interface SellItemMessage {
  t: 'sellItem';
  item: string;
  qty: number;
  rid: number;
}

/** Règle l'accès à sa maison. */
export interface HomeSettingsMessage {
  t: 'settings';
  perm: HomePerm;
  allowed: string[];
}

/** Adopte un animal à l'animalerie (il faut un logement) : il rejoint la maison du joueur. */
export interface AdoptMessage {
  t: 'adopt';
  kind: string;
  rid: number;
}

/** Dépose une lettre (et éventuellement un objet) dans la boîte aux lettres d'une maison. */
export interface MailSendMessage {
  t: 'mail';
  plot: number;
  text: string;
  item?: string;
}

/** Ramasse l'objet joint à une lettre (la lettre est supprimée), ou supprime une lettre. */
export interface MailTakeMessage {
  t: 'mailTake';
  id: number;
}

export interface MailDeleteMessage {
  t: 'mailDelete';
  id: number;
}

/** Le joueur gare sa voiture : elle reste là pour tout le monde, et sera retrouvée à sa prochaine visite. */
export interface ParkMessage {
  t: 'park';
  x: number;
  z: number;
  h: number;
}

/** Gestion des amis : demander, accepter, refuser, retirer (par pseudo). */
export interface FriendMessage {
  t: 'friend';
  op: FriendOp;
  name: string;
}

/** Rejoindre un ami en ligne (il doit se trouver dans le village, pas dans un bâtiment). */
export interface TpFriendMessage {
  t: 'tpfriend';
  id: number;
}

export interface EmoteMessage {
  t: 'emote';
  name: string;
}

/** Invitation et suivi d'un échange (`id` : l'autre joueur, pour inviter). */
export interface TradeMessage {
  t: 'trade';
  op: 'invite' | 'accept' | 'decline' | 'cancel' | 'confirm';
  id?: number;
}

/** Ce que je propose dans l'échange en cours (modifier l'offre annule les confirmations). */
export interface TradeOfferMessage {
  t: 'offer';
  items: { id: string; qty: number }[];
  coins: number;
}

/** Don de pièces au projet du village. */
export interface FundMessage {
  t: 'fund';
  amount: number;
}

/** Voiture partagée : monter dans la voiture d'un joueur (`id` : son propriétaire), en descendre, ou faire descendre un passager (`id`). */
export interface RideMessage {
  t: 'ride';
  op: 'board' | 'leave' | 'eject';
  id?: number;
}

/** Frappe dans le ballon du terrain de foot : direction (normalisée par le serveur) et puissance (0 → 1). */
export interface KickMessage {
  t: 'kick';
  dx: number;
  dz: number;
  p: number;
}

/** Course entre joueurs : s'inscrire à la tour de contrôle, ou abandonner. */
export interface RaceMessage {
  t: 'race';
  op: 'join' | 'leave';
}

/** Progression du joueur (premiers pas, quêtes en cours, lieux visités) : conservée par le serveur pour la retrouver sur un autre appareil. */
export interface ProgressMessage {
  t: 'progress';
  progress: Progress;
}

/** Tour de circuit bouclé (contre-la-montre ou course contre l'IA). */
export interface LapMessage {
  t: 'lap';
  time: number;
}

/** Effet visible de tous (relayé aux autres joueurs). */
export interface FxMessage {
  t: 'fx';
  kind: FxKind;
  o: [number, number, number];
  d: [number, number, number];
}

/** Demande de lancer un événement pour tout le village (quête du voleur, du feu…). */
export interface EventRequestMessage {
  t: 'event';
  id: string;
}

export type ClientMessage =
  | LapMessage
  | FxMessage
  | EventRequestMessage
  | HelloMessage
  | MoveMessage
  | ChatMessage
  | ReportMessage
  | PingMessage
  | SpendMessage
  | EarnMessage
  | CollectMessage
  | BuyMessage
  | GatherMessage
  | FishMessage
  | SellMessage
  | CookMessage
  | DonateMessage
  | ClaimMessage
  | ReleaseMessage
  | VisitMessage
  | LeaveHomeMessage
  | PlaceMessage
  | PickupMessage
  | MoveFurnitureMessage
  | SellItemMessage
  | HomeSettingsMessage
  | AdoptMessage
  | MailSendMessage
  | MailTakeMessage
  | MailDeleteMessage
  | ParkMessage
  | FriendMessage
  | TpFriendMessage
  | EmoteMessage
  | TradeMessage
  | TradeOfferMessage
  | FundMessage
  | RideMessage
  | KickMessage
  | RaceMessage
  | ProgressMessage;

// ---------- serveur → client ----------

export interface WelcomeMessage {
  t: 'welcome';
  /** identifiant du joueur dans cette session */
  id: number;
  /** pseudo retenu */
  name: string;
  /** administrateur (code listé dans ADMIN_TOKENS) : seul à pouvoir voler (touche V) */
  admin: boolean;
  /** tous les joueurs présents (soi-même compris) */
  players: PlayerInfo[];
  max: number;
  hour: number;
  /** heures de jeu écoulées par seconde réelle */
  hps: number;
  weather: Weather;
  season: Season;
  money: number;
  inventory: ItemStack[];
  /** garde-meuble : meubles qui ne tenaient pas dans les poches (posables en décoration) */
  storage: ItemStack[];
  /** pièces dorées déjà ramassées */
  collected: number[];
  /** dernière position connue en extérieur (à la reprise de la partie) */
  spawn: { x: number; y: number; z: number; yaw: number } | null;
  /** emplacements de cueillette vides en ce moment (ils repoussent avec le temps) */
  depleted: number[];
  /** objets déjà trouvés (collection) */
  collection: string[];
  /** vitrines du musée déjà garnies */
  museum: Exhibit[];
  /** maisons habitées */
  homes: HomeSummary[];
  /** parcelle du joueur (null : sans maison) */
  myHome: number | null;
  /** lettres reçues */
  mailbox: MailInfo[];
  /** voiture du joueur (rendue à sa dernière place, ou à une place libre du parking) */
  car: CarPose;
  /** voitures des autres joueurs présents */
  cars: CarInfo[];
  friends: FriendsState;
  project: ProjectState;
  /** classement commun du circuit */
  laps: LapRecord[];
  /** quêtes déjà terminées (leur récompense est versée une seule fois par profil) */
  questsDone: string[];
  /** progression conservée (null : jamais envoyée par aucun appareil, le client envoie la sienne) */
  progress: Progress | null;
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

/**
 * Positions des joueurs du voisinage, à 12 Hz : c'est l'essentiel du trafic. Format compact (voir `encodeSnap`) :
 * six nombres par joueur à la suite, `[id, x, y, z, cap, état]`.
 */
export interface SnapMessage {
  t: 'snap';
  p: number[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Positions → tableau plat de nombres (deux décimales suffisent : 1 cm, 0,01 rad). */
export function encodeSnap(list: readonly PlayerSnap[]): number[] {
  const out: number[] = [];
  for (const s of list)
    out.push(s.id, r2(s.x), r2(s.y), r2(s.z), r2(s.yaw), Math.max(0, PLAYER_STATES.indexOf(s.st)));
  return out;
}

export function decodeSnap(p: readonly number[]): PlayerSnap[] {
  const out: PlayerSnap[] = [];
  for (let i = 0; i + 5 < p.length; i += 6)
    out.push({
      id: p[i]!,
      x: p[i + 1]!,
      y: p[i + 2]!,
      z: p[i + 3]!,
      yaw: p[i + 4]!,
      st: PLAYER_STATES[p[i + 5]!] ?? 'idle',
    });
  return out;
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
  season: Season;
}

/** Une vitrine garnie du musée : l'objet exposé et le joueur qui l'a offert. */
export interface Exhibit {
  item: string;
  donor: string;
}

export type WalletError =
  | 'funds'
  | 'full'
  | 'unknown'
  | 'limit'
  | 'cooldown'
  | 'duplicate'
  | 'depleted' // emplacement déjà cueilli
  | 'far' // trop loin
  | 'tool' // outil manquant ou cassé
  | 'busy' // déjà en train de pêcher
  | 'no-home' // il faut un logement (adoption)
  | 'pets-full' // trop d'animaux
  | 'nothing'; // rien à vendre / ingrédients manquants

/** État du portefeuille et des poches : envoyé après chaque opération (`ok: false` : demande refusée, l'état est celui du serveur). */
export interface WalletMessage {
  t: 'wallet';
  money: number;
  inventory: ItemStack[];
  /** garde-meuble : meubles qui ne tenaient pas dans les poches (posables en décoration) */
  storage: ItemStack[];
  rid?: number;
  ok: boolean;
  error?: WalletError;
  /** objet obtenu (achat, prise, cueillette, plat) */
  item?: string;
  /** pièces gagnées (vente) */
  gained?: number;
  /** première fois que l'objet est obtenu : il entre dans la collection */
  isNew?: boolean;
  /** un outil s'est cassé (il disparaît des poches) */
  broken?: boolean;
  /** identifiant de l'outil cassé */
  tool?: string;
  /** animal adopté */
  pet?: PetInfo;
}

/** Étape de la pêche : en attente d'une touche, ça mord (il faut ferrer vite), poisson perdu, ou terminé. */
export interface FishingMessage {
  t: 'fishing';
  state: 'waiting' | 'bite' | 'lost' | 'idle';
  reason?: 'early' | 'late' | 'far' | 'tool' | 'full';
}

/** Emplacements de cueillette vides (diffusé à tous quand l'un d'eux change). */
export interface SpotsMessage {
  t: 'spots';
  depleted: number[];
}

/** Vitrines garnies du musée (diffusé à tous quand un joueur offre un spécimen). */
export interface MuseumMessage {
  t: 'museum';
  exhibits: Exhibit[];
}

/** Maisons habitées (écriteaux) : diffusé à tous quand l'une change. */
export interface HomesMessage {
  t: 'homes';
  homes: HomeSummary[];
}

/** Contenu d'une maison : à l'entrée, puis à chaque changement pour ceux qui s'y trouvent. */
export interface HomeMessage {
  t: 'home';
  view: HomeView;
}

/** Réponse à une opération sur les maisons (emménager, décorer, courrier…). */
export interface HomeResultMessage {
  t: 'homeResult';
  op: string;
  ok: boolean;
  error?: HomeError;
  plot?: number;
  rid?: number;
  /** départ / déménagement : nombre de meubles partis au garde-meuble (poches pleines) */
  stored?: number;
}

/** Boîte aux lettres du joueur (liste complète). */
export interface MailboxMessage {
  t: 'mailbox';
  mails: MailInfo[];
}

/** La voiture d'un joueur a changé de place (il vient de la garer). */
export interface CarMessage {
  t: 'car';
  car: CarInfo;
}

/** Liste d'amis (avec leur présence), demandes reçues et envoyées. */
export interface FriendsMessage {
  t: 'friends';
  state: FriendsState;
}

export interface FriendResultMessage {
  t: 'friendResult';
  op: FriendOp | 'tp';
  ok: boolean;
  error?: FriendError;
  name?: string;
}

/** Téléportation vers un ami. */
export interface TeleportMessage {
  t: 'teleport';
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Un joueur fait une émote (diffusé à tous). */
export interface EmoteBroadcast {
  t: 'emote';
  id: number;
  name: string;
}

/** État de mon échange (null : aucun) ; `event` : fin ou refus, pour l'afficher. */
export interface TradeStateMessage {
  t: 'tradeState';
  state: TradeView | null;
  event?: 'done' | TradeError;
}

export interface ProjectMessage {
  t: 'project';
  state: ProjectState;
  /** pseudo du dernier donateur et montant (pour l'annonce) */
  donor?: { name: string; amount: number };
}

/** Voiture partagée : la voiture où je suis (null : à pied) ; `event` explique un refus ou une descente forcée. */
export interface RideStateMessage {
  t: 'ride';
  state: RideView | null;
  event?: RideError;
}

/** État du ballon de foot (diffusé aux joueurs proches du terrain tant qu'il bouge, et à chaque but). */
export interface BallMessage {
  t: 'ball';
  b: BallState;
  /** buts marqués par les Bleus (ouest) et les Rouges (est) */
  score: [number, number];
  /** un but vient d'être marqué dans cette cage */
  goal?: GoalSide;
  /** pseudo du buteur */
  by?: string;
  /** fin de match : l'équipe gagnante */
  win?: GoalSide;
}

/** Course entre joueurs : état (null : aucune course) ; `event` : annonce ponctuelle. */
export interface RaceStateMessage {
  t: 'race';
  state: RaceView | null;
  event?: 'open' | 'start' | 'cancelled' | 'finished' | 'full' | 'far' | 'busy' | 'car';
}

/** Fête du village : en cours (null : aucune), la prochaine, et le podium de celle qui vient de finir. */
export interface FestivalMessage {
  t: 'festival';
  state: FestivalView | null;
  next: { kind: FestivalKind; icon: string; title: string; in: number };
  results?: { title: string; scores: FestivalScore[] };
  /** la fête commence bientôt (annonce) */
  soon?: boolean;
}

/** Un temps au tour du circuit. */
export interface LapRecord {
  name: string;
  /** secondes */
  t: number;
}

/** Classement commun du circuit (à chaque changement, et à l'arrivée). */
export interface LapsMessage {
  t: 'laps';
  records: LapRecord[];
}

/** Effet vu par tous : action du clic (fusée, confettis…) ou grand feu d'artifice d'un joueur. */
export interface FxBroadcastMessage {
  t: 'fx';
  id: number;
  kind: FxKind;
  o: [number, number, number];
  d: [number, number, number];
}

/** Événement du village lancé pour tous : `id` imposé (quête), sinon choisi par chacun avec la même graine. */
export interface EventBroadcastMessage {
  t: 'event';
  id: string | null;
  seed: number;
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
  | LapsMessage
  | FxBroadcastMessage
  | EventBroadcastMessage
  | WelcomeMessage
  | QueuedMessage
  | RejectedMessage
  | JoinMessage
  | LeaveMessage
  | SnapMessage
  | ChatBroadcast
  | TimeMessage
  | WalletMessage
  | FishingMessage
  | SpotsMessage
  | MuseumMessage
  | HomesMessage
  | HomeMessage
  | HomeResultMessage
  | MailboxMessage
  | CarMessage
  | FriendsMessage
  | FriendResultMessage
  | TeleportMessage
  | EmoteBroadcast
  | TradeStateMessage
  | ProjectMessage
  | RideStateMessage
  | BallMessage
  | RaceStateMessage
  | FestivalMessage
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
    case 'spend': {
      const { amount, reason } = data;
      if (!isInt(amount, 1, 10_000) || !isString(reason, 60)) return null;
      return { t: 'spend', amount, reason };
    }
    case 'earn': {
      const { source, amount } = data;
      if (!isString(source, 60) || source.length < 3 || !isInt(amount, 1, 1000)) return null;
      return { t: 'earn', source, amount };
    }
    case 'progress': {
      const progress = sanitizeProgress(data['progress']);
      return progress ? { t: 'progress', progress } : null;
    }
    case 'collect': {
      const { coin } = data;
      if (!isInt(coin, 0, COIN_IDS - 1)) return null;
      return { t: 'collect', coin };
    }
    case 'buy': {
      const { shop, rid, item } = data;
      if (!isString(shop, 40) || shop.length === 0 || !isInt(rid, 0, 2 ** 31)) return null;
      if (item === undefined) return { t: 'buy', shop, rid };
      if (!isString(item, 40) || item.length === 0) return null;
      return { t: 'buy', shop, rid, item };
    }
    case 'gather': {
      const { spot } = data;
      if (!isInt(spot, 0, 255)) return null;
      return { t: 'gather', spot };
    }
    case 'fish': {
      const { op } = data;
      if (op !== 'cast' && op !== 'reel' && op !== 'cancel') return null;
      return { t: 'fish', op };
    }
    case 'sell': {
      const { shop, rid } = data;
      if (!isString(shop, 40) || shop.length === 0 || !isInt(rid, 0, 2 ** 31)) return null;
      return { t: 'sell', shop, rid };
    }
    case 'cook': {
      const { recipe, rid } = data;
      if (!isString(recipe, 40) || recipe.length === 0 || !isInt(rid, 0, 2 ** 31)) return null;
      return { t: 'cook', recipe, rid };
    }
    case 'donate': {
      const { item, rid } = data;
      if (!isString(item, 40) || item.length === 0 || !isInt(rid, 0, 2 ** 31)) return null;
      return { t: 'donate', item, rid };
    }
    case 'claim':
    case 'visit': {
      const { plot } = data;
      if (!isInt(plot, 0, PLOT_COUNT - 1)) return null;
      if (data['t'] === 'claim' && data['move'] === true) return { t: 'claim', plot, move: true };
      return { t: data['t'] as 'claim' | 'visit', plot };
    }
    case 'release':
      return { t: 'release' };
    case 'leaveHome':
      return { t: 'leaveHome' };
    case 'place': {
      const { item, x, z, rot } = data;
      if (
        !isString(item, 40) ||
        item.length === 0 ||
        !isInt(x, 0, MAX_HOME_W) ||
        !isInt(z, 0, MAX_HOME_D) ||
        !isInt(rot, 0, 3)
      )
        return null;
      const { y } = data;
      if (y === undefined) return { t: 'place', item, x, z, rot };
      if (!isInt(y, -60, 60)) return null;
      return { t: 'place', item, x, z, rot, y };
    }
    case 'moveFurniture': {
      const { uid, x, z, rot, y } = data;
      if (
        !isInt(uid, 0, 2 ** 31) ||
        !isInt(x, 0, MAX_HOME_W) ||
        !isInt(z, 0, MAX_HOME_D) ||
        !isInt(rot, 0, 3)
      )
        return null;
      if (y === undefined) return { t: 'moveFurniture', uid, x, z, rot };
      if (!isInt(y, -60, 60)) return null;
      return { t: 'moveFurniture', uid, x, z, rot, y };
    }
    case 'sellItem': {
      const { item, qty, rid } = data;
      if (
        !isString(item, 40) ||
        item.length === 0 ||
        !isInt(qty, 1, 9999) ||
        !isInt(rid, 0, 2 ** 31)
      )
        return null;
      return { t: 'sellItem', item, qty, rid };
    }
    case 'pickup': {
      const { uid } = data;
      if (!isInt(uid, 0, 1_000_000)) return null;
      return { t: 'pickup', uid };
    }
    case 'settings': {
      const { perm, allowed } = data;
      if (typeof perm !== 'string' || !(HOME_PERMS as readonly string[]).includes(perm))
        return null;
      if (
        !Array.isArray(allowed) ||
        allowed.length > MAX_ALLOWED ||
        !allowed.every((n) => isString(n, 32))
      )
        return null;
      return { t: 'settings', perm: perm as HomePerm, allowed: allowed as string[] };
    }
    case 'adopt': {
      const { kind, rid } = data;
      if (!isString(kind, 40) || kind.length === 0 || !isInt(rid, 0, 2 ** 31)) return null;
      return { t: 'adopt', kind, rid };
    }
    case 'mail': {
      const { plot, text, item } = data;
      if (!isInt(plot, 0, PLOT_COUNT - 1) || !isString(text, MAIL_MAX_LENGTH * 4)) return null;
      if (item === undefined) return { t: 'mail', plot, text };
      if (!isString(item, 40) || item.length === 0) return null;
      return { t: 'mail', plot, text, item };
    }
    case 'mailTake':
    case 'mailDelete': {
      const { id } = data;
      if (!isInt(id, 0, 2 ** 31)) return null;
      return { t: data['t'] as 'mailTake' | 'mailDelete', id };
    }
    case 'park': {
      const { x, z, h } = data;
      if (
        !isCoord(x) ||
        !isCoord(z) ||
        typeof h !== 'number' ||
        !Number.isFinite(h) ||
        Math.abs(h) > 1000
      )
        return null;
      return { t: 'park', x, z, h };
    }
    case 'friend': {
      const { op, name } = data;
      if (
        typeof op !== 'string' ||
        !(FRIEND_OPS as readonly string[]).includes(op) ||
        !isString(name, 32) ||
        name.length === 0
      )
        return null;
      return { t: 'friend', op: op as FriendOp, name };
    }
    case 'tpfriend': {
      const { id } = data;
      if (!isInt(id, 1, 1_000_000_000)) return null;
      return { t: 'tpfriend', id };
    }
    case 'lap': {
      const { time } = data;
      if (typeof time !== 'number' || !Number.isFinite(time) || time <= 0 || time > 3600)
        return null;
      return { t: 'lap', time };
    }
    case 'fx': {
      const { kind, o, d } = data;
      const vec = (v: unknown, max: number): v is [number, number, number] =>
        Array.isArray(v) &&
        v.length === 3 &&
        v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max);
      if (typeof kind !== 'string' || !(FX_KINDS as readonly string[]).includes(kind)) return null;
      if (!vec(o, 5000) || !vec(d, 1.5)) return null;
      return { t: 'fx', kind: kind as FxKind, o: [o[0], o[1], o[2]], d: [d[0], d[1], d[2]] };
    }
    case 'event': {
      const { id } = data;
      if (typeof id !== 'string' || !(VILLAGE_EVENTS as readonly string[]).includes(id))
        return null;
      return { t: 'event', id };
    }
    case 'emote': {
      const { name } = data;
      if (!isString(name, 16) || !emoteDef(name)) return null;
      return { t: 'emote', name };
    }
    case 'trade': {
      const { op, id } = data;
      if (
        op !== 'invite' &&
        op !== 'accept' &&
        op !== 'decline' &&
        op !== 'cancel' &&
        op !== 'confirm'
      )
        return null;
      if (id === undefined) return { t: 'trade', op };
      if (!isInt(id, 1, 1_000_000_000)) return null;
      return { t: 'trade', op, id };
    }
    case 'offer': {
      const { items, coins } = data;
      if (!Array.isArray(items) || items.length > TRADE_MAX_STACKS || !isInt(coins, 0, 1_000_000))
        return null;
      const list: { id: string; qty: number }[] = [];
      for (const it of items) {
        if (!isObject(it) || !isString(it['id'], 40) || !isInt(it['qty'], 1, 99)) return null;
        list.push({ id: it['id'], qty: it['qty'] });
      }
      return { t: 'offer', items: list, coins };
    }
    case 'fund': {
      const { amount } = data;
      if (!isInt(amount, 1, FUND_MAX)) return null;
      return { t: 'fund', amount };
    }
    case 'ride': {
      const { op, id } = data;
      if (op !== 'board' && op !== 'leave' && op !== 'eject') return null;
      if (op === 'leave') return { t: 'ride', op };
      if (!isInt(id, 1, 1_000_000_000)) return null;
      return { t: 'ride', op, id };
    }
    case 'kick': {
      const { dx, dz, p } = data;
      const unit = (v: unknown): v is number =>
        typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1.01;
      if (!unit(dx) || !unit(dz) || !unit(p) || p < 0) return null;
      if (Math.hypot(dx, dz) < 0.1) return null;
      return { t: 'kick', dx, dz, p };
    }
    case 'race': {
      const { op } = data;
      if (op !== 'join' && op !== 'leave') return null;
      return { t: 'race', op };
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
