import * as T from 'three';
import { RoomKit } from './interiors';
import { mat, signTexture } from './kit';

/** Mobilier et accessoires réutilisables pour les intérieurs (repère local de la pièce : sol y = 0, porte côté +z). */

export const WOOD = 0x9b6a3c;
export const DARK_WOOD = 0x5a3b24;
export const glass = new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2 });
export const metal = mat(0xa5abb3, { metalness: 0.6, roughness: 0.4 });
export const screenMat = new T.MeshStandardMaterial({ color: 0x0b1b2b, emissive: 0x57c7ff, emissiveIntensity: 0.9 });

export type Shape = 'box' | 'bottle' | 'book' | 'round' | 'flat';
export interface Stock { colors: number[]; shape: Shape }

export const STOCKS: Record<string, Stock> = {
  bread: { colors: [0xd9a066, 0xc68a3e, 0xf2d29b, 0x8d5524], shape: 'round' },
  fruit: { colors: [0xe53935, 0xfb8c00, 0x7cb342, 0xfdd835], shape: 'round' },
  cans: { colors: [0xc0392b, 0x27ae60, 0xf1c40f, 0x2980b9], shape: 'box' },
  bottles: { colors: [0x2e7d32, 0x6d4c41, 0x1565c0, 0xc62828, 0xf9a825], shape: 'bottle' },
  flowers: { colors: [0xff5a7a, 0xffd23f, 0xb86bff, 0xff8a3c, 0xffffff], shape: 'round' },
  boxes: { colors: [0xf5f5f5, 0x2dd36f, 0xdfe9f2], shape: 'box' },
  books: { colors: [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22], shape: 'book' },
  parcels: { colors: [0xc9a36b, 0xb98a54, 0xd9b88a], shape: 'box' },
  records: { colors: [0x111111, 0xe63946, 0xffd23f, 0x2a9d8f], shape: 'book' },
  toys: { colors: [0xe63946, 0x3a86ff, 0xffbe0b, 0x8338ec, 0x06d6a0], shape: 'box' },
  meat: { colors: [0xb23a48, 0x8c2f39, 0xd66a6a], shape: 'round' },
  cheese: { colors: [0xf6c453, 0xd4a24c, 0xfff1c1], shape: 'round' },
  choc: { colors: [0x4a2511, 0xd4af37, 0x7b3f00, 0xf3d9b1], shape: 'box' },
  cones: { colors: [0xff70a6, 0xe9ff70, 0x8ecae6, 0xffd6e8], shape: 'round' },
  glasses: { colors: [0x222222, 0x8d5524, 0xd4af37, 0x1d4e89], shape: 'flat' },
  pets: { colors: [0xd9d9d9, 0x8d6e63, 0xffd166], shape: 'box' },
  gems: { colors: [0xe63946, 0x3a86ff, 0x06d6a0, 0xffd23f, 0x8338ec], shape: 'round' },
  tools: { colors: [0xe67e22, 0x7f8c8d, 0xf1c40f, 0xc0392b], shape: 'box' },
  tins: { colors: [0x6b8e23, 0x8b4513, 0xb8860b, 0x4682b4], shape: 'box' },
  vases: { colors: [0x4aa3a2, 0xc77c2e, 0x7b4fa6, 0xe0c097], shape: 'bottle' },
  perfumes: { colors: [0xf4a6c0, 0xcdb4db, 0xffd6a5, 0xa0e7e5], shape: 'bottle' },
  shoes: { colors: [0x6b4226, 0x111111, 0xb5651d, 0x8b0000], shape: 'flat' },
  soap: { colors: [0x4361ee, 0xf72585, 0x4cc9f0], shape: 'box' },
  fish: { colors: [0xc0d6e4, 0xf4a261, 0xe76f51], shape: 'flat' },
};

