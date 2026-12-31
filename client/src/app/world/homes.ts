import * as T from 'three';
import {
  ITEMS,
  FURNITURE_GROUPS,
  PLOT_COUNT,
  checkPlacement,
  countItem,
  footprint,
  furnitureDef,
  homeKind,
  wallHeightRange,
  wallSpan,
  plotKind,
  type ClientMessage,
  type FurnitureGroup,
  type HomeKind,
  type HomeError,
  type HomeResultMessage,
  type HomeView,
  type ItemStack,
  type MailInfo,
  type PlaceError,
} from '@rivecourt/shared';
import type { Input } from '../core/input';
import { Pointer } from '../core/pointer';
import { HomeUi, type DecorState } from '../ui/home-ui';
import type { MenuRow } from '../ui/online';
import type { Ctx } from './context';
import { makeFurniture } from './furniture-models';
import { HomePets } from './pets';
import type { FloorKind, RoomKit } from './interiors';
import { clamp } from '../core/rng';
import { box, cyl, mat, signTexture } from './kit';

/** Ce dont les maisons ont besoin du mode en ligne. */
export interface HomeHost {
  send(msg: ClientMessage): void;
  online(): boolean;
  /** poches et garde-meuble réunis : tout ce qui peut être posé */
  inventory(): ItemStack[];
  menu(build: () => { title: string; hint?: string; rows: MenuRow[] }): void;
}

const ERROR_TEXT: Partial<Record<HomeError, string>> = {
  taken: 'Cette maison est déjà habitée.',
  'has-home': 'Vous avez déjà un logement : quittez-le ou déménagez.',
  'no-home': 'Il faut d’abord une maison.',
  locked: '🔒 Cette maison est fermée aux visiteurs.',
  full: '🎒 Vos poches sont pleines.',
  limit: 'Limite atteinte (meubles ou boîte aux lettres pleine).',
  'not-owner': 'Réservé au propriétaire.',
  missing: 'Il vous manque l’objet ou les ingrédients.',
  cooldown: '⏳ Doucement : une lettre toutes les 30 secondes.',
  bounds: 'Le meuble sortirait de la pièce.',
  door: 'Laissez la porte dégagée.',
  overlap: 'Il y a déjà un meuble ici.',
  wall: 'Cet objet se pose contre un mur : visez un mur.',
  height: 'Cette hauteur sort de la pièce.',
  invalid: 'Demande invalide.',
  unknown: 'Introuvable.',
};

const FLOOR_Y = 0;

/** Décor de la pièce vide selon le type de logement. */
export const ROOM_LOOK: Record<HomeKind, { floor: FloorKind; wall: number; accent: number }> = {
  maison: { floor: 'wood', wall: 0xf1e6d2, accent: 0xb08968 },
  appartement: { floor: 'lino', wall: 0xeef1f4, accent: 0x8d99ae },
  loft: { floor: 'concrete', wall: 0xd9cfc4, accent: 0x3d3d3d },
  villa: { floor: 'tile', wall: 0xfbf6ec, accent: 0xc9a66b },
  chateau: { floor: 'marble', wall: 0xf3ead7, accent: 0xb8860b },
};

/** Nom affiché d'un logement habité (« Villa de Léa »). */
export const homeTitle = (plot: number, owner: string) => `${homeKind(plot).name} de ${owner}`;

/**
 * Maisons des joueurs : écriteaux et boîtes aux lettres devant les maisons du village, pièce personnalisable à l'intérieur
 * (meubles, animaux, réglages d'accès), éditeur de décoration. Le serveur fait foi pour tout ce qui est stocké ou échangé.
 */
export class HomeSystem {
  readonly ui = new HomeUi();
  /** vrai pendant la décoration : la souris pose des meubles (le lancer de boules de neige est désactivé) */
  decorating = false;
  myPlot: number | null = null;

  private summaries = new Map<number, string>();
  private views = new Map<number, HomeView>();
  private mails: MailInfo[] = [];
  private kits = new Map<number, RoomKit>();
  private roots = new Map<number, T.Group>();
  private colliders = new Map<number, { enabled?: boolean }[]>();
  private pets = new Map<number, HomePets>();
  private seats = new Map<number, { pos: T.Vector3 }[]>();
  private exteriors = new Map<number, { plate: T.Mesh; sign: T.Group; mailbox: T.Group }>();
  private pending?: { plot: number; go: () => void; timer: ReturnType<typeof setTimeout> };
  private currentPlot: number | null = null;
  private mailboxOpen = false;
  private mailInitial = true;

  // décoration
  private selected: string | null = null;
  private rot = 0;
  private pickup = false;
  /** mode « déplacer » : on vise un meuble posé pour le saisir */
  private moveMode = false;
  /** meuble tenu en main : il suit le regard jusqu'à sa nouvelle place */
  private holding: { uid: number; id: string } | null = null;
  /** hauteur de pose de l'élément mural en cours de visée (dm, décalage par rapport à sa hauteur d'origine) */
  private wallY = 0;
  private ghost = new T.Group();
  private ghostModel?: T.Group;
  private ghostKey = '';
  private footprintPlane: T.Mesh;
  private raycaster = new T.Raycaster();
  private status = '';
  /** rayon affiché dans la liste de décoration */
  private decorGroup: FurnitureGroup | 'all' = 'all';

