import * as T from 'three';
import { Settings } from '../core/settings';
import { Input } from '../core/input';
import { angleDiff, clamp, lerp } from '../core/rng';
import { Ctx, DynamicObstacle, Interactable, PlayerLike, groundHeightAt } from './context';
import { CarModel, makeCar } from './vehicle';
import { L } from './layout';

const EYE = 1.7;
const EYE_CROUCH = 1.0;
const EYE_SIT = 1.05;
/** regard libre en voiture : inclinaison permise (rad) et secondes sans bouger avant le retour derrière la voiture */
const CAR_LOOK_MIN_PITCH = -0.5;
const CAR_LOOK_MAX_PITCH = 0.38;
const CAR_LOOK_HOLD = 2.5;

/**
 * Joueur à la première personne : marche, course, saut, accroupi, mode vol, assis sur un banc,
 * et conduite de la voiture garée (touche E). Gravité, collisions et hauteur du sol (ponts) inclus.
 */
export class Player implements PlayerLike {
  pos = new T.Vector3(-64, 0.14, 7.2);
  yaw = -Math.PI / 2;
  pitch = -0.05;
  inCar = false;
  obstacle: DynamicObstacle = { x: 0, z: 0, radius: 0.5 };

  private vel = new T.Vector3();
  private vy = 0;
  private onGround = true;
  flying = false;
  /** droit de voler (touche V) : réservé aux administrateurs en ligne (branché par le village) */
  canFly: () => boolean = () => false;
  private eye = EYE;
  private bob = 0;
  private sitting: { pos: T.Vector3; yaw: number } | null = null;
  private crouched = false;
  private wasInWater = false;
  private stepTimer = 0;

  // Voiture du joueur
  car?: PlayerCar;

  constructor(private ctx: Ctx, private input: Input) {}

  setCar(car: PlayerCar) {
    this.car = car;
  }

  sitAt(pos: T.Vector3, yaw: number) {
    this.sitting = { pos: pos.clone(), yaw };
    this.pos.copy(pos);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
  }

  private ridden: { obj: T.Object3D; offset: T.Vector3; chase?: () => number; lastHeading?: number } | null = null;
  /** mode télescope : position fixe, regard libre ; on mémorise le regard d'avant pour le rendre à la sortie */
  private scope: { yaw: number; pitch: number; grace: number } | null = null;

  get inScope() {
    return !!this.scope;
  }

  enterScope(pos: T.Vector3, yaw: number, pitch: number) {
    this.scope = { yaw: this.yaw, pitch: this.pitch, grace: 0.35 };
    this.sitting = null;
    this.flying = false;
    this.vel.set(0, 0, 0);
    this.vy = 0;
    this.pos.copy(pos);
    this.yaw = yaw;
    this.pitch = pitch;
  }

  exitScope() {
    if (!this.scope) return;
    this.yaw = this.scope.yaw;
    this.pitch = this.scope.pitch;
    this.scope = null;
  }

  /**
   * Embarque sur un objet mobile (nacelle de montgolfière, voiture d'un autre joueur) ; null pour descendre.
   * Avec `chase` (cap de l'objet, en radians), la caméra passe à la 3e personne : elle tourne autour de l'objet
   * (regard libre) et suit ses virages, pour qu'on voie la voiture et le village plutôt que l'intérieur de l'habitacle.
   */
  ride(obj: T.Object3D | null, offset = new T.Vector3(), chase?: () => number) {
    this.ridden = obj ? { obj, offset, ...(chase ? { chase } : {}) } : null;
    if (obj && chase) {
      // on démarre derrière la voiture, un peu en hauteur
      const h = chase();
      this.ridden!.lastHeading = h;
      this.yaw = h + Math.PI;
      this.pitch = -0.2;
    }
    this.vel.set(0, 0, 0);
    this.vy = 0;
    this.flying = false;
    if (obj) this.sitting = null;
  }

  stopFlying() {
    this.flying = false;
  }

