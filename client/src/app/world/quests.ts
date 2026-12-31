import * as T from 'three';
import { QUEST_REWARDS, mergeQuests, type QuestProgress } from '@rivecourt/shared';
import { QuestView } from '../ui/hud';
import { Ctx, MinimapDot } from './context';
import { NpcRef, Npcs } from './npcs';
import { ARMS, armPoint } from './layout';

/**
 * Quêtes données par les habitants : parlez à un PNJ marqué ❗, il propose une mission (livraison, objets à retrouver,
 * lieux à visiter, événements à vivre…). Le suivi est affiché à droite, le journal s'ouvre avec J, et la progression
 * est sauvegardée dans le navigateur.
 */

export type Step =
  /** parler à un habitant */
  | { kind: 'talk'; npc: string; text: string; line?: string }
  /** visiter un lieu (identifiant de `game.visit`) — compte aussi s'il a déjà été visité */
  | { kind: 'visit'; place: string; text: string }
  /**
   * vivre un événement du jeu `count` fois (`distinct` : valeurs différentes ; `prefix` : filtre sur l'argument).
   * Sur la carte : `at` (repère de `ctx.landmarks`, ou `door:<début de clé>` pour des portes), sinon le repère du même
   * nom que l'événement, sinon les portes dont la clé commence par `prefix`.
   */
  | { kind: 'event'; event: string; text: string; count?: number; distinct?: boolean; prefix?: string; at?: string }
  /** ramasser des objets posés dans le village */
  | { kind: 'items'; icon: string; spots: [number, number][]; text: string };

/** Repère d'une quête sur la carte : quête à prendre, objectif de l'étape en cours, retour au donneur. */
export interface QuestPin {
  x: number;
  z: number;
  kind: 'start' | 'do' | 'end';
  icon: string;
  /** titre de la quête */
  title: string;
  /** où aller (habitant, lieu…) */
  label: string;
}

/** couleur du contour des repères de quête (carte et minimap) */
export const PIN_COLORS: Record<QuestPin['kind'], string> = { start: '#ffd23f', do: '#4cc9f0', end: '#3ddc84' };

export interface QuestDef {
  id: string;
  giver: string;
  icon: string;
  title: string;
  desc: string;
  offer: string;
  thanks: string;
  /** rappel donné par le PNJ quand la quête est en cours (sinon : l'objectif de l'étape) */
  remind?: string;
  steps: Step[];
  /** retour au donneur (par défaut) ; `false` : la quête se termine dès la dernière étape */
  returnToGiver?: boolean;
  coins: number;
  fireworks?: boolean;
  after?: string;
  /** appelé à l'acceptation, et quand on redemande au donneur alors que l'événement attendu n'est plus en cours */
  start?: (ctx: Ctx) => void;
}

const sidewalk = (arm: number, s: number, side: 1 | -1): [number, number] => {
  const p = armPoint(ARMS[arm], s, side * 6.7);
  return [p.x, p.z];
};

