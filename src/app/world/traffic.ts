import { CAR_MODELS } from '../core/assets';
import { Point2 } from '../core/colliders';
import { clamp, rand } from '../core/rng';
import { Ctx, DynamicObstacle, MinimapDot } from './context';
import { ARMS, Arm, L, armPoint } from './layout';
import { CarModel, makeCar } from './vehicle';

const DS = 1; // pas d'échantillonnage des trajectoires (m)
const TWO_PI = Math.PI * 2;
const R = L.ringCar;
const APPROACH = L.crossS + 3.2; // distance de la ligne « cédez le passage »

/**
 * Trajectoire d'une voiture : polyligne rééchantillonnée tous les mètres.
 *   voie entrante → courbe de Bézier tangente à l'anneau → arc de cercle → Bézier → voie sortante.
 * La position, le cap et la vitesse limite (selon la courbure) dérivent tous de cette courbe :
 * une voiture ne peut plus « glisser en crabe » ni rouler à l'envers.
 */
interface CarPath {
  xs: Float32Array;
  zs: Float32Array;
  hs: Float32Array; // cap (direction de marche)
  vlim: Float32Array;
  n: number;
  length: number;
  ringS0: number;
  ringS1: number;
  yieldS: number;
  /** angle (math, nord en haut) du point d'insertion sur l'anneau */
  joinPhi: number;
  inArm: Arm;
  outArm: Arm;
  startX: number;
  startZ: number;
}

const lineIntersect = (p: Point2, d: Point2, q: Point2, e: Point2): Point2 => {
  // p + t d = q + u e
  const det = d.x * -e.z - d.z * -e.x;
  const t = ((q.x - p.x) * -e.z - (q.z - p.z) * -e.x) / (det || 1e-6);
  return { x: p.x + d.x * t, z: p.z + d.z * t };
};

const bezier = (a: Point2, c: Point2, b: Point2, n: number): Point2[] => {
  const out: Point2[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, z: u * u * a.z + 2 * u * t * c.z + t * t * b.z });
  }
  return out;
};

const ringPoint = (phi: number): Point2 => ({ x: R * Math.cos(phi), z: -R * Math.sin(phi) });
/** tangente dans le sens de circulation (antihoraire vu du dessus, nord en haut) */
const ringTangent = (phi: number): Point2 => ({ x: -Math.sin(phi), z: -Math.cos(phi) });

export function buildCarPath(inArm: Arm, outArm: Arm, turnQuarter: number): CarPath {
  const pts: Point2[] = [];
  const lane = L.laneOffset;
  const JOIN = 0.5;
  // 1. voie entrante, de l'extrémité jusqu'à la ligne d'arrêt
  const startP = armPoint(inArm, L.armEnd, -lane);
  const p2 = armPoint(inArm, APPROACH, -lane);
  pts.push(startP, p2);
  const yieldDist = Math.hypot(p2.x - startP.x, p2.z - startP.z);

  // 2. insertion tangente sur l'anneau
  const joinPhi = inArm.phi + JOIN;
  const J = ringPoint(joinPhi);
  const inDir = { x: -inArm.d.x, z: -inArm.d.z };
  const c1 = lineIntersect(p2, inDir, J, ringTangent(joinPhi));
  const curveIn = bezier(p2, c1, J, 22);
  const ringStartIndex = pts.length + curveIn.length - 1;
  pts.push(...curveIn);

  // 3. arc sur l'anneau
  const leavePhi = outArm.phi - JOIN;
  const sweep = turnQuarter * (Math.PI / 2) - 2 * JOIN;
  const steps = Math.max(2, Math.ceil(Math.abs(sweep) / 0.08));
  for (let i = 1; i <= steps; i++) pts.push(ringPoint(joinPhi + (sweep * i) / steps));
  const ringEndIndex = pts.length - 1;

  // 4. sortie tangente vers la voie sortante
  const Jx = ringPoint(leavePhi);
  const q2 = armPoint(outArm, APPROACH, lane);
  const c2 = lineIntersect(Jx, ringTangent(leavePhi), q2, outArm.d);
  pts.push(...bezier(Jx, c2, q2, 22));
  pts.push(armPoint(outArm, L.armEnd, lane));

  // Rééchantillonnage régulier
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const total = cum[cum.length - 1];
  const n = Math.floor(total / DS) + 1;
  const xs = new Float32Array(n), zs = new Float32Array(n), hs = new Float32Array(n), vlim = new Float32Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = i * DS;
    while (k < cum.length - 2 && cum[k + 1] < s) k++;
    const seg = cum[k + 1] - cum[k] || 1;
    const t = clamp((s - cum[k]) / seg, 0, 1);
    xs[i] = pts[k].x + (pts[k + 1].x - pts[k].x) * t;
    zs[i] = pts[k].z + (pts[k + 1].z - pts[k].z) * t;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    hs[i] = Math.atan2(xs[b] - xs[a], zs[b] - zs[a]);
  }
  // Vitesse limite en courbe, puis propagation du freinage vers l'amont
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
    let dh = hs[b] - hs[a];
    while (dh > Math.PI) dh -= TWO_PI;
    while (dh < -Math.PI) dh += TWO_PI;
    const curvature = Math.abs(dh) / ((b - a) * DS || 1);
    vlim[i] = clamp(Math.sqrt(2.6 / Math.max(curvature, 1e-4)), 4.2, 99);
  }
  for (let i = n - 2; i >= 0; i--) vlim[i] = Math.min(vlim[i], Math.sqrt(vlim[i + 1] ** 2 + 2 * 3 * DS));

  const sOf = (idx: number) => cum[idx];
  return {
    xs, zs, hs, vlim, n,
    length: total,
    ringS0: sOf(ringStartIndex),
    ringS1: sOf(ringEndIndex),
    yieldS: yieldDist - 2.6,
    joinPhi,
    inArm, outArm,
    startX: xs[0], startZ: zs[0],
  };
}

