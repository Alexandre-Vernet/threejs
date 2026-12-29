import * as T from 'three';
import { footprint, furnitureDef, petDef, type PetInfo, type PlacedFurniture } from '@rivecourt/shared';
import type { Ctx } from './context';
import { emojiTexture } from './emoji';
import type { RoomKit } from './interiors';

/**
 * Animaux de compagnie : modèles simples (boîtes et ellipsoïdes), animation procédurale, et comportement dans la maison
 * de leur maître : ils se promènent librement entre les meubles, ne sortent jamais, et réagissent aux caresses.
 * Leurs positions ne sont pas synchronisées entre joueurs (décor vivant, chacun voit les siens).
 */

// ---------------------------------------------------------------------------------------------------------------------
// Modèles

const mats = new Map<number, T.MeshStandardMaterial>();
const matOf = (c: number) => {
  let m = mats.get(c);
  if (!m) mats.set(c, (m = new T.MeshStandardMaterial({ color: c, roughness: 0.9 })));
  return m;
};
const BOX = new T.BoxGeometry(1, 1, 1);
const BALL = new T.SphereGeometry(1, 12, 9);

const box = (p: T.Object3D, w: number, h: number, d: number, c: number, x: number, y: number, z: number) => {
  const m = new T.Mesh(BOX, matOf(c));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  p.add(m);
  return m;
};
/** ellipsoïde de demi-axes rx, ry, rz */
const oval = (p: T.Object3D, rx: number, ry: number, rz: number, c: number, x: number, y: number, z: number) => {
  const m = new T.Mesh(BALL, matOf(c));
  m.scale.set(rx, ry, rz);
  m.position.set(x, y, z);
  p.add(m);
  return m;
};
const pivot = (p: T.Object3D, x: number, y: number, z: number) => {
  const g = new T.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
};

/** État transmis à l'animation d'un animal. */
export interface PetPose {
  /** il marche (la vitesse règle la cadence) */
  moving: boolean;
  /** 0 (calme) → 1 (très content) : queue qui remue, petits sauts */
  joy: number;
}

export interface PetModel {
  group: T.Group;
  /** hauteur approximative (m), pour cadrer l'aperçu et placer les cœurs */
  height: number;
  update(dt: number, t: number, pose: PetPose): void;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const pickColor = <C>(list: readonly C[], seed: string): C => list[hash(seed) % list.length]!;

type Builder = (seed: string) => PetModel;

/** quatre pattes qui balancent, deux par deux en opposition */
function limbs(legs: T.Group[], phase: number, amp: number) {
  legs.forEach((l, i) => (l.rotation.x = Math.sin(phase + (i === 0 || i === 3 ? 0 : Math.PI)) * amp));
}

const BUILDERS: Record<string, Builder> = {
  chat: (seed) => {
    const fur = pickColor([0xd98b3a, 0x8a8f98, 0x2b2b30, 0xeee6d8, 0xb08a5a], seed);
    const dark = fur === 0x2b2b30 ? 0x111114 : 0x2b2b30;
    const g = new T.Group();
    const body = pivot(g, 0, 0, 0);
    oval(body, 0.095, 0.09, 0.22, fur, 0, 0.25, 0);
    const head = pivot(body, 0, 0.33, 0.21);
    oval(head, 0.085, 0.078, 0.075, fur, 0, 0, 0);
    for (const sx of [-1, 1]) {
      box(head, 0.03, 0.05, 0.02, fur, sx * 0.05, 0.075, -0.01).rotation.z = -sx * 0.25;
      box(head, 0.018, 0.018, 0.01, 0x9bd37a, sx * 0.032, 0.012, 0.07);
    }
    box(head, 0.02, 0.014, 0.012, 0xe58aa0, 0, -0.012, 0.075);
    const tail = pivot(body, 0, 0.28, -0.2);
    box(tail, 0.03, 0.03, 0.3, fur, 0, 0.09, -0.1).rotation.x = 0.7;
    box(tail, 0.032, 0.032, 0.06, dark, 0, 0.19, -0.17).rotation.x = 0.7;
    const legs: T.Group[] = [];
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) {
      const l = pivot(body, x * 0.06, 0.17, z * 0.14);
      box(l, 0.045, 0.17, 0.05, fur, 0, -0.085, 0);
      legs.push(l);
    }
    let phase = 0;
    return {
      group: g,
      height: 0.42,
      update(dt, t, pose) {
        phase += dt * (pose.moving ? 9 : 0);
        limbs(legs, phase, pose.moving ? 0.6 : 0);
        body.position.y = pose.moving ? Math.abs(Math.sin(phase)) * 0.012 : Math.sin(t * 1.6) * 0.004;
        tail.rotation.z = Math.sin(t * (2 + pose.joy * 4)) * (0.25 + pose.joy * 0.3);
        head.rotation.y = pose.moving ? 0 : Math.sin(t * 0.7) * 0.25;
      },
    };
  },

