import * as T from 'three';
import { CHARACTER_MODELS } from '../core/assets';
import { Point2 } from '../core/colliders';
import { Rng, angleDiff, clamp, headingY, rand } from '../core/rng';
import { Ctx, DynamicObstacle, MinimapDot, NpcSpawn } from './context';
import { ARMS, L, Rect, armPoint } from './layout';
import { Traffic } from './traffic';

const NAMES_M = ['Louis', 'Hugo', 'Arthur', 'Jules', 'Léon', 'Gaspard', 'Théo', 'Marcel', 'Émile', 'Basile', 'Paul', 'Victor', 'Nicolas', 'Antoine'];
const NAMES_F = ['Emma', 'Jade', 'Louise', 'Alice', 'Chloé', 'Léa', 'Manon', 'Camille', 'Margaux', 'Inès', 'Zoé', 'Juliette', 'Rose', 'Anaïs'];

/** Titres qui disent le sexe d'un habitant (« Mme Robin » est une femme, « Père Antoine » un homme). */
const TITLES_F = ['Mme', 'Madame', 'Mlle', 'Mamie', 'Sœur', 'Tante', 'Mère', 'Dame'];
const TITLES_M = ['M.', 'Monsieur', 'Papi', 'Père', 'Frère', 'Oncle', 'Brigadier', 'Capitaine', 'Coach'];
/** Prénoms féminins des habitants nommés (les autres prénoms sont masculins ; les noms neutres sont tirés au hasard). */
const FIRST_F = new Set([...NAMES_F, 'Agnès', 'Bernadette', 'Colette', 'Fanny', 'Gina', 'Heidi', 'Hélène', 'Josiane', 'Marguerite',
  'Maïwenn', 'Mireille', 'Nadine', 'Odile', 'Odette', 'Rita', 'Simone', 'Violette', 'Élise', 'Gertrude', 'Marie', 'Sophie', 'Clara',
  'Sofia', 'Amélie', 'Praline', 'Raven', 'Josiane', 'Mireille', 'Louise']);
const FIRST_M = new Set([...NAMES_M, 'Bob', 'Dédé', 'Fernand', 'Firmin', 'Gaston', 'Gilles', 'Gérard', 'Hakim', 'Jean-Pierre', 'Julien',
  'Kenji', 'Lucien', 'Luigi', 'Mamadou', 'Max', 'Miles', 'Noé', 'Raymond', 'Robert', 'Roger', 'Roland', 'Yann', 'Ziggy', 'Tony', 'Roch', 'Lucas',
  'Bruno', 'Gianni', 'Karim', 'Yannick', 'Kévin', 'Fabien', 'Aimé', 'Pépin', 'Jean', 'Pierre']);

/**
 * Sexe d'un habitant d'après son nom : titre (Mme, M., Père…), sinon prénom connu. `undefined` pour un nom neutre
 * (Dr Fabre, Sam…) : l'apparence est alors tirée du nom.
 */
export function nameIsFemale(name: string, role = ''): boolean | undefined {
  const words = name.split(/\s+/);
  if (TITLES_F.includes(words[0]!)) return true;
  if (TITLES_M.includes(words[0]!)) return false;
  for (const w of words) {
    if (FIRST_F.has(w)) return true;
    if (FIRST_M.has(w)) return false;
  }
  // nom neutre (Dr Fabre, Sam) : le rôle au féminin le dit (Tatoueuse, Caissière, Infirmière, Habitante…)
  const r = role.split(/[\s—-]+/)[0] ?? '';
  if (/(euse|ière|trice|ienne|esse|ante|ine|ère)$/.test(r)) return true;
  if (/(eur|ier|ien|ant|ain|on)$/.test(r)) return false;
  return undefined;
}

const GENERIC_LINES = [
  'Bonjour ! Belle journée pour se promener dans le village.',
  'Vous avez vu le sapin sur la place ? Il est magnifique !',
  'Les voitures s\'arrêtent toujours aux passages piétons, ici. Enfin… presque toujours.',
  'Il paraît qu\'il y a des pièces dorées cachées un peu partout.',
  'Le maire cherche quelqu\'un pour l\'aider à organiser un feu d\'artifice.',
  'Faites un tour au parc : les canards sont adorables.',
  'Le moulin tourne mieux quand il y a du vent… ou quand on appuie sur E !',
  'Je ne me lasse jamais de ce village.',
  'Attention aux boules de neige !',
  'Le boulanger fait les meilleurs croissants à dix lieues à la ronde.',
];

