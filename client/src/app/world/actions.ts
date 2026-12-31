import * as T from 'three';
import { Ctx, groundHeightAt } from './context';

/**
 * Actions du clic (ou du bouton « Lancer » sur téléphone) : boules de neige, bulles, confettis, fusées, lanternes
 * célestes, ballons, fleurs. Une action est choisie dans la barre du bas (touches 1 à 7, molette, ou toucher).
 * En ligne, chaque effet est aussi relayé aux autres joueurs (message `fx`) : tout le monde voit les fusées, les
 * confettis, les bulles… des autres (`play`, sans conséquence de jeu chez eux).
 */
export interface ActionDef {
  id: string;
  icon: string;
  name: string;
  /** phrase affichée au choix de l'action */
  hint: string;
  /** délai minimal entre deux utilisations (s) */
  cooldown: number;
  /** impossible dans un bâtiment (ciel, feu d'artifice) */
  outdoor?: boolean;
}

export const ACTIONS: readonly ActionDef[] = [
  { id: 'snow', icon: '❄️', name: 'Boule de neige', hint: 'Cliquez pour lancer une boule de neige.', cooldown: 0.15 },
  { id: 'bubbles', icon: '🫧', name: 'Bulles de savon', hint: 'Cliquez pour souffler des bulles.', cooldown: 0.5 },
  { id: 'confetti', icon: '🎉', name: 'Confettis', hint: 'Cliquez pour lancer des confettis.', cooldown: 0.6 },
  { id: 'rocket', icon: '🎆', name: 'Fusée de feu d’artifice', hint: 'Cliquez pour tirer une fusée (dehors).', cooldown: 1.6, outdoor: true },
  { id: 'lantern', icon: '🏮', name: 'Lanterne céleste', hint: 'Cliquez pour lâcher une lanterne qui monte vers le ciel (dehors).', cooldown: 1.2, outdoor: true },
  { id: 'balloon', icon: '🎈', name: 'Ballon', hint: 'Cliquez pour lâcher un ballon (dehors).', cooldown: 0.8, outdoor: true },
  { id: 'flowers', icon: '🌸', name: 'Semer des fleurs', hint: 'Cliquez pour faire pousser des fleurs devant vous.', cooldown: 0.9 },
];

const BUBBLE_MAX = 60;
const FLOAT_MAX = 12;
const FLOWER_MAX = 70;
const PETALS = [0xff7a90, 0xffd23f, 0xc07bff, 0xff8a3c, 0xffffff, 0x5ac8fa];
const BALLOONS = [0xe63946, 0x3a86ff, 0xffbe0b, 0x2ec4b6, 0xc77dff, 0xff8fa3];

interface Bubble {
  mesh: T.Mesh;
  vel: T.Vector3;
  life: number;
  phase: number;
}
interface Floater {
  group: T.Group;
  kind: 'lantern' | 'balloon';
  age: number;
  life: number;
  phase: number;
  vx: number;
  vz: number;
  scale: number;
}
interface Flower {
  group: T.Group;
  age: number;
  life: number;
}

export class Actions {
  index = 0;
  private ready = 0;
  private time = 0;
  private lastPop = 0;
  private bubbles: Bubble[] = [];
  private floaters: Floater[] = [];
  private flowers: Flower[] = [];
  /** appelé à chaque changement d'action (barre, bouton tactile) */
  onChange: (index: number) => void = () => undefined;