class TrafficCar {
  s = 0;
  v = 0;
  vmax: number;
  x = 0;
  z = 0;
  heading = 0;
  stuck = 0;
  ghost = 0;
  /** voiture qui nous bloque (0 = aucune) ; sert à résoudre les blocages mutuels aux insertions */
  blockerId = 0;
  blockedBy: 'car' | 'person' | null = null;
  honkCooldown = 0;
  waitTime = 0;
  readonly id: number;
  private static nextId = 1;

  constructor(public model: CarModel, public path: CarPath) {
    this.id = TrafficCar.nextId++;
    this.vmax = 8.5 + Math.random() * 4.5;
    if (model.modelPath.includes('truck')) this.vmax *= 0.8;
  }

  get onRing() {
    return this.s >= this.path.ringS0 && this.s <= this.path.ringS1;
  }

  place() {
    const p = this.path;
    const f = clamp(this.s / DS, 0, p.n - 1.001);
    const i = Math.floor(f), t = f - i;
    this.x = p.xs[i] + (p.xs[i + 1] - p.xs[i]) * t;
    this.z = p.zs[i] + (p.zs[i + 1] - p.zs[i]) * t;
    // interpolation d'angle
    let dh = p.hs[i + 1] - p.hs[i];
    while (dh > Math.PI) dh -= TWO_PI;
    while (dh < -Math.PI) dh += TWO_PI;
    this.heading = p.hs[i] + dh * t;
    const h = this.model.holder;
    h.position.set(this.x, 0, this.z);
    h.rotation.y = this.heading + Math.PI; // le modèle regarde vers -Z
  }
}

export class Traffic {
  cars: TrafficCar[] = [];
  paths: CarPath[] = [];
  /** obstacles dynamiques (piétons…) fournis par d'autres modules */
  pedestrians: DynamicObstacle[] = [];
  /** autres obstacles fixes ou mobiles (voiture du joueur) */
  extras: DynamicObstacle[];
  /** statistiques de simulation (utiles pour les tests) */
  stats = { ghostEvents: 0, spawned: 0, despawned: 0, maxWait: 0 };
  private spawnTimer = 0;
  private pool = new Map<string, CarModel[]>();
  private circles: number[] = []; // x, z, r pour chaque cercle d'obstacle voiture + id
  private readonly maxCars = 30;

  constructor(private ctx: Ctx) {
    this.extras = ctx.obstacles;
    // 4 entrées × 3 manœuvres (tourner à droite, tout droit, tourner à gauche)
    for (let a = 0; a < 4; a++) {
      for (const q of [1, 2, 3]) this.paths.push(buildCarPath(ARMS[a], ARMS[(a + q) % 4], q));
    }
    // population initiale répartie sur le réseau
    for (let i = 0; i < 22; i++) this.spawn(true);
    ctx.updaters.push((dt) => this.update(dt));
    ctx.minimapSources.push(() => this.cars.map((c): MinimapDot => ({ x: c.x, z: c.z, color: '#ffd23f', size: 3 })));
  }

  private pickPath(): CarPath {
    const r = Math.random();
    const q = r < 0.5 ? 2 : r < 0.8 ? 1 : 3;
    const a = Math.floor(Math.random() * 4);
    return this.paths[a * 3 + (q - 1)];
  }

