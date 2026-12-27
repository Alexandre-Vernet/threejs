import * as T from 'three';
import { CAMPFIRE, POND, SPOTS, type ClientMessage, type FishingMessage, type Spot, type SpotKind } from '@rivecourt/shared';
import { Ctx, groundHeightAt } from './context';

/** Ce dont les activités ont besoin du mode en ligne. */
export interface ActivityHost {
  send(msg: ClientMessage): void;
  online(): boolean;
  hasRod(): boolean;
  /** ouvre le menu des recettes (feu de camp) */
  openCooking(): void;
}

const KIND_LABEL: Record<SpotKind, string> = {
  flower: 'Cueillir des fleurs',
  fruit: 'Cueillir des fruits',
  mushroom: 'Ramasser des champignons',
};

const FLOWER_COLORS = [0xff5a7a, 0xffd23f, 0xb86bff, 0xffffff, 0xff8a3c, 0x4cc9f0];
const FRUIT_COLORS = [0xe63946, 0xff7aa2, 0x6a2c91, 0xf4a261];

/** Petit générateur déterministe par emplacement (les couleurs ne changent pas à chaque chargement). */
const seeded = (seed: number) => {
  let a = (seed + 1) * 2654435761;
  return () => {
    a = (Math.imul(a ^ (a >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    return (a >>> 8) / 16777216;
  };
};

const mat = (color: number) => new T.MeshStandardMaterial({ color, roughness: 0.85 });
const stemMat = mat(0x3f8f3a);

function buildSpotModel(spot: Spot): T.Group {
  const g = new T.Group();
  const r = seeded(spot.id);
  if (spot.kind === 'flower') {
    const color = FLOWER_COLORS[Math.floor(r() * FLOWER_COLORS.length)]!;
    const bloom = mat(color);
    for (let i = 0; i < 6; i++) {
      const a = r() * Math.PI * 2, d = 0.15 + r() * 0.55, h = 0.35 + r() * 0.25;
      const stem = new T.Mesh(new T.CylinderGeometry(0.02, 0.025, h, 5), stemMat);
      stem.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d);
      const head = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), bloom);
      head.position.set(stem.position.x, h + 0.04, stem.position.z);
      head.scale.y = 0.65;
      g.add(stem, head);
    }
  } else if (spot.kind === 'mushroom') {
    const cap = mat(r() > 0.5 ? 0xc0392b : 0xb5651d);
    const stem = mat(0xf1e6d0);
    for (let i = 0; i < 4; i++) {
      const a = r() * Math.PI * 2, d = 0.1 + r() * 0.5, s = 1.1 + r() * 0.8;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const st = new T.Mesh(new T.CylinderGeometry(0.05 * s, 0.07 * s, 0.22 * s, 6), stem);
      st.position.set(x, 0.11 * s, z);
      const top = new T.Mesh(new T.SphereGeometry(0.16 * s, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), cap);
      top.position.set(x, 0.22 * s, z);
      g.add(st, top);
    }
  } else {
    const bush = new T.Mesh(new T.SphereGeometry(0.62, 10, 8), mat(0x2f7d32));
    bush.position.y = 0.5;
    bush.scale.y = 0.85;
    g.add(bush);
    const fruit = mat(FRUIT_COLORS[Math.floor(r() * FRUIT_COLORS.length)]!);
    for (let i = 0; i < 7; i++) {
      const a = r() * Math.PI * 2, e = 0.2 + r() * 0.6;
      const f = new T.Mesh(new T.SphereGeometry(0.09, 7, 6), fruit);
      f.position.set(Math.cos(a) * 0.62 * Math.cos(e), 0.5 + Math.sin(e) * 0.5, Math.sin(a) * 0.62 * Math.cos(e));
      g.add(f);
    }
  }
  g.traverse((o) => ((o as T.Mesh).isMesh ? ((o as T.Mesh).castShadow = true) : 0));
  return g;
}

/**
 * Activités du village en ligne : cueillette (emplacements partagés), pêche à l'étang et cuisine au feu de camp.
 * Le serveur décide de tout (prises, repousse, portée) ; ce module affiche et relaie les actions du joueur.
 */
export class Activities {
  private spotGroups = new Map<number, T.Group>();
  private depleted = new Set<number>();
  private fishState: 'idle' | 'waiting' | 'bite' = 'idle';
  private bobber = new T.Group();
  private ripple: T.Mesh;
  private line: T.Line;
  private target = new T.Vector3();
  private biteAt = 0;