const KID_LINES = [
  'Attrape-moi si tu peux !',
  'On joue à chat ! Tu veux jouer ?',
  "J'ai vu un canard qui m'a regardé de travers.",
  "Ma maman dit qu'il ne faut pas lancer de boules de neige. Mais c'est trop drôle !",
];

const TIME_LINES = {
  night: ['Il fait nuit noire… mais les lampadaires sont jolis, non ?', 'Chut, il se fait tard !'],
  rain: ['Quelle pluie ! Heureusement j\'ai mon parapluie.', 'Les flaques, c\'est pour les enfants… et pour moi.'],
  snow: ['Il neige ! Un vrai lendemain de Noël.', 'La neige, ça rend tout plus calme, vous ne trouvez pas ?'],
};

type Anim =
  | 'idle' | 'walk' | 'sprint' | 'sit' | 'emote-yes' | 'emote-no' | 'interact-right'
  | 'holding-both' | 'wheelchair-sit' | 'wheelchair-move-forward' | 'pick-up' | 'jump' | 'crouch';

type Behaviour =
  | { kind: 'static' }
  | { kind: 'walker' }
  | { kind: 'wanderer'; zone: Rect }
  ;

interface GraphNode { id: number; x: number; z: number; edges: { to: number; cross?: number }[] }

/** Réseau de trottoirs et de passages piétons. */
function buildSidewalkGraph() {
  const nodes: GraphNode[] = [];
  const add = (x: number, z: number) => {
    const n = { id: nodes.length, x, z, edges: [] };
    nodes.push(n);
    return n;
  };
  const link = (a: GraphNode, b: GraphNode, cross?: number) => {
    a.edges.push({ to: b.id, cross });
    b.edges.push({ to: a.id, cross });
  };
  const SW = (L.roadHalf + L.sidewalkOuter) / 2;
  // extrémités des passages piétons : cw[arm][side]
  const cw: GraphNode[][] = [];
  ARMS.forEach((arm, ai) => {
    const row: GraphNode[] = [];
    for (const side of [-1, 1]) {
      const p = armPoint(arm, L.crossS, side * (SW + 0.2));
      row.push(add(p.x, p.z));
    }
    cw.push(row);
    link(row[0], row[1], ai);
    // trottoirs vers l'extérieur
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      let prev = row[k];
      for (let s = L.corner + 6; s <= 200; s += 26) {
        const p = armPoint(arm, s, side * SW);
        const n = add(p.x, p.z);
        link(prev, n);
        prev = n;
      }
    }
  });
  // liaisons d'angle autour du rond-point
  ARMS.forEach((a, i) => {
    const b = ARMS[(i + 1) % 4];
    const ka = armPoint(a, L.crossS), kb = armPoint(b, L.crossS);
    const corner = add(ka.x + kb.x, ka.z + kb.z);
    link(cw[i][0], corner);
    link(corner, cw[(i + 1) % 4][1]);
  });
  return nodes;
}

/** Vue minimale d'un habitant pour les systèmes extérieurs (quêtes : repères au-dessus de la tête). */
export interface NpcRef {
  name: string;
  role: string;
  root: T.Group;
  pos: T.Vector3;
}

class Npc implements DynamicObstacle, NpcRef {
  x = 0;
  z = 0;
  radius = 0.45;
  readonly root = new T.Group();
  readonly pos = this.root.position;
  yaw = 0;
  /** planche (skate) que le PNJ suit, debout dessus */
  ride?: T.Object3D;
  private mixer?: T.AnimationMixer;
  /** temps d'animation accumulé (PNJ animés une frame sur trois quand ils sont loin) */
  animAcc = 0;
  lodSlot = Math.floor(Math.random() * 3);
  private actions = new Map<string, T.AnimationAction>();
  private current = '';
  state: 'move' | 'wait' | 'talk' | 'scared' | 'hit' | 'pause' = 'pause';
  timer = 0;
  speed = 1.4;
  /** progression */
  node = -1;
  prevNode = -1;
  target?: Point2;
  crossing?: { arm: number; waited: number };
  stuck = 0;
  lastPos = new T.Vector3();
  gaveCoin = false;
  /** décalage latéral sur le trottoir (+ = à droite) : deux piétons qui se croisent n'empruntent pas la même file */
  lane = 0;
  /** > 0 : l'habitant traverse les autres (il était coincé) — décompte en secondes */
  ghost = 0;
  /** > 0 : l'habitant traverse aussi les obstacles fixes (banc, arrêt de bus… sur son chemin) */
  noclip = 0;
  /** dernier blocage constaté (temps de jeu) : un deuxième blocage rapproché fait traverser les obstacles */
  lastBlockAt = -99;
  /** mesure de blocage : position / temps de la dernière vérification et durée cumulée d'immobilité forcée */
  blockX = 0;
  blockZ = 0;
  blockT = 0;
  blockedFor = 0;
  baseAnim: Anim = 'idle';
  wheelchair = false;
  /** simple décor (vu à travers une vitrine) : pas d'interaction possible */
  decor = false;
  kid = false;

