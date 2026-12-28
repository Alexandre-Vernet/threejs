import { furnitureDef, wallHeightRange, wallSpan, type FurnitureDef } from './furniture';

/** Maisons des joueurs : parcelles, meubles, règles de placement et d'accès. Partagé par le client et le serveur. */

/** Types de logement : taille de la pièce (cases de 1 m, porte au milieu du mur sud) et nombre de meubles permis. */
export type HomeKind = 'maison' | 'appartement' | 'loft' | 'villa' | 'chateau';

export interface HomeKindDef {
  name: string;
  icon: string;
  w: number;
  d: number;
  /** hauteur sous plafond (m) */
  h: number;
  maxFurniture: number;
}

export const HOME_KINDS: Readonly<Record<HomeKind, HomeKindDef>> = {
  maison: { name: 'Maison', icon: '🏠', w: 14, d: 10, h: 3.4, maxFurniture: 60 },
  appartement: { name: 'Appartement', icon: '🏢', w: 12, d: 9, h: 3.4, maxFurniture: 48 },
  loft: { name: 'Loft', icon: '🏭', w: 18, d: 11, h: 4.6, maxFurniture: 75 },
  villa: { name: 'Villa', icon: '🏡', w: 22, d: 14, h: 3.8, maxFurniture: 100 },
  chateau: { name: 'Château', icon: '🏰', w: 30, d: 20, h: 5.2, maxFurniture: 160 },
};

/** Parcelles 0 à 31 : les maisons des rues du village (numérotées dans l'ordre de construction). */
export const VILLAGE_PLOTS = 32;

/** Parcelles suivantes : le quartier résidentiel des Tilleuls, dans l'ordre (le client construit les portes ainsi). */
export const DISTRICT_PLOTS: readonly HomeKind[] = [
  ...Array<HomeKind>(6).fill('maison'),
  ...Array<HomeKind>(8).fill('appartement'),
  ...Array<HomeKind>(3).fill('loft'),
  ...Array<HomeKind>(4).fill('villa'),
  'chateau',
];

/** Nombre total de parcelles habitables. */
export const PLOT_COUNT = VILLAGE_PLOTS + DISTRICT_PLOTS.length;

/** Type de logement d'une parcelle. */
export const plotKind = (plot: number): HomeKind =>
  plot < VILLAGE_PLOTS ? 'maison' : (DISTRICT_PLOTS[plot - VILLAGE_PLOTS] ?? 'maison');

/** Caractéristiques (taille, meubles permis) du logement d'une parcelle. */
export const homeKind = (plot: number): HomeKindDef => HOME_KINDS[plotKind(plot)];

/** Pièce d'une maison du village (taille par défaut). */
export const HOME_W = HOME_KINDS.maison.w;
export const HOME_D = HOME_KINDS.maison.d;

/** Plus grande pièce (château) : bornes des coordonnées acceptées par le protocole. */
export const MAX_HOME_W = Math.max(...Object.values(HOME_KINDS).map((k) => k.w));
export const MAX_HOME_D = Math.max(...Object.values(HOME_KINDS).map((k) => k.d));

/** Nombre maximal de meubles posés dans une maison du village (voir `homeKind(plot).maxFurniture`). */
export const MAX_FURNITURE = HOME_KINDS.maison.maxFurniture;

/** Cases réservées devant la porte (il faut pouvoir entrer) : [x0, x1[ × [z0, z1[. */
export const doorZone = (w: number, d: number) => ({
  x0: w / 2 - 1,
  x1: w / 2 + 1,
  z0: d - 2,
  z1: d,
});
export const DOOR_ZONE = doorZone(HOME_W, HOME_D);

/** Cases occupées par l'établi (coin nord-ouest de la pièce) : on n'y pose pas de meuble. */
export const WORKBENCH_ZONE = { x0: 0, x1: 3, z0: 0, z1: 1 } as const;

