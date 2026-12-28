import * as T from 'three';
import type { FurnitureDef } from '@rivecourt/shared';
import { emojiTexture } from './emoji';
import { box, canvasTex, cyl, mat, sphere } from './kit';

/** Petits outils communs aux dessins de meubles (formes, textures partagées, plantes). */

export const WOOD = 0x9b6a3c;
export const DARK = 0x5a3b24;
export const METAL = 0x9aa3ad;
export const WHITE = 0xf4f1ea;
export const glass = () => new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
export const glow = (color: number, intensity = 1.6) => new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });

export type Builder = (g: T.Group, w: number, d: number, def: FurnitureDef, h: number) => void;

/** Raccourci : une boîte colorée ajoutée au groupe. */
export const bx = (g: T.Group, sx: number, sy: number, sz: number, color: number, x: number, y: number, z: number, shadow = true) => {
  const m = box(sx, sy, sz, mat(color), x, y, z, shadow);
  g.add(m);
  return m;
};
export const cy = (g: T.Group, rt: number, rb: number, hh: number, color: number, x: number, y: number, z: number, seg = 12) => {
  const m = cyl(rt, rb, hh, mat(color), x, y, z, seg);
  g.add(m);
  return m;
};
export const ball = (g: T.Group, r: number, color: number, x: number, y: number, z: number, seg = 8) => {
  const m = sphere(r, mat(color), x, y, z, seg);
  g.add(m);
  return m;
};

export const legs = (g: T.Group, w: number, d: number, h: number, color = DARK, r = 0.05) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, r * 2, h, r * 2, color, sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1));
};

export const sprite = (icon: string, size: number, y: number, x = 0, z = 0) => {
  const s = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(icon), transparent: true, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  s.position.set(x, y, z);
  return s;
};

/** Plan vertical collé au mur (dos au mur) avec une texture ; `y` est son centre. */
/** `zo` : distance du dos au mur ; elle doit dépasser l'épaisseur du cadre qui entoure l'image (sinon il la cache). */
export const wallPanel = (g: T.Group, d: number, pw: number, ph: number, y: number, tex: T.Texture, x = 0, emissive = 0, zo = 0.05) => {
  const m = new T.MeshStandardMaterial({ map: tex, roughness: 0.8, ...(emissive ? { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: emissive } : {}) });
  const p = new T.Mesh(new T.PlaneGeometry(pw, ph), m);
  p.position.set(x, y, -d / 2 + zo);
  g.add(p);
  return p;
};

/** Textures dessinées une seule fois (partagées entre tous les exemplaires d'un tableau). */
export const texCache = new Map<string, T.CanvasTexture>();
export const cached = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
  let t = texCache.get(key);
  if (!t) {
    t = canvasTex(w, h, draw);
    texCache.set(key, t);
  }
  return t;
};

/** Éléments au sol d'une plante : pot et feuillage. */
export const pot = (g: T.Group, color = 0xb5651d, r = 0.22, hh = 0.34) => {
  cy(g, r, r * 0.77, hh, color, 0, hh / 2, 0, 10);
  cy(g, r * 0.88, r * 0.88, 0.03, 0x4a3320, 0, hh - 0.01, 0, 10);
};

export const leaves = (g: T.Group, n: number, r: number, y0: number, spread: number, colors: number[], scaleY = 1.4) => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + i;
    const leaf = sphere(r, mat(colors[i % colors.length]!), Math.cos(a) * spread, y0 + (i % 3) * 0.1, Math.sin(a) * spread, 7);
    leaf.scale.y = scaleY;
    g.add(leaf);
  }
};

