import * as T from 'three';
import type { FurnitureDef } from '@rivecourt/shared';
import { emojiTexture } from './emoji';
import { box, canvasTex, cyl, mat, sphere } from './kit';

/**
 * Meubles et décoration dessinés avec des formes simples. Repère local : centré sur l'emprise, sol en y = 0,
 * « face » vers +z. Les éléments muraux ont le dos au mur (z = −profondeur/2) ; les éléments de plafond se
 * suspendent à la hauteur `h` de la pièce. Un même constructeur sert plusieurs articles (couleur `tint` du catalogue).
 */

const WOOD = 0x9b6a3c;
const DARK = 0x5a3b24;
const METAL = 0x9aa3ad;
const WHITE = 0xf4f1ea;
const glass = () => new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
const glow = (color: number, intensity = 1.6) => new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });

type Builder = (g: T.Group, w: number, d: number, def: FurnitureDef, h: number) => void;

/** Raccourci : une boîte colorée ajoutée au groupe. */
const bx = (g: T.Group, sx: number, sy: number, sz: number, color: number, x: number, y: number, z: number, shadow = true) => {
  const m = box(sx, sy, sz, mat(color), x, y, z, shadow);
  g.add(m);
  return m;
};
const cy = (g: T.Group, rt: number, rb: number, hh: number, color: number, x: number, y: number, z: number, seg = 12) => {
  const m = cyl(rt, rb, hh, mat(color), x, y, z, seg);
  g.add(m);
  return m;
};
const ball = (g: T.Group, r: number, color: number, x: number, y: number, z: number, seg = 8) => {
  const m = sphere(r, mat(color), x, y, z, seg);
  g.add(m);
  return m;
};

const legs = (g: T.Group, w: number, d: number, h: number, color = DARK, r = 0.05) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, r * 2, h, r * 2, color, sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1));
};

const sprite = (icon: string, size: number, y: number, x = 0, z = 0) => {
  const s = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(icon), transparent: true, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  s.position.set(x, y, z);
  return s;
};

/** Plan vertical collé au mur (dos au mur) avec une texture ; `y` est son centre. */
const wallPanel = (g: T.Group, d: number, pw: number, ph: number, y: number, tex: T.Texture, x = 0, emissive = 0) => {
  const m = new T.MeshStandardMaterial({ map: tex, roughness: 0.8, ...(emissive ? { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: emissive } : {}) });
  const p = new T.Mesh(new T.PlaneGeometry(pw, ph), m);
  p.position.set(x, y, -d / 2 + 0.05);
  g.add(p);
  return p;
};

/** Textures dessinées une seule fois (partagées entre tous les exemplaires d'un tableau). */
const texCache = new Map<string, T.CanvasTexture>();
const cached = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
  let t = texCache.get(key);
  if (!t) {
    t = canvasTex(w, h, draw);
    texCache.set(key, t);
  }
  return t;
};

/** Éléments au sol d'une plante : pot et feuillage. */
const pot = (g: T.Group, color = 0xb5651d, r = 0.22, hh = 0.34) => {
  cy(g, r, r * 0.77, hh, color, 0, hh / 2, 0, 10);
  cy(g, r * 0.88, r * 0.88, 0.03, 0x4a3320, 0, hh - 0.01, 0, 10);
};

const leaves = (g: T.Group, n: number, r: number, y0: number, spread: number, colors: number[], scaleY = 1.4) => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + i;
    const leaf = sphere(r, mat(colors[i % colors.length]!), Math.cos(a) * spread, y0 + (i % 3) * 0.1, Math.sin(a) * spread, 7);
    leaf.scale.y = scaleY;
    g.add(leaf);
  }
};

