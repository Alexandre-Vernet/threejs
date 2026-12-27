/** Voiture partagée, football et course entre joueurs : règles et géométrie communes au client et au serveur. */

// ---------- voiture partagée ----------

/** Places passagers dans une voiture (le conducteur en plus). */
export const RIDE_SEATS = 3;
/** Distance maximale (m) entre le passager et la voiture pour monter à bord. */
export const RIDE_BOARD_DIST = 7;

/** Places des passagers par rapport au centre de la voiture (x : vers la droite, z : vers l'avant). */
export const RIDE_SEAT_OFFSETS: readonly { x: number; z: number }[] = [
  { x: 0.45, z: 0.2 },
  { x: -0.45, z: -0.75 },
  { x: 0.45, z: -0.75 },
];

export interface RideMember {
  id: number;
  name: string;
}

export type RideError = 'unknown' | 'far' | 'full' | 'self' | 'busy' | 'ejected' | 'driver-left';

/** Voiture dans laquelle je suis (comme conducteur ou passager) et ses passagers. */
export interface RideView {
  /** propriétaire de la voiture */
  car: number;
  driver: string;
  riders: (RideMember & { seat: number })[];
}

// ---------- football ----------

/** Terrain de foot du parc : centre, longueur (axe x), largeur (axe z) et demi-ouverture des cages. */
export const PITCH = { cx: -55, cz: -92, w: 34, d: 20, goalHalf: 3.2, goalHeight: 2.4 } as const;
export const BALL_RADIUS = 0.24;
/** Distance maximale (m) entre le joueur et le ballon pour frapper. */
export const KICK_RANGE = 2.4;
/** Vitesse (m/s) d'une frappe à pleine puissance. */
export const KICK_SPEED = 16;
/** Un match se joue en tant de buts. */
export const FOOT_WIN = 5;
/** Distance (m) au centre du terrain en deçà de laquelle on reçoit l'état du ballon. */
export const FOOT_VIEW_RADIUS = 140;

/** Côté d'un but : `w` (cage ouest, x min) ou `e` (cage est, x max). */
export type GoalSide = 'w' | 'e';

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Équipes : celle de l'ouest défend la cage ouest. */
export const FOOT_TEAMS = { w: '🔵 Bleus', e: '🔴 Rouges' } as const;

// ---------- course entre joueurs ----------

/** Points de contrôle du circuit, dans le sens de la course (les mêmes que ceux qui dessinent la piste). */
export const RACE_CHECKPOINTS: readonly [number, number][] = [
  [135, -88],
  [155, -87],
  [180, -86],
  [205, -86],
  [222, -98],
  [226, -118],
  [210, -136],
  [190, -142],
  [196, -162],
  [220, -182],
  [208, -210],
  [170, -218],
  [142, -202],
  [150, -176],
  [132, -152],
  [126, -118],
];
/** Point de contrôle de la ligne d'arrivée (le tour se termine en le franchissant). */
export const RACE_FINISH_CP = 2;
/** Rayon (m) dans lequel un point de contrôle est validé. */
export const RACE_CP_RADIUS = 20;
export const RACE_LAPS = 3;
export const RACE_MIN_RACERS = 2;
export const RACE_MAX_RACERS = 8;
/** Inscription ouverte pendant ce délai après la première inscription. */
export const RACE_LOBBY_MS = 30_000;
/** Compte à rebours sur la grille. */
export const RACE_COUNTDOWN_MS = 5_000;
/** Durée maximale d'une course, puis délai laissé aux retardataires après le vainqueur. */
export const RACE_TIMEOUT_MS = 5 * 60_000;
export const RACE_GRACE_MS = 60_000;
export const RACE_PRIZES: readonly number[] = [12, 8, 4];
/** Tour de contrôle (inscriptions) et rayon autour d'elle. */
export const RACE_DESK = { x: 216, z: -68, radius: 16 } as const;

export type RacePhase = 'lobby' | 'countdown' | 'racing' | 'done';

export interface RacerView {
  id: number;
  name: string;
  /** place sur la grille de départ */
  slot: number;
  lap: number;
  /** points de contrôle franchis depuis le départ (progression totale) */
  progress: number;
  /** temps d'arrivée (ms depuis le départ) */
  time?: number;
  /** a quitté la course */
  out?: boolean;
  prize?: number;
}

export interface RaceView {
  phase: RacePhase;
  /** temps restant (ms) avant la phase suivante (départ, fin de course) */
  left: number;
  laps: number;
  /** classement : arrivés d'abord, puis par progression */
  racers: RacerView[];
}

/** Points de contrôle à franchir pour boucler la course. */
export const RACE_TOTAL_CP = RACE_LAPS * RACE_CHECKPOINTS.length;