  constructor(
    public name: string,
    public role: string,
    public lines: string[],
    public behaviour: Behaviour,
    model: T.Object3D,
    clips: T.AnimationClip[],
    public interactRadius = 2.6,
    public mayor = false,
    public givesCoin = false,
  ) {
    this.root.add(model);
    this.root.userData['dynamic'] = true;
    this.mixer = new T.AnimationMixer(model);
    for (const c of clips) this.actions.set(c.name, this.mixer.clipAction(c));
  }

  play(name: Anim, fade = 0.25) {
    if (this.current === name) return;
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.actions.get(this.current);
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    prev?.fadeOut(fade);
    this.current = name;
  }

  setTimeScale(s: number) {
    const a = this.actions.get(this.current);
    if (a) a.timeScale = s;
  }

  tickAnimation(dt: number) {
    this.mixer?.update(dt);
  }

  sync() {
    this.x = this.pos.x;
    this.z = this.pos.z;
  }
}

/** Prix d'un feu d'artifice offert par le maire (pièces) : fixe, quel que soit le contenu du portefeuille. */
export const FIREWORKS_PRICE = 5;

/** Gestion des habitants : promeneurs sur les trottoirs, flâneurs dans les parcs, commerçants, dialogues. */
export class Npcs {
  /** distance d'affichage / d'animation complète (réduites sur mobile) */
  viewDist = 200;
  animDist = 45;
  list: Npc[] = [];
  private graph = buildSidewalkGraph();
  private heightScale = 1;
  private lineIndex = new Map<Npc, number>();

  constructor(private ctx: Ctx, private traffic: Traffic) {
    const sample = ctx.assets.clone(CHARACTER_MODELS[0], false);
    const h = new T.Box3().setFromObject(sample).getSize(new T.Vector3()).y;
    this.heightScale = 1.75 / h;

    const rng = ctx.rng;
    // 1. PNJ placés par les autres modules (boutiquiers, banc, pêcheur, maire…)
    for (const sp of ctx.npcSpawns) this.addStatic(sp);

    // 2. promeneurs sur les trottoirs
    for (let i = 0; i < 34; i++) this.spawnWalker(rng, i < 2);

    // 3. flâneurs dans les zones
    for (const crowd of ctx.crowds) for (let i = 0; i < crowd.count; i++) this.spawnWanderer(rng, crowd.zone, crowd.kids);

    // Les voitures voient tous les habitants
    traffic.pedestrians = this.list;

    ctx.updaters.push((dt) => this.update(dt));
    ctx.minimapSources.push(() => this.list.map((n): MinimapDot => ({ x: n.x, z: n.z, color: '#ffffff', size: 1.6 })));

    // Boules de neige : les habitants touchés réagissent
    ctx.effects.hitTesters.push((p) => {
      for (const n of this.list) {
        if (n.state === 'hit') continue;
        const dx = n.x - p.x, dz = n.z - p.z;
        if (dx * dx + dz * dz < 0.35 * 0.35 + 0.1 && p.y < 2 && p.y > 0.1) {
          this.onHit(n);
          return true;
        }
      }
      return false;
    });
  }

