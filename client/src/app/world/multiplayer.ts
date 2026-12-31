import {
  FURNITURE_GROUPS,
  furnitureDef,
  GOODS_PRICE,
  carColor,
  ITEMS,
  MUSEUM_ITEMS,
  PETS,
  RECIPES,
  SHOP_BUYS,
  countItem,
  dayIndex,
  decodeSnap,
  itemDef,
  petDef,
  seasonOf,
  sellableIn,
  shopGood,
  shopOffers,
  validateNickname,
  type FxMessage,
  type ItemStack,
  type PlayerInfo,
  type PlayerState,
  type Season,
  type ServerMessage,
  type WalletMessage,
  type Weather,
} from '@rivecourt/shared';
import type { Input } from '../core/input';
import { Activities } from './activities';
import { tintCar } from './vehicle';
import { HomeSystem } from './homes';
import { Previews } from './preview';
import { NetClient, REJECT_TEXT, defaultUrl, type NetStatus } from '../net/connection';
import { loadMuted, loadProfile, muteKey, saveMuted, saveProfile, type Profile } from '../net/profile';
import { OnlineUi, type MenuDetail, type MenuRow } from '../ui/online';
import type { Ctx } from './context';
import type { Player } from './player';
import { RemotePlayers } from './remote-players';
import { SocialSystem } from './social';
import { PlayerMarkers } from '../ui/player-markers';
import { RideSystem } from './rides';
import { NetRace } from './net-race';
import { applySeason } from './seasons';
import { FestivalUi } from '../ui/festival-ui';
import type { Circuit } from './circuit';
import type { Race } from './race';

const SEND_INTERVAL = 1 / 12;
/** même sans mouvement, on se manifeste de temps en temps (le serveur oublie les joueurs muets de ses instantanés) */
const KEEPALIVE_MS = 2000;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Plus petite différence entre deux heures (−12 → +12). */
const hourDiff = (target: number, current: number) => ((((target - current) % 24) + 36) % 24) - 12;

/**
 * Mode en ligne : connexion au serveur, joueurs distants, chat, horloge et météo communes.
 * Si le serveur est injoignable, le joueur peut explorer seul (le village fonctionne comme avant).
 */
export class Multiplayer {
  readonly net: NetClient;
  readonly remote: RemotePlayers;
  private ui: OnlineUi;
  private profile: Profile = loadProfile();
  private muted = loadMuted();
  private roster: PlayerInfo[] = [];
  private selfId = 0;
  /** administrateur (annoncé par le serveur à l'arrivée) : seul à pouvoir voler */
  admin = false;
  private max = 16;
  private joined = false;
  private acc = 0;
  private lastSent = { x: 0, y: 0, z: 0, yaw: 0, st: 'idle' as PlayerState, at: 0 };
  private timeSynced = false;
  private resolveStart?: (mode: 'online' | 'offline') => void;
  /** fonctions d'origine de l'économie locale, remplacées pendant la connexion (le serveur fait foi) */
  private orig?: { add: Ctx['game']['addCoin']; give: Ctx['game']['giveCoins']; spend: Ctx['game']['spendCoins']; buy: Ctx['game']['buyGoods'] };
  private pending = new Map<number, { done: (ok: boolean) => void; timer: ReturnType<typeof setTimeout> }>();
  private rid = 0;
  /** objets jetés en attente de la réponse du serveur */
  private sales = new Map<number, { item: string; qty: number }>();
  private spawned = false;
  private activities?: Activities;
  /** demandes de don au musée en cours (rid) : leur réponse s'annonce autrement qu'une vente */
  private donations = new Map<number, string>();
  /** poches du joueur (copie de celles du serveur) */
  private inventory: ItemStack[] = [];
  /** garde-meuble (meubles qui ne tenaient pas dans les poches) */
  private storage: ItemStack[] = [];

  /** maisons des joueurs (écriteaux, intérieurs, décoration, courrier) */
  readonly homes: HomeSystem;
  /** amis, émotes, échanges, projets du village */
  readonly social: SocialSystem;
  /** flèches de repérage des joueurs hors écran */
  readonly markers: PlayerMarkers;
  /** voiture partagée (passagers) */
  readonly rides: RideSystem;
  /** course entre joueurs (branchée sur le circuit par `attachCircuit`) */
  private netRace?: NetRace;
  private festival: FestivalUi;
  private season: Season = seasonOf(Date.now());

