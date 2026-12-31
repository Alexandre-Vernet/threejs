import * as T from 'three';
import { box, mat, sphere } from './kit';
import {
  DARK,
  METAL,
  WHITE,
  WOOD,
  ball,
  bx,
  cached,
  cy,
  drawPainting,
  glow,
  legs,
  pot,
  wallPanel,
  type Builder,
} from './furniture-parts';

/**
 * Deuxième série de modèles : canapés, étagères de déco, plantes, luminaires, bougies, cadres et décoration murale.
 * Mêmes règles que `furniture-models.ts` : repère centré sur l'emprise, sol en y = 0, face vers +z ; les éléments
 * muraux ont le dos au mur (z = −profondeur/2) et les éléments de plafond se suspendent à la hauteur `h`.
 */

const shade = (rt: number, rb: number, hh: number, x: number, y: number, z: number, color = 0xffe7b0) => {
  const m = new T.Mesh(
    new T.CylinderGeometry(rt, rb, hh, 12, 1, true),
    new T.MeshStandardMaterial({ color, emissive: 0xffd27a, emissiveIntensity: 1.2, side: T.DoubleSide }),
  );
  m.position.set(x, y, z);
  return m;
};

const flame = (g: T.Group, x: number, y: number, z: number, s = 1) => {
  g.add(sphere(0.03 * s, glow(0xffb347, 2.6), x, y, z, 5));
};

/** Bougie : cire, flamme lumineuse. */
const candle = (g: T.Group, x: number, y: number, z: number, hh: number, r = 0.035, color = 0xfff1d0) => {
  cy(g, r, r, hh, color, x, y + hh / 2, z, 8);
  flame(g, x, y + hh + 0.035, z);
};

/** Couleur plus foncée / plus claire. */
const darker = (c: number, k = 0.78) => new T.Color(c).multiplyScalar(k).getHex();
const lighter = (c: number, k = 0.18) => new T.Color(c).lerp(new T.Color(0xffffff), k).getHex();

const GREENS = [0x2f8a3d, 0x3f9a4d, 0x4aa85a, 0x1f6b2a];

/** Feuille : sphère aplatie. */
const leaf = (g: T.Group, r: number, color: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 6) => {
  const m = sphere(r, mat(color), x, y, z, seg);
  m.scale.set(sx, sy, sz);
  g.add(m);
  return m;
};

/** Livres debout côte à côte sur une étagère. */
const books = (g: T.Group, x0: number, y: number, z: number, n: number, seed = 0) => {
  const cols = [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22, 0x16a085];
  let x = x0;
  for (let i = 0; i < n; i++) {
    const hh = 0.22 + ((i + seed) % 3) * 0.04, ww = 0.04 + ((i * 7 + seed) % 3) * 0.01;
    bx(g, ww, hh, 0.17, cols[(i + seed) % cols.length]!, x + ww / 2, y + hh / 2, z, false);
    x += ww + 0.005;
  }
  return x;
};

/** Petit vase avec une tige fleurie. */
const vase = (g: T.Group, x: number, y: number, z: number, color = 0x4aa3a2, bloom = 0xff5a7a) => {
  cy(g, 0.05, 0.07, 0.2, color, x, y + 0.1, z, 8);
  cy(g, 0.008, 0.008, 0.22, 0x3f9a4d, x, y + 0.3, z, 3);
  ball(g, 0.045, bloom, x, y + 0.43, z, 5);
};

const tintOr = (def: { tint?: number }, c: number) => def.tint ?? c;

/** Cadre rectangulaire avec une peinture (clé de dessin de `drawPainting`), centré en (x, y) sur le mur. */
const framed = (g: T.Group, d: number, w: number, h: number, x: number, y: number, kind: string, frame: number, key = kind) => {
  const z = -d / 2;
  bx(g, w + 0.08, h + 0.08, 0.04, frame, x, y, z + 0.035);
  const px = 160, py = Math.round((px * h) / w);
  const tex = cached(`framed:${key}:${px}x${py}`, px, py, (c, cw, ch) => drawPainting(c, cw, ch, kind));
  wallPanel(g, d, w, h, y, tex, x, 0, 0.065);
};