  constructor(
    private ctx: Ctx,
    private host: HomeHost,
    private input: Input,
  ) {
    const interiors = ctx.interiors!;
    // pièces des maisons (construites à la première visite)
    for (let plot = 0; plot < PLOT_COUNT; plot++) {
      const kind = homeKind(plot), look = ROOM_LOOK[plotKind(plot)];
      interiors.register({
        key: `home:${plot}`,
        title: kind.name,
        icon: kind.icon,
        w: kind.w,
        d: kind.d,
        h: kind.h,
        ...look,
        build: (k) => this.buildRoom(k, plot),
      });
    }
    interiors.homeHook = {
      roomKey: (plot, base) => (this.host.online() && this.summaries.has(plot) ? `home:${plot}` : base),
      label: (plot, base) => {
        const owner = this.summaries.get(plot);
        return owner && this.host.online() ? (plot === this.myPlot ? 'Rentrer chez soi' : `Entrer chez ${owner}`) : base;
      },
      gate: (plot, go) => this.gate(plot, go),
    };
    this.buildExteriors();

    ctx.game.on('enter', () => this.onEnter());
    ctx.game.on('exit', () => this.onExit());
    ctx.updaters.push((dt) => this.update(dt));
    window.addEventListener('keydown', (e) => {
      if (e.repeat || this.typing(e.target)) return;
      if (e.code === 'KeyF') this.toggleDecor();
      else if (e.key === 'Escape' && this.decorating) {
        e.preventDefault();
        // la perte de la souris a déjà compté pour ce même appui
        if (performance.now() - this.lostEscAt < 600) return;
        this.keyEscAt = performance.now();
        this.escape();
      } else if ((e.code === 'Delete' || e.code === 'Backspace') && this.decorating) {
        // Suppr : mode « ranger » (le meuble visé retourne dans les poches) ; la souris est verrouillée, le bouton
        // du panneau n'est pas cliquable
        e.preventDefault();
        this.pickup = !this.pickup;
        this.moveMode = false;
        this.cancelHold();
        this.ghostKey = '';
        this.refreshDecorPanel();
      } else if (e.code === 'KeyR' && this.decorating) {
        this.rot = (this.rot + 1) % 4;
        this.ghostKey = '';
      } else if (this.decorating && e.code.startsWith('Arrow')) {
        // flèches : ←/→ objet précédent / suivant, ↑/↓ rayon précédent / suivant
        if (e.code === 'ArrowLeft') this.stepItem(-1);
        else if (e.code === 'ArrowRight') this.stepItem(1);
        else this.stepGroup(e.code === 'ArrowDown' ? 1 : -1);
      }
    });
    document.addEventListener('pointerlockchange', () => {
      // souris perdue pendant la décoration sans qu'un panneau ne la demande : c'est Échap (après le menu pause,
      // qui voit encore la décoration en cours et ne s'ouvre pas)
      if (document.pointerLockElement || !this.decorating || Pointer.busy) return;
      // la touche Échap peut arriver juste après (ou juste avant) : un seul appui, une seule action
      setTimeout(() => {
        if (performance.now() - this.keyEscAt < 700) return;
        this.lostEscAt = performance.now();
        this.escape();
      }, 250);
    });
    // molette : fait défiler les meubles à poser, comme ←/→ (Maj + molette : change de rayon)
    let wheelAcc = 0;
    let wheelAt = 0;
    ctx.renderer.domElement.addEventListener(
      'wheel',
      (e) => {
        if (!this.decorating || !this.input.looking) return;
        e.preventDefault();
        if (e.timeStamp - wheelAt > 400) wheelAcc = 0; // un nouveau geste repart de zéro
        wheelAt = e.timeStamp;
        wheelAcc += e.deltaY || e.deltaX;
        if (Math.abs(wheelAcc) < 40) return;
        const dir = wheelAcc > 0 ? 1 : -1;
        wheelAcc = 0;
        if (e.shiftKey) this.stepGroup(dir);
        else this.stepItem(dir);
      },
      { passive: false },
    );
    this.ui.onClose = () => {
      this.mailboxOpen = false;
    };

    // fantôme du meuble à poser : empreinte colorée (verte = possible, rouge = impossible) + modèle translucide
    this.footprintPlane = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0x4cd964, transparent: true, opacity: 0.4, depthWrite: false }));
    this.footprintPlane.rotation.x = -Math.PI / 2;
    this.ghost.add(this.footprintPlane);
    this.ghost.visible = false;
    ctx.scene.add(this.ghost);
  }

  private typing(t: EventTarget | null) {
    const el = t as HTMLElement | null;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  }

  // ---------- état reçu du serveur ----------

  setSummaries(list: { plot: number; owner: string }[], myPlot: number | null) {
    this.summaries = new Map(list.map((h) => [h.plot, h.owner]));
    this.myPlot = myPlot;
    this.refreshExteriors();
  }

  setMailbox(mails: MailInfo[]) {
    const grew = mails.length > this.mails.length;
    this.mails = mails;
    if (grew && !this.mailInitial) this.ctx.hud.toast('📬 Vous avez reçu une lettre !', 3500);
    this.mailInitial = false;
    if (this.mailboxOpen) this.openMailbox();
    this.refreshExteriors();
  }

  /** Contenu d'une maison (à l'entrée, puis à chaque changement). */
  setView(view: HomeView) {
    this.views.set(view.plot, view);
    this.renderFurniture(view.plot);
    if (this.pending?.plot === view.plot) {
      const { go, timer } = this.pending;
      clearTimeout(timer);
      this.pending = undefined;
      go();
    }
    if (this.decorating) this.refreshDecorPanel();
  }

  onResult(r: HomeResultMessage) {
    const hud = this.ctx.hud;
    if (r.op === 'evicted') {
      if (this.currentPlot === r.plot) {
        this.ctx.interiors?.exit();
        hud.toast('🏠 Le propriétaire a quitté cette maison.', 3200);
      }
      return;
    }
    if (!r.ok) {
      if (r.op === 'visit' && this.pending?.plot === r.plot) {
        clearTimeout(this.pending.timer);
        this.pending = undefined;
      }
      const text = r.error ? ERROR_TEXT[r.error] : undefined;
      if (text && !(r.op === 'place' && r.error === 'missing')) hud.toast(text, 2800);
      if (r.op === 'place' || r.op === 'moveFurniture') this.status = text ?? '';
      return;
    }
    if (r.op === 'moveFurniture') {
      // la pièce a souvent déjà été redessinée (nouvelle place) avant cette réponse, le meuble encore « en main »
      // donc caché : on le montre à sa nouvelle place
      if (this.holding) this.setPieceVisible(this.holding.uid, true);
      this.holding = null;
      this.ghost.visible = false;
      this.ghostKey = '';
      this.ctx.sfx.pop();
      this.ctx.hud.toast('✋ Meuble déplacé.', 1600);
      if (this.decorating) this.refreshDecorPanel();
      return;
    }
    if (r.op === 'claim') {
      this.myPlot = r.plot ?? null;
      hud.banner('🏠 Bienvenue chez vous !', 'Vos meubles sont dans vos poches (F pour décorer) · une lettre du maire vous attend dans la boîte aux lettres', 6000);
      this.ctx.sfx.melody([523, 659, 784, 1047], 0.13);
    } else if (r.op === 'release') {
      this.myPlot = null;
      hud.toast(r.stored
        ? `🏠 Vous avez quitté votre maison. Vos poches étant pleines, ${r.stored} meuble${r.stored > 1 ? 's sont' : ' est'} au garde-meuble : ${r.stored > 1 ? 'ils restent posables' : 'il reste posable'} en décoration.`
        : '🏠 Vous avez quitté votre maison. Vos meubles sont dans vos poches.', 5000);
    } else if (r.op === 'mail') hud.toast('✉️ Lettre glissée dans la boîte aux lettres.', 2500);
    this.refreshExteriors();
  }

  /** Les poches ont changé : la liste des meubles du mode décoration suit. */
  onInventory() {
    if (this.decorating) this.refreshDecorPanel();
  }

  // ---------- extérieur : écriteaux et boîtes aux lettres ----------

  private buildExteriors() {
    const ctx = this.ctx;
    for (const door of ctx.interiors!.doors) {
      const plot = door.plot;
      if (plot === undefined) continue;
      const out = door.out;
      const right = new T.Vector3(out.z, 0, -out.x);
      const yaw = Math.atan2(out.x, out.z);
      // écriteau au-dessus de la porte
      const plate = new T.Mesh(new T.PlaneGeometry(1.7, 0.42), new T.MeshStandardMaterial({ map: signTexture(homeKind(plot).name, '#3a2a1a', '#f4e4b8', 512, 128), roughness: 0.6 }));
      plate.position.copy(door.pos).addScaledVector(out, -0.82).setY(3.0);
      plate.rotation.y = yaw;
      plate.visible = false;
      ctx.scene.add(plate);
      // à gauche de la porte : pancarte « à louer », remplacée par la boîte aux lettres une fois la maison habitée
      const spot = door.pos.clone().addScaledVector(right, 2.1).addScaledVector(out, 0.3);
      const sign = new T.Group();
      sign.add(cyl(0.04, 0.04, 1.3, mat(0x5a3b24), 0, 0.65, 0, 6));
      sign.add(box(1.0, 0.55, 0.05, mat(0xffffff), 0, 1.25, 0));
      const face = new T.Mesh(new T.PlaneGeometry(0.92, 0.47), new T.MeshStandardMaterial({ map: signTexture('À LOUER', '#1b7a45', '#ffffff', 256, 128) }));
      face.position.set(0, 1.25, 0.03);
      sign.add(face);
      sign.position.copy(spot);
      sign.rotation.y = yaw;
      const mailbox = new T.Group();
      mailbox.add(cyl(0.04, 0.04, 1.05, mat(0x5a3b24), 0, 0.52, 0, 6));
      mailbox.add(box(0.5, 0.34, 0.3, mat(0x2f6fb0), 0, 1.2, 0));
      const roof = cyl(0.17, 0.17, 0.5, mat(0x2f6fb0), 0, 1.37, 0, 10);
      roof.rotation.z = Math.PI / 2;
      mailbox.add(roof);
      const flag = box(0.04, 0.22, 0.16, mat(0xe63946), 0.27, 1.32, 0);
      mailbox.add(flag);
      mailbox.position.copy(spot);
      mailbox.rotation.y = yaw;
      mailbox.visible = false;
      for (const g of [sign, mailbox]) {
        g.userData['dynamic'] = true;
        ctx.scene.add(g);
      }
      this.exteriors.set(plot, { plate, sign, mailbox });
      // emménager
      ctx.interactables.push({
        pos: spot,
        radius: 1.9,
        label: () => {
          if (!this.host.online() || this.summaries.has(plot)) return null;
          return this.myPlot === null ? 'Emménager ici (gratuit)' : 'Déménager ici (vos meubles reviennent dans vos poches)';
        },
        action: () => {
          if (this.myPlot === null) return this.host.send({ t: 'claim', plot });
          // un seul logement par joueur : on quitte l'ancien, ses meubles reviennent dans les poches
          if (confirm('Déménager ici ? Vous quitterez votre logement actuel et vos meubles reviendront dans vos poches.'))
            this.host.send({ t: 'claim', plot, move: true });
        },
      });
      // boîte aux lettres
      ctx.interactables.push({
        pos: spot,
        radius: 1.9,
        label: () => {
          const owner = this.summaries.get(plot);
          if (!owner || !this.host.online()) return null;
          if (plot === this.myPlot) return `Ma boîte aux lettres${this.mails.length ? ` (${this.mails.length} 📬)` : ''}`;
          return `Boîte aux lettres de ${owner} : écrire`;
        },
        action: () => (plot === this.myPlot ? this.openMailbox() : this.openCompose(plot)),
      });
    }
  }

  private refreshExteriors() {
    for (const [plot, ex] of this.exteriors) {
      const owner = this.summaries.get(plot);
      ex.sign.visible = !owner;
      ex.mailbox.visible = !!owner;
      ex.plate.visible = !!owner;
      if (owner) {
        const m = ex.plate.material as T.MeshStandardMaterial;
        const key = `${owner}`;
        if (ex.plate.userData['owner'] !== key) {
          ex.plate.userData['owner'] = key;
          m.map?.dispose();
          m.map = signTexture(homeTitle(plot, owner), '#3a2a1a', '#f4e4b8', 512, 128);
          m.needsUpdate = true;
        }
        // drapeau levé quand il y a du courrier
        const flag = ex.mailbox.children[ex.mailbox.children.length - 1];
        if (flag) flag.rotation.z = plot === this.myPlot && this.mails.length ? 0 : -1.4;
      }
    }
  }

  private openMailbox() {
    const owner = this.summaries.get(this.myPlot ?? -1) ?? '';
    this.mailboxOpen = true;
    this.ui.openMailbox(owner, this.mails, {
      take: (id) => this.host.send({ t: 'mailTake', id }),
      del: (id) => this.host.send({ t: 'mailDelete', id }),
    });
  }

  private openCompose(plot: number) {
    const owner = this.summaries.get(plot) ?? '';
    const gifts = this.host
      .inventory()
      .filter((s) => !s.dur && ITEMS[s.id]?.category !== 'tool')
      .map((s) => ({ id: s.id, name: ITEMS[s.id]?.name ?? s.id, icon: ITEMS[s.id]?.icon ?? '🎁', qty: s.qty }));
    this.ui.openCompose(owner, gifts, (text, item) => this.host.send(item ? { t: 'mail', plot, text, item } : { t: 'mail', plot, text }));
  }

  // ---------- entrer / sortir ----------

  /** Une maison habitée demande l'accord du serveur avant qu'on y entre. */
  private gate(plot: number, go: () => void) {
    if (!this.host.online() || !this.summaries.has(plot)) return go();
    if (this.pending) clearTimeout(this.pending.timer);
    const timer = setTimeout(() => {
      this.pending = undefined;
      this.ctx.hud.toast('⏳ Le serveur ne répond pas, réessayez.', 2500);
    }, 4000);
    this.pending = { plot, go, timer };
    this.host.send({ t: 'visit', plot });
  }

  private onEnter() {
    const key = this.ctx.interiors?.inside?.room.spec.key ?? '';
    if (!key.startsWith('home:')) return;
    const plot = Number(key.slice(5));
    this.currentPlot = plot;
    const owner = this.summaries.get(plot) ?? this.views.get(plot)?.owner ?? '';
    const icon = homeKind(plot).icon;
    this.ctx.hud.setPlace(`${icon} ${homeTitle(plot, owner)}`);
    this.ctx.game.visit(`home:${plot}`, icon, homeTitle(plot, owner));
  }

  private onExit() {
    if (this.currentPlot === null) return;
    this.currentPlot = null;
    this.setDecorating(false);
    this.host.send({ t: 'leaveHome' });
  }

  // ---------- la pièce ----------

  private buildRoom(k: RoomKit, plot: number) {
    const ctx = this.ctx;
    const root = k.grp(0, 0);
    root.userData['dynamic'] = true; // jamais fusionné : les meubles changent
    this.roots.set(plot, root);
    this.kits.set(plot, k);
    const mine = () => this.views.get(plot)?.mine ?? false;

    const W = k.w, D = k.d;
    // animaux de compagnie : ils vivent ici et n'en sortent jamais
    this.pets.set(plot, new HomePets(ctx, k));
    // tableau des réglages (mur ouest)
    k.label(homeKind(plot).name.toUpperCase(), '#3a2a1a', '#f4e4b8', 1.6, 0.5, -W / 2 + 0.07, 2.2, 0, Math.PI / 2);
    k.act(-W / 2 + 1.4, 0, 2.2, () => (mine() ? 'Régler l’accès au logement' : null), () => this.openSettings(plot));
    // paillasson
    k.box(1.6, 0.03, 0.8, 0x44302a, 0, 0.02, D / 2 - 0.5, k.g, false);
    void ctx;
    this.renderFurniture(plot);
  }

  private openSettings(plot: number) {
    const view = this.views.get(plot);
    if (!view?.mine) return;
    this.ui.openSettings(`${homeKind(plot).icon} ${homeTitle(plot, view.owner)}`, view.perm, view.allowed ?? [], {
      save: (perm, allowed) => this.host.send({ t: 'settings', perm, allowed }),
      leave: () => {
        this.host.send({ t: 'release' });
        this.ctx.interiors?.exit();
      },
    });
  }

  // ---------- meubles ----------

  private renderFurniture(plot: number) {
    const root = this.roots.get(plot);
    const view = this.views.get(plot);
    const k = this.kits.get(plot);
    if (!root || !view || !k) return;
    // on efface l'ancien rendu (modèles, collisions, sièges)
    for (const child of [...root.children]) {
      root.remove(child);
      child.traverse((o) => {
        const m = o as T.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((mt) => mt.dispose());
        }
      });
    }
    for (const c of this.colliders.get(plot) ?? []) c.enabled = false;
    const seats = this.seats.get(plot) ?? [];
    for (const s of seats) {
      const i = this.ctx.interactables.findIndex((it) => it.pos === s.pos);
      if (i >= 0) this.ctx.interactables.splice(i, 1);
    }
    const newColliders: { enabled?: boolean }[] = [];
    const newSeats: { pos: T.Vector3 }[] = [];
    for (const f of view.furniture) {
      const def = furnitureDef(f.id);
      if (!def) continue;
      const fp = footprint(def, f.rot);
      const lx = f.x + fp.w / 2 - k.w / 2, lz = f.z + fp.d / 2 - k.d / 2;
      const g = makeFurniture(def, f.rot, k.h);
      g.position.set(lx, FLOOR_Y + (def.layer === 'wall' ? (f.y ?? 0) / 10 : 0), lz);
      g.userData['uid'] = f.uid;
      root.add(g);
      if (def.model === 'partitiondoor') {
        // cloison avec passage : deux pans pleins, le mètre du milieu reste libre
        const along = fp.w >= fp.d, half = (along ? fp.w : fp.d) / 2;
        for (const sgn of [-1, 1]) {
          const a = sgn < 0 ? -half + 0.08 : 0.5, b = sgn < 0 ? -0.5 : half - 0.08;
          newColliders.push(along
            ? k.solid(lx + a, lx + b, lz - fp.d / 2 + 0.08, lz + fp.d / 2 - 0.08, 0.9)
            : k.solid(lx - fp.w / 2 + 0.08, lx + fp.w / 2 - 0.08, lz + a, lz + b, 0.9));
        }
      } else if (def.layer === 'object') {
        newColliders.push(k.solid(lx - fp.w / 2 + 0.08, lx + fp.w / 2 - 0.08, lz - fp.d / 2 + 0.08, lz + fp.d / 2 - 0.08, 0.9));
      }
      if (['chair', 'sofa', 'bed', 'sofacorner', 'chesterfield', 'daybed', 'eggchair'].includes(def.model)) {
        const pos = k.world(lx, 0.05, lz);
        const front = new T.Vector2(Math.sin((f.rot * Math.PI) / 2), Math.cos((f.rot * Math.PI) / 2));
        const yaw = Math.atan2(-front.x, -front.y);
        const verb = def.model === 'bed' ? 'Se coucher' : 'S’asseoir';
        this.ctx.interactables.push({
          pos,
          radius: 1.8,
          label: () => (k.active() && !this.decorating ? verb : null),
          action: () => this.ctx.player.sitAt(pos, yaw),
        });
        newSeats.push({ pos });
      }
    }
    this.colliders.set(plot, newColliders);
    this.seats.set(plot, newSeats);
    // un meuble tenu en main reste caché pendant un rafraîchissement ; s'il a disparu, on lâche prise
    if (this.holding && plot === this.currentPlot) {
      if (view.furniture.some((f) => f.uid === this.holding!.uid)) this.setPieceVisible(this.holding.uid, false);
      else this.holding = null;
    }
    root.updateMatrixWorld(true); // la pièce est figée : on met à jour les matrices à la main
    this.pets.get(plot)?.sync(view.pets ?? [], view.furniture);
  }

  // ---------- décoration ----------

  private myView(): HomeView | undefined {
    if (this.currentPlot === null || this.currentPlot !== this.myPlot) return undefined;
    const v = this.views.get(this.currentPlot);
    return v?.mine ? v : undefined;
  }

  /** Pour les tests : état des animaux d'une maison construite. */
  petStates(plot: number) {
    return this.pets.get(plot)?.debug() ?? [];
  }

  /** dans sa propre maison, en ligne : la décoration est possible */
  get atOwnHome(): boolean {
    return this.host.online() && !!this.myView();
  }

  toggleDecor() {
    if (this.decorating) return this.setDecorating(false);
    if (!this.host.online()) return;
    if (!this.myView()) {
      if (this.currentPlot !== null) this.ctx.hud.toast('🛋️ Vous ne pouvez décorer que votre propre maison.', 2600);
      return;
    }
    this.setDecorating(true);
  }

  /** Passe à l'objet suivant (ou précédent) du rayon affiché, en bouclant. */
  private stepItem(delta: number) {
    const list = this.furnitureOwned().filter((i) => this.decorGroup === 'all' || i.group === this.decorGroup);
    if (!list.length) return;
    const at = list.findIndex((i) => i.id === this.selected);
    this.selected = list[(at < 0 ? (delta > 0 ? 0 : list.length - 1) : (at + delta + list.length) % list.length)]!.id;
    this.afterSelect();
  }

  /** Passe au rayon suivant (ou précédent) : « Tout », puis chaque rayon où l'on a quelque chose. */
  private stepGroup(delta: number) {
    const items = this.furnitureOwned();
    const ids: (FurnitureGroup | 'all')[] = ['all', ...FURNITURE_GROUPS.filter((g) => items.some((i) => i.group === g.id)).map((g) => g.id)];
    const at = Math.max(0, ids.indexOf(this.decorGroup));
    this.decorGroup = ids[(at + delta + ids.length) % ids.length]!;
    const first = items.find((i) => this.decorGroup === 'all' || i.group === this.decorGroup);
    if (first) this.selected = first.id;
    this.afterSelect();
  }

  private afterSelect() {
    this.wallY = 0;
    this.pickup = false;
    this.moveMode = false;
    this.cancelHold();
    this.ghostKey = '';
    this.refreshDecorPanel();
    this.ui.scrollDecorToSelection();
  }

  /**
   * Échap en décoration : lâche le meuble en main, sinon sort du mode ranger / déplacer, sinon quitte la décoration
   * (jamais la pause). La souris étant verrouillée, Chrome garde ce premier Échap pour lui : la perte de la souris
   * pendant la décoration compte alors comme Échap.
   */
  private keyEscAt = 0;
  private lostEscAt = 0;
  private escape() {
    if (!this.decorating) return;
    if (this.holding) this.cancelHold();
    else if (this.pickup || this.moveMode) this.pickup = this.moveMode = false;
    else return this.setDecorating(false);
    this.ghostKey = '';
    this.refreshDecorPanel();
  }

  private setDecorating(on: boolean) {
    if (on === this.decorating) return;
    this.decorating = on;
    this.input.arrowsFree = on;
    // pas de curseur : on se déplace et on regarde comme d'habitude, et on vise avec le centre de l'écran (comme au
    // doigt) ; la molette et les flèches choisissent le meuble, clic = poser, clic droit = saisir / lâcher
    this.pickup = false;
    this.moveMode = false;
    this.cancelHold();
    this.ghost.visible = false;
    this.status = '';
    if (on) {
      this.selected = this.furnitureOwned()[0]?.id ?? null;
      this.rot = 0;
      this.wallY = 0;
      this.ghostKey = '';
      this.refreshDecorPanel();
      this.ctx.hud.toast(this.input.touchMode ? '🛋️ Décoration : visez le sol puis 🛋️ Poser.' : '🛋️ Décoration : visez le sol avec la caméra et cliquez pour poser · molette : choisir le meuble · clic droit : saisir · Échap : terminer.', 4500);
    } else this.ui.setDecor(null);
  }

  private furnitureOwned() {
    return this.host
      .inventory()
      .filter((s) => ITEMS[s.id]?.category === 'furniture')
      .map((s) => ({ id: s.id, name: ITEMS[s.id]!.name, icon: ITEMS[s.id]!.icon, qty: s.qty, group: furnitureDef(s.id)?.group ?? 'deco' }));
  }

  /** Conseil de pose selon la couche de l'objet sélectionné. */
  private tip(): string {
    const layer = (this.selected && furnitureDef(this.selected)?.layer) || 'object';
    if (layer === 'wall') return 'Visez un mur : l’objet s’y colle, à la hauteur où vous regardez.';
    if (layer === 'ceiling') return 'Visez le plafond ou le sol : l’objet se suspend au plafond.';
    if (layer === 'floor') return 'Un tapis se pose sous les meubles.';
    return '';
  }

  private refreshDecorPanel() {
    const view = this.myView();
    if (!this.decorating || !view) return;
    const items = this.furnitureOwned();
    if (this.selected && !items.some((i) => i.id === this.selected)) this.selected = items[0]?.id ?? null;
    const groups = FURNITURE_GROUPS.map((g) => ({ ...g, count: items.filter((i) => i.group === g.id).length })).filter((g) => g.count > 0);
    if (this.decorGroup !== 'all' && !groups.some((g) => g.id === this.decorGroup)) this.decorGroup = 'all';
    const state: DecorState = { items, selected: this.selected, pickup: this.pickup, move: this.moveMode, holding: this.holdingName(), count: view.furniture.length, max: homeKind(view.plot).maxFurniture, status: this.status, tip: this.tip(), groups, group: this.decorGroup };
    this.ui.setDecor(state, {
      group: (g) => {
        this.decorGroup = g;
        this.refreshDecorPanel();
      },
      select: (id) => {
        this.selected = id;
        this.wallY = 0;
        this.pickup = false;
        this.moveMode = false;
        this.cancelHold();
        this.ghostKey = '';
        this.refreshDecorPanel();
      },
      pickup: () => {
        this.pickup = !this.pickup;
        this.moveMode = false;
        this.cancelHold();
        this.refreshDecorPanel();
      },
      move: () => {
        // un meuble en main : le bouton l'abandonne (il reste où il était) ; sinon on entre ou on sort du mode déplacer
        if (this.holding) this.cancelHold();
        else this.moveMode = !this.moveMode;
        this.pickup = false;
        this.ghostKey = '';
        this.refreshDecorPanel();
      },
      done: () => this.setDecorating(false),
    });
  }

  private update(_dt: number) {
    if (!this.decorating) return;
    const view = this.myView();
    const kit = this.currentPlot === null ? undefined : this.kits.get(this.currentPlot);
    if (!view || !kit || !this.ctx.interiors?.inside) return this.setDecorating(false);
    // on vise avec le centre de l'écran (PC comme au doigt, où le bouton « Poser » remplace le clic)
    const locked = this.input.looking || this.input.touchMode;
    // point visé sur le sol
    this.raycaster.setFromCamera(new T.Vector2(0, 0), this.ctx.camera);
    const ray = this.raycaster.ray;
    const hit = new T.Vector3();
    const hasFloor = ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -FLOOR_Y), hit) !== null && ray.direction.y < 0;
    const lx = hit.x - kit.ox, lz = hit.z - kit.oz;

    const root = this.roots.get(this.currentPlot!);
    // clic droit : abandonne le meuble en main, ou saisit le meuble visé (dans n'importe quel mode)
    if (locked && this.input.rightClicked()) {
      if (this.holding) {
        this.cancelHold();
        this.refreshDecorPanel();
      } else if (root) {
        const uid = this.aimedUid(root);
        if (uid !== undefined) this.grab(view, uid);
      }
    }

    if (this.pickup || (this.moveMode && !this.holding)) {
      this.ghost.visible = false;
      if (!root || !locked) return;
      const uid = this.aimedUid(root);
      this.showPickupMarker(view, uid, kit, this.pickup ? 0xffb703 : 0x4cc9f0);
      if (uid !== undefined && this.input.clicked()) {
        if (this.pickup) this.host.send({ t: 'pickup', uid });
        else this.grab(view, uid);
      }
      return;
    }

    const held = this.holding ? furnitureDef(this.holding.id) : undefined;
    const def = held ?? (this.selected ? furnitureDef(this.selected) : undefined);
    const placedOnRoom = def?.layer === 'wall' || def?.layer === 'ceiling';
    if (!def || !locked || (!placedOnRoom && !hasFloor)) {
      this.ghost.visible = false;
      return;
    }
    let x: number, z: number;
    if (placedOnRoom) {
      // éléments muraux et de plafond : on vise un mur, le plafond ou le sol, n'importe où dans la pièce
      const hit = this.roomHit(kit);
      if (!hit) {
        this.ghost.visible = false;
        return;
      }
      const p = hit.point;
      const cx = clamp(p.x - kit.ox + kit.w / 2, 0, kit.w), cz = clamp(p.z - kit.oz + kit.d / 2, 0, kit.d);
      const fpr0 = footprint(def, this.rot);
      if (def.layer === 'wall') {
        // mur le plus proche du point visé ; le dos de l'objet est tourné vers lui (0 nord, 1 ouest, 2 sud, 3 est)
        const dist = [cz, cx, kit.d - cz, kit.w - cx];
        this.rot = dist.indexOf(Math.min(...dist));
        // hauteur : celle du point visé sur le mur (visé au sol ou au plafond, on garde la dernière)
        if (hit.surface === 'wall') {
          const [b, t] = wallSpan(def);
          const r = wallHeightRange(def, kit.h);
          this.wallY = clamp(Math.round((p.y - (b + t) / 2) * 10), r.min, r.max);
        }
        const fpr = footprint(def, this.rot);
        x = this.rot === 1 ? 0 : this.rot === 3 ? kit.w - fpr.w : clamp(Math.round(cx - fpr.w / 2), 0, kit.w - fpr.w);
        z = this.rot === 0 ? 0 : this.rot === 2 ? kit.d - fpr.d : clamp(Math.round(cz - fpr.d / 2), 0, kit.d - fpr.d);
      } else {
        // plafond : n'importe où dans la pièce. La rotation du mur visé juste avant ne doit pas coller l'objet au bord
        x = clamp(Math.round(cx - fpr0.w / 2), 0, kit.w - fpr0.w);
        z = clamp(Math.round(cz - fpr0.d / 2), 0, kit.d - fpr0.d);
      }
    } else {
      const fp0 = footprint(def, this.rot);
      x = Math.round(lx + kit.w / 2 - fp0.w / 2);
      z = Math.round(lz + kit.d / 2 - fp0.d / 2);
    }
    const fp = footprint(def, this.rot);
    const y = def.layer === 'wall' ? this.wallY : 0;
    const err: PlaceError | null = checkPlacement(view.furniture, def.id, x, z, this.rot, this.holding?.uid, kit, y);
    const key = `${def.id}|${this.rot}`;
    if (this.ghostKey !== key) {
      this.ghostKey = key;
      if (this.ghostModel) this.ghost.remove(this.ghostModel);
      this.ghostModel = makeFurniture(def, this.rot, kit.h);
      this.ghostModel.traverse((o) => {
        const m = o as T.Mesh;
        if (!m.isMesh) return;
        const mt = (m.material as T.MeshStandardMaterial).clone();
        mt.transparent = true;
        mt.opacity = 0.6;
        mt.depthWrite = false;
        m.material = mt;
        m.castShadow = false;
      });
      this.ghost.add(this.ghostModel);
      this.footprintPlane.scale.set(fp.w, fp.d, 1);
    }
    const cx = kit.ox + x + fp.w / 2 - kit.w / 2, cz = kit.oz + z + fp.d / 2 - kit.d / 2;
    this.ghost.position.set(cx, FLOOR_Y, cz);
    if (this.ghostModel) this.ghostModel.position.y = y / 10;
    this.footprintPlane.position.set(0, 0.04, 0);
    (this.footprintPlane.material as T.MeshBasicMaterial).color.setHex(err ? 0xe63946 : 0x4cd964);
    this.ghost.visible = true;
    const text = err ? ERROR_TEXT[err] ?? '' : '';
    if (text !== this.status) {
      this.status = text;
      this.refreshDecorPanel();
    }
    if (!err && this.input.clicked()) {
      // un meuble en main : il change de place sans passer par les poches ; sinon on pose un meuble des poches
      if (this.holding) this.host.send({ t: 'moveFurniture', uid: this.holding.uid, x, z, rot: this.rot, ...(y ? { y } : {}) });
      else if (countItem(this.host.inventory(), def.id) > 0) this.host.send({ t: 'place', item: def.id, x, z, rot: this.rot, ...(y ? { y } : {}) });
    }
  }

  /** Meuble posé que le regard vise (identifiant), s'il y en a un. */
  private aimedUid(root: T.Object3D): number | undefined {
    const hits = this.raycaster.intersectObjects(root.children, true);
    return hits.length ? this.uidOf(hits[0]!.object) : undefined;
  }

  /** Prend un meuble posé en main : l'original disparaît, un fantôme suit le regard. */
  private grab(view: HomeView, uid: number) {
    const piece = view.furniture.find((f) => f.uid === uid);
    if (!piece || !furnitureDef(piece.id)) return;
    this.holding = { uid, id: piece.id };
    this.rot = piece.rot;
    this.wallY = piece.y ?? 0;
    this.ghostKey = '';
    this.status = '';
    this.setPieceVisible(uid, false);
    this.ctx.sfx.pop();
    this.refreshDecorPanel();
  }

  /** Repose le meuble en main à sa place d'origine (rien n'a été envoyé au serveur). */
  private cancelHold() {
    if (!this.holding) return;
    this.setPieceVisible(this.holding.uid, true);
    this.holding = null;
    this.ghostKey = '';
    this.ghost.visible = false;
  }

  private holdingName(): string | null {
    return this.holding ? furnitureDef(this.holding.id)?.name ?? null : null;
  }

  private setPieceVisible(uid: number, visible: boolean) {
    const root = this.currentPlot === null ? undefined : this.roots.get(this.currentPlot);
    for (const g of root?.children ?? []) if (g.userData['uid'] === uid) g.visible = visible;
  }

  /** Point où le regard rencontre les murs, le plafond ou le sol de la pièce (la caméra est à l'intérieur). */
  private roomHit(kit: RoomKit): { point: T.Vector3; surface: 'wall' | 'ceiling' | 'floor' } | null {
    const { origin: o, direction: d } = this.raycaster.ray;
    let best = Infinity;
    let surface: 'wall' | 'ceiling' | 'floor' = 'wall';
    const test = (t: number, kind: typeof surface) => {
      if (t > 1e-4 && t < best) {
        best = t;
        surface = kind;
      }
    };
    if (d.x > 1e-6) test((kit.ox + kit.w / 2 - o.x) / d.x, 'wall');
    else if (d.x < -1e-6) test((kit.ox - kit.w / 2 - o.x) / d.x, 'wall');
    if (d.z > 1e-6) test((kit.oz + kit.d / 2 - o.z) / d.z, 'wall');
    else if (d.z < -1e-6) test((kit.oz - kit.d / 2 - o.z) / d.z, 'wall');
    if (d.y > 1e-6) test((kit.h - o.y) / d.y, 'ceiling');
    else if (d.y < -1e-6) test((FLOOR_Y - o.y) / d.y, 'floor');
    return Number.isFinite(best) ? { point: o.clone().addScaledVector(d, best), surface } : null;
  }

  private uidOf(o: T.Object3D): number | undefined {
    for (let p: T.Object3D | null = o; p; p = p.parent) if (typeof p.userData['uid'] === 'number') return p.userData['uid'] as number;
    return undefined;
  }

  private showPickupMarker(view: HomeView, uid: number | undefined, kit: RoomKit, color = 0xffb703) {
    const piece = view.furniture.find((f) => f.uid === uid);
    const def = piece && furnitureDef(piece.id);
    if (!piece || !def) {
      this.ghost.visible = false;
      return;
    }
    const fp = footprint(def, piece.rot);
    if (this.ghostModel) {
      this.ghost.remove(this.ghostModel);
      this.ghostModel = undefined;
      this.ghostKey = '';
    }
    this.footprintPlane.scale.set(fp.w, fp.d, 1);
    this.ghost.position.set(kit.ox + piece.x + fp.w / 2 - kit.w / 2, FLOOR_Y, kit.oz + piece.z + fp.d / 2 - kit.d / 2);
    (this.footprintPlane.material as T.MeshBasicMaterial).color.setHex(color);
    this.ghost.visible = true;
  }

}