const BUILDERS: Record<string, Builder> = {
  // ---------- sièges et canapés ----------
  chair: (g) => {
    bx(g, 0.5, 0.08, 0.5, WOOD, 0, 0.46, 0);
    legs(g, 0.5, 0.5, 0.44, DARK, 0.03);
    bx(g, 0.5, 0.5, 0.06, WOOD, 0, 0.78, -0.22);
  },
  stool: (g) => {
    cy(g, 0.2, 0.2, 0.06, WOOD, 0, 0.6, 0);
    for (const a of [0, 2.1, 4.2]) cy(g, 0.025, 0.025, 0.58, DARK, Math.cos(a) * 0.14, 0.3, Math.sin(a) * 0.14, 5);
  },
  bench: (g, w, d) => {
    bx(g, w - 0.1, 0.08, d - 0.3, WOOD, 0, 0.46, 0);
    for (const sx of [-1, 1]) bx(g, 0.08, 0.44, d - 0.3, DARK, sx * (w / 2 - 0.2), 0.22, 0);
  },
  sofa: (g, w, d, def) => {
    const c = def.tint ?? 0x3a6ea5;
    const dark = new T.Color(c).multiplyScalar(0.78).getHex();
    const light = new T.Color(c).lerp(new T.Color(0xffffff), 0.18).getHex();
    bx(g, w - 0.1, 0.4, d - 0.1, c, 0, 0.3, 0);
    bx(g, w - 0.1, 0.55, 0.22, c, 0, 0.75, -d / 2 + 0.2);
    for (const sx of [-1, 1]) bx(g, 0.22, 0.5, d - 0.1, dark, sx * (w / 2 - 0.16), 0.5, 0);
    bx(g, w - 0.7, 0.14, d - 0.4, light, 0, 0.57, 0.08);
  },
  armchair: (g, _w, _d, def) => {
    const c = def.tint ?? 0xa23b3b;
    const dark = new T.Color(c).multiplyScalar(0.75).getHex();
    bx(g, 0.85, 0.35, 0.8, c, 0, 0.28, 0);
    bx(g, 0.85, 0.65, 0.2, c, 0, 0.72, -0.32);
    for (const sx of [-1, 1]) bx(g, 0.18, 0.45, 0.8, dark, sx * 0.42, 0.45, 0);
    bx(g, 0.5, 0.12, 0.5, new T.Color(c).lerp(new T.Color(0xffffff), 0.15).getHex(), 0, 0.52, 0.06);
    legs(g, 0.7, 0.7, 0.1, DARK, 0.04);
  },
  rocking: (g) => {
    bx(g, 0.5, 0.06, 0.5, WOOD, 0, 0.5, 0);
    bx(g, 0.5, 0.6, 0.05, WOOD, 0, 0.82, -0.22);
    for (const sx of [-1, 1]) {
      bx(g, 0.04, 0.06, 0.85, DARK, sx * 0.25, 0.06, 0);
      bx(g, 0.04, 0.5, 0.04, DARK, sx * 0.25, 0.3, 0.15);
      bx(g, 0.04, 0.5, 0.04, DARK, sx * 0.25, 0.3, -0.2);
    }
  },
  pouf: (g, _w, _d, def) => {
    cy(g, 0.32, 0.34, 0.38, def.tint ?? 0xc9763d, 0, 0.2, 0, 14);
    cy(g, 0.3, 0.3, 0.04, 0xffffff, 0, 0.4, 0, 14);
  },
  beanbag: (g, _w, _d, def) => {
    const s = sphere(0.4, mat(def.tint ?? 0x7b5ea7), 0, 0.28, 0, 10);
    s.scale.set(1, 0.72, 1);
    g.add(s);
    const t = sphere(0.22, mat(def.tint ?? 0x7b5ea7), 0, 0.5, -0.1, 8);
    t.scale.set(1, 0.6, 1);
    g.add(t);
  },
  officechair: (g) => {
    cy(g, 0.03, 0.03, 0.4, METAL, 0, 0.25, 0, 6);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      bx(g, 0.34, 0.03, 0.04, 0x222831, Math.cos(a) * 0.15, 0.05, Math.sin(a) * 0.15);
      g.children[g.children.length - 1]!.rotation.y = -a;
    }
    bx(g, 0.5, 0.1, 0.5, 0x2b3a55, 0, 0.5, 0);
    bx(g, 0.46, 0.5, 0.07, 0x2b3a55, 0, 0.82, -0.22);
  },

  // ---------- tables et rangements ----------
  table: (g, w, d) => {
    bx(g, w - 0.1, 0.08, d - 0.1, WOOD, 0, 0.76, 0);
    legs(g, w - 0.1, d - 0.1, 0.74);
  },
  diningtable: (g, w, d) => {
    bx(g, w - 0.1, 0.08, d - 0.1, 0xb8864f, 0, 0.76, 0);
    legs(g, w - 0.1, d - 0.1, 0.74, DARK, 0.07);
    // un chemin de table et deux assiettes
    bx(g, w - 0.8, 0.02, 0.3, 0xe8e0cc, 0, 0.81, 0, false);
    for (const sx of [-0.6, 0.6]) cy(g, 0.14, 0.14, 0.02, WHITE, sx, 0.82, 0.35, 12);
  },
  coffeetable: (g, w, d) => {
    bx(g, w - 0.3, 0.07, d - 0.2, WOOD, 0, 0.42, 0);
    bx(g, w - 0.4, 0.04, d - 0.3, DARK, 0, 0.18, 0);
    legs(g, w - 0.3, d - 0.2, 0.4, DARK, 0.03);
  },
  sidetable: (g) => {
    cy(g, 0.28, 0.28, 0.05, WOOD, 0, 0.55, 0, 14);
    cy(g, 0.03, 0.03, 0.52, DARK, 0, 0.27, 0, 6);
    cy(g, 0.18, 0.18, 0.03, DARK, 0, 0.02, 0, 12);
  },
  cabinet: (g, w, d, def) => {
    const c = def.tint ?? WOOD;
    bx(g, w - 0.1, 0.75, d - 0.1, c, 0, 0.45, 0);
    bx(g, w - 0.05, 0.05, d - 0.05, DARK, 0, 0.85, 0);
    bx(g, 0.03, 0.6, 0.02, DARK, 0, 0.45, d / 2 - 0.04);
    for (const sx of [-1, 1]) ball(g, 0.03, 0xd4af37, sx * 0.1, 0.5, d / 2 - 0.02, 6);
    legs(g, w - 0.1, d - 0.1, 0.08, DARK, 0.03);
  },
  sideboard: (g, w, d) => {
    bx(g, w - 0.1, 0.85, d - 0.1, 0x8a5a35, 0, 0.5, 0);
    bx(g, w - 0.05, 0.05, d - 0.05, DARK, 0, 0.95, 0);
    for (let i = -1; i <= 1; i++) {
      bx(g, w / 3 - 0.2, 0.55, 0.02, 0x6e4528, i * (w / 3), 0.5, d / 2 - 0.04);
      ball(g, 0.03, 0xd4af37, i * (w / 3) + 0.15, 0.5, d / 2 - 0.02, 6);
    }
    legs(g, w - 0.1, d - 0.1, 0.1, DARK, 0.04);
  },
  glasscabinet: (g, w, d) => {
    bx(g, w - 0.1, 0.5, d - 0.1, 0xefe8d8, 0, 0.3, 0);
    const top = new T.Mesh(new T.BoxGeometry(w - 0.2, 1.3, d - 0.2), glass());
    top.position.y = 1.2;
    g.add(top);
    bx(g, w - 0.1, 0.05, d - 0.1, 0xb08968, 0, 1.88, 0, false);
    for (const y of [0.85, 1.25, 1.6]) {
      bx(g, w - 0.25, 0.03, d - 0.3, 0xb08968, 0, y, 0, false);
      for (let i = 0; i < 3; i++) cy(g, 0.11, 0.09, 0.05, [0x4a82c0, 0xffffff, 0xd4af37][(i + (y > 1 ? 1 : 0)) % 3]!, -w / 3 + i * (w / 3), y + 0.05, 0, 10);
    }
  },
  dresser: (g, w, d) => {
    bx(g, w - 0.1, 0.9, d - 0.1, 0xa87a4a, 0, 0.5, 0);
    bx(g, w - 0.05, 0.05, d - 0.05, DARK, 0, 0.97, 0);
    for (const y of [0.25, 0.55, 0.8]) {
      bx(g, w - 0.3, 0.22, 0.02, 0x8a5e35, 0, y, d / 2 - 0.04);
      ball(g, 0.03, 0xd4af37, 0, y, d / 2 - 0.02, 6);
    }
    legs(g, w - 0.1, d - 0.1, 0.1, DARK, 0.04);
  },
  nightstand: (g) => {
    bx(g, 0.5, 0.5, 0.45, 0xa87a4a, 0, 0.3, 0);
    bx(g, 0.54, 0.04, 0.49, DARK, 0, 0.57, 0);
    bx(g, 0.4, 0.18, 0.02, 0x8a5e35, 0, 0.4, 0.23);
    ball(g, 0.025, 0xd4af37, 0, 0.4, 0.25, 6);
    legs(g, 0.5, 0.45, 0.06, DARK, 0.03);
  },
  vanity: (g, w, d) => {
    bx(g, w - 0.2, 0.06, d - 0.2, 0xf0e6d8, 0, 0.74, 0);
    bx(g, 0.06, 0.74, d - 0.2, 0xf0e6d8, -(w / 2 - 0.15), 0.37, 0);
    bx(g, 0.06, 0.74, d - 0.2, 0xf0e6d8, w / 2 - 0.15, 0.37, 0);
    bx(g, 0.7, 0.8, 0.04, 0xcfe0ee, 0, 1.2, -d / 2 + 0.15);
    bx(g, 0.78, 0.88, 0.03, 0xd4af37, 0, 1.2, -d / 2 + 0.13);
    cy(g, 0.12, 0.1, 0.04, 0xc0504d, -0.4, 0.78, 0.1, 10);
    bx(g, 0.4, 0.3, 0.4, 0xf0e6d8, 0.1, 0.35, 0.05);
  },
  hamper: (g) => {
    cy(g, 0.26, 0.22, 0.6, 0xc9a66b, 0, 0.3, 0, 12);
    cy(g, 0.28, 0.28, 0.05, 0xb08968, 0, 0.62, 0, 12);
    ball(g, 0.15, 0xffffff, 0, 0.72, 0, 7);
  },
  chest: (g) => {
    bx(g, 0.8, 0.4, 0.5, 0x7a5230, 0, 0.22, 0);
    const lid = cy(g, 0.25, 0.25, 0.8, 0x8a5e35, 0, 0.42, 0, 12);
    lid.rotation.z = Math.PI / 2;
    bx(g, 0.84, 0.05, 0.54, 0xd4af37, 0, 0.18, 0);
    bx(g, 0.1, 0.12, 0.04, 0xd4af37, 0, 0.35, 0.26);
  },
  standmirror: (g) => {
    bx(g, 0.62, 1.6, 0.04, 0xb08968, 0, 0.95, 0);
    bx(g, 0.52, 1.5, 0.02, 0xcfe0ee, 0, 0.95, 0.03, false);
    for (const sx of [-1, 1]) bx(g, 0.04, 0.5, 0.3, DARK, sx * 0.32, 0.12, 0).rotation.z = 0;
  },
  coatrack: (g) => {
    cy(g, 0.03, 0.03, 1.8, DARK, 0, 0.9, 0, 6);
    cy(g, 0.2, 0.22, 0.04, DARK, 0, 0.03, 0, 10);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      bx(g, 0.22, 0.03, 0.03, DARK, Math.cos(a) * 0.1, 1.72, Math.sin(a) * 0.1).rotation.y = -a;
    }
    bx(g, 0.3, 0.55, 0.1, 0x3a6ea5, 0.08, 1.4, 0.06); // un manteau
  },

  // ---------- lits ----------
  bed: (g, w, d, def) => {
    const c = def.tint ?? 0xc0504d;
    bx(g, w - 0.1, 0.3, d - 0.1, DARK, 0, 0.25, 0);
    bx(g, w - 0.25, 0.22, d - 0.3, WHITE, 0, 0.5, 0.05);
    bx(g, w - 0.25, 0.08, d * 0.55, c, 0, 0.64, d * 0.18);
    bx(g, w - 0.1, 0.95, 0.1, WOOD, 0, 0.65, -d / 2 + 0.1);
    const n = w >= 3 ? 3 : 2;
    for (let i = 0; i < n; i++) bx(g, 0.5, 0.12, 0.35, 0xffffff, (i - (n - 1) / 2) * 0.8 * (w >= 3 ? 1 : 0.55), 0.68, -d / 2 + 0.55);
  },
  bunk: (g, w, d) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.1, 2.0, 0.1, WOOD, sx * (w / 2 - 0.1), 1.0, sz * (d / 2 - 0.1));
    for (const y of [0.4, 1.35]) {
      bx(g, w - 0.2, 0.1, d - 0.2, DARK, 0, y, 0);
      bx(g, w - 0.35, 0.18, d - 0.4, y > 1 ? 0x4a82c0 : 0xc0504d, 0, y + 0.14, 0);
      bx(g, 0.5, 0.1, 0.35, 0xffffff, 0, y + 0.28, -d / 2 + 0.45);
    }
    bx(g, 0.05, 0.9, 0.05, DARK, w / 2 - 0.05, 0.9, d / 2 - 0.25); // échelle
    for (let i = 0; i < 4; i++) bx(g, 0.3, 0.04, 0.04, DARK, w / 2 - 0.05, 0.3 + i * 0.3, d / 2 - 0.25);
  },
  crib: (g, w, d) => {
    bx(g, w - 0.2, 0.08, d - 0.2, 0xf4e4c1, 0, 0.35, 0);
    bx(g, w - 0.3, 0.12, d - 0.35, 0xbfe3ff, 0, 0.45, 0);
    for (const sx of [-1, 1]) {
      bx(g, 0.05, 0.7, d - 0.2, 0xf4e4c1, sx * (w / 2 - 0.12), 0.7, 0);
      for (let i = 0; i < 6; i++) bx(g, 0.025, 0.4, 0.025, 0xf4e4c1, sx * (w / 2 - 0.12), 0.65, -d / 2 + 0.25 + i * ((d - 0.5) / 5));
    }
    bx(g, w - 0.2, 0.9, 0.06, 0xf4e4c1, 0, 0.8, -d / 2 + 0.12);
    bx(g, w - 0.2, 0.6, 0.06, 0xf4e4c1, 0, 0.65, d / 2 - 0.12);
  },
  wardrobe: (g, w, d, def) => {
    const c = def.tint ?? 0x7a5230;
    bx(g, w - 0.1, 2.1, d - 0.1, c, 0, 1.05, 0);
    const doors = Math.max(2, Math.round(w));
    for (let i = 1; i < doors; i++) bx(g, 0.03, 1.9, 0.02, DARK, -w / 2 + 0.05 + (i * (w - 0.1)) / doors, 1.05, d / 2 - 0.04);
    for (let i = 0; i < doors; i += 2) {
      const x = -w / 2 + 0.05 + ((i + 1) * (w - 0.1)) / doors;
      ball(g, 0.04, 0xd4af37, x - 0.12, 1.05, d / 2 - 0.02, 6);
      ball(g, 0.04, 0xd4af37, x + 0.12, 1.05, d / 2 - 0.02, 6);
    }
  },

  // ---------- salon : divertissement et grandes pièces ----------
  shelf: (g, w, d) => {
    bx(g, w - 0.1, 1.9, d - 0.1, WOOD, 0, 0.95, 0);
    const books = [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22];
    const n = Math.round(w * 3.5);
    for (let r = 0; r < 4; r++) {
      bx(g, w - 0.3, 0.05, d - 0.15, DARK, 0, 0.35 + r * 0.45, 0.03);
      for (let i = 0; i < n; i++) bx(g, 0.14, 0.3, 0.22, books[(i + r) % 6]!, -w / 2 + 0.3 + i * ((w - 0.6) / Math.max(1, n - 1)), 0.55 + r * 0.45, 0.06);
    }
  },
  tv: (g, w, d) => {
    bx(g, w - 0.1, 0.5, d - 0.1, DARK, 0, 0.25, 0);
    bx(g, 1.3, 0.75, 0.06, 0x111418, 0, 0.95, 0);
    g.add(box(1.18, 0.63, 0.02, glow(0x2a6bd1, 0.9), 0, 0.95, 0.04, false));
    bx(g, 0.3, 0.2, 0.2, 0x111418, 0, 0.58, 0);
  },
  tvbig: (g, w, d) => {
    bx(g, w - 0.1, 0.45, d - 0.1, 0x2a2e36, 0, 0.23, 0);
    bx(g, 2.5, 1.4, 0.07, 0x0c0e12, 0, 1.3, -0.1);
    const screen = box(2.38, 1.28, 0.02, glow(0x1f5fbf, 1.0), 0, 1.3, -0.05, false);
    g.add(screen);
    for (const sx of [-1, 1]) {
      bx(g, 0.22, 0.9, 0.22, 0x15171c, sx * (w / 2 - 0.2), 0.9, 0.1);
      ball(g, 0.05, 0x777777, sx * (w / 2 - 0.2), 1.1, 0.22, 6);
    }
  },
  fireplace: (g, w, d) => {
    bx(g, w - 0.1, 1.5, d - 0.1, 0xb9b0a1, 0, 0.75, 0);
    bx(g, w + 0.1, 0.12, d + 0.05, 0x8d8579, 0, 1.55, 0);
    bx(g, 1.0, 0.8, 0.1, 0x1c1410, 0, 0.5, d / 2 - 0.08);
    g.add(box(0.7, 0.35, 0.05, glow(0xff7a1a, 1.8), 0, 0.35, d / 2 - 0.05, false));
    g.add(box(0.4, 0.25, 0.05, glow(0xffd23f, 2.1), 0, 0.3, d / 2 - 0.03, false));
    bx(g, 0.5, 0.06, 0.06, 0x3a2a1a, 0, 0.15, d / 2 - 0.02);
  },
  woodstove: (g) => {
    bx(g, 0.6, 0.8, 0.6, 0x23272d, 0, 0.5, 0);
    bx(g, 0.64, 0.06, 0.64, 0x14171b, 0, 0.93, 0);
    g.add(box(0.34, 0.28, 0.04, glow(0xff7a1a, 1.6), 0, 0.55, 0.31, false));
    cy(g, 0.07, 0.07, 1.3, 0x23272d, 0, 1.55, -0.15, 8);
    legs(g, 0.6, 0.6, 0.12, 0x14171b, 0.04);
  },
  piano: (g, w, d) => {
    bx(g, w - 0.1, 1.25, d - 0.2, 0x15151a, 0, 0.7, -0.05);
    bx(g, w - 0.1, 0.08, 0.5, 0x15151a, 0, 0.82, 0.3);
    bx(g, w - 0.3, 0.05, 0.28, 0xf4f1ea, 0, 0.88, 0.32, false);
    for (let i = 0; i < 14; i++) bx(g, 0.04, 0.04, 0.16, 0x111111, -w / 2 + 0.32 + i * ((w - 0.64) / 13) + 0.08, 0.93, 0.28, false);
    bx(g, w - 0.1, 0.5, 0.06, 0x24242b, 0, 1.1, 0.15);
    for (const sx of [-1, 1]) bx(g, 0.08, 0.7, 0.08, 0x15151a, sx * (w / 2 - 0.1), 0.35, 0.3);
    cy(g, 0.22, 0.22, 0.05, 0x15151a, 0, 0.25, 0.55, 8); // tabouret
    cy(g, 0.03, 0.03, 0.3, 0x15151a, 0, 0.1, 0.55, 6);
  },
  gramophone: (g) => {
    bx(g, 0.5, 0.5, 0.5, 0x7a4a2a, 0, 0.5, 0);
    cy(g, 0.2, 0.2, 0.02, 0x15151a, 0, 0.76, 0, 14);
    cy(g, 0.02, 0.02, 0.4, METAL, 0.18, 0.95, 0, 5);
    const horn = new T.Mesh(new T.ConeGeometry(0.34, 0.5, 14, 1, true), new T.MeshStandardMaterial({ color: 0xd4af37, side: T.DoubleSide, roughness: 0.4, metalness: 0.5 }));
    horn.position.set(-0.05, 1.2, 0);
    horn.rotation.z = -Math.PI * 0.6;
    g.add(horn);
    legs(g, 0.5, 0.5, 0.25, DARK, 0.04);
  },
  grandfather: (g) => {
    bx(g, 0.55, 1.9, 0.4, 0x6e4528, 0, 1.0, 0);
    bx(g, 0.65, 0.1, 0.5, DARK, 0, 2.0, 0);
    bx(g, 0.42, 0.42, 0.03, 0xfbf7ea, 0, 1.65, 0.21, false);
    bx(g, 0.04, 0.16, 0.02, 0x222222, 0, 1.7, 0.23, false);
    bx(g, 0.1, 0.03, 0.02, 0x222222, 0.04, 1.66, 0.23, false);
    cy(g, 0.07, 0.07, 0.02, 0xd4af37, 0, 0.95, 0.21, 10).rotation.x = Math.PI / 2;
    bx(g, 0.3, 0.7, 0.03, 0x2a1810, 0, 0.9, 0.2, false);
  },

  // ---------- cuisine et salle de bain ----------
  fridge: (g) => {
    bx(g, 0.8, 1.9, 0.75, 0xf1f4f6, 0, 0.97, 0);
    bx(g, 0.8, 0.02, 0.02, 0x9aa3ad, 0, 1.28, 0.38, false);
    bx(g, 0.04, 0.5, 0.05, 0x9aa3ad, 0.3, 1.55, 0.4);
    bx(g, 0.04, 0.7, 0.05, 0x9aa3ad, 0.3, 0.8, 0.4);
  },
  oven: (g) => {
    bx(g, 0.85, 0.92, 0.75, 0xe6e8ea, 0, 0.47, 0);
    bx(g, 0.85, 0.04, 0.75, 0x23272d, 0, 0.94, 0);
    bx(g, 0.6, 0.4, 0.03, 0x23272d, 0, 0.45, 0.38, false);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) cy(g, 0.11, 0.11, 0.02, 0x555a60, sx * 0.2, 0.97, sz * 0.18, 12);
    for (let i = 0; i < 4; i++) cy(g, 0.03, 0.03, 0.04, 0x15171c, -0.27 + i * 0.18, 0.8, 0.37, 8).rotation.x = Math.PI / 2;
  },
  kitchensink: (g, w, d) => {
    bx(g, w - 0.1, 0.88, d - 0.1, 0xd9cdb8, 0, 0.45, 0);
    bx(g, w - 0.05, 0.05, d - 0.05, 0x8d8579, 0, 0.9, 0);
    bx(g, 0.7, 0.04, 0.4, 0xaab4bd, -0.35, 0.93, 0.02, false);
    cy(g, 0.025, 0.025, 0.3, METAL, -0.35, 1.08, -0.2, 6);
    bx(g, 0.18, 0.025, 0.025, METAL, -0.35, 1.22, -0.12);
    for (const sx of [-1, 1]) bx(g, 0.7, 0.55, 0.02, 0xc8bba2, sx * 0.5 - 0 + 0.1, 0.45, d / 2 - 0.04, false);
  },
  counter: (g, w, d) => {
    bx(g, w - 0.1, 0.88, d - 0.1, 0xd9cdb8, 0, 0.45, 0);
    bx(g, w - 0.05, 0.05, d - 0.05, 0x6e4528, 0, 0.9, 0);
    for (const sx of [-1, 1]) {
      bx(g, w / 2 - 0.2, 0.55, 0.02, 0xc8bba2, sx * (w / 4), 0.45, d / 2 - 0.04, false);
      ball(g, 0.025, 0xd4af37, sx * (w / 4) + 0.12, 0.6, d / 2 - 0.02, 6);
    }
    cy(g, 0.12, 0.1, 0.1, 0xc0504d, -0.4, 0.98, 0, 10); // un bol
    bx(g, 0.28, 0.02, 0.2, 0xe8e0cc, 0.4, 0.93, 0, false); // une planche à découper
  },
  island: (g, w, d) => {
    bx(g, w - 0.2, 0.86, d - 0.2, 0x3d5a80, 0, 0.45, 0);
    bx(g, w, 0.06, d, 0xe8e0cc, 0, 0.92, 0);
    for (let i = 0; i < 2; i++) cy(g, 0.17, 0.17, 0.05, 0x8a5e35, -0.5 + i * 1.0, 0.62, d / 2 + 0.28, 10);
    for (let i = 0; i < 2; i++) cy(g, 0.03, 0.03, 0.55, DARK, -0.5 + i * 1.0, 0.3, d / 2 + 0.28, 5);
  },
  washer: (g) => {
    bx(g, 0.75, 0.9, 0.7, 0xf1f4f6, 0, 0.47, 0);
    cy(g, 0.23, 0.23, 0.04, 0x9aa3ad, 0, 0.45, 0.36, 18).rotation.x = Math.PI / 2;
    cy(g, 0.19, 0.19, 0.04, 0x4a82c0, 0, 0.45, 0.37, 18).rotation.x = Math.PI / 2;
    bx(g, 0.5, 0.08, 0.03, 0x9aa3ad, 0, 0.82, 0.36, false);
  },
  bathtub: (g, w, d) => {
    bx(g, w - 0.1, 0.55, d - 0.1, 0xf4f6f7, 0, 0.3, 0);
    bx(g, w - 0.4, 0.06, d - 0.4, 0x7cc4ea, 0, 0.55, 0, false);
    legs(g, w - 0.2, d - 0.2, 0.06, 0xd4af37, 0.05);
    cy(g, 0.025, 0.025, 0.3, METAL, -w / 2 + 0.2, 0.7, 0, 6);
    bx(g, 0.04, 0.04, 0.2, METAL, -w / 2 + 0.2, 0.85, 0.08);
  },
  washbasin: (g) => {
    cy(g, 0.07, 0.1, 0.7, 0xf4f6f7, 0, 0.35, 0, 10);
    cy(g, 0.3, 0.2, 0.18, 0xf4f6f7, 0, 0.8, 0, 14);
    cy(g, 0.02, 0.02, 0.2, METAL, 0, 1.0, -0.15, 6);
    bx(g, 0.04, 0.04, 0.14, METAL, 0, 1.08, -0.08);
  },
  toilet: (g) => {
    bx(g, 0.4, 0.4, 0.5, 0xf4f6f7, 0, 0.22, 0.05);
    bx(g, 0.42, 0.5, 0.18, 0xf4f6f7, 0, 0.62, -0.22);
    bx(g, 0.34, 0.04, 0.4, 0xe8e0cc, 0, 0.45, 0.08);
    cy(g, 0.03, 0.03, 0.02, METAL, 0, 0.88, -0.22, 6);
  },

  // ---------- bureau ----------
  desk: (g, w, d) => {
    bx(g, w - 0.1, 0.06, d - 0.1, 0xb08968, 0, 0.74, 0);
    for (const sx of [-1, 1]) bx(g, 0.06, 0.72, d - 0.15, DARK, sx * (w / 2 - 0.12), 0.36, 0);
    bx(g, 0.5, 0.5, d - 0.2, 0x8a5e35, w / 2 - 0.45, 0.55, 0);
    for (const y of [0.42, 0.65]) bx(g, 0.4, 0.15, 0.02, 0x6e4528, w / 2 - 0.45, y, d / 2 - 0.08, false);
    bx(g, 0.3, 0.02, 0.2, 0xc0392b, -0.3, 0.78, 0, false); // un sous-main
    bx(g, 0.1, 0.1, 0.1, 0xffffff, -0.6, 0.82, -0.2); // un pot à crayons
  },
  deskpc: (g, w, d) => {
    BUILDERS['desk']!(g, w, d, { tint: 0 } as FurnitureDef, 3);
    bx(g, 0.6, 0.4, 0.05, 0x15171c, -0.1, 1.0, -0.15);
    g.add(box(0.54, 0.34, 0.02, glow(0x7cc4ff, 0.9), -0.1, 1.0, -0.12, false));
    cy(g, 0.04, 0.06, 0.12, 0x15171c, -0.1, 0.83, -0.15, 6);
    bx(g, 0.42, 0.02, 0.15, 0x2a2e36, -0.1, 0.78, 0.1, false); // clavier
    bx(g, 0.06, 0.03, 0.09, 0x2a2e36, 0.2, 0.78, 0.1, false); // souris
    bx(g, 0.2, 0.42, 0.4, 0x23272d, 0.7, 0.99, -0.05); // unité centrale
    g.add(box(0.03, 0.03, 0.01, glow(0x5cdb7c, 2), 0.7, 1.1, 0.16, false));
  },
  computer: (g) => {
    bx(g, 0.8, 0.05, 0.5, 0xc9c0b0, 0, 0.74, 0);
    legs(g, 0.8, 0.5, 0.72, METAL, 0.03);
    bx(g, 0.55, 0.38, 0.05, 0x15171c, 0, 1.05, -0.1);
    g.add(box(0.5, 0.33, 0.02, glow(0x7cc4ff, 0.9), 0, 1.05, -0.07, false));
    cy(g, 0.04, 0.05, 0.1, 0x15171c, 0, 0.82, -0.1, 6);
    bx(g, 0.4, 0.02, 0.14, 0x2a2e36, 0, 0.78, 0.12, false);
    bx(g, 0.2, 0.42, 0.4, 0x23272d, 0.55, 0.28, 0.0);
  },
  printer: (g) => {
    bx(g, 0.5, 0.45, 0.4, 0xc9c0b0, 0, 0.3, 0);
    bx(g, 0.45, 0.08, 0.38, 0xe8e0cc, 0, 0.55, 0);
    bx(g, 0.34, 0.01, 0.25, 0xffffff, 0, 0.6, 0.05, false);
    legs(g, 0.5, 0.4, 0.08, DARK, 0.03);
  },
  filing: (g) => {
    bx(g, 0.5, 1.3, 0.55, 0x7d8896, 0, 0.67, 0);
    for (const y of [0.3, 0.65, 1.0]) {
      bx(g, 0.42, 0.28, 0.02, 0x6a7583, 0, y, 0.28, false);
      bx(g, 0.14, 0.04, 0.03, 0xe8e0cc, 0, y + 0.04, 0.3, false);
    }
  },
  bookstack: (g) => {
    const cols = [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f, 0x8e44ad];
    for (let i = 0; i < 5; i++) bx(g, 0.5 - i * 0.03, 0.09, 0.35, cols[i]!, (i % 2) * 0.04, 0.05 + i * 0.095, (i % 3) * 0.02).rotation.y = i * 0.35;
  },
  globe: (g) => {
    cy(g, 0.16, 0.2, 0.05, DARK, 0, 0.03, 0, 10);
    cy(g, 0.02, 0.02, 0.5, DARK, 0, 0.3, 0, 6);
    const earth = sphere(0.3, new T.MeshStandardMaterial({ color: 0x3a7ec7, roughness: 0.6 }), 0, 0.85, 0, 14);
    g.add(earth);
    for (const [x, y, z, s] of [[0.18, 0.95, 0.15, 0.1], [-0.15, 0.8, 0.2, 0.12], [0.05, 0.72, -0.25, 0.1]] as const) g.add(sphere(s, mat(0x5aa04a), x, y, z, 6));
  },
  telescope: (g) => {
    for (const a of [0, 2.1, 4.2]) bx(g, 0.04, 1.1, 0.04, DARK, Math.cos(a) * 0.2, 0.55, Math.sin(a) * 0.2).rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2);
    const tube = cyl(0.07, 0.1, 1.0, mat(0xe8e0cc), 0, 1.25, 0, 12);
    tube.rotation.x = Math.PI / 2.8;
    g.add(tube);
    const eye = cyl(0.045, 0.045, 0.15, mat(0x222831), 0, 0.95, -0.35, 8);
    eye.rotation.x = Math.PI / 2.8;
    g.add(eye);
  },
  easel: (g) => {
    for (const a of [-0.3, 0.3]) bx(g, 0.05, 1.7, 0.05, WOOD, a, 0.85, 0.1).rotation.z = a * -0.2;
    bx(g, 0.05, 1.6, 0.05, WOOD, 0, 0.8, -0.35).rotation.x = -0.2;
    bx(g, 0.6, 0.45, 0.04, WHITE, 0, 1.05, 0.15);
    bx(g, 0.5, 0.3, 0.01, 0x7ab8e0, 0, 1.08, 0.18, false);
    bx(g, 0.2, 0.12, 0.01, 0x5aa04a, -0.1, 0.98, 0.19, false);
    bx(g, 0.7, 0.04, 0.2, WOOD, 0, 0.7, 0.2);
  },

  // ---------- tapis ----------
  rug: (g, w, d, def) => {
    const c = def.tint ?? 0xb23a48, c2 = def.tint2 ?? 0xf4e4b8;
    bx(g, w - 0.1, 0.03, d - 0.1, c, 0, 0.02, 0, false);
    bx(g, w - 0.5, 0.035, d - 0.5, c2, 0, 0.025, 0, false);
    bx(g, w - 0.9, 0.04, Math.max(0.12, d - 0.9), c, 0, 0.03, 0, false);
  },
  rugstripe: (g, w, d, def) => {
    const n = 7;
    for (let i = 0; i < n; i++) bx(g, (w - 0.1) / n, 0.03, d - 0.1, i % 2 ? (def.tint2 ?? 0xfff3d6) : (def.tint ?? 0xe9a23b), -(w - 0.1) / 2 + ((i + 0.5) * (w - 0.1)) / n, 0.02, 0, false);
  },
  ruground: (g, w, _d, def) => {
    cy(g, w / 2 - 0.05, w / 2 - 0.05, 0.03, def.tint ?? 0xd1763d, 0, 0.02, 0, 28);
    cy(g, w / 2 - 0.3, w / 2 - 0.3, 0.035, def.tint2 ?? 0xf7dcb8, 0, 0.025, 0, 28);
    cy(g, w / 2 - 0.6, w / 2 - 0.6, 0.04, def.tint ?? 0xd1763d, 0, 0.03, 0, 28);
  },
  rugstar: (g, w, d, def) => {
    bx(g, w - 0.1, 0.03, d - 0.1, def.tint ?? 0x2c3e73, 0, 0.02, 0, false);
    for (let i = 0; i < 4; i++) bx(g, w - 0.7, 0.035, 0.22, def.tint2 ?? 0xffd23f, 0, 0.026 + i * 0.001, 0, false).rotation.y = (i * Math.PI) / 4;
  },
  rugchecker: (g, w, d, def) => {
    const n = 4;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) bx(g, (w - 0.1) / n, 0.03, (d - 0.1) / n, (i + j) % 2 ? (def.tint2 ?? 0xeeeeee) : (def.tint ?? 0x222831), -(w - 0.1) / 2 + ((i + 0.5) * (w - 0.1)) / n, 0.02, -(d - 0.1) / 2 + ((j + 0.5) * (d - 0.1)) / n, false);
  },
  rugfur: (g, w) => {
    const s = sphere(w / 2 - 0.1, mat(0xf4f1ea), 0, 0.02, 0, 14);
    s.scale.set(1, 0.06, 0.9);
    g.add(s);
    for (let i = 0; i < 7; i++) {
      const t = sphere(0.18, mat(0xffffff), Math.cos(i) * (w / 2 - 0.4), 0.03, Math.sin(i) * (w / 2 - 0.45), 6);
      t.scale.y = 0.3;
      g.add(t);
    }
  },
  rugmat: (g, w, d) => {
    bx(g, w - 0.3, 0.04, d - 0.5, 0x8d6a3a, 0, 0.025, 0, false);
    bx(g, w - 0.45, 0.045, d - 0.65, 0xb08968, 0, 0.03, 0, false);
  },

  // ---------- lumières ----------
  lamp: (g) => {
    cy(g, 0.18, 0.2, 0.05, DARK, 0, 0.03, 0, 10);
    cy(g, 0.025, 0.025, 1.4, 0x3a3a3a, 0, 0.75, 0, 6);
    const shade = new T.Mesh(new T.CylinderGeometry(0.16, 0.28, 0.32, 12, 1, true), new T.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffd27a, emissiveIntensity: 1.3, side: T.DoubleSide }));
    shade.position.y = 1.55;
    g.add(shade);
    g.add(sphere(0.07, glow(0xfff1c9, 2.2), 0, 1.5, 0, 8));
  },
  lamparc: (g) => {
    cy(g, 0.22, 0.25, 0.06, 0x2a2e36, 0, 0.03, 0, 12);
    cy(g, 0.02, 0.02, 1.7, METAL, -0.3, 0.9, 0, 6);
    bx(g, 0.7, 0.03, 0.03, METAL, 0.0, 1.75, 0).rotation.z = -0.15;
    const shade = new T.Mesh(new T.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffd27a, emissiveIntensity: 1.3, side: T.DoubleSide }));
    shade.position.set(0.35, 1.62, 0);
    shade.rotation.x = Math.PI;
    g.add(shade);
    g.add(sphere(0.06, glow(0xfff1c9, 2.2), 0.35, 1.58, 0, 8));
  },
  lamptable: (g) => {
    cy(g, 0.22, 0.22, 0.04, 0x7a4a2a, 0, 0.4, 0, 12);
    cy(g, 0.03, 0.03, 0.38, DARK, 0, 0.2, 0, 6);
    cy(g, 0.16, 0.16, 0.03, DARK, 0, 0.02, 0, 10);
    cy(g, 0.03, 0.07, 0.22, 0xd4af37, 0, 0.52, 0, 8);
    const shade = new T.Mesh(new T.CylinderGeometry(0.12, 0.2, 0.26, 12, 1, true), new T.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffd27a, emissiveIntensity: 1.2, side: T.DoubleSide }));
    shade.position.y = 0.78;
    g.add(shade);
    g.add(sphere(0.05, glow(0xfff1c9, 2.2), 0, 0.74, 0, 6));
  },
  lantern: (g) => {
    cy(g, 0.17, 0.2, 0.04, 0x2a2e36, 0, 0.03, 0, 6);
    cy(g, 0.17, 0.17, 0.04, 0x2a2e36, 0, 0.68, 0, 6);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) bx(g, 0.03, 0.62, 0.03, 0x2a2e36, sx * 0.14, 0.36, sz * 0.14);
    g.add(box(0.24, 0.5, 0.24, new T.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffc860, emissiveIntensity: 1.1, transparent: true, opacity: 0.8 }), 0, 0.36, 0, false));
    g.add(sphere(0.07, glow(0xffd27a, 2.4), 0, 0.3, 0, 6));
    bx(g, 0.2, 0.04, 0.04, 0x2a2e36, 0, 0.82, 0);
  },
  candelabra: (g) => {
    cy(g, 0.14, 0.18, 0.06, 0xd4af37, 0, 0.03, 0, 10);
    cy(g, 0.025, 0.025, 0.9, 0xd4af37, 0, 0.5, 0, 6);
    bx(g, 0.5, 0.03, 0.03, 0xd4af37, 0, 0.85, 0);
    for (const sx of [-0.25, 0, 0.25]) {
      cy(g, 0.025, 0.025, 0.16, 0xfff1d0, sx, 0.97, 0, 6);
      g.add(sphere(0.03, glow(0xffb347, 2.6), sx, 1.09, 0, 5));
    }
  },
  chandelier: (g, w, _d, _def, h) => {
    const s = w >= 2 ? 1.6 : 1;
    cy(g, 0.015, 0.015, 0.9, 0x3a3a3a, 0, h - 0.45, 0, 5);
    cy(g, 0.12 * s, 0.12 * s, 0.05, 0xd4af37, 0, h - 0.92, 0, 10);
    const ring = new T.Mesh(new T.TorusGeometry(0.32 * s, 0.025, 6, 20), mat(0xd4af37));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = h - 1.05;
    g.add(ring);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.add(sphere(0.045, glow(0xfff1c9, 2.4), Math.cos(a) * 0.32 * s, h - 1.0, Math.sin(a) * 0.32 * s, 5));
      g.add(sphere(0.035, new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.8, roughness: 0.1 }), Math.cos(a) * 0.32 * s, h - 1.2, Math.sin(a) * 0.32 * s, 5));
    }
    g.add(sphere(0.1 * s, glow(0xffe7b0, 1.6), 0, h - 1.0, 0, 8));
  },
  pendant: (g, _w, _d, _def, h) => {
    cy(g, 0.01, 0.01, 1.0, 0x222222, 0, h - 0.5, 0, 4);
    const shade = new T.Mesh(new T.ConeGeometry(0.28, 0.28, 14, 1, true), new T.MeshStandardMaterial({ color: 0xe9a23b, side: T.DoubleSide, emissive: 0xffb347, emissiveIntensity: 0.5 }));
    shade.position.y = h - 1.1;
    g.add(shade);
    g.add(sphere(0.07, glow(0xfff1c9, 2.4), 0, h - 1.12, 0, 6));
  },
  paperlantern: (g, _w, _d, _def, h) => {
    cy(g, 0.01, 0.01, 0.6, 0x222222, 0, h - 0.3, 0, 4);
    const lamp = sphere(0.3, new T.MeshStandardMaterial({ color: 0xfff0d6, emissive: 0xffd27a, emissiveIntensity: 1.1, roughness: 0.9 }), 0, h - 0.9, 0, 12);
    lamp.scale.y = 1.15;
    g.add(lamp);
    cy(g, 0.3, 0.3, 0.012, 0xc0392b, 0, h - 0.9, 0, 14);
    cy(g, 0.08, 0.08, 0.03, 0xc0392b, 0, h - 0.57, 0, 8);
  },
  fan: (g, _w, _d, _def, h) => {
    cy(g, 0.02, 0.02, 0.2, METAL, 0, h - 0.1, 0, 5);
    cy(g, 0.12, 0.12, 0.12, 0xe8e0cc, 0, h - 0.26, 0, 10);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      bx(g, 0.62, 0.015, 0.14, 0xb08968, Math.cos(a) * 0.35, h - 0.3, -Math.sin(a) * 0.35, false).rotation.y = a;
    }
    g.add(sphere(0.07, glow(0xfff1c9, 1.8), 0, h - 0.36, 0, 6));
  },
  disco: (g, _w, _d, _def, h) => {
    cy(g, 0.008, 0.008, 0.7, 0x222222, 0, h - 0.35, 0, 4);
    const ballMesh = sphere(0.28, new T.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.9, roughness: 0.12, flatShading: true, emissive: 0x6677aa, emissiveIntensity: 0.4 }), 0, h - 0.98, 0, 8);
    g.add(ballMesh);
    for (const [c, a] of [[0xff5a7a, 0], [0x5ac8fa, 2], [0xffd23f, 4]] as const) g.add(sphere(0.05, glow(c, 2.5), Math.cos(a) * 0.3, h - 0.98 + Math.sin(a) * 0.2, Math.sin(a) * 0.3, 5));
  },
  sconce: (g, _w, d) => {
    const z = -d / 2;
    bx(g, 0.16, 0.22, 0.04, 0xd4af37, 0, 1.9, z + 0.03);
    cy(g, 0.02, 0.02, 0.12, 0xd4af37, 0, 1.9, z + 0.1, 6).rotation.x = Math.PI / 2;
    const shade = new T.Mesh(new T.CylinderGeometry(0.1, 0.14, 0.22, 10, 1, true), new T.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffd27a, emissiveIntensity: 1.3, side: T.DoubleSide }));
    shade.position.set(0, 2.0, z + 0.2);
    g.add(shade);
    g.add(sphere(0.05, glow(0xfff1c9, 2.2), 0, 1.98, z + 0.2, 6));
  },
  stringlights: (g, w, d) => {
    const z = -d / 2 + 0.06;
    const cols = [0xff5a7a, 0xffd23f, 0x5ac8fa, 0x7be08f, 0xc07bff];
    const pts: T.Vector3[] = [];
    for (let i = 0; i <= 12; i++) pts.push(new T.Vector3(-w / 2 + 0.1 + (i / 12) * (w - 0.2), 2.75 - Math.sin((i / 12) * Math.PI) * 0.3, z));
    g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, 0.012, 4), mat(0x222222)));
    for (let i = 0; i < 12; i++) g.add(sphere(0.045, glow(cols[i % cols.length]!, 2.4), pts[i]!.x + (pts[i + 1]!.x - pts[i]!.x) / 2, (pts[i]!.y + pts[i + 1]!.y) / 2 - 0.05, z + 0.02, 5));
  },
  neon: (g, w, d) => {
    const tex = cached('neon', 256, 128, (c, cw, ch) => {
      c.clearRect(0, 0, cw, ch);
      c.strokeStyle = '#ff4fa3';
      c.lineWidth = 10;
      c.shadowColor = '#ff4fa3';
      c.shadowBlur = 18;
      c.beginPath();
      c.moveTo(128, 100);
      c.bezierCurveTo(30, 50, 70, 10, 128, 42);
      c.bezierCurveTo(186, 10, 226, 50, 128, 100);
      c.stroke();
    });
    bx(g, w - 0.2, 0.9, 0.04, 0x1a1626, 0, 1.9, -d / 2 + 0.03);
    const m = new T.MeshBasicMaterial({ map: tex, transparent: true });
    const p = new T.Mesh(new T.PlaneGeometry(w - 0.3, 0.8), m);
    p.position.set(0, 1.9, -d / 2 + 0.06);
    g.add(p);
  },

  // ---------- plantes ----------
  plant: (g) => {
    pot(g);
    leaves(g, 5, 0.2, 0.6, 0.14, [0x3f9a4d, 0x2f7d32]);
  },
  cactus: (g) => {
    pot(g, 0xc9763d, 0.2, 0.28);
    cy(g, 0.11, 0.12, 0.6, 0x4a8f4a, 0, 0.55, 0, 8);
    ball(g, 0.11, 0x4a8f4a, 0, 0.85, 0);
    cy(g, 0.06, 0.06, 0.22, 0x4a8f4a, 0.17, 0.62, 0, 6).rotation.z = 0;
    ball(g, 0.06, 0x4a8f4a, 0.17, 0.75, 0, 6);
    ball(g, 0.03, 0xff5a7a, 0, 0.95, 0, 5);
  },
  monstera: (g) => {
    pot(g, 0x8a6a4a, 0.26, 0.4);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      bx(g, 0.03, 0.6, 0.03, 0x3f7f3a, Math.cos(a) * 0.08, 0.7, Math.sin(a) * 0.08).rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
      const leaf = sphere(0.22, mat(i % 2 ? 0x2f7d32 : 0x3f9a4d), Math.cos(a) * 0.32, 1.0 + (i % 3) * 0.1, Math.sin(a) * 0.32, 6);
      leaf.scale.set(1, 0.18, 0.8);
      leaf.rotation.y = -a;
      g.add(leaf);
    }
  },
  fern: (g) => {
    pot(g, 0x6e4a2e, 0.22, 0.3);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const frond = bx(g, 0.07, 0.03, 0.6, 0x3a8f3a, Math.cos(a) * 0.2, 0.52 + (i % 2) * 0.08, Math.sin(a) * 0.2);
      frond.rotation.set(-0.5, -a + Math.PI / 2, 0);
    }
  },
  bonsai: (g) => {
    bx(g, 0.5, 0.1, 0.35, 0x6e4a2e, 0, 0.1, 0);
    bx(g, 0.4, 0.04, 0.28, 0x4a3320, 0, 0.17, 0);
    cy(g, 0.04, 0.06, 0.4, 0x5a3b24, 0, 0.38, 0, 6).rotation.z = 0.2;
    for (const [x, y, z, r] of [[0.0, 0.68, 0, 0.2], [-0.15, 0.55, 0.05, 0.15], [0.17, 0.52, -0.03, 0.14]] as const) ball(g, r, 0x3f9a4d, x, y, z, 7);
  },
  palm: (g) => {
    pot(g, 0xb5651d, 0.28, 0.4);
    cy(g, 0.05, 0.08, 1.2, 0x7a5a3a, 0, 1.0, 0, 6);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const frond = bx(g, 0.1, 0.03, 0.62, i % 2 ? 0x2f7d32 : 0x3f9a4d, Math.cos(a) * 0.27, 1.7, Math.sin(a) * 0.27);
      frond.rotation.set(0.5, -a + Math.PI / 2, 0);
    }
  },
  ficus: (g) => {
    pot(g, 0xe8e0cc, 0.27, 0.4);
    cy(g, 0.05, 0.07, 1.0, 0x6e4a2e, 0, 0.9, 0, 6);
    for (const [x, y, z, r] of [[0, 1.65, 0, 0.38], [-0.28, 1.35, 0.1, 0.3], [0.3, 1.3, -0.08, 0.28], [0.05, 1.05, 0.28, 0.25]] as const) ball(g, r, 0x2f8a3d, x, y, z, 8);
  },
  tulips: (g) => {
    pot(g, 0xc9763d, 0.24, 0.26);
    const cols = [0xff5a7a, 0xffd23f, 0xff8a3c, 0xc07bff, 0xff5a7a];
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      const x = Math.cos(a) * 0.1, z = Math.sin(a) * 0.1;
      cy(g, 0.012, 0.012, 0.32, 0x3f8f3a, x, 0.42, z, 4);
      const flower = sphere(0.06, mat(cols[i % cols.length]!), x, 0.6 + (i % 3) * 0.04, z, 6);
      flower.scale.y = 1.4;
      g.add(flower);
    }
  },
  sunflowers: (g) => {
    pot(g, 0xb5651d, 0.26, 0.3);
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.15, h = 0.9 + i * 0.12;
      cy(g, 0.02, 0.02, h, 0x3f8f3a, x, 0.3 + h / 2, 0, 5);
      cy(g, 0.13, 0.13, 0.04, 0xffc107, x, 0.3 + h, 0.02, 12).rotation.x = Math.PI / 2.4;
      cy(g, 0.06, 0.06, 0.05, 0x5a3b24, x, 0.3 + h, 0.04, 8).rotation.x = Math.PI / 2.4;
    }
  },
  orchid: (g) => {
    pot(g, 0xf4f1ea, 0.15, 0.22);
    cy(g, 0.012, 0.012, 0.6, 0x4a8f4a, 0, 0.5, 0, 4).rotation.z = 0.1;
    for (let i = 0; i < 5; i++) ball(g, 0.055, i % 2 ? 0xffd1e8 : 0xff8fc7, 0.06 + i * 0.012, 0.42 + i * 0.1, 0, 6);
    for (const sx of [-1, 1]) {
      const l = sphere(0.14, mat(0x3f9a4d), sx * 0.14, 0.3, 0, 6);
      l.scale.set(1, 0.2, 0.5);
      g.add(l);
    }
  },
  bamboo: (g) => {
    cy(g, 0.22, 0.2, 0.28, 0x2f3f4a, 0, 0.14, 0, 10);
    for (let i = 0; i < 5; i++) {
      const x = Math.cos(i * 1.3) * 0.1, z = Math.sin(i * 1.3) * 0.1, hh = 1.2 + (i % 3) * 0.3;
      cy(g, 0.025, 0.025, hh, 0x7aa84a, x, 0.28 + hh / 2, z, 6);
      for (let k = 1; k < 4; k++) cy(g, 0.03, 0.03, 0.015, 0x5e8a38, x, 0.28 + (hh * k) / 4, z, 6);
      ball(g, 0.1, 0x6fbf5a, x, 0.28 + hh, z, 5);
    }
  },
  lemontree: (g) => {
    pot(g, 0xc9763d, 0.3, 0.42);
    cy(g, 0.05, 0.07, 0.8, 0x6e4a2e, 0, 0.8, 0, 6);
    for (const [x, y, z, r] of [[0, 1.45, 0, 0.42], [-0.3, 1.2, 0.1, 0.28], [0.3, 1.2, -0.1, 0.28]] as const) ball(g, r, 0x2f8a3d, x, y, z, 8);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1;
      const lemon = sphere(0.07, mat(0xffe135), Math.cos(a) * 0.38, 1.2 + (i % 3) * 0.15, Math.sin(a) * 0.38, 6);
      lemon.scale.x = 1.25;
      g.add(lemon);
    }
  },
  xmastree: (g) => {
    cy(g, 0.07, 0.07, 0.25, 0x5a3b24, 0, 0.12, 0, 6);
    for (let i = 0; i < 4; i++) {
      const cone = new T.Mesh(new T.ConeGeometry(0.5 - i * 0.1, 0.65, 10), mat(i % 2 ? 0x2f7d32 : 0x1f6b2a));
      cone.position.y = 0.55 + i * 0.42;
      g.add(cone);
    }
    const cols = [0xff4040, 0xffd23f, 0x4aa8ff, 0xff8a3c];
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4, y = 0.45 + (i / 12) * 1.4, r = 0.45 - (y - 0.4) * 0.28;
      g.add(sphere(0.05, glow(cols[i % 4]!, 1.8), Math.cos(a) * r, y, Math.sin(a) * r, 5));
    }
    g.add(sphere(0.09, glow(0xffd23f, 2.4), 0, 2.15, 0, 6));
  },
  bigvase: (g) => {
    const v = new T.Mesh(new T.LatheGeometry([0.18, 0.2, 0.28, 0.3, 0.22, 0.12, 0.14, 0.2].map((r, i) => new T.Vector2(r, i * 0.12)), 12), mat(0x3a6ea5));
    g.add(v);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3;
      cy(g, 0.012, 0.012, 0.7, 0x6e8a3a, Math.cos(a) * 0.06, 1.2, Math.sin(a) * 0.06, 4).rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
      ball(g, 0.08, [0xffd23f, 0xff8a3c, 0xffffff][i % 3]!, Math.cos(a) * 0.2, 1.55, Math.sin(a) * 0.2, 6);
    }
  },
  planterbox: (g, w, d) => {
    bx(g, w - 0.2, 0.4, d - 0.4, 0x8a5e35, 0, 0.22, 0);
    bx(g, w - 0.3, 0.04, d - 0.5, 0x4a3320, 0, 0.42, 0, false);
    const cols = [0xff5a7a, 0xffd23f, 0xc07bff, 0xffffff];
    for (let i = 0; i < 8; i++) {
      const x = -w / 2 + 0.25 + i * ((w - 0.5) / 7);
      ball(g, 0.11, 0x3f9a4d, x, 0.55, (i % 2) * 0.08 - 0.04, 6);
      ball(g, 0.06, cols[i % 4]!, x, 0.68, (i % 2) * 0.08 - 0.04, 5);
    }
  },
  hangingplant: (g, _w, _d, _def, h) => {
    for (const a of [0, 2.1, 4.2]) cy(g, 0.008, 0.008, 0.8, 0x7a5a3a, Math.cos(a) * 0.1, h - 0.4, Math.sin(a) * 0.1, 3);
    cy(g, 0.18, 0.12, 0.2, 0xb5651d, 0, h - 0.9, 0, 10);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      cy(g, 0.02, 0.02, 0.35 + (i % 3) * 0.1, 0x3f9a4d, Math.cos(a) * 0.18, h - 1.05 - (i % 3) * 0.05, Math.sin(a) * 0.18, 4);
      ball(g, 0.07, 0x2f8a3d, Math.cos(a) * 0.19, h - 1.25 - (i % 3) * 0.1, Math.sin(a) * 0.19, 5);
    }
    ball(g, 0.2, 0x3f9a4d, 0, h - 0.78, 0, 7);
  },
  wallgarden: (g, w, d) => {
    const z = -d / 2;
    bx(g, w - 0.1, 1.4, 0.1, 0x6e4a2e, 0, 1.5, z + 0.06);
    const cols = [0x2f8a3d, 0x3f9a4d, 0x4aa85a, 0x1f6b2a];
    for (let i = 0; i < 28; i++) {
      const x = -w / 2 + 0.2 + (i % 7) * ((w - 0.4) / 6), y = 0.95 + Math.floor(i / 7) * 0.3;
      const leaf = sphere(0.16, mat(cols[(i * 3) % 4]!), x, y + 0.2, z + 0.16, 6);
      leaf.scale.z = 0.7;
      g.add(leaf);
    }
    for (let i = 0; i < 5; i++) g.add(sphere(0.05, mat([0xff5a7a, 0xffd23f, 0xffffff][i % 3]!), -w / 2 + 0.3 + i * ((w - 0.6) / 4), 1.1 + (i % 3) * 0.35, z + 0.26, 5));
  },

  // ---------- éléments muraux ----------
  curtain: (g, w, d, def) => {
    const z = -d / 2;
    const c = def.tint ?? 0xb23a48;
    const dark = new T.Color(c).multiplyScalar(0.8).getHex();
    cy(g, 0.025, 0.025, w - 0.1, 0x3a2a1a, 0, 2.55, z + 0.1, 6).rotation.z = Math.PI / 2;
    for (const sx of [-1, 1]) ball(g, 0.045, 0xd4af37, sx * (w / 2 - 0.04), 2.55, z + 0.1, 6);
    // un pan de chaque côté de la fenêtre, avec des plis, retenu par une embrasse
    const span = w / 2 - 0.3;
    const strips = 4;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < strips; i++) bx(g, span / strips, 1.95, 0.08, i % 2 ? dark : c, sx * (0.25 + ((i + 0.5) * span) / strips), 1.5, z + 0.12 + (i % 2) * 0.02);
      bx(g, span, 0.05, 0.12, 0xd4af37, sx * (0.25 + span / 2), 1.2, z + 0.15);
    }
  },
  sheer: (g, w, d) => {
    const z = -d / 2;
    cy(g, 0.02, 0.02, w - 0.1, 0x9aa3ad, 0, 2.55, z + 0.1, 6).rotation.z = Math.PI / 2;
    const veil = new T.Mesh(new T.PlaneGeometry(w - 0.2, 1.95), new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false }));
    veil.position.set(0, 1.55, z + 0.12);
    g.add(veil);
    for (let i = 0; i < 6; i++) bx(g, 0.015, 1.95, 0.02, 0xe8f0fa, -w / 2 + 0.2 + i * ((w - 0.4) / 5), 1.55, z + 0.13, false);
  },
  painting: (g, w, d, def) => {
    const pw = w - 0.2, ph = w >= 2 ? 0.95 : 0.8;
    const y = 1.75;
    const frame = def.id === 'painting_abstract' ? 0x222831 : 0x7a5230;
    bx(g, pw + 0.1, ph + 0.1, 0.05, frame, 0, y, -d / 2 + 0.04);
    const kind = def.id.slice('painting_'.length);
    const tex = cached(`painting:${kind}`, 256, w >= 2 ? 128 : 205, (c, cw, ch) => drawPainting(c, cw, ch, kind));
    wallPanel(g, d, pw, ph, y, tex);
    g.children[g.children.length - 1]!.position.z += 0.0;
  },
  photoframes: (g, w, d) => {
    const z = -d / 2 + 0.04;
    const specs: [number, number, number, number, number][] = [[-0.5, 1.8, 0.3, 0.4, 0xd4af37], [0.0, 1.65, 0.4, 0.3, 0x7a5230], [0.5, 1.85, 0.3, 0.3, 0xf4f1ea], [0.05, 2.0, 0.22, 0.28, 0x222831]];
    specs.forEach(([x, y, fw, fh, c], i) => {
      bx(g, fw + 0.06, fh + 0.06, 0.03, c, x * (w / 2 - 0.15), y, z);
      bx(g, fw, fh, 0.01, [0x7ab8e0, 0xe8b88a, 0xa8d5a0, 0xd9b3e0][i]!, x * (w / 2 - 0.15), y, z + 0.02, false);
    });
  },
  wallmirror: (g, _w, d) => {
    bx(g, 0.8, 1.3, 0.05, 0xb08968, 0, 1.6, -d / 2 + 0.04);
    bx(g, 0.68, 1.18, 0.02, 0xcfe0ee, 0, 1.6, -d / 2 + 0.07, false);
    g.add(box(0.22, 1.0, 0.005, new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }), -0.15, 1.6, -d / 2 + 0.085, false));
  },
  roundmirror: (g, _w, d) => {
    const z = -d / 2;
    cy(g, 0.42, 0.42, 0.05, 0xd4af37, 0, 1.7, z + 0.04, 24).rotation.x = Math.PI / 2;
    cy(g, 0.36, 0.36, 0.02, 0xcfe0ee, 0, 1.7, z + 0.07, 24).rotation.x = Math.PI / 2;
  },
  wallclock: (g, _w, d) => {
    const z = -d / 2;
    cy(g, 0.3, 0.3, 0.06, 0x5a3b24, 0, 2.1, z + 0.05, 20).rotation.x = Math.PI / 2;
    cy(g, 0.26, 0.26, 0.02, 0xfbf7ea, 0, 2.1, z + 0.09, 20).rotation.x = Math.PI / 2;
    bx(g, 0.025, 0.16, 0.01, 0x222222, 0, 2.17, z + 0.11, false);
    bx(g, 0.12, 0.025, 0.01, 0x222222, 0.05, 2.1, z + 0.11, false);
  },
  tapestry: (g, w, d) => {
    const z = -d / 2;
    cy(g, 0.02, 0.02, w - 0.1, 0x5a3b24, 0, 2.5, z + 0.05, 6).rotation.z = Math.PI / 2;
    const tex = cached('tapestry', 256, 256, (c, cw, ch) => {
      c.fillStyle = '#7a2d3a';
      c.fillRect(0, 0, cw, ch);
      c.strokeStyle = '#e2c275';
      c.lineWidth = 8;
      c.strokeRect(14, 14, cw - 28, ch - 28);
      c.fillStyle = '#e2c275';
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.moveTo(cw / 2, 40 + i * 62);
        c.lineTo(cw / 2 + 38, 80 + i * 62);
        c.lineTo(cw / 2, 120 + i * 62);
        c.lineTo(cw / 2 - 38, 80 + i * 62);
        c.closePath();
        c.fill();
      }
    });
    wallPanel(g, d, w - 0.3, 1.9, 1.5, tex);
    for (let i = 0; i < 7; i++) bx(g, 0.04, 0.12, 0.02, 0xe2c275, -w / 2 + 0.25 + i * ((w - 0.5) / 6), 0.5, z + 0.07, false);
  },
  wallshelf: (g, w, d) => {
    const z = -d / 2;
    bx(g, w - 0.2, 0.06, 0.28, 0x8a5e35, 0, 1.6, z + 0.15);
    for (const sx of [-1, 1]) bx(g, 0.04, 0.2, 0.2, DARK, sx * (w / 2 - 0.3), 1.5, z + 0.12);
    cy(g, 0.08, 0.06, 0.16, 0x4a82c0, -0.5, 1.72, z + 0.16, 8);
    bx(g, 0.3, 0.2, 0.14, 0xc0392b, 0.1, 1.73, z + 0.16);
    bx(g, 0.26, 0.18, 0.12, 0x27ae60, 0.12, 1.92, z + 0.16);
    ball(g, 0.07, 0x3f9a4d, 0.6, 1.72, z + 0.16, 6);
  },
  pennants: (g, w, d) => {
    const z = -d / 2 + 0.06;
    const cols = [0xe53935, 0xffd23f, 0x4a8fe0, 0x7cb342, 0xff8a3c, 0xc07bff];
    cy(g, 0.008, 0.008, w - 0.1, 0x222222, 0, 2.5, z, 3).rotation.z = Math.PI / 2;
    for (let i = 0; i < 9; i++) {
      const tri = new T.Mesh(new T.ConeGeometry(0.11, 0.3, 3), mat(cols[i % cols.length]!));
      tri.rotation.z = Math.PI;
      tri.position.set(-w / 2 + 0.2 + i * ((w - 0.4) / 8), 2.34, z + 0.02);
      tri.scale.z = 0.2;
      g.add(tri);
    }
  },
  antlers: (g, _w, d) => {
    const z = -d / 2;
    bx(g, 0.4, 0.4, 0.04, 0x5a3b24, 0, 1.9, z + 0.04);
    for (const sx of [-1, 1]) {
      const beam = bx(g, 0.05, 0.6, 0.05, 0xe8dcc0, sx * 0.22, 2.2, z + 0.15);
      beam.rotation.z = sx * -0.5;
      for (const [y, l] of [[2.15, 0.25], [2.32, 0.2]] as const) bx(g, 0.04, l, 0.04, 0xe8dcc0, sx * (0.3 + (y - 2.1) * 0.3), y + 0.05, z + 0.15).rotation.z = sx * -0.9;
    }
    bx(g, 0.2, 0.25, 0.14, 0x8a6a4a, 0, 1.9, z + 0.14);
  },
  poster: (g, _w, d) => {
    const tex = cached('poster', 160, 220, (c, cw, ch) => {
      c.fillStyle = '#1a1a40';
      c.fillRect(0, 0, cw, ch);
      c.fillStyle = '#ffd23f';
      c.font = 'bold 34px "Segoe UI", sans-serif';
      c.textAlign = 'center';
      c.fillText('CINÉMA', cw / 2, 48);
      c.font = '70px "Segoe UI Emoji", "Segoe UI", sans-serif';
      c.fillText('🎬', cw / 2, 135);
      c.font = '20px "Segoe UI", sans-serif';
      c.fillStyle = '#fff';
      c.fillText('Ce soir à Rivecourt', cw / 2, 190);
    });
    bx(g, 0.62, 0.84, 0.02, 0xf4f1ea, 0, 1.7, -d / 2 + 0.03);
    wallPanel(g, d, 0.56, 0.78, 1.7, tex);
  },
  worldmap: (g, w, d) => {
    const tex = cached('map', 256, 128, (c, cw, ch) => {
      c.fillStyle = '#9ed0e6';
      c.fillRect(0, 0, cw, ch);
      c.fillStyle = '#7fbf6a';
      for (const [x, y, rw, rh] of [[30, 30, 60, 50], [100, 20, 50, 40], [105, 70, 40, 45], [170, 25, 70, 55], [200, 85, 35, 25]] as const) {
        c.beginPath();
        c.ellipse(x + rw / 2, y + rh / 2, rw / 2, rh / 2, 0.3, 0, Math.PI * 2);
        c.fill();
      }
    });
    bx(g, w - 0.1, 1.05, 0.04, 0x5a3b24, 0, 1.75, -d / 2 + 0.04);
    wallPanel(g, d, w - 0.25, 0.9, 1.75, tex);
  },
  whiteboard: (g, w, d) => {
    const tex = cached('whiteboard', 256, 128, (c, cw, ch) => {
      c.fillStyle = '#fbfbfb';
      c.fillRect(0, 0, cw, ch);
      c.strokeStyle = '#2f6bd1';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(20, 40);
      c.bezierCurveTo(70, 10, 110, 70, 160, 35);
      c.stroke();
      c.strokeStyle = '#d14a3a';
      c.beginPath();
      c.moveTo(30, 90);
      c.lineTo(120, 90);
      c.moveTo(30, 105);
      c.lineTo(90, 105);
      c.stroke();
      c.fillStyle = '#27ae60';
      c.fillRect(180, 60, 50, 40);
    });
    bx(g, w - 0.1, 1.05, 0.04, 0x9aa3ad, 0, 1.7, -d / 2 + 0.04);
    wallPanel(g, d, w - 0.25, 0.9, 1.7, tex);
    bx(g, w - 0.5, 0.04, 0.08, 0x9aa3ad, 0, 1.12, -d / 2 + 0.08);
  },

  // ---------- enfants ----------
  toychest: (g) => {
    bx(g, 0.8, 0.45, 0.5, 0x4a82c0, 0, 0.25, 0);
    bx(g, 0.84, 0.08, 0.54, 0xe9a23b, 0, 0.5, 0);
    for (const [x, c] of [[-0.2, 0xff5a7a], [0.1, 0xffd23f], [0.3, 0x7be08f]] as const) bx(g, 0.18, 0.18, 0.18, c, x, 0.65, 0.0).rotation.y = x * 4;
    ball(g, 0.1, 0xff5a7a, 0.28, 0.75, 0.05, 6);
  },
  rockinghorse: (g) => {
    for (const sx of [-1, 1]) {
      bx(g, 0.04, 0.05, 0.6, 0x7a5230, sx * 0.17, 0.06, 0);
      bx(g, 0.04, 0.05, 0.3, 0x7a5230, sx * 0.17, 0.12, 0.42).rotation.x = -0.45;
      bx(g, 0.04, 0.05, 0.3, 0x7a5230, sx * 0.17, 0.12, -0.42).rotation.x = 0.45;
      bx(g, 0.04, 0.5, 0.04, 0x7a5230, sx * 0.17, 0.3, 0.2);
      bx(g, 0.04, 0.5, 0.04, 0x7a5230, sx * 0.17, 0.3, -0.2);
    }
    bx(g, 0.34, 0.3, 0.7, 0xb5651d, 0, 0.62, 0);
    bx(g, 0.22, 0.4, 0.22, 0xb5651d, 0, 0.9, 0.3);
    bx(g, 0.16, 0.18, 0.3, 0xb5651d, 0, 1.08, 0.42);
    bx(g, 0.05, 0.25, 0.1, 0x3a2a1a, 0, 0.98, 0.18);
    bx(g, 0.04, 0.04, 0.5, 0xc0392b, 0, 0.78, 0.08);
    ball(g, 0.025, 0x111111, 0.09, 1.12, 0.5, 5);
    ball(g, 0.025, 0x111111, -0.09, 1.12, 0.5, 5);
  },
  teddy: (g) => {
    const brown = 0xa8794a;
    ball(g, 0.34, brown, 0, 0.36, 0, 10);
    ball(g, 0.24, brown, 0, 0.86, 0, 10);
    for (const sx of [-1, 1]) {
      ball(g, 0.09, brown, sx * 0.17, 1.04, 0, 6);
      ball(g, 0.12, brown, sx * 0.34, 0.45, 0.08, 6);
      ball(g, 0.13, brown, sx * 0.2, 0.08, 0.15, 6);
      ball(g, 0.03, 0x111111, sx * 0.08, 0.9, 0.2, 5);
    }
    ball(g, 0.09, 0xe8d3b0, 0, 0.8, 0.2, 6);
    ball(g, 0.035, 0x222222, 0, 0.82, 0.28, 5);
    g.add(box(0.36, 0.05, 0.06, mat(0xe53935), 0, 0.66, 0.15, false));
  },
  blocks: (g) => {
    const cols = [0xff5a7a, 0xffd23f, 0x4aa8ff, 0x7be08f];
    for (const [x, y, z, i] of [[-0.2, 0.1, 0.1, 0], [0.1, 0.1, 0.15, 1], [-0.05, 0.1, -0.2, 2], [-0.12, 0.3, 0.1, 3], [0.15, 0.1, -0.15, 0]] as const) bx(g, 0.2, 0.2, 0.2, cols[i]!, x, y, z).rotation.y = x * 3;
    g.add(new T.Mesh(new T.ConeGeometry(0.12, 0.2, 4), mat(0xff8a3c)));
    g.children[g.children.length - 1]!.position.set(-0.12, 0.5, 0.1);
  },
  dollhouse: (g, w, d) => {
    bx(g, w - 0.3, 1.0, d - 0.3, 0xf4e4c1, 0, 0.5, 0);
    const roof = new T.Mesh(new T.ConeGeometry(0.85, 0.55, 4), mat(0xc0504d));
    roof.position.y = 1.27;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.2, 1, 0.8);
    g.add(roof);
    bx(g, 0.3, 0.5, 0.02, 0x7a5230, 0, 0.25, d / 2 - 0.14, false);
    for (const sx of [-1, 1]) {
      bx(g, 0.26, 0.26, 0.02, 0xcfe8f5, sx * 0.55, 0.7, d / 2 - 0.14, false);
      bx(g, 0.3, 0.04, 0.04, 0x7a5230, sx * 0.55, 0.55, d / 2 - 0.12, false);
    }
  },
  tent: (g) => {
    const cone = new T.Mesh(new T.ConeGeometry(0.62, 1.5, 6), mat(0xf4e4c1));
    cone.position.y = 0.75;
    g.add(cone);
    for (let i = 0; i < 6; i += 2) {
      const stripe = new T.Mesh(new T.ConeGeometry(0.625, 1.502, 6, 1, true, (i * Math.PI) / 3, Math.PI / 3), mat(0xe9524a));
      stripe.position.y = 0.75;
      g.add(stripe);
    }
    for (const a of [0, 2.1, 4.2]) cy(g, 0.01, 0.01, 0.5, 0x7a5230, Math.cos(a) * 0.05, 1.7, Math.sin(a) * 0.05, 3).rotation.z = 0.1;
    bx(g, 0.35, 0.7, 0.02, 0x2a2018, 0, 0.35, 0.45, false);
  },
  slide: (g, w, d) => {
    const px = -w / 2 + 0.4;
    bx(g, 0.5, 0.06, d - 0.2, 0x4a82c0, px, 0.95, 0);
    for (const sz of [-1, 1]) bx(g, 0.06, 0.95, 0.06, 0xffd23f, px, 0.47, sz * (d / 2 - 0.12));
    for (let i = 0; i < 4; i++) bx(g, 0.04, 0.04, d - 0.3, 0xffd23f, px - 0.28, 0.22 + i * 0.22, 0);
    // la glissière : une planche inclinée du plateau jusqu'au sol, avec deux rebords
    const x0 = px + 0.25, y0 = 0.97, x1 = w / 2 - 0.1, y1 = 0.08;
    const len = Math.hypot(x1 - x0, y0 - y1);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    bx(g, len, 0.05, 0.42, 0xe9524a, (x0 + x1) / 2, (y0 + y1) / 2, 0).rotation.z = ang;
    for (const sz of [-1, 1]) bx(g, len, 0.1, 0.03, 0xe9524a, (x0 + x1) / 2, (y0 + y1) / 2 + 0.05, sz * 0.21).rotation.z = ang;
  },
  trainset: (g, w, d) => {
    const ring = new T.Mesh(new T.TorusGeometry(Math.min(w, d) / 2 - 0.3, 0.025, 4, 26), mat(0x6e4a2e));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    g.add(ring);
    const r = Math.min(w, d) / 2 - 0.3;
    for (let i = 0; i < 3; i++) {
      const a = i * 0.28;
      bx(g, 0.28, 0.16, 0.14, [0xe53935, 0x4a82c0, 0xffd23f][i]!, Math.cos(a) * r, 0.14, Math.sin(a) * r).rotation.y = -a + Math.PI / 2;
    }
    bx(g, 0.6, 0.1, 0.1, 0x3a2a1a, 0, 0.05, 0);
  },

  // ---------- déco ----------
  statue: (g) => {
    bx(g, 0.6, 0.5, 0.6, 0xe8e4dc, 0, 0.25, 0);
    bx(g, 0.66, 0.06, 0.66, 0xcfc9bd, 0, 0.53, 0);
    const marble = 0xf3f0ea;
    cy(g, 0.17, 0.22, 0.9, marble, 0, 1.0, 0, 10);
    ball(g, 0.15, marble, 0, 1.62, 0, 10);
    cy(g, 0.06, 0.06, 0.55, marble, 0.26, 1.2, 0, 6).rotation.z = -0.4;
    cy(g, 0.06, 0.06, 0.5, marble, -0.24, 1.15, 0, 6).rotation.z = 0.2;
  },
  armor: (g) => {
    const steel = 0xaab4bd;
    bx(g, 0.5, 0.12, 0.4, 0x5a3b24, 0, 0.06, 0);
    for (const sx of [-1, 1]) bx(g, 0.16, 0.7, 0.18, steel, sx * 0.1, 0.45, 0);
    bx(g, 0.5, 0.6, 0.3, steel, 0, 1.0, 0);
    for (const sx of [-1, 1]) bx(g, 0.14, 0.55, 0.14, steel, sx * 0.34, 1.0, 0);
    ball(g, 0.17, steel, 0, 1.5, 0, 8);
    bx(g, 0.18, 0.04, 0.04, 0x222831, 0, 1.5, 0.15);
    bx(g, 0.04, 0.2, 0.04, 0xc0392b, 0, 1.72, 0);
    bx(g, 0.04, 1.2, 0.04, 0x7a5230, 0.42, 0.9, 0.05);
    bx(g, 0.1, 0.25, 0.02, steel, 0.42, 1.55, 0.05);
  },
  fountain: (g) => {
    cy(g, 0.42, 0.46, 0.35, 0xb9b4a8, 0, 0.18, 0, 16);
    cy(g, 0.36, 0.36, 0.03, 0x4aa8d8, 0, 0.35, 0, 16);
    cy(g, 0.08, 0.1, 0.5, 0xb9b4a8, 0, 0.6, 0, 8);
    cy(g, 0.22, 0.12, 0.08, 0xb9b4a8, 0, 0.88, 0, 12);
    cy(g, 0.18, 0.18, 0.02, 0x4aa8d8, 0, 0.93, 0, 12);
    g.add(cyl(0.015, 0.025, 0.2, new T.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.7 }), 0, 1.05, 0, 6));
  },
  guitar: (g) => {
    const body = sphere(0.2, mat(0xc98a3a), 0, 0.5, 0, 10);
    body.scale.set(1, 1.15, 0.35);
    g.add(body);
    const top = sphere(0.15, mat(0xc98a3a), 0, 0.82, 0, 10);
    top.scale.set(1, 0.9, 0.35);
    g.add(top);
    bx(g, 0.06, 0.7, 0.04, 0x3a2a1a, 0, 1.2, 0);
    bx(g, 0.1, 0.16, 0.04, 0x3a2a1a, 0, 1.62, 0);
    cy(g, 0.06, 0.06, 0.04, 0x2a1810, 0, 0.62, 0.07, 10).rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) bx(g, 0.03, 0.04, 0.4, 0x3a2a1a, sx * 0.16, 0.03, 0).rotation.z = 0;
    bx(g, 0.4, 0.03, 0.03, 0x3a2a1a, 0, 0.12, -0.1);
  },
  barrel: (g) => {
    const b = new T.Mesh(new T.LatheGeometry([0.26, 0.31, 0.34, 0.31, 0.26].map((r, i) => new T.Vector2(r, i * 0.2)), 12), mat(0x8a5e35));
    g.add(b);
    for (const y of [0.15, 0.65]) cy(g, 0.33, 0.33, 0.04, 0x3a3f46, 0, y, 0, 12);
    cy(g, 0.26, 0.26, 0.02, 0x6e4528, 0, 0.8, 0, 12);
  },
  crates: (g) => {
    bx(g, 0.55, 0.45, 0.55, 0xb08968, -0.12, 0.23, 0.05).rotation.y = 0.1;
    bx(g, 0.5, 0.4, 0.5, 0xa87a4a, 0.28, 0.2, -0.05).rotation.y = -0.2;
    bx(g, 0.45, 0.35, 0.45, 0xb89a6a, 0.0, 0.62, 0).rotation.y = 0.5;
    for (const y of [0.1, 0.35]) bx(g, 0.57, 0.04, 0.02, 0x7a5230, -0.12, y, 0.33, false);
  },
  trash: (g) => {
    cy(g, 0.17, 0.13, 0.36, 0x6b7280, 0, 0.19, 0, 10);
    cy(g, 0.18, 0.18, 0.03, 0x4b5563, 0, 0.38, 0, 10);
    bx(g, 0.1, 0.03, 0.03, 0x4b5563, 0, 0.42, 0);
  },

  // ---------- fabriqués à l'établi ----------
  aquarium: (g, w, d) => {
    bx(g, w - 0.1, 0.55, d - 0.1, DARK, 0, 0.28, 0);
    const tank = new T.Mesh(new T.BoxGeometry(w - 0.2, 0.7, d - 0.2), glass());
    tank.position.y = 0.95;
    g.add(tank);
    bx(g, w - 0.2, 0.2, d - 0.2, 0x5aa7d6, 0, 0.72, 0, false);
    g.add(sprite('🐠', 0.35, 1.0, -0.35, 0), sprite('🐟', 0.28, 1.1, 0.3, 0.05));
    ball(g, 0.08, 0x3f9a4d, 0.6, 0.85, 0.1, 6);
  },
  firefly: (g) => {
    cy(g, 0.2, 0.22, 0.08, DARK, 0, 0.04, 0, 10);
    const jar = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.55, 12), glass());
    jar.position.y = 0.36;
    g.add(jar);
    for (let i = 0; i < 6; i++) g.add(sphere(0.03, glow(0xfff176, 2.5), Math.cos(i * 1.7) * 0.1, 0.2 + (i % 3) * 0.14, Math.sin(i * 1.7) * 0.1, 5));
    cy(g, 0.21, 0.21, 0.05, 0xb08968, 0, 0.66, 0, 10);
  },
  vase: (g) => {
    const vase = new T.Mesh(new T.CylinderGeometry(0.1, 0.17, 0.5, 10), mat(0x4a82c0));
    vase.position.y = 0.25;
    g.add(vase);
    const colors = [0xff5a7a, 0xffd23f, 0xffffff, 0xb86bff];
    for (let i = 0; i < 6; i++) {
      const x = Math.cos(i * 1.1) * 0.1, z = Math.sin(i * 1.1) * 0.1;
      cy(g, 0.012, 0.012, 0.4, 0x3f8f3a, x, 0.65, z, 4);
      ball(g, 0.07, colors[i % 4]!, x * 1.6, 0.9 + (i % 2) * 0.06, z * 1.6, 6);
    }
  },
  fossilcase: (g, w, d) => {
    bx(g, w - 0.1, 0.7, d - 0.1, 0xefe8d8, 0, 0.35, 0);
    const top = new T.Mesh(new T.BoxGeometry(w - 0.2, 0.7, d - 0.2), glass());
    top.position.y = 1.07;
    g.add(top);
    bx(g, w - 0.1, 0.05, d - 0.1, 0xb08968, 0, 0.72, 0, false);
    g.add(sprite('🦴', 0.5, 1.1, -0.4, 0), sprite('🐚', 0.4, 1.0, 0.45, 0));
  },
};

