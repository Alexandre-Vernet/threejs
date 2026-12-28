import {
  PROJECTS,
  emoteDef,
  type ClientMessage,
  type FriendError,
  type FriendsState,
  type ItemStack,
  type ProjectState,
  type ServerMessage,
  type TradeError,
} from '@rivecourt/shared';
import { SocialUi } from '../ui/social-ui';
import type { Ctx } from './context';
import type { Player } from './player';
import type { RemotePlayers } from './remote-players';
import { VillageProjects } from './village-project';

const FRIEND_ERRORS: Record<FriendError, string> = {
  unknown: 'Aucun habitant ne porte ce pseudo.',
  self: 'C’est vous !',
  already: 'Vous êtes déjà amis.',
  limit: 'La liste d’amis est pleine (ou celle de l’autre joueur).',
  pending: 'Votre demande est déjà en attente.',
  'no-request': 'Cette demande n’existe plus.',
  'not-friend': 'Ce joueur n’est pas dans votre liste d’amis.',
  offline: 'Cet ami n’est pas en ligne.',
  far: 'Vous ne pouvez pas rejoindre un ami tant que l’un de vous deux est dans un bâtiment.',
};

const TRADE_TEXT: Record<TradeError | 'done', string> = {
  done: '✅ Échange terminé !',
  far: '📍 Vous êtes trop éloignés pour échanger.',
  busy: '⏳ Ce joueur est déjà en train d’échanger.',
  unknown: 'Cet échange n’existe plus.',
  invalid: 'Offre invalide.',
  missing: '🎒 Il manque des objets ou des pièces : rien n’a été échangé.',
  full: '🎒 Des poches sont pleines : rien n’a été échangé.',
  declined: 'L’échange a été refusé.',
  cancelled: 'L’échange a été annulé.',
  expired: '⏳ L’invitation à échanger est restée sans réponse.',
  self: 'On ne peut pas échanger avec soi-même.',
};

/**
 * Vie sociale côté client : amis (liste, rejoindre un ami), émotes, échanges entre joueurs et projets du village.
 * Reçoit les messages du serveur et traduit les actions de l'interface en ordres.
 */
export class SocialSystem {
  readonly ui = new SocialUi();
  private projects: VillageProjects;
  private project: ProjectState = { done: [], top: [] };
  private selfId = 0;
  private selfName = '';
  private friendKeys = new Set<string>();

  constructor(
    private ctx: Ctx,
    private player: Player,
    private deps: { send: (m: ClientMessage) => void; online: () => boolean; remote: RemotePlayers },
  ) {
    this.projects = new VillageProjects(ctx, { open: () => this.ui.openProject() });
    const ui = this.ui;
    ui.online = deps.online;
    ui.onFriend = (op, name) => deps.send({ t: 'friend', op, name });
    ui.onTeleport = (id) => {
      if (this.player.inCar) return ctx.hud.toast('🚗 Descendez de voiture pour rejoindre un ami.', 2600);
      deps.send({ t: 'tpfriend', id });
    };
    ui.onTradeInvite = (id) => deps.send({ t: 'trade', op: 'invite', id });
    ui.onEmote = (name) => {
      deps.send({ t: 'emote', name });
      const def = emoteDef(name);
      if (def) ctx.hud.toast(`${def.icon} ${def.label}`, 1200);
    };
    ui.onTrade = (op) => deps.send({ t: 'trade', op });
    ui.onOffer = (items, coins) => deps.send({ t: 'offer', items, coins });
    ui.onFund = (amount) => deps.send({ t: 'fund', amount });
  }

  /** Demande d'ami depuis la liste des joueurs. */
  requestFriend(name: string) {
    this.deps.send({ t: 'friend', op: 'request', name });
  }

  inviteTrade(id: number) {
    this.deps.send({ t: 'trade', op: 'invite', id });
  }

  /** vrai si ce joueur est dans ma liste d'amis (son étiquette porte une étoile) */
  isFriend(name: string): boolean {
    return this.friendKeys.has(name.toLowerCase());
  }

  private setFriends(state: FriendsState) {
    this.friendKeys = new Set(state.friends.map((f) => f.name.toLowerCase()));
    this.ui.setFriends(state);
  }

  onWelcome(selfId: number, selfName: string, friends: FriendsState, project: ProjectState) {
    this.selfId = selfId;
    this.selfName = selfName;
    this.ui.enable(true);
    this.setFriends(friends);
    this.project = project;
    this.ui.setProject(project);
    this.projects.setState(project);
  }

  /** Déconnexion du mode en ligne : les fenêtres se ferment. */
  onLeave() {
    this.ui.enable(false);
  }

  setWallet(money: number, stacks: ItemStack[]) {
    this.ui.setWallet(money, stacks);
  }

  /** Traite un message du serveur ; renvoie vrai s'il était destiné à la vie sociale. */
  onMessage(msg: ServerMessage): boolean {
    const hud = this.ctx.hud;
    switch (msg.t) {
      case 'friends':
        this.setFriends(msg.state);
        return true;
      case 'friendResult': {
        if (!msg.ok) {
          hud.toast(`🤝 ${msg.error ? FRIEND_ERRORS[msg.error] : 'Impossible.'}`, 3200);
          return true;
        }
        const n = msg.name ?? '';
        const text: Record<string, string> = {
          request: `🤝 Demande envoyée à ${n}.`,
          accept: `🤝 ${n} est maintenant votre ami !`,
          decline: `Demande de ${n} refusée.`,
          remove: `${n} a été retiré de vos amis.`,
          tp: `🚶 Vous rejoignez ${n}.`,
        };
        hud.toast(text[msg.op] ?? '', 2600);
        return true;
      }
      case 'teleport':
        this.player.teleportTo(msg.x, msg.y, msg.z, msg.yaw);
        this.ctx.effects.sparkleBurst(this.player.pos.clone().setY(1.2), 0xbfe6ff, 24);
        return true;
      case 'emote':
        if (msg.id !== this.selfId) this.deps.remote.emote(msg.id, msg.name);
        return true;
      case 'tradeState':
        this.ui.setTrade(msg.state);
        if (msg.event) hud.toast(TRADE_TEXT[msg.event], msg.event === 'done' ? 3200 : 3600);
        if (msg.event === 'done') this.ctx.sfx.melody([659, 784, 988], 0.1);
        return true;
      case 'project': {
        const finished = msg.state.done.length > this.project.done.length;
        this.project = msg.state;
        this.ui.setProject(msg.state);
        this.projects.setState(msg.state);
        if (finished) {
          const def = PROJECTS.find((p) => p.id === msg.state.done.at(-1));
          hud.banner('🎉 Projet terminé !', def ? `Le village a financé : ${def.icon} ${def.name}` : '', 5200);
          this.ctx.game.startFireworks(8);
        } else if (msg.donor && msg.donor.name !== this.selfName) {
          // les dons des autres s'annoncent discrètement
          hud.toast(`🏗️ ${msg.donor.name} a donné ${msg.donor.amount} 🪙 au projet du village`, 2600);
        } else if (msg.donor) {
          hud.toast(`🏗️ Merci pour votre don de ${msg.donor.amount} 🪙 !`, 2400);
        }
        return true;
      }
      default:
        return false;
    }
  }
}
