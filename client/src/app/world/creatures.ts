import * as T from 'three';
import { mergeRigid } from './batch';
import { angleDiff, clamp, headingY, rand } from '../core/rng';
import { Ctx } from './context';
import { Rect } from './layout';
import { box, mat, sphere } from './kit';

export type AnimalKind = 'cow' | 'sheep' | 'chicken' | 'duck' | 'pig';

interface AnimalBuild {
  group: T.Group;
  legs: T.Group[];
  head: T.Object3D;
  radius: number;
  speed: number;
  label: string;
  sound: 'moo' | 'baa' | 'cluck' | 'quack' | 'moo';
}

const legPivot = (m: T.Material, x: number, y: number, z: number, w: number, h: number) => {
  const p = new T.Group();
  p.position.set(x, y, z);
  p.add(box(w, h, w, m, 0, -h / 2, 0));
  return p;
};

export function buildAnimal(kind: AnimalKind): AnimalBuild {
  const g = new T.Group();
  const legs: T.Group[] = [];
  switch (kind) {
    case 'cow': {
      const white = mat(0xf4f1ea), black = mat(0x2a2a2e), pink = mat(0xf0b8b0);
      g.add(box(1.1, 1.0, 2.0, white, 0, 1.25, 0));
      for (const [x, y, z, w, h, d] of [[0.56, 1.35, 0.3, 0.05, 0.6, 0.7], [-0.56, 1.1, -0.4, 0.05, 0.5, 0.6], [0.2, 1.76, -0.2, 0.7, 0.05, 0.6], [-0.56, 1.5, 0.6, 0.05, 0.4, 0.4]]) g.add(box(w, h, d, black, x, y, z));
      const head = new T.Group();
      head.position.set(0, 1.5, 1.1);
      head.add(box(0.6, 0.6, 0.6, white, 0, 0, 0.1));
      head.add(box(0.5, 0.3, 0.2, pink, 0, -0.17, 0.5));
      head.add(box(0.1, 0.1, 0.1, black, -0.2, 0.1, 0.42), box(0.1, 0.1, 0.1, black, 0.2, 0.1, 0.42));
      head.add(box(0.08, 0.2, 0.08, mat(0xe8dcc0), -0.28, 0.4, 0), box(0.08, 0.2, 0.08, mat(0xe8dcc0), 0.28, 0.4, 0));
      g.add(head);
      for (const [x, z] of [[-0.35, 0.7], [0.35, 0.7], [-0.35, -0.7], [0.35, -0.7]]) {
        const l = legPivot(white, x, 0.8, z, 0.24, 0.8);
        legs.push(l);
        g.add(l);
      }
      g.add(box(0.08, 0.7, 0.08, black, 0, 1.2, -1.05));
      return { group: g, legs, head, radius: 1.1, speed: 0.6, label: 'la vache', sound: 'moo' };
    }
    case 'pig': {
      const pink = mat(0xf2a9b8);
      g.add(box(0.8, 0.7, 1.3, pink, 0, 0.75, 0));
      const head = new T.Group();
      head.position.set(0, 0.85, 0.75);
      head.add(box(0.5, 0.5, 0.45, pink, 0, 0, 0.1));
      head.add(box(0.28, 0.2, 0.12, mat(0xe58aa0), 0, -0.07, 0.4));
      g.add(head);
      for (const [x, z] of [[-0.25, 0.45], [0.25, 0.45], [-0.25, -0.45], [0.25, -0.45]]) {
        const l = legPivot(pink, x, 0.4, z, 0.16, 0.4);
        legs.push(l);
        g.add(l);
      }
      return { group: g, legs, head, radius: 0.8, speed: 0.7, label: 'le cochon', sound: 'moo' };
    }
    case 'sheep': {
      const wool = mat(0xf6f3ec), dark = mat(0x3a3330);
      for (const [x, y, z, r] of [[0, 0.95, 0, 0.55], [0.25, 1.0, 0.35, 0.45], [-0.25, 1.0, 0.35, 0.45], [0.2, 1.0, -0.4, 0.45], [-0.2, 1.0, -0.4, 0.45], [0, 1.2, 0.0, 0.42]]) g.add(sphere(r, wool, x, y, z, 8));
      const head = new T.Group();
      head.position.set(0, 1.1, 0.8);
      head.add(box(0.32, 0.36, 0.42, dark, 0, 0, 0.05));
      head.add(box(0.1, 0.06, 0.2, dark, -0.22, 0.05, 0), box(0.1, 0.06, 0.2, dark, 0.22, 0.05, 0));
      g.add(head);
      for (const [x, z] of [[-0.25, 0.4], [0.25, 0.4], [-0.25, -0.4], [0.25, -0.4]]) {
        const l = legPivot(dark, x, 0.5, z, 0.12, 0.5);
        legs.push(l);
        g.add(l);
      }
      return { group: g, legs, head, radius: 0.8, speed: 0.7, label: 'le mouton', sound: 'baa' };
    }
    case 'chicken': {
      const body = mat(0xf2e6d0), red = mat(0xd32f2f), orange = mat(0xf5a623);
      const torso = sphere(0.22, body, 0, 0.35, 0, 8);
      torso.scale.set(1, 1, 1.25);
      g.add(torso);
      const head = new T.Group();
      head.position.set(0, 0.6, 0.2);
      head.add(sphere(0.1, body, 0, 0, 0, 8), box(0.04, 0.09, 0.12, red, 0, 0.1, 0), box(0.05, 0.04, 0.1, orange, 0, -0.01, 0.1));
      g.add(head);
      g.add(box(0.05, 0.2, 0.18, body, 0, 0.5, -0.28));
      for (const x of [-0.08, 0.08]) {
        const l = legPivot(orange, x, 0.18, 0, 0.03, 0.18);
        legs.push(l);
        g.add(l);
      }
      return { group: g, legs, head, radius: 0.3, speed: 0.9, label: 'la poule', sound: 'cluck' };
    }
    case 'duck': {
      const body = mat(0xf4f0e0), green = mat(0x2f7d4f), orange = mat(0xf5a623);
      const b = sphere(0.28, body, 0, 0.18, 0, 10);
      b.scale.set(0.85, 0.7, 1.3);
      g.add(b);
      const head = new T.Group();
      head.position.set(0, 0.5, 0.28);
      head.add(sphere(0.14, green, 0, 0, 0, 8), box(0.1, 0.04, 0.16, orange, 0, -0.02, 0.15));
      g.add(head);
      g.add(box(0.12, 0.08, 0.2, body, 0, 0.3, -0.4));
      return { group: g, legs, head, radius: 0.4, speed: 0.5, label: 'le canard', sound: 'quack' };
    }
  }
}

