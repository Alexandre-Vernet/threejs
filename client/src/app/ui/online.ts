import {
  AVATAR_COUNT,
  CHAT_MAX_LENGTH,
  INVENTORY_SLOTS,
  ITEMS,
  NICKNAME_MAX,
  dayIndex,
  itemDef,
  marketFactor,
  resalePrice,
  sellPrice,
  type ItemCategory,
  type ItemStack,
} from '@rivecourt/shared';
import { isTyping } from '../core/input';
import { Pointer } from '../core/pointer';
import { nameColor } from '../world/remote-players';

export interface PlayerRow {
  id: number;
  name: string;
  self: boolean;
  muted: boolean;
}

/** Onglet d'un menu (rayons d'une boutique). */
export interface MenuTab {
  label: string;
  on: boolean;
  pick: () => void;
}

export interface MenuRow {
  label: string;
  sub?: string;
  enabled: boolean;
  onPick: () => void;
  /** article choisi (menu avec fiche détaillée) */
  selected?: boolean;
}

/** Fiche de l'article choisi dans un menu d'achat : aperçu, description et bouton d'achat. */
export interface MenuDetail {
  title: string;
  icon: string;
  /** image d'aperçu (`data:`) ; absente : l'icône est affichée en grand */
  image?: string;
  lines: string[];
  price: string;
  /** remarque (« il faut une maison… ») */
  note?: string;
  buy: { label: string; enabled: boolean; onPick: () => void };
}

export interface MenuSpec {
  title: string;
  hint?: string;
  tabs?: MenuTab[];
  rows: MenuRow[];
  detail?: MenuDetail;
}

export interface ChatLine {
  name: string;
  text: string;
  self?: boolean;
  system?: boolean;
}

const AVATAR_LABELS = [
  ...'ABCDEF'.split('').map((l) => `Villageois ${l}`),
  ...'ABCDEF'.split('').map((l) => `Villageoise ${l}`),
];

