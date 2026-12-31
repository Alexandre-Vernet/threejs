import * as T from 'three';
import type { BallMessage, PlaceVisit } from '@rivecourt/shared';
import { Assets } from '../core/assets';
import { Sfx } from '../core/audio';
import { Colliders } from '../core/colliders';
import { Rng } from '../core/rng';
import { Hud } from '../ui/hud';
import { Creatures } from './creatures';
import { Effects } from './effects';
import { Environment } from './environment';
import { LampField } from './lamps';
import { Interiors } from './interiors';
import { Rect } from './layout';
import type { Quests } from './quests';
import type { ProgressSync } from './progress';
import type { RandomEvents } from './events';

export interface Interactable {
  /** position monde (référence vivante : les PNJ la mettent à jour en marchant) */
  pos: T.Vector3;
  radius: number;
  /** texte affiché ; `null` désactive l'interaction pour l'instant */
  label: () => string | null;
  action: () => void;
}

/** Obstacle dynamique pour les voitures (piéton, joueur, voiture du joueur). */
export interface DynamicObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface NpcSpawn {
  pos: T.Vector3;
  /** rotation Y (l'avant du modèle est +Z) */
  yaw: number;
  name: string;
  role: string;
  lines: string[];
  anim: 'idle' | 'sit' | 'wave' | 'emote-yes' | 'holding-both' | 'interact-right' | 'sprint';
  /** hauteur à laquelle poser le PNJ (assis sur un banc…) */
  lift?: number;
  /** rayon d'interaction (m) */
  radius?: number;
  /** donne une pièce au joueur la première fois qu'on lui parle */
  givesCoin?: boolean;
  /** déclenche le feu d'artifice (maire) */
  mayor?: boolean;
  /** `false` : décor seulement (commerçant vu à travers la vitrine) : on ne peut pas lui parler. Par défaut, on peut. */
  interactive?: boolean;
  /** monture (planche de skate…) : le PNJ la suit à chaque image, debout dessus, tourné dans son sens */
  ride?: T.Object3D;
}

export interface PlayerLike {
  /** position des pieds (ou de la voiture quand on conduit) */
  pos: T.Vector3;
  inCar: boolean;
  /** vitesse horizontale (m/s) */
  speed: number;
  sitAt(pos: T.Vector3, yaw: number): void;
  enterCar(): void;
  /** téléporte le joueur (ascenseur, retour de balade…) */
  teleportTo(x: number, y: number, z: number, yaw?: number): void;
  readonly flying: boolean;
  car?: { pos: T.Vector3; heading: number; speed: number; occupied: boolean; frozen: boolean; offTrack: boolean; place(x: number, z: number, heading: number): void };
  ride(obj: T.Object3D | null, offset?: T.Vector3, chase?: () => number): void;
  readonly isRiding: boolean;
  /** repose les pieds au sol (entrée dans un bâtiment) */
  stopFlying(): void;
  /** Se place immobile derrière un instrument d'optique (télescope) : seul le regard bouge, E ou une touche de déplacement quitte. */
  enterScope(pos: T.Vector3, yaw: number, pitch: number): void;
  exitScope(): void;
  readonly inScope: boolean;
  /** direction (monde) vers laquelle regarde la caméra */
  readonly yaw: number;
  readonly pitch: number;
  readonly isSitting: boolean;
  /** direction du regard (horizontale) */
  forward(out?: T.Vector3): T.Vector3;
  /** vrai quand le joueur se tient sur la chaussée (les voitures doivent s'arrêter) */
  obstacle: DynamicObstacle;
}

export interface MinimapDot {
  x: number;
  z: number;
  color: string;
  size: number;
  /** couleur du contour (les vrais joueurs sont cerclés de blanc pour les distinguer des habitants) */
  ring?: string;
  /** nom affiché à côté du point sur la grande carte (joueurs) */
  label?: string;
  /**
   * Repère affiché comme une pastille avec cette icône (ma maison, ma voiture) au lieu d'un point. Sur la minimap,
   * il reste collé au bord quand il est hors de portée : on sait toujours dans quelle direction il se trouve.
   */
  icon?: string;
  /** repère secondaire (quête à prendre) : sur la minimap, masqué hors de portée au lieu d'être collé au bord ; sur la grande carte, nom omis s'il manque de place */
  minor?: boolean;
}