  /**
   * Choisit le modèle de personnage. Avec `seed` (le nom d'un habitant précis), le choix ne dépend que de ce nom :
   * le commerçant vu à travers la vitrine et celui de l'intérieur de la boutique ont ainsi le même visage.
   */
  private makeModel(rng: Rng, female?: boolean, seed?: string, role = '') {
    let isFemale = female ?? rng.chance(0.5);
    let pick = rng.int(0, 5);
    if (seed) {
      let h = 2166136261;
      for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
      h = (h ^ (h >>> 15)) >>> 0;
      // l'apparence suit le sexe du nom (« Mme Robin » a un modèle de femme) ; un nom neutre tire au sort
      isFemale = nameIsFemale(seed, role) ?? h % 2 === 0;
      pick = (h >>> 1) % 6;
    }
    const letter = 'abcdef'[pick];
    const path = `models/characters/character-${isFemale ? 'female' : 'male'}-${letter}.glb`;
    const model = this.ctx.assets.clone(path);
    model.scale.setScalar(this.heightScale);
    return { model, clips: this.ctx.assets.animations(path), female: isFemale, path };
  }

  private pickName(female: boolean) {
    return rand.pick(female ? NAMES_F : NAMES_M);
  }

  private add(npc: Npc) {
    npc.sync();
    this.list.push(npc);
    this.ctx.scene.add(npc.root);
    npc.root.traverse((o) => ((o as T.Mesh).isMesh ? ((o.frustumCulled = true), (o.castShadow = true)) : 0));
    if (npc.decor) return;
    this.ctx.interactables.push({
      pos: npc.pos,
      radius: npc.interactRadius,
      label: () => (npc.state === 'hit' ? null : `Parler à ${npc.name}`),
      action: () => this.talk(npc),
    });
  }

  /** habitants dont le nom correspond (un commerçant existe parfois à deux endroits : derrière la vitrine et dans la boutique) */
  find(name: string): NpcRef[] {
    return this.list.filter((n) => n.name === name);
  }

  /** Ajoute un habitant immobile (utilisé aussi pour les intérieurs, construits à la demande). */
  addStatic(sp: NpcSpawn) {
    const rng = this.ctx.rng;
    const { model, clips, female, path } = this.makeModel(rng, undefined, sp.name || undefined, sp.role);
    const name = sp.name || this.pickName(female);
    const npc = new Npc(name, sp.role, sp.lines, { kind: 'static' }, model, clips, sp.radius ?? 3, !!sp.mayor, !!sp.givesCoin);
    npc.decor = sp.interactive === false;
    npc.root.userData['model'] = path; // permet de vérifier (tests) que deux « doubles » ont le même visage
    npc.pos.copy(sp.pos);
    if (sp.lift) npc.pos.y += sp.lift;
    npc.yaw = sp.yaw;
    npc.root.rotation.y = sp.yaw;
    npc.ride = sp.ride;
    npc.baseAnim = sp.anim === 'sit' ? 'sit' : sp.anim === 'wave' ? 'emote-yes' : (sp.anim as Anim);
    npc.play(npc.baseAnim, 0);
    npc.tickAnimation(rng.range(0, 3));
    this.add(npc);
  }

  private spawnWalker(rng: Rng, wheelchair = false) {
    const { model, clips, female } = this.makeModel(rng);
    const npc = new Npc(this.pickName(female), wheelchair ? 'Habitant en fauteuil' : 'Habitant', GENERIC_LINES, { kind: 'walker' }, model, clips);
    npc.speed = rng.range(1.15, 1.7);
    npc.lane = rng.range(0.28, 0.4);
    npc.wheelchair = wheelchair;
    if (wheelchair) {
      const chair = this.ctx.assets.clone('models/characters/wheelchair.glb');
      chair.scale.setScalar(this.heightScale);
      chair.position.set(0, 0, 0.05);
      npc.root.add(chair);
      npc.speed = 1.3;
    }
    // départ sur un nœud aléatoire, puis on laisse marcher vers un voisin
    const start = rand.pick(this.graph);
    npc.node = start.id;
    npc.pos.set(start.x, L.curb, start.z);
    this.chooseNext(npc);
    this.add(npc);
  }

  private spawnWanderer(rng: Rng, zone: Rect, kid = false) {
    const { model, clips, female } = this.makeModel(rng);
    const npc = new Npc(this.pickName(female), kid ? 'Enfant' : 'Habitant', kid ? KID_LINES : GENERIC_LINES, { kind: 'wanderer', zone }, model, clips);
    npc.kid = kid;
    npc.speed = kid ? rng.range(2.5, 3.4) : rng.range(1.0, 1.5);
    if (kid) model.scale.multiplyScalar(0.62);
    const p = this.randomPointIn(zone);
    npc.pos.set(p.x, 0, p.z);
    npc.state = 'pause';
    npc.timer = rng.range(0, 4);
    npc.play('idle', 0);
    this.add(npc);
  }

