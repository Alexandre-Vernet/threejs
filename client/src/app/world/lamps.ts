import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Ctx } from './context';


/**
 * Lampadaires : un seul draw call pour tous les poteaux, une ampoule émissive instanciée, un halo additif
 * et un petit groupe de vraies lumières (PointLight) qui suit le joueur de lampadaire en lampadaire.
 */
export class LampField {
  private items: { x: number; z: number; rot: number; h: number }[] = [];
  private lights: T.PointLight[] = [];
  private bulbMat?: T.MeshStandardMaterial;
  private halo?: T.Points;
  private positions: T.Vector3[] = [];
  /** nombre de vraies lumières (coûteuses : chaque lumière alourdit tous les shaders) */
  pool = 7;

  /** `rot` : rotation Y du bras (le bras pointe vers +x local avant rotation). */
  add(x: number, z: number, rot: number, height = 5.4) {
    this.items.push({ x, z, rot, h: height });
  }

  build(ctx: Ctx) {
    if (!this.items.length) return;
    const metal = new T.MeshStandardMaterial({ color: 0x2e3340, roughness: 0.6, metalness: 0.5 });
    const parts: T.BufferGeometry[] = [];
    const pole = new T.CylinderGeometry(0.07, 0.11, 1, 8);
    pole.translate(0, 0.5, 0);
    parts.push(pole); // hauteur mise à l'échelle par instance
    const poleGeo = mergeGeometries(parts)!;

    const arm = new T.BoxGeometry(1.5, 0.09, 0.09);
    arm.translate(0.7, 0, 0);
    const head = new T.BoxGeometry(0.62, 0.14, 0.34);
    head.translate(1.4, -0.08, 0);

    const n = this.items.length;
    const poles = new T.InstancedMesh(poleGeo, metal, n);
    const arms = new T.InstancedMesh(mergeGeometries([arm, head])!, metal, n);
    const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.2, 10, 8), (this.bulbMat = new T.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd488, emissiveIntensity: 0 })), n);
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(), p = new T.Vector3();
    const haloPos = new Float32Array(n * 3);
    this.items.forEach((it, i) => {
      q.setFromEuler(e.set(0, it.rot, 0));
      m.compose(p.set(it.x, 0, it.z), q, s.set(1, it.h, 1));
      poles.setMatrixAt(i, m);
      m.compose(p.set(it.x, it.h, it.z), q, s.set(1, 1, 1));
      arms.setMatrixAt(i, m);
      // ampoule au bout du bras
      const bx = it.x + Math.cos(it.rot) * 1.4, bz = it.z - Math.sin(it.rot) * 1.4;
      m.compose(p.set(bx, it.h - 0.18, bz), q, s.set(1, 0.7, 1));
      bulbs.setMatrixAt(i, m);
      haloPos.set([bx, it.h - 0.2, bz], i * 3);
      this.positions.push(new T.Vector3(bx, it.h - 0.4, bz));
    });
    for (const o of [poles, arms, bulbs]) {
      o.castShadow = o !== bulbs;
      o.frustumCulled = false;
      ctx.scene.add(o);
    }

    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,225,160,1)');
    grad.addColorStop(0.3, 'rgba(255,200,120,0.4)');
    grad.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const haloGeo = new T.BufferGeometry();
    haloGeo.setAttribute('position', new T.BufferAttribute(haloPos, 3));
    this.halo = new T.Points(
      haloGeo,
      new T.PointsMaterial({ map: new T.CanvasTexture(c), size: 7, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, color: 0xffffff }),
    );
    this.halo.frustumCulled = false;
    ctx.scene.add(this.halo);

    for (let i = 0; i < this.pool; i++) {
      const l = new T.PointLight(0xffd29a, 0, 26, 1.6);
      ctx.scene.add(l);
      this.lights.push(l);
    }

    // minimap : petits points jaunes
    ctx.updaters.push((dt) => this.update(ctx, dt));
  }

  private order: { i: number; d: number }[] = [];
  /** lampadaire auquel chaque vraie lumière est attachée (-1 : libre) et son niveau d'allumage 0 → 1 */
  private bound: number[] = [];
  private level: number[] = [];
  private wanted = new Set<number>();

  /**
   * Les N lampadaires les plus proches reçoivent une vraie lumière. Chaque lumière reste attachée à « son » lampadaire
   * tant qu'il fait partie des plus proches ; un lampadaire qui sort du lot s'éteint en fondu avant de libérer sa lumière.
   * (Avant, les lumières étaient réattribuées par distance à chaque image : en marchant, elles sautaient d'un lampadaire
   * à l'autre et le sol clignotait.)
   */
  private update(ctx: Ctx, dt: number) {
    const night = ctx.env.night;
    this.bulbMat!.emissiveIntensity = night * 3;
    (this.halo!.material as T.PointsMaterial).opacity = night * 0.85;
    const focus = ctx.camera.position;
    if (!this.bound.length) {
      this.bound = this.lights.map(() => -1);
      this.level = this.lights.map(() => 0);
    }
    if (night < 0.02) {
      this.lights.forEach((l, k) => {
        l.intensity = 0;
        this.bound[k] = -1;
        this.level[k] = 0;
      });
      return;
    }
    this.order.length = 0;
    this.positions.forEach((p, i) => {
      const d = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
      if (d < 70 * 70) this.order.push({ i, d });
    });
    this.order.sort((a, b) => a.d - b.d);
    this.wanted.clear();
    for (let k = 0; k < Math.min(this.order.length, this.lights.length); k++) this.wanted.add(this.order[k].i);
    // fondu : allumé tant que le lampadaire est dans le lot, éteint sinon ; la lumière est libérée une fois éteinte
    const step = Math.min(1, dt * 3);
    for (let k = 0; k < this.lights.length; k++) {
      const b = this.bound[k];
      if (b < 0) continue;
      this.level[k] += ((this.wanted.has(b) ? 1 : 0) - this.level[k]) * step + (this.wanted.has(b) ? 0.002 : -0.002);
      this.level[k] = Math.min(1, Math.max(0, this.level[k]));
      if (!this.wanted.has(b) && this.level[k] < 0.02) {
        this.bound[k] = -1;
        this.level[k] = 0;
      }
    }
    // les nouveaux lampadaires prennent une lumière libre (s'il n'y en a pas, ils attendront que l'une s'éteigne)
    for (const i of this.wanted) {
      if (this.bound.includes(i)) continue;
      const free = this.bound.indexOf(-1);
      if (free < 0) break;
      this.bound[free] = i;
      this.level[free] = 0;
      this.lights[free].position.copy(this.positions[i]);
    }
    this.lights.forEach((l, k) => (l.intensity = night * 55 * this.level[k] * this.level[k]));
  }
}