/** Silhouette de portrait (famille). */
const drawPortrait = (c: CanvasRenderingContext2D, w: number, h: number, bg: string, fg: string) => {
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.fillStyle = fg;
  c.beginPath();
  c.arc(w / 2, h * 0.4, w * 0.2, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(w / 2, h * 1.0, w * 0.38, h * 0.38, 0, Math.PI, 0);
  c.fill();
};

/** Tapis dessiné sur une texture (motifs) : fine épaisseur de base et plan texturé juste au-dessus. */
const texRug = (g: T.Group, w: number, d: number, key: string, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => {
  bx(g, w - 0.1, 0.03, d - 0.1, 0x3a2a20, 0, 0.015, 0, false);
  const tex = cached(`rug:${key}`, 256, Math.max(64, Math.round((256 * d) / w)), draw);
  const p = new T.Mesh(new T.PlaneGeometry(w - 0.2, d - 0.2), new T.MeshStandardMaterial({ map: tex, roughness: 1 }));
  p.rotation.x = -Math.PI / 2;
  p.position.y = 0.034;
  g.add(p);
};

export const EXTRA_BUILDERS: Record<string, Builder> = {
  // ---------- canapés et fauteuils ----------
  sofacorner: (g, w, d, def) => {
    const c = tintOr(def, 0x8a96a8), dark = darker(c), light = lighter(c);
    const back = -d / 2 + 0.5;
    bx(g, w - 0.1, 0.4, 1.0, c, 0, 0.3, back);
    bx(g, 1.0, 0.4, d - 1.05, c, w / 2 - 0.55, 0.3, -d / 2 + 1 + (d - 1.05) / 2);
    bx(g, w - 0.1, 0.55, 0.22, c, 0, 0.75, -d / 2 + 0.16);
    // dossier de côté : commence là où finit celui du fond (deux boîtes qui se chevauchent auraient des faces
    // confondues, qui clignotent)
    const sideZ0 = -d / 2 + 0.27, sideZ1 = d / 2 - 0.84;
    bx(g, 0.22, 0.55, sideZ1 - sideZ0, c, w / 2 - 0.16, 0.75, (sideZ0 + sideZ1) / 2);
    // accoudoir : un peu plus large que l'assise, pour ne partager aucune face avec elle
    bx(g, 0.24, 0.5, 1.04, dark, -w / 2 + 0.14, 0.5, back);
    bx(g, w - 1.7, 0.14, 0.8, light, -0.35, 0.57, back + 0.05);
    bx(g, 0.78, 0.14, d - 1.4, light, w / 2 - 0.55, 0.57, 0.2 + 0.1);
    for (const x of [-w / 2 + 0.3, w / 2 - 0.4]) bx(g, 0.3, 0.3, 0.1, lighter(c, 0.4), x, 0.78, back + 0.25).rotation.z = 0.25;
    // trois pieds : le quatrième coin (devant à gauche) est le vide de l'angle, il ne porterait rien
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1]] as const) bx(g, 0.06, 0.1, 0.06, DARK, sx * (w / 2 - 0.15), 0.05, sz * (d / 2 - 0.15));
  },
  chesterfield: (g, w, d, def) => {
    const c = tintOr(def, 0x7b2d26), dark = darker(c, 0.7);
    bx(g, w - 0.4, 0.38, d - 0.1, c, 0, 0.32, 0);
    bx(g, w - 0.4, 0.62, 0.24, c, 0, 0.78, -d / 2 + 0.17);
    bx(g, w - 0.5, 0.14, d - 0.4, lighter(c, 0.1), 0, 0.58, 0.08);
    // accoudoirs roulés
    for (const sx of [-1, 1]) {
      bx(g, 0.24, 0.5, d - 0.1, c, sx * (w / 2 - 0.2), 0.46, 0);
      const roll = cy(g, 0.15, 0.15, d - 0.1, c, sx * (w / 2 - 0.2), 0.74, 0, 10);
      roll.rotation.x = Math.PI / 2;
    }
    // dossier capitonné : boutons en quinconce
    for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) ball(g, 0.018, dark, -w / 2 + 0.55 + i * ((w - 1.1) / 6) + (r % 2) * 0.1, 0.74 + r * 0.17, -d / 2 + 0.3, 4);
    legs(g, w - 0.3, d - 0.1, 0.1, 0x2a1a10, 0.035);
  },
  daybed: (g, w, d, def) => {
    const c = tintOr(def, 0xc9a0a0);
    bx(g, w - 0.1, 0.34, d - 0.1, WOOD, 0, 0.3, 0);
    bx(g, w - 0.2, 0.16, d - 0.2, c, 0, 0.55, 0);
    bx(g, w - 0.1, 0.5, 0.12, darker(c, 0.85), 0, 0.82, -d / 2 + 0.1);
    bx(g, 0.12, 0.4, d - 0.1, darker(c, 0.85), -w / 2 + 0.1, 0.75, 0);
    const bolster = cy(g, 0.11, 0.11, d - 0.3, lighter(c, 0.35), -w / 2 + 0.35, 0.74, 0, 10);
    bolster.rotation.x = Math.PI / 2;
    legs(g, w - 0.1, d - 0.1, 0.14, DARK, 0.035);
  },
  eggchair: (g, _w, _d, def) => {
    const c = tintOr(def, 0xe8e0cc);
    cy(g, 0.28, 0.3, 0.05, 0x2a2e36, 0, 0.03, 0, 14);
    cy(g, 0.03, 0.03, 0.3, METAL, 0, 0.2, 0, 6);
    const shell = new T.Mesh(
      new T.SphereGeometry(0.5, 18, 12, Math.PI * 0.25, Math.PI * 1.5, 0, Math.PI * 0.86),
      new T.MeshStandardMaterial({ color: c, roughness: 0.85, side: T.DoubleSide }),
    );
    shell.position.y = 0.88;
    shell.scale.set(0.95, 1.1, 0.95);
    shell.rotation.y = Math.PI / 2;
    g.add(shell);
    cy(g, 0.3, 0.3, 0.14, darker(c, 0.6), 0, 0.58, 0.04, 14);
  },

  // ---------- étagères de déco ----------
  decoshelf: (g, _w, _d, def) => {
    const c = tintOr(def, 0x8a5e35);
    const z = -0.18;
    for (const sx of [-1, 1]) bx(g, 0.05, 1.9, 0.36, c, sx * 0.43, 0.95, z);
    bx(g, 0.9, 0.04, 0.36, c, 0, 1.9, z);
    bx(g, 0.86, 1.8, 0.02, darker(c, 0.8), 0, 0.95, z - 0.17, false);
    for (const y of [0.05, 0.5, 0.95, 1.4]) bx(g, 0.86, 0.04, 0.34, c, 0, y, z, false);
    // bibelots : livres, vase, plante, cadre, bougie
    books(g, -0.38, 0.07, z, 5);
    vase(g, 0.25, 0.52, z);
    ball(g, 0.1, 0x3f9a4d, -0.2, 0.62, z, 6);
    cy(g, 0.06, 0.05, 0.1, 0xb5651d, -0.2, 0.55, z, 8);
    bx(g, 0.22, 0.28, 0.02, 0xd4af37, 0.15, 1.1, z - 0.1).rotation.y = 0.2;
    bx(g, 0.18, 0.22, 0.01, 0x7ab8e0, 0.15, 1.1, z - 0.085, false).rotation.y = 0.2;
    cy(g, 0.1, 0.1, 0.12, 0x4a82c0, -0.2, 1.01, z, 10);
    candle(g, 0.3, 0.97, z, 0.1);
    books(g, -0.3, 1.42, z, 4, 2);
    ball(g, 0.1, 0xe8dcc0, 0.2, 1.52, z, 8);
    cy(g, 0.08, 0.1, 0.14, 0xc0392b, 0.3, 1.47, z, 8);
  },
  cubeshelf: (g, w, d, def) => {
    const c = tintOr(def, 0xf1ece0);
    const cols = 4, rows = 3, cw = (w - 0.1) / cols, ch = 0.46;
    const z = -d / 2 + 0.17;
    bx(g, w - 0.1, 0.04, 0.34, c, 0, 0.04, z);
    for (let i = 0; i <= cols; i++) bx(g, 0.03, rows * ch, 0.34, c, -(w - 0.1) / 2 + i * cw, (rows * ch) / 2 + 0.06, z);
    for (let r = 0; r <= rows; r++) bx(g, w - 0.1, 0.03, 0.34, c, 0, 0.06 + r * ch, z);
    bx(g, w - 0.1, rows * ch, 0.01, darker(c, 0.9), 0, (rows * ch) / 2 + 0.06, z - 0.16, false);
    const baskets = [0xb08968, 0x8d6e63, 0xd9b88a];
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < cols; i++) {
        const x = -(w - 0.1) / 2 + (i + 0.5) * cw, y = 0.075 + r * ch;
        const k = (i + r * 2) % 4;
        if (k === 0) bx(g, cw - 0.12, 0.26, 0.26, baskets[(i + r) % 3]!, x, y + 0.14, z);
        else if (k === 1) books(g, x - cw / 2 + 0.08, y, z, 4, i + r);
        else if (k === 2) {
          cy(g, 0.07, 0.055, 0.12, 0xb5651d, x, y + 0.06, z, 8);
          ball(g, 0.1, GREENS[(i + r) % 4]!, x, y + 0.2, z, 6);
        }
      }
  },
  laddershelf: (g, _w, _d, def) => {
    const c = tintOr(def, 0xc9a77a);
    for (const sx of [-1, 1]) {
      const post = bx(g, 0.05, 1.95, 0.05, c, sx * 0.4, 0.97, -0.05);
      post.rotation.x = -0.2;
    }
    const depths = [0.46, 0.38, 0.3, 0.22];
    depths.forEach((dp, i) => {
      const y = 0.3 + i * 0.45;
      bx(g, 0.86, 0.035, dp, c, 0, y, -0.34 + dp / 2 + i * 0.07);
    });
    const z = (i: number) => -0.34 + depths[i]! / 2 + i * 0.07;
    books(g, -0.36, 0.32, z(0), 5, 1);
    vase(g, 0.28, 0.32, z(0), 0xe0c097, 0xffd23f);
    ball(g, 0.11, 0x3f9a4d, -0.25, 0.8, z(1), 6);
    cy(g, 0.07, 0.055, 0.1, 0xb5651d, -0.25, 0.73, z(1), 8);
    bx(g, 0.28, 0.2, 0.18, 0xb08968, 0.2, 0.83, z(1));
    candle(g, -0.2, 1.22, z(2), 0.1);
    cy(g, 0.09, 0.09, 0.12, 0x4a82c0, 0.2, 1.29, z(2), 10);
    ball(g, 0.09, 0xc07bff, 0.1, 1.74, z(3), 6);
    books(g, -0.3, 1.67, z(3), 3, 3);
  },
  lowshelf: (g, w, d, def) => {
    const c = tintOr(def, 0xa87a4a);
    bx(g, w - 0.1, 0.72, d - 0.1, c, 0, 0.48, 0);
    bx(g, w - 0.04, 0.04, d - 0.04, darker(c, 0.7), 0, 0.86, 0);
    for (let i = -1; i <= 1; i++) {
      bx(g, w / 3 - 0.14, 0.5, 0.02, darker(c, 0.85), i * (w / 3), 0.5, d / 2 - 0.04);
      ball(g, 0.025, 0xd4af37, i * (w / 3) + 0.12, 0.5, d / 2 - 0.02, 6);
    }
    legs(g, w - 0.1, d - 0.1, 0.12, DARK, 0.035);
    // sur le dessus : livres, vase, lampe, cadre, bol
    books(g, -w / 2 + 0.2, 0.88, 0, 5, 1);
    vase(g, -0.35, 0.88, 0.05, 0x4aa3a2, 0xffffff);
    bx(g, 0.34, 0.26, 0.025, 0x7a5230, 0.1, 1.02, -0.05).rotation.y = -0.15;
    bx(g, 0.28, 0.2, 0.01, 0xe8b88a, 0.1, 1.02, -0.035, false).rotation.y = -0.15;
    cy(g, 0.1, 0.06, 0.07, 0xd9b88a, 0.6, 0.92, 0.02, 10);
    cy(g, 0.03, 0.06, 0.2, 0xd4af37, w / 2 - 0.3, 0.98, 0, 8);
    g.add(shade(0.09, 0.14, 0.18, w / 2 - 0.3, 1.2, 0));
    g.add(sphere(0.04, glow(0xfff1c9, 2.2), w / 2 - 0.3, 1.17, 0, 6));
  },

  // ---------- plantes au sol ----------
  rubberplant: (g) => {
    pot(g, 0xe8e0cc, 0.22, 0.32);
    cy(g, 0.03, 0.04, 0.9, 0x5a3b24, 0, 0.75, 0, 6);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, y = 0.7 + (i / 9) * 0.75, r = 0.12 + (1 - i / 9) * 0.1;
      leaf(g, 0.16, 0x23512a, Math.cos(a) * r, y, Math.sin(a) * r, 1.3, 0.5, 0.9, 7);
    }
  },
  snakeplant: (g) => {
    pot(g, 0x7a828c, 0.2, 0.3);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.1, hh = 0.55 + (i % 4) * 0.2;
      const b = bx(g, 0.07, hh, 0.02, i % 2 ? 0x2f6b3a : 0x3f8a4a, Math.cos(a) * 0.08, 0.3 + hh / 2, Math.sin(a) * 0.08, false);
      b.rotation.set(Math.sin(a) * 0.15, a, Math.cos(a) * 0.15);
      bx(g, 0.012, hh * 0.9, 0.025, 0xe9d36a, Math.cos(a) * 0.08 + 0.033, 0.3 + hh / 2, Math.sin(a) * 0.08, false).rotation.copy(b.rotation);
    }
  },
  aloe: (g) => {
    pot(g, 0xc9763d, 0.2, 0.26);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spike = new T.Mesh(new T.ConeGeometry(0.05, 0.5, 5), mat(i % 2 ? 0x5aa05a : 0x6bb36b));
      spike.position.set(Math.cos(a) * 0.1, 0.5, Math.sin(a) * 0.1);
      spike.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      g.add(spike);
    }
  },
  succulents: (g, w, d) => {
    bx(g, 0.5, 0.14, 0.34, 0xe8e0cc, 0, 0.07, 0);
    bx(g, 0.44, 0.03, 0.28, 0x4a3320, 0, 0.14, 0, false);
    const cols = [0x6bb36b, 0x8fc98f, 0x4f9a7a, 0xb08ab0, 0x7bbf6a];
    for (let i = 0; i < 6; i++) {
      const x = -0.17 + (i % 3) * 0.17, z = i < 3 ? -0.07 : 0.08;
      leaf(g, 0.075, cols[i % cols.length]!, x, 0.2, z, 1, 0.65, 1, 7);
      leaf(g, 0.045, lighter(cols[i % cols.length]!, 0.3), x, 0.24, z, 1, 0.7, 1, 6);
    }
    void w;
    void d;
  },
  pampas: (g) => {
    cy(g, 0.14, 0.1, 0.55, 0xe8e0cc, 0, 0.28, 0, 12);
    cy(g, 0.15, 0.15, 0.03, 0xd4af37, 0, 0.56, 0, 12);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, tilt = 0.08 + (i % 5) * 0.06, hh = 0.9 + (i % 4) * 0.12;
      const stem = cy(g, 0.008, 0.008, hh, 0xcdb68a, Math.cos(a) * tilt * hh * 0.5, 0.56 + hh / 2, Math.sin(a) * tilt * hh * 0.5, 3);
      stem.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
      leaf(g, 0.06, i % 3 ? 0xf0e2c0 : 0xe6cfa0, Math.cos(a) * tilt * hh, 0.56 + hh, Math.sin(a) * tilt * hh, 0.8, 3.6, 0.8, 6);
    }
  },
  olive: (g) => {
    pot(g, 0xb5651d, 0.26, 0.4);
    const trunk = cy(g, 0.05, 0.08, 0.9, 0x6b5a45, 0, 0.8, 0, 6);
    trunk.rotation.z = 0.08;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.3, y = 1.2 + (i % 4) * 0.16;
      leaf(g, 0.22, i % 2 ? 0x7d9a6a : 0x6a8a5c, Math.cos(a) * 0.22, y, Math.sin(a) * 0.22, 1, 0.8, 1, 7);
    }
    leaf(g, 0.24, 0x7d9a6a, 0, 1.6, 0, 1, 0.9, 1, 7);
  },
  fiddle: (g) => {
    pot(g, 0xd8c3a5, 0.25, 0.36);
    cy(g, 0.035, 0.05, 1.3, 0x6b5a45, 0, 1.0, 0, 6);
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4, y = 0.8 + (i / 10) * 1.0;
      const l = leaf(g, 0.14, 0x2f7a3a, Math.cos(a) * 0.17, y, Math.sin(a) * 0.17, 0.8, 1.4, 0.35, 6);
      l.rotation.y = -a;
      l.rotation.z = 0.3;
    }
  },
  lavender: (g) => {
    pot(g, 0xc9763d, 0.2, 0.28);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, r = 0.03 + (i % 5) * 0.03, hh = 0.45 + (i % 4) * 0.08;
      cy(g, 0.006, 0.006, hh, 0x6a8f5a, Math.cos(a) * r, 0.28 + hh / 2, Math.sin(a) * r, 3);
      cy(g, 0.022, 0.012, 0.13, i % 2 ? 0x9b7fd1 : 0x7f5fc0, Math.cos(a) * r, 0.28 + hh + 0.05, Math.sin(a) * r, 5);
    }
  },
  topiary: (g) => {
    pot(g, 0x2a2e36, 0.22, 0.34);
    cy(g, 0.025, 0.03, 0.5, 0x6b5a45, 0, 0.55, 0, 6);
    ball(g, 0.27, 0x2f7a3a, 0, 1.0, 0, 10);
    ball(g, 0.17, 0x3f8a4a, 0, 1.38, 0, 9);
  },
  hydrangea: (g) => {
    pot(g, 0xe8e0cc, 0.23, 0.32);
    for (let i = 0; i < 6; i++) leaf(g, 0.14, 0x2f7a3a, Math.cos(i * 2.2) * 0.17, 0.5 + (i % 3) * 0.1, Math.sin(i * 2.2) * 0.17, 1.3, 0.5, 1, 6);
    const cols = [0x6a8fe0, 0x8aa8f0, 0xb08ad0];
    for (let i = 0; i < 4; i++) ball(g, 0.15, cols[i % 3]!, Math.cos(i * 1.6) * 0.14, 0.82 + (i % 2) * 0.1, Math.sin(i * 1.6) * 0.14, 8);
    ball(g, 0.16, 0x8aa8f0, 0, 0.98, 0, 8);
  },
  rosebush: (g) => {
    pot(g, 0xb5651d, 0.22, 0.32);
    for (let i = 0; i < 6; i++) leaf(g, 0.13, 0x2f7a3a, Math.cos(i * 2.2) * 0.14, 0.5 + (i % 3) * 0.12, Math.sin(i * 2.2) * 0.14, 1.2, 0.8, 1, 6);
    const cols = [0xe63950, 0xff7a90, 0xffd0d8];
    for (let i = 0; i < 7; i++) ball(g, 0.055, cols[i % 3]!, Math.cos(i * 1.9) * 0.16, 0.58 + (i % 4) * 0.13, Math.sin(i * 1.9) * 0.16, 6);
  },
  plantstand: (g) => {
    bx(g, 0.46, 0.04, 0.46, WOOD, 0, 0.6, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = bx(g, 0.035, 0.6, 0.035, DARK, sx * 0.17, 0.3, sz * 0.17);
      leg.rotation.set(sz * 0.08, 0, -sx * 0.08);
    }
    bx(g, 0.34, 0.025, 0.34, DARK, 0, 0.25, 0);
    cy(g, 0.15, 0.11, 0.2, 0xe8e0cc, 0, 0.72, 0, 10);
    for (let i = 0; i < 6; i++) leaf(g, 0.1, GREENS[i % 4]!, Math.cos(i * 1.1) * 0.12, 0.88 + (i % 2) * 0.06, Math.sin(i * 1.1) * 0.12, 1.2, 0.8, 1, 6);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + 0.5;
      cy(g, 0.012, 0.012, 0.4 + (i % 2) * 0.1, 0x3f9a4d, Math.cos(a) * 0.17, 0.52, Math.sin(a) * 0.17, 3);
      ball(g, 0.05, 0x4aa85a, Math.cos(a) * 0.18, 0.32 - (i % 2) * 0.05, Math.sin(a) * 0.18, 5);
    }
  },

  // ---------- plantes murales et suspendues ----------
  wallpots: (g, w, d) => {
    const z = -d / 2;
    bx(g, w - 0.2, 0.06, 0.1, WOOD, 0, 1.7, z + 0.07);
    for (let i = 0; i < 3; i++) {
      const x = -w / 2 + 0.4 + i * ((w - 0.8) / 2);
      cy(g, 0.1, 0.07, 0.16, [0xe8e0cc, 0xc9763d, 0x7a828c][i]!, x, 1.58, z + 0.2, 10);
      for (let k = 0; k < 4; k++) leaf(g, 0.07, GREENS[(i + k) % 4]!, x + (k - 1.5) * 0.06, 1.72 + (k % 2) * 0.04, z + 0.2, 1, 1.2, 1, 6);
      cy(g, 0.012, 0.012, 0.25 + i * 0.05, 0x3f9a4d, x + 0.06, 1.45 - i * 0.02, z + 0.24, 3);
    }
  },
  wallivy: (g, w, d) => {
    const z = -d / 2;
    // treillis de bois, couvert de lierre
    for (let i = 0; i < 5; i++) bx(g, 0.025, 1.5, 0.03, 0x6e4a2e, -w / 2 + 0.25 + i * ((w - 0.5) / 4), 1.55, z + 0.05, false);
    for (let j = 0; j < 4; j++) bx(g, w - 0.4, 0.025, 0.03, 0x6e4a2e, 0, 0.95 + j * 0.45, z + 0.06, false);
    for (let i = 0; i < 34; i++) {
      const x = -w / 2 + 0.2 + ((i * 37) % 100) / 100 * (w - 0.4);
      const y = 0.85 + ((i * 53) % 100) / 100 * 1.45;
      leaf(g, 0.09 + (i % 3) * 0.02, GREENS[i % 4]!, x, y, z + 0.1 + (i % 2) * 0.02, 1, 1, 0.45, 5);
    }
  },
  macrame: (g, _w, d) => {
    const z = -d / 2;
    cy(g, 0.015, 0.015, 0.5, 0x6b4a2a, 0, 2.15, z + 0.12, 5).rotation.z = Math.PI / 2;
    for (const sx of [-0.12, 0, 0.12]) cy(g, 0.006, 0.006, 0.5, 0xeadfc8, sx, 1.9, z + 0.2, 3);
    cy(g, 0.11, 0.08, 0.16, 0xc9763d, 0, 1.55, z + 0.22, 10);
    for (let i = 0; i < 6; i++) leaf(g, 0.09, GREENS[i % 4]!, Math.cos(i * 1.1) * 0.13, 1.68 + (i % 2) * 0.05, z + 0.22 + Math.sin(i * 1.1) * 0.08, 1.2, 0.9, 1, 6);
    for (let i = 0; i < 3; i++) cy(g, 0.012, 0.012, 0.3 + i * 0.1, 0x3f9a4d, (i - 1) * 0.1, 1.35 - i * 0.04, z + 0.3, 3);
  },
  plantshelf: (g, w, d) => {
    const z = -d / 2;
    bx(g, w - 0.2, 0.05, 0.22, 0x8a5e35, 0, 1.6, z + 0.12);
    for (const sx of [-1, 1]) bx(g, 0.03, 0.2, 0.16, DARK, sx * (w / 2 - 0.3), 1.5, z + 0.1);
    for (let i = 0; i < 3; i++) {
      const x = -w / 2 + 0.4 + i * ((w - 0.8) / 2);
      cy(g, 0.075, 0.055, 0.1, [0xc9763d, 0xe8e0cc, 0x4a82c0][i]!, x, 1.68, z + 0.14, 8);
      for (let k = 0; k < 3; k++) leaf(g, 0.065, GREENS[(i + k) % 4]!, x + (k - 1) * 0.05, 1.78 + (k % 2) * 0.04, z + 0.14, 1, 1.2, 1, 5);
      if (i !== 1) cy(g, 0.01, 0.01, 0.3, 0x3f9a4d, x + 0.04, 1.5, z + 0.17, 3);
    }
  },
  hangingivy: (g, _w, _d, _def, h) => {
    for (const a of [0, 2.1, 4.2]) cy(g, 0.008, 0.008, 0.8, 0x7a5a3a, Math.cos(a) * 0.12, h - 0.4, Math.sin(a) * 0.12, 3);
    cy(g, 0.17, 0.11, 0.18, 0xe8e0cc, 0, h - 0.88, 0, 10);
    ball(g, 0.2, 0x2f8a3d, 0, h - 0.8, 0, 7);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, len = 0.3 + (i % 4) * 0.1;
      cy(g, 0.012, 0.012, len, 0x3f9a4d, Math.cos(a) * 0.19, h - 0.95 - len / 2, Math.sin(a) * 0.19, 3);
      for (let k = 0; k < 4; k++) leaf(g, 0.05, GREENS[(i + k) % 4]!, Math.cos(a) * 0.2, h - 1.0 - (k * len) / 4, Math.sin(a) * 0.2, 1, 1, 0.5, 5);
    }
  },
  hangingtrio: (g, w, _d, _def, h) => {
    cy(g, 0.012, 0.012, w - 0.3, 0x222222, 0, h - 0.04, 0, 4).rotation.z = Math.PI / 2;
    [-0.6, 0, 0.6].forEach((x, i) => {
      const len = 0.5 + i * 0.25;
      cy(g, 0.006, 0.006, len, 0x7a5a3a, x, h - 0.04 - len / 2, 0, 3);
      cy(g, 0.11, 0.08, 0.14, [0xc9763d, 0xe8e0cc, 0x7a828c][i]!, x, h - 0.08 - len, 0, 10);
      for (let k = 0; k < 5; k++) leaf(g, 0.07, GREENS[(i + k) % 4]!, x + Math.cos(k * 1.3) * 0.08, h - 0.02 - len + (k % 2) * 0.04, Math.sin(k * 1.3) * 0.08, 1, 1.2, 1, 5);
      for (let k = 0; k < 3; k++) cy(g, 0.01, 0.01, 0.3, 0x3f9a4d, x + (k - 1) * 0.08, h - 0.2 - len, (k - 1) * 0.05, 3);
    });
  },

  // ---------- bougies ----------
  candletray: (g) => {
    bx(g, 0.5, 0.03, 0.36, 0xd4af37, 0, 0.5, 0);
    cy(g, 0.03, 0.05, 0.5, 0x6b4a2a, 0, 0.25, 0, 8);
    cy(g, 0.17, 0.17, 0.03, 0x6b4a2a, 0, 0.02, 0, 12);
    [[-0.17, -0.07, 0.18, 0x3a6ea5], [-0.04, 0.06, 0.28, 0xfff1d0], [0.1, -0.06, 0.12, 0xd98ca6], [0.18, 0.08, 0.22, 0xfff1d0], [0.0, -0.1, 0.1, 0xe9a23b]].forEach(([x, z, hh, c]) => candle(g, x!, 0.515, z!, hh!, 0.035, c));
  },
  floorcandles: (g) => {
    [[-0.18, -0.1, 0.8, 0.13], [0.15, -0.12, 0.55, 0.1], [0.0, 0.14, 0.35, 0.09]].forEach(([x, z, hh, r]) => {
      cy(g, r!, r!, hh!, 0xcfe8f5, x!, hh! / 2, z!, 14).material = new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.35, roughness: 0.1 });
      candle(g, x!, 0.02, z!, hh! * 0.85, r! * 0.6);
    });
  },
  candlejars: (g) => {
    const cols = [0x9a6b3c, 0x4a6a8a, 0x7a9a6a, 0xb04a5a, 0xd8c3a5];
    [[-0.17, -0.1], [0.1, -0.15], [0.18, 0.08], [-0.08, 0.12], [-0.22, 0.2]].forEach(([x, z], i) => {
      cy(g, 0.06, 0.055, 0.11, cols[i]!, x!, 0.055, z!, 10);
      flame(g, x!, 0.14, z!, 0.9);
    });
  },
  pillarcandle: (g) => {
    cy(g, 0.22, 0.22, 0.03, 0xd4af37, 0, 0.015, 0, 14);
    cy(g, 0.12, 0.13, 0.9, 0xf4ead0, 0, 0.48, 0, 14);
    cy(g, 0.04, 0.04, 0.06, 0xf4ead0, 0.1, 0.88, 0.06, 6);
    flame(g, 0, 0.97, 0, 1.6);
    cy(g, 0.01, 0.01, 0.05, 0x222222, 0, 0.94, 0, 3);
  },
  wallcandle: (g, _w, d) => {
    const z = -d / 2;
    bx(g, 0.1, 0.22, 0.03, 0x2a2e36, 0, 1.78, z + 0.03);
    bx(g, 0.04, 0.04, 0.2, 0x2a2e36, 0, 1.72, z + 0.12);
    cy(g, 0.075, 0.06, 0.03, 0x2a2e36, 0, 1.7, z + 0.2, 10);
    candle(g, 0, 1.71, z + 0.2, 0.25, 0.04);
    bx(g, 0.1, 0.05, 0.1, 0x2a2e36, 0, 1.86, z + 0.06);
  },
  candleshelf: (g, w, d) => {
    const z = -d / 2;
    bx(g, w - 0.2, 0.05, 0.2, 0x5a3b24, 0, 1.55, z + 0.11);
    for (const sx of [-1, 1]) bx(g, 0.03, 0.18, 0.14, 0x2a2e36, sx * (w / 2 - 0.3), 1.45, z + 0.09);
    [[-0.6, 0.22], [-0.3, 0.12], [0.0, 0.3], [0.3, 0.16], [0.6, 0.24]].forEach(([x, hh], i) => {
      cy(g, 0.06, 0.06, 0.02, 0xd4af37, x!, 1.585, z + 0.12, 10);
      candle(g, x!, 1.6, z + 0.12, hh!, 0.035, i % 2 ? 0xfff1d0 : 0xe9d8b0);
    });
  },
  candlechandelier: (g, _w, _d, _def, h) => {
    cy(g, 0.012, 0.012, 0.7, 0x2a2e36, 0, h - 0.35, 0, 4);
    const ring = new T.Mesh(new T.TorusGeometry(0.36, 0.022, 6, 22), mat(0x2a2e36));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = h - 0.8;
    g.add(ring);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      cy(g, 0.05, 0.04, 0.025, 0x2a2e36, Math.cos(a) * 0.36, h - 0.78, Math.sin(a) * 0.36, 8);
      candle(g, Math.cos(a) * 0.36, h - 0.765, Math.sin(a) * 0.36, 0.14, 0.03);
    }
    cy(g, 0.03, 0.03, 0.2, 0x2a2e36, 0, h - 0.9, 0, 6);
    ball(g, 0.045, 0x2a2e36, 0, h - 1.02, 0, 6);
  },

  // ---------- luminaires muraux ----------
  sconcebrass: (g, _w, d) => {
    const z = -d / 2, br = 0xd4af37;
    bx(g, 0.1, 0.4, 0.03, br, 0, 1.98, z + 0.03);
    for (const sx of [-1, 1]) {
      cy(g, 0.012, 0.012, 0.22, br, sx * 0.1, 1.98, z + 0.12, 5).rotation.z = Math.PI / 2;
      g.add(shade(0.05, 0.08, 0.12, sx * 0.2, 2.06, z + 0.12));
      g.add(sphere(0.03, glow(0xfff1c9, 2.2), sx * 0.2, 2.04, z + 0.12, 5));
    }
    ball(g, 0.04, br, 0, 1.78, z + 0.06, 6);
  },
  sconceglobe: (g, _w, d) => {
    const z = -d / 2;
    bx(g, 0.18, 0.18, 0.03, 0x2a2e36, 0, 1.95, z + 0.03);
    cy(g, 0.04, 0.04, 0.1, 0x2a2e36, 0, 1.95, z + 0.1, 8).rotation.x = Math.PI / 2;
    g.add(sphere(0.14, new T.MeshStandardMaterial({ color: 0xfff7e6, emissive: 0xffe6b0, emissiveIntensity: 1.1, roughness: 0.6 }), 0, 1.95, z + 0.24, 12));
  },
  walllantern: (g, _w, d) => {
    const z = -d / 2;
    bx(g, 0.08, 0.5, 0.03, 0x2a2e36, 0, 2.0, z + 0.03);
    bx(g, 0.04, 0.04, 0.22, 0x2a2e36, 0, 2.2, z + 0.12);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) bx(g, 0.02, 0.4, 0.02, 0x2a2e36, sx * 0.08, 1.98, z + 0.24 + sz * 0.08);
    bx(g, 0.2, 0.03, 0.2, 0x2a2e36, 0, 2.18, z + 0.24);
    bx(g, 0.2, 0.03, 0.2, 0x2a2e36, 0, 1.78, z + 0.24);
    g.add(box(0.15, 0.36, 0.15, new T.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffc860, emissiveIntensity: 1.1, transparent: true, opacity: 0.85 }), 0, 1.98, z + 0.24, false));
    g.add(sphere(0.045, glow(0xffd27a, 2.4), 0, 1.94, z + 0.24, 6));
  },
  readinglamp: (g, _w, d) => {
    const z = -d / 2;
    bx(g, 0.1, 0.14, 0.03, 0x2a2e36, 0, 1.75, z + 0.03);
    const arm = bx(g, 0.03, 0.03, 0.5, 0x2a2e36, 0, 1.78, z + 0.28);
    arm.rotation.x = -0.15;
    const head = new T.Mesh(new T.ConeGeometry(0.1, 0.16, 12, 1, true), new T.MeshStandardMaterial({ color: 0xe9a23b, emissive: 0xffb347, emissiveIntensity: 0.6, side: T.DoubleSide }));
    head.position.set(0, 1.75, z + 0.52);
    head.rotation.x = Math.PI * 0.9;
    g.add(head);
    g.add(sphere(0.04, glow(0xfff1c9, 2.4), 0, 1.7, z + 0.52, 6));
  },
  moonlight: (g, _w, d) => {
    const z = -d / 2;
    const tex = cached('moonlight', 256, 256, (c, cw, ch) => {
      c.clearRect(0, 0, cw, ch);
      c.fillStyle = '#fff2c0';
      c.shadowColor = '#ffe9a0';
      c.shadowBlur = 24;
      c.beginPath();
      c.arc(cw / 2, ch / 2, ch * 0.36, 0, Math.PI * 2);
      c.fill();
      c.globalCompositeOperation = 'destination-out';
      c.shadowBlur = 0;
      c.beginPath();
      c.arc(cw * 0.62, ch * 0.42, ch * 0.31, 0, Math.PI * 2);
      c.fill();
    });
    const p = new T.Mesh(new T.PlaneGeometry(0.74, 0.74), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    p.position.set(0, 1.75, z + 0.05);
    g.add(p);
  },
  sunlamp: (g, _w, d) => {
    const z = -d / 2;
    const core = cy(g, 0.2, 0.2, 0.05, 0xffd23f, 0, 1.75, z + 0.05, 24);
    core.rotation.x = Math.PI / 2;
    core.material = glow(0xffd23f, 1.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const ray = bx(g, 0.07, 0.2, 0.03, i % 2 ? 0xffb703 : 0xffd23f, Math.cos(a) * 0.38, 1.75 + Math.sin(a) * 0.38, z + 0.05, false);
      ray.rotation.z = a - Math.PI / 2;
      ray.material = glow(i % 2 ? 0xffb703 : 0xffd23f, 1.1);
    }
  },
  neonshape: (g, w, d, def) => {
    const kind = def.id.slice('neon_'.length);
    const colors: Record<string, string> = { moon: '#ffe27a', star: '#7dd3fc', bolt: '#ffd23f', home: '#ff7ab6' };
    const color = colors[kind] ?? '#ff4fa3';
    const tex = cached(`neon:${kind}`, 256, 128, (c, cw, ch) => {
      c.clearRect(0, 0, cw, ch);
      c.strokeStyle = color;
      c.lineWidth = 9;
      c.lineJoin = 'round';
      c.shadowColor = color;
      c.shadowBlur = 18;
      c.beginPath();
      if (kind === 'moon') {
        c.arc(128, 64, 46, Math.PI * 0.35, Math.PI * 1.65);
        c.arc(150, 64, 40, Math.PI * 1.55, Math.PI * 0.45, true);
      } else if (kind === 'star') {
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
          c.lineTo(128 + Math.cos(a) * 50, 66 + Math.sin(a) * 50);
        }
        c.closePath();
      } else if (kind === 'bolt') {
        c.moveTo(142, 12);
        c.lineTo(100, 70);
        c.lineTo(128, 70);
        c.lineTo(112, 118);
        c.lineTo(160, 52);
        c.lineTo(132, 52);
        c.closePath();
      } else {
        c.lineWidth = 5;
        c.font = 'bold 78px "Segoe UI", sans-serif';
        c.textAlign = 'center';
        c.strokeText('HOME', 128, 90);
      }
      c.stroke();
    });
    const pw = Math.min(w - 0.1, 0.9), ph = pw / 2;
    bx(g, pw + 0.1, ph + 0.1, 0.04, 0x1a1626, 0, 1.8, -d / 2 + 0.03);
    const p = new T.Mesh(new T.PlaneGeometry(pw, ph), new T.MeshBasicMaterial({ map: tex, transparent: true }));
    p.position.set(0, 1.8, -d / 2 + 0.06);
    g.add(p);
  },

  // ---------- cadres ----------
  frame: (g, _w, d, def) => {
    const c = tintOr(def, 0xd4af37);
    const kind = c === 0xd4af37 ? 'portrait' : c === 0x20242b ? 'city' : 'flowers';
    framed(g, d, 0.6, 0.8, 0, 1.7, kind, c, def.id);
  },
  ovalframe: (g, _w, d) => {
    const z = -d / 2;
    const outer = cy(g, 0.36, 0.36, 0.04, 0xd4af37, 0, 1.7, z + 0.04, 28);
    outer.rotation.x = Math.PI / 2;
    outer.scale.set(0.78, 1, 1.08);
    const tex = cached('oval:portrait', 160, 200, (c, cw, ch) => drawPainting(c, cw, ch, 'portrait'));
    const inner = new T.Mesh(new T.CircleGeometry(0.32, 28), new T.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    inner.scale.set(0.78, 1.08, 1);
    inner.position.set(0, 1.7, z + 0.07);
    g.add(inner);
  },
  gallery: (g, w, d) => {
    const frames: [number, number, number, number, number, string, number][] = [
      [-1.15, 1.75, 0.5, 0.65, 0, 'portrait', 0x20242b],
      [-0.4, 2.0, 0.4, 0.4, 0, 'abstract', 0xd4af37],
      [-0.55, 1.5, 0.5, 0.4, 0, 'sea', 0xf4f1ea],
      [0.3, 1.75, 0.7, 0.5, 0, 'landscape', 0x7a5230],
      [0.95, 2.0, 0.35, 0.45, 0, 'flowers', 0xd4af37],
      [1.0, 1.45, 0.45, 0.45, 0, 'moon', 0x20242b],
    ];
    for (const [x, y, fw, fh, , kind, c] of frames) framed(g, d, fw, fh, (x * (w - 0.3)) / 3, y, kind, c, `g${kind}${c}`);
  },
  triptych: (g, w, d) => {
    const z = -d / 2;
    const pw = (w - 0.5) / 3;
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * (pw + 0.08);
      bx(g, pw, 1.1, 0.04, 0x20242b, x, 1.75, z + 0.035);
      const tex = cached(`triptych:${i}`, 128, 256, (c, cw, ch) => {
        const cols = ['#f4a261', '#e76f51', '#264653'];
        c.fillStyle = '#f4efe4';
        c.fillRect(0, 0, cw, ch);
        // un grand soleil réparti sur les trois panneaux
        c.fillStyle = cols[0]!;
        c.beginPath();
        c.arc(cw * (1.5 - i), ch * 0.4, ch * 0.34, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = cols[2]!;
        c.fillRect(0, ch * 0.7, cw, ch * 0.3);
        c.fillStyle = cols[1]!;
        c.fillRect(0, ch * 0.66, cw, ch * 0.05);
      });
      wallPanel(g, d, pw - 0.08, 1.02, 1.75, tex, x, 0, 0.065);
    }
  },
  familyframes: (g, w, d) => {
    const specs: [number, number, number, number, number, string, string][] = [
      [-0.65, 1.8, 0.34, 0.44, 0xd4af37, '#cfe3f0', '#3d4f63'],
      [-0.2, 1.62, 0.3, 0.38, 0x7a5230, '#f0dcc0', '#7a3b3b'],
      [0.2, 1.84, 0.4, 0.3, 0x20242b, '#d8e8d0', '#3f6a4a'],
      [0.62, 1.66, 0.3, 0.4, 0xd4af37, '#f0d0d8', '#8a4a5a'],
      [0.1, 1.47, 0.24, 0.24, 0xf4f1ea, '#e9e0f0', '#5a4a7a'],
    ];
    specs.forEach(([x, y, fw, fh, fc, bg, fg], i) => {
      const px = (x * (w - 0.4)) / 1.4;
      bx(g, fw + 0.05, fh + 0.05, 0.03, fc, px, y, -d / 2 + 0.03);
      const tex = cached(`family:${i}`, 80, Math.round((80 * fh) / fw), (c, cw, ch) => drawPortrait(c, cw, ch, bg, fg));
      wallPanel(g, d, fw, fh, y, tex, px);
    });
  },
  polaroids: (g, w, d) => {
    const z = -d / 2 + 0.05;
    const pts: T.Vector3[] = [];
    for (let i = 0; i <= 10; i++) pts.push(new T.Vector3(-w / 2 + 0.1 + (i / 10) * (w - 0.2), 2.2 - Math.sin((i / 10) * Math.PI) * 0.22, z));
    g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 20, 0.006, 4), mat(0x6b4a2a)));
    const picks = [0x7ab8e0, 0xe8b88a, 0xa8d5a0, 0xd9b3e0, 0xf4d06f, 0xf08a8a];
    for (let i = 0; i < 6; i++) {
      const p = pts[1 + i + (i > 2 ? 0 : 0)]!;
      const photo = bx(g, 0.2, 0.24, 0.012, 0xfdfbf4, p.x, p.y - 0.17, z + 0.01, false);
      photo.rotation.z = (i % 2 ? 1 : -1) * 0.1;
      bx(g, 0.16, 0.15, 0.014, picks[i]!, p.x, p.y - 0.15, z + 0.02, false).rotation.z = photo.rotation.z;
      bx(g, 0.02, 0.05, 0.02, 0xb08968, p.x, p.y - 0.03, z + 0.01, false);
    }
  },
  frameledge: (g, w, d) => {
    const z = -d / 2;
    bx(g, w - 0.2, 0.05, 0.1, 0x20242b, 0, 1.5, z + 0.07);
    const specs: [number, number, number, number, string][] = [[-0.55, 0.4, 0.55, 0.0, 'landscape'], [0.0, 0.32, 0.42, 0.0, 'moon'], [0.5, 0.36, 0.48, 0.0, 'flowers']];
    specs.forEach(([x, fw, fh, , kind], i) => {
      const fx = (x * (w - 0.4)) / 1.2;
      bx(g, fw + 0.05, fh + 0.05, 0.03, i === 1 ? 0xd4af37 : 0xf4f1ea, fx, 1.53 + fh / 2, z + 0.05).rotation.x = -0.08;
      const tex = cached(`ledge:${kind}`, 120, Math.round((120 * fh) / fw), (c, cw, ch) => drawPainting(c, cw, ch, kind));
      const p = new T.Mesh(new T.PlaneGeometry(fw, fh), new T.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      p.position.set(fx, 1.53 + fh / 2, z + 0.068);
      p.rotation.x = -0.08;
      g.add(p);
    });
  },

  // ---------- décoration murale ----------
  sunmirror: (g, _w, d) => {
    const z = -d / 2;
    const mir = cy(g, 0.22, 0.22, 0.03, 0xcfe0ee, 0, 1.75, z + 0.06, 24);
    mir.rotation.x = Math.PI / 2;
    const ring = cy(g, 0.25, 0.25, 0.04, 0xd4af37, 0, 1.75, z + 0.05, 24);
    ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = bx(g, 0.035, i % 2 ? 0.2 : 0.3, 0.025, 0xd4af37, Math.cos(a) * (i % 2 ? 0.37 : 0.42), 1.75 + Math.sin(a) * (i % 2 ? 0.37 : 0.42), z + 0.05, false);
      r.rotation.z = a - Math.PI / 2;
    }
  },
  archmirror: (g, _w, d) => {
    const z = -d / 2;
    bx(g, 0.62, 1.1, 0.04, 0x20242b, 0, 1.25, z + 0.04);
    const top = cy(g, 0.31, 0.31, 0.04, 0x20242b, 0, 1.8, z + 0.04, 20);
    top.rotation.x = Math.PI / 2;
    bx(g, 0.52, 1.1, 0.02, 0xcfe0ee, 0, 1.25, z + 0.065, false);
    const glassTop = cy(g, 0.26, 0.26, 0.02, 0xcfe0ee, 0, 1.8, z + 0.065, 20);
    glassTop.rotation.x = Math.PI / 2;
    g.add(box(0.16, 1.3, 0.004, new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 }), -0.1, 1.5, z + 0.078, false));
  },
  dreamcatcher: (g, _w, d) => {
    const z = -d / 2;
    const ring = new T.Mesh(new T.TorusGeometry(0.2, 0.014, 6, 24), mat(0xc9a77a));
    ring.position.set(0, 1.85, z + 0.06);
    g.add(ring);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      const web = bx(g, 0.004, 0.38, 0.004, 0xf4efe4, 0, 1.85, z + 0.06, false);
      web.rotation.z = a;
    }
    const inner = new T.Mesh(new T.TorusGeometry(0.1, 0.004, 4, 16), mat(0xf4efe4));
    inner.position.set(0, 1.85, z + 0.06);
    g.add(inner);
    [[-0.1, 0.5, 0xe9a23b], [0, 0.65, 0x4a82c0], [0.1, 0.45, 0xc0392b]].forEach(([x, len, c]) => {
      cy(g, 0.004, 0.004, len! * 0.5, 0xc9a77a, x!, 1.62 - len! * 0.25 + 0.05, z + 0.06, 3);
      const f = ball(g, 0.03, c!, x!, 1.6 - len! * 0.5, z + 0.06, 5);
      f.scale.set(0.6, 2.2, 0.3);
    });
  },
  wallplates: (g, w, d) => {
    const z = -d / 2;
    const specs: [number, number, number, number][] = [[-0.55, 1.8, 0.2, 0x4a82c0], [0.0, 1.95, 0.24, 0xc0392b], [0.5, 1.75, 0.2, 0x2a9d8f], [-0.2, 1.5, 0.17, 0xe9a23b], [0.3, 1.5, 0.17, 0x7b5ea7]];
    for (const [x, y, r, c] of specs) {
      const px = (x * (w - 0.4)) / 1.2;
      const plate = cy(g, r, r, 0.03, WHITE, px, y, z + 0.05, 20);
      plate.rotation.x = Math.PI / 2;
      const rim = cy(g, r * 0.78, r * 0.78, 0.035, c, px, y, z + 0.055, 20);
      rim.rotation.x = Math.PI / 2;
      const mid = cy(g, r * 0.4, r * 0.4, 0.04, WHITE, px, y, z + 0.06, 16);
      mid.rotation.x = Math.PI / 2;
    }
  },
  wallbaskets: (g, w, d) => {
    const z = -d / 2;
    const tones = [0xc9a77a, 0xb08968, 0xd9b88a, 0x9a7a52, 0xc9a77a];
    const specs: [number, number, number][] = [[-0.55, 1.75, 0.26], [0, 1.95, 0.2], [0.5, 1.75, 0.26], [-0.15, 1.45, 0.17], [0.3, 1.48, 0.17]];
    specs.forEach(([x, y, r], i) => {
      const px = (x * (w - 0.4)) / 1.2;
      const b = cy(g, r, r, 0.06, tones[i]!, px, y, z + 0.06, 20);
      b.rotation.x = Math.PI / 2;
      const ring = new T.Mesh(new T.TorusGeometry(r * 0.72, 0.012, 5, 20), mat(darker(tones[i]!, 0.7)));
      ring.position.set(px, y, z + 0.1);
      g.add(ring);
      const ring2 = new T.Mesh(new T.TorusGeometry(r * 0.4, 0.012, 5, 16), mat(darker(tones[i]!, 0.7)));
      ring2.position.set(px, y, z + 0.1);
      g.add(ring2);
    });
  },
  butterflies: (g, w, d) => {
    const z = -d / 2 + 0.05;
    const cols = [0xff7a90, 0xffd23f, 0x5ac8fa, 0xc07bff, 0xff8a3c, 0x7be08f, 0xf4f1ea];
    for (let i = 0; i < 7; i++) {
      const x = (-0.5 + ((i * 29) % 100) / 100) * (w - 0.5) * 0.95, y = 1.5 + ((i * 47) % 100) / 100 * 0.8, s = 0.07 + (i % 3) * 0.025;
      const rot = ((i * 13) % 10) / 10 * 0.8 - 0.4;
      for (const sx of [-1, 1]) {
        const wing = leaf(g, s, cols[i]!, x + sx * s * 0.8, y + 0.02, z + 0.02, 1, 1.25, 0.12, 5);
        wing.rotation.z = rot + sx * 0.3;
        const low = leaf(g, s * 0.7, darker(cols[i]!, 0.85), x + sx * s * 0.6, y - s * 0.8, z + 0.02, 1, 1, 0.12, 5);
        low.rotation.z = rot - sx * 0.3;
      }
      bx(g, 0.018, s * 2, 0.02, 0x222222, x, y - 0.02, z + 0.025, false).rotation.z = rot;
    }
  },
  vinyls: (g, w, d) => {
    const z = -d / 2;
    const labels = [0xe63946, 0xffd23f, 0x4a82c0, 0x2a9d8f];
    labels.forEach((c, i) => {
      const x = ((i - 1.5) * (w - 0.5)) / 3;
      const disc = cy(g, 0.22, 0.22, 0.015, 0x111111, x, 1.75, z + 0.04, 24);
      disc.rotation.x = Math.PI / 2;
      for (const r of [0.17, 0.13]) {
        const groove = new T.Mesh(new T.TorusGeometry(r, 0.004, 3, 24), mat(0x2a2a2a));
        groove.position.set(x, 1.75, z + 0.05);
        g.add(groove);
      }
      const label = cy(g, 0.07, 0.07, 0.02, c, x, 1.75, z + 0.05, 16);
      label.rotation.x = Math.PI / 2;
    });
  },
  wallsculpture: (g, _w, d) => {
    const z = -d / 2;
    const gold = 0xd4af37;
    for (let i = 0; i < 4; i++) {
      const r = 0.34 - i * 0.07;
      const t = new T.Mesh(new T.TorusGeometry(r, 0.025, 6, 24), mat(i % 2 ? 0x20242b : gold));
      t.position.set(0.03 * i, 1.8 + 0.02 * i, z + 0.07 + i * 0.025);
      t.rotation.y = 0.2 * (i % 2 ? 1 : -1);
      g.add(t);
    }
    ball(g, 0.07, gold, 0.1, 1.85, z + 0.2, 8);
  },
  surfboard: (g, _w, d) => {
    const z = -d / 2;
    const board = sphere(0.5, mat(0xf4f1ea), 0, 1.55, z + 0.1, 12);
    board.scale.set(0.24, 1.7, 0.05);
    board.rotation.z = 0.08;
    g.add(board);
    const stripe = sphere(0.5, mat(0x2ec4b6), 0, 1.4, z + 0.12, 12);
    stripe.scale.set(0.225, 0.9, 0.05);
    stripe.rotation.z = 0.08;
    g.add(stripe);
    const fin = bx(g, 0.02, 0.18, 0.08, 0x20242b, -0.015, 0.78, z + 0.14, false);
    fin.rotation.z = 0.08;
  },
  floatshelves: (g, w, d) => {
    const z = -d / 2;
    const specs: [number, number, number][] = [[-0.25, 2.1, 0.7], [0.3, 1.8, 0.8], [-0.1, 1.5, 0.6]];
    specs.forEach(([x, y, len], i) => {
      const px = (x * (w - 0.3)) / 1.0 * 0.8;
      bx(g, len, 0.045, 0.2, 0x8a5e35, px, y, z + 0.11);
      if (i === 0) books(g, px - len / 2 + 0.06, y + 0.022, z + 0.1, 5, 4);
      else if (i === 1) {
        cy(g, 0.06, 0.045, 0.09, 0xb5651d, px - 0.2, y + 0.07, z + 0.12, 8);
        ball(g, 0.09, 0x3f9a4d, px - 0.2, y + 0.18, z + 0.12, 6);
        candle(g, px + 0.15, y + 0.022, z + 0.12, 0.14);
        vase(g, px + 0.28, y + 0.022, z + 0.12, 0xe0c097, 0xffd23f);
      } else {
        bx(g, 0.22, 0.28, 0.025, 0x7a5230, px, y + 0.17, z + 0.1).rotation.z = 0.05;
        bx(g, 0.18, 0.22, 0.01, 0x7ab8e0, px, y + 0.17, z + 0.113, false).rotation.z = 0.05;
        cy(g, 0.07, 0.07, 0.1, 0xe8e0cc, px + 0.2, y + 0.07, z + 0.12, 10);
      }
    });
  },
  // ---------- tapis ----------
  rugdiamond: (g, w, d, def) => {
    const base = tintOr(def, 0xf1e8d6), ink = def.tint2 ?? 0x4a3b2a;
    bx(g, w - 0.1, 0.03, d - 0.1, base, 0, 0.02, 0, false);
    bx(g, w - 0.3, 0.034, 0.05, ink, 0, 0.022, (d - 0.3) / 2, false);
    bx(g, w - 0.3, 0.034, 0.05, ink, 0, 0.022, -(d - 0.3) / 2, false);
    const n = Math.floor((w - 0.5) / 0.6);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < Math.max(1, Math.floor((d - 0.5) / 0.6)); j++) {
        const dia = bx(g, 0.34, 0.036, 0.34, i % 2 === j % 2 ? ink : darker(ink, 1.6), -((n - 1) * 0.6) / 2 + i * 0.6, 0.024, -((Math.max(1, Math.floor((d - 0.5) / 0.6)) - 1) * 0.6) / 2 + j * 0.6, false);
        dia.rotation.y = Math.PI / 4;
      }
  },
  rugheart: (g, w, d, def) => {
    const c = tintOr(def, 0xe63950);
    const s = new T.Shape();
    s.moveTo(0, -0.5);
    s.bezierCurveTo(-0.9, 0.1, -0.5, 0.7, 0, 0.35);
    s.bezierCurveTo(0.5, 0.7, 0.9, 0.1, 0, -0.5);
    for (const [k, col, y] of [[1, c, 0.02], [0.72, lighter(c, 0.35), 0.026]] as const) {
      const m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }), mat(col));
      m.rotation.x = Math.PI / 2;
      m.scale.set((w - 0.2) * k * 0.9, (d - 0.2) * k * 0.95, 1);
      m.position.set(0, y + 0.03, 0.04);
      g.add(m);
    }
  },
  rugflower: (g, w, _d, def) => {
    const c = tintOr(def, 0xff8fa3), c2 = def.tint2 ?? 0xffd23f;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = w / 2 - 0.42;
      cy(g, 0.32, 0.32, 0.03, i % 2 ? lighter(c, 0.25) : c, Math.cos(a) * r, 0.02, Math.sin(a) * r, 16);
    }
    cy(g, 0.5, 0.5, 0.036, c2, 0, 0.026, 0, 20);
    cy(g, 0.28, 0.28, 0.04, darker(c2, 0.8), 0, 0.03, 0, 16);
  },
  rugoval: (g, w, d, def) => {
    const c = tintOr(def, 0x8d5a3b), c2 = def.tint2 ?? 0xf0dcc0;
    for (const [k, col, y] of [[1, c, 0.02], [0.82, c2, 0.025], [0.6, c, 0.03], [0.32, c2, 0.035]] as const) {
      const m = cy(g, 0.5, 0.5, 0.03, col, 0, y, 0, 32);
      m.scale.set((w - 0.1) * k, 1, (d - 0.1) * k);
    }
  },
  rugcow: (g, w) => {
    const base = sphere(w / 2 - 0.1, mat(0xf4f1ea), 0, 0.02, 0, 14);
    base.scale.set(1, 0.05, 0.85);
    g.add(base);
    const patches: [number, number, number][] = [[-0.4, -0.2, 0.3], [0.35, 0.15, 0.36], [0.1, -0.45, 0.22], [-0.45, 0.4, 0.24], [0.55, -0.3, 0.18]];
    for (const [x, z, r] of patches) {
      const p = sphere(r, mat(0x1a1a1d), x, 0.045, z, 8);
      p.scale.y = 0.12;
      g.add(p);
    }
  },
  rugcloud: (g, w) => {
    cy(g, w / 2 - 0.05, w / 2 - 0.05, 0.02, 0x9fd0f0, 0, 0.012, 0, 24);
    for (const [x, z, r] of [[-0.4, 0.1, 0.45], [0.0, -0.1, 0.55], [0.45, 0.1, 0.42], [-0.1, 0.3, 0.35]] as const) {
      const s = sphere(r, mat(0xffffff), x, 0.03, z, 10);
      s.scale.y = 0.14;
      g.add(s);
    }
  },
  rugtartan: (g, w, d) => texRug(g, w, d, 'tartan', (c, cw, ch) => {
    c.fillStyle = '#1f5a3a';
    c.fillRect(0, 0, cw, ch);
    for (const [pos, col, wd] of [[0.15, '#b1222d', 0.12], [0.5, '#101820', 0.1], [0.82, '#b1222d', 0.12]] as const) {
      c.globalAlpha = 0.85;
      c.fillStyle = col;
      c.fillRect(cw * pos, 0, cw * wd, ch);
      c.fillRect(0, ch * pos, cw, ch * wd);
    }
    c.globalAlpha = 1;
    c.fillStyle = '#f1d97a';
    for (const p of [0.33, 0.66]) {
      c.fillRect(cw * p, 0, 2, ch);
      c.fillRect(0, ch * p, cw, 2);
    }
  }),
  rugoriental: (g, w, d) => texRug(g, w, d, 'oriental', (c, cw, ch) => {
    c.fillStyle = '#7a1f2b';
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#e2c275';
    c.lineWidth = 6;
    c.strokeRect(10, 10, cw - 20, ch - 20);
    c.strokeStyle = '#2a3f6a';
    c.lineWidth = 10;
    c.strokeRect(28, 28, cw - 56, ch - 56);
    c.fillStyle = '#2a3f6a';
    c.beginPath();
    c.ellipse(cw / 2, ch / 2, cw * 0.28, ch * 0.3, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e2c275';
    c.beginPath();
    c.moveTo(cw / 2, ch * 0.28);
    c.lineTo(cw * 0.66, ch / 2);
    c.lineTo(cw / 2, ch * 0.72);
    c.lineTo(cw * 0.34, ch / 2);
    c.closePath();
    c.fill();
    c.fillStyle = '#7a1f2b';
    c.beginPath();
    c.arc(cw / 2, ch / 2, ch * 0.07, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e2c275';
    for (let i = 0; i < 12; i++) {
      c.fillRect(cw * (0.1 + i * 0.07), ch * 0.1, 8, 8);
      c.fillRect(cw * (0.1 + i * 0.07), ch * 0.9 - 8, 8, 8);
    }
  }),
  rugrainbow: (g, w, d) => texRug(g, w, d, 'rainbow', (c, cw, ch) => {
    c.fillStyle = '#f7f2e6';
    c.fillRect(0, 0, cw, ch);
    const cols = ['#e63946', '#f4a261', '#ffd23f', '#52b788', '#4a82c0', '#7b5ea7'];
    cols.forEach((col, i) => {
      c.strokeStyle = col;
      c.lineWidth = ch * 0.09;
      c.beginPath();
      c.arc(cw / 2, ch * 0.95, ch * (0.82 - i * 0.1), Math.PI, 0);
      c.stroke();
    });
  }),
  ruggrass: (g, w, d) => texRug(g, w, d, 'grass', (c, cw, ch) => {
    c.fillStyle = '#5aa24a';
    c.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 700; i++) {
      c.fillStyle = ['#6fbf5a', '#4a8f3d', '#86cf6a'][i % 3]!;
      const x = ((i * 53) % 997) / 997 * cw, y = ((i * 89) % 991) / 991 * ch;
      c.fillRect(x, y, 2, 7);
    }
  }),
  rugyoga: (g, w, d, def) => {
    const c = tintOr(def, 0x9b7fd1);
    bx(g, w - 0.2, 0.025, d - 0.2, c, 0, 0.015, 0, false);
    bx(g, w - 0.5, 0.028, 0.04, lighter(c, 0.5), 0, 0.02, 0, false);
  },
  rugstraw: (g, w, d) => texRug(g, w, d, 'straw', (c, cw, ch) => {
    c.fillStyle = '#d9bf8a';
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#b89a63';
    c.lineWidth = 3;
    for (let x = 0; x < cw; x += 14) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, ch);
      c.stroke();
    }
    c.strokeStyle = '#a58850';
    c.lineWidth = 6;
    c.strokeRect(6, 6, cw - 12, ch - 12);
  }),
  rugwelcome: (g, w, d) => texRug(g, w, d, 'welcome', (c, cw, ch) => {
    c.fillStyle = '#8d6a3a';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = '#f4efe3';
    c.font = `bold ${Math.round(ch * 0.2)}px "Segoe UI", sans-serif`;
    c.textAlign = 'center';
    c.fillText('WELCOME', cw / 2, ch * 0.58);
    c.strokeStyle = '#f4efe3';
    c.lineWidth = 4;
    c.strokeRect(10, 10, cw - 20, ch - 20);
  }),

  // ---------- déco au sol ----------
  basket: (g) => {
    const m = cy(g, 0.3, 0.24, 0.38, 0xc9a77a, 0, 0.19, 0, 16);
    m.userData['woven'] = true;
    for (const y of [0.08, 0.2, 0.32]) {
      const ring = new T.Mesh(new T.TorusGeometry(0.27 - (0.38 - y) * 0.12, 0.012, 4, 20), mat(0xa88556));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    cy(g, 0.27, 0.27, 0.02, 0x9a7a52, 0, 0.38, 0, 16);
    const b = bx(g, 0.4, 0.07, 0.34, 0xe0b0b8, 0, 0.42, 0);
    b.rotation.y = 0.4;
    ball(g, 0.1, 0xf4ecd8, 0.08, 0.5, 0.02, 6);
  },
  floorcushions: (g) => {
    const cols = [0xd1763d, 0x7b5ea7, 0x2a9d8f];
    cols.forEach((c, i) => {
      const cu = bx(g, 0.62 - i * 0.08, 0.14, 0.62 - i * 0.08, c, 0, 0.07 + i * 0.14, 0);
      cu.rotation.y = i * 0.5;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) ball(g, 0.05, darker(c, 0.8), Math.cos(i * 0.5) * sx * 0.25, 0.14 + i * 0.14, sz * 0.25, 4);
    });
  },
  umbrellastand: (g) => {
    cy(g, 0.17, 0.15, 0.55, 0x2a2e36, 0, 0.28, 0, 12);
    cy(g, 0.18, 0.18, 0.03, 0xd4af37, 0, 0.55, 0, 12);
    [[-0.05, 0xc0392b, 0.05], [0.06, 0x2c4a7a, -0.04], [0, 0x2a2e36, 0.1]].forEach(([x, c, z], i) => {
      cy(g, 0.012, 0.012, 0.95, 0x6b4a2a, x as number, 0.9, z as number, 4).rotation.z = (i - 1) * 0.12;
      cy(g, 0.05, 0.06, 0.18, c as number, (x as number) + (i - 1) * 0.1, 1.37, z as number, 8);
    });
  },
  logbasket: (g) => {
    cy(g, 0.3, 0.26, 0.34, 0x7a5a3a, 0, 0.17, 0, 14);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const log = cy(g, 0.07, 0.07, 0.5, i % 2 ? 0x8a5a33 : 0x6e4526, Math.cos(a) * 0.12, 0.42, Math.sin(a) * 0.12, 8);
      log.rotation.z = 0.12 * Math.cos(a);
      log.rotation.x = 0.12 * Math.sin(a);
      cy(g, 0.055, 0.055, 0.012, 0xd9b88a, Math.cos(a) * 0.12, 0.67 + 0.01, Math.sin(a) * 0.12, 8);
    }
    const handle = new T.Mesh(new T.TorusGeometry(0.28, 0.015, 4, 16, Math.PI), mat(0x3a2a1a));
    handle.position.y = 0.35;
    g.add(handle);
  },
  magazinerack: (g) => {
    bx(g, 0.5, 0.04, 0.3, WOOD, 0, 0.04, 0);
    for (const sx of [-1, 1]) bx(g, 0.03, 0.55, 0.3, WOOD, sx * 0.24, 0.3, 0);
    bx(g, 0.5, 0.03, 0.04, WOOD, 0, 0.12, 0.15);
    const cols = [0xe63946, 0x4a82c0, 0xffd23f, 0x2a9d8f, 0xf4f1ea];
    cols.forEach((c, i) => bx(g, 0.34, 0.3, 0.012, c, -0.12 + i * 0.06, 0.3, 0.02 - i * 0.012, false).rotation.x = -0.35);
    bx(g, 0.5, 0.03, 0.04, WOOD, 0, 0.5, 0.15);
  },
  dogbed: (g) => {
    const rim = new T.Mesh(new T.TorusGeometry(0.3, 0.1, 8, 20), mat(0x8a5a35));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.1;
    g.add(rim);
    cy(g, 0.3, 0.3, 0.1, 0xe9c9a0, 0, 0.07, 0, 18);
    bx(g, 0.22, 0.05, 0.07, 0xf4efe3, 0.1, 0.15, 0.05).rotation.y = 0.6;
    ball(g, 0.04, 0xf4efe3, 0.2, 0.15, 0.12, 5);
    ball(g, 0.04, 0xf4efe3, 0.02, 0.15, -0.02, 5);
  },
  cattree: (g) => {
    const carpet = 0xc9b79a;
    bx(g, 0.7, 0.08, 0.7, carpet, 0, 0.04, 0);
    cy(g, 0.09, 0.09, 1.7, 0xc9a77a, 0, 0.9, 0, 10);
    for (const [y, r] of [[0.7, 0.34], [1.2, 0.3], [1.7, 0.28]] as const) {
      cy(g, r, r, 0.07, carpet, 0.1 * (y > 1 ? -1 : 1), y, 0, 14);
      cy(g, r + 0.01, r + 0.01, 0.02, 0x8a6f4e, 0.1 * (y > 1 ? -1 : 1), y - 0.04, 0, 14);
    }
    bx(g, 0.34, 0.28, 0.34, carpet, 0.12, 1.0, 0);
    ball(g, 0.07, 0xe63946, 0.3, 0.95, 0.2, 5);
    cy(g, 0.004, 0.004, 0.3, 0xe63946, 0.3, 1.1, 0.2, 3);
  },
  floorvase: (g) => {
    const body = sphere(0.26, mat(0x4aa3a2), 0, 0.42, 0, 12);
    body.scale.set(1, 1.7, 1);
    g.add(body);
    cy(g, 0.1, 0.16, 0.2, 0x4aa3a2, 0, 0.93, 0, 12);
    cy(g, 0.14, 0.1, 0.05, 0xd4af37, 0, 1.06, 0, 12);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.2, tilt = 0.18 + (i % 3) * 0.1, len = 0.7 + (i % 4) * 0.15;
      const br = cy(g, 0.008, 0.012, len, 0x6b4a2a, Math.sin(tilt) * Math.cos(a) * len * 0.5, 1.06 + len / 2 * Math.cos(tilt), Math.sin(tilt) * Math.sin(a) * len * 0.5, 4);
      br.rotation.z = -tilt * Math.cos(a);
      br.rotation.x = tilt * Math.sin(a);
      ball(g, 0.05, [0xe8a0b0, 0xf4e4b8, 0xcf8a4e][i % 3]!, Math.sin(tilt) * Math.cos(a) * len, 1.06 + len * Math.cos(tilt), Math.sin(tilt) * Math.sin(a) * len, 5);
    }
  },
  suitcases: (g) => {
    const specs: [number, number, number, number, number][] = [[0.7, 0.22, 0.46, 0x8a5a35, 0], [0.6, 0.2, 0.4, 0x2f5a6b, 0.12], [0.5, 0.18, 0.34, 0xb23a48, -0.08]];
    let y = 0;
    for (const [w, h, d, c, rot] of specs) {
      const s = bx(g, w, h, d, c, 0.02 * y, y + h / 2, 0);
      s.rotation.y = rot;
      bx(g, w + 0.02, 0.025, d + 0.02, 0xd4af37, 0.02 * y, y + h * 0.5, 0, false).rotation.y = rot;
      bx(g, 0.1, 0.04, 0.05, 0x2a2e36, 0.02 * y, y + h + 0.02, d / 2 - 0.1, false).rotation.y = rot;
      y += h;
    }
  },
  stump: (g) => {
    cy(g, 0.26, 0.3, 0.42, 0x8a5a33, 0, 0.21, 0, 12);
    cy(g, 0.25, 0.25, 0.01, 0xd9b88a, 0, 0.425, 0, 14);
    for (const r of [0.18, 0.1]) {
      const ring = new T.Mesh(new T.TorusGeometry(r, 0.006, 3, 16), mat(0xb08a5a));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.432;
      g.add(ring);
    }
    ball(g, 0.06, 0xd9774a, 0.12, 0.47, 0.05, 6).scale.y = 0.6;
    cy(g, 0.012, 0.016, 0.07, 0xf4efe3, 0.12, 0.45, 0.05, 5);
  },
};