/**
 * Déclare une zone couverte : rectangle (coordonnées locales du groupe `g`, déjà placé et tourné) jusqu'à `top` m.
 * Son sol est aussi pavé : pas d'herbe qui le traverse.
 */
export function addRoof(ctx: Ctx, g: T.Object3D, x0: number, x1: number, z0: number, z1: number, top: number) {
  g.updateMatrixWorld(true);
  const pts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => g.localToWorld(new T.Vector3(x, 0, z)));
  const r = { minX: Math.min(...pts.map((p) => p.x)), maxX: Math.max(...pts.map((p) => p.x)), minZ: Math.min(...pts.map((p) => p.z)), maxZ: Math.max(...pts.map((p) => p.z)) };
  ctx.roofs.push({ ...r, top });
  ctx.pavedAreas.push(r);
}

/** Vrai si le point est sous un toit déclaré par `addRoof`. */
export function underRoof(ctx: Ctx, x: number, y: number, z: number) {
  return ctx.roofs.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ && y < r.top);
}

/** Contexte partagé entre tous les modules du village. */
export interface Ctx {
  scene: T.Scene;
  renderer: T.WebGLRenderer;
  camera: T.PerspectiveCamera;
  assets: Assets;
  rng: Rng;
  colliders: Colliders;
  sfx: Sfx;
  env: Environment;
  hud: Hud;
  player: PlayerLike;
  effects: Effects;
  /** zones d'eau peu profonde (étang) : ralentissent le joueur */
  water: Array<(x: number, z: number) => boolean>;
  interactables: Interactable[];
  /** fonctions appelées à chaque frame (dt en secondes, t = temps écoulé) */
  updaters: Array<(dt: number, t: number) => void>;
  /** hauteur du sol à (x, z) — ponts, marches… */
  groundHeights: Array<(x: number, z: number) => number | null>;
  /** points dynamiques dessinés sur la minimap */
  minimapSources: Array<() => MinimapDot[]>;
  /** dessins statiques de la minimap (coordonnées monde, 1 px = 1 m) */
  minimapStatics: Array<(g: CanvasRenderingContext2D) => void>;
  /** lieux où se vivent les étapes de quêtes (clé = lieu de `game.visit` ou nom d'événement), pour la carte */
  landmarks: Map<string, { x: number; z: number }>;
  lamps: LampField;
  /** surfaces dallées (pas d'herbe) */
  pavedAreas: Rect[];
  /**
   * Bâtiments où l'on entre à pied (hôtel, cathédrale…), jusqu'à la hauteur `top` : ni herbe au sol, ni pluie ni
   * neige quand la caméra est dessous (voir `addRoof`).
   */
  roofs: (Rect & { top: number })[];
  /** zones où l'on ne plante pas d'arbres aléatoires */
  noTree: Rect[];
  creatures: Creatures;
  /** groupes d'habitants qui flânent dans une zone ; `kids` = enfants qui courent */
  crowds: { zone: Rect; count: number; kids?: boolean }[];
  /** zones où planter des arbres supplémentaires (sous-bois) */
  treeZones: { zone: Rect; count: number }[];
  /** arbres plantés à un endroit précis (alignements le long des rues) */
  treeSpots?: { x: number; z: number }[];
  /** PNJ à créer (boutiquiers, pêcheur, gens assis…) */
  npcSpawns: NpcSpawn[];
  /** fait s'envoler les oiseaux autour d'un point (cloche, pétard…) */
  flushBirds?: (pos: T.Vector3) => void;
  /** obstacles partagés vus par les voitures (barrières de passage à niveau…) */
  obstacles: DynamicObstacle[];
  /** intérieurs enterrables (boutiques, maisons, immeubles, bâtiments publics) */
  interiors?: Interiors;
  /** crée un habitant en cours de partie (pièces construites à la demande) */
  spawnNpc?: (sp: NpcSpawn) => void;
  quests?: Quests;
  /** synchronisation avec le serveur des premiers pas, des quêtes en cours et des lieux visités */
  progress?: ProgressSync;
  randomEvents?: RandomEvents;
  /** terrain de foot du parc : en ligne, le ballon est simulé par le serveur (`kick` : envoi d'une frappe) */
  pitch?: {
    setServer(kick: ((dx: number, dz: number, p: number) => void) | null): void;
    apply(msg: BallMessage): void;
  };
  /** matériaux teintés selon la saison : sol et feuillage des arbres */
  seasonal?: { ground?: T.MeshStandardMaterial; foliage: T.MeshStandardMaterial[] };
  /** événements globaux */
  game: {
    /** bus d'événements du jeu (quêtes, événements aléatoires) : 'coin', 'visit', 'talk', 'enter', 'item', 'bell', 'wish', 'planet'… */
    emit: (event: string, arg?: unknown) => void;
    on: (event: string, fn: (arg?: unknown) => void) => void;
    /** lieux déjà visités */
    visited: Set<string>;
    coins: number;
    coinsTotal: number;
    /** pièces dorées trouvées (menu pause) */
    coinsFound: number;
    /** emplacements où des pièces seront posées (remplis par les modules) */
    coinSpots: T.Vector3[];
    /** gain d'une pièce : numéro de la pièce dorée ramassée, ou source de la récompense ("npc:Rita", "well"…) */
    addCoin: (source?: number | string) => void;
    /** dépense des pièces ; renvoie false si le joueur n'en a pas assez */
    spendCoins: (n: number) => boolean;
    /** lance le feu d'artifice sur la place */
    startFireworks: (rockets?: number) => void;
    /** mode admin : ajoute des pièces au portefeuille sans les compter comme « trouvées » */
    giveCoins: (n: number, source?: string) => void;
    /** fixe le solde (le serveur fait foi en mode en ligne) */
    setCoins: (n: number) => void;
    /** masque les pièces dorées déjà ramassées (numéros) */
    restoreCollected: (ids: number[]) => void;
    /** en ligne : achète l'article du commerce auprès du serveur (poches + facturation). Renvoie false si non applicable (hors ligne, commerce sans article). */
    buyGoods?: (shop: string, done: (ok: boolean) => void, item?: string) => boolean;
    /** en ligne : ouvre le menu d'un commerce qui vend plusieurs articles (quincaillerie) */
    openShop?: (shop: string, keeper: string) => void;
    /** musée du village : vitrines garnies (objet → donateur), exemplaires dans les poches, et don (en ligne seulement) */
    museum: { exhibits: Map<string, string>; owned: (item: string) => number; donate?: (item: string) => void };
    /** en ligne : pièces obtenues en vendant tout ce que ce commerce achète (0 : rien à vendre) */
    sellValue?: (shop: string) => number;
    /** en ligne : vend à ce commerce tout ce qu'il achète, au cours du jour */
    sellGoods?: (shop: string, done: (ok: boolean) => void) => boolean;
    /** enregistre la visite d'un lieu (badge affiché dans l'interface) */
    visit: (id: string, icon: string, label: string) => void;
    /** lieux visités (pour la sauvegarde du serveur) */
    exportVisited: () => PlaceVisit[];
    /** reprend les lieux visités sur un autre appareil : badges ajoutés sans annonce */
    restoreVisited: (list: PlaceVisit[]) => void;
  };
}

export const groundHeightAt = (ctx: Ctx, x: number, z: number) => {
  let h = 0;
  for (const fn of ctx.groundHeights) {
    const v = fn(x, z);
    if (v !== null && v > h) h = v;
  }
  return h;
};