/** Un article (bouteille, livre, fruit…) posé en (x, y, z) dans le groupe `g`. */
export function stockItem(k: RoomKit, g: T.Object3D, shape: Shape, c: number, x: number, y: number, z: number) {
  switch (shape) {
    case 'bottle':
      k.cyl(0.07, 0.09, 0.26, c, x, y + 0.13, z, g, 8);
      k.cyl(0.03, 0.04, 0.1, c, x, y + 0.31, z, g, 6);
      break;
    case 'book': k.box(0.09, 0.34, 0.24, c, x, y + 0.17, z, g, false); break;
    case 'round': k.ball(0.14, c, x, y + 0.14, z, g, 8); break;
    case 'flat': k.box(0.42, 0.07, 0.28, c, x, y + 0.04, z, g, false); break;
    default: k.box(0.32, 0.28, 0.28, c, x, y + 0.14, z, g, false);
  }
}

const spacing = (s: Shape) => (s === 'book' ? 0.115 : s === 'bottle' ? 0.24 : s === 'round' ? 0.32 : 0.4);

/** Rayonnage contre un mur (le dos du meuble est du côté -z local ; `rot` l'oriente). */
export function shelfUnit(k: RoomKit, x: number, z: number, w: number, rot: number, stock: Stock, rows = 4) {
  const g = k.grp(x, z, rot);
  k.box(w, 2.3, 0.06, DARK_WOOD, 0, 1.15, -0.22, g);
  for (const sx of [-w / 2, w / 2]) k.box(0.06, 2.3, 0.5, DARK_WOOD, sx, 1.15, 0, g);
  for (let r = 0; r < rows; r++) {
    const y = 0.2 + r * 0.5;
    k.box(w, 0.05, 0.5, WOOD, 0, y, 0, g, false);
    const sp = spacing(stock.shape);
    const n = Math.max(1, Math.floor((w - 0.25) / sp));
    for (let i = 0; i < n; i++) stockItem(k, g, stock.shape, stock.colors[(i + r * 2) % stock.colors.length], -w / 2 + 0.2 + i * sp + (i % 2) * 0.01, y + 0.025, (i % 3) * 0.03);
  }
  k.solidAt(x, z, w, 0.5, rot);
  return g;
}

/** Comptoir de vente ; renvoie la position monde où le client se tient. `showcase` ajoute une vitrine réfrigérée pleine. */
export function counter(k: RoomKit, x: number, z: number, w: number, body: number, showcase?: Stock) {
  const g = k.grp(x, z);
  k.box(w, 1.05, 0.9, body, 0, 0.525, 0, g);
  k.box(w + 0.12, 0.07, 1.04, 0xf1ece0, 0, 1.085, 0, g);
  // caisse enregistreuse
  k.box(0.5, 0.2, 0.4, 0x2b2f38, -w / 2 + 0.6, 1.23, -0.1, g, false);
  k.box(0.4, 0.28, 0.04, screenMat, -w / 2 + 0.6, 1.45, -0.22, g, false);
  if (showcase) {
    const cw = w - 1.8;
    const cx = 0.6;
    k.box(cw, 0.04, 0.8, 0xe8eef2, cx, 1.14, 0, g, false);
    const pane = new T.Mesh(new T.BoxGeometry(cw, 0.42, 0.8), glass);
    pane.position.set(cx, 1.38, 0);
    g.add(pane);
    const sp = spacing(showcase.shape) * 1.4;
    for (let i = 0; i < Math.floor(cw / sp); i++) for (const dz of [-0.18, 0.18]) stockItem(k, g, showcase.shape, showcase.colors[(i + (dz > 0 ? 1 : 0)) % showcase.colors.length], -cw / 2 + cx + 0.2 + i * sp, 1.16, dz);
  }
  k.solidAt(x, z, w, 0.9, 0, 1.2);
  return k.world(x, 0, z + 1.1);
}