  constructor(
    private ctx: Ctx,
    private player: Player,
    canvas: HTMLCanvasElement,
    input: Input,
  ) {
    this.remote = new RemotePlayers(ctx);
    ctx.game.museum.owned = (item) => countItem(this.inventory, item);
    // les autres joueurs (nom sur la grande carte)
    ctx.minimapSources.push(() =>
      this.net.online ? this.remote.positions().map((p) => ({ x: p.x, z: p.z, color: '#ff7ad9', size: 3, label: p.name })) : [],
    );
    // ma voiture (en ligne ou non) sur la minimap et la grande carte, sauf quand j'en suis le conducteur
    ctx.minimapSources.push(() => (this.player.car && !this.player.inCar ? [{ x: this.player.car.pos.x, z: this.player.car.pos.z, color: '#4cc9f0', size: 3.4, icon: '🚗', label: 'Ma voiture' }] : []));
    // ma maison (devant sa porte) sur les cartes : toujours visible, même loin
    ctx.minimapSources.push(() => {
      const plot = this.homes?.myPlot;
      if (plot === null || plot === undefined || !this.net.online) return [];
      const door = ctx.interiors?.doors.find((d) => d.plot === plot);
      return door ? [{ x: door.pos.x, z: door.pos.z, color: '#2ecc71', size: 3.4, icon: '🏠', label: 'Ma maison' }] : [];
    });
    this.homes = new HomeSystem(
      ctx,
      {
        send: (m) => this.net.send(m),
        online: () => this.net.online,
        inventory: () => [...this.inventory, ...this.storage],
        menu: (build) => this.ui.openMenu(build),
      },
      input,
    );
    this.remote.muted = (name) => this.muted.has(muteKey(name));
    this.social = new SocialSystem(ctx, player, { send: (m) => this.net.send(m), online: () => this.net.online, remote: this.remote });
    this.remote.friend = (name) => this.social.isFriend(name);
    this.markers = new PlayerMarkers(ctx, this.remote);
    this.ui = new OnlineUi(canvas);
    this.rides = new RideSystem(ctx, player, {
      send: (m) => {
        // le serveur vérifie la distance à la voiture : il doit connaître ma position exacte
        this.sendPosition(true);
        this.net.send(m);
      },
      online: () => this.net.online,
      remote: this.remote,
      menu: (build) => this.ui.openMenu(build),
    });
    this.festival = new FestivalUi(ctx.hud);
    // saison du calendrier réel, même en jouant seul
    applySeason(ctx, this.season);
    this.ui.onFriendRequest = (name) => this.social.requestFriend(name);
    this.ui.onTradeInvite = (id) => this.social.inviteTrade(id);
    this.net = new NetClient(defaultUrl(), {
      status: (s, d) => this.onStatus(s, d),
      rejected: (reason, detail) => this.onRejected(reason, detail),
      message: (m) => this.onMessage(m),
    });
    this.ui.onSend = (text) => {
      this.net.send({ t: 'chat', text });
      if (!text.startsWith('/')) this.ctx.game.emit('chat');
    };
    this.ui.onPockets = () => this.ctx.game.emit('pockets');
    // effets du clic (fusées, confettis…) et feu d'artifice : relayés aux autres joueurs
    ctx.game.on('fx:local', (fx) => {
      if (this.net.online) this.net.send({ t: 'fx', ...(fx as Omit<FxMessage, 't'>) });
    });
    // circuit : chaque tour bouclé est proposé au classement commun
    ctx.game.on('lap', (time) => {
      if (this.net.online && typeof time === 'number') this.net.send({ t: 'lap', time });
    });
    this.ui.onSellItem = (item, qty) => {
      const rid = ++this.rid;
      this.sales.set(rid, { item, qty });
      this.net.send({ t: 'sellItem', item, qty, rid });
    };
    this.ui.onReport = (id, name) => {
      this.net.send({ t: 'report', id, reason: 'signalé depuis la liste des joueurs' });
      this.ctx.hud.toast(`🚩 ${name} signalé`, 2500);
    };
    this.ui.onToggleMute = (name) => {
      const key = muteKey(name);
      if (!this.muted.delete(key)) this.muted.add(key);
      saveMuted(this.muted);
      this.ctx.hud.toast(this.muted.has(key) ? `🔇 ${name} est masqué` : `🔈 ${name} n'est plus masqué`, 2000);
      this.refreshPlayers();
    };
  }

  /** Course entre joueurs : sur le circuit du village, à côté de la course solo. */
  attachCircuit(circuit: Circuit, race: Race) {
    this.netRace = new NetRace(this.ctx, this.player, circuit, race, {
      send: (m) => {
        this.sendPosition(true); // inscription : le serveur vérifie que je suis à la tour de contrôle
        this.net.send(m);
      },
      online: () => this.net.online,
    });
  }

  private setSeason(season: Season) {
    this.festival.setSeason(season);
    if (season === this.season) return;
    this.season = season;
    applySeason(this.ctx, season);
  }

  /** Chiffres pour le menu pause : joueurs présents, objets de la collection. */
  pauseInfo() {
    return { players: this.roster.length, collection: this.collection.size };
  }

  /** Raccourcis du menu pause. */
  openPockets() {
    this.ui.togglePockets(true);
  }

  openPlayers() {
    this.ui.togglePanel(true);
  }

  /** vrai quand on est connecté : le temps et la météo sont alors gérés par le serveur */
  get active() {
    return this.net.online;
  }

  /** Affiche l'écran de connexion ; la promesse se termine quand le joueur est entré (en ligne) ou joue seul. */
  start(): Promise<'online' | 'offline'> {
    return new Promise((resolve) => {
      this.resolveStart = resolve;
      this.showJoin();
    });
  }

  private showJoin() {
    this.ui.showJoin(
      { name: this.profile.name, avatar: this.profile.avatar },
      {
        onJoin: (name, avatar, recovery) => this.tryJoin(name, avatar, recovery),
        portrait: (i) => (this.previews ??= new Previews(this.ctx)).character(i),
        onOffline: () => {
          this.ui.hideJoin();
          this.resolveStart?.('offline');
          this.resolveStart = undefined;
        },
      },
    );
  }