  teleportTo(x: number, y: number, z: number, yaw?: number) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.vy = 0;
    if (yaw !== undefined) this.yaw = yaw;
  }

  get isRiding() {
    return !!this.ridden;
  }

  get speed() {
    return this.inCar && this.car ? Math.abs(this.car.speed) : Math.hypot(this.vel.x, this.vel.z);
  }

  get isSitting() {
    return !!this.sitting;
  }

  /** accroupi (diffusé aux autres joueurs) */
  get crouching() {
    return this.crouched && !this.sitting && !this.inCar;
  }

  /** en l'air (saut ou chute) */
  get airborne() {
    return !this.onGround && !this.flying && !this.inCar;
  }

  /** Direction horizontale du regard. */
  forward(out = new T.Vector3()) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  update(dt: number) {
    const { input, ctx } = this;
    // Regard
    if (input.locked || input.dragLook) {
      // viseur plus lent quand on zoome ; sensibilité et inversion du menu pause (Réglages)
      const set = Settings.get();
      const sens = 0.0022 * (ctx.camera.fov / 70) * set.sensitivity;
      this.yaw -= input.mouseDX * sens;
      this.pitch = clamp(this.pitch - input.mouseDY * sens * (set.invertY ? -1 : 1), -1.45, 1.45);
    }

    // V : seuls les administrateurs volent ; pour les autres, la touche ne fait rien du tout
    if (this.flying && !this.canFly()) {
      this.flying = false;
      this.vy = 0;
    }
    if (input.pressed('fly') && this.canFly() && !this.inCar && !ctx.interiors?.inside) {
      this.flying = !this.flying;
      this.vy = 0;
      ctx.hud.toast(this.flying ? '🕊️ Mode vol activé' : 'Mode vol désactivé');
    }

    if (this.scope) {
      const s = this.scope;
      s.grace -= dt;
      // une touche de déplacement (nouvel appui) ou le joystick ramène à la réalité
      const leave = s.grace <= 0 && (
        input.pressed('forward') || input.pressed('backward') || input.pressed('left') || input.pressed('right') ||
        input.pressed('jump') || input.pressed('crouch') || (input.analog && Math.hypot(input.axisX, input.axisY) > 0.6)
      );
      if (leave) this.exitScope();
      else {
        this.vel.set(0, 0, 0);
        this.obstacle.x = this.pos.x;
        this.obstacle.z = this.pos.z;
        this.obstacle.radius = 0.5;
        ctx.hud.setSpeed(null);
        ctx.camera.position.set(this.pos.x, this.pos.y + EYE, this.pos.z);
        ctx.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
        return;
      }
    }

    if (this.ridden) {
      this.pos.copy(this.ridden.obj.position).add(this.ridden.offset);
      this.obstacle.x = 1e6;
      this.obstacle.z = 1e6;
      if (this.ridden.chase) return this.updateChaseCamera(this.ridden.chase());
      ctx.camera.position.set(this.pos.x, this.pos.y + 1.6, this.pos.z);
      ctx.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      return;
    }

    if (this.inCar && this.car) {
      this.car.update(dt, input, ctx);
      this.pos.copy(this.car.pos);
      this.obstacle.x = this.car.pos.x;
      this.obstacle.z = this.car.pos.z;
      this.obstacle.radius = 2.4;
      this.updateCarCamera(dt);
      ctx.hud.setSpeed(Math.abs(this.car.speed) * 3.6);
      if (input.pressed('horn')) {
        ctx.sfx.honk(this.pos);
      }
      return;
    }
    ctx.hud.setSpeed(null);

    // Debout / accroupi / assis
    if (this.sitting) {
      const moving = input.down('forward') || input.down('backward') || input.down('left') || input.down('right') || input.pressed('jump');
      if (moving) this.sitting = null;
    }
    const crouch = input.down('crouch') && !this.flying;
    this.crouched = crouch;
    const targetEye = this.sitting ? EYE_SIT : crouch ? EYE_CROUCH : EYE;
    this.eye = lerp(this.eye, targetEye, 1 - Math.exp(-dt * 12));

    if (!this.sitting) this.move(dt, crouch);
    else this.vel.set(0, 0, 0);

    this.obstacle.x = this.pos.x;
    this.obstacle.z = this.pos.z;
    this.obstacle.radius = 0.5;

    // Caméra avec léger balancement de marche
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.bob += speed * dt * 1.6;
    const bobY = this.onGround && !this.flying ? Math.sin(this.bob * 2) * 0.035 * Math.min(1, speed / 3) : 0;
    const cam = ctx.camera;
    cam.position.set(this.pos.x, this.pos.y + this.eye + bobY, this.pos.z);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private move(dt: number, crouch: boolean) {
    const { input, ctx } = this;
    let fx = 0, fz = 0;
    if (input.down('forward')) fz += 1;
    if (input.down('backward')) fz -= 1;
    if (input.down('right')) fx += 1;
    if (input.down('left')) fx -= 1;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len;
    fz /= len;
    // joystick tactile : direction et intensité analogiques (marcher doucement… ou courir à fond)
    if (input.analog) {
      const m = Math.min(1, Math.hypot(input.axisX, input.axisY));
      const k = m > 0.12 ? m / Math.hypot(input.axisX, input.axisY) : 0;
      fx = input.axisX * k;
      fz = input.axisY * k;
    }

    const inWater = ctx.water.some((fn) => fn(this.pos.x, this.pos.z)) && this.pos.y < 0.2;
    let speed = input.down('sprint') ? 8.5 : crouch ? 2 : 4.4;
    if (this.flying) speed *= input.down('sprint') ? 3 : 1.6;
    if (inWater) speed *= 0.55;

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // avant = (-sin, -cos), droite = (cos, -sin)
    const wx = -sin * fz + cos * fx;
    const wz = -cos * fz - sin * fx;
    const accel = this.onGround || this.flying ? 40 : 8;
    this.vel.x += (wx * speed - this.vel.x) * Math.min(1, accel * dt / Math.max(speed, 1) * 1.2);
    this.vel.z += (wz * speed - this.vel.z) * Math.min(1, accel * dt / Math.max(speed, 1) * 1.2);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // Collisions (en 2 temps pour glisser le long des murs)
    ctx.colliders.resolve(this.pos, 0.42, this.pos.y);
    if (!ctx.interiors?.inside) {
      const lim = L.mapLimit;
      this.pos.x = clamp(this.pos.x, -lim, lim);
      this.pos.z = clamp(this.pos.z, -lim, lim);
    }

    // Vertical
    const ground = groundHeightAt(ctx, this.pos.x, this.pos.z);
    if (this.flying) {
      let vy = 0;
      if (input.down('jump')) vy += 1;
      if (input.down('down')) vy -= 1;
      this.pos.y += vy * (input.down('sprint') ? 24 : 9) * dt;
      this.pos.y = Math.max(this.pos.y, ground);
      this.onGround = this.pos.y <= ground + 0.01;
    } else {
      if (this.onGround && input.pressed('jump') && !crouch) {
        this.vy = 6.2;
        this.onGround = false;
      }
      this.vy -= 18 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= ground) {
        this.pos.y = ground;
        this.vy = 0;
        this.onGround = true;
      } else if (this.onGround && this.pos.y - ground < 0.4 && this.vy <= 0) {
        // on « colle » au sol dans les descentes (pont)
        this.pos.y = ground;
        this.vy = 0;
      } else if (this.pos.y > ground + 0.01) {
        this.onGround = false;
      }
    }

    // Eau : éclaboussures
    const speedNow = Math.hypot(this.vel.x, this.vel.z);
    if (inWater && speedNow > 1) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.35;
        ctx.sfx.splash(this.pos);
        ctx.effects.splash(this.pos, 0.6);
      }
    }
    if (inWater && !this.wasInWater) ctx.sfx.splash(this.pos);
    this.wasInWater = inWater;
  }

  /** Caméra à la 3e personne autour de l'objet porteur : le regard libre fait tourner la caméra autour de lui. */
  private updateChaseCamera(heading: number) {
    const r = this.ridden!;
    // la caméra suit les virages de la voiture : le regard tourne avec elle
    if (r.lastHeading !== undefined) this.yaw += angleDiff(heading, r.lastHeading);
    r.lastHeading = heading;
    this.pitch = clamp(this.pitch, -1.2, 0.35);
    const focus = new T.Vector3(this.pos.x, this.pos.y + 0.35 + 1.3, this.pos.z);
    const cp = Math.cos(this.pitch);
    const dist = 7.5;
    const cam = this.ctx.camera;
    // direction du regard (-sin yaw cos p, sin p, -cos yaw cos p) : la caméra se place à l'opposé, à `dist` du foyer
    cam.position.set(focus.x + Math.sin(this.yaw) * cp * dist, Math.max(0.6, focus.y - Math.sin(this.pitch) * dist), focus.z + Math.cos(this.yaw) * cp * dist);
    cam.lookAt(focus);
  }

  /**
   * Regard libre en voiture : la souris (ou le glisser du doigt) fait tourner la caméra autour de la voiture, de
   * haut en bas et jusqu'à regarder derrière soi. Sans mouvement pendant `CAR_LOOK_HOLD` secondes, elle revient
   * doucement derrière la voiture.
   */
  private carLook = { yaw: 0, pitch: 0, idle: 0 };

  private updateCarCamera(dt: number) {
    const car = this.car!, input = this.input, look = this.carLook;
    if (input.locked && (input.mouseDX || input.mouseDY)) {
      const sens = 0.0022 * (this.ctx.camera.fov / 70) * Settings.get().sensitivity;
      look.yaw = -angleDiff(0, look.yaw - input.mouseDX * sens); // souris à droite = regard à droite, ramené dans [-π, π]
      look.pitch = clamp(look.pitch - input.mouseDY * sens, CAR_LOOK_MIN_PITCH, CAR_LOOK_MAX_PITCH);
      look.idle = 0;
    } else {
      look.idle += dt;
      if (look.idle > CAR_LOOK_HOLD) {
        // retour vers l'arrière de la voiture par le chemin le plus court
        const k = 1 - Math.exp(-dt * 3);
        look.yaw -= look.yaw * k;
        look.pitch -= look.pitch * k;
        if (Math.abs(look.yaw) < 0.003 && Math.abs(look.pitch) < 0.003) look.yaw = look.pitch = 0;
      }
    }
    // forward = (sin h, cos h) ; la caméra se place derrière la voiture (-forward), tournée de `look.yaw`
    const a = car.heading + Math.PI + look.yaw;
    const desired = new T.Vector3(car.pos.x + Math.sin(a) * 8.5, Math.max(0.7, 3.6 - look.pitch * 9), car.pos.z + Math.cos(a) * 8.5);
    const cam = this.ctx.camera;
    const lookingAround = look.yaw !== 0 || look.pitch !== 0;
    cam.position.lerp(desired, 1 - Math.exp(-dt * (lookingAround ? 14 : 6)));
    // on vise devant la voiture ; en regardant derrière soi, la voiture elle-même (jamais l'arrière de la caméra)
    const ahead = 4 * Math.max(0, Math.cos(look.yaw));
    const target = new T.Vector3(car.pos.x + Math.sin(car.heading) * ahead, 1.2, car.pos.z + Math.cos(car.heading) * ahead);
    cam.lookAt(target);
    this.yaw = Math.atan2(-(target.x - cam.position.x), -(target.z - cam.position.z));
  }

  enterCar() {
    if (!this.car) return;
    this.inCar = true;
    this.sitting = null;
    this.car.occupied = true;
    this.carLook.yaw = this.carLook.pitch = 0;
    this.ctx.hud.toast('🚗 Au volant ! ZQSD pour conduire · Souris pour regarder autour · Espace frein à main · H klaxon · E pour descendre', 4200);
  }

  private lastSummon = -1e9;

  /**
   * Ramène la voiture à côté du joueur (touche U, ou ☰ sur téléphone) : devant lui en priorité, sinon sur le côté ou
   * derrière, jamais dans un obstacle ni dans l'eau. `done` est vrai si la voiture a bougé ; sinon `message`
   * (s'il y en a un) dit pourquoi.
   */
  summonCar(): { done: boolean; message?: string } {
    const { ctx, car } = this;
    const no = (message?: string) => ({ done: false, ...(message ? { message } : {}) });
    if (!car) return no();
    if (this.inCar) return no('🚗 Vous êtes déjà au volant.');
    if (this.ridden) return no('🚗 Descendez d’abord de la voiture où vous êtes passager.');
    if (ctx.interiors?.inside) return no('🚗 Sortez du bâtiment pour appeler votre voiture.');
    if (performance.now() - this.lastSummon < 2000) return no(); // appui répété : le premier suffit
    // direction du regard (avant) et côté droit, à plat
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const heading = this.yaw + Math.PI; // la voiture regarde dans le même sens que le joueur
    const hx = Math.sin(heading), hz = Math.cos(heading);
    const free = (x: number, z: number) => {
      if (Math.abs(x) > L.mapLimit - 3 || Math.abs(z) > L.mapLimit - 3) return false;
      if (ctx.water.some((fn) => fn(x, z))) return false;
      // la voiture occupe deux cercles (avant / arrière), comme dans PlayerCar.update
      return [-1.3, 1.3].every((o) => !ctx.colliders.isBlocked(x + hx * o, z + hz * o, 1.05));
    };
    // (devant, à droite) en mètres ; les premiers restent dans le rayon d'interaction (5 m) de la voiture : touche E tout de suite
    const spots: [number, number][] = [[4.2, 0], [3, 3.2], [3, -3.2], [7, 0], [0, 4], [0, -4], [-4.2, 0], [9, 4], [9, -4]];
    for (const [f, r] of spots) {
      const x = this.pos.x + fx * f + rx * r, z = this.pos.z + fz * f + rz * r;
      if (!free(x, z)) continue;
      const from = car.pos.clone();
      car.place(x, z, heading);
      ctx.effects.sparkleBurst(from.setY(1), 0xffffff, 14);
      ctx.effects.sparkleBurst(car.pos.clone().setY(1), 0x4cc9f0, 18);
      ctx.sfx.pop();
      this.lastSummon = performance.now();
      return { done: true };
    }
    return no('🚗 Pas assez de place ici pour votre voiture : essayez un endroit dégagé.');
  }

  exitCar() {
    if (!this.car) return;
    const c = this.car;
    this.inCar = false;
    c.occupied = false;
    c.speed = 0;
    // on sort côté gauche
    const lx = Math.cos(c.heading), lz = -Math.sin(c.heading);
    this.pos.set(c.pos.x + lx * 2.4, 0, c.pos.z + lz * 2.4);
    this.ctx.colliders.resolve(this.pos, 0.42, 0);
    this.yaw = c.heading + Math.PI;
    this.pitch = -0.1;
  }

  // ---------- Interactions ----------
  private tmpDir = new T.Vector3();
  private tmpTo = new T.Vector3();

  /** Choisit l'élément interactif le plus proche dans le champ de vision et gère la touche E. */
  updateInteractions() {
    const { ctx, input } = this;
    if (this.inCar) {
      ctx.hud.setPrompt('[E] Descendre de la voiture');
      if (input.pressed('interact')) this.exitCar();
      return;
    }
    if (this.scope) {
      ctx.hud.setPrompt(this.scope.grace > 0 ? null : '[E] Quitter le télescope');
      if (input.pressed('interact') && this.scope.grace <= 0) this.exitScope();
      return;
    }
    const cam = ctx.camera;
    cam.getWorldDirection(this.tmpDir);
    this.tmpDir.y = 0;
    this.tmpDir.normalize();
    let best: Interactable | null = null;
    let bestScore = Infinity;
    let bestLabel: string | null = null;
    for (const it of ctx.interactables) {
      const dx = it.pos.x - this.pos.x, dz = it.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > it.radius || Math.abs(it.pos.y - this.pos.y) > 6) continue;
      this.tmpTo.set(dx, 0, dz).normalize();
      const facing = this.tmpDir.dot(this.tmpTo);
      if (facing < 0.3 && d > 1.2) continue;
      const label = it.label();
      if (!label) continue;
      const score = d * (2 - facing);
      if (score < bestScore) {
        bestScore = score;
        best = it;
        bestLabel = label;
      }
    }
    ctx.hud.setPrompt(best ? `[E] ${bestLabel}` : null);
    if (best && input.pressed('interact')) best.action();
  }
}