/** Table ronde de bistrot avec chaises. */
export function bistro(k: RoomKit, x: number, z: number, chairs = 4, cloth = 0xf4efe3, chairColor = 0x8a5a33) {
  const g = k.grp(x, z);
  k.cyl(0.6, 0.6, 0.06, cloth, 0, 0.78, 0, g, 16);
  k.cyl(0.06, 0.06, 0.78, DARK_WOOD, 0, 0.39, 0, g, 6);
  k.cyl(0.3, 0.3, 0.04, DARK_WOOD, 0, 0.02, 0, g, 10);
  for (let i = 0; i < chairs; i++) {
    const a = (i / chairs) * Math.PI * 2 + 0.4;
    const c = k.grp(Math.cos(a) * 1.0, Math.sin(a) * 1.0, -a + Math.PI / 2, 0, g);
    k.box(0.45, 0.06, 0.45, chairColor, 0, 0.46, 0, c, false);
    k.box(0.45, 0.5, 0.05, chairColor, 0, 0.73, -0.22, c, false);
    for (const sx of [-0.19, 0.19]) for (const sz of [-0.19, 0.19]) k.box(0.05, 0.44, 0.05, DARK_WOOD, sx, 0.22, sz, c, false);
  }
  k.solidAt(x, z, 1.5, 1.5, 0, 1);
  // une tasse / une assiette
  k.cyl(0.12, 0.1, 0.1, 0xffffff, 0.15, 0.86, 0.1, g, 8);
}

export function plant(k: RoomKit, x: number, z: number, scale = 1) {
  const g = k.grp(x, z);
  k.cyl(0.25 * scale, 0.19 * scale, 0.45 * scale, 0xb5651d, 0, 0.22 * scale, 0, g, 10);
  for (let i = 0; i < 4; i++) k.ball((0.3 - i * 0.03) * scale, 0x3f8f3a + i * 0x0a1000, Math.cos(i * 2) * 0.12 * scale, (0.62 + i * 0.18) * scale, Math.sin(i * 2) * 0.12 * scale, g, 7);
  k.solidAt(x, z, 0.5 * scale, 0.5 * scale, 0, 1);
}

export function rug(k: RoomKit, x: number, z: number, w: number, d: number, color: number, border = 0xf4efe3) {
  k.box(w, 0.02, d, border, x, 0.015, z, k.g, false);
  k.box(w - 0.3, 0.025, d - 0.3, color, x, 0.02, z, k.g, false);
}

/** Tableau abstrait encadré (sur le mur : rot = 0 face +z, π/2 face +x, -π/2 face -x, π face -z). */
export function art(k: RoomKit, x: number, y: number, z: number, rot: number, w = 1.2, h = 0.9, c1 = 0x3a86ff, c2 = 0xffbe0b) {
  const g = k.grp(x, z, rot, y);
  k.box(w + 0.1, h + 0.1, 0.05, 0x3a2a20, 0, 0, 0, g, false);
  k.box(w, h, 0.06, c1, 0, 0, 0.01, g, false);
  k.box(w * 0.5, h * 0.55, 0.07, c2, -w * 0.12, h * 0.08, 0.02, g, false);
  k.ball(h * 0.17, 0xe63946, w * 0.22, -h * 0.12, 0.05, g, 8);
}

export function sofa(k: RoomKit, x: number, z: number, rot = 0, color = 0x6c8ebf, w = 2.4) {
  const g = k.grp(x, z, rot);
  k.box(w, 0.42, 0.95, color, 0, 0.3, 0, g);
  k.box(w, 0.55, 0.22, color, 0, 0.75, -0.37, g);
  for (const sx of [-w / 2 + 0.1, w / 2 - 0.1]) k.box(0.2, 0.3, 0.95, color, sx, 0.62, 0, g);
  for (let i = 0; i < 2; i++) k.box(w / 2 - 0.2, 0.12, 0.8, 0xffffff, (i - 0.5) * (w / 2 - 0.15), 0.56, 0.05, g, false).material = mat(color + 0x151515);
  k.solidAt(x, z, w, 1, rot, 1);
}

export function tv(k: RoomKit, x: number, z: number, rot = 0, w = 1.4) {
  const g = k.grp(x, z, rot);
  k.box(w + 0.6, 0.55, 0.45, 0x5a3b24, 0, 0.28, 0, g);
  k.box(w, 0.8, 0.07, 0x111418, 0, 1.0, 0, g, false);
  k.box(w - 0.1, 0.7, 0.02, screenMat, 0, 1.0, 0.04, g, false);
  k.solidAt(x, z, w + 0.6, 0.5, rot, 1.4);
}

export function bookcase(k: RoomKit, x: number, z: number, w = 1.8, rot = 0) {
  shelfUnit(k, x, z, w, rot, STOCKS['books']);
}