  private tryJoin(rawName: string, avatar: number, recovery = '') {
    const name = rawName.trim().replace(/\s+/g, ' ');
    const err = validateNickname(name);
    if (err) return this.ui.setJoinMessage(REJECT_TEXT['bad-nickname'], 'error');
    // code de récupération : on reprend le jeton d'un profil existant (autre appareil, navigateur vidé…)
    const token = recovery.length >= 8 ? recovery : this.profile.token;
    this.profile = { ...this.profile, name, avatar, token };
    saveProfile(this.profile);
    this.ui.setJoinBusy(true);
    this.ui.setJoinMessage('Connexion au village…');
    this.net.connect(this.profile);
  }

  // ---------- événements réseau ----------

  private wasDriving = false;

  /** Ma voiture : peinte de ma couleur, garée là où je l'avais laissée (ou à ma place de parking). */
  private placeOwnCar(name: string, pose: { x: number; z: number; h: number }) {
    const car = this.player.car;
    if (!car) return;
    tintCar(car.model, carColor(name));
    if (!this.player.inCar) car.place(pose.x, pose.z, pose.h);
  }

  /** J'ai ramené ma voiture près de moi : elle est garée là pour tout le monde. */
  announceCarParked() {
    const c = this.player.car;
    if (c && this.net.online) this.net.send({ t: 'park', x: round2(c.pos.x), z: round2(c.pos.z), h: round2(c.heading) });
  }

  /** vrai si je suis inscrit à une course entre joueurs (la voiture ne se téléporte pas pendant une course) */
  get racing() {
    return !!this.netRace?.isRacer;
  }

  private onStatus(status: NetStatus, detail?: string) {
    const hud = this.ctx.hud;
    if (!this.joined) {
      if (status === 'queued') this.ui.setJoinMessage(`Le village est plein. File d'attente : ${detail}…`);
      else if (status === 'reconnecting') this.ui.setJoinMessage('Nouvelle tentative de connexion…');
      else if (status === 'offline' && detail === 'unreachable') {
        this.ui.setJoinBusy(false);
        this.ui.setJoinMessage('Serveur indisponible pour le moment. Vous pouvez explorer le village seul.', 'error');
      }
      return;
    }
    if (status === 'reconnecting') hud.banner('📡 Connexion perdue', 'Reconnexion en cours…', 4000);
    else if (status === 'online') hud.toast('📡 Reconnecté', 2000);
    this.updateOnlineText();
  }

  private onRejected(reason: keyof typeof REJECT_TEXT, detail?: string) {
    // bannissement, expulsion : le serveur précise la durée et la raison
    const text = (reason === 'banned' || reason === 'kicked') && detail ? `${REJECT_TEXT[reason]} ${detail}` : REJECT_TEXT[reason];
    if (!this.joined) {
      this.ui.setJoinBusy(false);
      this.ui.setJoinMessage(text, 'error');
      return;
    }
    // refus après une reconnexion (pseudo pris entre-temps…), expulsion : retour à l'écran de connexion
    this.leaveOnline();
    this.ctx.hud.toast(text, 6000);
    this.showJoin();
    this.ui.setJoinMessage(text, 'error');
  }

  private leaveOnline() {
    this.uninstallEconomy();
    this.ctx.progress?.onLeave();
    this.joined = false;
    this.timeSynced = false;
    this.remote.clear();
    this.roster = [];
    this.ui.enableChat(false);
    this.social.onLeave();
    this.rides.onLeave();
    this.netRace?.onLeave();
    this.ctx.pitch?.setServer(null);
    this.festival.clear();
  }