interface Animal {
  build: AnimalBuild;
  kind: AnimalKind;
  state: 'walk' | 'graze' | 'flee' | 'greet';
  timer: number;
  target: T.Vector3;
  phase: number;
  yaw: number;
  floating: boolean;
  baseY: number;
}

/** Animaux de la ferme, du parc et de l'étang : errent dans leur enclos, fuient / se laissent caresser. */
export class Creatures {
  animals: Animal[] = [];
  /** au-delà, les animaux ne sont plus dessinés */
  viewDist = 170;

  constructor(private ctx: Ctx) {
    ctx.updaters.push((dt, t) => this.update(dt, t));
  }

  add(kind: AnimalKind, zone: Rect | { cx: number; cz: number; r: number }, opts: { scale?: number; floating?: boolean; baseY?: number } = {}) {
    const b = buildAnimal(kind);
    b.group.traverse((o) => {
      if ((o as T.Mesh).isMesh) o.castShadow = true;
    });
    // corps et tête : un seul maillage chacun (les pattes restent articulées)
    mergeRigid(b.group);
    mergeRigid(b.head);
    const a: Animal = {
      build: b, kind, state: 'graze', timer: rand.range(0, 4), target: new T.Vector3(), phase: rand.range(0, 6),
      yaw: rand.range(0, 6.28), floating: !!opts.floating, baseY: opts.baseY ?? 0,
    };
    b.group.scale.setScalar(opts.scale ?? 1);
    (a as unknown as { zone: typeof zone }).zone = zone;
    this.pickPoint(a);
    b.group.position.copy(a.target);
    b.group.userData['dynamic'] = true;
    this.ctx.scene.add(b.group);
    this.animals.push(a);
    this.ctx.interactables.push({
      pos: b.group.position,
      radius: 2.8,
      label: () => `Caresser ${b.label}`,
      action: () => {
        a.state = 'greet';
        a.timer = 2.4;
        this.ctx.sfx[b.sound](b.group.position);
        this.ctx.effects.sparkleBurst(b.group.position.clone().setY(b.group.position.y + 1.6), 0xff8fb8, 14);
      },
    });
    return a;
  }