  private takeModel(): CarModel {
    const modelPath = rand.pick(CAR_MODELS);
    const list = this.pool.get(modelPath);
    const m = list?.pop() ?? makeCar(this.ctx, rand, modelPath);
    this.ctx.scene.add(m.holder);
    return m;
  }

  private release(car: TrafficCar) {
    this.ctx.scene.remove(car.model.holder);
    const list = this.pool.get(car.model.modelPath) ?? [];
    list.push(car.model);
    this.pool.set(car.model.modelPath, list);
  }

  private isFree(x: number, z: number, d: number) {
    for (const c of this.cars) if ((c.x - x) ** 2 + (c.z - z) ** 2 < d * d) return false;
    return true;
  }

  private spawn(initial = false) {
    if (this.cars.length >= this.maxCars) return;
    const path = this.pickPath();
    let s = 0;
    if (initial) s = Math.random() * (path.length - 30);
    const f = Math.floor(s / DS);
    if (!this.isFree(path.xs[f], path.zs[f], initial ? 14 : 18)) return;
    // pas de voiture apparaissant sur le joueur
    const pl = this.ctx.player.pos;
    if (Math.hypot(path.xs[f] - pl.x, path.zs[f] - pl.z) < 8) return;
    const car = new TrafficCar(this.takeModel(), path);
    car.s = s;
    car.v = Math.min(car.vmax, path.vlim[f]) * (initial ? 0.9 : 1);
    car.place();
    this.cars.push(car);
    this.stats.spawned++;
  }

  /** Vrai si aucun véhicule en mouvement ne s'approche de ce point (utilisé par les piétons pour traverser). */
  isClear(center: Point2, radius = 20): boolean {
    for (const c of this.cars) {
      const d = Math.hypot(c.x - center.x, c.z - center.z);
      if (d < radius && c.v > 0.8) return false;
      if (d < 7) return false;
    }
    const p = this.ctx.player;
    if (p.inCar && Math.hypot(p.pos.x - center.x, p.pos.z - center.z) < radius) return false;
    return true;
  }

  private update(dt: number) {
    dt = Math.min(dt, 0.05);
    const night = this.ctx.env.night;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 1.2 + Math.random() * 2.2;
      this.spawn();
    }

    // Cercles d'obstacle de toutes les voitures (2 par voiture : avant / arrière)
    const circ = this.circles;
    circ.length = 0;
    for (const c of this.cars) {
      const half = c.model.length * 0.22;
      const r = c.model.width * 0.62;
      const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
      circ.push(c.x + fx * half, c.z + fz * half, r, c.id, c.x - fx * half, c.z - fz * half, r, c.id);
    }
    const player = this.ctx.player;
    const byId = new Map<number, TrafficCar>();
    for (const c of this.cars) byId.set(c.id, c);

    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      const p = car.path;
      const b = 5; // décélération confortable
      let vTarget = Math.min(car.vmax, p.vlim[Math.min(p.n - 1, Math.floor(car.s / DS))]);
      let blocked: 'car' | 'person' | null = null;
      let hitId = 0;
      // Blocage mutuel (A attend B qui attend A) : la voiture au plus petit numéro passe en premier.
      let ignoreId = 0;
      if (car.blockerId) {
        const o = byId.get(car.blockerId);
        if (o && o.blockerId === car.id && car.id < o.id) ignoreId = o.id;
      }