  constructor(
    private ctx: Ctx,
    private host: ActivityHost,
  ) {
    this.buildSpots();
    this.buildBobber();
    this.ripple = this.bobber.getObjectByName('ripple') as T.Mesh;
    this.line = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]), new T.LineBasicMaterial({ color: 0xf2f2f2 }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    ctx.scene.add(this.line);

    // étang : un seul point d'interaction, au centre ; le joueur le vise depuis la rive
    ctx.interactables.push({
      pos: new T.Vector3(POND.cx, 0, POND.cz),
      radius: POND.r + 8,
      label: () => this.fishLabel(),
      action: () => this.fishAction(),
    });
    // marmite à côté du feu de camp : cuisiner (le feu lui-même a déjà son interaction « ajouter une bûche »)
    const pot = this.buildPot();
    ctx.interactables.push({
      pos: pot.position,
      radius: 3.2,
      label: () => (host.online() ? 'Cuisiner à la marmite' : null),
      action: () => host.openCooking(),
    });
    ctx.updaters.push((dt, t) => this.update(dt, t));
  }

  /** Marmite suspendue à un trépied, au bord du feu de camp. */
  private buildPot(): T.Group {
    const g = new T.Group();
    const iron = new T.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.6, metalness: 0.5 });
    const wood = mat(0x5a3b24);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new T.Mesh(new T.CylinderGeometry(0.03, 0.04, 1.5, 5), wood);
      leg.position.set(Math.cos(a) * 0.42, 0.7, Math.sin(a) * 0.42);
      leg.rotation.set(Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32);
      g.add(leg);
    }
    const body = new T.Mesh(new T.CylinderGeometry(0.34, 0.28, 0.36, 12), iron);
    body.position.y = 0.72;
    const lid = new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 0.05, 12), iron);
    lid.position.y = 0.92;
    const stew = new T.Mesh(new T.CircleGeometry(0.3, 12), new T.MeshBasicMaterial({ color: 0xd98c3a }));
    stew.rotation.x = -Math.PI / 2;
    stew.position.y = 0.9;
    g.add(body, lid);
    void stew;
    const x = CAMPFIRE.x + 2.6, z = CAMPFIRE.z + 0.4;
    g.position.set(x, groundHeightAt(this.ctx, x, z), z);
    g.userData['dynamic'] = true;
    g.traverse((o) => ((o as T.Mesh).isMesh ? ((o as T.Mesh).castShadow = true) : 0));
    this.ctx.scene.add(g);
    return g;
  }

  // ---------- cueillette ----------

  private buildSpots() {
    const ctx = this.ctx;
    for (const spot of SPOTS) {
      const g = buildSpotModel(spot);
      const p = { x: spot.x, z: spot.z };
      ctx.colliders.resolve(p, 0.9, 0); // décalé si le décor occupe déjà la place
      g.position.set(p.x, groundHeightAt(ctx, p.x, p.z), p.z);
      g.rotation.y = spot.id * 1.7;
      g.userData['dynamic'] = true;
      ctx.scene.add(g);
      this.spotGroups.set(spot.id, g);
      ctx.interactables.push({
        pos: g.position,
        radius: 2.6,
        label: () => (this.host.online() && !this.depleted.has(spot.id) ? KIND_LABEL[spot.kind] : null),
        action: () => this.host.send({ t: 'gather', spot: spot.id }),
      });
    }
    ctx.minimapSources.push(() =>
      SPOTS.filter((s) => this.host.online() && !this.depleted.has(s.id)).map((s) => ({
        x: s.x,
        z: s.z,
        color: s.kind === 'flower' ? '#ff7aa8' : s.kind === 'fruit' ? '#e63946' : '#c79a5a',
        size: 1.6,
      })),
    );
  }

  /** Met à jour les emplacements vides (liste envoyée par le serveur). */
  setDepleted(ids: number[]) {
    this.depleted = new Set(ids);
    for (const [id, g] of this.spotGroups) g.visible = !this.depleted.has(id);
  }

  // ---------- pêche ----------

  private buildBobber() {
    const ball = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), mat(0xff3b30));
    const top = new T.Mesh(new T.SphereGeometry(0.075, 8, 6), mat(0xffffff));
    top.position.y = 0.1;
    const ripple = new T.Mesh(
      new T.RingGeometry(0.2, 0.26, 24),
      new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: T.DoubleSide, depthWrite: false }),
    );
    ripple.name = 'ripple';
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = -0.04;
    this.bobber.add(ball, top, ripple);
    this.bobber.visible = false;
    this.bobber.userData['dynamic'] = true;
    this.ctx.scene.add(this.bobber);
  }

  private fishLabel(): string | null {
    if (!this.host.online()) return null;
    if (this.fishState === 'bite') return '❗ Ferrer !';
    if (this.fishState === 'waiting') return 'Rentrer la ligne (patientez : ça va mordre)';
    return this.host.hasRod() ? 'Pêcher' : 'Pêcher (il vous faut une canne : quincaillerie)';
  }

  private fishAction() {
    if (!this.host.online()) return;
    if (this.fishState === 'bite') this.host.send({ t: 'fish', op: 'reel' });
    else if (this.fishState === 'waiting') this.host.send({ t: 'fish', op: 'cancel' });
    else if (!this.host.hasRod()) this.ctx.hud.toast('🎣 Il vous faut une canne à pêche : la quincaillerie en vend.', 3200);
    else {
      this.aimBobber();
      this.host.send({ t: 'fish', op: 'cast' });
    }
  }

  /** Le bouchon tombe devant le joueur, ramené dans l'eau s'il vise la rive. */
  private aimBobber() {
    const p = this.ctx.player;
    const fwd = p.forward(new T.Vector3());
    const x = p.pos.x + fwd.x * 9, z = p.pos.z + fwd.z * 9;
    let dx = x - POND.cx, dz = z - POND.cz;
    const maxR = POND.r - 2.5;
    const d = Math.hypot(dx, dz);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dz = (dz / d) * maxR;
    }
    this.target.set(POND.cx + dx, 0.08, POND.cz + dz);
  }

  /** Réaction aux messages de pêche du serveur. */
  onFishing(msg: FishingMessage) {
    const hud = this.ctx.hud;
    const prev = this.fishState;
    if (msg.state === 'waiting') {
      if (prev === 'idle') this.ctx.sfx.splash(this.target);
      this.fishState = 'waiting';
      this.bobber.visible = this.line.visible = true;
      this.bobber.position.copy(this.target);
      if (prev === 'idle') this.ctx.effects.splash(this.target, 0.5);
      return;
    }
    if (msg.state === 'bite') {
      this.fishState = 'bite';
      this.biteAt = performance.now();
      this.ctx.effects.splash(this.target, 0.9);
      this.ctx.sfx.splash(this.target);
      this.ctx.sfx.beep(660, 0.12);
      hud.toast('❗ Ça mord ! Appuyez sur E pour ferrer !', 1600);
      return;
    }
    this.fishState = 'idle';
    this.bobber.visible = this.line.visible = false;
    if (msg.state === 'lost') {
      const why = { early: 'Trop tôt : le poisson s’est méfié.', late: 'Trop tard : il s’est échappé.', far: 'Vous vous êtes trop éloigné de l’étang.', full: 'Vos poches sont pleines : vous le remettez à l’eau.', tool: 'Votre canne est inutilisable.' };
      hud.toast(`🐟 ${why[msg.reason ?? 'late']}`, 2600);
    } else if (msg.reason === 'tool') hud.toast('🎣 Il vous faut une canne à pêche : la quincaillerie en vend.', 3200);
    else if (msg.reason === 'far') hud.toast('🎣 Approchez-vous de l’étang et visez l’eau.', 2800);
  }

  /** Effet visuel d'une prise réussie. */
  celebrateCatch() {
    this.ctx.effects.sparkleBurst(this.target.clone().setY(0.6), 0xffffff, 18);
    this.ctx.sfx.melody([660, 880], 0.08);
  }

  private update(_dt: number, t: number) {
    if (this.fishState === 'idle') return;
    // le joueur s'éloigne de l'étang : on range la canne (le fil ne doit pas rester tendu à travers le village)
    const pp = this.ctx.player.pos;
    if (Math.hypot(pp.x - POND.cx, pp.z - POND.cz) > POND.r + 14) {
      this.host.send({ t: 'fish', op: 'cancel' });
      this.fishState = 'idle';
      this.bobber.visible = this.line.visible = false;
      return;
    }
    const bite = this.fishState === 'bite';
    const dip = bite ? 0.1 + Math.abs(Math.sin((performance.now() - this.biteAt) * 0.03)) * 0.1 : 0;
    this.bobber.position.y = 0.08 + Math.sin(t * 2.4) * 0.02 - dip;
    const k = bite ? 1.5 + Math.sin(t * 20) * 0.4 : 1 + ((t * 0.8) % 1) * 1.6;
    this.ripple.scale.setScalar(k);
    (this.ripple.material as T.MeshBasicMaterial).opacity = bite ? 0.85 : 0.6 * (1 - ((t * 0.8) % 1));
    // fil entre la canne (devant le joueur, à hauteur de main) et le bouchon
    const p = this.ctx.player;
    const fwd = p.forward(new T.Vector3());
    const hand = new T.Vector3(p.pos.x + fwd.x * 0.7, p.pos.y + 1.3, p.pos.z + fwd.z * 0.7);
    const pos = this.line.geometry.attributes['position'] as T.BufferAttribute;
    pos.setXYZ(0, hand.x, hand.y, hand.z);
    pos.setXYZ(1, this.bobber.position.x, this.bobber.position.y, this.bobber.position.z);
    pos.needsUpdate = true;
  }
}
