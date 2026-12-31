import * as T from 'three';
import { box } from './kit';
import { WHITE, WOOD, bx, cached, cy, type Builder } from './furniture-parts';

/**
 * Cloisons et séparations (rayon « Cloisons ») : de quoi découper une pièce en plusieurs (chambre, salle de bain…).
 * Repère des meubles : centré sur l'emprise, sol en y = 0, longueur le long de x, épaisseur fine autour de z = 0. Les
 * murs pleins montent jusqu'au plafond (`h`, hauteur de la pièce) ; paravents, rideaux et claustras s'arrêtent avant.
 */

/** hauteur d'un mur plein : jusqu'au plafond, sans le traverser */
const full = (h: number) => Math.max(2.2, h - 0.02);
const THICK = 0.12;

/** Plinthe et corniche d'un mur plein (de quoi le lire comme un vrai mur). */
function trims(g: T.Group, w: number, hh: number, color: number) {
  bx(g, w, 0.1, THICK + 0.03, color, 0, 0.05, 0, false);
  bx(g, w, 0.06, THICK + 0.02, color, 0, hh - 0.03, 0, false);
}

/** Texture de briques (une seule pour toutes les cloisons en briques). */
const brickTexture = () =>
  cached('brickwall', 256, 256, (c, w, h) => {
    c.fillStyle = '#d8cfc2';
    c.fillRect(0, 0, w, h);
    const rows = 8, bw = w / 4, bh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let i = -1; i < 5; i++) {
        const shade = 150 + ((r * 7 + i * 13) % 5) * 9;
        c.fillStyle = `rgb(${shade + 25}, ${Math.round(shade * 0.55)}, ${Math.round(shade * 0.4)})`;
        c.fillRect(i * bw + off + 3, r * bh + 3, bw - 6, bh - 6);
      }
    }
  });

