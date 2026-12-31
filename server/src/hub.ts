import {
  STARTING_MONEY,
  EVENT_GAP_MAX,
  EVENT_GAP_MIN,
  AVATAR_COUNT,
  CHAT_MAX_LENGTH,
  INTEREST_RADIUS,
  MAX_PLAYERS,
  MAX_QUEUE,
  MUSEUM_ITEMS,
  CAR_SLOTS,
  FOOT_TEAMS,
  FOOT_VIEW_RADIUS,
  PITCH,
  POSITION_RATE_HZ,
  PROTOCOL_VERSION,
  itemDef,
  freeCarSlot,
  ROD_DURABILITY,
  dayIndex,
  encodeSnap,
  mergeProgress,
  nicknameKey,
  normalizeNickname,
  parseClientMessage,
  validateNickname,
  type CarPose,
  type ClientMessage,
  type HelloMessage,
  type ItemStack,
  type PlayerInfo,
  type PlayerSnap,
  type PlayerState,
  type RejectReason,
  type ServerMessage,
  type FriendError,
  type FriendOp,
  type HomeError,
  type TradeError,
  type RideError,
  type WalletMessage,
} from '@rivecourt/shared';
import * as activities from './activities';
import { WorldClock } from './clock';
import * as economy from './economy';
import * as pets from './pets';
import { Festivals } from './festivals';
import { Football, Races, Rides, besideCar } from './minigames';
import {
  ADMIN_HELP,
  Moderation,
  PLAYER_HELP,
  isPlayerCommand,
  parseCommand,
  type AdminCommand,
} from './moderation';
import { Housing, type HomeResult } from './housing';
import { containsBannedWord, maskBannedWords } from './profanity';
import { TokenBucket } from './ratelimit';
import { LapBoard } from './laps';
import { Friends, Trades, VillageProject, type Trader } from './social';
import {
  MemoryStore,
  hashToken,
  newProfile,
  type HomeRecord,
  type Profile,
  type ProfileStore,
} from './store';

/** Une connexion, vue du Hub (le transport WebSocket l'implémente ; les tests utilisent une fausse connexion). */
export interface Connection {
  send(msg: ServerMessage): void;
  close(reason?: string): void;
}

export interface HubOptions {
  maxPlayers?: number;
  maxQueue?: number;
  now?: () => number;
  log?: (line: string) => void;
  /** stockage des profils (mémoire par défaut) */
  store?: ProfileStore;
  /** nombre maximal de nouveaux profils créés par heure et par adresse IP */
  maxNewProfilesPerHour?: number;
  /** tirages aléatoires (pêche, cueillette) : injectable pour les tests */
  rng?: () => number;
  /** objets donnés à un nouveau joueur (une canne à pêche par défaut) */
  starterKit?: ItemStack[];
  /** pièces d'un nouveau profil (`STARTING_MONEY` par défaut) */
  startingMoney?: number;
  /** empreintes (hashToken) des codes de récupération des administrateurs */
  adminHashes?: string[];
}

/** Informations sur la connexion fournies par le transport. */
export interface ConnectionMeta {
  ip?: string;
}

/** Ce que le transport reçoit en échange d'une connexion. */
export interface Handle {
  receive(raw: string): void;
  close(): void;
}

interface Session {
  conn: Connection;
  /** message à montrer au joueur juste après son arrivée (cadeau du rééquilibrage de l'économie…) */
  pendingNotice?: string;
  phase: 'new' | 'queued' | 'playing' | 'closed';
  hello?: HelloMessage;
  id: number;
  name: string;
  key: string;
  avatar: number;
  token: string;
  ip: string;
  /** profil persistant du joueur (chargé ou créé à la connexion) */
  profile?: Profile;
  /** administrateur (code de récupération listé dans ADMIN_TOKENS) */
  admin: boolean;
  /** dernière activité (message reçu autre que ping) */
  lastActive: number;
  /** dernière position reçue (absente tant que le joueur n'a rien envoyé) */
  pos?: PlayerSnap;
  /** vrai si le dernier instantané envoyé contenait des joueurs (pour envoyer une liste vide une fois, puis se taire) */
  sentPlayers: boolean;
  moveBucket: TokenBucket;
  chatBucket: TokenBucket;
  /** cueillettes : rafale limitée pour qu'un client ne puisse pas inonder le serveur */
  gatherBucket: TokenBucket;
  /** courrier : une lettre toutes les 30 s (2 en rafale) */
  mailBucket: TokenBucket;
  /** amis, émotes et échanges : limités pour qu'un client ne puisse pas inonder les autres joueurs */
  socialBucket: TokenBucket;
  emoteBucket: TokenBucket;
  /** effets visibles de tous (fusées, confettis…) */
  fxBucket: TokenBucket;
  /** tours de circuit et demandes d'événement */
  lapBucket: TokenBucket;
  /** demandes d'événement (quêtes) : une toutes les 30 s par joueur */
  eventBucket: TokenBucket;
  /** modifications d'une offre d'échange (le client les groupe, mais un script pourrait en envoyer des centaines) */
  offerBucket: TokenBucket;
  /** frappes dans le ballon */
  kickBucket: TokenBucket;
  /** sauvegarde de la progression (premiers pas, quêtes en cours) : quelques envois par minute suffisent */
  progressBucket: TokenBucket;
  /** voiture du joueur : où elle est garée (ou roule), et la place de parking qui lui a été attribuée */
  car?: CarPose;
  carSlot?: number;
  /** maison dans laquelle le joueur se trouve (il en est le visiteur ou le propriétaire) */
  viewing?: number;
  fishing?: activities.FishState;
  lastChat: { text: string; at: number } | null;
  mutedUntil: number;
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const REPORT_WINDOW_MS = 10 * 60_000;
const REPORT_MUTE_THRESHOLD = 3;
const MUTE_MS = 10 * 60_000;
const DUPLICATE_WINDOW_MS = 10_000;

/**
 * État du village multijoueur : joueurs connectés, file d'attente, chat, signalements, diffusion des positions.
 * Aucune dépendance réseau : tout passe par l'interface `Connection`.
 */
export class Hub {
  readonly clock: WorldClock;
  private readonly maxPlayers: number;
  private readonly maxQueue: number;
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private nextId = 1;
  private sessions = new Set<Session>();
  private players = new Map<number, Session>();
  private queue: Session[] = [];
  /** signalements : cible → (signaleur → date) */
  private reports = new Map<number, Map<number, number>>();
  private readonly store: ProfileStore;
  private readonly maxNewProfiles: number;
  private readonly rng: () => number;
  private readonly starterKit: ItemStack[];
  private readonly startingMoney: number;
  /** emplacements de cueillette, communs à tous les joueurs */
  private spots: activities.Spots;
  /** vitrines du musée : objet → pseudo du donateur (communes à tous les joueurs) */
  private exhibits = new Map<string, string>();
  private housing: Housing;
  private friends: Friends;
  private trades: Trades;
  private project: VillageProject;
  private rides = new Rides();
  private football: Football;
  private races: Races;
  private festivals: Festivals;
  /** dernière vérification des fêtes et des courses, et dernier envoi du classement ou du ballon au repos */
  private lastSlow = 0;
  private lastRacePush = 0;
  private lastBallIdle = 0;
  private moderation: Moderation;
  private readonly adminHashes: Set<string>;
  private readonly startedAt: number;
  /** créations de profils récentes par adresse IP (anti-abus) */
  private creations = new Map<string, number[]>();
  private readonly laps: LapBoard;
  /** prochain événement aléatoire du village, et le dernier lancé (ms) */
  private nextEventAt = 0;