/**
 * La voiture du joueur : modèle cinématique simple (bicyclette) avec collisions
 * contre les bâtiments, arbres, étals…
 */
export class PlayerCar {
  pos = new T.Vector3();
  heading = 0; // direction de marche : avant = (sin h, cos h)
  speed = 0;
  occupied = false;
  /** vrai pendant le compte à rebours d'une course : la voiture ne bouge pas */
  frozen = false;
  /** vrai quand la voiture est hors de la piste (ralentie) */
  offTrack = false;
  model: CarModel;
  private steer = 0;
  private hitCooldown = 0;
  obstacle: DynamicObstacle;

  constructor(ctx: Ctx, x: number, z: number, heading: number) {
    this.model = makeCar(ctx, ctx.rng, 'models/car/vehicle-speedster.glb');
    this.pos.set(x, 0, z);
    this.heading = heading;
    this.obstacle = { x, z, radius: 2.2 };
    ctx.scene.add(this.model.holder);
    this.sync();
  }

  /** Pose la voiture (grille de départ…). */
  place(x: number, z: number, heading: number) {
    this.pos.set(x, 0, z);
    this.heading = heading;
    this.speed = 0;
    this.sync();
  }

  private sync() {
    this.model.holder.position.copy(this.pos);
    // modèle orienté vers -Z : rotation = heading + PI
    this.model.holder.rotation.y = this.heading + Math.PI;
    this.obstacle.x = this.pos.x;
    this.obstacle.z = this.pos.z;
  }

