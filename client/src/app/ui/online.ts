import { AVATAR_COUNT, CHAT_MAX_LENGTH, INVENTORY_SLOTS, NICKNAME_MAX, itemDef, type ItemStack } from '@rivecourt/shared';
import { isTyping } from '../core/input';
import { nameColor } from '../world/remote-players';

export interface PlayerRow {
  id: number;
  name: string;
  self: boolean;
  muted: boolean;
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
  private avatar = 0;

  private chat = h('div', 'rv-chat');
  private log = h('div', 'rv-chat-log');
  private form = h('form', 'rv-chat-form');
  private input = h('input', 'rv-chat-input');
  private chatBtn = h('button', 'rv-chat-btn', '💬');
  private chatEnabled = false;
  private lines: { el: HTMLElement; at: number }[] = [];
  private fadeTimer?: ReturnType<typeof setInterval>;

  private panel = h('div', 'rv-players');
  private panelOpen = false;
  private pockets = h('div', 'rv-pockets');
  private pocketsOpen = false;
  private money = 0;
  private stacks: ItemStack[] = [];
  private recoveryCode = '';
  private recoveryInput?: HTMLInputElement;
  private statusEl = h('span', 'rv-online');
  private rows: PlayerRow[] = [];

  /** appelé quand l'utilisateur envoie un message, signale ou masque un joueur */
  onSend: (text: string) => void = () => undefined;
  onReport: (id: number, name: string) => void = () => undefined;
  onToggleMute: (name: string) => void = () => undefined;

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
    hud.append(this.chat, this.chatBtn, this.panel, this.pockets);
    this.pockets.hidden = true;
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
        this.closeChat(false);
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
      } else if (e.key === 'Escape' && (this.panelOpen || this.pocketsOpen)) {
        this.togglePanel(false);
        this.togglePockets(false);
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

  showJoin(initial: { name: string; avatar: number }, handlers: { onJoin: (name: string, avatar: number, recovery: string) => void; onOffline: () => void }) {
    document.exitPointerLock?.();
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
    picker.append(prev, label, next);
    this.setAvatar(this.avatar);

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
    form.append(nameInput, picker, go, msg, recovery, solo);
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
    this.join?.remove();
    this.join = undefined;
  }

  get joinVisible() {
    return !!this.join;
  }

  // ---------- chat ----------

  enableChat(on: boolean) {
    this.chatEnabled = on;
    this.chat.hidden = !on;
    this.chatBtn.hidden = !on;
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
    document.exitPointerLock?.();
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
    if (relock) this.canvas.requestPointerLock?.();
    this.fadeLines();
  }

  // ---------- poches ----------

  /** Met à jour l'affichage du portefeuille et des poches. */
  setWallet(money: number, stacks: ItemStack[]) {
    this.money = money;
    this.stacks = stacks;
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
    if (open) {
      document.exitPointerLock?.();
      this.renderPockets();
    }
  }

  private renderPockets() {
    this.pockets.replaceChildren();
    const title = h('div', 'rv-players-title', `Poches (${this.stacks.length}/${INVENTORY_SLOTS})`);
    const close = h('button', 'rv-players-close', '✕');
    close.type = 'button';
    close.onclick = () => this.togglePockets(false);
    title.append(close);
    this.pockets.append(title, h('div', 'rv-pockets-money', `🪙 ${this.money} pièce${this.money > 1 ? 's' : ''}`));
    if (!this.stacks.length) this.pockets.append(h('div', 'rv-pockets-empty', 'Vos poches sont vides. Achetez quelque chose dans une boutique !'));
    const grid = h('div', 'rv-pockets-grid');
    for (const st of this.stacks) {
      const def = itemDef(st.id);
      const cell = h('div', 'rv-pocket');
      cell.title = def?.name ?? st.id;
      cell.append(h('span', 'rv-pocket-icon', def?.icon ?? '📦'), h('span', 'rv-pocket-name', def?.name ?? st.id));
      if (st.qty > 1) cell.append(h('span', 'rv-pocket-qty', `×${st.qty}`));
      grid.append(cell);
    }
    this.pockets.append(grid, h('div', 'rv-players-hint', 'K ou Échap pour fermer'));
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
      document.exitPointerLock?.();
      this.renderPanel();
    }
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
        const mute = h('button', r.muted ? 'on' : '', r.muted ? '🔇' : '🔈');
        mute.type = 'button';
        mute.title = r.muted ? 'Réactiver ce joueur' : 'Masquer ses messages';
        mute.onclick = () => this.onToggleMute(r.name);
        const report = h('button', '', '🚩');
        report.type = 'button';
        report.title = 'Signaler ce joueur';
        report.onclick = () => this.onReport(r.id, r.name);
        row.append(mute, report);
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
    this.panel.append(h('div', 'rv-players-hint', 'Tab ou Échap pour fermer'));
  }
}