  private zoneOf(a: Animal) {
    return (a as unknown as { zone: Rect | { cx: number; cz: number; r: number } }).zone;
  }

  private pickPoint(a: Animal) {
    const z = this.zoneOf(a);
    for (let i = 0; i < 12; i++) {
      if ('r' in z) {
        const ang = rand.range(0, Math.PI * 2), r = Math.sqrt(rand.next()) * z.r;
        a.target.set(z.cx + Math.cos(ang) * r, a.baseY, z.cz + Math.sin(ang) * r);
      } else a.target.set(rand.range(z.minX + 1, z.maxX - 1), a.baseY, rand.range(z.minZ + 1, z.maxZ - 1));
      if (a.floating || !this.ctx.colliders.isBlocked(a.target.x, a.target.z, a.build.radius * 0.7)) return;
    }
  }

  private update(dt: number, t: number) {
    const player = this.ctx.player.pos;
    for (const a of this.animals) {
      const g = a.build.group;
      const dxp = g.position.x - player.x, dzp = g.position.z - player.z;
      const near = dxp * dxp + dzp * dzp;
      const vis = near < this.viewDist * this.viewDist;
      if (g.visible !== vis) {
        g.visible = vis;
        g.matrixWorldAutoUpdate = vis;
      }
      if (near > 140 * 140) continue;
      a.timer -= dt;
      let speed = 0;
      const scare = a.kind === 'chicken' || a.kind === 'duck';

      if (a.state === 'greet') {
        const want = headingY(-dxp, -dzp);
        a.yaw += clamp(angleDiff(want, a.yaw), -dt * 4, dt * 4);
        if (a.timer <= 0) a.state = 'graze';
      } else if (scare && near < 3.2 * 3.2 && a.state !== 'flee') {
        a.state = 'flee';
        a.timer = 1.8;
        this.pickPoint(a);
      }
      if (a.state === 'flee') {
        speed = a.build.speed * 3.4;
        if (a.timer <= 0) a.state = 'graze';
      } else if (a.state === 'walk') {
        speed = a.build.speed;
        if (a.timer <= 0) {
          a.state = 'graze';
          a.timer = rand.range(2, 7);
        }
      } else if (a.state === 'graze' && a.timer <= 0) {
        a.state = 'walk';
        a.timer = rand.range(3, 9);
        this.pickPoint(a);
      }
      if (speed > 0) {
        const dx = a.target.x - g.position.x, dz = a.target.z - g.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.5) {
          a.state = 'graze';
          a.timer = rand.range(2, 6);
        } else {
          const want = headingY(dx, dz);
          a.yaw += clamp(angleDiff(want, a.yaw), -dt * 3, dt * 3);
          g.position.x += Math.sin(a.yaw) * speed * dt;
          g.position.z += Math.cos(a.yaw) * speed * dt;
          if (!a.floating) {
            const p = { x: g.position.x, z: g.position.z };
            if (this.ctx.colliders.resolve(p, a.build.radius * 0.6, 0)) {
              g.position.x = p.x;
              g.position.z = p.z;
              if (rand.chance(dt * 2)) this.pickPoint(a);
            }
          }
        }
      }
      g.rotation.y = a.yaw;
      // animation : jambes, tête qui broute, flottement
      a.phase += dt * speed * 6;
      a.build.legs.forEach((l, i) => (l.rotation.x = Math.sin(a.phase + (i % 2) * Math.PI + (i > 1 ? Math.PI : 0)) * 0.6 * Math.min(1, speed)));
      const grazing = a.state === 'graze';
      a.build.head.rotation.x += ((grazing ? 0.7 + Math.sin(t * 3 + a.phase) * 0.08 : 0) - a.build.head.rotation.x) * Math.min(1, dt * 4);
      if (a.floating) g.position.y = a.baseY + Math.sin(t * 2 + a.phase * 0.2) * 0.03;
      else g.position.y = a.baseY + (speed > 0 ? Math.abs(Math.sin(a.phase)) * 0.04 : 0);
      if (a.state === 'greet') g.position.y = a.baseY + Math.abs(Math.sin(t * 8)) * 0.08;
    }
  }
}

