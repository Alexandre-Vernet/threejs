import * as T from 'three';
import { carColor, emoteDef, type CarInfo, type CarPose, type PlayerInfo, type PlayerSnap, type PlayerState } from '@rivecourt/shared';
import type { BoxCollider } from '../core/colliders';
import { CHARACTER_MODELS } from '../core/assets';
import { angleDiff } from '../core/rng';
import type { Ctx, DynamicObstacle } from './context';
import { CarModel, makeCar, tintCar } from './vehicle';
import { emojiTexture } from './emoji';

/** Les positions sont affichées avec ce retard (ms) pour pouvoir les interpoler sans à-coups. */
const INTERP_DELAY_MS = 120;
/** Sans nouvelle position depuis ce délai (ms), le joueur est considéré hors de portée et son avatar disparaît. */
const STALE_MS = 1500;
/** Niveau de détail : au-delà de ces distances (m), l'animation est mise à jour moins souvent, puis l'avatar caché. */
const LOD_NEAR = 35;
const LOD_MID = 80;
const LOD_HIDE = 150;
/** Un saut de position plus grand (m) entre deux échantillons est une téléportation (entrée d'un bâtiment…). */
const TELEPORT_DIST = 25;
/** hauteur de l'assise d'un banc, appliquée à l'avatar assis */
const SIT_LIFT = 0.42;
const BUBBLE_MS = 6500;
const EMOTE_MS = 2600;

const ANIM_FOR: Record<PlayerState, string> = {
  idle: 'idle',
  walk: 'walk',
  run: 'sprint',
  sit: 'sit',
  crouch: 'crouch',
  jump: 'jump',
  fly: 'jump',
  car: 'drive',
  ride: 'sit',
};

interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  st: PlayerState;
}