export const QUESTS: QuestDef[] = [
  {
    id: 'croissants', giver: 'Jean-Pierre', icon: '🥐', title: 'Croissants chauds', coins: 2,
    desc: 'Livrer une corbeille de croissants au café.',
    offer: 'Colette du café attend sa livraison de croissants, mais je ne peux pas quitter mon four. Vous voulez bien lui porter cette corbeille ? (Quête acceptée)',
    steps: [{ kind: 'talk', npc: 'Colette', text: 'Portez la corbeille à Colette (café)', line: 'Des croissants tout chauds ! Dites à Jean-Pierre que je lui dois un café.' }],
    thanks: 'Elle a dit ça ? Haha ! Tenez, pour la peine, voilà de quoi vous offrir un bon café.',
  },
  {
    id: 'ordonnance', giver: 'Dr Pasteur', icon: '💊', title: 'L\'ordonnance oubliée', coins: 2,
    desc: 'Rapporter une ordonnance de la pharmacie à l\'hôpital.',
    offer: 'J\'ai oublié une ordonnance à la pharmacie du village… Le Dr Fabre vous la remettra, sur l\'avenue sud. Vous me la rapportez ? (Quête acceptée)',
    steps: [{ kind: 'talk', npc: 'Dr Fabre', text: 'Récupérez l\'ordonnance chez le Dr Fabre (pharmacie)', line: 'Ah, l\'ordonnance du Dr Pasteur ! Tenez, et dites-lui de bien se couvrir.' }],
    thanks: 'Parfait, voilà qui sauve ma matinée. Merci, vous avez la médaille du bon voisin !',
  },
  {
    id: 'bouquet', giver: 'Violette', icon: '💐', title: 'Un bouquet pour le maire', coins: 2,
    desc: 'Offrir un bouquet au maire.',
    offer: 'Le maire adore mes tulipes mais n\'a jamais le temps de passer. Portez-lui ce bouquet, sur la place du marché ! (Quête acceptée)',
    steps: [{ kind: 'talk', npc: 'Monsieur le Maire', text: 'Offrez le bouquet au maire (place du marché)', line: 'Des tulipes ! Quelle délicate attention. Remerciez Violette de ma part.' }],
    thanks: 'Il a aimé ? Oh, quelle joie ! Voici pour votre peine.',
  },
  {
    id: 'gertrude', giver: 'Pr Lumen', icon: '🪐', title: 'Rendez-vous avec Gertrude', coins: 3,
    desc: 'Observer la planète aux anneaux au télescope, la nuit.',
    offer: 'Gertrude, ma planète, est visible dès la nuit tombée. Regardez-la dans le télescope de la terrasse et centrez-la bien dans l\'oculaire ! (Quête acceptée)',
    remind: 'Attendez la nuit (l\'horloge est en haut à gauche), puis regardez au télescope de la terrasse.',
    steps: [{ kind: 'event', event: 'planet', text: 'Observez la planète aux anneaux au télescope (de nuit)' }],
    thanks: 'Magnifique, n\'est-ce pas ? Vous avez l\'œil d\'un astronome !',
  },
  {
    id: 'cahiers', giver: 'Mme Lemaître', icon: '📓', title: 'Les cahiers perdus', coins: 2,
    desc: 'Retrouver trois cahiers perdus dans le village.',
    offer: 'Mes élèves ont perdu trois cahiers de devoirs en rentrant à la maison… Ils doivent traîner sur les trottoirs des avenues. Pouvez-vous les retrouver ? (Quête acceptée)',
    steps: [{ kind: 'items', icon: '📓', text: 'Retrouvez les cahiers perdus sur les trottoirs', spots: [sidewalk(3, 62, -1), sidewalk(0, 100, 1), sidewalk(1, 140, -1)] }],
    thanks: 'Les voilà ! Les enfants vont être soulagés. Merci beaucoup !',
  },
  {
    id: 'oeufs', giver: 'Gérard', icon: '🥚', title: 'Les œufs de la ferme', coins: 2,
    desc: 'Retrouver les œufs pondus hors du poulailler.',
    offer: 'Mes poules pondent n\'importe où, ces temps-ci ! Quatre œufs sont perdus dans les champs de la ferme. Vous me les rapportez ? (Quête acceptée)',
    steps: [{ kind: 'items', icon: '🥚', text: 'Ramassez les œufs dans la ferme', spots: [[48, 44], [118, 36], [96, 98], [60, 84]] }],
    thanks: 'Quatre œufs intacts ! Vous avez la main sûre. Tenez, c\'est pour vous.',
  },
  {
    id: 'minou', giver: 'Mamie Odette', icon: '🐈', title: 'Où est Minou ?', coins: 3,
    desc: 'Retrouver le chat de Mamie Odette.',
    offer: 'Mon petit Minou a disparu ce matin ! Il aime les endroits tranquilles, près du camping, je crois… Vous voulez bien le chercher ? (Quête acceptée)',
    steps: [{ kind: 'items', icon: '🐈', text: 'Retrouvez Minou, près du camping', spots: [[-62, 92]] }],
    thanks: 'Minou ! Mon petit Minou ! Oh merci, merci, merci !',
  },
  {
    id: 'voleur', giver: 'Brigadier Lebrun', icon: '🦹', title: 'Au voleur !', coins: 3,
    desc: 'Rattraper un voleur de sacs qui s\'enfuit à travers le village.',
    offer: 'Un voleur de sacs vient de passer ! Il court vite, mais pas aussi vite que vous en sprintant (Maj). Attrapez-le en le touchant ! (Quête acceptée)',
    remind: 'Il court toujours ! Regardez la minimap : il y a un point rouge.',
    steps: [{ kind: 'event', event: 'thief:caught', text: 'Rattrapez le voleur de sacs (point rouge sur la minimap)' }],
    thanks: 'Excellent travail ! Le village est plus sûr grâce à vous.',
    start: (ctx) => ctx.randomEvents?.trigger('thief'),
  },
  {
    id: 'pompier', giver: 'Capitaine Brûlot', icon: '🚒', title: 'Au feu !', coins: 4,
    desc: 'Éteindre un début d\'incendie à coups de boules de neige.',
    offer: 'Alerte : un départ de feu ! Je n\'ai pas d\'eau sous la main… mais vous avez des boules de neige ! Visez les flammes (clic). (Quête acceptée)',
    remind: 'Les flammes sont encore là ! Visez-les avec des boules de neige.',
    steps: [{ kind: 'event', event: 'fire:out', text: 'Éteignez les flammes avec des boules de neige (clic)' }],
    thanks: 'Bravo ! Vous méritez le casque de pompier honoraire !',
    start: (ctx) => ctx.randomEvents?.trigger('fire'),
  },
  {
    id: 'tour', giver: 'Hélène', icon: '🗺️', title: 'Guide touristique', coins: 3,
    desc: 'Visiter trois attractions pour la brochure de l\'hôtel.',
    offer: 'Je prépare la brochure touristique de l\'hôtel : il me faut des avis sur le cinéma, la cathédrale et la grande roue. Allez voir ! (Quête acceptée)',
    steps: [
      { kind: 'visit', place: 'cinema', text: 'Visitez le cinéma' },
      { kind: 'visit', place: 'cathedral', text: 'Visitez la cathédrale' },
      { kind: 'visit', place: 'ferris', text: 'Montez dans la grande roue' },
    ],
    thanks: 'Super ! Je vais écrire que tout est « incontournable ». Merci !',
  },
  {
    id: 'courses', giver: 'Mamadou', icon: '🛒', title: 'Le tour des commerçants', coins: 2,
    desc: 'Entrer dans trois boutiques différentes.',
    offer: 'Les commerçants se plaignent de ne plus voir personne ! Entrez dans trois boutiques pour leur dire bonjour, ça leur fera plaisir. (Quête acceptée)',
    steps: [{ kind: 'event', event: 'enter', prefix: 'shop:', count: 3, distinct: true, text: 'Entrez dans 3 boutiques différentes' }],
    thanks: 'Merci d\'avoir fait vivre le quartier ! Voici une pièce pour la route.',
  },
  {
    id: 'musee', giver: 'Mme Monet', icon: '🖼️', title: 'Visite privée', coins: 2,
    desc: 'Découvrir l\'intérieur du musée.',
    offer: 'Personne ne regarde plus mes tableaux ! Entrez dans le musée et admirez-les : ils ont tant à dire. (Quête acceptée)',
    steps: [{ kind: 'event', event: 'enter', prefix: 'civic:museum', text: 'Entrez dans le musée (ouvert jour et nuit)' }],
    thanks: 'Vous voyez ? « Rond-point sous la neige » est un chef-d\'œuvre. Merci de votre visite.',
  },
  {
    id: 'jam', giver: 'Miles', icon: '🎷', title: 'Jam session', coins: 2,
    desc: 'Jouer de la musique sur un piano.',
    offer: 'Il me faut un pianiste pour ma prochaine jam ! Allez vous faire la main sur un piano : chez un habitant, ou sur la scène de la salle de concert. (Quête acceptée)',
    steps: [{ kind: 'event', event: 'piano', text: 'Jouez du piano (maison d\'un pianiste ou salle de concert)', at: 'door:civic:concert' }],
    thanks: 'Ça swingue ! Vous avez le rythme dans la peau.',
  },
  {
    id: 'epargne', giver: 'Bernadette', icon: '✉️', title: 'Chasse aux pièces', coins: 3,
    desc: 'Trouver cinq pièces dorées.',
    offer: 'Le timbre coûte une pièce et je n\'en ai plus ! Trouvez-en cinq dans le village pour financer le courrier de Noël. (Quête acceptée)',
    steps: [{ kind: 'event', event: 'coin', count: 5, text: 'Trouvez 5 pièces dorées dans le village' }],
    thanks: 'Cinq pièces ! Vous avez de bons yeux. Le courrier de Noël est sauvé.',
  },
  {
    id: 'souvenir', giver: 'Fernand', icon: '📸', title: 'Souvenir de fête foraine', coins: 1,
    desc: 'Prendre une photo.',
    offer: 'Personne n\'a jamais pris mon manège en photo ! Sortez votre appareil (touche P) et immortalisez le village. (Quête acceptée)',
    steps: [{ kind: 'event', event: 'photo', text: 'Prenez une photo (touche P)' }],
    thanks: 'Superbe ! Je l\'accrocherai à côté des tickets.',
  },
  {
    id: 'voeu', giver: 'Roland', icon: '⛲', title: 'Le vœu du pêcheur', coins: 2,
    desc: 'Faire un vœu à la fontaine.',
    offer: 'Les poissons ne mordent plus… On dit que la fontaine du rond-point exauce les vœux. Faites-en un pour moi, voulez-vous ? (Quête acceptée)',
    steps: [{ kind: 'event', event: 'wish', text: 'Faites un vœu à la fontaine du rond-point (1 pièce)' }],
    thanks: 'Je sens déjà que ça mord ! Merci, vous êtes un ami.',
  },
  {
    id: 'cloches', giver: 'Père Antoine', icon: '🔔', title: 'Les cloches de midi', coins: 2,
    desc: 'Faire sonner la cloche de l\'église.',
    offer: 'Mon sacristain est malade et la cloche n\'a pas sonné ce matin. Pourriez-vous tirer la corde, devant l\'église de la place ? (Quête acceptée)',
    steps: [{ kind: 'event', event: 'bell', text: 'Sonnez la cloche de l\'église (place du marché)' }],
    thanks: 'Quel beau son ! Les pigeons s\'en souviendront. Que le ciel vous bénisse.',
  },
  {
    id: 'crepes', giver: 'Odile', icon: '🥞', title: 'Crêpes pour le marché', coins: 2,
    desc: 'Livrer des crêpes à un marchand.',
    offer: 'Hakim, au marché, n\'a rien mangé de la journée. Portez-lui ces crêpes tant qu\'elles sont chaudes ! (Quête acceptée)',
    steps: [{ kind: 'talk', npc: 'Hakim', text: 'Livrez les crêpes à Hakim (marché)', line: 'Des crêpes ! Je meurs de faim. Dites à Odile qu\'elle est un ange.' }],
    thanks: 'Il les a adorées ? Mon plus beau compliment ! Tenez.',
  },
  {
    id: 'train', giver: 'Raymond', icon: '🚂', title: 'Le train de la gare', coins: 2, after: 'tour',
    desc: 'Monter à bord du train.',
    offer: 'Notre train n\'a jamais de passagers le mardi… Montez à bord pour la photo du chef de gare ! (Quête acceptée)',
    steps: [{ kind: 'event', event: 'train', text: 'Montez à bord du train (gare)' }],
    thanks: 'Un passager ! Je vais le noter sur le registre.',
  },
];