  chien: (seed) => {
    const fur = pickColor([0xa9743f, 0xd9b77e, 0x4b3a2e, 0xc9c2b4], seed);
    const ear = fur === 0xd9b77e ? 0x9a6a38 : 0x6b4426;
    const g = new T.Group();
    const body = pivot(g, 0, 0, 0);
    oval(body, 0.115, 0.12, 0.27, fur, 0, 0.35, 0);
    box(body, 0.2, 0.06, 0.24, 0xf0e8da, 0, 0.26, 0.02);
    const head = pivot(body, 0, 0.47, 0.29);
    oval(head, 0.095, 0.09, 0.09, fur, 0, 0, 0);
    box(head, 0.075, 0.06, 0.1, 0xe7d3ae, 0, -0.025, 0.1);
    box(head, 0.03, 0.025, 0.02, 0x1a1a1c, 0, -0.005, 0.155);
    for (const sx of [-1, 1]) {
      box(head, 0.04, 0.1, 0.07, ear, sx * 0.1, 0.0, -0.01).rotation.z = sx * 0.3;
      box(head, 0.02, 0.02, 0.01, 0x1a1a1c, sx * 0.04, 0.03, 0.082);
    }
    const tail = pivot(body, 0, 0.4, -0.27);
    box(tail, 0.04, 0.04, 0.24, fur, 0, 0.08, -0.08).rotation.x = 0.8;
    const legs: T.Group[] = [];
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) {
      const l = pivot(body, x * 0.07, 0.27, z * 0.18);
      box(l, 0.06, 0.27, 0.06, fur, 0, -0.135, 0);
      box(l, 0.066, 0.05, 0.075, 0xf0e8da, 0, -0.255, 0.005);
      legs.push(l);
    }
    let phase = 0;
    return {
      group: g,
      height: 0.6,
      update(dt, t, pose) {
        phase += dt * (pose.moving ? 11 : 0);
        limbs(legs, phase, pose.moving ? 0.55 : 0);
        body.position.y = pose.moving ? Math.abs(Math.sin(phase)) * 0.015 : 0;
        tail.rotation.z = Math.sin(t * (4 + pose.joy * 14)) * (0.2 + pose.joy * 0.6);
        head.rotation.x = pose.joy > 0.5 ? -0.25 + Math.sin(t * 6) * 0.08 : 0;
      },
    };
  },

  lapin: (seed) => {
    const fur = pickColor([0xeae6df, 0xb39a7c, 0x8d8d92, 0xd9b99a], seed);
    const g = new T.Group();
    const body = pivot(g, 0, 0, 0);
    oval(body, 0.095, 0.1, 0.16, fur, 0, 0.16, 0);
    const head = pivot(body, 0, 0.25, 0.14);
    oval(head, 0.068, 0.065, 0.078, fur, 0, 0, 0);
    for (const sx of [-1, 1]) {
      box(head, 0.032, 0.2, 0.018, fur, sx * 0.032, 0.14, -0.02).rotation.z = -sx * 0.12;
      box(head, 0.016, 0.15, 0.01, 0xf1b5c0, sx * 0.032, 0.14, -0.01).rotation.z = -sx * 0.12;
      box(head, 0.014, 0.014, 0.01, 0x1a1a1c, sx * 0.03, 0.015, 0.07);
    }
    box(head, 0.016, 0.012, 0.01, 0xe58aa0, 0, -0.012, 0.078);
    oval(body, 0.04, 0.04, 0.04, 0xffffff, 0, 0.17, -0.17);
    for (const sx of [-1, 1]) {
      oval(body, 0.03, 0.05, 0.08, fur, sx * 0.075, 0.07, -0.08);
      oval(body, 0.02, 0.04, 0.03, fur, sx * 0.05, 0.05, 0.12);
    }
    let phase = 0;
    return {
      group: g,
      height: 0.42,
      update(dt, t, pose) {
        phase += dt * (pose.moving ? 8 : 0);
        // bonds : le corps monte et redescend, les oreilles suivent
        const hop = pose.moving ? Math.abs(Math.sin(phase)) : 0;
        g.position.y = hop * 0.09;
        body.rotation.x = pose.moving ? -Math.sin(phase) * 0.12 : 0;
        head.rotation.x = pose.moving ? 0 : Math.sin(t * 5) * 0.05 * (0.4 + pose.joy);
      },
    };
  },

  hamster: (seed) => {
    const fur = pickColor([0xd9a45f, 0xe9dcc6, 0xa8784a, 0x8a8a8a], seed);
    const g = new T.Group();
    const body = pivot(g, 0, 0, 0);
    oval(body, 0.07, 0.065, 0.095, fur, 0, 0.07, 0);
    oval(body, 0.055, 0.04, 0.07, 0xfff4e0, 0, 0.045, 0.02);
    const head = pivot(body, 0, 0.09, 0.085);
    oval(head, 0.05, 0.047, 0.05, fur, 0, 0, 0);
    for (const sx of [-1, 1]) {
      oval(head, 0.016, 0.02, 0.008, 0xe9b3b3, sx * 0.04, 0.045, -0.01);
      box(head, 0.01, 0.01, 0.008, 0x1a1a1c, sx * 0.026, 0.012, 0.045);
    }
    box(head, 0.012, 0.01, 0.008, 0xe58aa0, 0, -0.01, 0.05);
    const legs: T.Group[] = [];
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) {
      const l = pivot(body, x * 0.04, 0.03, z * 0.05);
      box(l, 0.025, 0.03, 0.03, 0xf3c9c9, 0, -0.012, 0);
      legs.push(l);
    }
    let phase = 0;
    return {
      group: g,
      height: 0.16,
      update(dt, t, pose) {
        phase += dt * (pose.moving ? 16 : 0);
        limbs(legs, phase, pose.moving ? 0.8 : 0);
        body.position.y = pose.moving ? Math.abs(Math.sin(phase)) * 0.006 : 0;
        head.position.y = 0.09 + (pose.moving ? 0 : Math.sin(t * 6) * 0.004);
      },
    };
  },

  perroquet: (seed) => {
    const [main, wing, belly] = pickColor(
      [
        [0xd7263d, 0x2a6fdb, 0xf2b134],
        [0x2e9e5b, 0xf2c230, 0x1f6f9e],
        [0x2a6fdb, 0xf2c230, 0x9ad0f0],
      ] as const,
      seed,
    );
    const g = new T.Group();
    const body = pivot(g, 0, 0, 0);
    const torso = oval(body, 0.07, 0.115, 0.065, main, 0, 0.22, 0);
    torso.rotation.x = 0.25;
    oval(body, 0.055, 0.08, 0.04, belly, 0, 0.21, 0.03).rotation.x = 0.25;
    const head = pivot(body, 0, 0.35, 0.035);
    oval(head, 0.055, 0.055, 0.055, main, 0, 0, 0);
    box(head, 0.03, 0.035, 0.045, 0xf0ead8, 0, -0.005, 0.06).rotation.x = 0.3;
    box(head, 0.022, 0.03, 0.03, 0x2b2b30, 0, -0.03, 0.068);
    for (const sx of [-1, 1]) {
      box(head, 0.012, 0.012, 0.01, 0x1a1a1c, sx * 0.03, 0.015, 0.045);
      box(body, 0.02, 0.13, 0.07, wing, sx * 0.075, 0.22, -0.01).rotation.z = sx * 0.12;
    }
    box(body, 0.045, 0.02, 0.2, wing, 0, 0.13, -0.13).rotation.x = -0.35;
    const legs: T.Group[] = [];
    for (const sx of [-1, 1]) {
      const l = pivot(body, sx * 0.03, 0.11, 0.01);
      box(l, 0.012, 0.11, 0.012, 0xe9953a, 0, -0.05, 0);
      box(l, 0.03, 0.01, 0.045, 0xe9953a, 0, -0.1, 0.015);
      legs.push(l);
    }
    let phase = 0;
    return {
      group: g,
      height: 0.42,
      update(dt, t, pose) {
        phase += dt * (pose.moving ? 10 : 0);
        legs.forEach((l, i) => (l.rotation.x = pose.moving ? Math.sin(phase + i * Math.PI) * 0.7 : 0));
        body.position.y = pose.moving ? Math.abs(Math.sin(phase)) * 0.02 : 0;
        head.rotation.z = Math.sin(t * (pose.joy > 0.3 ? 6 : 1.3)) * (0.15 + pose.joy * 0.25);
      },
    };
  },

  tortue: (seed) => {
    const shell = pickColor([0x6b7a3a, 0x8a6b3a, 0x4f7a4a], seed);
    const skin = 0xa9b86a;
    const g = new T.Group();
    const body = pivot(g, 0, 0, 0);
    oval(body, 0.14, 0.075, 0.17, shell, 0, 0.095, 0);
    for (const [x, z] of [[0, 0], [0.07, 0.07], [-0.07, 0.07], [0.07, -0.07], [-0.07, -0.07]] as const)
      oval(body, 0.035, 0.012, 0.035, 0xc3b273, x, 0.165 - (x || z ? 0.012 : 0), z);
    const head = pivot(body, 0, 0.08, 0.19);
    oval(head, 0.04, 0.035, 0.05, skin, 0, 0, 0.02);
    for (const sx of [-1, 1]) box(head, 0.01, 0.01, 0.008, 0x1a1a1c, sx * 0.022, 0.012, 0.06);
    const legs: T.Group[] = [];
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) {
      const l = pivot(body, x * 0.11, 0.05, z * 0.1);
      box(l, 0.05, 0.05, 0.06, skin, 0, -0.02, 0);
      legs.push(l);
    }
    box(body, 0.03, 0.025, 0.05, skin, 0, 0.06, -0.19);
    let phase = 0;
    return {
      group: g,
      height: 0.2,
      update(dt, t, pose) {
        phase += dt * (pose.moving ? 3 : 0);
        limbs(legs, phase, pose.moving ? 0.5 : 0);
        head.position.z = 0.19 + (pose.moving ? 0.02 : Math.sin(t * 0.8) * 0.015);
        body.rotation.z = pose.moving ? Math.sin(phase) * 0.04 : 0;
      },
    };
  },

  /** deux poissons rouges dans un bocal posé sur un petit guéridon (ils ne se promènent pas) */
  poissons: () => {
    const g = new T.Group();
    const wood = 0x8a5a2b;
    const stand = new T.Mesh(new T.CylinderGeometry(0.1, 0.13, 0.5, 12), matOf(wood));
    stand.position.y = 0.25;
    g.add(stand);
    box(g, 0.32, 0.03, 0.32, wood, 0, 0.51, 0);
    const bowl = new T.Mesh(
      BALL,
      new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false }),
    );
    bowl.scale.setScalar(0.2);
    bowl.position.y = 0.72;
    g.add(bowl);
    const water = new T.Mesh(
      BALL,
      new T.MeshStandardMaterial({ color: 0x48cae4, transparent: true, opacity: 0.3, roughness: 0.1, depthWrite: false }),
    );
    water.scale.set(0.185, 0.16, 0.185);
    water.position.y = 0.71;
    g.add(water);
    oval(g, 0.14, 0.018, 0.14, 0xd9c7a0, 0, 0.57, 0);
    oval(g, 0.03, 0.04, 0.02, 0x3f9b5a, 0.05, 0.6, 0.03);
    const fish: T.Group[] = [];
    for (let i = 0; i < 2; i++) {
      const f = new T.Group();
      oval(f, 0.025, 0.022, 0.045, i ? 0xffd60a : 0xff7b00, 0, 0, 0);
      box(f, 0.006, 0.04, 0.03, i ? 0xffd60a : 0xff5a00, 0, 0, -0.05).rotation.x = 0.3;
      box(f, 0.006, 0.025, 0.02, 0x111111, 0.02, 0.008, 0.03);
      g.add(f);
      fish.push(f);
    }
    return {
      group: g,
      height: 0.95,
      update(_dt, t) {
        fish.forEach((f, i) => {
          const a = t * (0.9 + i * 0.3) + i * 3;
          const r = 0.09 + i * 0.015;
          f.position.set(Math.cos(a) * r, 0.7 + Math.sin(t * 1.3 + i) * 0.04, Math.sin(a) * r);
          f.rotation.y = -a + Math.PI;
          f.children[1]!.rotation.y = Math.sin(t * 12 + i) * 0.5;
        });
      },
    };
  },
};