/** Couleur stable d'un pseudo (pour distinguer les joueurs dans le chat). */
export function nameColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 70% 72%)`;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function makeSprite(canvas: HTMLCanvasElement, worldHeight: number): T.Sprite {
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const sprite = new T.Sprite(mat);
  sprite.scale.set((canvas.width / canvas.height) * worldHeight, worldHeight, 1);
  sprite.renderOrder = 20;
  sprite.userData['dynamic'] = true;
  return sprite;
}

/** Hauteur de base (m) de l'étiquette d'un joueur, et taille minimale à l'écran (px) : elle reste lisible de loin. */
const TAG_BASE_H = 0.34;
const TAG_MAX_H = 16;
/** au-delà de cette distance (m), l'étiquette se voit à travers les décors (on repère un joueur derrière une maison) */
const TAG_THROUGH_WALLS = 28;
/** les étiquettes s'estompent juste avant la limite de portée du serveur (160 m) */
const TAG_FADE_END = 168;

/**
 * Étiquette d'un joueur : pastille colorée avec un bonhomme (jamais utilisée pour les habitants du village, qui n'ont
 * pas d'étiquette), pseudo en gras, étoile pour un ami et, de loin, la distance.
 */
function drawTag(name: string, friend: boolean, dist: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const nameFont = '700 34px "Segoe UI", system-ui, sans-serif';
  const distFont = '600 26px "Segoe UI", system-ui, sans-serif';
  const label = friend ? `${name} ★` : name;
  const distText = dist > 0 ? `${dist} m` : '';
  g.font = nameFont;
  const nameW = Math.ceil(g.measureText(label).width);
  g.font = distFont;
  const distW = distText ? Math.ceil(g.measureText(distText).width) + 14 : 0;
  const h = 64;
  const w = 56 + nameW + distW + 20;
  c.width = w;
  c.height = h;
  const color = nameColor(name);
  g.fillStyle = 'rgba(14, 20, 34, 0.86)';
  roundRect(g, 0, 0, w, h, 32);
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = friend ? '#ffd23f' : color;
  roundRect(g, 2, 2, w - 4, h - 4, 30);
  g.stroke();
  // pastille avec un bonhomme
  g.fillStyle = color;
  g.beginPath();
  g.arc(34, h / 2, 21, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#10182a';
  g.beginPath();
  g.arc(34, h / 2 - 6, 6.5, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(34, h / 2 + 13, 11, 9, 0, Math.PI, 0);
  g.fill();
  g.textBaseline = 'middle';
  g.font = nameFont;
  g.fillStyle = friend ? '#ffe28a' : '#ffffff';
  g.fillText(label, 62, h / 2 + 1);
  if (distText) {
    g.font = distFont;
    g.fillStyle = 'rgba(255, 255, 255, 0.7)';
    g.fillText(distText, 62 + nameW + 14, h / 2 + 2);
  }
  return c;
}

/** Étiquette flottante au-dessus d'un joueur ; redessinée quand le statut d'ami ou la distance (par paliers de 5 m) change. */
class NameTag {
  readonly sprite: T.Sprite;
  private key = '';
  private ratio = 4;

  constructor(private name: string) {
    this.sprite = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
    this.sprite.center.set(0.5, 0); // ancrée par le bas : elle grandit vers le haut, au-dessus de la tête
    this.sprite.renderOrder = 20;
    this.sprite.userData['dynamic'] = true;
    this.redraw(false, 0);
  }

  /** Met à jour le texte si besoin, puis fixe la hauteur (m) de l'étiquette. */
  update(friend: boolean, dist: number, height: number) {
    const shown = dist < TAG_THROUGH_WALLS ? 0 : Math.round(dist / 5) * 5;
    const key = `${friend ? 1 : 0}|${shown}`;
    if (key !== this.key) this.redraw(friend, shown);
    this.sprite.scale.set(this.ratio * height, height, 1);
  }

  private redraw(friend: boolean, shown: number) {
    this.key = `${friend ? 1 : 0}|${shown}`;
    const c = drawTag(this.name, friend, shown);
    this.ratio = c.width / c.height;
    const mat = this.sprite.material;
    mat.map?.dispose();
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    mat.map = tex;
    mat.needsUpdate = true;
  }

  dispose() {
    this.sprite.material.map?.dispose();
    this.sprite.material.dispose();
  }
}

/** Découpe un texte en lignes de largeur maximale `maxW` (px) pour la police courante du contexte. */
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > maxW) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 5);
}

function chatBubble(text: string): { sprite: T.Sprite; height: number } {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = '500 28px "Segoe UI", system-ui, sans-serif';
  g.font = font;
  const lines = wrap(g, text, 380);
  const w = Math.min(420, Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 36);
  const lineH = 36;
  const h = lines.length * lineH + 26;
  c.width = w;
  c.height = h + 12; // pointe sous la bulle
  g.font = font;
  g.fillStyle = 'rgba(255, 255, 255, 0.94)';
  roundRect(g, 0, 0, w, h, 18);
  g.fill();
  g.beginPath();
  g.moveTo(w / 2 - 9, h - 1);
  g.lineTo(w / 2, h + 11);
  g.lineTo(w / 2 + 9, h - 1);
  g.fill();
  g.fillStyle = '#1d2433';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, 18, 13 + lineH * (i + 0.5)));
  const worldH = 0.0068 * c.height; // ≈ 7 mm par pixel : plus lisible que le pseudo
  return { sprite: makeSprite(c, worldH), height: worldH };
}

class RemotePlayer {
  readonly root = new T.Group();
  readonly obstacle: DynamicObstacle = { x: 1e6, z: 1e6, radius: 0.5 };
  private mixer: T.AnimationMixer;
  private actions = new Map<string, T.AnimationAction>();
  private current = '';
  private samples: Sample[] = [];
  private readonly tag: T.Sprite;
  private readonly nameTag: NameTag;
  /** hauteur actuelle de l'étiquette (m) : les bulles et émotes se placent au-dessus */
  private tagH = TAG_BASE_H;
  private readonly model: T.Object3D;
  private car?: CarModel;
  private carBox?: BoxCollider;
  /** obstacle pour la circulation : la voiture du joueur, garée ou en mouvement */
  readonly carObstacle: DynamicObstacle = { x: 1e6, z: 1e6, radius: 2.2 };
  private parked?: CarPose;
  /** position actuelle de la voiture (au volant ou garée), pour les passagers */
  pose?: CarPose;
  private bubble?: { sprite: T.Sprite; until: number; height: number };
  /** émote en cours : icône flottante au-dessus de la tête, et animation du personnage (sauf en voiture) */
  private emoteFx?: { sprite: T.Sprite; until: number };
  /** dernier état affiché (animation, voiture) */
  private shownState: PlayerState = 'idle';
  /** temps d'animation en attente (mise à jour espacée des avatars lointains) */
  private animDt = 0;
  private lastSampleAt = 0;
  hidden = true;
  x = 0;
  z = 0;
  yaw = 0;
  state: PlayerState = 'idle';

  constructor(
    private ctx: Ctx,
    readonly info: PlayerInfo,
    heightScale: number,
    private isFriend: () => boolean = () => false,
  ) {
    const path = CHARACTER_MODELS[info.avatar % CHARACTER_MODELS.length]!;
    this.model = ctx.assets.clone(path);
    this.model.scale.setScalar(heightScale);
    this.model.userData['dynamic'] = true;
    this.root.userData['dynamic'] = true;
    this.model.traverse((o) => {
      const m = o as T.Mesh;
      if (m.isMesh) m.castShadow = true;
    });
    this.root.add(this.model);
    this.mixer = new T.AnimationMixer(this.model);
    for (const clip of ctx.assets.animations(path)) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.play('idle', 0);

    this.nameTag = new NameTag(info.name);
    this.tag = this.nameTag.sprite;
    this.tag.position.y = 2.15;
    this.root.add(this.tag);

    this.root.visible = false;
    ctx.scene.add(this.root);
  }

  private play(name: string, fade = 0.2) {
    const next = this.actions.get(name) ?? this.actions.get('idle');
    if (!next || this.current === name) return;
    const prev = this.actions.get(this.current);
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    prev?.fadeOut(fade);
    this.current = name;
  }

  setParked(pose: CarPose | undefined) {
    this.parked = pose;
  }

  /** Place la voiture du joueur : à son volant, elle suit l'avatar ; sinon elle est garée là où il l'a laissée. */
  private placeCar(driving?: CarPose) {
    const pose = driving ?? this.parked;
    this.pose = pose;
    if (!pose) {
      if (this.car) this.car.holder.visible = false;
      if (this.carBox) this.carBox.enabled = false;
      this.carObstacle.x = this.carObstacle.z = 1e6;
      return;
    }
    if (!this.car) {
      this.car = makeCar(this.ctx, this.ctx.rng, 'models/car/vehicle-speedster.glb');
      tintCar(this.car, carColor(this.info.name));
      this.ctx.scene.add(this.car.holder);
      this.carBox = this.ctx.colliders.addDynamicBox();
      this.ctx.obstacles.push(this.carObstacle);
    }
    const holder = this.car.holder;
    holder.position.set(pose.x, 0, pose.z);
    holder.rotation.y = pose.h + Math.PI; // le modèle est orienté vers -Z
    holder.visible = true;
    this.car.setLights(this.ctx.env.night * (driving ? 1 : 0.1), false);
    // solide pour les autres joueurs et la circulation (boîte alignée sur les axes, selon le cap)
    const s = Math.abs(Math.sin(pose.h)), c = Math.abs(Math.cos(pose.h));
    const hx = 1.0 * c + 2.2 * s, hz = 1.0 * s + 2.2 * c;
    const box = this.carBox!;
    box.minX = pose.x - hx;
    box.maxX = pose.x + hx;
    box.minZ = pose.z - hz;
    box.maxZ = pose.z + hz;
    box.enabled = true;
    this.carObstacle.x = pose.x;
    this.carObstacle.z = pose.z;
  }

  pushSample(s: PlayerSnap, now: number) {
    this.lastSampleAt = now;
    const last = this.samples[this.samples.length - 1];
    // une réception en retard (ou le même instant) ne doit pas désordonner la file
    const t = last && now <= last.t ? last.t + 1 : now;
    this.samples.push({ t, x: s.x, y: s.y, z: s.z, yaw: s.yaw, st: s.st });
    if (this.samples.length > 12) this.samples.shift();
  }

  /** Place l'avatar à la position interpolée pour l'instant `now - INTERP_DELAY_MS`. */
  update(dt: number, now: number, cam: T.Vector3) {
    const stale = now - this.lastSampleAt > STALE_MS || this.samples.length === 0;
    if (stale !== this.hidden) {
      this.hidden = stale;
      this.root.visible = !stale;
      this.obstacle.x = this.obstacle.z = 1e6;
    }
    if (stale) {
      this.placeCar();
      return;
    }

    const rt = now - INTERP_DELAY_MS;
    const s = this.samples;
    // on garde un échantillon avant l'instant affiché
    while (s.length > 2 && s[1]!.t <= rt) s.shift();
    let x: number, y: number, z: number, yaw: number, st: PlayerState;
    const a = s[0]!;
    const b = s[1];
    if (!b || rt >= b.t) {
      const e = b ?? a;
      ({ x, y, z, yaw, st } = e);
    } else if (rt <= a.t) {
      ({ x, y, z, yaw, st } = a);
    } else if (Math.hypot(b.x - a.x, b.z - a.z) > TELEPORT_DIST) {
      ({ x, y, z, yaw, st } = a); // téléportation : on reste sur l'ancienne position jusqu'à l'instant du saut
    } else {
      const k = (rt - a.t) / (b.t - a.t);
      x = a.x + (b.x - a.x) * k;
      y = a.y + (b.y - a.y) * k;
      z = a.z + (b.z - a.z) * k;
      yaw = a.yaw + angleDiff(b.yaw, a.yaw) * k;
      st = b.st;
    }

    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.state = st;
    this.root.position.set(x, y, z);
    // au volant (ou passager), c'est la voiture qui fait obstacle (voir placeCar), pas le piéton
    const seated = st === 'car' || st === 'ride';
    this.obstacle.x = seated ? 1e6 : x;
    this.obstacle.z = seated ? 1e6 : z;
    this.placeCar(st === 'car' ? { x, z, h: yaw } : undefined);
    this.applyState(st, yaw);
    const d = Math.hypot(x - cam.x, y + 1.7 - cam.y, z - cam.z);
    if (d > LOD_HIDE) this.model.visible = false;
    // les avatars lointains s'animent à 15 puis 6 images par seconde : le squelette coûte cher, la différence ne se voit pas
    this.animDt += dt;
    const step = d < LOD_NEAR ? 0 : d < LOD_MID ? 1 / 15 : 1 / 6;
    if (this.model.visible && this.animDt >= step) {
      this.mixer.update(this.animDt);
      this.animDt = 0;
    }
    if (this.emoteFx) {
      if (now > this.emoteFx.until) this.endEmote();
      else this.emoteFollow(now);
    }

    // étiquette : garde une taille lisible à l'écran quelle que soit la distance (30 px environ), se voit à travers les
    // décors de loin, et ne s'estompe qu'aux portes de la portée du serveur
    const cam3 = this.ctx.camera;
    const viewH = Math.max(240, this.ctx.renderer.domElement.clientHeight);
    const targetPx = Math.min(36, Math.max(22, viewH * 0.05));
    const wanted = (targetPx * d * 2 * Math.tan((cam3.fov * Math.PI) / 360)) / viewH;
    this.tagH = Math.min(TAG_MAX_H, Math.max(TAG_BASE_H, wanted));
    this.nameTag.update(this.isFriend(), d, this.tagH);
    const fade = Math.min(1, Math.max(0, (TAG_FADE_END - d) / 24));
    const tagMat = this.tag.material as T.SpriteMaterial;
    tagMat.opacity = fade;
    const through = d > TAG_THROUGH_WALLS;
    if (tagMat.depthTest === through) {
      tagMat.depthTest = !through;
      tagMat.needsUpdate = true;
    }
    this.tag.visible = fade > 0.02 && !this.ctx.hud.uiHidden;
    this.bubbleFollow();
    if (this.bubble) {
      if (now > this.bubble.until) this.clearBubble();
      else {
        (this.bubble.sprite.material as T.SpriteMaterial).opacity = Math.min(1, Math.max(0, (45 - d) / 15)) * Math.min(1, (this.bubble.until - now) / 400);
        this.bubble.sprite.visible = !this.ctx.hud.uiHidden;
      }
    }
  }

  private applyState(st: PlayerState, yaw: number) {
    const inCar = st === 'car' || st === 'ride';
    if (inCar) {
      // l'avatar disparaît dans la voiture (dessinée à part par placeCar, ou celle du conducteur pour un passager)
      this.tag.position.y = st === 'ride' ? 2.0 : 2.6;
      this.model.visible = false;
      this.root.rotation.y = 0;
    } else {
      this.model.visible = true;
      this.tag.position.y = st === 'crouch' ? 1.6 : st === 'sit' ? 1.85 : 2.15;
      // l'avant du modèle est +Z ; la direction du regard est (-sin yaw, -cos yaw)
      this.root.rotation.y = yaw + Math.PI;
      this.model.position.y = st === 'sit' ? SIT_LIFT : 0;
    }
    if (st !== this.shownState) {
      this.shownState = st;
      if (!inCar) this.play(ANIM_FOR[st]);
    }
    this.bubbleFollow();
  }

  /** Le joueur fait une émote : icône qui s'élève au-dessus de sa tête et geste (s'il ne conduit pas). */
  emote(id: string, now: number) {
    const def = emoteDef(id);
    if (!def) return;
    this.clearEmote();
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(def.icon), transparent: true, depthWrite: false, fog: false }));
    sprite.scale.setScalar(0.7);
    this.root.add(sprite);
    this.emoteFx = { sprite, until: now + EMOTE_MS };
    if (this.shownState !== 'car' && this.shownState !== 'ride' && this.shownState !== 'sit') {
      this.current = ''; // rejoue le geste même s'il était déjà en cours
      this.play(def.clip, 0.15);
    }
    this.emoteFollow(now);
  }

  private emoteFollow(now: number) {
    const e = this.emoteFx;
    if (!e) return;
    const left = Math.max(0, e.until - now) / EMOTE_MS;
    // l'icône monte doucement puis s'estompe
    e.sprite.position.set(0, this.tag.position.y + this.tagH + 0.4 + (1 - left) * 0.5, 0);
    (e.sprite.material as T.SpriteMaterial).opacity = Math.min(1, left * 4);
    e.sprite.visible = !this.ctx.hud.uiHidden;
  }

  private clearEmote() {
    if (!this.emoteFx) return;
    this.root.remove(this.emoteFx.sprite);
    this.emoteFx.sprite.material.dispose();
    this.emoteFx = undefined;
  }

  /** Fin d'une émote : retour à l'animation de l'état courant. */
  private endEmote() {
    this.clearEmote();
    if (this.shownState !== 'car' && this.shownState !== 'ride') {
      this.current = '';
      this.play(ANIM_FOR[this.shownState]);
    }
  }

  private bubbleFollow() {
    if (!this.bubble) return;
    // le texte ne doit pas tourner avec le corps : la bulle est un sprite, on la maintient au-dessus du pseudo
    this.bubble.sprite.position.set(0, this.tag.position.y + this.tagH + 0.1 + this.bubble.height / 2, 0);
  }

  say(text: string, now: number) {
    this.clearBubble();
    const { sprite, height } = chatBubble(text);
    this.root.add(sprite);
    this.bubble = { sprite, until: now + BUBBLE_MS, height };
    this.bubbleFollow();
  }

  private clearBubble() {
    if (!this.bubble) return;
    this.root.remove(this.bubble.sprite);
    (this.bubble.sprite.material as T.SpriteMaterial).map?.dispose();
    this.bubble.sprite.material.dispose();
    this.bubble = undefined;
  }

  dispose() {
    this.clearBubble();
    this.clearEmote();
    this.ctx.scene.remove(this.root);
    if (this.car) {
      this.ctx.scene.remove(this.car.holder);
      const i = this.ctx.obstacles.indexOf(this.carObstacle);
      if (i >= 0) this.ctx.obstacles.splice(i, 1);
    }
    if (this.carBox) this.carBox.enabled = false;
    this.nameTag.dispose();
    this.mixer.stopAllAction();
  }
}

/** Joueurs connectés au village : avatars animés, pseudos, bulles de chat, obstacles pour la circulation, minimap. */
export class RemotePlayers {
  private players = new Map<number, RemotePlayer>();
  /** voitures garées connues (par propriétaire), même avant l'arrivée du joueur dans la liste */
  private poses = new Map<number, CarPose>();
  private heightScale = 1;
  /** joueurs masqués par l'utilisateur : leurs bulles ne s'affichent pas */
  muted = (_name: string) => false;
  /** amis du joueur : leur étiquette porte une étoile dorée */
  friend = (_name: string) => false;

  constructor(private ctx: Ctx) {
    const sample = ctx.assets.clone(CHARACTER_MODELS[0]!, false);
    const h = new T.Box3().setFromObject(sample).getSize(new T.Vector3()).y;
    this.heightScale = 1.75 / h;
    ctx.updaters.push((dt) => this.update(dt));
    // les vrais joueurs se distinguent des habitants (points blancs) : gros point coloré cerclé de blanc, doré pour un ami
    ctx.minimapSources.push(() =>
      [...this.players.values()]
        .filter((p) => !p.hidden)
        .map((p) => ({ x: p.x, z: p.z, color: this.friend(p.info.name) ? '#ffd23f' : '#2ec4ff', size: 3.6, ring: '#ffffff' })),
    );
  }

  get count() {
    return this.players.size;
  }

  has(id: number) {
    return this.players.has(id);
  }

  /** Remplace l'ensemble des joueurs présents (à la connexion, ou après une reconnexion). */
  setRoster(list: PlayerInfo[], selfId: number) {
    const wanted = new Set(list.filter((p) => p.id !== selfId).map((p) => p.id));
    for (const id of [...this.players.keys()]) if (!wanted.has(id)) this.remove(id);
    for (const p of list) if (p.id !== selfId) this.add(p);
  }

  add(info: PlayerInfo) {
    if (this.players.has(info.id)) return;
    const p = new RemotePlayer(this.ctx, info, this.heightScale, () => this.friend(info.name));
    p.setParked(this.poses.get(info.id));
    this.players.set(info.id, p);
    this.ctx.obstacles.push(p.obstacle);
  }

  remove(id: number) {
    const p = this.players.get(id);
    if (!p) return;
    const i = this.ctx.obstacles.indexOf(p.obstacle);
    if (i >= 0) this.ctx.obstacles.splice(i, 1);
    p.dispose();
    this.players.delete(id);
    this.poses.delete(id);
  }

  clear() {
    for (const id of [...this.players.keys()]) this.remove(id);
    this.poses.clear();
  }

  /** Voitures des joueurs présents (à la connexion). */
  setCars(list: CarInfo[]) {
    this.poses.clear();
    for (const c of list) this.setCar(c);
  }

  /** Un joueur vient de garer sa voiture. */
  setCar(c: CarInfo) {
    const pose = { x: c.x, z: c.z, h: c.h };
    this.poses.set(c.id, pose);
    this.players.get(c.id)?.setParked(pose);
  }

  snapshot(list: PlayerSnap[]) {
    const now = performance.now();
    for (const s of list) this.players.get(s.id)?.pushSample(s, now);
  }

  say(id: number, text: string) {
    const p = this.players.get(id);
    if (p && !this.muted(p.info.name)) p.say(text, performance.now());
  }

  /** Un joueur fait une émote (ignorée s'il est masqué). */
  emote(id: number, name: string) {
    const p = this.players.get(id);
    if (p && !this.muted(p.info.name)) p.emote(name, performance.now());
  }

  nameOf(id: number) {
    return this.players.get(id)?.info.name;
  }

  /** Position actuelle de la voiture d'un joueur (au volant ou garée), s'il est présent. */
  carPose(id: number): CarPose | undefined {
    return this.players.get(id)?.pose;
  }

  /** Joueurs affichés, avec la position de leur tête (flèches de repérage hors écran). */
  markerTargets(): { id: number; name: string; x: number; y: number; z: number; friend: boolean }[] {
    const out: { id: number; name: string; x: number; y: number; z: number; friend: boolean }[] = [];
    for (const [id, p] of this.players)
      if (!p.hidden) out.push({ id, name: p.info.name, x: p.x, y: p.root.position.y + 2, z: p.z, friend: this.friend(p.info.name) });
    return out;
  }

  /** Joueurs dont on connaît la position (ceux qui sont assez près pour que le serveur nous les envoie). */
  positions(): { name: string; x: number; z: number }[] {
    const out: { name: string; x: number; z: number }[] = [];
    for (const p of this.players.values()) if (!p.hidden) out.push({ name: p.info.name, x: p.x, z: p.z });
    return out;
  }

  /** Voitures des joueurs présents, avec leur propriétaire. */
  cars(): { id: number; name: string; pose: CarPose }[] {
    const out: { id: number; name: string; pose: CarPose }[] = [];
    for (const [id, p] of this.players) if (p.pose) out.push({ id, name: p.info.name, pose: p.pose });
    return out;
  }

  private update(dt: number) {
    const now = performance.now();
    const cam = this.ctx.camera.position;
    for (const p of this.players.values()) p.update(dt, now, cam);
  }
}