const BY_ID = new Map(QUESTS.map((q) => [q.id, q]));

// Les récompenses viennent de la table partagée avec le serveur (lui seul verse les pièces, une fois par quête et par joueur).
for (const q of QUESTS) {
  const official = QUEST_REWARDS[q.id];
  if (official === undefined) console.warn(`[quêtes] « ${q.id} » n'est pas dans QUEST_REWARDS : sa récompense ne sera pas versée en ligne`);
  else q.coins = official;
}

interface State {
  id: string;
  step: number;
  count: number;
  seen: string[];
  taken: number[];
}

const SAVE_KEY = 'village-quests-v1';

const emojiCache = new Map<string, T.CanvasTexture>();
const emojiTexture = (icon: string) => {
  let t = emojiCache.get(icon);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 64, 72);
    t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    emojiCache.set(icon, t);
  }
  return t;
};

const makeSprite = (icon: string, size: number, depthTest = true) => {
  const s = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(icon), transparent: true, depthTest, fog: false }));
  s.scale.setScalar(size);
  return s;
};

export class Quests {
  private active: State[] = [];
  private done = new Set<string>();
  private journal = false;
  private markers = new Map<NpcRef, { sprite: T.Sprite; icon: string }>();
  private items = new Map<string, { sprite: T.Sprite; base: T.Vector3; taken: boolean }>();
  private time = 0;