  constructor(opts: HubOptions = {}, clock?: WorldClock) {
    this.maxPlayers = Math.min(opts.maxPlayers ?? MAX_PLAYERS, MAX_PLAYERS);
    this.maxQueue = opts.maxQueue ?? MAX_QUEUE;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => undefined);
    this.clock = clock ?? new WorldClock({ now: this.now });
    this.store = opts.store ?? new MemoryStore();
    this.maxNewProfiles = opts.maxNewProfilesPerHour ?? 10;
    this.rng = opts.rng ?? Math.random;
    this.starterKit = opts.starterKit ?? [{ id: 'rod', qty: 1, dur: ROD_DURABILITY }];
    this.startingMoney = opts.startingMoney ?? STARTING_MONEY;
    this.spots = new activities.Spots(this.now);
    for (const e of this.store.museum()) this.exhibits.set(e.item, e.donor);
    this.friends = new Friends(this.store);
    this.housing = new Housing(this.store, this.now, (a, b) => this.friends.areFriends(a, b));
    this.trades = new Trades(this.now);
    this.project = new VillageProject(this.store);
    this.laps = new LapBoard(this.store);
    this.nextEventAt = this.now() + 70_000 + this.rng() * 40_000;
    this.football = new Football(this.now);
    this.races = new Races(this.now);
    this.festivals = new Festivals(this.now, () => this.clock.season);
    this.moderation = new Moderation(this.store, this.now);
    this.adminHashes = new Set(opts.adminHashes ?? []);
    this.startedAt = this.now();
  }

  get online(): number {
    return this.players.size;
  }

  get queued(): number {
    return this.queue.length;
  }

  /** Enregistre une nouvelle connexion. */
  connect(conn: Connection, meta: ConnectionMeta = {}): Handle {
    const s: Session = {
      conn,
      phase: 'new',
      id: 0,
      name: '',
      key: '',
      avatar: 0,
      token: '',
      ip: meta.ip ?? 'inconnue',
      sentPlayers: false,
      moveBucket: new TokenBucket(30, 20, this.now),
      chatBucket: new TokenBucket(3, 1 / 1.5, this.now),
      gatherBucket: new TokenBucket(4, 1.5, this.now),
      mailBucket: new TokenBucket(2, 1 / 30, this.now),
      socialBucket: new TokenBucket(6, 1 / 2, this.now),
      emoteBucket: new TokenBucket(2, 1 / 2, this.now),
      fxBucket: new TokenBucket(8, 4, this.now),
      lapBucket: new TokenBucket(2, 1 / 10, this.now),
      eventBucket: new TokenBucket(1, 1 / 30, this.now),
      offerBucket: new TokenBucket(8, 2, this.now),
      kickBucket: new TokenBucket(4, 5, this.now),
      progressBucket: new TokenBucket(10, 1 / 2, this.now),
      lastChat: null,
      mutedUntil: 0,
      admin: false,
      lastActive: this.now(),
    };
    this.sessions.add(s);
    return {
      receive: (raw) => this.onMessage(s, raw),
      close: () => this.onClose(s),
    };
  }

  // ---------- messages entrants ----------

  private onMessage(s: Session, raw: string) {
    if (s.phase === 'closed') return;
    const msg = parseClientMessage(raw);
    if (!msg) return this.reject(s, 'protocol');
    if (msg.t === 'hello') {
      if (s.phase !== 'new') return this.reject(s, 'protocol');
      return this.onHello(s, msg);
    }
    if (msg.t === 'ping') return s.conn.send({ t: 'pong', n: msg.n });
    if (s.phase !== 'playing') return; // en file d'attente ou pas encore présenté : on ignore
    s.lastActive = this.now();
    this.onGameMessage(s, msg);
  }

  private onGameMessage(s: Session, msg: Exclude<ClientMessage, HelloMessage>) {
    switch (msg.t) {
      case 'move':
        if (!s.moveBucket.take()) return;
        s.pos = { id: s.id, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, st: msg.st as PlayerState };
        // en voiture, c'est la voiture qui roule : sa position est celle du joueur
        if (msg.st === 'car') s.car = { x: msg.x, z: msg.z, h: msg.yaw };
        // un passager qui n'est plus assis (il a repris la main) quitte la voiture
        if (msg.st !== 'ride' && this.rides.seatOf(s.id)) this.leaveRide(s, false);
        if (this.races.move(s.id, msg.x, msg.z, msg.st === 'car')) this.lastRacePush = 0;
        return;
      case 'park': {
        if (!s.moveBucket.take()) return;
        s.car = { x: msg.x, z: msg.z, h: msg.h };
        this.broadcast({ t: 'car', car: { id: s.id, ...s.car } });
        return;
      }
      case 'spend':
        return this.wallet(s, economy.spend(s.profile!, msg.amount));
      case 'earn':
        return this.wallet(s, economy.earn(s.profile!, msg.source, msg.amount, this.now()));
      case 'collect':
        return this.wallet(s, economy.collect(s.profile!, msg.coin));
      case 'progress': {
        if (!s.progressBucket.take()) return;
        const p = s.profile!;
        p.progress = mergeProgress(p.progress, msg.progress, p.questsDone);
        return this.persist(s);
      }
      case 'buy':
        return this.wallet(s, economy.buy(s.profile!, msg.shop, msg.item), msg.rid);
      case 'sellItem':
        if (!s.offerBucket.take()) return this.wallet(s, { ok: false, error: 'cooldown' }, msg.rid);
        return this.wallet(
          s,
          economy.sellItem(s.profile!, msg.item, msg.qty, dayIndex(this.now())),
          msg.rid,
        );
      case 'sell':
        return this.wallet(s, economy.sell(s.profile!, msg.shop, dayIndex(this.now())), msg.rid);
      case 'gather': {
        if (!s.gatherBucket.take()) return;
        const r = activities.gather(
          this.actor(s),
          this.spots,
          msg.spot,
          this.rng(),
          this.clock.hour(),
          this.clock.weather,
        );
        // fête de la cueillette : une pièce de plus par récolte (plafonnée)
        const bonus = r.ok ? this.festivals.harvested(s.profile!.tokenHash, s.name) : 0;
        if (bonus) s.profile!.money += bonus;
        this.wallet(s, r);
        if (bonus) s.conn.send(this.festivals.message(s.profile!.tokenHash));
        return;
      }
      case 'cook': {
        if (!activities.nearCampfire(this.actor(s)))
          return this.wallet(s, { ok: false, error: 'far' }, msg.rid);
        return this.wallet(s, economy.cook(s.profile!, msg.recipe), msg.rid);
      }
      case 'donate':
        return this.onDonate(s, msg.item, msg.rid);
      case 'claim':
        return msg.move ? this.onMove(s, msg.plot) : this.onClaim(s, msg.plot);
      case 'release':
        return this.onRelease(s);
      case 'visit':
        return this.onVisit(s, msg.plot);
      case 'leaveHome':
        s.viewing = undefined;
        return;
      case 'place':
        return this.homeEdit(
          s,
          'place',
          this.housing.place(s.profile!, msg.item, msg.x, msg.z, msg.rot, msg.y),
        );
      case 'pickup':
        return this.homeEdit(s, 'pickup', this.housing.pickup(s.profile!, msg.uid));
      case 'moveFurniture':
        return this.homeEdit(
          s,
          'moveFurniture',
          this.housing.moveFurniture(s.profile!, msg.uid, msg.x, msg.z, msg.rot, msg.y),
          false,
        );
      case 'settings':
        return this.homeEdit(
          s,
          'settings',
          this.housing.settings(s.profile!, msg.perm, msg.allowed),
          false,
        );
      case 'adopt':
        return this.onAdopt(s, msg.kind, msg.rid);
      case 'mail':
        return this.onMail(s, msg.plot, msg.text, msg.item);
      case 'mailTake': {
        const r = this.housing.takeMail(s.profile!, msg.id);
        if (!r.ok) return this.homeResult(s, 'mailTake', r);
        this.pushMailbox(s.profile!.tokenHash);
        return this.wallet(s, r.item ? { ok: true, item: r.item } : { ok: true });
      }
      case 'mailDelete': {
        const r = this.housing.deleteMail(s.profile!, msg.id);
        if (!r.ok) return this.homeResult(s, 'mailDelete', r);
        return this.pushMailbox(s.profile!.tokenHash);
      }
      case 'friend':
        return this.onFriend(s, msg.op, msg.name);
      case 'tpfriend':
        return this.onTpFriend(s, msg.id);
      case 'emote':
        if (!s.emoteBucket.take()) return;
        return this.broadcast({ t: 'emote', id: s.id, name: msg.name });
      case 'lap':
        if (!s.lapBucket.take()) return;
        if (this.laps.submit(s.name, s.profile!.tokenHash, msg.time, this.now()))
          this.broadcast({ t: 'laps', records: this.laps.records() });
        return;
      case 'fx': {
        // relayé aux autres : seulement près du joueur (on ne tire pas une fusée à l'autre bout du village)
        if (!s.fxBucket.take() || !s.pos) return;
        const [x, , z] = msg.o;
        if (msg.kind !== 'show' && Math.hypot(x - s.pos.x, z - s.pos.z) > 12) return;
        return this.broadcast({ t: 'fx', id: s.id, kind: msg.kind, o: msg.o, d: msg.d }, s);
      }
      case 'event':
        // une quête lance l'événement : tout le village le voit (une demande toutes les 30 s par joueur ; elle passe
        // même juste après un événement automatique, sinon la quête resterait sans voleur ni feu)
        if (!s.eventBucket.take()) return;
        return this.startEvent(msg.id);
      case 'trade':
        return this.onTrade(s, msg.op, msg.id);
      case 'offer':
        return this.onOffer(s, msg.items, msg.coins);
      case 'fund':
        return this.onFund(s, msg.amount);
      case 'ride':
        return this.onRide(s, msg.op, msg.id);
      case 'kick':
        return this.onKick(s, msg.dx, msg.dz, msg.p);
      case 'race':
        return this.onRace(s, msg.op);
      case 'fish':
        return this.onFish(s, msg.op);
      case 'chat':
        return this.onChat(s, msg.text);
      case 'report':
        return this.onReport(s, msg.id, msg.reason);
      default:
        return;
    }
  }