// ---------------------------------------------------------------------------------------------

function makeBirdMesh(color: number) {
  const g = new T.Group();
  const body = mat(color);
  g.add(box(0.14, 0.1, 0.3, body, 0, 0, 0));
  g.add(box(0.1, 0.1, 0.1, body, 0, 0.06, 0.16));
  g.add(box(0.03, 0.03, 0.08, mat(0xf5a623), 0, 0.05, 0.24));
  const wl = new T.Group(), wr = new T.Group();
  wl.position.set(-0.06, 0.03, 0);
  wr.position.set(0.06, 0.03, 0);
  wl.add(box(0.4, 0.02, 0.18, body, -0.2, 0, 0));
  wr.add(box(0.4, 0.02, 0.18, body, 0.2, 0, 0));
  g.add(wl, wr);
  return { g, wl, wr };
}

interface Bird {
  g: T.Group;
  wl: T.Group;
  wr: T.Group;
  home: T.Vector3;
  mode: 'ground' | 'fly' | 'land';
  t: number;
  vel: T.Vector3;
  center: T.Vector2;
  radius: number;
  ang: number;
  alt: number;
  peck: number;
}

/** Pigeons de la place (s'envolent quand on s'approche ou quand la cloche sonne) + grands vols d'oiseaux dans le ciel. */
export class Birds {
  private pigeons: Bird[] = [];
  private flock: Bird[] = [];

  constructor(private ctx: Ctx, plazaCenter: T.Vector3) {
    for (let i = 0; i < 14; i++) {
      const { g, wl, wr } = makeBirdMesh(rand.pick([0x8d93a0, 0x9aa0ad, 0x6f7480, 0xb4b8c2]));
      g.scale.setScalar(1.3);
      const home = new T.Vector3(plazaCenter.x + rand.range(-18, 18), 0.18, plazaCenter.z + rand.range(-12, 12));
      g.position.copy(home);
      g.rotation.y = rand.range(0, 6.28);
      g.userData['dynamic'] = true;
      ctx.scene.add(g);
      this.pigeons.push({ g, wl, wr, home, mode: 'ground', t: 0, vel: new T.Vector3(), center: new T.Vector2(home.x, home.z), radius: rand.range(14, 30), ang: rand.range(0, 6.28), alt: rand.range(10, 20), peck: rand.range(0, 6) });
    }
    for (let i = 0; i < 16; i++) {
      const { g, wl, wr } = makeBirdMesh(0x2a2d33);
      g.scale.setScalar(3.2);
      g.userData['dynamic'] = true;
      ctx.scene.add(g);
      this.flock.push({ g, wl, wr, home: new T.Vector3(), mode: 'fly', t: rand.range(0, 10), vel: new T.Vector3(), center: new T.Vector2(rand.range(-60, 60), rand.range(-60, 60)), radius: rand.range(70, 160), ang: rand.range(0, 6.28), alt: rand.range(45, 85), peck: 0 });
    }
    ctx.flushBirds = (p) => this.flush(p, 40);
    ctx.updaters.push((dt, t) => this.update(dt, t));
  }