  private randomPointIn(zone: Rect): Point2 {
    const c = this.ctx.colliders;
    for (let i = 0; i < 20; i++) {
      const p = { x: rand.range(zone.minX + 3, zone.maxX - 3), z: rand.range(zone.minZ + 3, zone.maxZ - 3) };
      if (!c.isBlocked(p.x, p.z, 1.0) && !this.ctx.water.some((fn) => fn(p.x, p.z))) return p;
    }
    return { x: (zone.minX + zone.maxX) / 2, z: (zone.minZ + zone.maxZ) / 2 };
  }

  // ---------- Dialogues ----------
  private talk(npc: Npc) {
    const ctx = this.ctx;
    if (npc.state === 'hit') return;
    npc.state = 'talk';
    npc.timer = 6;
    npc.play(npc.wheelchair ? 'wheelchair-sit' : 'emote-yes');

    let line: string;
    if (npc.mayor) {
      line = this.mayorDialog();
    } else {
      const idx = (this.lineIndex.get(npc) ?? -1) + 1;
      this.lineIndex.set(npc, idx);
      const env = ctx.env;
      const timeLines = env.night > 0.6 ? TIME_LINES.night : env.weather === 'rain' ? TIME_LINES.rain : env.weather === 'snow' ? TIME_LINES.snow : null;
      line = timeLines && rand.chance(0.35) ? rand.pick(timeLines) : npc.lines[idx % npc.lines.length];
      if (npc.role === 'Habitant' && rand.chance(0.25)) line = rand.pick(GENERIC_LINES);
    }
    // quêtes : le PNJ propose, rappelle ou récompense (le texte de la quête remplace la réplique habituelle)
    const quest = ctx.quests?.onTalk(npc.name);
    if (quest) line = npc.mayor ? `${quest} ${line}` : quest;
    ctx.game.emit('talk', npc.name);
    if (npc.givesCoin && !npc.gaveCoin) {
      npc.gaveCoin = true;
      ctx.game.addCoin(`npc:${npc.name}`);
      line += '  🪙 Tenez, une pièce pour vous !';
    }
    ctx.hud.say(`${npc.name} — ${npc.role}`, line);
    ctx.sfx.voice(npc.role === 'Habitant' ? 0.8 + Math.random() * 0.6 : 1);
  }

  /** pièces offertes au maire depuis le début de la visite (à 20, le joueur devient citoyen d'honneur) */
  private donated = 0;
  /** nombre de feux d'artifice financés : chaque spectacle est un peu plus grand que le précédent */
  private shows = 0;
  /** le maire a annoncé le prix : une seconde conversation avant cet instant (ms) confirme l'achat */
  private offerUntil = 0;
  /** un spectacle est en cours jusqu'à cet instant (ms) : on ne facture pas deux fois le même */
  private showUntil = 0;

  /**
   * Feu d'artifice à prix fixe : jamais plus de `FIREWORKS_PRICE` pièces, quel que soit le portefeuille. Le maire
   * annonce d'abord le prix, puis le joueur confirme en lui reparlant (pas d'achat par mégarde).
   */
  private mayorDialog(): string {
    const g = this.ctx.game;
    const now = performance.now();
    const wallet = g.coins;
    if (now < this.showUntil) return 'Profitez du spectacle ! Je ne vous demande rien de plus : le reste de votre bourse vous appartient.';
    if (wallet < FIREWORKS_PRICE) {
      return this.shows === 0
        ? `Bienvenue dans notre village ! Un feu d'artifice coûte ${FIREWORKS_PRICE} pièces dorées, ni plus ni moins. Il vous en manque ${FIREWORKS_PRICE - wallet}.`
        : `Merci encore pour le spectacle ! Le prochain coûtera ${FIREWORKS_PRICE} pièces, toujours le même prix. Il vous en manque ${FIREWORKS_PRICE - wallet}.`;
    }
    if (now > this.offerUntil) {
      this.offerUntil = now + 20_000;
      return `Un feu d'artifice pour tout le village, c'est ${FIREWORKS_PRICE} pièces, jamais davantage : vous en avez ${wallet}, le reste est à vous ! Reparlez-moi pour confirmer.`;
    }
    this.offerUntil = 0;
    if (!g.spendCoins(FIREWORKS_PRICE)) return "Je n'ai pas pu encaisser votre don : réessayez dans un instant.";
    const before = this.donated;
    this.donated += FIREWORKS_PRICE;
    this.shows++;
    this.showUntil = now + 30_000;
    const rockets = Math.min(60, 16 + this.shows * 6);
    g.startFireworks(rockets);
    // « pour tout le village » : les autres joueurs voient le même feu d'artifice
    g.emit('fx:local', { kind: 'show', o: [62, rockets, -52], d: [0, 0, 0] });
    if (before < 20 && this.donated >= 20) {
      this.ctx.hud.toast("🏅 Citoyen d'honneur du village !", 5000);
      this.ctx.sfx.melody([523, 659, 784, 1047, 784, 1047, 1319], 0.16);
      this.ctx.effects.sparkleBurst(new T.Vector3(96, 6, -52), 0xffd23f, 80);
      return `Déjà ${this.donated} pièces offertes au village ! Je vous nomme citoyen d'honneur : grand bouquet final pour tout le monde !`;
    }
    return `Merci ! ${FIREWORKS_PRICE} pièces, pas une de plus. Regardez le ciel : feu d'artifice pour tout le village !`;
  }

