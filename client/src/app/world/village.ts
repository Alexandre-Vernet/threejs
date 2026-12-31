import * as T from 'three';
import { Assets, BUILDING_MODELS, CAR_MODELS, CHARACTER_MODELS, KIT } from '../core/assets';
import { Sfx } from '../core/audio';
import { Colliders } from '../core/colliders';
import { Input } from '../core/input';
import { Pointer } from '../core/pointer';
import { Rng } from '../core/rng';
import { Hud } from '../ui/hud';
import { BigMap } from '../ui/bigmap';
import { SoundPanel } from '../ui/sound-panel';
import { PauseMenu } from '../ui/pause-menu';
import type { ControlsContext } from '../ui/controls';
import { Settings } from '../core/settings';
import { ActionBar } from '../ui/action-bar';
import { ACTIONS, Actions } from './actions';
import { PerfMeter } from '../ui/perf';
import { Minimap } from '../ui/minimap';
import { TouchControls, isTouchDevice } from '../ui/touch';
import { Ctx, Interactable, underRoof } from './context';
import { Birds, Creatures } from './creatures';
import { buildCamp } from './camp';
import { buildCenter } from './center';
import { buildFarm } from './farm';
import { buildGame } from './game';
import { buildPark } from './park';
import { buildPlaza } from './plaza';
import { buildPerimeter } from './perimeter';
import { scatterGrassDetail, scatterTrees } from './scatter';
import { buildCircuit } from './circuit';
import { Race } from './race';
import { buildCathedral } from './cathedral';
import { buildCinema } from './cinema';
import { buildHotel } from './hotel';
import { buildStation } from './station';
import { buildObservatory } from './observatory';
import { buildFireStation } from './firestation';
import { buildFerris } from './ferris';
import { buildDistricts } from './district';
import { buildResidential } from './residential';
import { updateDayFill } from './kit';
import { buildStreetProps } from './streetprops';
import { buildStreets } from './buildings';
import { LampField } from './lamps';
import { bakeStatic, freezeStatic, snapshotStatic } from './batch';
import { Npcs } from './npcs';
import { Interiors } from './interiors';
import { Multiplayer } from './multiplayer';
import { Guide } from '../ui/guide';
import { QUESTS, Quests } from './quests';
import { ProgressSync } from './progress';
import { RandomEvents } from './events';
import { Effects } from './effects';
import { Environment, Weather } from './environment';
import { Player, PlayerCar } from './player';
import { FURNITURE } from '@rivecourt/shared';
import { makeFurniture } from './furniture-models';
import { buildTerrain } from './terrain';
import { Traffic } from './traffic';

const WEATHER_ICON: Record<Weather, string> = { clear: '☀️', rain: '🌧️', snow: '❄️' };