type El<K extends keyof HTMLElementTagNameMap> = HTMLElementTagNameMap[K];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): El<K> {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

/**
 * Interface du mode en ligne : écran de connexion (pseudo + personnage), chat, liste des joueurs.
 * Tout est construit en DOM impératif (comme le reste de l'interface) et stylé dans `styles.scss` (classes `rv-*`).
 */
export class OnlineUi {
  private join?: HTMLElement;
  private joinMsg?: HTMLElement;
  private joinBtn?: HTMLButtonElement;
  private nameInput?: HTMLInputElement;
  private avatarLabel?: HTMLElement;
  /** grand aperçu du personnage choisi et vignettes de la galerie (écran d'accueil) */
  private avatarHero?: HTMLImageElement;
  private avatarThumbs: HTMLButtonElement[] = [];
  private portrait?: (i: number) => string;
  private avatar = 0;

  private chat = h('div', 'rv-chat');
  private log = h('div', 'rv-chat-log');
  private form = h('form', 'rv-chat-form');
  private input = h('input', 'rv-chat-input');
  private chatBtn = h('button', 'rv-chat-btn', '💬');
  /** accès tactile aux poches (K) et à la liste des joueurs (Tab) */
  private pocketsBtn = h('button', 'rv-chat-btn rv-q-pockets', '🎒');
  private playersBtn = h('button', 'rv-chat-btn rv-q-players', '👥');
  private chatEnabled = false;
  private lines: { el: HTMLElement; at: number }[] = [];
  private fadeTimer?: ReturnType<typeof setInterval>;

  private panel = h('div', 'rv-players');
  private panelOpen = false;
  private pockets = h('div', 'rv-pockets');
  private pocketsOpen = false;
  private tab: 'pockets' | 'collection' | 'market' = 'pockets';
  /** objet sélectionné dans les poches (pour le vendre) et quantité en attente de confirmation */
  private pocketSel: string | null = null;
  private discardAsk = 0;
  private storage: ItemStack[] = [];
  private collection = new Set<string>();
  private menu = h('div', 'rv-pockets rv-menu');
  private menuBuild?: () => MenuSpec;
  private money = 0;
  private stacks: ItemStack[] = [];
  private recoveryCode = '';
  private recoveryInput?: HTMLInputElement;
  private statusEl = h('span', 'rv-online');
  private rows: PlayerRow[] = [];

  /** appelé quand l'utilisateur envoie un message, signale ou masque un joueur */
  onSend: (text: string) => void = () => undefined;
  /** les poches viennent d'être ouvertes (guide des premiers pas) */
  onPockets: () => void = () => undefined;
  /** vendre `qty` exemplaires d'un objet des poches (au prix d'achat) */
  onSellItem: (item: string, qty: number) => void = () => undefined;
  onReport: (id: number, name: string) => void = () => undefined;
  onToggleMute: (name: string) => void = () => undefined;
  onFriendRequest: (name: string) => void = () => undefined;
  onTradeInvite: (id: number) => void = () => undefined;

  constructor(private canvas: HTMLCanvasElement) {
    const hud = document.querySelector('.hud') as HTMLElement;

    // chat
    this.input.maxLength = CHAT_MAX_LENGTH;
    this.input.placeholder = 'Écrire un message… (Entrée pour envoyer, Échap pour annuler)';
    this.input.autocomplete = 'off';
    this.input.enterKeyHint = 'send';
    this.form.append(this.input);
    this.chat.append(this.log, this.form);
    this.chatBtn.type = 'button';
    this.chatBtn.title = 'Chat (Entrée)';
    this.chatBtn.addEventListener('click', () => this.openChat());
    for (const [b, title, fn] of [
      [this.pocketsBtn, 'Poches (K)', () => this.togglePockets()],
      [this.playersBtn, 'Joueurs (Tab)', () => this.togglePanel()],
    ] as const) {
      b.type = 'button';
      b.title = title;
      b.hidden = true;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
    }
    hud.append(this.chat, this.chatBtn, this.pocketsBtn, this.playersBtn, this.panel, this.pockets, this.menu);
    this.pockets.hidden = true;
    this.menu.hidden = true;
    this.chat.hidden = true;
    this.chatBtn.hidden = true;
    this.panel.hidden = true;

    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      if (text) this.onSend(text);
      this.closeChat(true);
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeChat(true);
      }
    });
    window.addEventListener('keydown', (e) => {
      if (!this.chatEnabled || (this.join && !this.join.hidden)) return;
      if (e.key === 'Enter' && !isTyping(e.target)) {
        e.preventDefault();
        this.openChat();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        this.togglePanel();
      } else if (e.code === 'KeyK' && !isTyping(e.target)) {
        e.preventDefault();
        this.togglePockets();
      } else if (e.key === 'Escape' && (this.panelOpen || this.pocketsOpen || this.menuBuild)) {
        this.togglePanel(false);
        this.togglePockets(false);
        this.closeMenu();
      }
    });

    // le chat se place au-dessus du panneau d'aide tant qu'il est affiché (ils sont tous deux en bas à gauche)
    const help = document.getElementById('help');
    if (help) {
      new MutationObserver(() => this.placeChat()).observe(help, { attributes: true, attributeFilter: ['class'] });
      this.placeChat();
    }

    // compteur dans la barre d'état
    document.querySelector('.status')?.append(this.statusEl);
    this.statusEl.hidden = true;
  }

  private placeChat() {
    const help = document.getElementById('help');
    const bottom = !help || help.classList.contains('hidden') ? 14 : help.offsetHeight + 30;
    this.chat.style.bottom = `${bottom}px`;
  }

  // ---------- écran de connexion ----------

  /**
   * Écran d'accueil. `portrait(i)` donne l'image d'un personnage (rendue par le moteur du jeu) : un grand aperçu du
   * personnage choisi et la galerie des villageois, pour choisir en voyant à quoi ils ressemblent.
   */
  showJoin(initial: { name: string; avatar: number }, handlers: { onJoin: (name: string, avatar: number, recovery: string) => void; onOffline: () => void; portrait?: (i: number) => string }) {
    this.portrait = handlers.portrait;
    Pointer.hold('join');
    const root = h('div', 'rv-join');
    const card = h('div', 'rv-join-card');
    const title = h('div', 'rv-join-title', 'Rivecourt');
    const sub = h('div', 'rv-join-sub', 'Un village cosy, entre voisins');

    const nameInput = h('input', 'rv-join-name');
    nameInput.type = 'text';
    nameInput.maxLength = NICKNAME_MAX;
    nameInput.placeholder = 'Votre pseudo';
    nameInput.autocomplete = 'off';
    nameInput.spellcheck = false;
    nameInput.value = initial.name;
    nameInput.setAttribute('aria-label', 'Pseudo');

    this.avatar = initial.avatar;
    const picker = h('div', 'rv-join-avatar');
    const prev = h('button', '', '◀');
    const next = h('button', '', '▶');
    prev.type = next.type = 'button';
    const label = h('span');
    this.avatarLabel = label;
    prev.onclick = () => this.setAvatar(this.avatar - 1);
    next.onclick = () => this.setAvatar(this.avatar + 1);
    prev.title = 'Personnage précédent';
    next.title = 'Personnage suivant';
    const middle = h('div', 'rv-join-who');
    const hero = h('img', 'rv-join-hero');
    hero.alt = '';
    this.avatarHero = hero;
    middle.append(hero, label);
    picker.append(prev, middle, next);
    // galerie : les 12 villageois, toucher une vignette le choisit
    const grid = h('div', 'rv-join-cast');
    this.avatarThumbs = [];
    for (let i = 0; i < AVATAR_COUNT; i++) {
      const b = h('button', 'rv-join-face');
      b.type = 'button';
      b.title = AVATAR_LABELS[i]!;
      b.setAttribute('aria-label', AVATAR_LABELS[i]!);
      b.append(h('img'));
      b.onclick = () => this.setAvatar(i);
      grid.append(b);
      this.avatarThumbs.push(b);
    }
    if (!this.portrait) grid.hidden = hero.hidden = true;
    this.setAvatar(this.avatar);
    this.paintPortraits();

    const recovery = h('details', 'rv-join-recovery');
    recovery.append(h('summary', '', 'J’ai déjà un profil (code de récupération)'));
    const recInput = h('input');
    recInput.type = 'text';
    recInput.placeholder = 'Collez votre code ici';
    recInput.autocomplete = 'off';
    recInput.spellcheck = false;
    recovery.append(recInput);
    this.recoveryInput = recInput;

    const msg = h('div', 'rv-join-msg');
    const go = h('button', 'rv-join-go', '🏡 Entrer dans le village');
    go.type = 'submit';
    const solo = h('button', 'rv-join-solo', 'Explorer seul (hors ligne)');
    solo.type = 'button';
    const form = h('form', 'rv-join-form');
    form.append(nameInput, picker, grid, go, msg, recovery, solo);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      handlers.onJoin(nameInput.value, this.avatar, recInput.value.trim());
    });
    solo.onclick = () => handlers.onOffline();
    const hint = h('div', 'rv-join-hint', '16 joueurs maximum · Entrée pour discuter · Tab pour la liste des joueurs');
    card.append(title, sub, form, hint);
    root.append(card);
    document.body.append(root);
    this.join = root;
    this.joinMsg = msg;
    this.joinBtn = go;
    this.nameInput = nameInput;
    setTimeout(() => nameInput.focus(), 50);
  }

  private setAvatar(i: number) {
    this.avatar = ((i % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
    if (this.avatarLabel) this.avatarLabel.textContent = `${AVATAR_LABELS[this.avatar]} (${this.avatar + 1}/${AVATAR_COUNT})`;
    this.avatarThumbs.forEach((b, k) => b.classList.toggle('on', k === this.avatar));
    if (this.avatarHero && this.portrait) {
      const url = this.portrait(this.avatar);
      if (url) this.avatarHero.src = url;
    }
  }

  /** Vignettes de la galerie, une par tâche (le premier rendu d'un personnage n'immobilise pas l'écran). */
  private paintPortraits() {
    const portrait = this.portrait;
    if (!portrait) return;
    const thumbs = this.avatarThumbs;
    let i = 0;
    const next = () => {
      if (this.avatarThumbs !== thumbs || i >= thumbs.length) return;
      const img = thumbs[i]!.querySelector('img')!;
      const url = portrait(i);
      if (url) img.src = url;
      i++;
      setTimeout(next, 0);
    };
    setTimeout(next, 0);
  }

  setJoinMessage(text: string, kind: 'info' | 'error' = 'info') {
    if (!this.joinMsg) return;
    this.joinMsg.textContent = text;
    this.joinMsg.dataset['kind'] = kind;
  }

  setJoinBusy(busy: boolean) {
    if (this.joinBtn) this.joinBtn.disabled = busy;
    if (this.nameInput) this.nameInput.disabled = busy;
  }

  hideJoin() {
    this.avatarThumbs = [];
    this.join?.remove();
    this.join = undefined;
    Pointer.release('join', false);
    // on entre dans le village : la souris est prise aussitôt (la validation du pseudo était un geste)
    Pointer.enter();
  }

  get joinVisible() {
    return !!this.join;
  }

  // ---------- chat ----------

  enableChat(on: boolean) {
    this.chatEnabled = on;
    this.chat.hidden = !on;
    this.chatBtn.hidden = !on;
    this.pocketsBtn.hidden = this.playersBtn.hidden = !on;
    this.statusEl.hidden = !on;
    if (!on) {
      this.closeChat(false);
      this.togglePanel(false);
      clearInterval(this.fadeTimer);
    } else {
      this.fadeTimer = setInterval(() => this.fadeLines(), 1000);
    }
  }

  addChat(line: ChatLine) {
    const row = h('div', `rv-chat-line${line.system ? ' system' : ''}${line.self ? ' self' : ''}`);
    if (line.system) row.textContent = line.text;
    else {
      const who = h('b', '', line.name);
      who.style.color = nameColor(line.name);
      row.append(who, document.createTextNode(` ${line.text}`));
    }
    this.log.append(row);
    this.placeChat();
    this.lines.push({ el: row, at: performance.now() });
    while (this.lines.length > 40) this.lines.shift()!.el.remove();
    this.log.scrollTop = this.log.scrollHeight;
    this.chat.classList.add('active');
    this.fadeLines();
  }

  /** Les anciens messages s'estompent quand le champ de saisie est fermé. */
  private fadeLines() {
    const now = performance.now();
    const typing = this.chat.classList.contains('typing');
    let any = false;
    for (const l of this.lines) {
      const old = !typing && now - l.at > 14_000;
      l.el.classList.toggle('old', old);
      if (!old) any = true;
    }
    this.chat.classList.toggle('active', any || typing);
  }

  openChat() {
    if (!this.chatEnabled) return;
    Pointer.hold('chat');
    this.chat.classList.add('typing');
    this.input.value = '';
    // focus immédiat (le style est recalculé à l'appel) : les premières lettres tapées juste après Entrée ne sont pas perdues
    this.input.focus();
    setTimeout(() => this.input.focus(), 0);
    this.fadeLines();
  }

  closeChat(relock: boolean) {
    this.chat.classList.remove('typing');
    this.input.value = '';
    this.input.blur();
    Pointer.release('chat', relock);
    this.fadeLines();
  }

  // ---------- poches ----------

  /** Met à jour l'affichage du portefeuille et des poches. */
  setWallet(money: number, stacks: ItemStack[], storage: ItemStack[] = this.storage) {
    this.money = money;
    this.stacks = stacks;
    this.storage = storage;
    if (this.pocketsOpen) this.renderPockets();
  }

  setRecoveryCode(code: string) {
    this.recoveryCode = code;
    if (this.panelOpen) this.renderPanel();
  }

  togglePockets(force?: boolean) {
    const open = force ?? !this.pocketsOpen;
    if (open === this.pocketsOpen) return;
    this.pocketsOpen = open;
    this.pockets.hidden = !open;
    if (open) this.onPockets();
    if (open) {
      Pointer.hold('pockets');
      this.renderPockets();
    } else Pointer.release('pockets');
  }

  setCollection(ids: string[]) {
    this.collection = new Set(ids);
    if (this.pocketsOpen) this.renderPockets();
  }

  private renderPockets() {
    this.pockets.replaceChildren();
    const title = h('div', 'rv-players-title', 'Mes affaires');
    const close = h('button', 'rv-players-close', '✕');
    close.type = 'button';
    close.onclick = () => this.togglePockets(false);
    title.append(close);
    const tabs = h('div', 'rv-tabs');
    const collectibles = Object.values(ITEMS).filter((d) => d.collectible);
    const labels: [typeof this.tab, string][] = [
      ['pockets', `🎒 Poches ${this.stacks.length}/${INVENTORY_SLOTS}`],
      ['collection', `📖 Collection ${collectibles.filter((d) => this.collection.has(d.id)).length}/${collectibles.length}`],
      ['market', '📈 Cours du jour'],
    ];
    for (const [id, text] of labels) {
      const b = h('button', id === this.tab ? 'on' : '', text);
      b.type = 'button';
      b.onclick = () => {
        this.tab = id;
        this.renderPockets();
      };
      tabs.append(b);
    }
    this.pockets.append(title, tabs, h('div', 'rv-pockets-money', `🪙 ${this.money} pièce${this.money > 1 ? 's' : ''}`));
    if (this.tab === 'pockets') this.renderPocketsTab();
    else if (this.tab === 'collection') this.renderCollectionTab(collectibles);
    else this.renderMarketTab();
    this.pockets.append(h('div', 'rv-players-hint', 'K ou Échap pour fermer'));
  }

  private renderPocketsTab() {
    if (!this.stacks.length) this.pockets.append(h('div', 'rv-pockets-empty', 'Vos poches sont vides. Pêchez, cueillez ou achetez dans une boutique !'));
    const grid = h('div', 'rv-pockets-grid');
    for (const st of this.stacks) {
      const def = itemDef(st.id);
      const cell = h('div', 'rv-pocket');
      cell.title = def?.name ?? st.id;
      cell.append(h('span', 'rv-pocket-icon', def?.icon ?? '📦'), h('span', 'rv-pocket-name', def?.name ?? st.id));
      if (st.qty > 1) cell.append(h('span', 'rv-pocket-qty', `×${st.qty}`));
      if (def?.durability) {
        const bar = h('span', 'rv-pocket-dur');
        const fill = h('i');
        fill.style.width = `${Math.round(((st.dur ?? 0) / def.durability) * 100)}%`;
        bar.append(fill);
        cell.append(bar);
        cell.title = `${def.name} : ${st.dur ?? 0}/${def.durability} utilisations`;
      } else if (def?.sell) {
        const today = sellPrice(st.id, dayIndex(Date.now()));
        cell.append(h('span', 'rv-pocket-price', `≈ ${today} 🪙`));
      }
      cell.classList.toggle('sel', this.pocketSel === st.id);
      cell.onclick = () => {
        this.pocketSel = this.pocketSel === st.id ? null : st.id;
        this.discardAsk = 0;
        this.renderPockets();
      };
      grid.append(cell);
    }
    this.pockets.append(grid);
    // garde-meuble : ce qui ne tenait pas dans les poches (déménagement…), posable directement en décoration
    const stored = this.storage.reduce((n, s) => n + s.qty, 0);
    if (stored)
      this.pockets.append(h('div', 'rv-pockets-storage', `🏬 Garde-meuble : ${stored} meuble${stored > 1 ? 's' : ''} (${this.storage
        .slice(0, 4).map((s) => itemDef(s.id)?.name ?? s.id).join(', ')}${this.storage.length > 4 ? '…' : ''}) — à poser depuis le mode décoration.`));
    this.renderPocketActions();
  }

  /** Ce que rapporte la vente de `qty` exemplaires (les plus petites piles d'abord, comme le serveur). */
  private resaleOf(id: string, qty: number) {
    const day = dayIndex(Date.now());
    let left = qty, total = 0;
    for (const st of this.stacks.filter((x) => x.id === id).sort((a, b) => a.qty - b.qty)) {
      const take = Math.min(left, st.qty);
      total += resalePrice(id, day, st.dur) * take;
      left -= take;
      if (!left) break;
    }
    return total;
  }

  /** Barre d'actions de l'objet choisi : vendre un exemplaire ou tout le tas (après confirmation), au prix d'achat. */
  private renderPocketActions() {
    const id = this.pocketSel;
    const total = id ? this.stacks.filter((s) => s.id === id).reduce((n, s) => n + s.qty, 0) : 0;
    if (!id || total === 0) {
      this.pocketSel = null;
      if (this.stacks.length) this.pockets.append(h('div', 'rv-pockets-empty', 'Touchez un objet pour le vendre (au prix où vous l’avez acheté).'));
      return;
    }
    const def = itemDef(id);
    const bar = h('div', 'rv-pocket-actions');
    const btn = (text: string, fn: () => void, cls = '') => {
      const b = h('button', cls, text);
      b.type = 'button';
      b.onclick = fn;
      return b;
    };
    bar.append(h('b', '', `${def?.icon ?? '📦'} ${def?.name ?? id}${total > 1 ? ` ×${total}` : ''}`));
    const one = this.resaleOf(id, 1), all = this.resaleOf(id, total);
    if (one + all === 0) {
      bar.append(h('span', 'rv-pocket-ask', 'Cet objet ne se vend pas.'));
    } else if (this.discardAsk) {
      const q = Math.min(this.discardAsk, total);
      bar.append(
        h('span', 'rv-pocket-ask', `Vendre ${q > 1 ? `×${q} ` : ''}pour ${this.resaleOf(id, q)} 🪙 ?`),
        btn('Oui, vendre', () => {
          this.discardAsk = 0;
          this.onSellItem(id, q);
        }, 'danger'),
        btn('Non', () => {
          this.discardAsk = 0;
          this.renderPockets();
        }),
      );
    } else {
      bar.append(btn(total > 1 ? `🪙 Vendre 1 (${one} 🪙)` : `🪙 Vendre (${one} 🪙)`, () => {
        this.discardAsk = 1;
        this.renderPockets();
      }));
      if (total > 1)
        bar.append(btn(`🪙 Tout vendre (×${total} : ${all} 🪙)`, () => {
          this.discardAsk = total;
          this.renderPockets();
        }));
    }
    this.pockets.append(bar);
  }

  private renderCollectionTab(collectibles: { id: string; name: string; icon: string }[]) {
    const grid = h('div', 'rv-pockets-grid');
    for (const d of collectibles) {
      const known = this.collection.has(d.id);
      const cell = h('div', `rv-pocket${known ? '' : ' unknown'}`);
      cell.append(h('span', 'rv-pocket-icon', known ? d.icon : '❔'), h('span', 'rv-pocket-name', known ? d.name : '???'));
      grid.append(cell);
    }
    this.pockets.append(grid);
  }

  private renderMarketTab() {
    const day = dayIndex(Date.now());
    const rows: [ItemCategory, string, string][] = [
      ['fish', '🐟 Poissons', 'poissonnerie, sushi'],
      ['fruit', '🍎 Fruits', 'épicerie'],
      ['mushroom', '🍄 Champignons', 'épicerie'],
      ['flower', '🌷 Fleurs', 'fleuriste'],
      ['dish', '🍢 Plats cuisinés', 'salon de thé, crêperie'],
      ['insect', '🦋 Insectes', 'animalerie'],
      ['fossil', '🦴 Fossiles', 'antiquités'],
      ['farm', '🥚 Produits de la ferme', 'épicerie'],
    ];
    const list = h('div', 'rv-market');
    for (const [cat, label, where] of rows) {
      const f = marketFactor(cat, day);
      const arrow = f > 1.05 ? '▲' : f < 0.95 ? '▼' : '＝';
      const row = h('div', `rv-market-row ${f > 1.05 ? 'up' : f < 0.95 ? 'down' : ''}`);
      row.append(h('span', 'rv-market-cat', label), h('span', 'rv-market-f', `${arrow} ×${f.toFixed(2).replace('.', ',')}`), h('small', '', where));
      list.append(row);
    }
    this.pockets.append(list, h('div', 'rv-pockets-empty', 'Les cours changent chaque jour, pour tous les joueurs. Vendez dans le bon commerce !'));
  }

  // ---------- menu (cuisine…) ----------

  /** Ouvre un menu d'actions ; `build` est rappelée à chaque rafraîchissement (les poches ont changé). */
  openMenu(build: () => MenuSpec) {
    this.menuBuild = build;
    this.menu.replaceChildren(); // un autre menu repart en haut de sa liste
    this.menu.hidden = false;
    // sur téléphone, le joystick et les boutons s'effacent : ils recouvraient la fiche et captaient les touchers
    document.body.classList.add('menu-open');
    Pointer.hold('menu');
    this.renderMenu();
  }

  /** Redessine le menu ; `top` : la liste d'articles repart en haut (changement d'onglet). */
  refreshMenu(top = false) {
    if (!this.menuBuild) return;
    if (top) this.menu.replaceChildren();
    this.renderMenu();
  }

  /**
   * Message de confirmation affiché dans le menu ouvert (« ✅ Acheté ! »), quelques secondes : le menu recouvre le
   * milieu de l'écran (et tout l'écran sur téléphone), un toast resterait inaperçu derrière la fiche.
   */
  flashMenu(text: string, ms = 2600) {
    if (!this.menuBuild) return;
    clearTimeout(this.flashTimer);
    this.flash = { text, n: (this.flash?.n ?? 0) + 1 };
    this.renderMenu();
    this.flashTimer = setTimeout(() => {
      this.flash = undefined;
      this.refreshMenu();
    }, ms);
  }

  /** vrai tant qu'un menu (boutique, cuisine…) est ouvert */
  get menuOpen() {
    return !!this.menuBuild;
  }

  private flash?: { text: string; n: number };
  private flashTimer?: ReturnType<typeof setTimeout>;
  private flashShown = 0;

  closeMenu() {
    this.menuBuild = undefined;
    this.shopScroll = 0;
    clearTimeout(this.flashTimer);
    this.flash = undefined;
    document.body.classList.remove('menu-open');
    this.menu.hidden = true;
    Pointer.release('menu');
  }

  /** défilement de la liste d'articles, gardé quand le menu est redessiné (choix d'un article, achat) */
  private shopScroll = 0;

  private renderMenu() {
    const spec = this.menuBuild?.();
    if (!spec) return;
    this.shopScroll = this.menu.querySelector('.rv-shop-list')?.scrollTop ?? 0;
    this.menu.replaceChildren();
    this.menu.classList.toggle('rv-menu-shop', !!spec.detail);
    const title = h('div', 'rv-players-title', spec.title);
    const close = h('button', 'rv-players-close', '✕');
    close.type = 'button';
    close.onclick = () => this.closeMenu();
    title.append(close);
    this.menu.append(title);
    if (spec.tabs?.length) {
      const tabs = h('div', 'rv-tabs rv-menu-tabs');
      for (const t of spec.tabs) {
        const b = h('button', t.on ? 'on' : '', t.label);
        b.type = 'button';
        b.onclick = t.pick;
        tabs.append(b);
      }
      this.menu.append(tabs);
    }
    // avec une fiche : la liste à gauche, l'aperçu et le bouton d'achat à droite (au-dessus en portrait)
    const shop = spec.detail ? h('div', 'rv-shop') : undefined;
    const list = shop ? h('div', 'rv-shop-list') : this.menu;
    for (const r of spec.rows) {
      const row = h('button', r.selected ? 'rv-menu-row on' : 'rv-menu-row');
      row.type = 'button';
      row.disabled = !r.enabled;
      row.append(h('b', '', r.label));
      if (r.sub) row.append(h('small', '', r.sub));
      row.onclick = r.onPick;
      list.append(row);
    }
    if (shop && spec.detail) {
      const d = spec.detail;
      const card = h('div', 'rv-shop-detail');
      const view = h('div', 'rv-preview');
      if (d.image) {
        const img = h('img');
        img.src = d.image;
        img.alt = d.title;
        view.append(img);
      } else view.append(h('span', 'rv-preview-icon', d.icon));
      card.append(view, h('b', 'rv-detail-title', d.title));
      for (const line of d.lines) card.append(h('small', 'rv-detail-line', line));
      if (d.note) card.append(h('small', 'rv-detail-note', d.note));
      if (this.flash) card.append(this.flashEl());
      const buy = h('button', 'rv-buy', `${d.buy.label} — ${d.price}`);
      buy.type = 'button';
      buy.disabled = !d.buy.enabled;
      buy.onclick = d.buy.onPick;
      card.append(buy);
      shop.append(list, card);
      this.menu.append(shop);
      list.scrollTop = this.shopScroll;
    }
    // menu sans fiche (cuisine…) : le message s'affiche sous le titre
    if (!shop && this.flash) this.menu.insertBefore(this.flashEl(), this.menu.children[1] ?? null);
    this.menu.append(h('div', 'rv-players-hint', spec.hint ?? 'Échap pour fermer'));
  }

  /** bandeau « ✅ Acheté ! » ; l'animation ne rejoue que pour un nouveau message (pas à chaque redessin) */
  private flashEl() {
    const f = this.flash!;
    const el = h('div', f.n !== this.flashShown ? 'rv-menu-flash pop' : 'rv-menu-flash', f.text);
    el.setAttribute('role', 'status');
    this.flashShown = f.n;
    return el;
  }

  // ---------- liste des joueurs ----------

  setOnlineText(text: string) {
    this.statusEl.textContent = text;
  }

  setPlayers(rows: PlayerRow[]) {
    this.rows = rows;
    if (this.panelOpen) this.renderPanel();
  }

  togglePanel(force?: boolean) {
    const open = force ?? !this.panelOpen;
    if (open === this.panelOpen) return;
    this.panelOpen = open;
    this.panel.hidden = !open;
    if (open) {
      Pointer.hold('players');
      this.renderPanel();
    } else Pointer.release('players');
  }

  private renderPanel() {
    this.panel.replaceChildren();
    const title = h('div', 'rv-players-title', `Joueurs en ligne (${this.rows.length})`);
    const close = h('button', 'rv-players-close', '✕');
    close.type = 'button';
    close.onclick = () => this.togglePanel(false);
    title.append(close);
    this.panel.append(title);
    for (const r of this.rows) {
      const row = h('div', 'rv-player');
      const name = h('span', 'rv-player-name', r.self ? `${r.name} (vous)` : r.name);
      name.style.color = nameColor(r.name);
      row.append(name);
      if (!r.self) {
        const friend = h('button', '', '🤝');
        friend.type = 'button';
        friend.title = 'Demander en ami';
        friend.onclick = () => this.onFriendRequest(r.name);
        const trade = h('button', '', '🔄');
        trade.type = 'button';
        trade.title = 'Proposer un échange (restez proches)';
        trade.onclick = () => {
          this.togglePanel(false);
          this.onTradeInvite(r.id);
        };
        const mute = h('button', r.muted ? 'on' : '', r.muted ? '🔇' : '🔈');
        mute.type = 'button';
        mute.title = r.muted ? 'Réactiver ce joueur' : 'Masquer ses messages';
        mute.onclick = () => this.onToggleMute(r.name);
        const report = h('button', '', '🚩');
        report.type = 'button';
        report.title = 'Signaler ce joueur';
        report.onclick = () => this.onReport(r.id, r.name);
        row.append(friend, trade, mute, report);
      }
      this.panel.append(row);
    }
    if (this.recoveryCode) {
      const box = h('div', 'rv-recovery');
      box.append(h('div', 'rv-recovery-title', 'Code de récupération de votre profil'));
      const code = h('code', '', this.recoveryCode);
      const copy = h('button', '', 'Copier');
      copy.type = 'button';
      copy.onclick = () => {
        void navigator.clipboard?.writeText(this.recoveryCode).then(() => (copy.textContent = 'Copié ✓'));
      };
      box.append(code, copy, h('div', 'rv-recovery-hint', 'Gardez-le : il permet de retrouver votre village sur un autre appareil.'));
      this.panel.append(box);
    }
    this.panel.append(h('div', 'rv-players-hint', 'Tab ou Échap pour fermer · G émotes · L amis'));
  }
}
