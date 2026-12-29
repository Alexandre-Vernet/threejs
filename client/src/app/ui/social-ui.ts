import {
  EMOTES,
  MAX_FRIENDS,
  PROJECTS,
  TRADE_MAX_STACKS,
  itemDef,
  type FriendOp,
  type FriendsState,
  type ItemStack,
  type ProjectState,
  type TradeView,
} from '@rivecourt/shared';
import { isTyping } from '../core/input';
import { Pointer } from '../core/pointer';
import { nameColor } from '../world/remote-players';

type El<K extends keyof HTMLElementTagNameMap> = HTMLElementTagNameMap[K];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): El<K> {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function button(label: string, onClick: () => void, cls = '', title?: string): HTMLButtonElement {
  const b = h('button', cls, label);
  b.type = 'button';
  b.onclick = onClick;
  if (title) b.title = title;
  return b;
}

/** Délai (ms) pendant lequel on groupe les modifications d'une offre avant de les envoyer. */
const OFFER_DEBOUNCE_MS = 250;
const DONATIONS = [5, 10, 25, 50, 100];

/**
 * Interface sociale : barre d'émotes (G), liste d'amis (L), fenêtre d'échange et panneau du projet du village.
 * Construite en DOM impératif comme le reste de l'interface ; styles `rv-*` dans `styles.scss`.
 */
export class SocialUi {
  private emotes = h('div', 'rv-emotes');
  private friends = h('div', 'rv-pockets rv-modal rv-friends');
  private trade = h('div', 'rv-pockets rv-modal rv-trade');
  private project = h('div', 'rv-pockets rv-modal rv-project');

  private enabled = false;
  private friendsOpen = false;
  private projectOpen = false;
  private state: FriendsState = { friends: [], requests: [], sent: [] };
  private projectState: ProjectState = { done: [], top: [] };
  private pseudo = '';

  private tradeView: TradeView | null = null;
  private stacks: ItemStack[] = [];
  private money = 0;
  /** mon offre en cours de modification (envoyée au serveur après un court délai) */
  private draft = { items: new Map<string, number>(), coins: 0 };
  private offerTimer?: ReturnType<typeof setTimeout>;

  onFriend: (op: FriendOp, name: string) => void = () => undefined;
  onTeleport: (id: number) => void = () => undefined;
  onTradeInvite: (id: number) => void = () => undefined;
  onEmote: (name: string) => void = () => undefined;
  onTrade: (op: 'accept' | 'decline' | 'cancel' | 'confirm') => void = () => undefined;
  onOffer: (items: { id: string; qty: number }[], coins: number) => void = () => undefined;
  onFund: (amount: number) => void = () => undefined;
  /** en ligne : les dons sont possibles (hors ligne, le panneau explique qu'il faut se connecter) */
  online: () => boolean = () => false;

  constructor() {
    const hud = document.querySelector('.hud') as HTMLElement;
    hud.append(this.emotes, this.friends, this.trade, this.project);
    for (const el of [this.emotes, this.friends, this.trade, this.project]) el.hidden = true;
    this.buildEmotes();

    window.addEventListener('keydown', (e) => {
      if (!this.enabled || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyG') {
        e.preventDefault();
        this.toggleEmotes();
      } else if (e.code === 'KeyL') {
        e.preventDefault();
        this.toggleFriends();
      } else if (!this.emotes.hidden && /^Digit[1-9]$/.test(e.code)) {
        const def = EMOTES[Number(e.code.slice(5)) - 1];
        if (def) this.pickEmote(def.id);
      } else if (e.key === 'Escape') {
        this.toggleEmotes(false);
        this.toggleFriends(false);
        this.closeProject();
      }
    });
  }

  enable(on: boolean) {
    this.enabled = on;
    if (!on) {
      this.toggleEmotes(false);
      this.toggleFriends(false);
      this.closeProject();
      this.setTrade(null);
    }
  }

  /** vrai quand une fenêtre sociale est ouverte (le jeu ne doit pas reprendre la souris) */
  get isOpen() {
    return this.friendsOpen || this.projectOpen || !!this.tradeView || !this.emotes.hidden;
  }

  setWallet(money: number, stacks: ItemStack[]) {
    this.money = money;
    this.stacks = stacks;
    if (this.tradeView) this.renderTrade();
    if (this.projectOpen) this.renderProject();
  }

  // ---------- émotes ----------

  private buildEmotes() {
    EMOTES.forEach((def, i) => {
      const b = h('button', 'rv-emote');
      b.type = 'button';
      b.title = `${def.label} (${i + 1})`;
      b.append(h('span', 'rv-emote-icon', def.icon), h('small', '', `${i + 1}`));
      b.onclick = () => this.pickEmote(def.id);
      this.emotes.append(b);
    });
  }

  private pickEmote(id: string) {
    this.toggleEmotes(false);
    this.onEmote(id);
  }

  toggleEmotes(force?: boolean) {
    const open = (force ?? this.emotes.hidden) && this.enabled;
    this.emotes.hidden = !open;
  }

  // ---------- amis ----------

  setFriends(state: FriendsState) {
    this.state = state;
    if (this.friendsOpen) this.renderFriends();
  }

  toggleFriends(force?: boolean) {
    const open = (force ?? !this.friendsOpen) && this.enabled;
    if (open === this.friendsOpen) return;
    this.friendsOpen = open;
    this.friends.hidden = !open;
    if (open) {
      Pointer.hold('friends');
      this.renderFriends();
    } else Pointer.release('friends');
  }

  private renderFriends() {
    const f = this.friends;
    f.replaceChildren();
    const title = h('div', 'rv-players-title', `Mes amis (${this.state.friends.length}/${MAX_FRIENDS})`);
    title.append(button('✕', () => this.toggleFriends(false), 'rv-players-close'));
    f.append(title);

    // ajout par pseudo
    const form = h('form', 'rv-friends-add');
    const input = h('input');
    input.placeholder = 'Pseudo à ajouter';
    input.maxLength = 24;
    input.autocomplete = 'off';
    input.value = this.pseudo;
    input.oninput = () => (this.pseudo = input.value);
    const add = h('button', '', 'Demander');
    add.type = 'submit';
    form.append(input, add);
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      this.pseudo = '';
      input.value = '';
      this.onFriend('request', name);
    };
    f.append(form);

    if (this.state.requests.length) {
      f.append(h('div', 'rv-friends-sub', 'Demandes reçues'));
      for (const name of this.state.requests) {
        const row = h('div', 'rv-player');
        const label = h('span', 'rv-player-name', name);
        label.style.color = nameColor(name);
        row.append(
          label,
          button('✓ Accepter', () => this.onFriend('accept', name), 'ok'),
          button('✕', () => this.onFriend('decline', name), '', 'Refuser'),
        );
        f.append(row);
      }
    }

    f.append(h('div', 'rv-friends-sub', 'Amis'));
    if (!this.state.friends.length)
      f.append(h('div', 'rv-pockets-empty', 'Pas encore d’ami. Demandez-en un par pseudo, ou depuis la liste des joueurs (Tab).'));
    for (const fr of this.state.friends) {
      const row = h('div', 'rv-player');
      row.append(h('span', `rv-dot${fr.online ? ' on' : ''}`, '●'));
      const label = h('span', 'rv-player-name', fr.name);
      label.style.color = nameColor(fr.name);
      row.append(label);
      if (fr.online && fr.id !== undefined) {
        const id = fr.id;
        row.append(
          button('🚶', () => this.onTeleport(id), '', `Rejoindre ${fr.name}`),
          button('🔄', () => this.onTradeInvite(id), '', `Proposer un échange à ${fr.name}`),
        );
      } else row.append(h('small', 'rv-friends-off', 'hors ligne'));
      row.append(button('✕', () => this.onFriend('remove', fr.name), '', `Retirer ${fr.name}`));
      f.append(row);
    }

    if (this.state.sent.length)
      f.append(h('div', 'rv-friends-sent', `Demandes envoyées, en attente : ${this.state.sent.join(', ')}`));
    f.append(h('div', 'rv-players-hint', 'L ou Échap pour fermer'));
  }

  // ---------- échanges ----------

  /** Reçoit l'état de mon échange (null : aucun). */
  setTrade(view: TradeView | null) {
    const wasOpen = !!this.tradeView;
    this.tradeView = view;
    if (!view) {
      this.trade.hidden = true;
      clearTimeout(this.offerTimer);
      this.offerTimer = undefined;
      Pointer.release('trade');
      return;
    }
    if (!wasOpen) Pointer.hold('trade');
    // la copie du serveur remplace mon brouillon, sauf pendant que je modifie mon offre
    if (this.offerTimer === undefined) {
      this.draft = { items: new Map(view.mine.items.map((i) => [i.id, i.qty])), coins: view.mine.coins };
    }
    this.trade.hidden = false;
    this.renderTrade();
  }

  private sendOffer() {
    clearTimeout(this.offerTimer);
    this.offerTimer = setTimeout(() => {
      this.offerTimer = undefined;
      this.onOffer(
        [...this.draft.items].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty })),
        this.draft.coins,
      );
    }, OFFER_DEBOUNCE_MS);
  }

  private owned(id: string) {
    return this.stacks.filter((s) => s.id === id).reduce((n, s) => n + s.qty, 0);
  }

  private renderTrade() {
    const v = this.tradeView;
    const t = this.trade;
    t.replaceChildren();
    if (!v) return;
    const title = h('div', 'rv-players-title', `🔄 Échange avec ${v.with.name}`);
    title.append(button('✕', () => this.onTrade(v.phase === 'invited' && v.incoming ? 'decline' : 'cancel'), 'rv-players-close', 'Annuler'));
    t.append(title);

    if (v.phase === 'invited') {
      if (v.incoming) {
        t.append(
          h('div', 'rv-pockets-empty', `${v.with.name} vous propose un échange.`),
          button('✓ Accepter', () => this.onTrade('accept'), 'rv-join-go'),
          button('Refuser', () => this.onTrade('decline'), 'rv-leave'),
        );
      } else {
        t.append(
          h('div', 'rv-pockets-empty', `En attente de la réponse de ${v.with.name}…`),
          button('Annuler', () => this.onTrade('cancel'), 'rv-leave'),
        );
      }
      return;
    }

    const cols = h('div', 'rv-trade-cols');

    // mon offre (modifiable)
    const mine = h('div', 'rv-trade-col');
    mine.append(h('b', '', 'Vous donnez'));
    const tradable = [...new Set(this.stacks.filter((s) => itemDef(s.id)?.durability === undefined).map((s) => s.id))];
    if (!tradable.length) mine.append(h('small', '', 'Rien à donner dans vos poches.'));
    for (const id of tradable) {
      const def = itemDef(id);
      const max = this.owned(id);
      const qty = Math.min(this.draft.items.get(id) ?? 0, max);
      const row = h('div', `rv-trade-row${qty ? ' on' : ''}`);
      row.append(
        h('span', 'rv-trade-name', `${def?.icon ?? '📦'} ${def?.name ?? id}`),
        button('−', () => this.setQty(id, qty - 1, max), '', 'Moins'),
        h('span', 'rv-trade-qty', `${qty}/${max}`),
        button('+', () => this.setQty(id, qty + 1, max), '', 'Plus'),
      );
      mine.append(row);
    }
    const coins = h('div', 'rv-trade-coins');
    const coinInput = h('input');
    coinInput.type = 'number';
    coinInput.min = '0';
    coinInput.max = String(this.money);
    coinInput.value = String(this.draft.coins);
    coinInput.setAttribute('aria-label', 'Pièces à donner');
    coinInput.onchange = () => {
      const n = Math.max(0, Math.min(this.money, Math.floor(Number(coinInput.value) || 0)));
      this.draft.coins = n;
      this.sendOffer();
      this.renderTrade();
    };
    coins.append(h('span', '', '🪙'), coinInput, h('small', '', `sur ${this.money}`));
    mine.append(coins);

    // leur offre (lecture seule)
    const theirs = h('div', 'rv-trade-col');
    theirs.append(h('b', '', `${v.with.name} donne`));
    if (!v.theirs.items.length && !v.theirs.coins) theirs.append(h('small', '', 'Rien pour l’instant.'));
    for (const it of v.theirs.items) {
      const def = itemDef(it.id);
      theirs.append(h('div', 'rv-trade-row on', `${def?.icon ?? '📦'} ${def?.name ?? it.id} ×${it.qty}`));
    }
    if (v.theirs.coins) theirs.append(h('div', 'rv-trade-row on', `🪙 ${v.theirs.coins} pièce${v.theirs.coins > 1 ? 's' : ''}`));
    theirs.append(h('small', v.theirs.confirmed ? 'rv-trade-ok' : '', v.theirs.confirmed ? '✅ A confirmé' : '⏳ N’a pas encore confirmé'));

    cols.append(mine, theirs);
    t.append(cols);
    const stacksUsed = this.draft.items.size;
    if (stacksUsed >= TRADE_MAX_STACKS) t.append(h('small', 'rv-trade-note', `Au plus ${TRADE_MAX_STACKS} objets différents par échange.`));
    t.append(
      button(
        v.mine.confirmed ? '✅ Confirmé (modifier l’offre pour annuler)' : '✅ Confirmer l’échange',
        () => this.onTrade('confirm'),
        'rv-join-go',
      ),
      button('Annuler l’échange', () => this.onTrade('cancel'), 'rv-leave'),
      h('div', 'rv-players-hint', 'Les deux joueurs doivent confirmer, et rester proches l’un de l’autre.'),
    );
  }

  private setQty(id: string, qty: number, max: number) {
    const n = Math.max(0, Math.min(max, qty));
    const next = new Map(this.draft.items);
    if (n === 0) next.delete(id);
    else if (next.size >= TRADE_MAX_STACKS && !next.has(id)) return;
    if (n > 0) next.set(id, n);
    this.draft.items = next;
    this.sendOffer();
    this.renderTrade();
  }

  // ---------- projet du village ----------

  setProject(state: ProjectState) {
    this.projectState = state;
    if (this.projectOpen) this.renderProject();
  }

  openProject() {
    this.projectOpen = true;
    this.project.hidden = false;
    Pointer.hold('project');
    this.renderProject();
  }

  closeProject() {
    this.projectOpen = false;
    this.project.hidden = true;
    Pointer.release('project');
  }

  private renderProject() {
    const p = this.project;
    p.replaceChildren();
    const title = h('div', 'rv-players-title', '🏗️ Projets du village');
    title.append(button('✕', () => this.closeProject(), 'rv-players-close'));
    p.append(title);

    for (const def of PROJECTS) {
      if (!this.projectState.done.includes(def.id)) continue;
      p.append(h('div', 'rv-project-done', `${def.icon} ${def.name} — terminé, merci à tous ! ✓`));
    }

    const cur = this.projectState.current;
    const def = cur && PROJECTS.find((d) => d.id === cur.id);
    if (!cur || !def) {
      p.append(h('div', 'rv-pockets-empty', 'Tous les projets sont terminés : le village est magnifique ! Un grand merci aux habitants.'));
    } else {
      p.append(h('div', 'rv-project-name', `${def.icon} ${def.name}`), h('div', 'rv-project-desc', def.description));
      const bar = h('div', 'rv-project-bar');
      const fill = h('i');
      fill.style.width = `${Math.round((cur.funded / cur.cost) * 100)}%`;
      bar.append(fill);
      p.append(bar, h('div', 'rv-project-count', `${cur.funded} / ${cur.cost} 🪙`));

      if (!this.online()) {
        p.append(h('div', 'rv-pockets-empty', 'Connectez-vous au village pour participer au financement.'));
      } else {
        const left = cur.cost - cur.funded;
        const row = h('div', 'rv-project-give');
        for (const n of DONATIONS) {
          const b = button(`${n} 🪙`, () => this.onFund(n), '', n > left ? `Il ne reste que ${left} 🪙 à financer` : undefined);
          b.disabled = this.money < Math.min(n, left);
          row.append(b);
        }
        p.append(h('div', 'rv-pockets-money', `Vous avez ${this.money} 🪙`), row);
      }
      if (this.projectState.top.length) {
        p.append(h('div', 'rv-friends-sub', 'Les plus généreux'));
        this.projectState.top.forEach((d, i) => {
          const row = h('div', 'rv-project-top');
          const name = h('span', '', `${['🥇', '🥈', '🥉'][i] ?? '•'} ${d.name}`);
          name.style.color = nameColor(d.name);
          row.append(name, h('b', '', `${d.total} 🪙`));
          p.append(row);
        });
      }
    }
    p.append(h('div', 'rv-players-hint', 'Échap pour fermer'));
  }
}
