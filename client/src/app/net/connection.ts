import {
  PROTOCOL_VERSION,
  encode,
  parseServerMessage,
  type ClientMessage,
  type RejectReason,
  type ServerMessage,
  type WelcomeMessage,
} from '@rivecourt/shared';
import type { Profile } from './profile';

export type NetStatus = 'offline' | 'connecting' | 'queued' | 'online' | 'reconnecting';

export interface NetEvents {
  status?: (status: NetStatus, detail?: string) => void;
  /** le serveur a refusé la connexion (pseudo pris, version…) : pas de nouvelle tentative */
  rejected?: (reason: RejectReason, detail?: string) => void;
  message?: (msg: ServerMessage) => void;
}

const MAX_BACKOFF_MS = 15_000;

export const REJECT_TEXT: Record<RejectReason, string> = {
  version: 'Votre version du jeu est trop ancienne : rechargez la page.',
  'bad-nickname': 'Pseudo invalide : 3 à 16 caractères (lettres, chiffres, espace, - _ .).',
  'nickname-taken': 'Ce pseudo est déjà utilisé par un autre joueur.',
  'forbidden-nickname': 'Ce pseudo n’est pas autorisé.',
  full: 'Le village est plein et la file d’attente aussi. Réessayez dans un moment.',
  'rate-limited': 'Trop de nouveaux profils ont été créés depuis votre connexion. Réessayez dans une heure.',
  protocol: 'Erreur de communication avec le serveur.',
  banned: 'Vous avez été banni du village par la modération.',
  kicked: 'Vous avez été expulsé du village par la modération.',
};

/** URL du WebSocket : même domaine que la page, chemin /ws (le proxy de nginx ou d'Angular fait suivre). */
export function defaultUrl(): string {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${location.host}/ws`;
}

/**
 * Connexion au serveur de jeu : envoie le « hello », se reconnecte seule après une coupure
 * (délai croissant) et signale chaque changement d'état.
 */
export class NetClient {
  status: NetStatus = 'offline';
  /** infos de la session, une fois connecté */
  welcome?: WelcomeMessage;
  private ws?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private attempts = 0;
  private wanted = false;
  private pingTimer?: ReturnType<typeof setInterval>;
  /** délai aller-retour mesuré (ms) */
  latency = 0;
  private pingSent = new Map<number, number>();
  private pingN = 0;

  constructor(
    private url: string,
    private events: NetEvents = {},
  ) {}

  get online() {
    return this.status === 'online';
  }

  connect(profile: Profile) {
    this.profile = profile;
    this.wanted = true;
    this.attempts = 0;
    this.open();
  }

  private profile?: Profile;

  disconnect() {
    this.wanted = false;
    clearTimeout(this.retry);
    clearInterval(this.pingTimer);
    this.ws?.close(1000);
    this.ws = undefined;
    this.setStatus('offline');
  }

  send(msg: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN && (this.status === 'online' || msg.t === 'hello')) this.ws.send(encode(msg));
  }

  private open() {
    if (!this.profile) return;
    this.setStatus(this.attempts === 0 ? 'connecting' : 'reconnecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      return this.scheduleRetry();
    }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      const p = this.profile!;
      this.send({ t: 'hello', v: PROTOCOL_VERSION, name: p.name, avatar: p.avatar, token: p.token });
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      const msg = parseServerMessage(ev.data);
      if (msg) this.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearInterval(this.pingTimer);
      this.ws = undefined;
      if (!this.wanted) return;
      // jamais ouvert : le serveur est injoignable ; sinon on a été coupé en cours de partie
      this.scheduleRetry(opened);
    };
    ws.onerror = () => undefined; // onclose suit toujours
  }

  private scheduleRetry(wasOpen = false) {
    this.attempts++;
    if (!wasOpen && this.attempts > 1 && this.welcome === undefined) {
      // première connexion impossible (serveur absent) : on abandonne pour laisser le choix de jouer seul
      this.wanted = false;
      this.setStatus('offline', 'unreachable');
      return;
    }
    this.setStatus('reconnecting');
    const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(this.attempts, 4));
    this.retry = setTimeout(() => this.open(), delay);
  }

  private onMessage(msg: ServerMessage) {
    switch (msg.t) {
      case 'welcome':
        this.welcome = msg;
        this.attempts = 0;
        this.setStatus('online');
        this.startPing();
        break;
      case 'queued':
        this.setStatus('queued', `${msg.position}/${msg.size}`);
        break;
      case 'rejected':
        this.wanted = false; // inutile de réessayer : la réponse sera la même
        this.events.rejected?.(msg.reason, msg.detail);
        this.setStatus('offline', msg.reason);
        break;
      case 'pong': {
        const sent = this.pingSent.get(msg.n);
        if (sent !== undefined) {
          this.latency = Math.round(performance.now() - sent);
          this.pingSent.delete(msg.n);
        }
        break;
      }
      default:
        break;
    }
    this.events.message?.(msg);
  }

  private startPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      const n = ++this.pingN;
      this.pingSent.set(n, performance.now());
      if (this.pingSent.size > 5) this.pingSent.delete(this.pingSent.keys().next().value as number);
      this.send({ t: 'ping', n });
    }, 5000);
  }

  private setStatus(status: NetStatus, detail?: string) {
    this.status = status;
    this.events.status?.(status, detail);
  }

  dispose() {
    this.disconnect();
  }
}
