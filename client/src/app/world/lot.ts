import * as T from 'three';
import { Ctx, NpcSpawn } from './context';
import { box, canvasTex, mat, signTexture, windowMaterial } from './kit';
import { POIS, Rect } from './layout';
import { localBox } from './props';

/** Enseignes lumineuses : s'allument la nuit (mises à jour une fois par frame par le quartier). */
export const NEON: { m: T.MeshStandardMaterial; day: number; night: number }[] = [];

/**
 * Parcelle le long d'une avenue. Repère local : l'origine est au milieu de la façade sur rue,
 * +Z pointe vers la route, la parcelle s'étend sur x ∈ [-w/2, w/2] et z ∈ [-profondeur, 0].
 */
export class Lot {
  constructor(public ctx: Ctx, public g: T.Group, public w: number) {}

  add(...objs: T.Object3D[]) {
    this.g.add(...objs);
    return objs[0];
  }

  /** collision (rectangle local) */
  solid(x0: number, x1: number, z0: number, z1: number, top = 30) {
    return localBox(this.ctx, this.g, x0, x1, z0, z1, top);
  }

  world(x: number, y: number, z: number) {
    return this.g.localToWorld(new T.Vector3(x, y, z));
  }

  rect(x0: number, x1: number, z0: number, z1: number): Rect {
    const a = this.world(x0, 0, z0), b = this.world(x1, 0, z1);
    return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
  }

  yaw(local = 0) {
    return this.g.rotation.y + local;
  }

  /** sol dallé / asphalte (pas d'herbe dessus) */
  ground(x0: number, x1: number, z0: number, z1: number, color = 0x8d8f94, y = 0.03, minimap?: string) {
    const m = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), new T.MeshStandardMaterial({ color, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.g.add(m);
    const r = this.rect(x0, x1, z0, z1);
    this.ctx.pavedAreas.push(r);
    if (minimap) this.map(minimap, x0, x1, z0, z1);
    return m;
  }

  /** sol peint avec une texture canvas (terrains de sport, marelle…) */
  paint(x0: number, x1: number, z0: number, z1: number, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, y = 0.04) {
    const tex = canvasTex(Math.round((x1 - x0) * px), Math.round((z1 - z0) * px), draw);
    tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
    const m = new T.Mesh(new T.PlaneGeometry(x1 - x0, z1 - z0), new T.MeshStandardMaterial({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.g.add(m);
    this.ctx.pavedAreas.push(this.rect(x0, x1, z0, z1));
    return m;
  }

  /** zone couverte (auvent, atelier, marquise…) où l'on passe à pied : ni pluie ni neige dessous, ni herbe au sol */
  roof(x0: number, x1: number, z0: number, z1: number, top: number) {
    const r = this.rect(x0, x1, z0, z1);
    this.ctx.roofs.push({ ...r, top });
    this.ctx.pavedAreas.push(r);
  }

  noTree(x0: number, x1: number, z0: number, z1: number) {
    this.ctx.noTree.push(this.rect(x0, x1, z0, z1));
  }

  map(color: string, x0: number, x1: number, z0: number, z1: number) {
    const r = this.rect(x0, x1, z0, z1);
    this.ctx.minimapStatics.push((c) => {
      c.fillStyle = color;
      c.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    });
  }

  poi(icon: string, name: string, x = 0, z = -15) {
    const p = this.world(x, 0, z);
    POIS.push({ x: p.x, z: p.z, icon, name });
  }

  npc(x: number, z: number, yawLocal: number, name: string, role: string, lines: string[], anim: NpcSpawn['anim'] = 'idle', radius = 4.5, y = 0.2) {
    this.ctx.npcSpawns.push({ pos: this.world(x, y, z), yaw: this.yaw(yawLocal), name, role, lines, anim, radius });
  }

  act(x: number, z: number, radius: number, label: () => string | null, action: () => void, y = 0) {
    const pos = this.world(x, y, z);
    this.ctx.interactables.push({ pos, radius, label, action });
    return pos;
  }

  coin(x: number, z: number, y = 1) {
    this.ctx.game.coinSpots.push(this.world(x, y, z));
  }

  /** enseigne (plan texturé) qui s'illumine la nuit */
  sign(text: string, bg: string, fg: string, w: number, h: number, x: number, y: number, z: number, yawLocal = 0, glow = 1) {
    const tex = signTexture(text, bg, fg, 1024, Math.max(96, Math.round((1024 * h) / w)));
    const m = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.6 });
    NEON.push({ m, day: 0.1, night: glow });
    const s = new T.Mesh(new T.PlaneGeometry(w, h), m);
    s.position.set(x, y, z);
    s.rotation.y = yawLocal;
    this.g.add(s);
    return s;
  }

  /** grille de fenêtres instanciées sur une façade (plan vertical à `z`, regardant vers +Z si `face` = 1) */
  windows(cols: number, rows: number, x0: number, dx: number, y0: number, dy: number, z: number, face = 1, ww = 1.5, wh = 1.8) {
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(ww, wh), windowMaterial, cols * rows);
    const m = new T.Matrix4(), q = new T.Quaternion().setFromEuler(new T.Euler(0, face > 0 ? 0 : Math.PI, 0)), s = new T.Vector3(1, 1, 1);
    let i = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) mesh.setMatrixAt(i++, m.compose(new T.Vector3(x0 + c * dx, y0 + r * dy, z), q, s));
    this.g.add(mesh);
    return mesh;
  }

  /** windows le long d'une façade latérale (plan vertical à `x`) */
  sideWindows(cols: number, rows: number, z0: number, dz: number, y0: number, dy: number, x: number, face = 1) {
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(1.5, 1.8), windowMaterial, cols * rows);
    const m = new T.Matrix4(), q = new T.Quaternion().setFromEuler(new T.Euler(0, face > 0 ? Math.PI / 2 : -Math.PI / 2, 0)), s = new T.Vector3(1, 1, 1);
    let i = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) mesh.setMatrixAt(i++, m.compose(new T.Vector3(x, y0 + r * dy, z0 + c * dz), q, s));
    this.g.add(mesh);
    return mesh;
  }

  /** clôture basse (boîtes) avec collision, de (x0,z0) à (x1,z1) alignée sur un axe */
  fence(x0: number, z0: number, x1: number, z1: number, h = 1.1, color = 0xf1f3f5) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const rail = box(alongX ? len : 0.1, 0.1, alongX ? 0.1 : len, mat(color), (x0 + x1) / 2, h, (z0 + z1) / 2, false);
    const rail2 = rail.clone();
    rail2.position.y = h * 0.5;
    this.g.add(rail, rail2);
    const n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) this.g.add(box(0.12, h + 0.05, 0.12, mat(color), x0 + ((x1 - x0) * i) / n, (h + 0.05) / 2, z0 + ((z1 - z0) * i) / n, false));
    this.solid(Math.min(x0, x1) - 0.15, Math.max(x0, x1) + 0.15, Math.min(z0, z1) - 0.15, Math.max(z0, z1) + 0.15, h);
  }
}
