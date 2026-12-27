import * as T from 'three';import { Ctx, NpcSpawn } from './context';
import { box as mkBox, canvasTex, cyl as mkCyl, mat, signTexture, sphere as mkSphere } from './kit';

export type FloorKind = 'wood' | 'darkwood' | 'tile' | 'checker' | 'carpet' | 'concrete' | 'lino' | 'marble';

/** Description d'une pièce (un « modèle » partagé par toutes les portes qui y mènent). */
export interface RoomSpec {
  key: string;
  title: string;
  icon: string;
  /** dimensions intérieures (m) : la porte est au milieu du mur sud (+z) */
  w: number;
  d: number;
  h?: number;
  floor: FloorKind;
  wall: number;
  /** couleur de la plinthe / des bandeaux */
  accent?: number;
  /** horaires d'ouverture (heure de jeu) ; absent = toujours ouvert */
  hours?: [number, number];
  /** ajoute un badge « lieu visité » à la première entrée */
  badge?: boolean;
  build: (k: RoomKit) => void;
}

type Colorish = number | T.Material;
const asMat = (c: Colorish) => (typeof c === 'number' ? mat(c) : c);

/** Matériau « lumière du jour » des fenêtres intérieures : bleu clair le jour, bleu nuit la nuit. */
const dayWindow = new T.MeshBasicMaterial({ color: 0xcfe9ff });
const warmPanel = new T.MeshBasicMaterial({ color: 0xfff2d6 });
const DAY_WINDOW = new T.Color(0xcfe9ff), NIGHT_WINDOW = new T.Color(0x16213f);

const floorCache = new Map<string, T.MeshStandardMaterial>();
const floorMaterial = (kind: FloorKind, w: number, d: number) => {
  const key = `${kind}|${w}|${d}`;
  let m = floorCache.get(key);
  if (m) return m;
  const tex = canvasTex(128, 128, (g, s) => {
    const fill = (c: string) => { g.fillStyle = c; g.fillRect(0, 0, s, s); };
    switch (kind) {
      case 'wood':
      case 'darkwood': {
        fill(kind === 'wood' ? '#b98a54' : '#5b3b25');
        for (let i = 0; i < 4; i++) {
          g.fillStyle = `rgba(0,0,0,${0.06 + (i % 2) * 0.06})`;
          g.fillRect(0, i * 32, s, 30);
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.fillRect(0, i * 32 + 30, s, 2);
          g.fillRect(((i * 53) % s), i * 32, 2, 30);
        }
        break;
      }
      case 'tile':
      case 'marble':
        fill(kind === 'tile' ? '#e8e2d4' : '#d5d6da');
        g.strokeStyle = kind === 'tile' ? '#b9b2a0' : '#9a9ca4';
        g.lineWidth = 3;
        g.strokeRect(0, 0, s, s);
        g.strokeRect(s / 2, 0, 1, s);
        break;
      case 'checker':
        for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = (x + y) % 2 ? '#222' : '#f2efe6'; g.fillRect(x * 64, y * 64, 64, 64); }
        break;
      case 'carpet':
        fill('#7a5a6a');
        for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
        break;
      case 'lino':
        fill('#c9d6c0');
        g.fillStyle = 'rgba(0,0,0,0.05)';
        g.fillRect(0, 0, s / 2, s / 2);
        g.fillRect(s / 2, s / 2, s / 2, s / 2);
        break;
      default:
        fill('#8e9094');
        for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * s, Math.random() * s, 3, 3); }
    }
  });
  tex.repeat.set(w / 2.4, d / 2.4);
  m = new T.MeshStandardMaterial({ map: tex, roughness: kind === 'marble' ? 0.35 : 0.85 });
  floorCache.set(key, m);
  return m;
};

/** Outils pour meubler une pièce. Repère local : origine au centre, sol à y = 0, porte côté +z. */
export class RoomKit {
  /** conteneur de tout le décor (fusionné par matériau une fois la pièce construite) */
  readonly g = new T.Group();
  constructor(readonly ctx: Ctx, readonly spec: RoomSpec, readonly ox: number, readonly oz: number) {}

  get w() { return this.spec.w; }
  get d() { return this.spec.d; }
  get h() { return this.spec.h ?? 3.4; }