  update(dt: number, input: Input, ctx: Ctx) {
    this.hitCooldown -= dt;
    if (this.frozen) {
      this.speed = 0;
      this.model.setLights(ctx.env.night, true);
      return;
    }
    let throttle = (input.down('forward') ? 1 : 0) - (input.down('backward') ? 1 : 0);
    if (input.analog && Math.abs(input.axisY) > 0.15) throttle = clamp(input.axisY * 1.25, -1, 1);
    const handbrake = input.down('jump');
    const maxFwd = (input.down('sprint') ? 34 : 24) * (this.offTrack ? 0.5 : 1);
    if (throttle > 0) this.speed += (this.speed < 0 ? 16 : 9) * dt * throttle;
    else if (throttle < 0) this.speed -= (this.speed > 0 ? 16 : 6) * dt * -throttle;
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), (this.offTrack ? 9 : 3.5) * dt);
    if (this.offTrack && this.speed > maxFwd) this.speed -= 14 * dt;
    if (handbrake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 22 * dt);
    this.speed = clamp(this.speed, -8, maxFwd);

    let steerInput = (input.down('left') ? 1 : 0) - (input.down('right') ? 1 : 0);
    if (input.analog) steerInput = clamp(-input.axisX * 1.3, -1, 1);
    this.steer = lerp(this.steer, steerInput, 1 - Math.exp(-dt * 8));
    const steerAngle = this.steer * 0.62 / (1 + Math.abs(this.speed) * 0.07);
    this.heading += (this.speed * Math.tan(steerAngle) / 2.7) * dt;

    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;

    // Collisions : deux cercles (avant / arrière)
    let hit = false;
    for (const off of [-1.3, 1.3]) {
      const p = { x: this.pos.x + fx * off, z: this.pos.z + fz * off };
      const ox = p.x, oz = p.z;
      if (ctx.colliders.resolve(p, 1.05, 0)) {
        this.pos.x += p.x - ox;
        this.pos.z += p.z - oz;
        hit = true;
      }
    }
    if (hit && Math.abs(this.speed) > 2 && this.hitCooldown <= 0) {
      this.hitCooldown = 0.5;
      ctx.sfx.thud();
    }
    if (hit) this.speed *= 0.55;
    const lim = L.mapLimit;
    this.pos.x = clamp(this.pos.x, -lim, lim);
    this.pos.z = clamp(this.pos.z, -lim, lim);

    // Roulis léger
    this.model.holder.rotation.z = -this.steer * this.speed * 0.0025;
    this.sync();
    this.model.setLights(ctx.env.night, throttle < 0 && this.speed > 0.5 || handbrake);
  }
}