export function bed(k: RoomKit, x: number, z: number, rot = 0, sheet = 0x6c8ebf, w = 1.5, len = 2.1) {
  const g = k.grp(x, z, rot);
  k.box(w, 0.35, len, 0x5a3b24, 0, 0.18, 0, g);
  k.box(w - 0.1, 0.22, len - 0.15, 0xf4efe3, 0, 0.46, 0.02, g, false);
  k.box(w - 0.08, 0.2, len * 0.6, sheet, 0, 0.55, 0.35, g, false);
  k.box(w, 0.9, 0.08, 0x5a3b24, 0, 0.7, -len / 2, g);
  for (const sx of [-0.36, 0.36]) k.box(0.55, 0.12, 0.38, 0xffffff, sx, 0.62, -len / 2 + 0.4, g, false);
  k.solidAt(x, z, w, len, rot, 1);
}

/** Meuble de cuisine droit (éviers, plaques…) le long d'un mur. */
export function kitchenRun(k: RoomKit, x: number, z: number, w: number, rot = 0, body = 0xf1ece0) {
  const g = k.grp(x, z, rot);
  k.box(w, 0.9, 0.65, body, 0, 0.45, 0, g);
  k.box(w + 0.04, 0.05, 0.7, 0x4a4f57, 0, 0.92, 0, g, false);
  for (let i = 0; i < Math.floor(w / 1.2); i++) k.box(1.1, 0.5, 0.35, body, -w / 2 + 0.7 + i * 1.2, 1.75, -0.15, g);
  k.box(0.6, 0.04, 0.45, 0xb8bec6, -w / 2 + 0.7, 0.96, 0.02, g, false);
  for (const sx of [0.2, 0.7]) k.cyl(0.14, 0.14, 0.02, 0x15171a, w / 2 - sx - 0.2, 0.95, 0, g, 10);
  k.solidAt(x, z, w, 0.7, rot, 2);
}

export function fridge(k: RoomKit, x: number, z: number, rot = 0) {
  const g = k.grp(x, z, rot);
  k.box(0.8, 1.9, 0.7, 0xe9ecef, 0, 0.95, 0, g);
  k.box(0.04, 0.4, 0.04, 0x888888, 0.3, 1.3, 0.37, g, false);
  k.solidAt(x, z, 0.8, 0.7, rot, 2);
}

export function desk(k: RoomKit, x: number, z: number, rot = 0, w = 1.4, d = 0.7, color = WOOD) {
  const g = k.grp(x, z, rot);
  k.box(w, 0.06, d, color, 0, 0.74, 0, g);
  for (const sx of [-w / 2 + 0.05, w / 2 - 0.05]) for (const sz of [-d / 2 + 0.05, d / 2 - 0.05]) k.box(0.06, 0.72, 0.06, DARK_WOOD, sx, 0.36, sz, g, false);
  k.solidAt(x, z, w, d, rot, 1);
  return g;
}

export function chair(k: RoomKit, x: number, z: number, rot = 0, color = 0x8a5a33) {
  const g = k.grp(x, z, rot);
  k.box(0.45, 0.06, 0.45, color, 0, 0.46, 0, g, false);
  k.box(0.45, 0.5, 0.05, color, 0, 0.73, -0.22, g, false);
  for (const sx of [-0.19, 0.19]) for (const sz of [-0.19, 0.19]) k.box(0.05, 0.44, 0.05, DARK_WOOD, sx, 0.22, sz, g, false);
  return g;
}

export function lampStand(k: RoomKit, x: number, z: number, color = 0xffe2a8) {
  const g = k.grp(x, z);
  k.cyl(0.02, 0.02, 1.5, 0x333333, 0, 0.75, 0, g, 6);
  k.cyl(0.18, 0.28, 0.3, color, 0, 1.55, 0, g, 10);
  k.cyl(0.2, 0.2, 0.03, 0x333333, 0, 0.02, 0, g, 10);
}

export function screenWall(k: RoomKit, text: string, x: number, y: number, z: number, rot = 0, w = 2.6, h = 0.7, bg = '#14304a', fg = '#ffffff') {
  const tex = signTexture(text, bg, fg, 512, Math.max(64, Math.round((512 * h) / w)));
  k.panel(w, h, tex, x, y, z, rot);
}