export type HomePerm = 'open' | 'friends' | 'closed';
export const HOME_PERMS: readonly HomePerm[] = ['open', 'friends', 'closed'];

/** Longueur maximale de la liste de pseudos admis, et d'un mot dans la boîte aux lettres. */
export const MAX_ALLOWED = 12;
export const MAIL_MAX_LENGTH = 140;
/** Nombre maximal de lettres dans une boîte aux lettres. */
export const MAILBOX_CAPACITY = 20;

/** Recettes de l'établi : des trouvailles deviennent un meuble unique. */
export interface CraftRecipe {
  id: string;
  furniture: string;
  needs: Readonly<Record<string, number>>;
}

export const CRAFTS: readonly CraftRecipe[] = [
  { id: 'aquarium', furniture: 'aquarium', needs: { carpe: 1, gardon: 2 } },
  { id: 'lampe_lucioles', furniture: 'lampe_lucioles', needs: { luciole: 3 } },
  { id: 'vase', furniture: 'vase', needs: { rose: 1, tulipe: 1, marguerite: 1 } },
  { id: 'vitrine_fossile', furniture: 'vitrine_fossile', needs: { ammonite: 2 } },
];

/** Meubles offerts à l'emménagement. */
export const STARTER_FURNITURE: readonly { id: string; qty: number }[] = [
  { id: 'bed', qty: 1 },
  { id: 'table', qty: 1 },
  { id: 'chair', qty: 2 },
  { id: 'lamp', qty: 1 },
];

/**
 * Un meuble posé : `x`, `z` = case du coin nord-ouest de l'emprise ; `rot` : quart de tours (0 à 3) ; `y` : pour un
 * élément mural, décalage de hauteur par rapport à sa position d'origine, en dm (absent = 0).
 */
export interface PlacedFurniture {
  uid: number;
  id: string;
  x: number;
  z: number;
  rot: number;
  y?: number;
}

/** Emprise (largeur, profondeur) en cases après rotation. */
export function footprint(
  def: Pick<FurnitureDef, 'fw' | 'fd'>,
  rot: number,
): { w: number; d: number } {
  return rot % 2 === 0 ? { w: def.fw, d: def.fd } : { w: def.fd, d: def.fw };
}

export type PlaceError =
  'unknown' | 'bounds' | 'door' | 'reserved' | 'overlap' | 'rotation' | 'wall' | 'height';

const overlaps = (
  a: { x: number; z: number; w: number; d: number },
  b: { x: number; z: number; w: number; d: number },
) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;

/** Taille d'une pièce : `h` (hauteur sous plafond) sert à borner la hauteur des éléments muraux. */
export interface RoomSize {
  w: number;
  d: number;
  h?: number;
}

/** Hauteur sous plafond supposée quand `RoomSize.h` manque (la plus basse du jeu). */
export const DEFAULT_ROOM_H = 3.4;

/** Intervalle vertical (m) occupé par un élément mural posé avec le décalage `y` (dm). */
const wallBand = (id: string, y = 0): [number, number] | null => {
  const def = furnitureDef(id);
  if (!def) return null;
  const [b, t] = wallSpan(def);
  return [b + y / 10, t + y / 10];
};

/**
 * Vérifie qu'un meuble peut être posé : dans la pièce, hors de la zone de la porte, sans chevaucher un autre meuble
 * (un tapis ne gêne pas les objets posés dessus, mais deux tapis ne se superposent pas). Un élément mural est collé à
 * un mur à la hauteur `y` (dm, décalage par rapport à sa hauteur d'origine) : deux éléments muraux ne se gênent que
 * s'ils se recouvrent aussi en hauteur. Renvoie `null` si c'est possible.
 */