  private onHello(s: Session, msg: HelloMessage) {
    if (msg.v !== PROTOCOL_VERSION)
      return this.reject(s, 'version', `serveur : v${PROTOCOL_VERSION}`);
    const name = normalizeNickname(msg.name);
    if (validateNickname(name) !== null) return this.reject(s, 'bad-nickname');
    if (containsBannedWord(name)) return this.reject(s, 'forbidden-nickname');
    const key = nicknameKey(name);

    // même navigateur qui se reconnecte (coupure réseau) : l'ancienne session est remplacée
    for (const other of [...this.sessions]) {
      if (other !== s && other.token === msg.token && other.phase !== 'closed')
        this.drop(other, 'Session remplacée par une nouvelle connexion');
    }
    // pseudo déjà pris par quelqu'un d'autre ?
    for (const other of this.sessions) {
      if (other !== s && other.phase !== 'closed' && other.phase !== 'new' && other.key === key)
        return this.reject(s, 'nickname-taken');
    }

    const avatar = msg.avatar < 0 || msg.avatar >= AVATAR_COUNT ? 0 : msg.avatar;
    const ban = this.moderation.banOf(hashToken(msg.token), s.ip);
    if (ban) return this.reject(s, 'banned', banText(ban.until, ban.reason));
    const profile = this.loadProfile(s, msg.token, name, key, avatar);
    if (!profile) return;
    s.admin = this.adminHashes.has(profile.tokenHash);
    s.hello = msg;
    s.profile = profile;
    s.name = profile.name;
    s.key = profile.nameKey;
    s.avatar = profile.avatar;
    s.token = msg.token;

    if (this.players.size < this.maxPlayers) return this.admit(s);
    if (this.queue.length >= this.maxQueue) return this.reject(s, 'full');
    s.phase = 'queued';
    this.queue.push(s);
    this.sendQueuePositions();
  }

  /**
   * Retrouve le profil du jeton, ou en crée un. Un joueur connu peut changer de pseudo si le nouveau est libre ;
   * un pseudo appartient à un seul profil. Renvoie `undefined` (après avoir refusé la connexion) en cas de conflit.
   */
  private loadProfile(
    s: Session,
    token: string,
    name: string,
    key: string,
    avatar: number,
  ): Profile | undefined {
    const hash = hashToken(token);
    const now = this.now();
    const existing = this.store.findByToken(hash);
    if (existing) {
      if (existing.nameKey !== key) {
        if (this.store.isNameTaken(key, hash)) return void this.reject(s, 'nickname-taken');
        existing.nameKey = key;
      }
      // même pseudo à l'accent ou à la majuscule près : on prend la graphie demandée
      existing.name = name;
      if (this.housing.rename(hash, name)) this.broadcastHomes();
      this.laps.rename(hash, name);
      existing.avatar = avatar;
      existing.lastSeen = now;
      const bonus = economy.upgradeEconomy(existing, now, false, this.startingMoney);
      if (bonus > 0)
        s.pendingNotice = `🪙 Les récompenses ont été revues : vous recevez ${bonus} pièces (cadeau d'accueil et quêtes déjà terminées).`;
      this.store.save(existing);
      return existing;
    }
    if (this.store.isNameTaken(key)) return void this.reject(s, 'nickname-taken');
    // limite la création de profils par adresse (sinon un script pourrait remplir la base)
    const recent = (this.creations.get(s.ip) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= this.maxNewProfiles) return void this.reject(s, 'rate-limited');
    const profile = newProfile(hash, name, key, avatar, now);
    profile.inventory = structuredClone(this.starterKit);
    economy.upgradeEconomy(profile, now, true, this.startingMoney);
    if (!this.store.create(profile)) return void this.reject(s, 'nickname-taken');
    recent.push(now);
    this.creations.set(s.ip, recent);
    this.log(`+ nouveau profil : ${name}`);
    return profile;
  }

  private admit(s: Session) {
    s.phase = 'playing';
    s.id = this.nextId++;
    this.players.set(s.id, s);
    // voiture : dernière place connue, sinon la première place libre du parking
    if (s.profile!.car) s.car = { ...s.profile!.car };
    else {
      const taken = new Set(
        [...this.players.values()]
          .map((p) => p.carSlot)
          .filter((n): n is number => n !== undefined),
      );
      s.carSlot = freeCarSlot(taken);
      s.car = { ...CAR_SLOTS[s.carSlot]! };
    }
    const info = this.info(s);
    s.conn.send({
      t: 'welcome',
      id: s.id,
      name: s.name,
      admin: s.admin,
      players: [...this.players.values()].map((p) => this.info(p)),
      max: this.maxPlayers,
      hour: this.clock.hour(),
      hps: this.clock.hps,
      weather: this.clock.weather,
      season: this.clock.season,
      money: s.profile!.money,
      inventory: s.profile!.inventory,
      storage: s.profile!.storage ?? [],
      collected: s.profile!.collected,
      spawn: s.profile!.pos,
      depleted: this.spots.depleted(),
      collection: s.profile!.collection,
      questsDone: s.profile!.questsDone,
      progress: s.profile!.progress,
      museum: this.exhibitList(),
      homes: this.housing.summaries(),
      myHome: this.housing.byOwner(s.profile!.tokenHash)?.plot ?? null,
      mailbox: this.housing.mailbox(s.profile!.tokenHash),
      car: s.car,
      cars: [...this.players.values()]
        .filter((p) => p !== s && p.car)
        .map((p) => ({ id: p.id, ...p.car! })),
      friends: this.friendsState(s),
      project: this.project.state(),
      laps: this.laps.records(),
    });
    this.broadcast({ t: 'join', player: info }, s);
    this.broadcast({ t: 'car', car: { id: s.id, ...s.car } }, s);
    this.presenceChanged(s, 'arrive');
    s.conn.send(this.festivals.message(s.profile!.tokenHash));
    s.conn.send(this.ballMessage());
    const race = this.races.view();
    if (race) s.conn.send({ t: 'race', state: race });
    if (s.pendingNotice) {
      this.notice(s, s.pendingNotice);
      s.pendingNotice = undefined;
    }
    this.log(`+ ${s.name} (#${s.id}) — ${this.players.size}/${this.maxPlayers}`);
  }

  private onChat(s: Session, rawText: string) {
    const now = this.now();
    if (now < s.mutedUntil)
      return this.notice(s, 'Vous êtes réduit au silence pour quelques minutes.');
    // espaces et caractères de contrôle nettoyés
    const clean = rawText
      .replace(CONTROL_CHARS, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, CHAT_MAX_LENGTH);
    if (!clean) return;
    if (!s.chatBucket.take()) return this.notice(s, 'Doucement ! Vous écrivez trop vite.');
    const cmd = parseCommand(clean, (n) => this.isKnownName(n));
    if (cmd) return this.onCommand(s, cmd);
    if (s.lastChat && s.lastChat.text === clean && now - s.lastChat.at < DUPLICATE_WINDOW_MS)
      return this.notice(s, 'Message déjà envoyé.');
    s.lastChat = { text: clean, at: now };
    const text = maskBannedWords(clean);
    this.broadcast({ t: 'chat', id: s.id, name: s.name, text });
  }

