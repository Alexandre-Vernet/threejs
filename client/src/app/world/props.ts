import * as T from 'three';
import { Ctx, NpcSpawn } from './context';
import { box, canvasTex, cyl, mat, signTexture, sphere } from './kit';

/** Hauteur à ajouter au PNJ pour le faire « asseoir » sur une assise de banc (réglable). */
export const SIT_LIFT = 0.36;

/**
 * Banc : s'asseoir avec E (le joueur regarde dans la direction du banc), collision, possibilité d'y poser un PNJ assis.
 * Repère local : l'assise regarde vers +Z.
 */
export function addBench(ctx: Ctx, x: number, z: number, yaw: number, opts: { npc?: Partial<NpcSpawn>[]; scale?: number } = {}) {
  const g = new T.Group();
  const wood = mat(0x9b6a3c), metal = mat(0x2b2f38, { metalness: 0.5 });
  const sc = opts.scale ?? 1;
  g.add(box(2.0, 0.09, 0.55, wood, 0, 0.5, 0));
  g.add(box(2.0, 0.5, 0.07, wood, 0, 0.85, -0.25));
  for (const sx of [-0.9, 0.9]) {
    g.add(box(0.07, 0.5, 0.5, metal, sx, 0.25, 0));
    g.add(box(0.07, 0.95, 0.07, metal, sx, 0.65, -0.25));
  }
  g.scale.setScalar(sc);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  g.updateMatrixWorld(true);

  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  // collision : petit rectangle autour de l'assise
  const ext = 1.1 * sc;
  const hw = Math.abs(cos) * ext + Math.abs(sin) * 0.4 * sc, hd = Math.abs(sin) * ext + Math.abs(cos) * 0.4 * sc;
  ctx.colliders.addBox(x - hw, x + hw, z - hd, z + hd, 0.7);

  const seat = new T.Vector3(x, 0, z);
  const taken: Partial<NpcSpawn>[] = opts.npc ?? [];
  taken.forEach((n, i) => {
    const off = (taken.length === 1 ? 0 : i === 0 ? -0.5 : 0.5) * sc;
    ctx.npcSpawns.push({
      pos: new T.Vector3(x + cos * off, 0, z - sin * off),
      yaw, name: '', role: 'Habitant', lines: ['Je prends l\'air… on est bien, ici.', 'Asseyez-vous, la vue est belle !'], anim: 'sit', lift: SIT_LIFT,
      ...n,
    });
  });
  ctx.interactables.push({
    pos: seat,
    radius: 2.4,
    label: () => (ctx.player.isSitting ? null : "S'asseoir"),
    action: () => {
      ctx.player.sitAt(new T.Vector3(x, 0.05, z + 0), yaw + Math.PI);
    },
  });
  return g;
}

/** Panneau routier simple (rond-point, limitation à 30…). */
export function addSign(ctx: Ctx, x: number, z: number, yaw: number, text: string, bg = '#1b5fb4', round = true) {
  const g = new T.Group();
  g.add(cyl(0.05, 0.05, 2.6, mat(0x555a63, { metalness: 0.5 }), 0, 1.3, 0, 8));
  const tex = round
    ? canvasTex(128, 128, (c, w, h) => {
        c.fillStyle = '#fff';
        c.beginPath(); c.arc(w / 2, h / 2, 62, 0, Math.PI * 2); c.fill();
        c.strokeStyle = bg; c.lineWidth = 14;
        c.beginPath(); c.arc(w / 2, h / 2, 54, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#111'; c.font = 'bold 54px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(text, w / 2, h / 2 + 3);
      })
    : signTexture(text, bg, '#fff', 256, 128);
  const faceMat = new T.MeshStandardMaterial({ map: tex, transparent: true });
  const faceGeo = new T.PlaneGeometry(round ? 0.8 : 1.4, round ? 0.8 : 0.7);
  // deux faces, pour que le texte soit lisible (et non inversé) des deux côtés
  const face = new T.Mesh(faceGeo, faceMat);
  face.position.set(0, 2.3, 0.06);
  const back = new T.Mesh(faceGeo, faceMat);
  back.position.set(0, 2.3, -0.06);
  back.rotation.y = Math.PI;
  g.add(face, back);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 0.15, 3);
  return g;
}