  flush(pos: T.Vector3, radius: number) {
    for (const b of this.pigeons) {
      if (b.mode === 'ground' && b.g.position.distanceTo(pos) < radius) this.takeoff(b);
    }
  }

  private takeoff(b: Bird) {
    b.mode = 'fly';
    b.t = rand.range(7, 14);
    b.ang = rand.range(0, 6.28);
    b.center.set(b.g.position.x + rand.range(-10, 10), b.g.position.z + rand.range(-10, 10));
    b.alt = rand.range(9, 20);
    this.ctx.sfx.chirp(b.g.position);
  }

  private update(dt: number, t: number) {
    const player = this.ctx.player.pos;
    const day = 1 - this.ctx.env.night;
    for (const b of this.pigeons) {
      const pos = b.g.position;
      if (b.mode === 'ground') {
        const dx = pos.x - player.x, dz = pos.z - player.z;
        if (dx * dx + dz * dz < 4.5 * 4.5 && (this.ctx.player.speed > 1 || dx * dx + dz * dz < 2.2 * 2.2)) {
          this.takeoff(b);
        } else {
          b.peck += dt;
          b.g.rotation.x = Math.max(0, Math.sin(b.peck * 5)) * 0.5;
          b.wl.rotation.z = 1.25;
          b.wr.rotation.z = -1.25;
        }
      } else if (b.mode === 'fly') {
        b.t -= dt;
        b.ang += dt * 0.7;
        const tx = b.center.x + Math.cos(b.ang) * 14, tz = b.center.y + Math.sin(b.ang) * 14;
        const climb = Math.min(1, (b.alt - pos.y) * 0.4);
        pos.x += (tx - pos.x) * Math.min(1, dt * 1.2) + 0;
        pos.z += (tz - pos.z) * Math.min(1, dt * 1.2);
        pos.y += (b.alt - pos.y) * Math.min(1, dt * 0.9) * Math.max(0.3, climb);
        b.g.rotation.y = Math.atan2(-Math.sin(b.ang), Math.cos(b.ang));
        b.g.rotation.x = 0;
        const flap = Math.sin(t * 24 + b.ang * 3) * 0.8;
        b.wl.rotation.z = flap;
        b.wr.rotation.z = -flap;
        if (b.t <= 0) {
          b.mode = 'land';
          b.home.set(b.center.x + rand.range(-14, 14), 0.18, b.center.y + rand.range(-10, 10));
        }
      } else {
        const dx = b.home.x - pos.x, dz = b.home.z - pos.z;
        pos.x += dx * Math.min(1, dt * 0.9);
        pos.z += dz * Math.min(1, dt * 0.9);
        pos.y += (b.home.y - pos.y) * Math.min(1, dt * 0.8);
        b.g.rotation.y = Math.atan2(dx, dz);
        const flap = Math.sin(t * 20) * 0.7;
        b.wl.rotation.z = flap;
        b.wr.rotation.z = -flap;
        if (pos.y < 0.4 && Math.hypot(dx, dz) < 1) {
          b.mode = 'ground';
          b.wl.rotation.z = 1.25;
          b.wr.rotation.z = -1.25;
        }
      }
    }
    // grand vol du ciel
    for (const b of this.flock) {
      b.g.visible = day > 0.4;
      if (!b.g.visible) continue;
      b.ang += dt * (0.12 + (b.radius < 100 ? 0.05 : 0));
      const x = b.center.x + Math.cos(b.ang) * b.radius, z = b.center.y + Math.sin(b.ang) * b.radius;
      b.g.position.set(x, b.alt + Math.sin(t * 0.5 + b.ang * 4) * 2, z);
      b.g.rotation.y = Math.atan2(-Math.sin(b.ang), Math.cos(b.ang));
      const flap = Math.sin(t * 9 + b.t) * 0.6;
      b.wl.rotation.z = flap;
      b.wr.rotation.z = -flap;
    }
  }
}
