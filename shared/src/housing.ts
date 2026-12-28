import type { ItemDef } from './items';

/** Maisons des joueurs : parcelles, meubles, règles de placement et d'accès. Partagé par le client et le serveur. */

/** Types de logement : taille de la pièce (cases de 1 m, porte au milieu du mur sud) et nombre de meubles permis. */
export type HomeKind = 'maison' | 'appartement' | 'loft' | 'villa' | 'chateau';

export interface HomeKindDef {
  name: string;
  icon: string;
  w: number;
  d: number;
  maxFurniture: number;
}

export const HOME_KINDS: Readonly<Record<HomeKind, HomeKindDef>> = {
  maison: { name: 'Maison', icon: '🏠', w: 14, d: 10, maxFurniture: 40 },
  appartement: { name: 'Appartement', icon: '🏢', w: 12, d: 9, maxFurniture: 32 },
  loft: { name: 'Loft', icon: '🏭', w: 18, d: 11, maxFurniture: 50 },
  villa: { name: 'Villa', icon: '🏡', w: 22, d: 14, maxFurniture: 70 },
  chateau: { name: 'Château', icon: '🏰', w: 30, d: 20, maxFurniture: 120 },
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

/** Un meuble du catalogue. `layer: 'floor'` : tapis (se pose sous les autres meubles). */
export interface FurnitureDef extends ItemDef {
  /** emprise au sol en cases (largeur × profondeur, avant rotation) */
  fw: number;
  fd: number;
  layer: 'floor' | 'object';
  /** forme dessinée par le client */
  model: string;
}

const f = (
  id: string,
  name: string,
  icon: string,
  fw: number,
  fd: number,
  model: string,
  price?: number,
  layer: 'floor' | 'object' = 'object',
): FurnitureDef => ({
  id,
  name,
  icon,
  category: 'furniture',
  fw,
  fd,
  layer,
  model,
  ...(price !== undefined ? { price } : {}),
});

/** Meubles : achetés chez l'antiquaire, le fleuriste et la quincaillerie, ou fabriqués à l'établi (sans prix). */
export const FURNITURE: readonly FurnitureDef[] = [
  f('chair', 'Chaise en bois', '🪑', 1, 1, 'chair', 3),
  f('table', 'Table', '🟫', 2, 1, 'table', 6),
  f('sofa', 'Canapé', '🛋️', 3, 1, 'sofa', 14),
  f('bed', 'Lit', '🛏️', 2, 3, 'bed', 12),
  f('shelf', 'Bibliothèque', '📚', 2, 1, 'shelf', 8),
  f('wardrobe', 'Armoire', '🚪', 2, 1, 'wardrobe', 10),
  f('tv', 'Télévision', '📺', 2, 1, 'tv', 15),
  f('rug', 'Tapis', '🟥', 3, 2, 'rug', 6, 'floor'),
  f('lamp', 'Lampadaire', '💡', 1, 1, 'lamp', 5),
  f('plant', 'Plante verte', '🪴', 1, 1, 'plant', 4),
  // fabriqués à l'établi
  f('aquarium', 'Aquarium', '🐠', 2, 1, 'aquarium'),
  f('lampe_lucioles', 'Lampe à lucioles', '🏮', 1, 1, 'firefly'),
  f('vase', 'Vase fleuri', '🏺', 1, 1, 'vase'),
  f('vitrine_fossile', 'Vitrine à fossiles', '🦴', 2, 1, 'fossilcase'),
];

const BY_ID = new Map(FURNITURE.map((d) => [d.id, d]));
export const furnitureDef = (id: string): FurnitureDef | undefined => BY_ID.get(id);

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

/** Un meuble posé : `x`, `z` = case du coin nord-ouest de l'emprise ; `rot` : quart de tours (0 à 3). */
export interface PlacedFurniture {
  uid: number;
  id: string;
  x: number;
  z: number;
  rot: number;
}

/** Emprise (largeur, profondeur) en cases après rotation. */
export function footprint(
  def: Pick<FurnitureDef, 'fw' | 'fd'>,
  rot: number,
): { w: number; d: number } {
  return rot % 2 === 0 ? { w: def.fw, d: def.fd } : { w: def.fd, d: def.fw };
}

export type PlaceError = 'unknown' | 'bounds' | 'door' | 'reserved' | 'overlap' | 'rotation';

const overlaps = (
  a: { x: number; z: number; w: number; d: number },
  b: { x: number; z: number; w: number; d: number },
) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;

/**
 * Vérifie qu'un meuble peut être posé : dans la pièce, hors de la zone de la porte, sans chevaucher un autre meuble
 * (un tapis ne gêne pas les objets posés dessus, mais deux tapis ne se superposent pas).
 * Renvoie `null` si c'est possible.
 */
export function checkPlacement(
  placed: readonly PlacedFurniture[],
  id: string,
  x: number,
  z: number,
  rot: number,
  ignoreUid?: number,
  size: { w: number; d: number } = { w: HOME_W, d: HOME_D },
): PlaceError | null {
  const def = furnitureDef(id);
  if (!def) return 'unknown';
  if (!Number.isInteger(rot) || rot < 0 || rot > 3) return 'rotation';
  if (!Number.isInteger(x) || !Number.isInteger(z)) return 'bounds';
  const fp = footprint(def, rot);
  const box = { x, z, w: fp.w, d: fp.d };
  if (x < 0 || z < 0 || x + fp.w > size.w || z + fp.d > size.d) return 'bounds';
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
  for (const other of placed) {
    if (other.uid === ignoreUid) continue;
    const od = furnitureDef(other.id);
    if (!od) continue;
    if (od.layer !== def.layer) continue; // un tapis passe sous les meubles
    const ofp = footprint(od, other.rot);
    if (overlaps(box, { x: other.x, z: other.z, w: ofp.w, d: ofp.d })) return 'overlap';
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