  private onMessage(msg: ServerMessage) {
    switch (msg.t) {
      case 'welcome': {
        this.selfId = msg.id;
        this.admin = msg.admin;
        this.max = msg.max;
        this.roster = msg.players;
        this.remote.setRoster(msg.players, msg.id);
        this.remote.setCars(msg.cars);
        this.placeOwnCar(msg.name, msg.car);
        this.profile = { ...this.profile, name: msg.name };
        this.syncTime(msg.hour, msg.hps, msg.weather, true);
        this.installEconomy();
        this.ctx.game.setCoins(msg.money);
        this.ctx.game.restoreCollected(msg.collected);
        this.inventory = msg.inventory;
        this.storage = msg.storage ?? [];
        this.ctx.game.emit('laps:shared', msg.laps ?? []);
        this.ui.setWallet(msg.money, msg.inventory, this.storage);
        this.collection = new Set(msg.collection);
        this.ui.setCollection(msg.collection);
        this.ctx.quests?.syncDone(msg.questsDone);
        this.ctx.progress?.onWelcome(msg.progress, (progress) => {
          if (!this.net.online) return false;
          this.net.send({ t: 'progress', progress });
          return true;
        });
        this.setExhibits(msg.museum);
        this.homes.setSummaries(msg.homes, msg.myHome);
        this.homes.setMailbox(msg.mailbox);
        this.ui.setRecoveryCode(this.profile.token);
        this.social.onWelcome(msg.id, msg.name, msg.friends, msg.project);
        this.rides.onWelcome(msg.id);
        this.netRace?.onWelcome(msg.id);
        this.setSeason(msg.season);
        this.ctx.pitch?.setServer((dx, dz, p) => this.net.send({ t: 'kick', dx: round2(dx), dz: round2(dz), p: round2(p) }));
        this.social.setWallet(msg.money, msg.inventory);
        this.activities ??= new Activities(this.ctx, {
          send: (m) => this.net.send(m),
          online: () => this.net.online,
          hasTool: (id) => this.inventory.some((s) => s.id === id && (s.dur ?? 0) > 0),
          openCooking: () => this.openCooking(),
        });
        this.activities.setDepleted(msg.depleted);
        this.resume(msg.spawn);
        if (!this.joined) {
          this.joined = true;
          this.ui.hideJoin();
          this.ui.enableChat(true);
          this.ui.addChat({ name: '', text: `Bienvenue à Rivecourt, ${msg.name} ! Entrée : discuter · Tab : joueurs`, system: true });
          this.ctx.hud.toast(`🏡 Bienvenue, ${msg.name} !`, 3000);
          this.ctx.game.emit('online');
          this.resolveStart?.('online');
          this.resolveStart = undefined;
        }
        this.lastSent.at = 0; // renvoie la position tout de suite (après une reconnexion aussi)
        this.updateOnlineText();
        this.refreshPlayers();
        break;
      }
      case 'join':
        this.roster = [...this.roster.filter((p) => p.id !== msg.player.id), msg.player];
        this.remote.add(msg.player);
        this.ui.addChat({ name: '', text: `${msg.player.name} a rejoint le village`, system: true });
        this.updateOnlineText();
        this.refreshPlayers();
        break;
      case 'leave': {
        const name = this.remote.nameOf(msg.id) ?? this.roster.find((p) => p.id === msg.id)?.name;
        this.roster = this.roster.filter((p) => p.id !== msg.id);
        this.remote.remove(msg.id);
        if (name) this.ui.addChat({ name: '', text: `${name} a quitté le village`, system: true });
        this.updateOnlineText();
        this.refreshPlayers();
        break;
      }
      case 'snap':
        this.remote.snapshot(decodeSnap(msg.p));
        break;
      case 'chat':
        if (msg.id !== this.selfId && this.muted.has(muteKey(msg.name))) break;
        this.ui.addChat({ name: msg.name, text: msg.text, self: msg.id === this.selfId });
        if (msg.id !== this.selfId) this.remote.say(msg.id, msg.text);
        break;
      case 'time':
        this.syncTime(msg.hour, msg.hps, msg.weather, false);
        this.setSeason(msg.season);
        break;
      case 'ride':
        this.rides.onState(msg.state, msg.event);
        break;
      case 'ball':
        this.ctx.pitch?.apply(msg);
        break;
      case 'race':
        this.netRace?.onMessage(msg);
        break;
      case 'festival':
        this.festival.onMessage(msg);
        break;
      case 'wallet':
        this.onWallet(msg);
        break;
      case 'museum':
        this.onMuseum(msg.exhibits);
        break;
      case 'car':
        if (msg.car.id !== this.selfId) this.remote.setCar(msg.car);
        break;
      case 'homes':
        this.homes.setSummaries(msg.homes, this.homes.myPlot !== null && msg.homes.some((h) => h.plot === this.homes.myPlot) ? this.homes.myPlot : null);
        break;
      case 'home':
        this.homes.setView(msg.view);
        break;
      case 'homeResult':
        this.homes.onResult(msg);
        break;
      case 'laps':
        this.ctx.game.emit('laps:shared', msg.records);
        break;
      case 'fx':
        this.ctx.game.emit('fx:remote', msg);
        break;
      case 'event':
        this.ctx.game.emit('event:shared', msg);
        break;
      case 'mailbox':
        this.homes.setMailbox(msg.mails);
        break;
      case 'fishing':
        this.activities?.onFishing(msg);
        break;
      case 'spots':
        this.activities?.setDepleted(msg.depleted);
        break;
      case 'notice':
        this.ctx.hud.toast(`ℹ️ ${msg.text}`, 3500);
        this.ui.addChat({ name: '', text: msg.text, system: true });
        break;
      default:
        this.social.onMessage(msg);
        break;
    }
  }

  // ---------- économie : le serveur fait foi ----------

  /** Reprend la partie là où on l'avait laissée (une seule fois par chargement de page, sauf ?pos dans l'URL). */
  private resume(spawn: { x: number; y: number; z: number; yaw: number } | null) {
    if (this.spawned) return;
    this.spawned = true;
    if (spawn && !new URLSearchParams(location.search).has('pos')) this.player.teleportTo(spawn.x, spawn.y, spawn.z, spawn.yaw);
  }

