import { Point2 } from '../core/colliders';

/**
 * Plan du village (1 unité = 1 mètre ; x = est, z = sud, donc le nord est vers -z).
 *
 *            N (-z)
 *             |   ┌──────── Place du marché (NE) : mairie, église, sapin, marché
 *   Parc/étang|   │
 *   (NO)      |   │
 *  W ─────────◎─────────── E        ◎ = rond-point avec fontaine
 *   Camping   |   │  Ferme (SE) : moulin, grange, animaux
 *   + boutiques   │
 *             S (+z)
 */
export const L = {
  ringInner: 8,
  ringOuter: 15,
  /** rayon de la trajectoire des voitures sur l'anneau */
  ringCar: 11.5,
  roadHalf: 5,
  laneOffset: 2.5,
  sidewalkOuter: 8.5,
  curb: 0.14,
  armStart: 13,
  armEnd: 420,
  corner: 27,
  crossS: 22,
  mapLimit: 418,
  /** début des nouveaux quartiers (faubourgs) le long des avenues */
  outerStart: 238,
  /** fin des faubourgs */
  outerEnd: 412,
  houseOffset: 17,
  houseStart: 34,
  houseStep: 22,
  houseEnd: 190,
};

export interface Arm {
  name: 'E' | 'N' | 'W' | 'S';
  /** direction sortante (x, z) */
  d: Point2;
  /** normale à droite quand on regarde vers l'extérieur */
  n: Point2;
  /** angle mathématique (nord en haut) */
  phi: number;
}

const mk = (name: Arm['name'], dx: number, dz: number, phi: number): Arm => ({
  name,
  d: { x: dx, z: dz },
  n: { x: -dz, z: dx },
  phi,
});

export const ARMS: Arm[] = [
  mk('E', 1, 0, 0),
  mk('N', 0, -1, Math.PI / 2),
  mk('W', -1, 0, Math.PI),
  mk('S', 0, 1, (3 * Math.PI) / 2),
];

/** Point à la distance `s` du centre le long du bras, décalé latéralement de `off` (positif = à droite en sortant). */
export const armPoint = (arm: Arm, s: number, off = 0): Point2 => ({
  x: arm.d.x * s + arm.n.x * off,
  z: arm.d.z * s + arm.n.z * off,
});

export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }

export const rect = (cx: number, cz: number, w: number, d: number): Rect => ({
  minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2,
});

export const inRect = (p: Point2, r: Rect, margin = 0) =>
  p.x > r.minX - margin && p.x < r.maxX + margin && p.z > r.minZ - margin && p.z < r.maxZ + margin;

/** Zones thématiques du village. */
export const ZONES = {
  plaza: { minX: 28, maxX: 104, minZ: -96, maxZ: -12 } as Rect,
  park: { minX: -126, maxX: -28, minZ: -108, maxZ: -12 } as Rect,
  farm: { minX: 28, maxX: 160, minZ: 12, maxZ: 120 } as Rect,
  camp: { minX: -150, maxX: -30, minZ: 60, maxZ: 150 } as Rect,
  /** rue commerçante au sud */
  shops: { minX: -26, maxX: 26, minZ: 30, maxZ: 96 } as Rect,
};

/** Rectangles à garder libres pour les arbres aléatoires. */
/**
 * Boulevard périphérique : relie le bout des quatre avenues (plus aucune route ne s'arrête net au bord du monde), et
 * l'allée des Tilleuls à l'ouest. Carré de côté 2 × `c`, chaussée de `half` m de part et d'autre de son axe.
 */
export const PERIMETER = { c: 414.5, half: 4.5 }; // de 410 à 419 : au-delà de la quincaillerie du bout de l’avenue est

/** Les quatre côtés du périphérique (chaussée, élargie de `margin`). */
export const perimeterRects = (margin = 0): Rect[] => {
  const { c, half } = PERIMETER;
  const o = c + half + margin, i = c - half - margin;
  return [
    { minX: -o, maxX: o, minZ: -o, maxZ: -i },
    { minX: -o, maxX: o, minZ: i, maxZ: o },
    { minX: -o, maxX: -i, minZ: -o, maxZ: o },
    { minX: i, maxX: o, minZ: -o, maxZ: o },
  ];
};

export const roadRects = (margin = 0): Rect[] => [...armRects(margin), ...perimeterRects(margin)];

const armRects = (margin = 0): Rect[] =>
  ARMS.map((a) => {
    const p0 = armPoint(a, 0), p1 = armPoint(a, L.armEnd);
    const half = L.sidewalkOuter + margin;
    return {
      minX: Math.min(p0.x, p1.x) - (a.d.x === 0 ? half : 0),
      maxX: Math.max(p0.x, p1.x) + (a.d.x === 0 ? half : 0),
      minZ: Math.min(p0.z, p1.z) - (a.d.z === 0 ? half : 0),
      maxZ: Math.max(p0.z, p1.z) + (a.d.z === 0 ? half : 0),
    };
  });

/**
 * Ouvertures dans la clôture des parcelles (entrées de parking…) : les clôtures et leurs collisions
 * sont interrompues entre `s0` et `s1` (distance au centre le long de l'avenue).
 */
export const FENCE_GAPS: { arm: Arm['name']; side: 1 | -1; s0: number; s1: number }[] = [
  { arm: 'S', side: 1, s0: 42, s1: 48 }, // entrée du parking public (entre la 1re et la 2e boutique)
];

/** Emplacements de façade réservés à de grands bâtiments (pas de maison standard ici). */
export const RESERVED: Rect[] = [
  { minX: -90, maxX: -44, minZ: 9, maxZ: 33 }, // cinéma (avenue ouest, côté sud)
  { minX: 164, maxX: 208, minZ: 9, maxZ: 36 }, // hôtel (avenue est, côté sud)
  { minX: 4, maxX: 27, minZ: -114, maxZ: -86 }, // caserne de pompiers (avenue nord, côté est)
  { minX: 132, maxX: 156, minZ: -34, maxZ: -5 }, // entrée du circuit (avenue est, côté nord)
];

/** Grands emplacements hors des rues. */
export const SITES = {
  circuit: { minX: 118, maxX: 232, minZ: -230, maxZ: -40 } as Rect,
  cathedral: { x: -75, z: -165 },
  observatory: { x: -172, z: -76 },
  station: { x: 70, z: 207 },
  railZ: 205,
  ferris: { x: 212, z: -46 },
};

/** Points d'intérêt affichés sur la minimap. */
export const POIS: { x: number; z: number; icon: string; name: string }[] = [];