  private onHit(n: Npc) {
    n.state = 'hit';
    n.timer = 2;
    n.play('emote-no');
    this.ctx.hud.toast(`❄️ Touché ! ${n.name} n'est pas content…`, 1400);
  }

  // ---------- Déplacements ----------
  private chooseNext(npc: Npc) {
    const node = this.graph[npc.node];
    const options = node.edges.filter((e) => e.to !== npc.prevNode);
    const choice = options.length ? rand.pick(options) : node.edges[0];
    // passages piétons un peu moins souvent que le trottoir
    const pick = choice.cross !== undefined && options.length > 1 && rand.chance(0.35) ? options.find((e) => e.cross === undefined) ?? choice : choice;
    const to = this.graph[pick.to];
    npc.target = this.laneTarget(npc, node, to);
    npc.prevNode = npc.node;
    npc.node = to.id;
    if (pick.cross !== undefined) {
      npc.crossing = { arm: pick.cross, waited: 0 };
      npc.state = 'wait';
    } else {
      npc.crossing = undefined;
      npc.state = 'move';
    }
  }

  /** Point d'arrivée sur la file de droite du segment from → to (les croisements de sens opposés ne se rencontrent plus de face). */
  private laneTarget(npc: Npc, from: GraphNode, to: GraphNode): Point2 {
    const dx = to.x - from.x, dz = to.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    // passage piéton : on reste au milieu (les voitures attendent) ; trottoir : décalage vers la droite
    const isCross = from.edges.find((e) => e.to === to.id)?.cross !== undefined;
    const off = isCross ? 0 : npc.lane;
    return { x: to.x + (dz / len) * off, z: to.z - (dx / len) * off };
  }