  private bubbleGeo = new T.SphereGeometry(1, 10, 8);
  private bubbleMat = new T.MeshStandardMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.1, emissive: 0x6fb6ff, emissiveIntensity: 0.2, depthWrite: false });
  private lanternGeo = new T.CylinderGeometry(0.3, 0.2, 0.5, 10, 1, true);
  private lanternMat = new T.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xff9a3c, emissiveIntensity: 1.5, side: T.DoubleSide, roughness: 0.9 });
  private balloonGeo = new T.SphereGeometry(0.28, 12, 10);
  private stringGeo = new T.CylinderGeometry(0.004, 0.004, 1.1, 3);
  private stringMat = new T.MeshBasicMaterial({ color: 0xeeeeee });
  private stemGeo = new T.CylinderGeometry(0.012, 0.016, 0.36, 4);
  private stemMat = new T.MeshStandardMaterial({ color: 0x3f9a4d });
  private blossomGeo = new T.SphereGeometry(0.075, 7, 5);
  private centerGeo = new T.SphereGeometry(0.03, 5, 4);
  private centerMat = new T.MeshStandardMaterial({ color: 0xffd23f });
  private colorMats = new Map<number, T.MeshStandardMaterial>();

  constructor(private ctx: Ctx) {
    ctx.updaters.push((dt) => this.update(dt));
  }

  get current() {
    return ACTIONS[this.index]!;
  }

  select(i: number) {
    const n = ACTIONS.length;
    this.index = ((i % n) + n) % n;
    this.onChange(this.index);
  }

  cycle(delta: number) {
    this.select(this.index + delta);
  }

  private mat(color: number) {
    let m = this.colorMats.get(color);
    if (!m) this.colorMats.set(color, (m = new T.MeshStandardMaterial({ color, roughness: 0.6 })));
    return m;
  }

  /** Utilise l'action choisie (clic, bouton « Lancer »). */
  use() {
    const def = this.current;
    if (this.time < this.ready) return;
    const ctx = this.ctx;
    if (def.outdoor && ctx.interiors?.inside) {
      ctx.hud.toast(`${def.icon} ${def.name} : seulement dehors.`, 1800);
      this.ready = this.time + 1;
      return;
    }
    this.ready = this.time + def.cooldown;
    const dir = new T.Vector3();
    ctx.camera.getWorldDirection(dir);
    const origin = ctx.camera.position.clone().addScaledVector(dir, 0.6);
    // fusée et fleurs partent du joueur (pas de la caméra, qui peut être derrière lui)
    const from = def.id === 'rocket' || def.id === 'flowers' ? ctx.player.pos.clone() : origin;
    this.play(def.id, from, dir, false);
    ctx.game.emit('fx:local', { kind: def.id, o: [from.x, from.y, from.z], d: [dir.x, dir.y, dir.z] });
  }

  /** Joue un effet : le sien (`remote` faux) ou celui d'un autre joueur, relayé par le serveur. */
  play(kind: string, origin: T.Vector3, dir: T.Vector3, remote: boolean) {
    const ctx = this.ctx;
    switch (kind) {
      case 'snow':
        ctx.effects.throwBall(origin, dir, remote);
        break;
      case 'bubbles':
        this.blowBubbles(origin, dir);
        break;
      case 'confetti':
        this.confetti(origin, dir);
        break;
      case 'rocket': {
        const p = origin;
        ctx.effects.firework(new T.Vector3(p.x + dir.x * 5, groundHeightAt(ctx, p.x + dir.x * 5, p.z + dir.z * 5) + 0.3, p.z + dir.z * 5));
        break;
      }
      case 'lantern':
        this.release('lantern', origin, dir);
        break;
      case 'balloon':
        this.release('balloon', origin, dir);
        break;
      case 'flowers':
        this.sow(origin, dir);
        break;
    }
  }

  private pop(at: T.Vector3, color = 0xcfeeff) {
    this.ctx.effects.puff(at, color, 3);
    if (this.time - this.lastPop > 0.12) {
      this.lastPop = this.time;
      this.ctx.sfx.pop();
    }
  }

  private blowBubbles(origin: T.Vector3, dir: T.Vector3) {
    this.ctx.sfx.whoosh();
    for (let i = 0; i < 9; i++) {
      if (this.bubbles.length >= BUBBLE_MAX) this.removeBubble(0, false);
      const mesh = new T.Mesh(this.bubbleGeo, this.bubbleMat);
      const r = 0.07 + Math.random() * 0.17;
      mesh.scale.setScalar(r);
      mesh.position.copy(origin).add(new T.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.3));
      this.ctx.scene.add(mesh);
      const vel = dir.clone().multiplyScalar(1.6 + Math.random() * 2.6);
      vel.x += (Math.random() - 0.5) * 1.2;
      vel.z += (Math.random() - 0.5) * 1.2;
      vel.y += 0.3 + Math.random() * 0.6;
      this.bubbles.push({ mesh, vel, life: 3.5 + Math.random() * 4, phase: Math.random() * 6 });
    }
  }

  private removeBubble(i: number, pop = true) {
    const b = this.bubbles[i]!;
    if (pop) this.pop(b.mesh.position);
    b.mesh.removeFromParent();
    this.bubbles.splice(i, 1);
  }

  private confetti(origin: T.Vector3, dir: T.Vector3) {
    const at = origin.clone().addScaledVector(dir, 2.4);
    for (const c of [0xff5a7a, 0xffd23f, 0x5ac8fa, 0x7be08f, 0xc07bff]) this.ctx.effects.sparkleBurst(at.clone().add(new T.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 0.8, (Math.random() - 0.5) * 1.2)), c, 12);
    this.ctx.sfx.melody([784, 988, 1175], 0.06);
  }

  /** Lâche une lanterne ou un ballon : il monte, dérive doucement, et disparaît (en éclatant pour le ballon). */
  private release(kind: 'lantern' | 'balloon', origin: T.Vector3, dir: T.Vector3) {
    while (this.floaters.length >= FLOAT_MAX) this.removeFloater(0, false);
    const group = new T.Group();
    if (kind === 'lantern') {
      group.add(new T.Mesh(this.lanternGeo, this.lanternMat));
      const flame = new T.Mesh(new T.SphereGeometry(0.1, 6, 5), new T.MeshBasicMaterial({ color: 0xffe2a8 }));
      flame.position.y = -0.2;
      group.add(flame);
    } else {
      const body = new T.Mesh(this.balloonGeo, this.mat(BALLOONS[Math.floor(Math.random() * BALLOONS.length)]!));
      body.scale.y = 1.25;
      body.position.y = 0.6;
      const string = new T.Mesh(this.stringGeo, this.stringMat);
      string.position.y = -0.1;
      group.add(body, string);
    }
    group.position.copy(origin).addScaledVector(dir, 0.6);
    group.position.y = Math.max(group.position.y, 1.2);
    this.ctx.scene.add(group);
    this.floaters.push({ group, kind, age: 0, life: kind === 'lantern' ? 45 : 32, phase: Math.random() * 6, vx: dir.x * 0.8 + (Math.random() - 0.5) * 0.4, vz: dir.z * 0.8 + (Math.random() - 0.5) * 0.4, scale: 1 });
    this.ctx.sfx.whoosh();
  }

  private removeFloater(i: number, pop = true) {
    const f = this.floaters[i]!;
    if (pop && f.kind === 'balloon') this.pop(f.group.position, 0xffffff);
    f.group.removeFromParent();
    this.floaters.splice(i, 1);
  }

  /** Quelques fleurs qui poussent à 3 m devant soi. */
  private sow(p: T.Vector3, dir: T.Vector3) {
    const cx = p.x + dir.x * 3.2, cz = p.z + dir.z * 3.2;
    for (let i = 0; i < 6; i++) {
      while (this.flowers.length >= FLOWER_MAX) this.removeFlower(0);
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.1;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const g = new T.Group();
      const stem = new T.Mesh(this.stemGeo, this.stemMat);
      stem.position.y = 0.18;
      const blossom = new T.Mesh(this.blossomGeo, this.mat(PETALS[Math.floor(Math.random() * PETALS.length)]!));
      blossom.position.y = 0.4;
      blossom.scale.set(1.3, 0.7, 1.3);
      const center = new T.Mesh(this.centerGeo, this.centerMat);
      center.position.y = 0.43;
      g.add(stem, blossom, center);
      g.position.set(x, groundHeightAt(this.ctx, x, z), z);
      g.scale.setScalar(0.01);
      this.ctx.scene.add(g);
      this.flowers.push({ group: g, age: -i * 0.08, life: 70 });
    }
    this.ctx.effects.sparkleBurst(new T.Vector3(cx, groundHeightAt(this.ctx, cx, cz) + 0.4, cz), 0xff9ec4, 14);
    this.ctx.sfx.melody([660, 784], 0.08);
  }

  private removeFlower(i: number) {
    this.flowers[i]!.group.removeFromParent();
    this.flowers.splice(i, 1);
  }

  private update(dt: number) {
    this.time += dt;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i]!;
      b.life -= dt;
      b.phase += dt * 3;
      b.vel.multiplyScalar(Math.max(0, 1 - 0.9 * dt));
      b.vel.y += (0.25 - b.vel.y * 0.6) * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.position.x += Math.sin(b.phase) * 0.15 * dt;
      b.mesh.position.z += Math.cos(b.phase * 0.8) * 0.15 * dt;
      if (b.life <= 0 || b.mesh.position.y < 0.05) this.removeBubble(i);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i]!;
      f.age += dt;
      f.phase += dt * 1.4;
      const rise = f.kind === 'lantern' ? 1.3 : 1.0;
      f.group.position.x += (f.vx + Math.sin(f.phase) * 0.25) * dt;
      f.group.position.z += (f.vz + Math.cos(f.phase * 0.9) * 0.25) * dt;
      f.group.position.y += rise * dt;
      f.vx *= 1 - 0.25 * dt;
      f.vz *= 1 - 0.25 * dt;
      f.group.rotation.y += dt * 0.4;
      const left = f.life - f.age;
      if (f.kind === 'lantern') f.group.scale.setScalar(Math.min(1, left / 4));
      if (left <= 0) this.removeFloater(i);
    }
    for (let i = this.flowers.length - 1; i >= 0; i--) {
      const f = this.flowers[i]!;
      f.age += dt;
      if (f.age < 0) continue;
      const grow = Math.min(1, f.age / 0.9);
      const wither = Math.min(1, Math.max(0, (f.life - f.age) / 4));
      f.group.scale.setScalar(Math.max(0.01, grow * wither * (1 + 0.1 * Math.sin(f.age * 2))));
      if (f.age >= f.life) this.removeFlower(i);
    }
  }
}