/** Arbre de remplissage décoratif en pot / buisson fait main (sphères). */
export function addBush(ctx: Ctx, x: number, z: number, r = 0.9, color = 0x3f8f3a) {
  const g = new T.Group();
  const m = mat(color);
  g.add(sphere(r, m, 0, r * 0.8, 0, 8));
  g.add(sphere(r * 0.7, m, r * 0.7, r * 0.6, 0.2, 8));
  g.add(sphere(r * 0.65, mat(color + 0x0a1408), -r * 0.6, r * 0.55, -0.1, 8));
  g.position.set(x, 0, z);
  ctx.scene.add(g);
  return g;
}

/** Voiture garée (immobile) sur le bas-côté ou dans une allée. */
export function addTrashBin(ctx: Ctx, x: number, z: number) {
  const m = mat(0x3d6b4f);
  const g = new T.Group();
  g.add(cyl(0.3, 0.26, 0.8, m, 0, 0.4, 0, 10));
  g.add(cyl(0.32, 0.32, 0.06, mat(0x2a4a38), 0, 0.82, 0, 10));
  g.position.set(x, 0.14, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 0.32, 1);
}

/** Étincelle d'interaction (poussière dorée) à une position. */
export const sparkle = (ctx: Ctx, p: T.Vector3) => ctx.effects.sparkleBurst(p, 0xffd23f, 22);

/**
 * Collision AABB d'un rectangle défini dans le repère local d'un groupe (rotation multiple de 90°).
 * À appeler après avoir placé / orienté le groupe.
 */
/** Boîte de collision dans le repère d'un groupe ; `bottom` : base d'un obstacle en l'air (on passe dessous). */
export function localBox(ctx: Ctx, g: T.Object3D, minX: number, maxX: number, minZ: number, maxZ: number, top: number, bottom?: number) {
  g.updateMatrixWorld(true);
  const a = g.localToWorld(new T.Vector3(minX, 0, minZ)), b = g.localToWorld(new T.Vector3(maxX, 0, maxZ));
  return ctx.colliders.addBox(Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z), top, bottom);
}

/**
 * Coque de bâtiment enterrable : on ajoute des murs (mesh + collision) dans le repère local d'un groupe ;
 * `commit()` crée les collisions une fois le groupe placé dans la scène.
 */
export class Shell {
  private rects: [number, number, number, number, number][] = [];

  constructor(public g: T.Group) {}

  wall(material: T.Material, minX: number, maxX: number, minZ: number, maxZ: number, y0: number, y1: number, collide = true) {
    const m = new T.Mesh(new T.BoxGeometry(maxX - minX, y1 - y0, maxZ - minZ), material);
    m.position.set((minX + maxX) / 2, (y0 + y1) / 2, (minZ + maxZ) / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    this.g.add(m);
    if (collide) this.rects.push([minX, maxX, minZ, maxZ, y1]);
    return m;
  }

  /** Mur horizontal (le long de x) avec une porte de largeur `gap` centrée en `gapX` (aucune porte si gap = 0). */
  wallX(material: T.Material, x0: number, x1: number, z: number, t: number, h: number, gapX = 0, gap = 0, doorH = 3.4) {
    if (!gap) return this.wall(material, x0, x1, z - t / 2, z + t / 2, 0, h);
    this.wall(material, x0, gapX - gap / 2, z - t / 2, z + t / 2, 0, h);
    this.wall(material, gapX + gap / 2, x1, z - t / 2, z + t / 2, 0, h);
    return this.wall(material, gapX - gap / 2, gapX + gap / 2, z - t / 2, z + t / 2, doorH, h, false);
  }

  wallZ(material: T.Material, z0: number, z1: number, x: number, t: number, h: number, gapZ = 0, gap = 0, doorH = 3.4) {
    if (!gap) return this.wall(material, x - t / 2, x + t / 2, z0, z1, 0, h);
    this.wall(material, x - t / 2, x + t / 2, z0, gapZ - gap / 2, 0, h);
    this.wall(material, x - t / 2, x + t / 2, gapZ + gap / 2, z1, 0, h);
    return this.wall(material, x - t / 2, x + t / 2, gapZ - gap / 2, gapZ + gap / 2, doorH, h, false);
  }

  commit(ctx: Ctx) {
    for (const [a, b, c, d, top] of this.rects) localBox(ctx, this.g, a, b, c, d, top);
  }
}

/** Matériau d'intérieur auto-éclairé (les intérieurs sont dans l'ombre du toit). */
export const lit = (color: number, glow = 0.35) => mat(color, { emissive: color, emissiveIntensity: glow * 0.5 });