export const WALL_BUILDERS: Record<string, Builder> = {
  // mur plein, enduit d'une couleur (blanc, sauge, terracotta…) ou lambrissé
  partition: (g, w, _d, def, h) => {
    const hh = full(h), c = def.tint ?? WHITE;
    bx(g, w, hh, THICK, c, 0, hh / 2, 0);
    trims(g, w, hh, def.tint2 ?? 0xffffff);
  },
  // lambris : planches verticales
  panelwall: (g, w, _d, def, h) => {
    const hh = full(h), c = def.tint ?? WOOD;
    bx(g, w, hh, THICK, c, 0, hh / 2, 0);
    const dark = new T.Color(c).multiplyScalar(0.8).getHex();
    const n = Math.round(w / 0.25);
    for (let i = 1; i < n; i++)
      for (const s of [-1, 1]) bx(g, 0.02, hh - 0.2, 0.01, dark, -w / 2 + (i * w) / n, hh / 2, s * (THICK / 2 + 0.004), false);
    trims(g, w, hh, dark);
  },
  brickwall: (g, w, _d, _def, h) => {
    const hh = full(h);
    // une seule texture partagée (répétée une fois pour toutes : les cloisons en briques ont toutes 3 m)
    const tex = brickTexture();
    if (tex.wrapS !== T.RepeatWrapping) {
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(2.5, 2.8);
      tex.needsUpdate = true;
    }
    g.add(box(w, hh, THICK + 0.04, new T.MeshStandardMaterial({ map: tex, roughness: 0.95 }), 0, hh / 2, 0));
  },
  // mur plein percé d'un passage (1 m au milieu) : on passe d'une pièce à l'autre
  partitiondoor: (g, w, _d, def, h) => {
    const hh = full(h), c = def.tint ?? WHITE, side = (w - 1) / 2, top = 2.15;
    for (const s of [-1, 1]) bx(g, side, hh, THICK, c, s * (w / 2 - side / 2), hh / 2, 0);
    bx(g, 1, hh - top, THICK, c, 0, top + (hh - top) / 2, 0);
    // chambranle
    const frame = def.tint2 ?? 0x8a5a35;
    for (const s of [-1, 1]) bx(g, 0.07, top, THICK + 0.04, frame, s * 0.5, top / 2, 0, false);
    bx(g, 1.14, 0.07, THICK + 0.04, frame, 0, top, 0, false);
    bx(g, w, 0.1, THICK + 0.03, 0xffffff, 0, 0.05, 0, false);
  },
  // verre dépoli dans un cadre : la lumière passe, pas les regards (salle de bain)
  frostedwall: (g, w, _d, def, h) => {
    const hh = full(h), frame = def.tint ?? 0x2a2e36;
    const pane = new T.MeshStandardMaterial({ color: 0xe9f1f4, transparent: true, opacity: 0.82, roughness: 0.9 });
    g.add(box(w - 0.1, hh - 0.1, 0.04, pane, 0, hh / 2, 0, false));
    for (const s of [-1, 1]) bx(g, 0.06, hh, 0.08, frame, s * (w / 2 - 0.03), hh / 2, 0);
    for (const y of [0.03, hh - 0.03, 1.1]) bx(g, w, 0.06, 0.08, frame, 0, y, 0, false);
    const n = Math.max(1, Math.round(w) - 1);
    for (let i = 1; i <= n; i++) bx(g, 0.04, hh, 0.07, frame, -w / 2 + (i * w) / (n + 1), hh / 2, 0, false);
  },
  // paravent à panneaux (bois, ou papier façon japonaise si tint2), légèrement en zigzag
  screen: (g, w, _d, def) => {
    const panels = Math.max(3, Math.round(w * 1.5)), pw = w / panels, hh = 1.8;
    const c = def.tint ?? WOOD, paper = def.tint2;
    for (let i = 0; i < panels; i++) {
      const p = new T.Group();
      p.position.set(-w / 2 + pw * (i + 0.5), 0, (i % 2 ? 1 : -1) * 0.08);
      p.rotation.y = (i % 2 ? 1 : -1) * 0.25;
      if (paper !== undefined) {
        bx(p, pw - 0.04, hh - 0.1, 0.015, paper, 0, hh / 2 + 0.04, 0, false);
        for (const s of [-1, 1]) bx(p, 0.035, hh, 0.04, c, s * (pw / 2 - 0.02), hh / 2, 0);
        for (const y of [0.06, 0.65, 1.2, hh - 0.02]) bx(p, pw, 0.03, 0.04, c, 0, y, 0, false);
      } else {
        bx(p, pw - 0.03, hh, 0.04, c, 0, hh / 2 + 0.03, 0);
        bx(p, pw - 0.2, hh - 0.5, 0.05, new T.Color(c).multiplyScalar(0.82).getHex(), 0, hh / 2 + 0.05, 0, false);
      }
      g.add(p);
    }
  },
  // rideau suspendu à une tringle de plafond
  curtaindivider: (g, w, _d, def, h) => {
    const top = Math.min(h - 0.05, 2.6), c = def.tint ?? 0xe8dcc0;
    cy(g, 0.02, 0.02, w, 0x8a8f96, 0, top, 0, 6).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) bx(g, 0.03, h - top, 0.03, 0x8a8f96, s * (w / 2 - 0.05), top + (h - top) / 2, 0, false);
    const folds = Math.round(w * 4), fw = w / folds;
    const dark = new T.Color(c).multiplyScalar(0.86).getHex();
    for (let i = 0; i < folds; i++) bx(g, fw + 0.01, top - 0.06, 0.03, i % 2 ? dark : c, -w / 2 + fw * (i + 0.5), top / 2 - 0.02, (i % 2 ? 0.025 : -0.025), false);
  },
  // claustra : lattes de bois verticales espacées (on voit à travers sans tout montrer)
  claustra: (g, w, _d, def, h) => {
    const hh = Math.min(full(h), 2.5), c = def.tint ?? 0xc19a6b;
    bx(g, w, 0.06, 0.2, c, 0, 0.03, 0);
    bx(g, w, 0.06, 0.2, c, 0, hh - 0.03, 0);
    const n = Math.round(w / 0.16);
    for (let i = 0; i < n; i++) bx(g, 0.06, hh - 0.12, 0.16, c, -w / 2 + (w / n) * (i + 0.5), hh / 2, 0, i % 3 === 0);
  },
  // demi-mur étagère : cases ouvertes des deux côtés, garnies de livres et de plantes
  shelfdivider: (g, w, d, def) => {
    const hh = 1.5, c = def.tint ?? 0xf4f1ea, dd = Math.min(d - 0.2, 0.4);
    bx(g, w, 0.04, dd, c, 0, hh, 0);
    for (const y of [0.04, 0.5, 1.0]) bx(g, w, 0.04, dd, c, 0, y, 0, y > 0.1);
    const cols = Math.round(w / 0.5);
    for (let i = 0; i <= cols; i++) bx(g, 0.04, hh, dd, c, -w / 2 + (w / cols) * i, hh / 2, 0, false);
    const books = [0xb23a48, 0x3a6ea5, 0xd9a21b, 0x3f8a5a, 0x6b4226];
    for (let i = 0; i < cols; i++) {
      const x = -w / 2 + (w / cols) * (i + 0.5);
      if (i % 2) cy(g, 0.09, 0.07, 0.16, 0xb5651d, x, 1.1, 0, 8);
      else for (let b = 0; b < 4; b++) bx(g, 0.05, 0.3 + (b % 2) * 0.05, 0.22, books[(i + b) % books.length]!, x - 0.1 + b * 0.065, 0.2 + (b % 2) * 0.025, 0, false);
      if (i % 2) bx(g, 0.2, 0.28, 0.2, books[i % books.length]!, x, 0.66, 0, false);
    }
  },
};