/** Peintures des tableaux (une par sujet). */
function drawPainting(c: CanvasRenderingContext2D, w: number, h: number, kind: string) {
  const sky = c.createLinearGradient(0, 0, 0, h);
  switch (kind) {
    case 'landscape':
      sky.addColorStop(0, '#8ec9f0');
      sky.addColorStop(1, '#d9f0ff');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd23f';
      c.beginPath();
      c.arc(w * 0.78, h * 0.25, h * 0.12, 0, Math.PI * 2);
      c.fill();
      for (const [col, y, a] of [['#6fae5a', 0.62, 0.3], ['#4f8f4a', 0.74, 0.5], ['#3a7a3f', 0.88, 0.7]] as const) {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, h);
        c.lineTo(0, h * y);
        c.quadraticCurveTo(w * a, h * (y - 0.28), w, h * (y + 0.04));
        c.lineTo(w, h);
        c.fill();
      }
      break;
    case 'sea':
      sky.addColorStop(0, '#ffb88a');
      sky.addColorStop(0.45, '#ffe6c2');
      sky.addColorStop(0.46, '#2f78b7');
      sky.addColorStop(1, '#1b4f86');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#a9d8f5';
      c.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.moveTo(w * (0.05 + i * 0.16), h * (0.6 + (i % 3) * 0.12));
        c.quadraticCurveTo(w * (0.1 + i * 0.16), h * (0.56 + (i % 3) * 0.12), w * (0.15 + i * 0.16), h * (0.6 + (i % 3) * 0.12));
        c.stroke();
      }
      c.fillStyle = '#fff6e0';
      c.beginPath();
      c.moveTo(w * 0.5, h * 0.2);
      c.lineTo(w * 0.5, h * 0.52);
      c.lineTo(w * 0.34, h * 0.52);
      c.fill();
      c.fillStyle = '#7a4a2a';
      c.fillRect(w * 0.32, h * 0.52, w * 0.24, h * 0.05);
      break;
    case 'portrait':
      c.fillStyle = '#3d4f63';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#2a1d16';
      c.beginPath();
      c.ellipse(w / 2, h * 0.42, w * 0.3, h * 0.34, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f0c8a0';
      c.beginPath();
      c.ellipse(w / 2, h * 0.46, w * 0.22, h * 0.28, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#7a3b3b';
      c.fillRect(w * 0.14, h * 0.8, w * 0.72, h * 0.2);
      c.fillStyle = '#2a1d16';
      c.beginPath();
      c.arc(w * 0.42, h * 0.44, 4, 0, Math.PI * 2);
      c.arc(w * 0.58, h * 0.44, 4, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#a34a4a';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(w / 2, h * 0.55, w * 0.07, 0.2, Math.PI - 0.2);
      c.stroke();
      break;
    case 'abstract': {
      c.fillStyle = '#f4efe4';
      c.fillRect(0, 0, w, h);
      const cols = ['#e63946', '#1d3557', '#f4a261', '#2a9d8f', '#e9c46a'];
      for (let i = 0; i < 9; i++) {
        c.fillStyle = cols[i % cols.length]!;
        const x = ((i * 53) % 100) / 100, y = ((i * 37) % 100) / 100;
        if (i % 3 === 0) c.fillRect(w * x * 0.8, h * y * 0.7, w * 0.3, h * 0.25);
        else {
          c.beginPath();
          c.arc(w * (0.15 + x * 0.7), h * (0.15 + y * 0.7), h * (0.08 + (i % 3) * 0.05), 0, Math.PI * 2);
          c.fill();
        }
      }
      c.strokeStyle = '#222';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(0, h * 0.7);
      c.lineTo(w, h * 0.3);
      c.stroke();
      break;
    }
    default: {
      // fleurs
      c.fillStyle = '#f7ead2';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#4a82c0';
      c.beginPath();
      c.moveTo(w * 0.36, h * 0.95);
      c.lineTo(w * 0.64, h * 0.95);
      c.lineTo(w * 0.7, h * 0.6);
      c.lineTo(w * 0.3, h * 0.6);
      c.fill();
      const cols = ['#ff5a7a', '#ffd23f', '#c07bff', '#ff8a3c', '#ffffff'];
      for (let i = 0; i < 7; i++) {
        const x = w * (0.26 + (i / 6) * 0.48), y = h * (0.2 + (i % 3) * 0.14);
        c.strokeStyle = '#3f8f3a';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(w / 2, h * 0.6);
        c.lineTo(x, y);
        c.stroke();
        c.fillStyle = cols[i % cols.length]!;
        c.beginPath();
        c.arc(x, y, h * 0.09, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
}

/**
 * Construit le modèle 3D d'un meuble ; `rot` : quarts de tour. Le groupe est centré sur l'emprise (déjà pivotée).
 * `roomHeight` : hauteur sous plafond de la pièce (les lustres s'y suspendent).
 */
export function makeFurniture(def: FurnitureDef, rot: number, roomHeight = 3.4): T.Group {
  const g = new T.Group();
  (BUILDERS[def.model] ?? BUILDERS['chair']!)(g, def.fw, def.fd, def, roomHeight);
  g.traverse((o) => {
    const m = o as T.Mesh;
    if (m.isMesh) {
      m.castShadow = def.layer === 'object';
      m.userData['furniture'] = true;
    }
  });
  const holder = new T.Group();
  g.rotation.y = rot * (Math.PI / 2);
  holder.add(g);
  return holder;
}

/** Formes connues (test : chaque article du catalogue doit avoir son dessin). */
export const FURNITURE_MODELS: readonly string[] = Object.keys(BUILDERS);