  private onReport(s: Session, targetId: number, reason: string) {
    const target = this.players.get(targetId);
    if (!target || target === s) return;
    const now = this.now();
    let byReporter = this.reports.get(targetId);
    if (!byReporter) this.reports.set(targetId, (byReporter = new Map()));
    // on oublie les signalements trop anciens
    for (const [reporter, at] of byReporter)
      if (now - at > REPORT_WINDOW_MS) byReporter.delete(reporter);
    if (byReporter.has(s.id)) return this.notice(s, 'Vous avez déjà signalé ce joueur.');
    byReporter.set(s.id, now);
    this.moderation.record({
      by: s.name,
      action: 'report',
      target: target.name,
      detail: reason.slice(0, 100),
    });
    this.log(
      `! signalement : ${s.name} (#${s.id}) → ${target.name} (#${target.id}) : ${reason.slice(0, 100)}`,
    );
    this.notice(s, `Merci, ${target.name} a été signalé.`);
    if (byReporter.size >= REPORT_MUTE_THRESHOLD && now >= target.mutedUntil) {
      target.mutedUntil = now + MUTE_MS;
      this.moderation.record({
        by: 'automatique',
        action: 'mute',
        target: target.name,
        detail: `${byReporter.size} signalements`,
      });
      this.log(
        `! ${target.name} (#${target.id}) réduit au silence (${byReporter.size} signalements)`,
      );
      this.notice(
        target,
        'Plusieurs joueurs vous ont signalé : le chat est désactivé pour 10 minutes.',
      );
    }
  }

  // ---------- administration ----------

  private findPlayer(name: string): Session | undefined {
    const key = nicknameKey(normalizeNickname(name));
    for (const p of this.players.values()) if (p.key === key) return p;
    return undefined;
  }

  /** Un texte est-il le pseudo d'un joueur en ligne, d'un profil connu ou d'un banni ? (pseudos à espaces dans les commandes) */
  private isKnownName(name: string): boolean {
    const key = nicknameKey(normalizeNickname(name));
    if (this.findPlayer(name) || this.store.findByName(key)) return true;
    return this.moderation.banList().some((b) => nicknameKey(normalizeNickname(b.name)) === key);
  }

  private onCommand(s: Session, c: AdminCommand) {
    const say = (text: string) => this.notice(s, text);
    // un joueur ordinaire ne connaît que /help et /who : le reste ne lui est même pas signalé
    if (!s.admin && !isPlayerCommand(c))
      return say('Commande inconnue : tapez /help pour la liste.');
    const target = 'name' in c ? this.findPlayer(c.name) : undefined;
    const offline = () => say(`Aucun joueur « ${'name' in c ? c.name : ''} » en ligne.`);
    switch (c.cmd) {
      case 'help': {
        say('Commandes :');
        for (const line of PLAYER_HELP) say(line);
        if (s.admin) {
          say('Administration :');
          for (const line of ADMIN_HELP) say(line);
        }
        return;
      }
      case 'usage':
        return say(`Utilisation : ${c.text}`);
      case 'unknown':
        return say(`Commande inconnue : /${c.word} (tapez /help)`);
      case 'who':
        if (!s.admin)
          return say(
            `En ligne (${this.players.size}/${this.maxPlayers}) : ${[...this.players.values()].map((p) => p.name).join(', ')}`,
          );
        return say(
          [...this.players.values()]
            .map((p) => {
              const idle = Math.round((this.now() - p.lastActive) / 60_000);
              const at = p.pos ? `${Math.round(p.pos.x)},${Math.round(p.pos.z)}` : '?';
              return `${p.name} #${p.id} (${p.ip}, ${at}${idle ? `, inactif ${idle} min` : ''})`;
            })
            .join(' · ') + (this.queue.length ? ` — file : ${this.queue.length}` : ''),
        );
      case 'announce':
        this.moderation.record({ by: s.name, action: 'announce', detail: c.text });
        this.log(`📢 annonce de ${s.name} : ${c.text}`);
        return this.broadcast({ t: 'notice', text: `📢 ${c.text}` });
      case 'mute':
        if (!target) return offline();
        target.mutedUntil = this.now() + c.minutes * 60_000;
        this.moderation.record({
          by: s.name,
          action: 'mute',
          target: target.name,
          detail: `${c.minutes} min`,
        });
        this.notice(target, `La modération a désactivé votre chat pour ${c.minutes} minutes.`);
        return say(`🔇 ${target.name} réduit au silence ${c.minutes} min.`);
      case 'unmute':
        if (!target) return offline();
        target.mutedUntil = 0;
        this.moderation.record({ by: s.name, action: 'unmute', target: target.name });
        this.notice(target, 'Votre chat est de nouveau actif.');
        return say(`🔈 ${target.name} peut de nouveau écrire.`);
      case 'kick':
        if (!target) return offline();
        if (target === s) return say('Vous ne pouvez pas vous expulser vous-même.');
        this.moderation.record({
          by: s.name,
          action: 'kick',
          target: target.name,
          detail: c.reason,
        });
        this.log(`! ${s.name} expulse ${target.name} : ${c.reason}`);
        this.reject(target, 'kicked', `Raison : ${c.reason}.`);
        return say(`👢 ${target.name} expulsé.`);
      case 'ban': {
        const profile =
          target?.profile ?? this.store.findByName(nicknameKey(normalizeNickname(c.name)));
        if (!profile) return say(`Aucun profil « ${c.name} ».`);
        if (profile.tokenHash === s.profile!.tokenHash)
          return say('Vous ne pouvez pas vous bannir vous-même.');
        const until = c.hours > 0 ? this.now() + c.hours * 3_600_000 : 0;
        this.moderation.ban({
          hash: profile.tokenHash,
          name: profile.name,
          ...(target ? { ip: target.ip } : {}),
          until,
          reason: c.reason,
          by: s.name,
        });
        this.log(`! ${s.name} bannit ${profile.name} (${c.hours || 'définitif'} h) : ${c.reason}`);
        if (target) this.reject(target, 'banned', banText(until, c.reason));
        return say(`⛔ ${profile.name} banni ${c.hours ? `${c.hours} h` : 'définitivement'}.`);
      }
      case 'unban':
        return say(
          this.moderation.unban((n) => nicknameKey(normalizeNickname(n)), c.name, s.name)
            ? `✅ ${c.name} n'est plus banni.`
            : `${c.name} n'était pas banni.`,
        );
      case 'bans': {
        const list = this.moderation.banList();
        return say(
          list.length
            ? list
                .map(
                  (b) =>
                    `${b.name} (${b.until ? `jusqu'au ${new Date(b.until).toLocaleString('fr-FR')}` : 'définitif'}, ${b.reason})`,
                )
                .join(' · ')
            : 'Aucun bannissement en cours.',
        );
      }
      case 'reports': {
        const list = this.moderation.log(10, 'report');
        return say(
          list.length
            ? list.map((e) => `${e.by} → ${e.target} : ${e.detail ?? ''}`).join(' · ')
            : 'Aucun signalement récent.',
        );
      }
      case 'goto': {
        if (!target?.pos) return offline();
        const p = target.pos;
        s.pos = {
          id: s.id,
          x: p.x + 1.5,
          y: p.y,
          z: p.z + 1.5,
          yaw: p.yaw,
          st: 'idle' as PlayerState,
        };
        return s.conn.send({ t: 'teleport', x: p.x + 1.5, y: p.y, z: p.z + 1.5, yaw: p.yaw });
      }
      case 'give': {
        const profile =
          target?.profile ?? this.store.findByName(nicknameKey(normalizeNickname(c.name)));
        if (!profile) return say(`Aucun profil « ${c.name} ».`);
        this.moderation.record({
          by: s.name,
          action: 'give',
          target: profile.name,
          detail: `${c.amount} pièces`,
        });
        this.reward(profile.tokenHash, c.amount);
        if (target) this.notice(target, `🎁 La modération vous offre ${c.amount} 🪙.`);
        return say(`🎁 ${c.amount} 🪙 versées à ${profile.name}.`);
      }
    }
  }