  world(x: number, y: number, z: number) {
    return new T.Vector3(this.ox + x, y, this.oz + z);
  }

  /** groupe positionné (et tourné) : les meubles y sont décrits dans leur propre repère */
  grp(x: number, z: number, rot = 0, y = 0, parent: T.Object3D = this.g) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = rot;
    parent.add(g);
    return g;
  }

  box(w: number, h: number, d: number, c: Colorish, x = 0, y = 0, z = 0, parent: T.Object3D = this.g, shadow = true) {
    const m = mkBox(w, h, d, asMat(c), x, y, z, shadow);
    parent.add(m);
    return m;
  }

  cyl(rt: number, rb: number, h: number, c: Colorish, x = 0, y = 0, z = 0, parent: T.Object3D = this.g, seg = 12) {
    const m = mkCyl(rt, rb, h, asMat(c), x, y, z, seg);
    parent.add(m);
    return m;
  }

  ball(r: number, c: Colorish, x = 0, y = 0, z = 0, parent: T.Object3D = this.g, seg = 10) {
    const m = mkSphere(r, asMat(c), x, y, z, seg);
    parent.add(m);
    return m;
  }

  /** plan vertical décoratif (tableau, affiche, écran…) */
  panel(w: number, h: number, c: Colorish | T.Texture, x: number, y: number, z: number, rot = 0, parent: T.Object3D = this.g) {
    const material = c instanceof T.Texture ? new T.MeshStandardMaterial({ map: c, roughness: 0.6 }) : asMat(c);
    const m = new T.Mesh(new T.PlaneGeometry(w, h), material);
    m.position.set(x, y, z);
    m.rotation.y = rot;
    parent.add(m);
    return m;
  }

  /** enseigne / affiche avec du texte */
  label(text: string, bg: string, fg: string, w: number, h: number, x: number, y: number, z: number, rot = 0, parent: T.Object3D = this.g) {
    return this.panel(w, h, signTexture(text, bg, fg, 512, Math.max(64, Math.round((512 * h) / w))), x, y, z, rot, parent);
  }

  /** obstacle (repère local de la pièce, axes alignés) */
  solid(x0: number, x1: number, z0: number, z1: number, top = 3) {
    return this.ctx.colliders.addBox(this.ox + Math.min(x0, x1), this.ox + Math.max(x0, x1), this.oz + Math.min(z0, z1), this.oz + Math.max(z0, z1), top);
  }

  /** obstacle centré en (x, z) de taille w × d, tourné de `rot` (multiples de 90° uniquement) */
  solidAt(x: number, z: number, w: number, d: number, rot = 0, top = 2) {
    const q = Math.abs(Math.sin(rot)) > 0.5;
    const hw = (q ? d : w) / 2, hd = (q ? w : d) / 2;
    this.solid(x - hw, x + hw, z - hd, z + hd, top);
  }

  npc(sp: Omit<NpcSpawn, 'pos' | 'yaw'> & { x: number; z: number; yaw?: number }) {
    const { x, z, yaw = 0, ...rest } = sp;
    this.pending.push({ ...rest, pos: this.world(x, 0, z), yaw, radius: rest.radius ?? 4.5 });
  }

  act(x: number, z: number, radius: number, label: () => string | null, action: () => void) {
    const pos = this.world(x, 0, z);
    this.ctx.interactables.push({ pos, radius, label: () => (this.active() ? label() : null), action });
    return pos;
  }

  /** vrai quand le joueur se trouve dans cette pièce (évite que les interactions d'un intérieur se déclenchent à l'extérieur) */
  active: () => boolean = () => true;
  readonly pending: NpcSpawn[] = [];
}

interface Room {
  spec: RoomSpec;
  kit: RoomKit;
  g: T.Group;
  ox: number;
  oz: number;
}

interface Door {
  key: string;
  /** devant la porte (position des pieds) */
  pos: T.Vector3;
  /** direction (unitaire, horizontale) qui s'éloigne de la porte vers l'extérieur */
  out: T.Vector3;
  /** numéro de parcelle si c'est la porte d'une maison que l'on peut habiter */
  plot?: number;
}