export function checkPlacement(
  placed: readonly PlacedFurniture[],
  id: string,
  x: number,
  z: number,
  rot: number,
  ignoreUid?: number,
  size: RoomSize = { w: HOME_W, d: HOME_D },
  y = 0,
): PlaceError | null {
  const def = furnitureDef(id);
  if (!def) return 'unknown';
  if (!Number.isInteger(rot) || rot < 0 || rot > 3) return 'rotation';
  if (!Number.isInteger(x) || !Number.isInteger(z)) return 'bounds';
  if (!Number.isInteger(y)) return 'height';
  if (def.layer !== 'wall' && y !== 0) return 'height';
  const fp = footprint(def, rot);
  const box = { x, z, w: fp.w, d: fp.d };
  if (x < 0 || z < 0 || x + fp.w > size.w || z + fp.d > size.d) return 'bounds';
  // un élément mural se pose contre un mur, le dos tourné vers lui : rot 0 = mur nord, 1 = ouest, 2 = sud, 3 = est
  if (def.layer === 'wall') {
    const onWall =
      rot === 0
        ? z === 0
        : rot === 1
          ? x === 0
          : rot === 2
            ? z + fp.d === size.d
            : x + fp.w === size.w;
    if (!onWall) return 'wall';
    const range = wallHeightRange(def, size.h ?? DEFAULT_ROOM_H);
    if (y < range.min || y > range.max) return 'height';
  }
  // un lustre est suspendu au plafond : la porte et l'établi ne le gênent pas
  if (def.layer !== 'ceiling') {
    const door = doorZone(size.w, size.d);
    if (overlaps(box, { x: door.x0, z: door.z0, w: door.x1 - door.x0, d: door.z1 - door.z0 }))
      return 'door';
    if (
      overlaps(box, {
        x: WORKBENCH_ZONE.x0,
        z: WORKBENCH_ZONE.z0,
        w: WORKBENCH_ZONE.x1 - WORKBENCH_ZONE.x0,
        d: WORKBENCH_ZONE.z1 - WORKBENCH_ZONE.z0,
      })
    )
      return 'reserved';
  }
  for (const other of placed) {
    if (other.uid === ignoreUid) continue;
    const od = furnitureDef(other.id);
    if (!od) continue;
    if (od.layer !== def.layer) continue; // un tapis passe sous les meubles, un tableau est au-dessus, un lustre au plafond
    const ofp = footprint(od, other.rot);
    if (!overlaps(box, { x: other.x, z: other.z, w: ofp.w, d: ofp.d })) continue;
    // deux éléments muraux au même endroit : permis s'ils sont à des hauteurs différentes (un tableau au-dessus d'une étagère)
    if (def.layer === 'wall') {
      const a = wallBand(id, y),
        b = wallBand(other.id, other.y ?? 0);
      if (a && b && (a[1] <= b[0] + 1e-9 || b[1] <= a[0] + 1e-9)) continue;
    }
    return 'overlap';
  }
  return null;
}

/** Une maison vue d'un joueur (propriétaire ou visiteur). */
export interface HomeView {
  plot: number;
  owner: string;
  perm: HomePerm;
  furniture: PlacedFurniture[];
  /** vrai pour le propriétaire (qui peut décorer et régler l'accès) */
  mine: boolean;
  /** pseudos admis (visible du propriétaire seulement) */
  allowed?: string[];
}

/** Résumé public d'une maison habitée (écriteau à la porte). */
export interface HomeSummary {
  plot: number;
  owner: string;
}

export interface MailInfo {
  id: number;
  from: string;
  text: string;
  /** objet joint (une unité) */
  item?: string;
  at: number;
}

export type HomeError =
  | 'taken' // maison déjà habitée
  | 'has-home' // vous avez déjà une maison
  | 'no-home' // vous n'avez pas de maison
  | 'locked' // accès refusé par le propriétaire
  | 'unknown' // parcelle ou objet inconnu
  | 'full' // poches pleines
  | 'invalid' // demande invalide
  | 'limit' // trop de meubles / trop de lettres
  | 'not-owner' // réservé au propriétaire
  | 'missing' // il manque l'objet ou les ingrédients
  | 'cooldown' // trop rapide
  | PlaceError;