  /** État du serveur pour la supervision (route HTTP protégée `/admin/status`). */
  status() {
    const now = this.now();
    const mem = process.memoryUsage();
    return {
      uptime: Math.round((now - this.startedAt) / 1000),
      online: this.players.size,
      queued: this.queue.length,
      memoryMb: Math.round(mem.rss / 1_048_576),
      heapMb: Math.round(mem.heapUsed / 1_048_576),
      season: this.clock.season,
      weather: this.clock.weather,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        ip: p.ip,
        admin: p.admin,
        idleSeconds: Math.round((now - p.lastActive) / 1000),
        pos: p.pos ? { x: Math.round(p.pos.x), z: Math.round(p.pos.z), st: p.pos.st } : null,
      })),
      bans: this.moderation.banList(),
      log: this.moderation.log(50),
    };
  }

  /**
   * Libère les maisons des joueurs absents depuis `days` jours (les meubles reviennent dans leurs poches).
   * Renvoie le nombre de maisons libérées.
   */
  releaseInactiveHomes(days: number): number {
    const limit = this.now() - days * 86_400_000;
    let freed = 0;
    for (const home of this.housing.all()) {
      if (this.playerByHash(home.ownerHash)) continue;
      const owner = this.store.findByToken(home.ownerHash);
      if (owner && owner.lastSeen > limit) continue;
      if (owner) {
        // ce qui ne tient pas dans ses poches l'attend au garde-meuble : la libération n'échoue jamais
        const r = this.housing.release(owner);
        if (!r.ok) continue;
        this.store.save(owner);
      } else this.housing.drop(home.plot);
      freed++;
      this.log(
        `🏠 maison n°${home.plot} libérée (${home.owner} absent depuis plus de ${days} jours)`,
      );
    }
    if (freed) this.broadcastHomes();
    return freed;
  }

  // ---------- fermeture ----------

  private onClose(s: Session) {
    if (s.phase === 'closed') return;
    const wasPlaying = s.phase === 'playing';
    const wasQueued = s.phase === 'queued';
    s.phase = 'closed';
    this.sessions.delete(s);
    if (wasQueued) {
      this.queue = this.queue.filter((q) => q !== s);
      this.sendQueuePositions();
    }
    if (wasPlaying) {
      this.persist(s);
      this.players.delete(s.id);
      this.reports.delete(s.id);
      for (const byReporter of this.reports.values()) byReporter.delete(s.id);
      this.broadcast({ t: 'leave', id: s.id });
      this.endTrade(s.id, 'cancelled');
      this.onLeaveMinigames(s);
      this.presenceChanged(s, 'leave');
      this.log(`- ${s.name} (#${s.id}) — ${this.players.size}/${this.maxPlayers}`);
      this.admitNext();
    }
  }

  /** Ferme une session de force (remplacée, expulsée). */
  private drop(s: Session, reason: string) {
    s.conn.send({ t: 'notice', text: reason });
    s.conn.close(reason);
    this.onClose(s);
  }

  private admitNext() {
    while (this.players.size < this.maxPlayers && this.queue.length) {
      const next = this.queue.shift()!;
      this.admit(next);
    }
    this.sendQueuePositions();
  }

  private sendQueuePositions() {
    this.queue.forEach((q, i) =>
      q.conn.send({ t: 'queued', position: i + 1, size: this.queue.length }),
    );
  }

  // ---------- diffusion ----------

  /** Répond à une opération économique : état du portefeuille et des poches, sauvegardé tout de suite si elle a réussi. */
  private wallet(s: Session, result: economy.EcoResult, rid?: number) {
    const p = s.profile!;
    if (result.ok) this.persist(s);
    const msg: WalletMessage = {
      t: 'wallet',
      money: p.money,
      inventory: p.inventory,
      storage: p.storage ?? [],
      ok: result.ok,
    };
    if (rid !== undefined) msg.rid = rid;
    if (result.ok && result.item) msg.item = result.item;
    if (result.ok && result.gained !== undefined) msg.gained = result.gained;
    if (result.ok && result.isNew) msg.isNew = true;
    if (result.ok && result.pet) msg.pet = result.pet;
    if (result.ok && result.broken) {
      msg.broken = true;
      if (result.tool) msg.tool = result.tool;
    }
    if (!result.ok) msg.error = result.error;
    s.conn.send(msg);
  }

  // ---------- maisons ----------

  private homeResult(
    s: Session,
    op: string,
    r: { ok: boolean; error?: HomeError; stored?: number },
    plot?: number,
    rid?: number,
  ) {
    s.conn.send({
      t: 'homeResult',
      op,
      ok: r.ok,
      ...(r.ok && r.stored ? { stored: r.stored } : {}),
      ...(r.ok ? {} : { error: r.error }),
      ...(plot !== undefined ? { plot } : {}),
      ...(rid !== undefined ? { rid } : {}),
    });
  }

  /** Renvoie les poches à jour (sans annonce) après une opération qui les a modifiées. */
  private sendInventory(s: Session) {
    this.wallet(s, { ok: true });
  }

  private broadcastHomes() {
    this.broadcast({ t: 'homes', homes: this.housing.summaries() });
  }

  /** Envoie le contenu d'une maison à son propriétaire et à ceux qui s'y trouvent. */
  private pushHome(home: HomeRecord) {
    for (const t of this.players.values()) {
      const mine = t.profile?.tokenHash === home.ownerHash;
      if (mine || t.viewing === home.plot)
        t.conn.send({ t: 'home', view: this.viewOf(home, t.profile!.tokenHash) });
    }
  }

  private pushMailbox(ownerHash: string) {
    const mails = this.housing.mailbox(ownerHash);
    for (const t of this.players.values())
      if (t.profile?.tokenHash === ownerHash) t.conn.send({ t: 'mailbox', mails });
  }

  private onClaim(s: Session, plot: number) {
    const r = this.housing.claim(s.profile!, plot);
    if (!r.ok) return this.homeResult(s, 'claim', r, plot);
    this.log(`🏠 ${s.name} emménage dans la maison n°${plot}`);
    this.sendInventory(s);
    this.broadcastHomes();
    this.homeResult(s, 'claim', r, plot);
    this.pushMailbox(s.profile!.tokenHash);
    this.pushHome(r.home);
  }

  private onRelease(s: Session) {
    const r = this.housing.release(s.profile!);
    if (!r.ok) return this.homeResult(s, 'release', r);
    this.sendInventory(s);
    this.broadcastHomes();
    this.homeResult(s, 'release', r, r.home.plot);
    this.evictVisitors(r.home.plot);
  }

  /** Déménagement : l'ancienne maison est libérée (meubles rendus), la nouvelle attribuée. */
  private onMove(s: Session, plot: number) {
    const r = this.housing.move(s.profile!, plot);
    if (!r.ok) return this.homeResult(s, 'claim', r, plot);
    this.log(`🏠 ${s.name} déménage de la maison n°${r.old.plot} à la n°${plot}`);
    this.sendInventory(s);
    this.broadcastHomes();
    this.homeResult(s, 'release', { ok: true, stored: r.stored }, r.old.plot);
    this.evictVisitors(r.old.plot);
    this.homeResult(s, 'claim', r, plot);
    this.pushMailbox(s.profile!.tokenHash);
    this.pushHome(r.home);
  }

  /** Ceux qui visitaient une maison libérée sont reconduits dehors. */
  private evictVisitors(plot: number) {
    for (const t of this.players.values()) {
      if (t.viewing !== plot) continue;
      t.viewing = undefined;
      this.homeResult(t, 'evicted', { ok: false, error: 'unknown' }, plot);
    }
  }

  private onVisit(s: Session, plot: number) {
    const r = this.housing.visit(plot, s.profile!.tokenHash, s.name);
    if (!r.ok) return this.homeResult(s, 'visit', r, plot);
    s.viewing = plot;
    s.conn.send({ t: 'home', view: this.viewOf(r.home, s.profile!.tokenHash) });
  }

  /** Maison telle que la voit `viewerHash`, avec les animaux de son propriétaire (en ligne ou non). */
  private viewOf(home: HomeRecord, viewerHash: string) {
    const owner =
      this.playerByHash(home.ownerHash)?.profile ?? this.store.findByToken(home.ownerHash);
    return this.housing.view(home, viewerHash, owner?.pets ?? []);
  }

  /** Adoption d'un animal : débit, ajout au profil, puis la maison est renvoyée à ceux qui s'y trouvent. */
  private onAdopt(s: Session, kind: string, rid: number) {
    if (!s.offerBucket.take()) return this.wallet(s, { ok: false, error: 'cooldown' }, rid);
    const hasHome = !!this.housing.byOwner(s.profile!.tokenHash);
    const r = pets.adopt(s.profile!, hasHome, kind, this.rng());
    this.wallet(s, r, rid);
    if (!r.ok) return;
    this.log(`🐾 ${s.name} adopte ${r.pet?.name} (${kind})`);
    const home = this.housing.byOwner(s.profile!.tokenHash);
    if (home) this.pushHome(home);
  }

  /** Suite d'une pose, d'un rangement ou d'un réglage : poches (si besoin) et maison mises à jour pour tous les présents. */
  private homeEdit(s: Session, op: string, r: HomeResult<{ home: HomeRecord }>, inventory = true) {
    if (!r.ok) return this.homeResult(s, op, r);
    if (inventory) this.sendInventory(s);
    this.pushHome(r.home);
    this.homeResult(s, op, r, r.home.plot);
  }

  private onMail(s: Session, plot: number, text: string, item?: string) {
    if (!s.mailBucket.take())
      return this.homeResult(s, 'mail', { ok: false, error: 'cooldown' }, plot);
    const r = this.housing.sendMail(s.profile!, plot, text, item);
    if (!r.ok) return this.homeResult(s, 'mail', r, plot);
    if (item) this.sendInventory(s);
    this.pushMailbox(r.toHash);
    this.homeResult(s, 'mail', r, plot);
  }

  // ---------- amis, échanges, projet du village ----------

  private playerByHash(hash: string): Session | undefined {
    for (const p of this.players.values()) if (p.profile?.tokenHash === hash) return p;
    return undefined;
  }

  private friendsState(s: Session) {
    return this.friends.state(s.profile!.tokenHash, (h) => this.playerByHash(h)?.id);
  }

  private pushFriends(s: Session | undefined) {
    if (s) s.conn.send({ t: 'friends', state: this.friendsState(s) });
  }

  /** Un joueur arrive ou part : ses amis en ligne voient leur liste se mettre à jour. */
  private presenceChanged(s: Session, what: 'arrive' | 'leave') {
    for (const h of this.friends.friendHashes(s.profile!.tokenHash)) {
      const f = this.playerByHash(h);
      if (!f || f === s) continue;
      this.pushFriends(f);
      if (what === 'arrive') this.notice(f, `👋 ${s.name} est en ligne.`);
    }
  }

  private friendResult(
    s: Session,
    op: FriendOp | 'tp',
    r: { ok: boolean; error?: FriendError },
    name?: string,
  ) {
    s.conn.send({
      t: 'friendResult',
      op,
      ok: r.ok,
      ...(r.ok ? {} : { error: r.error }),
      ...(name !== undefined ? { name } : {}),
    });
  }

  private onFriend(s: Session, op: FriendOp, name: string) {
    if (!s.socialBucket.take()) return this.notice(s, 'Doucement !');
    const me = s.profile!;
    const r =
      op === 'request'
        ? this.friends.request(me, name)
        : op === 'accept'
          ? this.friends.accept(me, name)
          : op === 'decline'
            ? this.friends.decline(me, name)
            : this.friends.remove(me, name);
    if (!r.ok) return this.friendResult(s, op, r, name);
    const other = this.playerByHash(r.other.tokenHash);
    this.friendResult(s, op, r, r.other.name);
    this.pushFriends(s);
    this.pushFriends(other);
    if (other) {
      if (op === 'request' && !r.accepted) this.notice(other, `🤝 ${s.name} vous demande en ami.`);
      else if (r.accepted) this.notice(other, `🤝 ${s.name} et vous êtes maintenant amis !`);
      else if (op === 'remove') this.notice(other, `${s.name} vous a retiré de sa liste d'amis.`);
    }
  }

  /** Rejoindre un ami en ligne : il doit être dehors, comme vous (les bâtiments sont loin de la carte). */
  private onTpFriend(s: Session, id: number) {
    if (!s.socialBucket.take()) return this.notice(s, 'Doucement !');
    const f = this.players.get(id);
    if (!f || f === s || !this.friends.areFriends(s.profile!.tokenHash, f.profile!.tokenHash))
      return this.friendResult(s, 'tp', { ok: false, error: 'offline' });
    const outdoors = (p: Session) =>
      !!p.pos && Math.abs(p.pos.x) < 1000 && Math.abs(p.pos.z) < 1000 && p.viewing === undefined;
    if (!outdoors(f) || !outdoors(s))
      return this.friendResult(s, 'tp', { ok: false, error: 'far' });
    if (this.races.isRacer(s.id)) return this.friendResult(s, 'tp', { ok: false, error: 'far' });
    this.leaveRide(s, false);
    const fp = f.pos!;
    const x = fp.x + 1.6,
      z = fp.z + 1.6;
    s.pos = { id: s.id, x, y: fp.y, z, yaw: fp.yaw, st: 'idle' as PlayerState };
    s.conn.send({ t: 'teleport', x, y: fp.y, z, yaw: fp.yaw });
    this.friendResult(s, 'tp', { ok: true }, f.name);
  }

  private trader(s: Session): Trader {
    // la position est lue à chaque fois : l'échange suit les déplacements des joueurs
    return {
      id: s.id,
      name: s.name,
      profile: s.profile!,
      get pos() {
        return s.pos;
      },
    };
  }

  private pushTrade(a: Session | undefined, b: Session | undefined, event?: 'done' | TradeError) {
    for (const p of [a, b]) {
      if (!p) continue;
      const t = this.trades.tradeOf(p.id);
      p.conn.send({
        t: 'tradeState',
        state: t ? this.trades.view(t, p.id) : null,
        ...(event ? { event } : {}),
      });
    }
  }

  /** Termine l'échange de `id` (s'il en a un) et prévient l'autre joueur. */
  private endTrade(id: number, event: TradeError) {
    const t = this.trades.close(id);
    if (!t) return;
    const other = this.players.get(t.a.id === id ? t.b.id : t.a.id);
    other?.conn.send({ t: 'tradeState', state: null, event });
  }

  private onTrade(
    s: Session,
    op: 'invite' | 'accept' | 'decline' | 'cancel' | 'confirm',
    id?: number,
  ) {
    if (!s.socialBucket.take()) return this.notice(s, 'Doucement !');
    const fail = (error: TradeError) => s.conn.send({ t: 'tradeState', state: null, event: error });
    switch (op) {
      case 'invite': {
        const other = id !== undefined ? this.players.get(id) : undefined;
        if (!other) return fail('unknown');
        const r = this.trades.invite(this.trader(s), this.trader(other));
        if (!r.ok) return fail(r.error);
        return this.pushTrade(s, other);
      }
      case 'accept': {
        const r = this.trades.accept(this.trader(s));
        if (!r.ok) {
          // l'invitation a pu disparaître (trop loin) : on prévient aussi l'invitant
          this.endTrade(s.id, r.error);
          return fail(r.error);
        }
        return this.pushTrade(this.players.get(r.trade.a.id), this.players.get(r.trade.b.id));
      }
      case 'decline':
      case 'cancel': {
        const t = this.trades.tradeOf(s.id);
        if (!t) return fail('unknown');
        this.endTrade(s.id, op === 'decline' ? 'declined' : 'cancelled');
        return s.conn.send({ t: 'tradeState', state: null });
      }
      case 'confirm': {
        const before = this.trades.tradeOf(s.id);
        const r = this.trades.confirm(this.trader(s));
        const a = before && this.players.get(before.a.id);
        const b = before && this.players.get(before.b.id);
        if (!r.ok) return this.pushTrade(a, b, r.error === 'unknown' ? undefined : r.error);
        if (!r.done) return this.pushTrade(a, b);
        // échange conclu : poches et pièces de chacun à jour, sauvegardées
        for (const p of [a, b]) if (p) this.wallet(p, { ok: true });
        this.log(`🤝 échange conclu : ${before!.a.name} ↔ ${before!.b.name}`);
        return this.pushTrade(a, b, 'done');
      }
    }
  }

  private onOffer(s: Session, items: { id: string; qty: number }[], coins: number) {
    if (!s.offerBucket.take()) return;
    const t = this.trades.tradeOf(s.id);
    const r = this.trades.offer(this.trader(s), items, coins);
    if (!t) return;
    this.pushTrade(this.players.get(t.a.id), this.players.get(t.b.id), r.ok ? undefined : r.error);
  }

  private onFund(s: Session, amount: number) {
    if (!s.socialBucket.take()) return;
    const r = this.project.fund(s.profile!, amount);
    if (!r.ok) return this.wallet(s, { ok: false, error: r.error });
    this.wallet(s, { ok: true });
    this.broadcast({
      t: 'project',
      state: this.project.state(),
      donor: { name: s.name, amount: r.given },
    });
    if (r.completed) {
      this.log(`🎪 projet terminé : ${r.completed.name}`);
      this.broadcast({
        t: 'notice',
        text: `${r.completed.icon} ${r.completed.name} : le village l'a financé, merci à tous !`,
      });
    }
  }

  // ---------- voiture partagée ----------

  /** Envoie l'état de la voiture `car` à son conducteur et à ses passagers. */
  private pushRide(car: number) {
    const owner = this.players.get(car);
    if (!owner) return;
    const riders = this.rides.ridersOf(car);
    const view = {
      car,
      driver: owner.name,
      riders: riders.map((r) => ({
        id: r.id,
        seat: r.seat,
        name: this.players.get(r.id)?.name ?? '?',
      })),
    };
    owner.conn.send({ t: 'ride', state: riders.length ? view : null });
    for (const r of riders) this.players.get(r.id)?.conn.send({ t: 'ride', state: view });
  }

  /** Le passager descend : il est déposé à côté de la voiture (sauf `teleport: false`, quand il a déjà bougé). */
  private leaveRide(s: Session, teleport = true, event?: RideError) {
    const seat = this.rides.seatOf(s.id);
    const car = this.rides.leave(s.id);
    if (car === undefined || !seat) return;
    const owner = this.players.get(car);
    const pose = owner?.car;
    if (teleport && pose) {
      const p = besideCar(pose, seat.seat);
      s.pos = {
        id: s.id,
        x: p.x,
        y: 0.14,
        z: p.z,
        yaw: pose.h + Math.PI,
        st: 'idle' as PlayerState,
      };
      s.conn.send({ t: 'teleport', x: p.x, y: 0.14, z: p.z, yaw: pose.h + Math.PI });
    }
    s.conn.send({ t: 'ride', state: null, ...(event ? { event } : {}) });
    if (owner) {
      this.pushRide(car);
      if (event !== 'driver-left') this.notice(owner, `🚗 ${s.name} descend de votre voiture.`);
    }
  }

  private onRide(s: Session, op: 'board' | 'leave' | 'eject', id?: number) {
    if (!s.socialBucket.take()) return this.notice(s, 'Doucement !');
    if (op === 'leave') return this.leaveRide(s);
    if (op === 'eject') {
      const rider = id !== undefined ? this.players.get(id) : undefined;
      if (!rider || this.rides.seatOf(rider.id)?.car !== s.id) return;
      return this.leaveRide(rider, true, 'ejected');
    }
    const owner = id !== undefined ? this.players.get(id) : undefined;
    if (!owner) return s.conn.send({ t: 'ride', state: null, event: 'unknown' });
    if (this.races.isRacer(s.id) || this.rides.ridersOf(s.id).length)
      return s.conn.send({ t: 'ride', state: null, event: 'busy' });
    const r = this.rides.board(s.id, owner.id, s.pos, owner.car, s.pos?.st === 'car');
    if (!r.ok) return s.conn.send({ t: 'ride', state: null, event: r.error });
    this.notice(owner, `🚗 ${s.name} monte dans votre voiture.`);
    this.pushRide(owner.id);
  }

  // ---------- mini-jeux : football, course ----------

  private ballMessage(extra: Partial<ServerMessage & { t: 'ball' }> = {}): ServerMessage {
    const b = this.football.ball;
    const r = (v: number) => Math.round(v * 100) / 100;
    return {
      t: 'ball',
      b: { x: r(b.x), y: r(b.y), z: r(b.z), vx: r(b.vx), vy: r(b.vy), vz: r(b.vz) },
      score: [...this.football.score],
      ...extra,
    } as ServerMessage;
  }

  /** Joueurs assez proches du terrain de foot pour voir le ballon. */
  private nearPitch(): Session[] {
    return [...this.players.values()].filter(
      (p) => p.pos && Math.hypot(p.pos.x - PITCH.cx, p.pos.z - PITCH.cz) <= FOOT_VIEW_RADIUS,
    );
  }

  private onKick(s: Session, dx: number, dz: number, p: number) {
    if (!s.kickBucket.take() || !s.pos) return;
    if (this.football.kick(s.name, s.pos, dx, dz, p)) {
      const msg = this.ballMessage();
      for (const t of this.nearPitch()) t.conn.send(msg);
    }
  }

  private raceNotice(text: string) {
    this.broadcast({ t: 'notice', text });
  }

  private onRace(s: Session, op: 'join' | 'leave') {
    if (!s.socialBucket.take()) return this.notice(s, 'Doucement !');
    if (op === 'leave') {
      if (!this.races.leave(s.id)) return;
      s.conn.send({ t: 'race', state: null });
      return this.pushRace();
    }
    if (this.rides.seatOf(s.id)) return s.conn.send({ t: 'race', state: null, event: 'busy' });
    const wasOpen = this.races.phase !== null;
    const err = this.races.join({
      id: s.id,
      name: s.name,
      hash: s.profile!.tokenHash,
      pos: s.pos,
    });
    if (err) return s.conn.send({ t: 'race', state: this.races.view(), event: err });
    if (!wasOpen) {
      this.log(`🏁 ${s.name} ouvre les inscriptions de la course`);
      this.broadcast({ t: 'race', state: this.races.view(), event: 'open' });
      this.raceNotice(
        `🏁 ${s.name} lance une course sur le circuit : inscriptions à la tour de contrôle (30 s) !`,
      );
    } else this.pushRace();
  }

  /** Envoie l'état de la course à tous (les inscriptions et le podium intéressent tout le village). */
  private pushRace(event?: 'start' | 'cancelled' | 'finished') {
    const state = this.races.view();
    this.broadcast({ t: 'race', state, ...(event ? { event } : {}) });
  }

  private broadcastFestival() {
    for (const p of this.players.values())
      p.conn.send(this.festivals.message(p.profile!.tokenHash));
  }

  /** Verse une récompense à un profil (en ligne ou non). */
  private reward(hash: string, amount: number) {
    const online = this.playerByHash(hash);
    const profile = online?.profile ?? this.store.findByToken(hash);
    if (!profile) return;
    profile.money += amount;
    if (online) this.wallet(online, { ok: true });
    else this.store.save(profile);
  }

  private tickMinigames(now: number) {
    // ballon : simulé à la fréquence des positions
    const step = this.football.step(1 / POSITION_RATE_HZ);
    if (step.moved || now - this.lastBallIdle > 2000) {
      if (!step.moved) this.lastBallIdle = now;
      const extra: Record<string, unknown> = {};
      if (step.goal) {
        extra['goal'] = step.goal;
        if (step.by) extra['by'] = step.by;
      }
      if (step.win) extra['win'] = step.win;
      const msg = this.ballMessage(extra);
      for (const t of this.nearPitch()) t.conn.send(msg);
      if (step.win) {
        const [b, r] = this.football.score;
        this.log(`⚽ match terminé : ${FOOT_TEAMS.w} ${b} - ${r} ${FOOT_TEAMS.e}`);
      }
    }

    // course : classement deux fois par seconde aux pilotes
    if (this.races.phase === 'racing' && now - this.lastRacePush > 500) {
      this.lastRacePush = now;
      const state = this.races.view();
      for (const id of this.races.racerIds()) this.players.get(id)?.conn.send({ t: 'race', state });
    }

    if (now - this.lastSlow < 1000) return;
    this.lastSlow = now;
    const ev = this.races.update();
    if (ev === 'cancelled') {
      this.pushRace('cancelled');
      this.raceNotice('🏁 Course annulée : il faut au moins deux pilotes.');
    } else if (ev === 'start' || ev === 'go') this.pushRace(ev === 'start' ? 'start' : undefined);
    else if (ev === 'finished') {
      const prizes = this.races.prizes();
      for (const p of prizes) this.reward(p.hash, p.prize);
      this.pushRace('finished');
      const winner = prizes[0];
      if (winner) {
        this.log(`🏁 course gagnée par ${winner.name}`);
        this.raceNotice(`🏆 ${winner.name} remporte la course du circuit !`);
      }
    } else if (ev === 'closed') this.pushRace();

    for (const e of this.festivals.update()) {
      if (e.type === 'soon') {
        const def = this.festivals.message('').next;
        this.broadcast({ t: 'notice', text: `${def.icon} ${def.title} dans 2 minutes !` });
        this.broadcastFestival();
      } else if (e.type === 'start') {
        this.log(`🎉 fête : ${e.slot.kind}`);
        this.broadcastFestival();
      } else {
        for (const sc of e.result.scores) if (sc.prize) this.reward(sc.hash, sc.prize);
        const scores = e.result.scores.slice(0, 5).map(({ name, score, prize }) => ({
          name,
          score,
          ...(prize ? { prize } : {}),
        }));
        for (const p of this.players.values())
          p.conn.send(
            this.festivals.message(p.profile!.tokenHash, {
              results: { title: e.result.title, scores },
            }),
          );
      }
    }
  }

  /** Le joueur quitte le village : il descend de voiture (ses passagers aussi) et abandonne la course. */
  private onLeaveMinigames(s: Session) {
    this.leaveRide(s, false);
    const pose = s.car;
    for (const id of this.rides.dropCar(s.id)) {
      const rider = this.players.get(id);
      if (!rider) continue;
      if (pose) {
        const p = besideCar(pose, 0);
        rider.pos = { id, x: p.x, y: 0.14, z: p.z, yaw: pose.h, st: 'idle' as PlayerState };
        rider.conn.send({ t: 'teleport', x: p.x, y: 0.14, z: p.z, yaw: pose.h });
      }
      rider.conn.send({ t: 'ride', state: null, event: 'driver-left' });
    }
    if (this.races.leave(s.id)) this.pushRace();
  }

  private exhibitList() {
    return [...this.exhibits].map(([item, donor]) => ({ item, donor }));
  }

  /** Don au musée : la vitrine doit être vide ; le donateur est cité sur le cartel et touche une récompense. */
  private onDonate(s: Session, item: string, rid: number) {
    if (this.exhibits.has(item)) return this.wallet(s, { ok: false, error: 'duplicate' }, rid);
    const result = economy.donate(s.profile!, item);
    if (!result.ok) return this.wallet(s, result, rid);
    this.exhibits.set(item, s.name);
    this.store.addExhibit(item, s.name, this.now());
    this.log(
      `🏛️ ${s.name} offre « ${item} » au musée (${this.exhibits.size}/${MUSEUM_ITEMS.length})`,
    );
    this.wallet(s, { ...result, item }, rid);
    this.broadcast({ t: 'museum', exhibits: this.exhibitList() });
    if (this.exhibits.size === MUSEUM_ITEMS.length)
      this.broadcast({
        t: 'notice',
        text: '🏛️ Toutes les vitrines du musée sont garnies : bravo à tous les habitants !',
      });
  }

  /** Une session en cours de partie, vue des activités (position, profil, pêche). */
  private actor(s: Session): activities.Actor {
    return s as unknown as activities.Actor;
  }

  private onFish(s: Session, op: 'cast' | 'reel' | 'cancel') {
    const a = this.actor(s);
    if (op === 'cast') return s.conn.send(activities.cast(a, this.now(), this.rng));
    if (op === 'cancel') return s.conn.send(activities.cancel(a));
    const out = activities.reel(a, this.clock.hour(), this.clock.weather, this.rng);
    s.conn.send(out.message);
    if (out.result) this.wallet(s, out.result);
    // concours de pêche : chaque poisson compte
    const item = out.result?.ok ? out.result.item : undefined;
    if (item && itemDef(item)?.category === 'fish') {
      const score = this.festivals.fishCaught(s.profile!.tokenHash, s.name);
      if (score !== undefined) this.broadcastFestival();
    }
  }

  /** Enregistre le profil (argent, poches, dernière position en extérieur). */
  private persist(s: Session) {
    const p = s.profile;
    if (!p) return;
    const pos = s.pos;
    // les intérieurs sont loin de la carte : on ne reprend pas la partie à l'intérieur d'une boutique
    if (pos && Math.abs(pos.x) < 1000 && Math.abs(pos.z) < 1000)
      p.pos = { x: pos.x, y: pos.y, z: pos.z, yaw: pos.yaw };
    if (s.car) p.car = { ...s.car };
    p.lastSeen = this.now();
    this.store.save(p);
  }

  /** À appeler régulièrement (toutes les 30 s) : sauvegarde la position de tous les joueurs présents. */
  autosave() {
    for (const p of this.players.values()) this.persist(p);
  }

  /** Arrêt propre : sauvegarde tout le monde et ferme la base. */
  shutdown() {
    this.autosave();
    this.store.close();
  }

  /** À appeler à la fréquence des positions : envoie à chacun les joueurs de son voisinage. */
  tick() {
    // pêche : ça mord / le poisson s'échappe ; cueillette : les emplacements repoussent
    const now = this.now();
    for (const s of this.players.values()) {
      const msg = activities.fishTick(this.actor(s), now);
      if (msg) s.conn.send(msg);
    }
    for (const t of this.trades.expire()) {
      const err: TradeError = t.phase === 'invited' ? 'expired' : 'far';
      for (const who of [t.a, t.b])
        this.players.get(who.id)?.conn.send({ t: 'tradeState', state: null, event: err });
    }
    const depleted = this.spots.changes();
    if (depleted) this.broadcast({ t: 'spots', depleted });
    this.tickMinigames(now);
    this.tickEvents(now);

    const playing = [...this.players.values()].filter((p) => p.pos);
    for (const me of this.players.values()) {
      const near: PlayerSnap[] = [];
      if (me.pos) {
        const r2 = INTEREST_RADIUS * INTEREST_RADIUS;
        for (const other of playing) {
          if (other === me || !other.pos) continue;
          const dx = other.pos.x - me.pos.x,
            dy = other.pos.y - me.pos.y,
            dz = other.pos.z - me.pos.z;
          if (dx * dx + dy * dy + dz * dz <= r2) near.push(other.pos);
        }
      }
      if (near.length === 0 && !me.sentPlayers) continue;
      me.sentPlayers = near.length > 0;
      me.conn.send({ t: 'snap', p: encodeSnap(near) });
    }
  }

  /** Lance un événement du village pour tous (graine commune : tout le monde voit la même chose). */
  private startEvent(id: string | null) {
    const now = this.now();
    this.nextEventAt =
      now + (EVENT_GAP_MIN + this.rng() * (EVENT_GAP_MAX - EVENT_GAP_MIN)) * 1000 + 60_000;
    this.broadcast({ t: 'event', id, seed: Math.floor(this.rng() * 2 ** 31) });
  }

  /** Événements aléatoires : de temps en temps, quand il y a du monde. */
  private tickEvents(now: number) {
    if (now < this.nextEventAt) return;
    if (this.players.size === 0) {
      this.nextEventAt = now + 20_000;
      return;
    }
    this.startEvent(null);
  }

  /** À appeler toutes les quelques secondes : recale l'horloge des clients et diffuse les changements de météo. */
  syncTime() {
    this.clock.tick();
    this.broadcast({
      t: 'time',
      hour: this.clock.hour(),
      hps: this.clock.hps,
      weather: this.clock.weather,
      season: this.clock.season,
    });
  }

  /** Diffuse un message à tous les joueurs présents (sauf `except`). */
  private broadcast(msg: ServerMessage, except?: Session) {
    for (const p of this.players.values()) if (p !== except) p.conn.send(msg);
  }

  private notice(s: Session, text: string) {
    s.conn.send({ t: 'notice', text });
  }

  private reject(s: Session, reason: RejectReason, detail?: string) {
    s.conn.send({ t: 'rejected', reason, detail });
    s.conn.close(reason);
    this.onClose(s);
  }

  private info(s: Session): PlayerInfo {
    return { id: s.id, name: s.name, avatar: s.avatar };
  }
}

/** Texte affiché à un joueur banni : fin du bannissement et raison. */
function banText(until: number, reason: string): string {
  const end = until
    ? `jusqu'au ${new Date(until).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })}`
    : 'définitivement';
  return `Banni ${end}. Raison : ${reason}.`;
}
