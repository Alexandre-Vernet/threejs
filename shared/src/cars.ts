/** Voitures des joueurs : couleur, places de parking par défaut, position. Partagé par le client et le serveur. */

/** Position d'une voiture : `h` = cap (avant de la voiture = (sin h, cos h)). */
export interface CarPose {
  x: number;
  z: number;
  h: number;
}

/** Voiture d'un joueur, vue des autres. */
export interface CarInfo extends CarPose {
  /** identifiant du propriétaire */
  id: number;
}

/** Couleurs de carrosserie : chaque joueur a la sienne, d'après son pseudo. */
export const CAR_COLORS: readonly number[] = [
  0xe63946, 0xf4a261, 0xffd23f, 0x2a9d8f, 0x4cc9f0, 0x3a86ff, 0x8338ec, 0xff70a6, 0x80ed99,
  0xffffff, 0x9aa7b0, 0xc77dff,
];

/** Couleur stable d'un pseudo. */
export function carColor(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return CAR_COLORS[(h >>> 0) % CAR_COLORS.length]!;
}

/** Parking public (au sud des boutiques) : 8 places de chaque côté de l'allée. */
const LOT = { cx: -46, cz: 52, w: 30 };

/** Places de parking attribuées aux voitures des joueurs (16 : autant que de joueurs). */
export const CAR_SLOTS: readonly CarPose[] = Array.from({ length: 16 }, (_, i) => {
  const row = i % 2 === 0 ? -1 : 1;
  const col = Math.floor(i / 2);
  return {
    x: LOT.cx - LOT.w / 2 + 3.7 + col * 3.4,
    z: LOT.cz + row * 6.6,
    // l'avant de la voiture pointe vers l'allée centrale
    h: row > 0 ? -Math.PI : 0,
  };
});

/** Première place libre parmi celles que `taken` désigne (indices), ou la première si tout est pris. */
export function freeCarSlot(taken: ReadonlySet<number>): number {
  for (let i = 0; i < CAR_SLOTS.length; i++) if (!taken.has(i)) return i;
  return 0;
}