  constructor(private ctx: Ctx, private npcs: Npcs) {
    this.load();
    ctx.hud.onJournalClose = () => this.toggleJournal();
    // événements du jeu qui font avancer les quêtes
    const events = new Set<string>(['visit']);
    for (const q of QUESTS) for (const s of q.steps) if (s.kind === 'event') events.add(s.event);
    for (const ev of events) ctx.game.on(ev, (arg) => this.onEvent(ev, arg));
    ctx.updaters.push((dt, t) => this.update(dt, t));
    ctx.minimapSources.push(() => this.minimapDots());
    this.refresh();
    // quêtes sauvegardées : on repose les objets de l'étape en cours
    for (const st of this.active) this.enterStep(st, true);
  }

  // ---------- état ----------
  private steps(def: QuestDef): Step[] {
    if (def.returnToGiver === false) return def.steps;
    return [...def.steps, { kind: 'talk', npc: def.giver, text: `Retournez voir ${def.giver}` }];
  }

  private current(st: State) {
    const def = BY_ID.get(st.id)!;
    return { def, steps: this.steps(def), step: this.steps(def)[st.step] };
  }

  private available(def: QuestDef) {
    return !this.done.has(def.id) && !this.active.some((s) => s.id === def.id) && (!def.after || this.done.has(def.after));
  }