/** Branchement des maisons des joueurs sur les portes des maisons du village. */
export interface HomeHook {
  /** pièce à construire pour cette porte : la maison du joueur si elle est habitée, sinon la pièce d'origine */
  roomKey(plot: number, base: string): string;
  label(plot: number, base: string): string;
  /** appelé avant d'entrer : `go()` entre quand le serveur a donné son accord */
  gate(plot: number, go: () => void): void;
}

/**
 * Intérieurs : chaque boutique, immeuble ou maison est une vraie pièce meublée, construite à la première visite
 * loin de la carte (x ≥ 3000, hors de portée de la caméra du village). Entrer = fondu au noir + téléportation ;
 * dedans, le soleil est coupé et un éclairage d'ambiance chaud prend le relais.
 */
export class Interiors {
  /** pièce où se trouve le joueur (null dehors) */
  inside: { room: Room; door: Door } | null = null;
  private specs = new Map<string, RoomSpec>();
  private slots = new Map<string, number>();
  private rooms = new Map<string, Room>();
  private fading = false;
  /** portes d'entrée enregistrées (lecture seule : sert aux tests et au débogage) */
  readonly doors: Door[] = [];
  homeHook?: HomeHook;

  constructor(private ctx: Ctx) {
    ctx.updaters.push(() => this.update());
  }

  /** enregistre un modèle de pièce (sans le construire) */
  register(spec: RoomSpec) {
    if (this.specs.has(spec.key)) return;
    this.specs.set(spec.key, spec);
    this.slots.set(spec.key, this.slots.size);
  }

  has(key: string) {
    return this.specs.has(key);
  }

  /** Place une porte d'entrée qui mène à la pièce `key`. `pos` : position des pieds devant la porte ; `out` : direction vers la rue. */
  addDoor(key: string, pos: T.Vector3, out: T.Vector3, radius = 3.2, plot?: number) {
    const spec = this.specs.get(key);
    if (!spec) throw new Error(`Pièce inconnue : ${key}`);
    const door: Door = { key, pos: pos.clone(), out: out.clone().setY(0).normalize(), ...(plot !== undefined ? { plot } : {}) };
    this.doors.push(door);
    const open = () => this.isOpen(spec);
    this.ctx.interactables.push({
      pos: door.pos, radius,
      label: () => {
        if (this.inside || this.fading) return null;
        if (!open()) return `${spec.title} — fermé (ouvre à ${spec.hours![0]} h)`;
        const base = `Entrer : ${spec.title}`;
        return plot !== undefined && this.homeHook ? this.homeHook.label(plot, base) : base;
      },
      action: () => {
        if (this.fading || this.inside) return;
        if (!open()) {
          this.ctx.hud.toast(`🔒 ${spec.title} est fermé · ouverture à ${spec.hours![0]} h`, 2600);
          this.ctx.sfx.beep(200, 0.2);
          return;
        }
        if (plot !== undefined && this.homeHook) this.homeHook.gate(plot, () => this.enter(door));
        else this.enter(door);
      },
    });
  }

  private isOpen(spec: RoomSpec) {
    if (!spec.hours) return true;
    const h = this.ctx.env.hour;
    return h >= spec.hours[0] && h < spec.hours[1];
  }

  // ---------- construction à la demande ----------
  private ensure(key: string): Room {
    let room = this.rooms.get(key);
    if (room) return room;
    const spec = this.specs.get(key)!;
    const slot = this.slots.get(key)!;
    const ox = 3000 + (slot % 8) * 70, oz = Math.floor(slot / 8) * 70;
    const kit = new RoomKit(this.ctx, spec, ox, oz);
    kit.active = () => this.inside?.room.spec.key === key;
    this.shell(kit);
    spec.build(kit);
    kit.g.position.set(ox, 0, oz);
    kit.g.visible = false;
    this.ctx.scene.add(kit.g);
    this.merge(kit.g);
    kit.g.updateMatrixWorld(true);
    // la pièce ne bouge plus jamais : on évite à Three.js de recalculer ses matrices à chaque image
    kit.g.matrixWorldAutoUpdate = false;
    kit.g.matrixAutoUpdate = false;
    for (const sp of kit.pending) this.ctx.spawnNpc?.(sp);
    room = { spec, kit, g: kit.g, ox, oz };
    this.rooms.set(key, room);
    return room;
  }

