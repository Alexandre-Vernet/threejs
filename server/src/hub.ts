import {
  AVATAR_COUNT,
  CHAT_MAX_LENGTH,
  INTEREST_RADIUS,
  MAX_PLAYERS,
  MAX_QUEUE,
  PROTOCOL_VERSION,
  nicknameKey,
  normalizeNickname,
  parseClientMessage,
  validateNickname,
  type ChatEntry,
  type ClientMessage,
  type HelloMessage,
  type PlayerInfo,
  type PlayerSnap,
  type PlayerState,
  type RejectReason,
  type ServerMessage,
} from '@rivecourt/shared';
import { WorldClock } from './clock';
import { containsBannedWord, maskBannedWords } from './profanity';
import { TokenBucket } from './ratelimit';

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
}

/** Ce que le transport reçoit en échange d'une connexion. */
export interface Handle {
  receive(raw: string): void;
  close(): void;
}

interface Session {
  conn: Connection;
  phase: 'new' | 'queued' | 'playing' | 'closed';
  hello?: HelloMessage;
  id: number;
  name: string;
  key: string;
  avatar: number;
  token: string;
  /** dernière position reçue (absente tant que le joueur n'a rien envoyé) */
  pos?: PlayerSnap;
  /** vrai si le dernier instantané envoyé contenait des joueurs (pour envoyer une liste vide une fois, puis se taire) */
  sentPlayers: boolean;
  moveBucket: TokenBucket;
  chatBucket: TokenBucket;
  lastChat: { text: string; at: number } | null;
  mutedUntil: number;
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const REPORT_WINDOW_MS = 10 * 60_000;
const REPORT_MUTE_THRESHOLD = 3;
const MUTE_MS = 10 * 60_000;
const HISTORY_SIZE = 20;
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
  private history: ChatEntry[] = [];
  /** signalements : cible → (signaleur → date) */
  private reports = new Map<number, Map<number, number>>();

  constructor(opts: HubOptions = {}, clock?: WorldClock) {
    this.maxPlayers = Math.min(opts.maxPlayers ?? MAX_PLAYERS, MAX_PLAYERS);
    this.maxQueue = opts.maxQueue ?? MAX_QUEUE;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? (() => undefined);
    this.clock = clock ?? new WorldClock({ now: this.now });
  }

  get online(): number {
    return this.players.size;
  }

  get queued(): number {
    return this.queue.length;
  }

  /** Enregistre une nouvelle connexion. */
  connect(conn: Connection): Handle {
    const s: Session = {
      conn,
      phase: 'new',
      id: 0,
      name: '',
      key: '',
      avatar: 0,
      token: '',
      sentPlayers: false,
      moveBucket: new TokenBucket(30, 20, this.now),
      chatBucket: new TokenBucket(3, 1 / 1.5, this.now),
      lastChat: null,
      mutedUntil: 0,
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
    this.onGameMessage(s, msg);
  }

  private onGameMessage(s: Session, msg: Exclude<ClientMessage, HelloMessage>) {
    switch (msg.t) {
      case 'move':
        if (!s.moveBucket.take()) return;
        s.pos = { id: s.id, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, st: msg.st as PlayerState };
        return;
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

    s.hello = msg;
    s.name = name;
    s.key = key;
    s.avatar = msg.avatar < 0 || msg.avatar >= AVATAR_COUNT ? 0 : msg.avatar;
    s.token = msg.token;

    if (this.players.size < this.maxPlayers) return this.admit(s);
    if (this.queue.length >= this.maxQueue) return this.reject(s, 'full');
    s.phase = 'queued';
    this.queue.push(s);
    this.sendQueuePositions();
  }

  private admit(s: Session) {
    s.phase = 'playing';
    s.id = this.nextId++;
    this.players.set(s.id, s);
    const info = this.info(s);
    s.conn.send({
      t: 'welcome',
      id: s.id,
      name: s.name,
      players: [...this.players.values()].map((p) => this.info(p)),
      max: this.maxPlayers,
      hour: this.clock.hour(),
      hps: this.clock.hps,
      weather: this.clock.weather,
      history: this.history,
    });
    this.broadcast({ t: 'join', player: info }, s);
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
    if (s.lastChat && s.lastChat.text === clean && now - s.lastChat.at < DUPLICATE_WINDOW_MS)
      return this.notice(s, 'Message déjà envoyé.');
    s.lastChat = { text: clean, at: now };
    const text = maskBannedWords(clean);
    const entry: ChatEntry = { id: s.id, name: s.name, text };
    this.history.push(entry);
    if (this.history.length > HISTORY_SIZE) this.history.shift();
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
    this.log(
      `! signalement : ${s.name} (#${s.id}) → ${target.name} (#${target.id}) : ${reason.slice(0, 100)}`,
    );
    this.notice(s, `Merci, ${target.name} a été signalé.`);
    if (byReporter.size >= REPORT_MUTE_THRESHOLD && now >= target.mutedUntil) {
      target.mutedUntil = now + MUTE_MS;
      this.log(
        `! ${target.name} (#${target.id}) réduit au silence (${byReporter.size} signalements)`,
      );
      this.notice(
        target,
        'Plusieurs joueurs vous ont signalé : le chat est désactivé pour 10 minutes.',
      );
    }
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
      this.players.delete(s.id);
      this.reports.delete(s.id);
      for (const byReporter of this.reports.values()) byReporter.delete(s.id);
      this.broadcast({ t: 'leave', id: s.id });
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

  /** À appeler à la fréquence des positions : envoie à chacun les joueurs de son voisinage. */
  tick() {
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
      me.conn.send({ t: 'snap', players: near });
    }
  }

  /** À appeler toutes les quelques secondes : recale l'horloge des clients et diffuse les changements de météo. */
  syncTime() {
    this.clock.tick();
    this.broadcast({
      t: 'time',
      hour: this.clock.hour(),
      hps: this.clock.hps,
      weather: this.clock.weather,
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