      // --- Obstacles devant (sonde le long de la trajectoire) ---
      const lookahead = 7 + (car.v * car.v) / (2 * b) + 8;
      let hitK = Infinity;
      const probeR = car.model.width * 0.62;
      for (let k = 2; k <= lookahead && hitK === Infinity; k += 1.5) {
        const f = clamp((car.s + k) / DS, 0, p.n - 1.001);
        const idx = Math.floor(f), t = f - idx;
        const px = p.xs[idx] + (p.xs[idx + 1] - p.xs[idx]) * t;
        const pz = p.zs[idx] + (p.zs[idx + 1] - p.zs[idx]) * t;
        if (car.ghost <= 0) {
          for (let j = 0; j < circ.length; j += 4) {
            const oid = circ[j + 3];
            if (oid === car.id || oid === ignoreId) continue;
            const dx = circ[j] - px, dz = circ[j + 1] - pz;
            const rr = circ[j + 2] + probeR;
            if (dx * dx + dz * dz < rr * rr) {
              // priorité à l'anneau : une voiture déjà sur l'anneau ignore celles qui n'ont pas encore atteint l'insertion
              if (car.onRing) {
                const o = byId.get(oid);
                if (o && !o.onRing && o.s < o.path.ringS0 - 1.5) continue;
              }
              hitK = k;
              hitId = oid;
              blocked = 'car';
              break;
            }
          }
        }
        if (hitK !== Infinity) break;
        for (const o of this.pedestrians) {
          const dx = o.x - px, dz = o.z - pz;
          const rr = o.radius + probeR;
          if (dx * dx + dz * dz < rr * rr) {
            hitK = k;
            blocked = 'person';
            break;
          }
        }
        if (hitK !== Infinity) break;
        for (const o of this.extras) {
          const dx = o.x - px, dz = o.z - pz;
          const rr = o.radius + probeR;
          if (dx * dx + dz * dz < rr * rr) {
            hitK = k;
            blocked = 'car';
            break;
          }
        }
        if (hitK !== Infinity) break;
        const po = player.obstacle;
        const dx = po.x - px, dz = po.z - pz;
        const rr = po.radius + probeR;
        if (dx * dx + dz * dz < rr * rr) {
          hitK = k;
          blocked = 'person';
        }
      }
      if (hitK !== Infinity) {
        const stopAt = 6.8; // distance centre-à-centre à l'arrêt
        vTarget = Math.min(vTarget, Math.sqrt(2 * b * Math.max(0, hitK - stopAt)));
      }

      // --- Priorité à l'anneau : on cède aux voitures déjà engagées ---
      if (car.ghost <= 0 && car.s < p.yieldS + 1) {
        const dToLine = p.yieldS - car.s;
        if (dToLine < 40 && this.ringConflict(car)) {
          vTarget = Math.min(vTarget, Math.sqrt(2 * b * Math.max(0, dToLine - 0.8)));
          if (vTarget < 1) blocked = blocked ?? 'car';
        }
      }

      // --- Accélération / freinage ---
      const accel = vTarget > car.v ? 2.8 : 7.5;
      car.v += clamp(vTarget - car.v, -accel * dt, accel * dt);
      car.v = Math.max(0, car.v);
      car.s += car.v * dt;

      // --- Anti-blocage : si on attend trop longtemps, on passe en « fantôme » quelques secondes ---
      car.blockerId = blocked === 'car' ? hitId : 0;
      if (car.v < 0.15 && blocked === 'car' && hitId) car.stuck += dt;
      else car.stuck = 0;
      if (car.stuck > 12) {
        car.ghost = 3;
        car.stuck = 0;
        this.stats.ghostEvents++;
      }
      car.ghost -= dt;

      // --- Klaxon quand on est bloqué par une personne ---
      car.honkCooldown -= dt;
      if (blocked === 'person' && car.v < 0.3) {
        car.waitTime += dt;
        if (car.waitTime > 2.2 && car.honkCooldown <= 0) {
          car.honkCooldown = 7 + Math.random() * 4;
          this.ctx.sfx.honk(car.model.holder.position);
        }
      } else car.waitTime = 0;
      car.blockedBy = blocked;

      if (car.s >= p.length - 2) {
        this.release(car);
        this.cars.splice(i, 1);
        this.stats.despawned++;
        continue;
      }
      car.place();
      car.model.setLights(night, car.v < vTarget - 0.4 || (hitK !== Infinity && car.v < 1));
    }
  }

  /** Une voiture déjà sur l'anneau arrive-t-elle vers le point d'insertion de cette voiture ? */
  private ringConflict(car: TrafficCar): boolean {
    const join = car.path.joinPhi;
    // anneau presque plein : on attend, sinon tout le monde se bloque mutuellement (interblocage circulaire)
    let onRing = 0;
    for (const o of this.cars) if (o.onRing) onRing++;
    if (onRing >= 4) return true;
    for (const o of this.cars) {
      if (o === car || !o.onRing) continue;
      const phi = Math.atan2(-o.z, o.x);
      let d = (join - phi) % TWO_PI;
      if (d < 0) d += TWO_PI;
      // voiture située en amont (elle arrive vers le point d'insertion), à moins de ~24 m d'arc
      if (d < (6 + 1.6 * o.v) / R && o.v > 0.3) return true;
      // ou voiture arrêtée / très proche juste au niveau de l'insertion
      if (d > TWO_PI - 10 / R) return true;
    }
    // voiture du joueur sur l'anneau
    const pl = this.ctx.player;
    if (pl.inCar) {
      const r = Math.hypot(pl.pos.x, pl.pos.z);
      if (r < L.ringOuter + 2) return true;
    }
    return false;
  }
}