/** Orchestre le monde : rendu, boucle de jeu, chargement des modules. */
export class Village {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera: T.PerspectiveCamera;
  readonly input: Input;
  readonly hud = new Hud();
  ctx!: Ctx;
  player!: Player;
  private minimap!: Minimap;
  private bigmap!: BigMap;
  private soundPanel!: SoundPanel;
  pause!: PauseMenu;
  actions!: Actions;
  private actionBar!: ActionBar;
  /** compteur de performance (?debug) */
  perf?: PerfMeter;
  npcs?: Npcs;
  traffic?: Traffic;
  race?: Race;
  multiplayer?: Multiplayer;
  touch?: TouchControls;
  circuit?: ReturnType<typeof buildCircuit>;
  private raf = 0;
  private last = 0;
  private time = 0;
  private disposed = false;
  private timeSpeeds = [1, 8, 0];
  private timeSpeedIndex = 0;
  /**
   * Redimensionner le canvas l'efface. Fait dans l'événement `resize` (qui tombe sans arrêt sur mobile quand la barre
   * d'adresse apparaît ou disparaît) ou juste après le rendu, le navigateur affichait une image vide, donc le fond
   * blanc de la page : l'écran clignotait. On note la demande et on l'applique au début de l'image suivante, juste
   * avant de dessiner.
   */
  private resizePending = true;
  private resizeHandler = () => (this.resizePending = true);
  private shownSize = '';
  /** profil allégé pour téléphones / tablettes */
  private readonly lowEnd = isTouchDevice();
  /** résolution adaptative : bornes et valeur courante du pixel ratio */
  private prMax = Math.min(window.devicePixelRatio, this.lowEnd ? 1.25 : 2);
  private prMin = this.lowEnd ? 0.55 : 0.75;
  private pr = this.lowEnd ? Math.min(1, this.prMax) : this.prMax;
  private perfAcc = 0;
  /** temps de jeu écoulé, dernière hausse de résolution et verrou après un aller-retour (voir adaptResolution) */
  private perfClock = 0;
  private prLastUp = -99;
  private prLockUntil = 0;
  private perfFrames = 0;
  private frameNo = 0;
  /** vérifie qu'aucun objet figé n'a été déplacé (sinon il est dégelé) */
  private checkFrozen?: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: !this.lowEnd, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pr);
    this.renderer.shadowMap.enabled = true;
    // ombres douces sur ordinateur, ombres simples (bien moins chères) sur mobile
    this.renderer.shadowMap.type = this.lowEnd ? T.PCFShadowMap : T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = !this.lowEnd;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    // near/far : un near trop petit (0.1) provoquait du z-fighting sur la route et la ligne blanche ; 0.3 / 1400 donne
    // une précision de profondeur 1,5 fois meilleure qu'avant (le dôme du ciel est à 1000 m, le brouillard masque tout après ~750 m)
    this.camera = new T.PerspectiveCamera(70, 1, 0.3, 1400);
    this.input = new Input(canvas);
    window.addEventListener('resize', this.resizeHandler);
    this.resize();
  }

  private resize() {
    this.resizePending = false;
    const w = window.innerWidth, h = window.innerHeight;
    // même taille, même résolution : rien à faire (réaffecter la taille du canvas l'effacerait quand même)
    const key = `${w}x${h}@${this.pr}`;
    if (key === this.shownSize) return;
    this.shownSize = key;
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; // l'ancien code ne gérait pas le redimensionnement : image déformée
    this.camera.updateProjectionMatrix();
    this.ctx?.effects.resize(h * this.renderer.getPixelRatio(), this.camera.fov);
  }

  async init() {
    const hud = this.hud;
    const assets = new Assets();
    const rng = new Rng(20261226);
    const sfx = new Sfx();
    const env = new Environment(this.scene, this.renderer, rng);
    if (this.lowEnd) env.sunLight.shadow.mapSize.set(1024, 1024);
    const effects = new Effects(this.scene, sfx);

    const models = [
      ...CAR_MODELS, ...CHARACTER_MODELS, ...BUILDING_MODELS,
      ...['fence', 'fence-low', 'planter', 'tree-large', 'tree-small', 'path-stones-long', 'path-stones-short', 'path-stones-messy', 'path-long', 'driveway-long', 'driveway-short'].map(KIT),
      'models/characters/wheelchair.glb',
    ];
    await assets.preload(models, (d, n) => hud.setLoading((d / n) * 0.8, `Chargement des modèles… ${d}/${n}`));
    hud.setLoading(0.85, 'Construction du village…');
    await new Promise((r) => setTimeout(r));

    const listeners = new Map<string, Array<(arg?: unknown) => void>>();
    this.ctx = {
      scene: this.scene, renderer: this.renderer, camera: this.camera, assets, rng,
      colliders: new Colliders(), sfx, env, hud, effects,
      player: undefined as never,
      creatures: undefined as never,
      lamps: new LampField(), noTree: [], pavedAreas: [], roofs: [], obstacles: [], npcSpawns: [], crowds: [], treeZones: [],
      water: [], interactables: [] as Interactable[], updaters: [], groundHeights: [], minimapSources: [], minimapStatics: [], landmarks: new Map(),
      game: {
        coins: 0, coinsTotal: 0, coinsFound: 0, coinSpots: [], addCoin: () => undefined, spendCoins: () => false, startFireworks: () => undefined, giveCoins: () => undefined, setCoins: () => undefined, restoreCollected: () => undefined, visit: () => undefined, exportVisited: () => [], restoreVisited: () => undefined,
        visited: new Set<string>(),
        museum: { exhibits: new Map<string, string>(), owned: () => 0 },
        emit: (event, arg) => {
          for (const fn of listeners.get(event) ?? []) fn(arg);
        },
        on: (event, fn) => {
          const list = listeners.get(event);
          if (list) list.push(fn);
          else listeners.set(event, [fn]);
        },
      },
    };
    const ctx = this.ctx;
    ctx.interiors = new Interiors(ctx);
    if (this.lowEnd) ctx.lamps.pool = 3;
    this.player = new Player(ctx, this.input);
    ctx.player = this.player;
    effects.resize(this.canvas.height, this.camera.fov);

    ctx.creatures = new Creatures(ctx);

    hud.setLoading(0.88, 'Les rues et les maisons…');
    await new Promise((r) => setTimeout(r));
    buildTerrain(ctx);
    buildStreets(ctx);
    buildCenter(ctx);
    hud.setLoading(0.92, 'Place, parc, ferme et camping…');
    await new Promise((r) => setTimeout(r));
    buildPlaza(ctx);
    buildPark(ctx);
    buildFarm(ctx);
    buildCamp(ctx);
    const car = buildStreetProps(ctx);
    this.player.setCar(car);
    const circuit = buildCircuit(ctx);
    this.circuit = circuit;
    buildCathedral(ctx);
    buildCinema(ctx);
    buildHotel(ctx);
    buildStation(ctx);
    buildObservatory(ctx);
    buildFireStation(ctx);
    buildFerris(ctx);
    hud.setLoading(0.94, 'Les nouveaux quartiers…');
    await new Promise((r) => setTimeout(r));
    buildDistricts(ctx);
    buildResidential(ctx);
    buildPerimeter(ctx);
    buildGame(ctx);
    scatterTrees(ctx);
    scatterGrassDetail(ctx);
    ctx.lamps.build(ctx);

    hud.setLoading(0.97, 'Les habitants arrivent…');
    await new Promise((r) => setTimeout(r));
    const traffic = new Traffic(ctx);
    this.traffic = traffic;
    traffic.extras.push(car.obstacle);
    this.npcs = new Npcs(ctx, traffic);
    ctx.spawnNpc = (sp) => this.npcs?.addStatic(sp);
    ctx.quests = new Quests(ctx, this.npcs);
    ctx.randomEvents = new RandomEvents(ctx, this.npcs);
    if (this.lowEnd) {
      this.npcs.viewDist = 120;
      this.npcs.animDist = 30;
      ctx.creatures.viewDist = 110;
    }
    this.race = new Race(ctx, circuit);
    new Birds(ctx, new T.Vector3(62, 0, -50));

    this.applyUrlParams();
    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as Record<string, unknown>)['__village'] = this;
      (window as unknown as Record<string, unknown>)['__pointer'] = Pointer; // tests : réservation de la souris
      (window as unknown as Record<string, unknown>)['__three'] = T; // tests : lancer de rayons (abris, herbe)
    // catalogue de décoration et fabrique de modèles : les tests dans le navigateur vérifient chaque article
    (window as unknown as Record<string, unknown>)['__furniture'] = { all: FURNITURE, make: makeFurniture };
      this.perf = new PerfMeter(this.renderer);
    }
    this.player.update(0);
    this.minimap = new Minimap(hud.minimapCanvas, ctx);
    this.bigmap = new BigMap(ctx, (g) => this.minimap.paintBackground(g), this.canvas);
    hud.minimapCanvas.addEventListener('click', () => this.bigmap.open());
    this.soundPanel = new SoundPanel(sfx, this.canvas);
    this.pause = new PauseMenu(sfx, {
      context: () => this.controlsContext(),
      subtitle: () => {
        const online = !!this.multiplayer?.active;
        const who = online ? `👥 ${this.multiplayer!.pauseInfo().players} en ligne` : '🧍 Solo';
        return `🕒 ${ctx.env.clockText} · ${WEATHER_ICON[ctx.env.weather]} · ${who}`;
      },
      stats: () => {
        const g = ctx.game;
        const done = ctx.quests?.debug().done.length ?? 0;
        const out = [
          { icon: '🪙', label: 'pièces en poche', value: String(g.coins) },
          { icon: '⭐', label: 'pièces dorées trouvées', value: `${g.coinsFound} / ${g.coinsTotal}` },
          { icon: '📜', label: 'quêtes terminées', value: `${done} / ${QUESTS.length}` },
          { icon: '📍', label: 'lieux visités', value: String([...g.visited].filter((v) => !v.startsWith('home:')).length) },
        ];
        if (this.multiplayer?.active) out.push({ icon: '🔎', label: 'objets de la collection', value: String(this.multiplayer.pauseInfo().collection) });
        return out;
      },
      shortcuts: () => {
        const list = [
          { icon: '📜', label: 'Journal de quêtes', run: () => ctx.quests?.toggleJournal() },
          { icon: '🗺️', label: 'Carte', run: () => this.bigmap.open() },
        ];
        if (this.multiplayer?.active) {
          list.push({ icon: '🎒', label: 'Poches', run: () => this.multiplayer?.openPockets() });
          list.push({ icon: '👥', label: 'Joueurs', run: () => this.multiplayer?.openPlayers() });
        }
        list.push({ icon: '❔', label: 'Aide', run: () => hud.toggleHelp() });
        return list;
      },
    });
    // en décoration, Échap lâche le meuble puis termine : jamais la pause
    this.pause.blocked = () => !!this.multiplayer?.homes?.decorating;
    // réglages du menu pause : minimap, économie d'énergie (la sensibilité est lue par le joueur à chaque image)
    Settings.watch((s) => {
      hud.minimapCanvas.classList.toggle('hidden', !s.minimap);
      const max = Math.min(window.devicePixelRatio, this.lowEnd ? 1.25 : 2);
      this.prMax = s.eco ? Math.min(max, 1) : max;
      if (this.pr > this.prMax) {
        this.pr = this.prMax;
        this.resizePending = true;
      }
    });
    this.actions = new Actions(ctx);
    // effets des autres joueurs (relayés par le serveur) : rejoués ici, sans conséquence de jeu ; trop loin, on ne les
    // verrait pas (sauf les fusées, visibles de loin)
    ctx.game.on('fx:remote', (raw) => {
      const fx = raw as { kind: string; o: [number, number, number]; d: [number, number, number] };
      if (fx.kind === 'show') return ctx.effects.fireworkShow(new T.Vector3(fx.o[0], 0, fx.o[2]), Math.max(8, Math.min(60, fx.o[1])));
      const o = new T.Vector3(...fx.o);
      const far = o.distanceTo(this.player.pos);
      if (far > (fx.kind === 'rocket' || fx.kind === 'lantern' ? 300 : 80)) return;
      this.actions.play(fx.kind, o, new T.Vector3(...fx.d).normalize(), true);
    });
    this.actionBar = new ActionBar(this.actions, this.canvas, (t) => hud.toast(t, 1600), () => !!this.multiplayer?.homes?.decorating || this.player.inCar);

    // Fusion de la géométrie statique : on simule quelques secondes pour repérer ce qui bouge,
    // puis tout le reste (des milliers d'objets) est regroupé en quelques gros maillages.
    hud.setLoading(0.98, 'Optimisation du rendu…');
    await new Promise((r) => setTimeout(r));
    const snap = snapshotStatic(this.scene);
    // une phase de jour puis de nuit : ce qui s'allume ou bouge la nuit est aussi détecté
    const hour0 = ctx.env.hour;
    for (let i = 0; i < 30; i++) this.update(0.1);
    ctx.env.hour = 22.5;
    for (let i = 0; i < 30; i++) this.update(0.1);
    ctx.env.hour = hour0;
    this.update(0.016);
    const baked = bakeStatic(this.scene, snap);
    const frozen = freezeStatic(this.scene, snap);
    this.checkFrozen = frozen.check;
    console.info(`[village] géométrie statique : ${baked.removed} objets fusionnés en ${baked.batches} maillages, ${frozen.objects} objets figés`);

    hud.onAdmin(() => {
      ctx.game.giveCoins(20);
      hud.toast('🛠️ Admin : +20 pièces (parlez au maire !)', 3000);
    });

    hud.setLoading(1, 'Prêt !');
    hud.hideLoading();
    let helpTimer: ReturnType<typeof setTimeout> | undefined;
    // commandes tactiles (téléphone / tablette) : le premier toucher lance la partie
    this.touch = new TouchControls(this.canvas, this.input, hud, () => {
      void sfx.init();
      if (!helpTimer) helpTimer = setTimeout(() => hud.hideHelp(), 12000);
    });
    this.touch.listen();
    const barChange = this.actions.onChange;
    this.actions.onChange = (i) => {
      barChange(i);
      this.touch?.setAction(ACTIONS[i]!.icon, ACTIONS[i]!.name);
    };
    // mode en ligne : écran de connexion (?offline dans l'URL pour s'en passer)
    ctx.progress = new ProgressSync(ctx, new Guide(ctx, () => this.player.pos));
    this.multiplayer = new Multiplayer(ctx, this.player, this.canvas, this.input);
    if (this.circuit && this.race) this.multiplayer.attachCircuit(this.circuit, this.race);
    const mp = this.multiplayer;
    this.player.canFly = () => mp.net.online && mp.admin;
    // événements du village : en ligne, lancés par le serveur pour tous (même graine : même voleur, même arc-en-ciel)
    const events = ctx.randomEvents!;
    events.shared = () => mp.net.online;
    events.request = (id) => mp.net.send({ t: 'event', id });
    ctx.game.on('event:shared', (raw) => {
      const m = raw as { id: string | null; seed: number };
      events.onShared(m.id, m.seed);
    });
    this.touch.onPause = () => this.pause.open();
    this.touch.context = () => ({
      online: mp.net.online,
      admin: mp.net.online && mp.admin,
      atOwnHome: mp.homes.atOwnHome,
      decorating: mp.homes.decorating,
      hasPassengers: mp.rides.driving,
      inCar: this.player.inCar,
    });
    if (!new URLSearchParams(location.search).has('offline')) void this.multiplayer.start();
    // jamais de « Cliquez pour jouer » : sans verrouillage, la souris tourne quand même la caméra (core/pointer.ts)
    Pointer.touch = () => this.input.touchMode;
    this.input.softLook = () => Pointer.soft;
    // l'aide se range toute seule 12 s après le premier clic (touche I pour la rouvrir)
    Pointer.onLock = () => {
      if (!helpTimer) helpTimer = setTimeout(() => hud.hideHelp(), 12000);
    };
    Pointer.init(this.canvas);
    // ?event=thief|fire|stars|balloons|rainbow|coins|ufo : déclenche un événement aléatoire tout de suite (après la fusion statique)
    const wanted = new URLSearchParams(location.search).get('event');
    if (wanted) ctx.randomEvents?.trigger(wanted);
    this.canvas.addEventListener('mousedown', () => void sfx.init());
    window.addEventListener('keydown', () => void sfx.init(), { once: true });
  }

  /** Paramètres d'URL : ?hour=21&weather=snow&pos=x,z,yawDeg&fly=1 (pratique pour partager un point de vue). */
  private applyUrlParams() {
    const q = new URLSearchParams(location.search);
    const env = this.ctx.env;
    if (q.has('hour')) env.hour = Number(q.get('hour'));
    if (q.has('weather')) env.setWeather(q.get('weather') as Weather);
    if (q.has('freeze')) env.hoursPerSecond = 0;
    if (q.has('pos')) {
      const [x, z, yaw = 0, y = 0] = q.get('pos')!.split(',').map(Number);
      this.player.pos.set(x, y, z);
      this.player.yaw = (yaw * Math.PI) / 180;
    }
    if (q.has('pitch')) this.player.pitch = (Number(q.get('pitch')) * Math.PI) / 180;
    if (q.has('fly')) this.player.flying = true;
  }

  /** Utilitaire de débogage / captures : téléporte le joueur (x, z, cap en degrés, inclinaison en degrés, altitude). */
  teleport(x: number, z: number, yawDeg = 0, pitchDeg = 0, y = 0) {
    this.player.pos.set(x, y, z);
    this.player.yaw = (yawDeg * Math.PI) / 180;
    this.player.pitch = (pitchDeg * Math.PI) / 180;
  }

  /** Débogage : se place face au n-ième habitant. */
  lookAtNpc(i: number, dist = 3.2) {
    const n = this.npcs!.list[i];
    const a = n.yaw;
    this.player.pos.set(n.x + Math.sin(a) * dist, n.pos.y, n.z + Math.cos(a) * dist);
    this.player.yaw = a;
    this.player.pitch = -0.1;
    return { name: n.name, role: n.role, x: n.x, z: n.z };
  }

  start() {
    this.last = performance.now();
    const loop = (now: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const raw = now - this.last;
      const dt = Math.min(Math.max(raw / 1000, 0), 0.1);
      this.last = now;
      this.frame(dt);
      this.perf?.tick(raw);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private lastFov = 70;

  private frame(dt: number) {
    if (this.resizePending) this.resize();
    // menu pause en solo : le temps s'arrête (en ligne, le village continue de vivre)
    if (this.pause?.isOpen && !this.multiplayer?.active) this.input.endFrame();
    else this.update(dt);
    if (Math.abs(this.camera.fov - this.lastFov) > 0.05) {
      this.lastFov = this.camera.fov;
      this.ctx.effects.resize(this.canvas.height, this.camera.fov);
    }
    this.checkFrozen?.();
    // sur mobile, la carte d'ombre n'est recalculée qu'une image sur deux
    if (this.lowEnd) this.renderer.shadowMap.needsUpdate = this.frameNo++ % 2 === 0;
    this.renderer.render(this.scene, this.camera);
    this.adaptResolution(dt);
  }

  /** Baisse la résolution quand le jeu rame (et la remonte quand il y a de la marge). */
  private adaptResolution(dt: number) {
    this.perfAcc += dt;
    this.perfFrames++;
    if (this.perfAcc < 1) return;
    const avg = this.perfAcc / this.perfFrames;
    this.perfAcc = 0;
    this.perfFrames = 0;
    this.perfClock += 1;
    let pr = this.pr;
    if (avg > 1 / 45) {
      pr = Math.max(this.prMin, pr * 0.85);
      // on vient de monter la résolution et ça rame : on arrête d'essayer pendant 45 s (sinon l'image pulse en boucle)
      if (this.perfClock - this.prLastUp < 8) this.prLockUntil = this.perfClock + 45;
    } else if (avg < 1 / 58 && this.perfClock >= this.prLockUntil) {
      pr = Math.min(this.prMax, pr * 1.08);
      if (pr > this.pr) this.prLastUp = this.perfClock;
    }
    if (Math.abs(pr - this.pr) > 0.04) {
      this.pr = pr;
      this.resizePending = true; // appliqué juste avant le prochain rendu (voir resizeHandler)
    }
  }

  /** Contexte de la liste des commandes (aide, menu pause) : seules les touches utilisables y figurent. */
  private controlsContext(): ControlsContext {
    const online = !!this.multiplayer?.active;
    return { online, admin: online && !!this.multiplayer?.admin, touch: this.input.touchMode };
  }

  /** Mode photo : masque l'interface, capture l'image du canvas et la télécharge en PNG. */
  private takePhoto() {
    this.hud.setVisible(false);
    this.renderer.render(this.scene, this.camera);
    this.canvas.toBlob((blob) => {
      this.hud.setVisible(true);
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `village-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      this.hud.toast('📸 Photo enregistrée dans vos téléchargements', 2500);
    }, 'image/png');
  }

  /** Touche U : ramène ma voiture à côté de moi (sauf pendant une course) et prévient les autres joueurs. */
  private callCar() {
    const { player, hud } = this;
    if (this.race && this.race.state !== 'idle') return hud.toast('🏁 Pas de téléportation de voiture pendant une course.', 2200);
    if (this.multiplayer?.racing) return hud.toast('🏁 Pas de téléportation de voiture pendant une course.', 2200);
    const r = player.summonCar();
    if (r.message) hud.toast(r.message, 2600);
    if (!r.done) return;
    hud.toast('🚗 Votre voiture est là !', 1800);
    this.multiplayer?.announceCarParked();
  }

  /** Avance la simulation d'un pas (sans rendu) : utilisé par la boucle de jeu et par les tests. */
  update(dt: number) {
    const { ctx, input, player, hud } = this;
    this.time += dt;

    // touches globales
    hud.renderHelp(this.controlsContext());
    Pointer.update(); // curseur masqué pendant le regard sans verrouillage
    if (input.pressed('help')) hud.toggleHelp();
    // N : grande carte · Maj+N : afficher ou masquer la minimap
    if (input.pressed('map')) {
      if (input.down('sprint') && !input.touchMode) hud.toggleMap();
      else this.bigmap.toggle();
    }
    // T, Y, R : le temps et la météo ne se règlent qu'en solo (en ligne, ils sont communs à tous : touches inactives)
    const online = !!this.multiplayer?.active;
    if (input.pressed('time') && !online) {
      this.timeSpeedIndex = (this.timeSpeedIndex + 1) % this.timeSpeeds.length;
      const f = this.timeSpeeds[this.timeSpeedIndex];
      ctx.env.hoursPerSecond = f / 25;
      hud.toast(f === 0 ? '⏸️ Temps arrêté' : f === 1 ? '⏱️ Temps normal' : `⏩ Temps x${f}`);
    }
    if (input.pressed('skipTime') && !online) {
      ctx.env.hour = (ctx.env.hour + 3) % 24;
      hud.toast(`🕒 ${ctx.env.clockText}`);
    }
    if (input.pressed('weather') && this.multiplayer?.homes?.decorating) {
      /* R fait tourner le meuble en mode décoration */
    } else if (input.pressed('weather') && !online) {
      const w = ctx.env.cycleWeather();
      hud.toast(`Météo : ${w === 'clear' ? 'dégagé' : w === 'rain' ? 'pluie' : 'neige'} ${WEATHER_ICON[w]}`);
    }
    if (input.pressed('horn') && !player.inCar) ctx.sfx.honk(player.pos);
    if (input.clicked() && !player.inCar && !this.multiplayer?.homes?.decorating) this.actions.use();
    this.actionBar.setVisible(!player.inCar && !this.multiplayer?.homes?.decorating);

    if (input.pressed('radio') && player.inCar) {
      const next = (ctx.sfx.radioStation + 1) % 4;
      ctx.sfx.setRadio(next);
      hud.toast(`📻 ${['Radio éteinte', '🎷 Jazz FM', '🪩 Disco 78', '🎻 Radio Classique'][next]}`, 2000);
    }
    if (!player.inCar && ctx.sfx.radioStation) ctx.sfx.setRadio(0);
    if (input.pressed('photo')) {
      this.takePhoto();
      ctx.game.emit('photo');
    }
    if (input.pressed('journal')) ctx.quests?.toggleJournal();
    // M : menu du son · Maj+M : couper / rétablir tout le son d'un coup
    if (input.pressed('sound')) {
      if (input.down('sprint') && !input.touchMode) {
        ctx.sfx.setMuted(!ctx.sfx.muted);
        hud.toast(ctx.sfx.muted ? '🔇 Son coupé' : '🔊 Son rétabli', 1800);
      } else this.soundPanel.toggle();
    }
    if (input.pressed('callCar')) this.callCar();
    ctx.sfx.night = ctx.env.night;
    player.update(dt);
    this.multiplayer?.update(dt);
    ctx.sfx.listener.copy(this.camera.position);
    player.updateInteractions();
    this.touch?.sync({ inCar: player.inCar, flying: player.flying, prompt: hud.promptVisible ? 'oui' : null, decorating: !!this.multiplayer?.homes?.decorating });
    // sous un toit (caméra ou joueur) : pas de pluie ni de neige
    const cam = this.camera.position;
    ctx.env.sheltered = underRoof(ctx, cam.x, cam.y, cam.z) || underRoof(ctx, player.pos.x, player.pos.y + 1, player.pos.z);
    ctx.env.update(dt, player.pos, this.camera);
    updateDayFill(ctx.env.night);
    const indoor = !!ctx.interiors?.inside || ctx.env.sheltered;
    ctx.sfx.setRain(ctx.env.weather === 'rain' && !indoor ? ctx.env.precip : 0);
    ctx.sfx.setWind(indoor ? 0 : 0.3 + ctx.env.precip * 0.7);
    for (const fn of ctx.updaters) fn(dt, this.time);
    ctx.effects.update(dt);

    hud.setClock(ctx.env.clockText, WEATHER_ICON[ctx.env.weather]);
    if (!this.bigmap.isOpen) this.minimap.draw();
    input.endFrame();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resizeHandler);
    this.input.dispose();
    this.touch?.dispose();
    this.multiplayer?.dispose();
    this.renderer.dispose();
  }

  /** utilisé par app.ts pour accéder à la voiture du joueur */
  setPlayerCar(car: PlayerCar) {
    this.player.setCar(car);
  }
}
