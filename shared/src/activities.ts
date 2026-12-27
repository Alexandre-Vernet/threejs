import type { Weather } from './protocol';

/** Lieux et règles des activités (pêche, cueillette, cuisine). Coordonnées du monde (x = est, z = sud, en mètres). */

/** Étang du parc (même géométrie que le décor du client). */
export const POND = { cx: -80, cz: -62, r: 17 } as const;
/** Distance maximale (m) entre le joueur et le centre de l'étang pour pêcher. */
export const FISHING_RANGE = POND.r + 9;

/** Feu de camp du camping. */
export const CAMPFIRE = { x: -92, z: 104 } as const;
/** Distance maximale (m) entre le joueur et le feu de camp pour cuisiner. */
export const COOKING_RANGE = 7;

/** Distance maximale (m) pour cueillir (le décor peut décaler un peu l'emplacement : tolérance large). */
export const GATHER_RANGE = 5.5;

/** Délai (ms) avant qu'un poisson morde, et temps dont dispose le joueur pour ferrer. */
export const BITE_MIN_MS = 3000;
export const BITE_MAX_MS = 9000;
export const REEL_WINDOW_MS = 1600;

// ---------- pêche ----------

interface FishEntry {
  item: string;
  weight: number;
}

/** Heures de la nuit (les anguilles ne mordent qu'à ce moment-là). */
export const isNight = (hour: number): boolean => hour >= 20 || hour < 5;

/**
 * Poissons possibles selon l'heure et la météo, avec leurs poids relatifs.
 * Pluie : plus de brochets ; neige : moins de poissons communs, davantage de poissons dorés ; nuit : anguilles.
 */
export function fishTable(hour: number, weather: Weather): FishEntry[] {
  const night = isNight(hour);
  const table: FishEntry[] = [
    { item: 'gardon', weight: weather === 'rain' ? 16 : weather === 'snow' ? 14 : 30 },
    { item: 'carpe', weight: weather === 'snow' ? 12 : 24 },
    { item: 'perche', weight: 20 },
    { item: 'brochet', weight: weather === 'rain' ? 24 : 7 },
    { item: 'poisson_dore', weight: weather === 'snow' ? 3.5 : 1.5 },
    { item: 'botte', weight: 6 },
  ];
  if (night) table.push({ item: 'anguille', weight: 14 });
  return table;
}

/** Tire un poisson ; `r` est un tirage uniforme dans [0, 1). */
export function pickFish(hour: number, weather: Weather, r: number): string {
  const table = fishTable(hour, weather);
  let x = r * table.reduce((n, e) => n + e.weight, 0);
  for (const e of table) {
    x -= e.weight;
    if (x < 0) return e.item;
  }
  return table[table.length - 1]!.item;
}

// ---------- cueillette ----------

export type SpotKind =
  | 'mushroom'
  | 'fruit'
  | 'flower'
  | 'insect'
  | 'fossil'
  | 'egg'
  | 'milk'
  | 'cabbage'
  | 'sunflower'
  | 'wheat';

/** Outil nécessaire pour exploiter un emplacement (les autres se font à mains nues). */
export const SPOT_TOOL: Readonly<Partial<Record<SpotKind, string>>> = {
  insect: 'net',
  fossil: 'shovel',
};

export interface Spot {
  id: number;
  kind: SpotKind;
  x: number;
  z: number;
}

/** Délai (ms) avant qu'un emplacement cueilli repousse : il est partagé par tous les joueurs. */
export const RESPAWN_MS: Readonly<Record<SpotKind, number>> = {
  mushroom: 6 * 60_000,
  fruit: 5 * 60_000,
  flower: 4 * 60_000,
  insect: 3 * 60_000,
  fossil: 8 * 60_000,
  egg: 3 * 60_000,
  milk: 4 * 60_000,
  cabbage: 5 * 60_000,
  sunflower: 5 * 60_000,
  wheat: 5 * 60_000,
};

/** Ce que l'on peut trouver sur chaque type d'emplacement (poids relatifs). */
export const SPOT_LOOT: Readonly<Record<SpotKind, readonly FishEntry[]>> = {
  mushroom: [
    { item: 'cepe', weight: 3 },
    { item: 'girolle', weight: 2 },
  ],
  fruit: [
    { item: 'pomme', weight: 4 },
    { item: 'cerise', weight: 3 },
    { item: 'mure', weight: 3 },
  ],
  flower: [
    { item: 'tulipe', weight: 4 },
    { item: 'marguerite', weight: 4 },
    { item: 'rose', weight: 2 },
  ],
  insect: [], // voir insectLoot : dépend de l'heure et de la météo
  fossil: [
    { item: 'ammonite', weight: 28 },
    { item: 'fougere_fossile', weight: 26 },
    { item: 'trilobite', weight: 20 },
    { item: 'dent_requin', weight: 12 },
    { item: 'os_dino', weight: 5 },
    { item: 'caillou', weight: 24 },
  ],
  egg: [{ item: 'oeuf', weight: 1 }],
  milk: [{ item: 'lait', weight: 1 }],
  cabbage: [{ item: 'chou', weight: 1 }],
  sunflower: [{ item: 'tournesol', weight: 1 }],
  wheat: [{ item: 'ble', weight: 1 }],
};

/**
 * Insectes présents selon l'heure et la météo : papillons, abeilles et coccinelles le jour par temps sec,
 * escargots sous la pluie, lucioles et scarabées la nuit.
 */