  private moveTo(npc: Npc, target: Point2, dt: number, speed: number): boolean {
    const dx = target.x - npc.pos.x, dz = target.z - npc.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.35) return true;
    const want = headingY(dx, dz);
    const diff = angleDiff(want, npc.yaw);
    npc.yaw += clamp(diff, -dt * 7, dt * 7);
    const step = Math.min(d, speed * dt) * Math.max(0.2, 1 - Math.abs(diff) / 2);
    npc.pos.x += (dx / d) * step;
    npc.pos.z += (dz / d) * step;
    return false;
  }

  private frame = 0;

  private tmpRide = new T.Vector3();
  private tmpQuat = new T.Quaternion();
  private tmpEuler = new T.Euler();

  private update(dt: number) {
    dt = Math.min(dt, 0.05);
    this.frame++;
    this.clock += dt;
    const ctx = this.ctx;
    const player = ctx.player;
    const camPos = ctx.camera.position;

    for (const npc of this.list) {
      const prevX = npc.pos.x, prevZ = npc.pos.z;
      npc.timer -= dt;

      // Le joueur arrive en voiture vers un habitant : il s'écarte
      if (npc.behaviour.kind !== 'static' && npc.state !== 'scared' && player.inCar && player.speed > 3) {
        const d = Math.hypot(player.pos.x - npc.x, player.pos.z - npc.z);
        if (d < 5.5) {
          npc.state = 'scared';
          npc.timer = 1.6;
          const away = Math.atan2(npc.x - player.pos.x, npc.z - player.pos.z);
          npc.target = { x: npc.x + Math.sin(away) * 7, z: npc.z + Math.cos(away) * 7 };
          npc.play('sprint');
          npc.setTimeScale(1.1);
        }
      }

      switch (npc.state) {
        case 'talk': {
          // se tourne vers le joueur
          const want = headingY(player.pos.x - npc.x, player.pos.z - npc.z);
          npc.yaw += clamp(angleDiff(want, npc.yaw), -dt * 5, dt * 5);
          if (npc.timer <= 0) this.resume(npc);
          break;
        }
        case 'hit':
          if (npc.timer <= 0) this.resume(npc);
          break;
        case 'scared':
          if (npc.target) this.moveTo(npc, npc.target, dt, 4.6);
          if (npc.timer <= 0) this.resume(npc);
          break;
        case 'wait': {
          const c = npc.crossing!;
          c.waited += dt;
          npc.play(npc.wheelchair ? 'wheelchair-sit' : 'idle');
          const arm = ARMS[c.arm];
          const clear = this.traffic.isClear(armPoint(arm, L.crossS), 22);
          // on attend une éclaircie, mais pas indéfiniment : les voitures freinent pour les piétons engagés
          if ((clear && c.waited > 0.4) || c.waited > 9) {
            npc.state = 'move';
          }
          // regarde la route
          npc.yaw += clamp(angleDiff(headingY(npc.target!.x - npc.x, npc.target!.z - npc.z), npc.yaw), -dt * 4, dt * 4);
          break;
        }
        case 'move': {
          const sp = npc.crossing ? Math.max(npc.speed, 1.8) : npc.speed;
          npc.play(npc.wheelchair ? 'wheelchair-move-forward' : sp > 2.2 ? 'sprint' : 'walk');
          npc.setTimeScale(clamp(sp / 1.4, 0.7, 1.5));
          if (npc.behaviour.kind === 'walker') {
            if (this.moveTo(npc, npc.target!, dt, sp)) {
              // petite pause de temps en temps
              if (!npc.crossing && rand.chance(0.18)) {
                npc.state = 'pause';
                npc.timer = rand.range(1.5, 4);
                npc.play(npc.wheelchair ? 'wheelchair-sit' : 'idle');
              } else this.chooseNext(npc);
            }
          } else if (npc.behaviour.kind === 'wanderer') {
            if (this.moveTo(npc, npc.target!, dt, sp)) {
              npc.state = 'pause';
              npc.timer = rand.range(1.5, 6);
              npc.play(rand.chance(0.25) ? 'emote-yes' : 'idle');
            }
            // coincé derrière un obstacle ? nouvelle destination
            npc.stuck += Math.hypot(npc.pos.x - npc.lastPos.x, npc.pos.z - npc.lastPos.z) < sp * dt * 0.2 ? dt : -npc.stuck;
            if (npc.stuck > 2) {
              npc.stuck = 0;
              npc.target = this.randomPointIn(npc.behaviour.zone);
            }
          }
          break;
        }
        case 'pause':
          if (npc.behaviour.kind === 'static') {
            // reste en place
          } else if (npc.timer <= 0) {
            this.resume(npc);
          }
          break;
      }

      // collisions (arbres, bâtiments…) sauf sur les trottoirs balisés
      if (npc.behaviour.kind !== 'static') {
        if (npc.noclip > 0) npc.noclip -= dt;
        else ctx.colliders.resolve(npc.pos, npc.radius, 0);
        npc.pos.y = npc.behaviour.kind === 'walker' && this.onPavement(npc) ? L.curb : 0;
      }
      // sur sa planche : il la suit (sauf pendant qu'on lui parle, la planche l'attend alors)
      if (npc.ride && npc.state !== 'talk') {
        npc.ride.getWorldPosition(this.tmpRide);
        npc.pos.set(this.tmpRide.x, this.tmpRide.y + 0.15, this.tmpRide.z);
        npc.ride.getWorldQuaternion(this.tmpQuat);
        // debout de profil sur la planche, comme un vrai skateur
        npc.yaw = this.tmpEuler.setFromQuaternion(this.tmpQuat, 'YXZ').y - Math.PI / 2;
      }
      npc.lastPos.set(prevX, 0, prevZ);
      this.watchBlocked(npc, dt);
      npc.sync();
      npc.root.rotation.y = npc.yaw;

      // niveau de détail : animation complète de près, une frame sur trois plus loin, masqué au-delà de 200 m
      const dd = (npc.x - camPos.x) ** 2 + (npc.z - camPos.z) ** 2;
      const visible = dd < this.viewDist * this.viewDist;
      if (npc.root.visible !== visible) {
        npc.root.visible = visible;
        // hors de vue : on ne recalcule plus les matrices du squelette (des milliers d'os sinon)
        npc.root.matrixWorldAutoUpdate = visible;
      }
      npc.animAcc += dt;
      if (dd < this.animDist * this.animDist || (visible && dd < this.viewDist * this.viewDist * 0.42 && (this.frame + npc.lodSlot) % 3 === 0)) {
        npc.tickAnimation(npc.animAcc);
        npc.animAcc = 0;
      } else if (!visible) npc.animAcc = Math.min(npc.animAcc, 0.5);
    }

    this.separate();
  }

  /**
   * Un habitant qui veut avancer mais n'y arrive pas (nez à nez avec un autre, coincé contre un commerçant…)
   * devient « fantôme » quelques secondes : il traverse les autres au lieu de rester bloqué pour toujours.
   */
  private watchBlocked(npc: Npc, dt: number) {
    if (npc.ghost > 0) npc.ghost -= dt;
    if (npc.state !== 'move' && npc.state !== 'scared') {
      npc.blockedFor = 0;
      npc.blockT = 0;
      return;
    }
    npc.blockT += dt;
    if (npc.blockT < 0.5) return;
    const moved = Math.hypot(npc.pos.x - npc.blockX, npc.pos.z - npc.blockZ);
    const wanted = npc.speed * npc.blockT;
    npc.blockedFor = moved < wanted * 0.25 ? npc.blockedFor + npc.blockT : 0;
    npc.blockX = npc.pos.x;
    npc.blockZ = npc.pos.z;
    npc.blockT = 0;
    if (npc.blockedFor >= 1) {
      npc.blockedFor = 0;
      npc.ghost = 3;
      // contre un obstacle fixe : un flâneur change de destination ; un piéton (ou un flâneur qui y retombe) passe au travers
      const again = this.clock - npc.lastBlockAt < 25;
      npc.lastBlockAt = this.clock;
      if (npc.behaviour.kind === 'wanderer' && !again) npc.target = this.randomPointIn(npc.behaviour.zone);
      else npc.noclip = 3;
    }
  }

  private clock = 0;

  private onPavement(npc: Npc) {
    // sur la chaussée (anneau, bras de route) le sol est à 0 ; ailleurs on marche sur le trottoir (hauteur de bordure)
    if (Math.hypot(npc.x, npc.z) < L.ringOuter) return false;
    for (const arm of ARMS) {
      const s = npc.x * arm.d.x + npc.z * arm.d.z;
      const lat = Math.abs(npc.x * arm.n.x + npc.z * arm.n.z);
      if (s > 5 && lat < L.roadHalf) return false;
    }
    return true;
  }

  private resume(npc: Npc) {
    if (npc.behaviour.kind === 'walker') {
      if (npc.node >= 0) {
        // reprend vers le prochain nœud (ou le suivant si on est dessus)
        const n = this.graph[npc.node];
        if (Math.hypot(n.x - npc.x, n.z - npc.z) < 0.6) this.chooseNext(npc);
        else {
          npc.target = this.laneTarget(npc, this.graph[npc.prevNode] ?? n, n);
          npc.state = npc.crossing ? 'wait' : 'move';
        }
      }
    } else if (npc.behaviour.kind === 'wanderer') {
      npc.target = this.randomPointIn(npc.behaviour.zone);
      npc.state = 'move';
      npc.speed = npc.kid ? rand.range(2.5, 3.4) : rand.range(1.0, 1.5);
    } else {
      npc.state = 'pause';
      npc.play(npc.baseAnim);
    }
  }

  /** Évite que les habitants se superposent. */
  private separate() {
    const l = this.list;
    for (let i = 0; i < l.length; i++) {
      const a = l[i];
      if (a.behaviour.kind === 'static' || a.ghost > 0) continue;
      for (let j = i + 1; j < l.length; j++) {
        const b = l[j];
        if (b.ghost > 0) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.64 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (0.8 - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        if (b.behaviour.kind !== 'static') {
          b.pos.x += nx * push;
          b.pos.z += nz * push;
        }
      }
    }
  }
}