  // ---------- dialogue ----------
  /** Appelé quand le joueur parle à `name` ; renvoie la réplique à afficher (ou null : dialogue habituel). */
  onTalk(name: string): string | null {
    // 1. une étape « parler à » se termine
    for (const st of [...this.active]) {
      const { def, steps, step } = this.current(st);
      if (step.kind !== 'talk' || step.npc !== name) continue;
      const last = st.step === steps.length - 1;
      if (last) return this.finish(st, def);
      this.advance(st);
      return step.line ?? 'Merci !';
    }
    // 2. nouvelle quête
    const def = QUESTS.find((q) => q.giver === name && this.available(q));
    if (def) return this.accept(def);
    // 3. rappel
    for (const st of this.active) {
      const { def: d, step } = this.current(st);
      if (d.giver !== name) continue;
      if (d.start && step.kind === 'event' && this.ctx.randomEvents && !this.ctx.randomEvents.running(step.event.split(':')[0])) d.start(this.ctx);
      return d.remind ?? `Je compte sur vous : ${this.stepText(st)}.`;
    }
    return null;
  }

  private accept(def: QuestDef): string {
    const st: State = { id: def.id, step: 0, count: 0, seen: [], taken: [] };
    this.active.push(st);
    this.ctx.hud.toast(`📜 Nouvelle quête : ${def.title}`, 3500);
    this.ctx.sfx.melody([523, 659, 784, 1047], 0.12);
    this.enterStep(st);
    def.start?.(this.ctx);
    this.changed();
    return def.offer;
  }

  private finish(st: State, def: QuestDef): string {
    this.active = this.active.filter((s) => s !== st);
    this.done.add(def.id);
    this.clearItems(st.id);
    const ctx = this.ctx;
    ctx.game.giveCoins(def.coins, `quest:${def.id}`);
    ctx.hud.toast(`🏆 Quête terminée : ${def.title} (+${def.coins} 🪙)`, 4500);
    ctx.sfx.melody([523, 659, 784, 1047, 784, 1047, 1319], 0.13);
    ctx.effects.sparkleBurst(ctx.player.pos.clone().addScaledVector(ctx.player.forward(), 1.6).setY(1.5), 0xffd23f, 30);
    if (def.fireworks) ctx.game.startFireworks(14);
    ctx.game.emit('quest:done', def.id);
    this.changed();
    return `${def.thanks}  🪙 +${def.coins}`;
  }