/** Modèle 3D d'un animal ; `seed` (le prénom) choisit sa robe. `null` pour une espèce inconnue. */
export function makePet(kind: string, seed: string): PetModel | null {
  return BUILDERS[kind]?.(seed) ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Comportement dans la maison

/** réactions : texte affiché à la caresse, et notes du petit son */
const REACTIONS: Record<string, { pet: string[]; play: string; notes: number[] }> = {
  chat: { pet: ['ronronne', 'se frotte contre vos jambes', 'ferme les yeux de bonheur'], play: 'court après une pelote imaginaire', notes: [880, 1175, 988] },
  chien: { pet: ['remue la queue', 'vous lèche la main', 'aboie de joie'], play: 'fait des cabrioles dans tout le salon', notes: [330, 440, 330] },
  lapin: { pet: ['frétille du nez', 'se laisse caresser les oreilles', 'fait un petit saut de joie'], play: 'bondit dans tous les sens', notes: [1046, 1318] },
  hamster: { pet: ['vous grignote le doigt', 'remplit ses bajoues', 'se frotte le museau'], play: 'court à toute vitesse', notes: [1568, 1760, 1568] },
  perroquet: { pet: ['dit « Bonjour ! »', 'siffle un air joyeux', 'lisse ses plumes'], play: 'sautille de meuble en meuble', notes: [784, 988, 1175, 988] },
  tortue: { pet: ['sort la tête de sa carapace', 'cligne lentement des yeux', 'avance d’un pas (lentement)'], play: 'accélère… un tout petit peu', notes: [262, 330] },
  poissons: { pet: ['viennent à la surface', 'avalent les flocons', 'font des bulles'], play: 'nagent en rond, ravis', notes: [1319, 1568] },
};

/** taille d'une case de la grille de déplacement (m) */
const CELL = 0.5;
/** marge gardée le long des murs et autour des meubles (m) */
const WALL_GAP = 0.3;
const FURNITURE_GAP = 0.2;

interface Pet {
  info: PetInfo;
  model: PetModel;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  path: [number, number][];
  state: 'idle' | 'walk' | 'happy' | 'play';
  timer: number;
  /** la dernière caresse est assez récente pour proposer de jouer */
  fresh: number;
  roams: boolean;
  pos: T.Vector3;
  interact: { pos: T.Vector3; radius: number; label: () => string | null; action: () => void };
  joy: number;
}

const SPEEDS: Record<string, number> = { chat: 0.9, chien: 1.5, lapin: 1.1, hamster: 0.9, perroquet: 0.8, tortue: 0.18 };

/**
 * Les animaux d'une maison : créés / retirés quand la liste du propriétaire change, animés seulement quand le joueur
 * est dans la pièce. Ils évitent les meubles (grille de cases de 50 cm, recalculée à chaque changement de décoration).
 */
export class HomePets {
  private root: T.Group;
  private pets: Pet[] = [];
  private blocked = new Uint8Array(0);
  private nx = 0;
  private nz = 0;
  private hearts: { s: T.Sprite; age: number }[] = [];
  private key = '';

  constructor(private ctx: Ctx, private k: RoomKit) {
    this.root = k.grp(0, 0);
    this.root.userData['dynamic'] = true; // jamais fusionné : les animaux bougent
    ctx.updaters.push((dt, t) => this.update(dt, t));
  }

  /** Liste des animaux et des meubles à jour (à chaque message `home`). */
  sync(pets: PetInfo[], furniture: readonly PlacedFurniture[]) {
    this.buildGrid(furniture);
    const key = pets.map((p) => `${p.kind}:${p.name}`).join('|');
    if (key !== this.key) {
      this.key = key;
      for (const p of this.pets) this.remove(p);
      this.pets = [];
      for (const info of pets) this.add(info);
    } else {
      // même troupe, mais un meuble a pu atterrir sous un animal ou sur le bocal
      for (const p of this.pets) {
        if (!p.roams) this.placeBowl(p);
        else if (this.isBlocked(p.x, p.z)) this.respawn(p);
      }
    }
  }

  private buildGrid(furniture: readonly PlacedFurniture[]) {
    const { w, d } = this.k;
    this.nx = Math.ceil(w / CELL);
    this.nz = Math.ceil(d / CELL);
    this.blocked = new Uint8Array(this.nx * this.nz);
    const boxes: [number, number, number, number][] = [];
    for (const f of furniture) {
      const def = furnitureDef(f.id);
      if (!def || def.layer !== 'object') continue;
      const fp = footprint(def, f.rot);
      boxes.push([f.x - FURNITURE_GAP, f.x + fp.w + FURNITURE_GAP, f.z - FURNITURE_GAP, f.z + fp.d + FURNITURE_GAP]);
    }
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < this.nx; ix++) {
        const x = (ix + 0.5) * CELL, z = (iz + 0.5) * CELL; // repère de la pièce : coin nord-ouest en (0, 0)
        const wall = x < WALL_GAP || z < WALL_GAP || x > w - WALL_GAP || z > d - WALL_GAP;
        const inside = boxes.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
        this.blocked[iz * this.nx + ix] = wall || inside ? 1 : 0;
      }
    }
  }

  /** coordonnées pièce (coin nord-ouest) ↔ repère local de la pièce (centre) */
  private toLocal(x: number, z: number): [number, number] {
    return [x - this.k.w / 2, z - this.k.d / 2];
  }

  private cellOf(x: number, z: number): [number, number] {
    return [Math.min(this.nx - 1, Math.max(0, Math.floor(x / CELL))), Math.min(this.nz - 1, Math.max(0, Math.floor(z / CELL)))];
  }

  private isBlocked(x: number, z: number) {
    const [ix, iz] = this.cellOf(x, z);
    return this.blocked[iz * this.nx + ix] === 1;
  }

  /** Cases libres atteignables depuis (x, z), avec leur distance (en cases) et leur parent : sert de plan de route. */
  private flood(x: number, z: number) {
    const dist = new Int16Array(this.nx * this.nz).fill(-1);
    const from = new Int32Array(this.nx * this.nz).fill(-1);
    const [sx, sz] = this.cellOf(x, z);
    const start = sz * this.nx + sx;
    const queue = [start];
    dist[start] = 0;
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q]!;
      const cx = c % this.nx, cz = (c - cx) / this.nx;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= this.nx || nz >= this.nz) continue;
        const n = nz * this.nx + nx;
        if (dist[n] !== -1 || this.blocked[n]) continue;
        dist[n] = dist[c]! + 1;
        from[n] = c;
        queue.push(n);
      }
    }
    return { dist, from, queue };
  }

  /** Une destination libre et atteignable, pas trop près ; renvoie le chemin (centres de cases). */
  private route(p: Pet, far: boolean): [number, number][] {
    const { dist, from, queue } = this.flood(p.x, p.z);
    const min = far ? 6 : 2;
    const candidates = queue.filter((c) => dist[c]! >= min && dist[c]! <= (far ? 40 : 14));
    const goal = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)]! : queue[queue.length - 1]!;
    const path: [number, number][] = [];
    for (let c = goal; c !== -1 && dist[c]! > 0; c = from[c]!) {
      const cx = c % this.nx, cz = (c - cx) / this.nx;
      path.push([(cx + 0.5) * CELL, (cz + 0.5) * CELL]);
    }
    return path.reverse();
  }

  private freeSpot(): [number, number] | null {
    const free: [number, number][] = [];
    for (let iz = 0; iz < this.nz; iz++)
      for (let ix = 0; ix < this.nx; ix++) if (!this.blocked[iz * this.nx + ix]) free.push([(ix + 0.5) * CELL, (iz + 0.5) * CELL]);
    return free.length ? free[Math.floor(Math.random() * free.length)]! : null;
  }

  // ---------- création ----------

  private add(info: PetInfo) {
    const def = petDef(info.kind);
    const model = makePet(info.kind, info.name);
    if (!def || !model) return;
    this.root.add(model.group);
    const pos = new T.Vector3();
    const pet: Pet = {
      info,
      model,
      x: 0,
      z: 0,
      yaw: Math.random() * Math.PI * 2,
      speed: SPEEDS[info.kind] ?? 0.8,
      path: [],
      state: 'idle',
      timer: 1 + Math.random() * 3,
      fresh: 0,
      roams: def.roams,
      pos,
      joy: 0,
      interact: {
        pos,
        radius: def.roams ? 2.2 : 2.4,
        label: () => {
          if (!this.k.active() || this.ctx.hud.uiHidden) return null;
          if (!def.roams) return `Nourrir ${info.name} (${def.icon})`;
          return pet.fresh > 0 ? `Jouer avec ${info.name} (${def.icon})` : `Caresser ${info.name} (${def.icon})`;
        },
        action: () => this.touch(pet),
      },
    };
    this.pets.push(pet);
    this.ctx.interactables.push(pet.interact);
    if (def.roams) this.respawn(pet);
    else this.placeBowl(pet);
    this.apply(pet);
  }

  private remove(p: Pet) {
    this.root.remove(p.model.group);
    const i = this.ctx.interactables.indexOf(p.interact);
    if (i >= 0) this.ctx.interactables.splice(i, 1);
  }

  /** Pose (ou repose) l'animal sur une case libre, loin de la porte si possible. */
  private respawn(p: Pet) {
    const spot = this.freeSpot() ?? [this.k.w / 2, this.k.d - 2.2];
    p.x = spot[0];
    p.z = spot[1];
    p.path = [];
    p.state = 'idle';
    p.timer = 0.5 + Math.random() * 2;
    this.apply(p);
  }

  /** Le bocal prend le premier coin libre (la maison n'est jamais encombrée par lui : il se déplace si un meuble arrive). */
  private placeBowl(p: Pet) {
    const { w, d } = this.k;
    const corners: [number, number][] = [[w - 0.7, 0.7], [0.7, 0.7], [w - 0.7, d - 0.7], [0.7, d - 0.7]];
    const spot = corners.find(([x, z]) => !this.isBlocked(x, z) && !this.isBlocked(x - 0.5, z) && !this.isBlocked(x, z + 0.5)) ?? this.freeSpot() ?? corners[0]!;
    p.x = spot[0];
    p.z = spot[1];
    this.apply(p);
  }

  /** Reporte la position de la grille sur le modèle et sur l'interaction. */
  private apply(p: Pet) {
    const [lx, lz] = this.toLocal(p.x, p.z);
    p.model.group.position.x = lx;
    p.model.group.position.z = lz;
    p.model.group.rotation.y = p.yaw;
    p.pos.set(this.k.ox + lx, 0, this.k.oz + lz);
  }

  // ---------- interaction ----------

  private touch(p: Pet) {
    const ctx = this.ctx;
    const def = petDef(p.info.kind)!;
    const r = REACTIONS[p.info.kind]!;
    const playing = p.fresh > 0 && p.roams;
    p.fresh = playing ? 0 : 8;
    p.state = playing ? 'play' : 'happy';
    p.timer = playing ? 5 : 2.8;
    p.path = [];
    if (!playing) this.faceTo(p, ctx.player.pos);
    const line = playing ? r.play : r.pet[Math.floor(Math.random() * r.pet.length)]!;
    ctx.hud.toast(`${def.icon} ${p.info.name} ${line}`, 2600);
    ctx.sfx.melody(r.notes, 0.09, p.pos);
    this.heart(p, playing ? '🎾' : '❤️');
    this.heart(p, '✨');
    ctx.effects.sparkleBurst(p.pos.clone().setY(p.model.height * 0.9), 0xff8fb1, 14);
    ctx.game.emit('pet', p.info.kind);
  }

  private faceTo(p: Pet, at: T.Vector3) {
    p.yaw = Math.atan2(at.x - p.pos.x, at.z - p.pos.z);
  }

  private heart(p: Pet, icon: string) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(icon), transparent: true, depthTest: false, fog: false }));
    s.scale.setScalar(0.3);
    s.renderOrder = 9;
    s.position.copy(p.model.group.position).add(new T.Vector3((Math.random() - 0.5) * 0.25, p.model.height + 0.15, 0));
    this.root.add(s);
    this.hearts.push({ s, age: 0 });
  }

  // ---------- boucle ----------

  private update(dt: number, t: number) {
    if (!this.k.active() || !this.pets.length) return;
    dt = Math.min(dt, 0.1);
    for (const p of this.pets) {
      p.joy = Math.max(0, p.joy - dt * 0.5);
      p.fresh = Math.max(0, p.fresh - dt);
      if (!p.roams) {
        p.model.update(dt, t, { moving: false, joy: p.state === 'happy' ? 1 : 0 });
        p.timer -= dt;
        if (p.timer <= 0) p.state = 'idle';
        continue;
      }
      let moving = false;
      p.timer -= dt;
      if (p.state === 'happy') {
        p.joy = 1;
        if (p.timer <= 0) this.rest(p);
      } else if (p.state === 'idle') {
        if (p.timer <= 0) {
          p.path = this.route(p, true);
          p.state = p.path.length ? 'walk' : 'idle';
          p.timer = p.path.length ? 0 : 1 + Math.random() * 2;
        }
      } else {
        // marche ou jeu : on suit le chemin ; en jeu, on file plus vite et on repart tout de suite
        const play = p.state === 'play';
        p.joy = play ? 1 : p.joy;
        const goal = p.path[0];
        if (goal) {
          const dx = goal[0] - p.x, dz = goal[1] - p.z;
          const len = Math.hypot(dx, dz);
          const step = p.speed * (play ? 2.2 : 1) * dt;
          if (len <= step) {
            p.x = goal[0];
            p.z = goal[1];
            p.path.shift();
          } else {
            p.x += (dx / len) * step;
            p.z += (dz / len) * step;
            const want = Math.atan2(dx, dz);
            let diff = want - p.yaw;
            diff = Math.atan2(Math.sin(diff), Math.cos(diff));
            p.yaw += diff * Math.min(1, dt * 8);
            moving = true;
          }
        } else if (play) {
          p.path = this.route(p, true);
        } else this.rest(p);
        if (play && p.timer <= 0) this.rest(p);
      }
      p.model.update(dt * (p.state === 'play' ? 1.8 : 1), t, { moving, joy: p.joy });
      this.apply(p);
    }
    for (const h of [...this.hearts]) {
      h.age += dt;
      h.s.position.y += dt * 0.35;
      (h.s.material as T.SpriteMaterial).opacity = Math.max(0, 1 - h.age / 1.4);
      if (h.age > 1.4) {
        this.root.remove(h.s);
        (h.s.material as T.SpriteMaterial).dispose();
        this.hearts.splice(this.hearts.indexOf(h), 1);
      }
    }
  }

  /** Pause entre deux promenades. */
  private rest(p: Pet) {
    p.state = 'idle';
    p.path = [];
    p.timer = 1.5 + Math.random() * 4;
  }

  /** Pour les tests : état des animaux de la pièce. */
  debug() {
    return this.pets.map((p) => ({ name: p.info.name, kind: p.info.kind, x: +p.x.toFixed(2), z: +p.z.toFixed(2), state: p.state, blocked: this.isBlocked(p.x, p.z), roams: p.roams }));
  }
}