  /**
   * Pendant la connexion, les gains et dépenses locales sont répercutés au serveur (affichage immédiat, puis le solde
   * renvoyé par le serveur remplace le solde local). L'achat d'un article passe par le serveur (poches).
   */
  private installEconomy() {
    if (this.orig) return;
    const g = this.ctx.game;
    const orig = { add: g.addCoin, give: g.giveCoins, spend: g.spendCoins, buy: g.buyGoods };
    this.orig = orig;
    g.addCoin = (src) => {
      orig.add(src);
      if (typeof src === 'number') this.net.send({ t: 'collect', coin: src });
      else if (typeof src === 'string') this.net.send({ t: 'earn', source: src, amount: 1 });
    };
    g.giveCoins = (n, src) => {
      orig.give(n, src);
      if (src && n > 0) this.net.send({ t: 'earn', source: src, amount: n });
    };
    g.spendCoins = (n) => {
      if (!this.net.online) {
        this.ctx.hud.toast('📡 Connexion perdue : achat impossible pour le moment.', 2500);
        return false;
      }
      if (!orig.spend(n)) return false;
      this.net.send({ t: 'spend', amount: n, reason: 'client' });
      return true;
    };
    g.sellValue = (shop) => (SHOP_BUYS[shop] ? sellableIn(this.inventory, SHOP_BUYS[shop], dayIndex(Date.now())).total : 0);
    g.sellGoods = (shop, done) => {
      if (!SHOP_BUYS[shop]) return false;
      if (!this.net.online) {
        this.ctx.hud.toast('📡 Connexion perdue : vente impossible pour le moment.', 2500);
        done(false);
        return true;
      }
      const rid = ++this.rid;
      const timer = setTimeout(() => {
        this.pending.delete(rid);
        this.ctx.hud.toast('⏳ Le serveur ne répond pas, réessayez.', 2500);
        done(false);
      }, 5000);
      this.pending.set(rid, { done, timer });
      this.net.send({ t: 'sell', shop, rid });
      return true;
    };
    g.museum.donate = (item) => {
      if (!this.net.online) return;
      const rid = ++this.rid;
      this.donations.set(rid, item);
      this.net.send({ t: 'donate', item, rid });
    };
    g.buyGoods = (shop, done, item) => {
      if (!shopGood(shop, item)) return false;
      if (!this.net.online) {
        this.ctx.hud.toast('📡 Connexion perdue : achat impossible pour le moment.', 2500);
        done(false);
        return true;
      }
      const price = shopGood(shop, item)?.price ?? GOODS_PRICE;
      if (g.coins < price) {
        this.ctx.hud.toast(`🪙 Il vous faut ${price} pièce${price > 1 ? 's' : ''} dorée${price > 1 ? 's' : ''} (trouvez-en dans le village !)`, 2800);
        this.ctx.sfx.beep(220, 0.25);
        done(false);
        return true;
      }
      const rid = ++this.rid;
      const timer = setTimeout(() => {
        this.pending.delete(rid);
        this.ctx.hud.toast('⏳ Le serveur ne répond pas, réessayez.', 2500);
        done(false);
      }, 5000);
      this.pending.set(rid, { done, timer });
      this.net.send(item ? { t: 'buy', shop, rid, item } : { t: 'buy', shop, rid });
      return true;
    };
    g.openShop = (shop, keeper) => this.openShop(shop, keeper);
    const admin = document.getElementById('admin');
    if (admin) admin.style.display = 'none'; // le bouton « +20 pièces » n'a pas sa place en ligne
  }

  private uninstallEconomy() {
    const o = this.orig;
    if (!o) return;
    const g = this.ctx.game;
    g.addCoin = o.add;
    g.giveCoins = o.give;
    g.spendCoins = o.spend;
    g.buyGoods = o.buy;
    g.sellGoods = undefined;
    g.museum.donate = undefined;
    g.sellValue = undefined;
    this.orig = undefined;
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
    const admin = document.getElementById('admin');
    if (admin) admin.style.display = '';
  }

  private setExhibits(list: { item: string; donor: string }[]) {
    const m = this.ctx.game.museum.exhibits;
    m.clear();
    for (const e of list) m.set(e.item, e.donor);
    this.ctx.game.emit('museum');
  }

  /** Une vitrine du musée vient d'être garnie (par nous ou par un autre joueur). */
  private onMuseum(list: { item: string; donor: string }[]) {
    const before = new Set(this.ctx.game.museum.exhibits.keys());
    this.setExhibits(list);
    for (const e of list) {
      if (before.has(e.item)) continue;
      const def = itemDef(e.item);
      this.ui.addChat({ name: '', text: `🏛️ ${e.donor} a offert ${def?.icon ?? ''} ${def?.name ?? e.item} au musée (${list.length}/${MUSEUM_ITEMS.length})`, system: true });
    }
  }