  /** murs, sol, plafond, fenêtres, porte de sortie */
  private shell(k: RoomKit) {
    const { w, d, h } = k;
    const s = k.spec;
    const wall = mat(s.wall), trim = mat(s.accent ?? 0xf4efe4), t = 0.3;
    // sol
    const floor = new T.Mesh(new T.PlaneGeometry(w, d), floorMaterial(s.floor, w, d));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.01;
    floor.receiveShadow = true;
    k.g.add(floor);
    // plafond : ne projette pas d'ombre (sinon la pièce serait noire), panneaux lumineux
    k.box(w + 2 * t, 0.2, d + 2 * t, mat(0xf3efe6, { emissive: 0xf3efe6, emissiveIntensity: 0.55 }), 0, h + 0.1, 0, k.g, false);
    const nx = Math.max(1, Math.round(w / 5)), nz = Math.max(1, Math.round(d / 5));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const lamp = new T.Mesh(new T.BoxGeometry(1.5, 0.05, 0.6), warmPanel);
      lamp.position.set(((i + 0.5) / nx - 0.5) * w, h - 0.02, ((j + 0.5) / nz - 0.5) * d);
      k.g.add(lamp);
    }
    // murs (épaisseur à l'extérieur) + plinthes
    k.box(w + 2 * t, h, t, wall, 0, h / 2, -d / 2 - t / 2);
    k.box(w + 2 * t, h, t, wall, 0, h / 2, d / 2 + t / 2);
    k.box(t, h, d, wall, -w / 2 - t / 2, h / 2, 0);
    k.box(t, h, d, wall, w / 2 + t / 2, h / 2, 0);
    k.box(w, 0.14, 0.05, trim, 0, 0.07, -d / 2 + 0.03, k.g, false);
    k.box(w, 0.14, 0.05, trim, 0, 0.07, d / 2 - 0.03, k.g, false);
    k.box(0.05, 0.14, d, trim, -w / 2 + 0.03, 0.07, 0, k.g, false);
    k.box(0.05, 0.14, d, trim, w / 2 - 0.03, 0.07, 0, k.g, false);
    k.box(w, 0.1, 0.06, trim, 0, h - 0.05, -d / 2 + 0.03, k.g, false);
    // collisions des murs
    k.solid(-w / 2 - t, w / 2 + t, -d / 2 - t, -d / 2, 10);
    k.solid(-w / 2 - t, w / 2 + t, d / 2, d / 2 + t, 10);
    k.solid(-w / 2 - t, -w / 2, -d / 2, d / 2, 10);
    k.solid(w / 2, w / 2 + t, -d / 2, d / 2, 10);
    // fenêtres sur les murs latéraux (lumière du jour qui suit l'heure)
    const wins = Math.max(1, Math.floor(d / 4.5));
    for (const side of [-1, 1]) {
      for (let i = 0; i < wins; i++) {
        const z = ((i + 0.5) / wins - 0.5) * d * 0.8;
        const x = side * (w / 2 - 0.02);
        k.box(0.06, 1.5, 1.9, 0xf4efe4, x, 1.9, z, k.g, false);
        const glass = new T.Mesh(new T.PlaneGeometry(1.7, 1.3), dayWindow);
        glass.position.set(x - side * 0.04, 1.9, z);
        glass.rotation.y = -side * Math.PI / 2;
        k.g.add(glass);
      }
    }
    // porte de sortie (mur sud)
    k.box(1.3, 2.4, 0.06, 0x6a4326, 0, 1.2, d / 2 - 0.05, k.g, false);
    k.box(1.5, 0.12, 0.1, trim, 0, 2.46, d / 2 - 0.05, k.g, false);
    k.box(0.1, 2.4, 0.1, trim, -0.7, 1.2, d / 2 - 0.05, k.g, false);
    k.box(0.1, 2.4, 0.1, trim, 0.7, 1.2, d / 2 - 0.05, k.g, false);
    k.ball(0.06, 0xd4af37, 0.4, 1.1, d / 2 - 0.12, k.g, 6);
    k.label('SORTIE', '#1b7a45', '#ffffff', 1.1, 0.3, 0, 2.75, d / 2 - 0.03, Math.PI, k.g);
    k.act(0, d / 2 - 0.9, 2.3, () => 'Sortir', () => this.exit());
  }

  /**
   * Fusionne la géométrie fixe de la pièce par matériau (quelques maillages au lieu de centaines),
   * sauf ce qui est marqué `userData.dynamic`.
   */
  private merge(root: T.Group) {
    root.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(root.matrixWorld).invert();
    const buckets = new Map<string, { material: T.Material; cast: boolean; recv: boolean; geos: T.BufferGeometry[] }>();
    const remove: T.Mesh[] = [];
    root.traverse((o) => {
      const m = o as T.Mesh;
      if (!m.isMesh || o.userData['dynamic'] || (m as T.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || !m.geometry.attributes['position']) return;
      let skip = false;
      o.traverseAncestors((a) => { if (a.userData['dynamic']) skip = true; });
      if (skip) return;
      const material = m.material as T.Material;
      const key = `${material.uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { material, cast: m.castShadow, recv: m.receiveShadow, geos: [] }));
      let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      if (!geo.attributes['uv']) geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(geo.attributes['position'].count * 2), 2));
      geo = geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      b.geos.push(geo);
      remove.push(m);
    });
    for (const m of remove) m.removeFromParent();
    for (const b of buckets.values()) {
      const merged = mergeGeometries(b.geos);
      if (!merged) continue;
      const mesh = new T.Mesh(merged, b.material);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.recv;
      root.add(mesh);
      for (const g of b.geos) g.dispose();
    }
  }

  /** Boutiques et lieux publics (portes, sans les maisons habitables) : nommés sur la grande carte. */
  places(): { x: number; z: number; icon: string; title: string }[] {
    const out: { x: number; z: number; icon: string; title: string }[] = [];
    for (const d of this.doors) {
      if (d.plot !== undefined) continue;
      const spec = this.specs.get(d.key);
      if (spec) out.push({ x: d.pos.x, z: d.pos.z, icon: spec.icon, title: spec.title });
    }
    return out;
  }

  // ---------- entrer / sortir ----------
  private enter(door: Door) {
    const ctx = this.ctx;
    const key = door.plot !== undefined && this.homeHook ? this.homeHook.roomKey(door.plot, door.key) : door.key;
    const room = this.ensure(key);
    this.fading = true;
    ctx.sfx.beep(520, 0.08);
    ctx.hud.fade(() => {
      this.inside = { room, door };
      room.g.visible = true;
      ctx.env.indoor = true;
      ctx.player.stopFlying();
      ctx.player.teleportTo(room.ox, 0, room.oz + room.spec.d / 2 - 1.6, 0);
      ctx.hud.setPlace(`${room.spec.icon} ${room.spec.title}`);
      ctx.game.emit('enter', door.key);
      if (room.spec.badge) ctx.game.visit(`in:${door.key}`, room.spec.icon, room.spec.title);
      this.fading = false;
    });
  }

  exit() {
    if (!this.inside || this.fading) return;
    const ctx = this.ctx;
    const { room, door } = this.inside;
    this.fading = true;
    ctx.sfx.beep(420, 0.08);
    ctx.hud.fade(() => {
      room.g.visible = false;
      this.inside = null;
      ctx.env.indoor = false;
      const p = door.pos.clone().addScaledVector(door.out, 1.2);
      const q = { x: p.x, z: p.z };
      ctx.colliders.resolve(q, 0.45, 0);
      ctx.player.teleportTo(q.x, 0, q.z, Math.atan2(-door.out.x, -door.out.z));
      ctx.hud.setPlace(null);
      ctx.game.emit('exit', door.key);
      this.fading = false;
    });
  }

  private update() {
    const env = this.ctx.env;
    // fenêtres : jour / nuit
    dayWindow.color.copy(DAY_WINDOW).lerp(NIGHT_WINDOW, env.night);
    const ins = this.inside;
    if (!ins) return;
    // boutique fermée pendant qu'on est dedans : on est poliment raccompagné
    const s = ins.room.spec;
    if (s.hours && !this.isOpen(s) && !this.fading) {
      this.ctx.hud.toast(`🔔 ${s.title} ferme : à demain !`, 2500);
      this.exit();
    }
  }
}

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