  // ---------- progression ----------
  private advance(st: State) {
    const { def, steps, step } = this.current(st);
    this.ctx.sfx.ding();
    this.clearItems(st.id);
    st.step++;
    st.count = 0;
    st.seen = [];
    st.taken = [];
    const next = steps[st.step];
    this.ctx.hud.toast(`✔ ${step.text}${next ? `  ·  Suite : ${next.text}` : ''}`, 4200);
    void def;
    this.enterStep(st);
    this.changed();
  }

  /** met en place l'étape courante (objets à ramasser…) ; saute les visites déjà faites */
  private enterStep(st: State, restoring = false) {
    const { step } = this.current(st);
    if (!step) return;
    if (step.kind === 'visit' && this.ctx.game.visited.has(step.place)) {
      if (!restoring) this.advance(st);
      else { st.step++; this.enterStep(st, true); }
      return;
    }
    if (step.kind === 'items') {
      step.spots.forEach(([x, z], i) => {
        if (st.taken.includes(i)) return;
        const p = { x, z };
        this.ctx.colliders.resolve(p, 0.8, 0);
        const sprite = makeSprite(step.icon, 1.1);
        const base = new T.Vector3(p.x, 0.9, p.z);
        sprite.position.copy(base);
        this.ctx.scene.add(sprite);
        this.items.set(`${st.id}:${i}`, { sprite, base, taken: false });
      });
    }
  }

  private clearItems(id: string) {
    for (const [key, it] of this.items) {
      if (!key.startsWith(`${id}:`)) continue;
      it.sprite.removeFromParent();
      this.items.delete(key);
    }
  }

  private onEvent(ev: string, arg?: unknown) {
    for (const st of [...this.active]) {
      const { step } = this.current(st);
      if (!step) continue;
      if (step.kind === 'visit' && ev === 'visit' && arg === step.place) {
        this.advance(st);
      } else if (step.kind === 'event' && step.event === ev) {
        if (step.prefix && !(typeof arg === 'string' && arg.startsWith(step.prefix))) continue;
        if (step.distinct) {
          const key = String(arg);
          if (st.seen.includes(key)) continue;
          st.seen.push(key);
        }
        st.count++;
        const need = step.count ?? 1;
        if (st.count >= need) this.advance(st);
        else {
          this.ctx.hud.toast(`📜 ${BY_ID.get(st.id)!.title} : ${st.count}/${need}`, 2200);
          this.changed();
        }
      }
    }
  }

  private stepText(st: State) {
    const { step } = this.current(st);
    if (!step) return '';
    let text = step.text;
    if (step.kind === 'event' && (step.count ?? 1) > 1) text += ` (${st.count}/${step.count})`;
    if (step.kind === 'items') text += ` (${st.taken.length}/${step.spots.length})`;
    return text;
  }

  // ---------- affichage ----------
  private view(def: QuestDef, st?: State): QuestView {
    const steps = this.steps(def);
    return {
      icon: def.icon, title: def.title, desc: def.desc, reward: `${def.coins} 🪙`, done: !st,
      steps: steps.map((s, i) => ({
        text: st && i === st.step ? this.stepText(st) : s.text,
        done: !st || i < st.step,
        current: !!st && i === st.step,
      })),
    };
  }

  private changed() {
    this.save();
    this.refresh();
    this.ctx.progress?.changed();
  }

  private refresh() {
    const hud = this.ctx.hud;
    hud.setTracker(this.active.map((st) => this.view(BY_ID.get(st.id)!, st)));
    if (this.journal) this.renderJournal();
    this.updateMarkers();
  }

  toggleJournal() {
    this.journal = !this.journal;
    this.renderJournal();
  }

  private renderJournal() {
    const hud = this.ctx.hud;
    const active = this.active.map((st) => this.view(BY_ID.get(st.id)!, st));
    const done = QUESTS.filter((q) => this.done.has(q.id)).map((q) => this.view(q));
    const available = QUESTS.filter((q) => this.available(q)).map((q) => `${q.icon} ${q.giver}`);
    hud.setJournal(this.journal, active, done, available);
  }

  // ---------- repères au-dessus des habitants ----------
  private markerFor(name: string): string | null {
    // ❓ : il attend qu'on revienne ; 💬 : il faut lui parler ; ❗ : il propose une quête
    for (const st of this.active) {
      const { def, step } = this.current(st);
      if (step?.kind === 'talk' && step.npc === name) return def.giver === name ? '❓' : '💬';
    }
    if (QUESTS.some((q) => q.giver === name && this.available(q))) return '❗';
    return null;
  }