  private onWallet(m: WalletMessage) {
    const hud = this.ctx.hud;
    this.ctx.game.setCoins(m.money);
    this.inventory = m.inventory;
    this.storage = m.storage ?? [];
    this.ui.setWallet(m.money, m.inventory, this.storage);
    this.social.setWallet(m.money, m.inventory);
    this.ui.refreshMenu();
    this.homes.onInventory();
    // don au musée : annonce dédiée
    const gift = m.rid !== undefined ? this.donations.get(m.rid) : undefined;
    if (gift !== undefined && m.rid !== undefined) {
      this.donations.delete(m.rid);
      const def = itemDef(gift);
      if (m.ok) {
        hud.banner('🏛️ Merci pour votre don !', `${def?.icon ?? ''} ${def?.name ?? gift} est exposé au musée · +${m.gained ?? 0} 🪙`, 4200);
        this.ctx.sfx.melody([523, 659, 784, 1047], 0.12);
        this.ctx.effects.sparkleBurst(this.ctx.player.pos.clone().setY(1.5), 0xffd23f, 30);
      } else if (m.error === 'duplicate') {
        hud.toast(`🏛️ Quelqu'un a déjà offert ${def?.name ?? gift} au musée : vous le gardez.`, 3200);
      } else hud.toast('🏛️ Le musée ne peut pas recevoir cet objet.', 2600);
      return;
    }
    const sold = m.rid !== undefined ? this.sales.get(m.rid) : undefined;
    if (sold && m.rid !== undefined) {
      this.sales.delete(m.rid);
      const def = itemDef(sold.item);
      if (m.ok) {
        this.ctx.sfx.ding();
        hud.toast(`🪙 Vendu : ${def?.name ?? sold.item}${sold.qty > 1 ? ` ×${sold.qty}` : ''} (+${m.gained ?? 0} 🪙)`, 2400);
      } else hud.toast('🪙 Impossible de vendre cet objet pour le moment.', 2200);
      return;
    }
    if (m.rid !== undefined) {
      const p = this.pending.get(m.rid);
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(m.rid);
        p.done(m.ok);
      }
    }
    if (m.ok) return this.announce(m);
    const errors: Partial<Record<NonNullable<WalletMessage['error']>, string>> = {
      full: '🎒 Vos poches sont pleines.',
      funds: '🪙 Solde insuffisant.',
      limit: '⏳ Limite de gains atteinte pour cette heure.',
      cooldown: '⏳ Récompense déjà obtenue récemment.',
      depleted: '🌿 Quelqu’un est déjà passé par là : ça repousse !',
      far: '📍 Vous êtes trop loin.',
      nothing: '🛒 Rien à vendre ici, ou il vous manque des ingrédients.',
      tool: '🧰 Il vous faut le bon outil, en bon état (la quincaillerie en vend).',
      'no-home': '🏠 Il vous faut une maison pour adopter un animal : emménagez d’abord (c’est gratuit) !',
      'pets-full': '🐾 Votre maison est pleine : quatre animaux au maximum.',
    };
    const text = m.error ? errors[m.error] : undefined;
    if (text) hud.toast(text, 2600);
  }

  /** Annonce le résultat d'une opération réussie : prise, cueillette, plat, vente, achat… */
  private announce(m: WalletMessage) {
    const hud = this.ctx.hud;
    if (m.pet) {
      const def = petDef(m.pet.kind);
      hud.banner(`${def?.icon ?? '🐾'} ${m.pet.name} a rejoint votre maison !`, 'Il vous attend chez vous : caressez-le avec ✋ / E.', 5200);
      this.ui.flashMenu(`✅ Adopté : ${def?.icon ?? '🐾'} ${m.pet.name} · il vous attend dans votre maison`, 3200);
      this.ctx.sfx.melody([659, 784, 988, 1175], 0.12);
      this.ctx.effects.sparkleBurst(this.ctx.player.pos.clone().setY(1.5), 0xff8fb1, 30);
    }
    const def = m.item ? itemDef(m.item) : undefined;
    if (def) {
      const text: Record<string, string> = {
        fish: `🎣 Vous avez pêché : ${def.name} !`,
        junk: `🎣 Vous avez pêché… ${def.name.toLowerCase()}.`,
        mushroom: `🧺 Vous avez ramassé : ${def.name}`,
        fruit: `🧺 Vous avez cueilli : ${def.name}`,
        flower: `🧺 Vous avez cueilli : ${def.name}`,
        dish: `🍳 C'est prêt : ${def.name} !`,
        insect: `🦋 Vous avez attrapé : ${def.name} !`,
        fossil: `⛏️ Vous avez déterré : ${def.name} !`,
        farm: `🧺 Vous avez récolté : ${def.name}`,
      };
      // achat depuis un menu de boutique : la fiche le confirme déjà (pas de toast en double par-dessus)
      const msg = text[def.category];
      if (msg) hud.toast(msg, 2600);
      else if (!this.ui.menuOpen) hud.toast(`${def.icon} ${def.name} rangé dans vos poches (K)`, 2600);
      if (def.category === 'fish') this.activities?.celebrateCatch();
      if (def.category === 'fruit' || def.category === 'flower' || def.category === 'mushroom') this.ctx.sfx.ding();
    }
    if (m.isNew && m.item) {
      this.collection.add(m.item);
      this.ui.setCollection(this.collectionIds());
      hud.banner('✨ Nouvelle découverte !', def ? `${def.icon} ${def.name} entre dans votre collection` : '', 3800);
    }
    if (m.broken) {
      const tool = m.tool ? itemDef(m.tool) : undefined;
      hud.toast(`${tool?.icon ?? '🧰'} ${tool?.name ?? 'Votre outil'} s’est cassé(e) ! Une neuve coûte ${tool?.price ?? 4} 🪙 à la quincaillerie.`, 4200);
    }
    if (m.gained !== undefined) hud.toast(`💰 Vente conclue : +${m.gained} 🪙`, 2800);
  }

  private collection = new Set<string>();

  private collectionIds(): string[] {
    return [...this.collection];
  }

  private previews?: Previews;

  /**
   * Menu d'un commerce qui vend plusieurs articles (outils, meubles, décoration, animaux). Chaque article se choisit
   * dans la liste : une fiche montre alors son aperçu en 3D, sa description et le bouton d'achat. Quand l'étal est grand,
   * des onglets séparent les rayons (salon, chambre, lumières…).
   */
  private openShop(shop: string, keeper: string) {
    if (!this.net.online) return;
    // une entrée = un article du commerce (objet en poches) ou un animal à adopter
    interface Entry {
      key: string;
      group: string;
      icon: string;
      name: string;
      price: number;
      sub: () => string;
      lines: () => string[];
      note?: string;
      image: () => string | undefined;
      buy: () => void;
      buyLabel: string;
    }
    const previews = (this.previews ??= new Previews(this.ctx));
    const entries: Entry[] = [];
    if (shop === 'pets') {
      for (const pet of PETS) {
        entries.push({
          key: `pet:${pet.id}`,
          group: 'animaux',
          icon: pet.icon,
          name: pet.name,
          price: pet.price,
          sub: () => (pet.roams ? 'se promène dans votre maison' : 'vit dans un bocal chez vous'),
          lines: () => [pet.blurb, 'Il vit dans votre maison et n’en sort jamais.', 'Vous pourrez le caresser et jouer avec lui.'],
          note: this.homes.myPlot === null ? '🏠 Il vous faut une maison pour l’adopter (emménagez : c’est gratuit).' : undefined,
          image: () => previews.pet(pet.id) || undefined,
          buy: () => this.adopt(pet.id),
          buyLabel: 'Adopter',
        });
      }
    }
    for (const id of shopOffers(shop)) {
      const def = ITEMS[id]!;
      const furniture = furnitureDef(id);
      const layer = furniture?.layer;
      const size = furniture
        ? `${furniture.fw}×${furniture.fd} cases${layer === 'wall' ? ' · se pose au mur' : layer === 'ceiling' ? ' · se suspend au plafond' : layer === 'floor' ? ' · se pose au sol, sous les meubles' : ''}`
        : '';
      // la quantité possédée est relue à chaque redessin : elle monte dès que l'achat est confirmé
      const have = () => countItem(this.inventory, id);
      entries.push({
        key: `item:${id}`,
        group: furniture?.group ?? 'articles',
        icon: def.icon,
        name: def.name,
        price: def.price ?? GOODS_PRICE,
        sub: () => [def.durability ? `${def.durability} utilisations` : size, have() ? `vous en avez ${have()}` : ''].filter(Boolean).join(' · '),
        lines: () => [
          furniture ? `Meuble : ${size}` : def.durability ? `Outil : ${def.durability} utilisations avant de se casser` : 'Article du commerçant',
          ...(have() ? [`Vous en avez ${have()}`] : []),
        ],
        image: () => (furniture ? previews.furniture(id) || undefined : undefined),
        buy: () =>
          void this.ctx.game.buyGoods?.(shop, (ok) => {
            if (!ok) return;
            // l'achat est confirmé par le serveur : on le montre dans la fiche, là où le joueur regarde
            this.ctx.sfx.melody([784, 1047], 0.09);
            this.ui.flashMenu(`✅ Acheté : ${def.icon} ${def.name} · rangé dans vos poches (vous en avez ${have()})`);
          }, id),
        buyLabel: 'Acheter',
      });
    }
    const tabDefs = [
      ...(shop === 'pets' ? [{ id: 'animaux', label: '🐾 Animaux' }] : []),
      ...(entries.some((e) => e.group === 'articles') ? [{ id: 'articles', label: '🛒 Articles' }] : []),
      ...FURNITURE_GROUPS.filter((g) => entries.some((e) => e.group === g.id)).map((g) => ({ id: g.id as string, label: `${g.icon} ${g.label}` })),
    ];
    const tabbed = entries.length > 6 && tabDefs.length > 1;
    // on s'ouvre sur le rayon le mieux fourni (les plantes chez le fleuriste, les lampes à la quincaillerie…)
    const sizeOf = (id: string) => entries.filter((e) => e.group === id).length;
    let tab = [...tabDefs].sort((x, y) => sizeOf(y.id) - sizeOf(x.id))[0]?.id ?? 'articles';
    let chosen = '';
    this.ui.openMenu(() => {
      const visible = entries.filter((e) => !tabbed || e.group === tab);
      const current = visible.find((e) => e.key === chosen) ?? visible[0];
      const coins = this.ctx.game.coins;
      const rows: MenuRow[] = visible.map((e) => ({
        label: `${e.icon} ${e.name} — ${e.price} 🪙`,
        sub: e.sub() || undefined,
        enabled: true,
        selected: e === current,
        onPick: () => {
          chosen = e.key;
          this.ui.refreshMenu();
        },
      }));
      const detail: MenuDetail | undefined = current && {
        title: `${current.icon} ${current.name}`,
        icon: current.icon,
        image: current.image(),
        lines: current.lines(),
        price: `${current.price} 🪙`,
        note: current.note ?? (coins < current.price ? `Il vous manque ${current.price - coins} 🪙` : undefined),
        buy: { label: current.buyLabel, enabled: coins >= current.price, onPick: current.buy },
      };
      return {
        title: `🛒 ${keeper} — articles en vente`,
        hint: 'Touchez un article pour le voir, puis achetez-le. Échap pour fermer.',
        tabs: tabbed
          ? tabDefs.map((t) => ({
              label: t.label,
              on: t.id === tab,
              pick: () => {
                tab = t.id;
                chosen = '';
                this.ui.refreshMenu(true);
              },
            }))
          : undefined,
        rows,
        detail,
      };
    });
  }

  /** Adopte un animal : il faut un logement (sinon on l'explique), puis le serveur débite et l'installe chez le joueur. */
  private adopt(kind: string) {
    const hud = this.ctx.hud;
    const def = petDef(kind);
    if (!def) return;
    if (!this.net.online) return void hud.toast('📡 Connexion perdue : adoption impossible pour le moment.', 2500);
    if (this.homes.myPlot === null) {
      this.ctx.sfx.beep(220, 0.25);
      return void hud.banner('🏠 Il vous faut une maison', `Pour adopter ${def.name.toLowerCase() === 'poissons rouges' ? 'des poissons rouges' : `un ${def.name.toLowerCase()}`}, emménagez d’abord : une maison à louer, c’est gratuit !`, 5000);
    }
    if (this.ctx.game.coins < def.price) return void hud.toast(`🪙 Il vous faut ${def.price} pièces pour adopter ce compagnon.`, 2800);
    this.net.send({ t: 'adopt', kind, rid: ++this.rid });
  }

  /** Menu des recettes du feu de camp. */
  private openCooking() {
    if (!this.net.online) return;
    this.ui.openMenu(() => ({
      title: '🔥 Feu de camp — cuisiner',
      hint: 'Un plat se revend plus cher que ses ingrédients (salon de thé, crêperie). Échap pour fermer.',
      rows: RECIPES.map((r) => {
        const dish = ITEMS[r.dish]!;
        const needs = Object.entries(r.needs);
        return {
          label: `${dish.icon} ${dish.name} — vaut ${dish.sell} 🪙`,
          sub: needs.map(([id, q]) => `${q}× ${ITEMS[id]!.name} (vous : ${countItem(this.inventory, id)})`).join(' + '),
          enabled: needs.every(([id, q]) => countItem(this.inventory, id) >= q),
          onPick: () => this.net.send({ t: 'cook', recipe: r.id, rid: ++this.rid }),
        };
      }),
    }));
  }

  /** Recale l'horloge du jeu sur celle du serveur (doucement, sauf en cas de gros écart) et applique la météo. */
  private syncTime(hour: number, hps: number, weather: Weather, force: boolean) {
    const env = this.ctx.env;
    env.hoursPerSecond = hps;
    const diff = hourDiff(hour, env.hour);
    if (force || !this.timeSynced || Math.abs(diff) > 0.15) env.hour = hour;
    else env.hour = (env.hour + diff * 0.5 + 24) % 24;
    this.timeSynced = true;
    if (env.weather !== weather) env.setWeather(weather);
  }

  private updateOnlineText() {
    this.ui.setOnlineText(`👥 ${this.roster.length}/${this.max}`);
  }

  private refreshPlayers() {
    this.ui.setPlayers(
      this.roster.map((p) => ({ id: p.id, name: p.name, self: p.id === this.selfId, muted: this.muted.has(muteKey(p.name)) })),
    );
  }

  // ---------- envoi de la position ----------

  private stateOf(): PlayerState {
    const p = this.player;
    if (this.rides.state) return 'ride';
    if (p.inCar) return 'car';
    if (p.flying) return 'fly';
    if (p.isSitting) return 'sit';
    if (p.airborne) return 'jump';
    if (p.crouching) return 'crouch';
    if (p.speed > 6) return 'run';
    if (p.speed > 0.5) return 'walk';
    return 'idle';
  }

  update(dt: number) {
    if (!this.net.online) return;
    // je descends de voiture : elle reste garée là, pour tout le monde
    const driving = this.player.inCar;
    if (this.wasDriving && !driving && this.player.car) {
      const c = this.player.car;
      this.net.send({ t: 'park', x: round2(c.pos.x), z: round2(c.pos.z), h: round2(c.heading) });
    }
    this.wasDriving = driving;
    this.acc += dt;
    if (this.acc < SEND_INTERVAL) return;
    this.acc = 0;
    this.sendPosition();
  }

  /** Envoie ma position (si elle a changé, ou de temps en temps) ; `force` : tout de suite, avant une demande qui en dépend. */
  private sendPosition(force = false) {
    if (!this.net.online) return;
    const p = this.player;
    const yaw = round2(p.inCar && p.car ? p.car.heading : p.yaw);
    const x = round2(p.pos.x), y = round2(p.pos.y), z = round2(p.pos.z);
    const st = this.stateOf();
    const last = this.lastSent;
    const now = performance.now();
    const moved = Math.abs(x - last.x) + Math.abs(y - last.y) + Math.abs(z - last.z) > 0.02 || Math.abs(yaw - last.yaw) > 0.02 || st !== last.st;
    if (!force && !moved && now - last.at < KEEPALIVE_MS) return;
    this.lastSent = { x, y, z, yaw, st, at: now };
    this.net.send({ t: 'move', x, y, z, yaw, st });
  }

  dispose() {
    this.uninstallEconomy();
    this.net.dispose();
    this.remote.clear();
    this.ui.enableChat(false);
    this.ui.hideJoin();
  }
}
