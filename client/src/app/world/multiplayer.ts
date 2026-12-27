import { validateNickname, type PlayerInfo, type PlayerState, type ServerMessage, type Weather } from '@rivecourt/shared';
import { NetClient, REJECT_TEXT, defaultUrl, type NetStatus } from '../net/connection';
import { loadMuted, loadProfile, muteKey, saveMuted, saveProfile, type Profile } from '../net/profile';
import { OnlineUi } from '../ui/online';
import type { Ctx } from './context';
import type { Player } from './player';
import { RemotePlayers } from './remote-players';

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
  private max = 16;
  private joined = false;
  private acc = 0;
  private lastSent = { x: 0, y: 0, z: 0, yaw: 0, st: 'idle' as PlayerState, at: 0 };
  private timeSynced = false;
  private resolveStart?: (mode: 'online' | 'offline') => void;

  constructor(
    private ctx: Ctx,
    private player: Player,
    canvas: HTMLCanvasElement,
  ) {
    this.remote = new RemotePlayers(ctx);
    this.remote.muted = (name) => this.muted.has(muteKey(name));
    this.ui = new OnlineUi(canvas);
    this.net = new NetClient(defaultUrl(), {
      status: (s, d) => this.onStatus(s, d),
      rejected: (reason) => this.onRejected(reason),
      message: (m) => this.onMessage(m),
    });
    this.ui.onSend = (text) => this.net.send({ t: 'chat', text });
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
        onJoin: (name, avatar) => this.tryJoin(name, avatar),
        onOffline: () => {
          this.ui.hideJoin();
          this.resolveStart?.('offline');
          this.resolveStart = undefined;
        },
      },
    );
  }

  private tryJoin(rawName: string, avatar: number) {
    const name = rawName.trim().replace(/\s+/g, ' ');
    const err = validateNickname(name);
    if (err) return this.ui.setJoinMessage(REJECT_TEXT['bad-nickname'], 'error');
    this.profile = { ...this.profile, name, avatar };
    saveProfile(this.profile);
    this.ui.setJoinBusy(true);
    this.ui.setJoinMessage('Connexion au village…');
    this.net.connect(this.profile);
  }

  // ---------- événements réseau ----------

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

  private onRejected(reason: keyof typeof REJECT_TEXT) {
    if (!this.joined) {
      this.ui.setJoinBusy(false);
      this.ui.setJoinMessage(REJECT_TEXT[reason], 'error');
      return;
    }
    // refus après une reconnexion (pseudo pris entre-temps…) : retour à l'écran de connexion
    this.leaveOnline();
    this.ctx.hud.toast(REJECT_TEXT[reason], 4000);
    this.showJoin();
    this.ui.setJoinMessage(REJECT_TEXT[reason], 'error');
  }

  private leaveOnline() {
    this.joined = false;
    this.timeSynced = false;
    this.remote.clear();
    this.roster = [];
    this.ui.enableChat(false);
  }

  private onMessage(msg: ServerMessage) {
    switch (msg.t) {
      case 'welcome': {
        this.selfId = msg.id;
        this.max = msg.max;
        this.roster = msg.players;
        this.remote.setRoster(msg.players, msg.id);
        this.profile = { ...this.profile, name: msg.name };
        this.syncTime(msg.hour, msg.hps, msg.weather, true);
        if (!this.joined) {
          this.joined = true;
          this.ui.hideJoin();
          this.ui.enableChat(true);
          for (const h of msg.history) if (!this.muted.has(muteKey(h.name))) this.ui.addChat({ name: h.name, text: h.text });
          this.ui.addChat({ name: '', text: `Bienvenue à Rivecourt, ${msg.name} ! Entrée : discuter · Tab : joueurs`, system: true });
          this.ctx.hud.toast(`🏡 Bienvenue, ${msg.name} !`, 3000);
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
        this.remote.snapshot(msg.players);
        break;
      case 'chat':
        if (msg.id !== this.selfId && this.muted.has(muteKey(msg.name))) break;
        this.ui.addChat({ name: msg.name, text: msg.text, self: msg.id === this.selfId });
        if (msg.id !== this.selfId) this.remote.say(msg.id, msg.text);
        break;
      case 'time':
        this.syncTime(msg.hour, msg.hps, msg.weather, false);
        break;
      case 'notice':
        this.ctx.hud.toast(`ℹ️ ${msg.text}`, 3500);
        this.ui.addChat({ name: '', text: msg.text, system: true });
        break;
      default:
        break;
    }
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
    this.acc += dt;
    if (this.acc < SEND_INTERVAL) return;
    this.acc = 0;
    const p = this.player;
    const yaw = round2(p.inCar && p.car ? p.car.heading : p.yaw);
    const x = round2(p.pos.x), y = round2(p.pos.y), z = round2(p.pos.z);
    const st = this.stateOf();
    const last = this.lastSent;
    const now = performance.now();
    const moved = Math.abs(x - last.x) + Math.abs(y - last.y) + Math.abs(z - last.z) > 0.02 || Math.abs(yaw - last.yaw) > 0.02 || st !== last.st;
    if (!moved && now - last.at < KEEPALIVE_MS) return;
    this.lastSent = { x, y, z, yaw, st, at: now };
    this.net.send({ t: 'move', x, y, z, yaw, st });
  }

  dispose() {
    this.net.dispose();
    this.remote.clear();
    this.ui.enableChat(false);
    this.ui.hideJoin();
  }
}