  private updateMarkers() {
    const names = new Set<string>();
    for (const q of QUESTS) names.add(q.giver);
    for (const q of QUESTS) for (const s of q.steps) if (s.kind === 'talk') names.add(s.npc);
    for (const name of names) {
      const icon = this.markerFor(name);
      for (const ref of this.npcs.find(name)) {
        const cur = this.markers.get(ref);
        if (cur && cur.icon === icon) continue;
        if (cur) {
          cur.sprite.removeFromParent();
          this.markers.delete(ref);
        }
        if (!icon) continue;
        const sprite = makeSprite(icon, 0.85, false);
        sprite.position.set(0, 2.45, 0);
        sprite.renderOrder = 8;
        ref.root.add(sprite);
        this.markers.set(ref, { sprite, icon });
      }
    }
  }

  /** habitants dehors portant ce nom (les intérieurs sont loin, au-delà de x = 1000) */
  private outside(name: string) {
    return this.npcs.find(name).filter((r) => r.pos.x < 1000);
  }

  /** Où aller pour l'étape en cours d'une quête. */
  private targets(st: State): { x: number; z: number; label: string }[] {
    const { def, step } = this.current(st);
    if (!step) return [];
    if (step.kind === 'talk') return this.outside(step.npc).map((r) => ({ x: r.pos.x, z: r.pos.z, label: step.npc }));
    if (step.kind === 'items') {
      const out: { x: number; z: number; label: string }[] = [];
      for (const [key, it] of this.items) if (key.startsWith(`${st.id}:`) && !it.taken) out.push({ x: it.base.x, z: it.base.z, label: def.title });
      return out;
    }
    const key = step.kind === 'visit' ? step.place : step.at ?? (this.ctx.landmarks.has(step.event) ? step.event : step.prefix ? `door:${step.prefix}` : step.event);
    if (key.startsWith('door:')) {
      // portes (boutiques, musée…) : les plus proches parmi celles qui restent à faire
      const prefix = key.slice(5);
      const need = step.kind === 'event' ? Math.max(1, (step.count ?? 1) - st.count) : 1;
      const p = this.ctx.player.pos;
      const seen = new Set<string>();
      return (this.ctx.interiors?.doorsWith(prefix) ?? [])
        .filter((d) => !(step.kind === 'event' && st.seen.includes(d.key)) && !seen.has(d.key) && !!seen.add(d.key))
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
        .slice(0, Math.min(need, 3))
        .map((d) => ({ x: d.x, z: d.z, label: d.title || def.title }));
    }
    const at = this.ctx.landmarks.get(key);
    return at ? [{ x: at.x, z: at.z, label: step.text }] : [];
  }

  /**
   * Repères des quêtes pour la carte et la minimap : ❗ chez les habitants qui proposent une quête, l'icône de la
   * quête là où se fait l'étape en cours, ❓ chez le donneur quand il ne reste qu'à revenir le voir.
   */
  mapPins(): QuestPin[] {
    const out: QuestPin[] = [];
    for (const st of this.active) {
      const { def, steps } = this.current(st);
      const end = st.step === steps.length - 1 && steps[st.step]?.kind === 'talk' && def.returnToGiver !== false;
      for (const t of this.targets(st)) out.push({ ...t, kind: end ? 'end' : 'do', icon: end ? '❓' : def.icon, title: def.title });
    }
    const givers = new Set<string>();
    for (const q of QUESTS) {
      if (!this.available(q) || givers.has(q.giver)) continue;
      givers.add(q.giver);
      for (const r of this.outside(q.giver)) out.push({ x: r.pos.x, z: r.pos.z, kind: 'start', icon: '❗', title: q.title, label: q.giver });
    }
    return out;
  }

  private minimapDots(): MinimapDot[] {
    return this.mapPins().map((p) => ({
      x: p.x, z: p.z, color: PIN_COLORS[p.kind], size: 4, icon: p.icon,
      // sur la carte, le nom de l'habitant pour une quête à prendre, sinon le titre de la quête (l'icône dit laquelle)
      label: p.kind === 'start' ? p.label : p.title,
      ...(p.kind === 'start' ? { minor: true } : {}),
    }));
  }

