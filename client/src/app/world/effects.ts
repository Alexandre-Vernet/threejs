import * as T from 'three';
import { Sfx } from '../core/audio';

interface EmitOptions {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size: number;
  color: T.Color | number;
  gravity?: number;
  drag?: number;
  /** variation de taille par seconde (négatif = rétrécit) */
  grow?: number;
  alpha?: number;
}

const VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 pcolor;
  varying float vAlpha;
  varying vec3 vColor;
  uniform float pxScale;
  #include <fog_pars_vertex>
  void main() {
    vAlpha = alpha;
    vColor = pcolor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(size * pxScale / -mvPosition.z, 0.0, 256.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  #include <fog_pars_fragment>
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.05, d) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
    #include <fog_fragment>
  }
`;

/** Pool de particules sur CPU, rendu en un seul draw call (points à taille variable). */
class ParticlePool {
  readonly points: T.Points;
  private n: number;
  private head = 0;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private baseSize: Float32Array;
  private baseAlpha: Float32Array;
  private gravity: Float32Array;
  private drag: Float32Array;
  private grow: Float32Array;
  private mat: T.ShaderMaterial;

  constructor(n: number, additive: boolean) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.baseSize = new Float32Array(n);
    this.baseAlpha = new Float32Array(n);
    this.gravity = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.grow = new Float32Array(n);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('pcolor', new T.BufferAttribute(this.col, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('size', new T.BufferAttribute(this.size, 1).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('alpha', new T.BufferAttribute(this.alpha, 1).setUsage(T.DynamicDrawUsage));
    this.mat = new T.ShaderMaterial({
      uniforms: T.UniformsUtils.merge([T.UniformsLib['fog'], { pxScale: { value: 600 } }]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? T.AdditiveBlending : T.NormalBlending,
      fog: true,
    });
    this.points = new T.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setScale(px: number) {
    this.mat.uniforms['pxScale'].value = px;
  }

  emit(o: EmitOptions) {
    const i = this.head;
    this.head = (this.head + 1) % this.n;
    this.pos[i * 3] = o.x;
    this.pos[i * 3 + 1] = o.y;
    this.pos[i * 3 + 2] = o.z;
    this.vel[i * 3] = o.vx ?? 0;
    this.vel[i * 3 + 1] = o.vy ?? 0;
    this.vel[i * 3 + 2] = o.vz ?? 0;
    const c = o.color instanceof T.Color ? o.color : new T.Color(o.color);
    this.col[i * 3] = c.r;
    this.col[i * 3 + 1] = c.g;
    this.col[i * 3 + 2] = c.b;
    this.life[i] = o.life;
    this.maxLife[i] = o.life;
    this.baseSize[i] = o.size;
    this.baseAlpha[i] = o.alpha ?? 1;
    this.gravity[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.grow[i] = o.grow ?? 0;
    this.size[i] = o.size;
    this.alpha[i] = this.baseAlpha[i];
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(this.life[i], 0) / this.maxLife[i];
      const dragK = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= dragK;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dragK - this.gravity[i] * dt;
      this.vel[i * 3 + 2] *= dragK;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.baseSize[i] = Math.max(0, this.baseSize[i] + this.grow[i] * dt);
      this.size[i] = this.baseSize[i];
      this.alpha[i] = this.baseAlpha[i] * Math.min(1, k * 2.5);
    }
    const g = this.points.geometry;
    g.attributes['position'].needsUpdate = true;
    g.attributes['pcolor'].needsUpdate = true;
    g.attributes['size'].needsUpdate = true;
    g.attributes['alpha'].needsUpdate = true;
  }
}

interface Rocket {
  pos: T.Vector3;
  vel: T.Vector3;
  color: T.Color;
  fuse: number;
}

interface Ball {
  mesh: T.Mesh;
  vel: T.Vector3;
  life: number;
  remote?: boolean;
}

/**
 * Effets visuels : fumée, étincelles, éclaboussures, feux d'artifice, boules de neige.
 */
export class Effects {
  private soft = new ParticlePool(5000, false);
  private glow = new ParticlePool(9000, true);
  private rockets: Rocket[] = [];
  private scheduled: { at: number; fn: () => void }[] = [];
  private balls: Ball[] = [];
  private ballGeo = new T.SphereGeometry(0.14, 10, 8);
  private ballMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  private time = 0;
  /** tests de collision externes (PNJ) : renvoie true si la boule touche quelqu'un */
  hitTesters: Array<(p: T.Vector3) => boolean> = [];

  constructor(private scene: T.Scene, private sfx: Sfx) {
    scene.add(this.soft.points, this.glow.points);
  }

  resize(heightPx: number, fovDeg: number) {
    // taille en pixels d'un objet de 1 m à 1 m de distance
    const px = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.soft.setScale(px);
    this.glow.setScale(px);
  }

  smoke(x: number, y: number, z: number, wind = 1) {
    this.soft.emit({
      x, y, z,
      vx: wind * 0.5 + (Math.random() - 0.5) * 0.3, vy: 0.9 + Math.random() * 0.4, vz: (Math.random() - 0.5) * 0.3,
      life: 4 + Math.random() * 2, size: 0.9, grow: 0.5, color: 0xcfcfd4, alpha: 0.45, drag: 0.1,
    });
  }

  flame(x: number, y: number, z: number) {
    const hot = Math.random() < 0.5;
    this.glow.emit({
      x: x + (Math.random() - 0.5) * 0.35, y, z: z + (Math.random() - 0.5) * 0.35,
      vx: (Math.random() - 0.5) * 0.3, vy: 1.2 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.3,
      life: 0.7 + Math.random() * 0.4, size: 0.7, grow: -0.7, color: hot ? 0xffb030 : 0xff5a14, alpha: 0.85,
    });
  }

  spark(x: number, y: number, z: number) {
    this.glow.emit({
      x, y, z,
      vx: (Math.random() - 0.5) * 1.6, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 1.6,
      life: 1.2 + Math.random(), size: 0.12, color: 0xffc850, gravity: 3, alpha: 1,
    });
  }

  splash(p: T.Vector3, strength = 1) {
    const n = Math.round(14 * strength);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 2.2 * strength;
      this.soft.emit({
        x: p.x, y: Math.max(p.y, 0) + 0.1, z: p.z,
        vx: Math.cos(a) * v, vy: 2 + Math.random() * 3 * strength, vz: Math.sin(a) * v,
        life: 0.9, size: 0.22, color: 0xcfe9ff, gravity: 9, alpha: 0.9,
      });
    }
  }

  fountainJet(x: number, y: number, z: number) {
    const a = Math.random() * Math.PI * 2, v = 0.4 + Math.random() * 1.1;
    this.soft.emit({
      x, y, z,
      vx: Math.cos(a) * v, vy: 6.2 + Math.random() * 1.6, vz: Math.sin(a) * v,
      life: 1.5, size: 0.2, color: 0xd5eeff, gravity: 9.8, alpha: 0.8,
    });
  }

  /** jet d'eau dirigé (lance à incendie) */
  waterJet(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    this.soft.emit({
      x, y, z, vx: vx + (Math.random() - 0.5) * 0.8, vy: vy + (Math.random() - 0.5) * 0.6, vz: vz + (Math.random() - 0.5) * 0.8,
      life: 1.6, size: 0.28, color: 0xd5eeff, gravity: 9.8, alpha: 0.85,
    });
  }

  puff(p: T.Vector3, color = 0xffffff, n = 8) {
    for (let i = 0; i < n; i++) {
      this.soft.emit({
        x: p.x, y: p.y, z: p.z,
        vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2.5, vz: (Math.random() - 0.5) * 3,
        life: 0.7, size: 0.35, grow: 0.2, color, gravity: 5, alpha: 0.9,
      });
    }
  }

  sparkleBurst(p: T.Vector3, color = 0xffd23f, n = 26) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - Math.PI / 2, v = 1.5 + Math.random() * 3;
      this.glow.emit({
        x: p.x, y: p.y, z: p.z,
        vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + 1, vz: Math.sin(a) * Math.cos(e) * v,
        life: 0.9 + Math.random() * 0.5, size: 0.28, color, gravity: 3, drag: 1.5, alpha: 1,
      });
    }
  }

  /** Lance un feu d'artifice depuis `from`, éclatant à ~35-55 m de hauteur. */
  firework(from: T.Vector3, delay = 0) {
    const hue = Math.random();
    const color = new T.Color().setHSL(hue, 1, 0.6);
    this.scheduled.push({
      at: this.time + delay,
      fn: () => {
        this.rockets.push({
          pos: from.clone(),
          vel: new T.Vector3((Math.random() - 0.5) * 5, 38 + Math.random() * 14, (Math.random() - 0.5) * 5),
          color,
          fuse: 1.15 + Math.random() * 0.35,
        });
        this.sfx.whoosh();
      },
    });
  }

  fireworkShow(center: T.Vector3, count = 18) {
    for (let i = 0; i < count; i++) {
      this.firework(new T.Vector3(center.x + (Math.random() - 0.5) * 30, 0.5, center.z + (Math.random() - 0.5) * 30), i * 0.65 + Math.random() * 0.4);
    }
  }

  private explode(r: Rocket) {
    const second = new T.Color().setHSL((r.color.getHSL({ h: 0, s: 0, l: 0 }).h + 0.5) % 1, 1, 0.65);
    const n = 230;
    for (let i = 0; i < n; i++) {
      // sphère uniforme
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const v = 14 + Math.random() * 5;
      this.glow.emit({
        x: r.pos.x, y: r.pos.y, z: r.pos.z,
        vx: s * Math.cos(a) * v, vy: u * v, vz: s * Math.sin(a) * v,
        life: 1.8 + Math.random() * 0.8, size: 0.95, color: i % 3 === 0 ? second : r.color, gravity: 6, drag: 1.6, alpha: 1, grow: -0.12,
      });
    }
    this.sfx.boom(r.pos);
    this.sfx.crackle(r.pos);
  }

  // ---------- Boules de neige ----------
  /** Lance une boule de neige ; `remote` : celle d'un autre joueur (visible, mais elle ne touche ni n'éteint rien chez nous). */
  throwBall(from: T.Vector3, dir: T.Vector3, remote = false) {
    const mesh = new T.Mesh(this.ballGeo, this.ballMat);
    mesh.castShadow = true;
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.balls.push({ mesh, vel: dir.clone().multiplyScalar(20).add(new T.Vector3(0, 2.2, 0)), life: 6, remote });
    this.sfx.whoosh();
  }

  update(dt: number) {
    this.time += dt;
    // événements planifiés
    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      if (this.time >= this.scheduled[i].at) {
        this.scheduled[i].fn();
        this.scheduled.splice(i, 1);
      }
    }
    // fusées
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.pos.addScaledVector(r.vel, dt);
      r.vel.y -= 4 * dt;
      r.fuse -= dt;
      for (let k = 0; k < 2; k++) {
        this.glow.emit({
          x: r.pos.x, y: r.pos.y, z: r.pos.z,
          vx: (Math.random() - 0.5) * 0.8, vy: -2, vz: (Math.random() - 0.5) * 0.8,
          life: 0.6, size: 0.3, color: 0xffe0a0, alpha: 0.8, grow: -0.3,
        });
      }
      if (r.fuse <= 0) {
        this.explode(r);
        this.rockets.splice(i, 1);
      }
    }
    // boules
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.life -= dt;
      b.vel.y -= 12 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      const hitPerson = !b.remote && this.hitTesters.some((fn) => fn(b.mesh.position));
      if (hitPerson || b.mesh.position.y < 0.12 || b.life <= 0) {
        this.puff(b.mesh.position, 0xffffff, hitPerson ? 14 : 6);
        if (hitPerson) this.sfx.pop();
        this.scene.remove(b.mesh);
        this.balls.splice(i, 1);
      }
    }
    this.soft.update(dt);
    this.glow.update(dt);
  }
}