export function insectLoot(hour: number, weather: Weather): FishEntry[] {
  const rain = weather === 'rain';
  if (isNight(hour)) {
    return [
      { item: 'luciole', weight: rain ? 8 : 25 },
      { item: 'scarabee', weight: 10 },
      { item: 'escargot', weight: rain ? 22 : 5 },
    ];
  }
  return [
    { item: 'papillon', weight: rain ? 3 : 22 },
    { item: 'abeille', weight: rain || weather === 'snow' ? 0 : 18 },
    { item: 'coccinelle', weight: rain ? 4 : 16 },
    { item: 'escargot', weight: rain ? 26 : 3 },
  ].filter((e) => e.weight > 0);
}

export function pickSpotLoot(
  kind: SpotKind,
  r: number,
  hour = 12,
  weather: Weather = 'clear',
): string {
  const table = kind === 'insect' ? insectLoot(hour, weather) : SPOT_LOOT[kind];
  let x = r * table.reduce((n, e) => n + e.weight, 0);
  for (const e of table) {
    x -= e.weight;
    if (x < 0) return e.item;
  }
  return table[table.length - 1]!.item;
}

/** Générateur pseudo-aléatoire déterministe (le client et le serveur construisent les mêmes emplacements). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Zone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Parc (NO) et camping (SO) du village, resserrés pour éviter les routes et les clôtures. */
const PARK: Zone = { minX: -118, maxX: -36, minZ: -100, maxZ: -20 };
const CAMP: Zone = { minX: -142, maxX: -38, minZ: 66, maxZ: 144 };
/** Cour des poules, enclos des vaches et champs de la ferme (SE). */
const YARD: Zone = { minX: 59, maxX: 79, minZ: 79, maxZ: 99 };
const COWS: Zone = { minX: 40, maxX: 80, minZ: 40, maxZ: 54 };
const CABBAGES: Zone = { minX: 128, maxX: 150, minZ: 76, maxZ: 92 };
const SUNFLOWERS: Zone = { minX: 128, maxX: 150, minZ: 100, maxZ: 116 };
const WHEAT: Zone = { minX: 98, maxX: 120, minZ: 78, maxZ: 112 };
/** Terrain vague au sud-ouest du village : on y déterre des fossiles. */
const DIG: Zone = { minX: -130, maxX: -40, minZ: 165, maxZ: 230 };

const dist2 = (x1: number, z1: number, x2: number, z2: number) => (x1 - x2) ** 2 + (z1 - z2) ** 2;

function scatter(
  rnd: () => number,
  zone: Zone,
  count: number,
  kind: SpotKind,
  avoid: (x: number, z: number) => boolean,
  out: Spot[],
) {
  let placed = 0;
  let guard = 0;
  while (placed < count && guard++ < 500) {
    const x = Math.round((zone.minX + rnd() * (zone.maxX - zone.minX)) * 10) / 10;
    const z = Math.round((zone.minZ + rnd() * (zone.maxZ - zone.minZ)) * 10) / 10;
    if (avoid(x, z)) continue;
    // espacés d'au moins 7 m les uns des autres
    if (out.some((s) => dist2(s.x, s.z, x, z) < 49)) continue;
    out.push({ id: out.length, kind, x, z });
    placed++;
  }
}

/** Emplacements de cueillette du village : fleurs et fruits dans le parc, champignons autour du camping. */
export const SPOTS: readonly Spot[] = (() => {
  const rnd = mulberry32(20261227);
  const out: Spot[] = [];
  const pond = (x: number, z: number) => dist2(x, z, POND.cx, POND.cz) < (POND.r + 5) ** 2;
  const campfire = (x: number, z: number) => dist2(x, z, CAMPFIRE.x, CAMPFIRE.z) < 12 ** 2;
  scatter(rnd, PARK, 9, 'flower', pond, out);
  scatter(rnd, PARK, 8, 'fruit', pond, out);
  scatter(rnd, CAMP, 9, 'mushroom', campfire, out);
  // emplacements ajoutés ensuite : les numéros des précédents ne changent pas
  scatter(rnd, PARK, 6, 'insect', pond, out);
  scatter(rnd, CAMP, 4, 'insect', campfire, out);
  scatter(rnd, DIG, 7, 'fossil', () => false, out);
  scatter(rnd, YARD, 5, 'egg', (x, z) => dist2(x, z, 76, 80) < 3.5 ** 2, out);
  scatter(rnd, COWS, 3, 'milk', () => false, out);
  scatter(rnd, CABBAGES, 4, 'cabbage', () => false, out);
  scatter(rnd, SUNFLOWERS, 4, 'sunflower', () => false, out);
  scatter(rnd, WHEAT, 4, 'wheat', () => false, out);
  return out;
})();

// ---------- cuisine ----------

export interface Recipe {
  id: string;
  /** plat obtenu */
  dish: string;
  /** ingrédients (identifiant d'objet → quantité) */
  needs: Readonly<Record<string, number>>;
}

export const RECIPES: readonly Recipe[] = [
  { id: 'brochette', dish: 'brochette', needs: { cepe: 1, girolle: 1 } },
  { id: 'compote', dish: 'compote', needs: { pomme: 3 } },
  { id: 'friture', dish: 'friture', needs: { gardon: 3 } },
  { id: 'omelette', dish: 'omelette', needs: { oeuf: 2 } },
  { id: 'soupe_chou', dish: 'soupe_chou', needs: { chou: 2, lait: 1 } },
  { id: 'galette', dish: 'galette', needs: { ble: 3, oeuf: 1 } },
  { id: 'bouquet_sauvage', dish: 'bouquet_sauvage', needs: { tulipe: 1, marguerite: 1, rose: 1 } },
];