/** Peintures des tableaux (une par sujet). */
export function drawPainting(c: CanvasRenderingContext2D, w: number, h: number, kind: string) {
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
    case 'mountain':
      sky.addColorStop(0, '#9ec9ee');
      sky.addColorStop(1, '#eaf5ff');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      for (const [col, x, top, hw] of [['#7f93a8', 0.3, 0.2, 0.42], ['#5f7690', 0.68, 0.12, 0.5], ['#47607a', 0.12, 0.42, 0.34]] as const) {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(w * (x - hw), h);
        c.lineTo(w * x, h * top);
        c.lineTo(w * (x + hw), h);
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.moveTo(w * (x - hw * 0.28), h * (top + (1 - top) * 0.28));
        c.lineTo(w * x, h * top);
        c.lineTo(w * (x + hw * 0.28), h * (top + (1 - top) * 0.28));
        c.fill();
      }
      c.fillStyle = '#3a7a3f';
      c.fillRect(0, h * 0.88, w, h * 0.12);
      break;
    case 'sunset':
      sky.addColorStop(0, '#3a2a6a');
      sky.addColorStop(0.5, '#e4572e');
      sky.addColorStop(0.75, '#ffb347');
      sky.addColorStop(1, '#ffe29a');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff3c4';
      c.beginPath();
      c.arc(w * 0.5, h * 0.72, h * 0.16, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#2a1b3d';
      c.beginPath();
      c.moveTo(0, h);
      c.lineTo(0, h * 0.82);
      c.quadraticCurveTo(w * 0.3, h * 0.7, w * 0.55, h * 0.84);
      c.quadraticCurveTo(w * 0.8, h * 0.74, w, h * 0.84);
      c.lineTo(w, h);
      c.fill();
      break;
    case 'city':
      sky.addColorStop(0, '#0e1230');
      sky.addColorStop(1, '#3b2f6b');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff6c9';
      c.beginPath();
      c.arc(w * 0.82, h * 0.2, h * 0.08, 0, Math.PI * 2);
      c.fill();
      for (let i = 0; i < 9; i++) {
        const bw = w * 0.1, bh = h * (0.3 + ((i * 37) % 50) / 100), x = i * bw * 1.02;
        c.fillStyle = i % 2 ? '#1b1b3a' : '#26264d';
        c.fillRect(x, h - bh, bw, bh);
        c.fillStyle = '#ffd86b';
        for (let r = 0; r < bh / (h * 0.09); r++) for (let k = 0; k < 2; k++) if ((r * 3 + k + i) % 3) c.fillRect(x + bw * (0.2 + k * 0.4), h - bh + r * h * 0.09 + 4, bw * 0.2, h * 0.04);
      }
      break;
    case 'village':
      sky.addColorStop(0, '#9dd2f0');
      sky.addColorStop(1, '#eaf7ff');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#6fae5a';
      c.fillRect(0, h * 0.62, w, h * 0.38);
      for (let i = 0; i < 4; i++) {
        const x = w * (0.1 + i * 0.22), bw = w * 0.16, bh = h * 0.22;
        c.fillStyle = ['#f6e7cb', '#e9c9a8', '#dfe7ec', '#f2d0c4'][i]!;
        c.fillRect(x, h * 0.62 - bh * 0.55, bw, bh);
        c.fillStyle = ['#a4442b', '#5b6470', '#8b5a3c', '#a4442b'][i]!;
        c.beginPath();
        c.moveTo(x - 4, h * 0.62 - bh * 0.55);
        c.lineTo(x + bw / 2, h * 0.62 - bh * 1.1);
        c.lineTo(x + bw + 4, h * 0.62 - bh * 0.55);
        c.fill();
        c.fillStyle = '#6a4326';
        c.fillRect(x + bw * 0.4, h * 0.62 - bh * 0.3, bw * 0.2, bh * 0.3);
      }
      c.fillStyle = '#c9b07a';
      c.fillRect(0, h * 0.85, w, h * 0.06);
      break;
    case 'cat':
      c.fillStyle = '#f2d9a0';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#3d3d44';
      c.beginPath();
      c.ellipse(w / 2, h * 0.58, w * 0.3, h * 0.28, 0, 0, Math.PI * 2);
      c.fill();
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(w / 2 + s * w * 0.28, h * 0.45);
        c.lineTo(w / 2 + s * w * 0.2, h * 0.14);
        c.lineTo(w / 2 + s * w * 0.06, h * 0.34);
        c.fill();
      }
      c.fillStyle = '#ffe066';
      for (const s of [-1, 1]) {
        c.beginPath();
        c.ellipse(w / 2 + s * w * 0.12, h * 0.52, w * 0.05, h * 0.06, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#111';
      for (const s of [-1, 1]) c.fillRect(w / 2 + s * w * 0.12 - 2, h * 0.47, 4, h * 0.11);
      c.fillStyle = '#e88a9a';
      c.beginPath();
      c.moveTo(w / 2 - 6, h * 0.62);
      c.lineTo(w / 2 + 6, h * 0.62);
      c.lineTo(w / 2, h * 0.67);
      c.fill();
      break;
    case 'geometric': {
      c.fillStyle = '#f4efe4';
      c.fillRect(0, 0, w, h);
      const cols = ['#e76f51', '#264653', '#e9c46a', '#2a9d8f'];
      c.fillStyle = cols[0]!;
      c.beginPath();
      c.arc(w * 0.35, h * 0.35, h * 0.28, Math.PI, 0);
      c.fill();
      c.fillStyle = cols[1]!;
      c.fillRect(w * 0.5, h * 0.12, w * 0.4, h * 0.4);
      c.fillStyle = cols[2]!;
      c.beginPath();
      c.moveTo(w * 0.1, h * 0.9);
      c.lineTo(w * 0.5, h * 0.55);
      c.lineTo(w * 0.5, h * 0.9);
      c.fill();
      c.fillStyle = cols[3]!;
      c.beginPath();
      c.arc(w * 0.72, h * 0.72, h * 0.18, 0, Math.PI * 2);
      c.fill();
      break;
    }
    case 'moon':
      c.fillStyle = '#10163a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffffff';
      for (let i = 0; i < 24; i++) c.fillRect(((i * 61) % 100) * w / 100, ((i * 37) % 100) * h / 100, 2, 2);
      c.fillStyle = '#fff3c4';
      c.beginPath();
      c.arc(w / 2, h * 0.48, h * 0.3, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e6d9a0';
      for (const [x, y, r] of [[0.42, 0.4, 0.05], [0.58, 0.55, 0.07], [0.5, 0.32, 0.03]] as const) {
        c.beginPath();
        c.arc(w * x, h * y, h * r, 0, Math.PI * 2);
        c.fill();
      }
      break;
    case 'botanical':
      c.fillStyle = '#f6f0e0';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#3f7a45';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(w / 2, h * 0.92);
      c.quadraticCurveTo(w * 0.45, h * 0.5, w / 2, h * 0.1);
      c.stroke();
      c.fillStyle = '#5fa05f';
      for (let i = 0; i < 7; i++) {
        const y = h * (0.78 - i * 0.1), s = i % 2 ? 1 : -1;
        c.beginPath();
        c.ellipse(w / 2 + s * w * 0.14, y, w * 0.14, h * 0.05, s * -0.5, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#e8a0b4';
      c.beginPath();
      c.arc(w / 2, h * 0.1, h * 0.05, 0, Math.PI * 2);
      c.fill();
      break;
    case 'boat':
      sky.addColorStop(0, '#bfe3f7');
      sky.addColorStop(0.55, '#f2fbff');
      sky.addColorStop(0.56, '#3a86c7');
      sky.addColorStop(1, '#1d5a96');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(w * 0.5, h * 0.12);
      c.lineTo(w * 0.5, h * 0.58);
      c.lineTo(w * 0.72, h * 0.58);
      c.fill();
      c.fillStyle = '#e76f51';
      c.beginPath();
      c.moveTo(w * 0.46, h * 0.2);
      c.lineTo(w * 0.46, h * 0.58);
      c.lineTo(w * 0.3, h * 0.58);
      c.fill();
      c.fillStyle = '#6b4a2a';
      c.beginPath();
      c.moveTo(w * 0.24, h * 0.6);
      c.lineTo(w * 0.78, h * 0.6);
      c.lineTo(w * 0.68, h * 0.7);
      c.lineTo(w * 0.34, h * 0.7);
      c.fill();
      break;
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
