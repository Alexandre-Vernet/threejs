import * as T from 'three';
import type { FurnitureDef } from '@rivecourt/shared';
import { emojiTexture } from './emoji';
import { box, cyl, mat, sphere } from './kit';

/** Meubles dessinés avec des formes simples. Repère local : centré sur l'emprise, sol en y = 0, « face » vers +z. */

const WOOD = 0x9b6a3c;
const DARK = 0x5a3b24;
const glass = () => new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
const glow = (color: number, intensity = 1.6) => new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });

type Builder = (g: T.Group, w: number, d: number) => void;

const legs = (g: T.Group, w: number, d: number, h: number, color = DARK, r = 0.05) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(r * 2, h, r * 2, mat(color), sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1)));
};

const sprite = (icon: string, size: number, y: number, x = 0, z = 0) => {
  const s = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(icon), transparent: true, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  s.position.set(x, y, z);
  return s;
};

const BUILDERS: Record<string, Builder> = {
  chair: (g) => {
    g.add(box(0.5, 0.08, 0.5, mat(WOOD), 0, 0.46, 0));
    legs(g, 0.5, 0.5, 0.44, DARK, 0.03);
    g.add(box(0.5, 0.5, 0.06, mat(WOOD), 0, 0.78, -0.22));
  },
  table: (g, w, d) => {
    g.add(box(w - 0.1, 0.08, d - 0.1, mat(WOOD), 0, 0.76, 0));
    legs(g, w - 0.1, d - 0.1, 0.74);
  },
  sofa: (g, w, d) => {
    const fabric = mat(0x3a6ea5);
    g.add(box(w - 0.1, 0.4, d - 0.1, fabric, 0, 0.3, 0));
    g.add(box(w - 0.1, 0.55, 0.22, fabric, 0, 0.75, -d / 2 + 0.2));
    for (const sx of [-1, 1]) g.add(box(0.22, 0.5, d - 0.1, mat(0x2f5985), sx * (w / 2 - 0.16), 0.5, 0));
    g.add(box(w - 0.7, 0.14, d - 0.4, mat(0x4a82c0), 0, 0.57, 0.08));
  },
  bed: (g, w, d) => {
    g.add(box(w - 0.1, 0.3, d - 0.1, mat(DARK), 0, 0.25, 0));
    g.add(box(w - 0.25, 0.22, d - 0.3, mat(0xf4f1ea), 0, 0.5, 0.05));
    g.add(box(w - 0.25, 0.08, d * 0.55, mat(0xc0504d), 0, 0.64, 0.55));
    g.add(box(w - 0.1, 0.95, 0.1, mat(WOOD), 0, 0.65, -d / 2 + 0.1));
    for (const sx of [-1, 1]) g.add(box(0.5, 0.12, 0.35, mat(0xffffff), sx * 0.4, 0.68, -d / 2 + 0.55));
  },
  shelf: (g, w, d) => {
    g.add(box(w - 0.1, 1.9, d - 0.1, mat(WOOD), 0, 0.95, 0));
    const books = [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22];
    for (let r = 0; r < 4; r++) {
      g.add(box(w - 0.3, 0.05, d - 0.15, mat(DARK), 0, 0.35 + r * 0.45, 0.03));
      for (let i = 0; i < 7; i++) g.add(box(0.14, 0.3, 0.22, mat(books[(i + r) % 6]!), -w / 2 + 0.3 + i * ((w - 0.6) / 6), 0.55 + r * 0.45, 0.06));
    }
  },
  wardrobe: (g, w, d) => {
    g.add(box(w - 0.1, 2.1, d - 0.1, mat(0x7a5230), 0, 1.05, 0));
    g.add(box(0.03, 1.9, 0.02, mat(DARK), 0, 1.05, d / 2 - 0.04));
    for (const sx of [-1, 1]) g.add(sphere(0.04, mat(0xd4af37), sx * 0.12, 1.05, d / 2 - 0.02, 6));
  },
  tv: (g, w, d) => {
    g.add(box(w - 0.1, 0.5, d - 0.1, mat(DARK), 0, 0.25, 0));
    g.add(box(1.3, 0.75, 0.06, mat(0x111418), 0, 0.95, 0));
    g.add(box(1.18, 0.63, 0.02, glow(0x2a6bd1, 0.9), 0, 0.95, 0.04));
    g.add(box(0.3, 0.2, 0.2, mat(0x111418), 0, 0.58, 0));
  },
  rug: (g, w, d) => {
    g.add(box(w - 0.1, 0.03, d - 0.1, mat(0xb23a48), 0, 0.02, 0, false));
    g.add(box(w - 0.5, 0.035, d - 0.5, mat(0xf4e4b8), 0, 0.025, 0, false));
    g.add(box(w - 0.9, 0.04, d - 0.9, mat(0xb23a48), 0, 0.03, 0, false));
  },
  lamp: (g) => {
    g.add(cyl(0.18, 0.2, 0.05, mat(DARK), 0, 0.03, 0, 10));
    g.add(cyl(0.025, 0.025, 1.4, mat(0x3a3a3a), 0, 0.75, 0, 6));
    const shade = new T.Mesh(new T.CylinderGeometry(0.16, 0.28, 0.32, 12, 1, true), new T.MeshStandardMaterial({ color: 0xffe7b0, emissive: 0xffd27a, emissiveIntensity: 1.3, side: T.DoubleSide }));
    shade.position.y = 1.55;
    g.add(shade);
    g.add(sphere(0.07, glow(0xfff1c9, 2.2), 0, 1.5, 0, 8));
  },
  plant: (g) => {
    g.add(cyl(0.22, 0.17, 0.34, mat(0xb5651d), 0, 0.17, 0, 10));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = sphere(0.2, mat(i % 2 ? 0x2f7d32 : 0x3f9a4d), Math.cos(a) * 0.14, 0.6 + (i % 2) * 0.12, Math.sin(a) * 0.14, 7);
      leaf.scale.y = 1.4;
      g.add(leaf);
    }
  },
  aquarium: (g, w, d) => {
    g.add(box(w - 0.1, 0.55, d - 0.1, mat(DARK), 0, 0.28, 0));
    const tank = new T.Mesh(new T.BoxGeometry(w - 0.2, 0.7, d - 0.2), glass());
    tank.position.y = 0.95;
    g.add(tank);
    g.add(box(w - 0.2, 0.2, d - 0.2, mat(0x5aa7d6), 0, 0.72, 0, false));
    g.add(sprite('🐠', 0.35, 1.0, -0.35, 0), sprite('🐟', 0.28, 1.1, 0.3, 0.05));
    g.add(sphere(0.08, mat(0x3f9a4d), 0.6, 0.85, 0.1, 6));
  },
  firefly: (g) => {
    g.add(cyl(0.2, 0.22, 0.08, mat(DARK), 0, 0.04, 0, 10));
    const jar = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.55, 12), glass());
    jar.position.y = 0.36;
    g.add(jar);
    for (let i = 0; i < 6; i++) g.add(sphere(0.03, glow(0xfff176, 2.5), Math.cos(i * 1.7) * 0.1, 0.2 + (i % 3) * 0.14, Math.sin(i * 1.7) * 0.1, 5));
    g.add(cyl(0.21, 0.21, 0.05, mat(0xb08968), 0, 0.66, 0, 10));
  },
  vase: (g) => {
    const vase = new T.Mesh(new T.CylinderGeometry(0.1, 0.17, 0.5, 10), mat(0x4a82c0));
    vase.position.y = 0.25;
    g.add(vase);
    const colors = [0xff5a7a, 0xffd23f, 0xffffff, 0xb86bff];
    for (let i = 0; i < 6; i++) {
      const x = Math.cos(i * 1.1) * 0.1, z = Math.sin(i * 1.1) * 0.1;
      g.add(cyl(0.012, 0.012, 0.4, mat(0x3f8f3a), x, 0.65, z, 4));
      g.add(sphere(0.07, mat(colors[i % 4]!), x * 1.6, 0.9 + (i % 2) * 0.06, z * 1.6, 6));
    }
  },
  fossilcase: (g, w, d) => {
    g.add(box(w - 0.1, 0.7, d - 0.1, mat(0xefe8d8), 0, 0.35, 0));
    const top = new T.Mesh(new T.BoxGeometry(w - 0.2, 0.7, d - 0.2), glass());
    top.position.y = 1.07;
    g.add(top);
    g.add(box(w - 0.1, 0.05, d - 0.1, mat(0xb08968), 0, 0.72, 0, false));
    g.add(sprite('🦴', 0.5, 1.1, -0.4, 0), sprite('🐚', 0.4, 1.0, 0.45, 0));
  },
};

/** Construit le modèle 3D d'un meuble ; `rot` : quarts de tour. Le groupe est centré sur l'emprise (déjà pivotée). */
export function makeFurniture(def: FurnitureDef, rot: number): T.Group {
  const g = new T.Group();
  (BUILDERS[def.model] ?? BUILDERS['chair']!)(g, def.fw, def.fd);
  g.traverse((o) => {
    const m = o as T.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.userData['furniture'] = true;
    }
  });
  const holder = new T.Group();
  g.rotation.y = rot * (Math.PI / 2);
  holder.add(g);
  return holder;
}