  // ---------- boucle ----------
  private update(dt: number, t: number) {
    this.time = t;
    void dt;
    const p = this.ctx.player.pos;
    for (const m of this.markers.values()) m.sprite.position.y = 2.45 + Math.sin(t * 3) * 0.07;
    for (const [key, it] of this.items) {
      if (it.taken) continue;
      it.sprite.position.y = it.base.y + Math.sin(t * 2.4 + it.base.x) * 0.12;
      const dx = it.base.x - p.x, dz = it.base.z - p.z;
      if (dx * dx + dz * dz < 1.9 * 1.9 && Math.abs(p.y - (it.base.y - 0.9)) < 2.5) this.pick(key, it);
    }
  }

  private pick(key: string, it: { sprite: T.Sprite; base: T.Vector3; taken: boolean }) {
    const [id, idx] = key.split(':');
    const st = this.active.find((s) => s.id === id);
    if (!st) return;
    it.taken = true;
    it.sprite.visible = false;
    st.taken.push(Number(idx));
    const ctx = this.ctx;
    ctx.effects.sparkleBurst(it.base, 0xffd23f, 22);
    ctx.sfx.ding();
    const { step } = this.current(st);
    if (step.kind === 'items' && st.taken.length >= step.spots.length) this.advance(st);
    else {
      if (step.kind === 'items') ctx.hud.toast(`${step.icon} Trouvé ! (${st.taken.length}/${step.spots.length})`, 2000);
      this.changed();
    }
    ctx.game.emit('item', id);
  }

  /**
   * En ligne, le serveur fait foi pour les quêtes terminées (autre appareil, navigateur vidé…) : elles sont
   * marquées comme faites ici aussi, et leur récompense ne sera pas versée une deuxième fois.
   */
  syncDone(ids: string[]) {
    let changed = false;
    for (const id of ids) {
      if (!BY_ID.has(id) || this.done.has(id)) continue;
      if (this.active.some((s) => s.id === id)) {
        this.active = this.active.filter((s) => s.id !== id);
        this.clearItems(id);
      }
      this.done.add(id);
      changed = true;
    }
    if (changed) this.changed();
  }

  /** Quêtes en cours, pour la sauvegarde du serveur (voir `ProgressSync`). */
  export(): QuestProgress[] {
    return this.active.map((st) => ({ id: st.id, step: st.step, count: st.count, seen: [...st.seen], taken: [...st.taken] }));
  }

  /**
   * Ajoute les quêtes en cours du serveur (acceptées sur un autre appareil) aux nôtres ; une quête présente des deux
   * côtés garde son état le plus avancé. Mêmes règles de validité que le chargement local.
   */
  mergeActive(list: QuestProgress[]) {
    const merged = mergeQuests(this.export(), list, [...this.done]);
    const next: State[] = [];
    for (const st of merged) {
      const def = BY_ID.get(st.id);
      if (!def || st.step >= this.steps(def).length) continue;
      next.push({ id: st.id, step: st.step, count: st.count, seen: [...st.seen], taken: [...st.taken] });
    }
    if (JSON.stringify(next) === JSON.stringify(this.active)) return;
    for (const st of this.active) this.clearItems(st.id);
    this.active = next;
    for (const st of this.active) this.enterStep(st, true);
    this.save();
    this.refresh();
  }

  // ---------- sauvegarde ----------
  private save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ done: [...this.done], active: this.active }));
    } catch { /* stockage indisponible : on joue sans sauvegarde */ }
  }

  private load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as { done?: string[]; active?: State[] };
      for (const id of data.done ?? []) if (BY_ID.has(id)) this.done.add(id);
      for (const st of data.active ?? []) {
        const def = BY_ID.get(st.id);
        if (def && !this.done.has(st.id) && st.step < this.steps(def).length) this.active.push({ id: st.id, step: st.step, count: st.count ?? 0, seen: st.seen ?? [], taken: st.taken ?? [] });
      }
    } catch { /* sauvegarde illisible : on repart de zéro */ }
  }

  /** utilitaire de débogage : liste les quêtes et leur état */
  debug() {
    return { active: this.active, done: [...this.done], time: this.time };
  }
}
