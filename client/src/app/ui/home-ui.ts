import { Pointer } from '../core/pointer';
import { MAIL_MAX_LENGTH, MAX_ALLOWED, itemDef, type FurnitureGroup, type HomePerm, type MailInfo } from '@rivecourt/shared';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

export interface GiftOption {
  id: string;
  name: string;
  icon: string;
  qty: number;
}

export interface DecorItem {
  id: string;
  name: string;
  icon: string;
  qty: number;
  group: FurnitureGroup;
}

export interface DecorState {
  items: DecorItem[];
  selected: string | null;
  pickup: boolean;
  /** mode « déplacer » : on vise un meuble pour le saisir */
  move: boolean;
  /** nom du meuble tenu en main (déplacement en cours) */
  holding: string | null;
  count: number;
  max: number;
  status: string;
  /** conseil de pose pour l'objet sélectionné (mur, plafond…) */
  tip: string;
  /** rayons représentés dans les poches, et rayon affiché */
  groups: { id: FurnitureGroup; label: string; icon: string; count: number }[];
  group: FurnitureGroup | 'all';
}

const PERM_LABEL: Record<HomePerm, string> = {
  open: '🔓 Ouverte à tous',
  friends: '👥 Mes amis et la liste de pseudos',
  closed: '🔒 Fermée',
};

/**
 * Fenêtres liées aux maisons : boîte aux lettres, écriture d'une lettre, réglages d'accès, panneau de décoration.
 * (Styles dans `styles.scss`, classes `rv-*`.)
 */
export class HomeUi {
  private modal = h('div', 'rv-pockets rv-modal');
  private decor = h('div', 'rv-decor');
  private open = false;
  /** appelé quand une fenêtre se ferme */
  onClose: () => void = () => undefined;

  constructor() {
    const hud = document.querySelector('.hud') as HTMLElement;
    hud.append(this.modal, this.decor);
    this.modal.hidden = true;
    this.decor.hidden = true;
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.open) this.close();
    });
  }

  get isOpen() {
    return this.open;
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.modal.hidden = true;
    this.modal.replaceChildren();
    Pointer.release('home-modal');
    this.onClose();
  }

  private show(title: string) {
    Pointer.hold('home-modal');
    this.open = true;
    this.modal.hidden = false;
    this.modal.replaceChildren();
    const head = h('div', 'rv-players-title', title);
    const x = h('button', 'rv-players-close', '✕');
    x.type = 'button';
    x.onclick = () => this.close();
    head.append(x);
    this.modal.append(head);
  }

  // ---------- boîte aux lettres ----------

  openMailbox(owner: string, mails: MailInfo[], actions: { take: (id: number) => void; del: (id: number) => void }) {
    this.show(`📬 Boîte aux lettres de ${owner}`);
    if (!mails.length) this.modal.append(h('div', 'rv-pockets-empty', 'Aucune lettre pour le moment.'));
    for (const m of [...mails].reverse()) {
      const card = h('div', 'rv-mail');
      card.append(h('div', 'rv-mail-from', `✉️ ${m.from} · ${new Date(m.at).toLocaleDateString('fr-FR')}`));
      if (m.text) card.append(h('div', 'rv-mail-text', m.text));
      const row = h('div', 'rv-mail-actions');
      if (m.item) {
        const def = itemDef(m.item);
        const take = h('button', '', `Prendre : ${def?.icon ?? '🎁'} ${def?.name ?? m.item}`);
        take.type = 'button';
        take.onclick = () => actions.take(m.id);
        row.append(take);
      }
      const del = h('button', '', m.item ? 'Jeter' : 'Supprimer');
      del.type = 'button';
      del.onclick = () => actions.del(m.id);
      row.append(del);
      card.append(row);
      this.modal.append(card);
    }
    this.modal.append(h('div', 'rv-players-hint', 'Échap pour fermer'));
  }

  openCompose(owner: string, gifts: GiftOption[], send: (text: string, item?: string) => void) {
    this.show(`✉️ Une lettre pour ${owner}`);
    const text = h('textarea', 'rv-compose-text');
    text.maxLength = MAIL_MAX_LENGTH;
    text.rows = 4;
    text.placeholder = 'Votre mot…';
    const select = h('select', 'rv-compose-gift');
    select.append(Object.assign(h('option'), { value: '', textContent: 'Sans cadeau' }));
    for (const g of gifts) select.append(Object.assign(h('option'), { value: g.id, textContent: `${g.icon} ${g.name} (×${g.qty})` }));
    const go = h('button', 'rv-join-go', 'Glisser dans la boîte');
    go.type = 'button';
    go.onclick = () => {
      if (!text.value.trim() && !select.value) return;
      send(text.value.trim(), select.value || undefined);
      this.close();
    };
    this.modal.append(text, h('div', 'rv-compose-label', 'Joindre un objet :'), select, go, h('div', 'rv-players-hint', 'Une lettre toutes les 30 s · Échap pour annuler'));
    setTimeout(() => text.focus(), 30);
  }

  // ---------- réglages de la maison ----------

  openSettings(title: string, perm: HomePerm, allowed: string[], handlers: { save: (perm: HomePerm, allowed: string[]) => void; leave: () => void }) {
    this.show(title);
    let current = perm;
    const radios = h('div', 'rv-perms');
    const list = h('textarea', 'rv-compose-text');
    list.rows = 3;
    list.value = allowed.join(', ');
    list.placeholder = 'Pseudos admis, séparés par des virgules';
    const refresh = () => {
      radios.replaceChildren();
      for (const p of ['open', 'friends', 'closed'] as HomePerm[]) {
        const b = h('button', p === current ? 'on' : '', PERM_LABEL[p]);
        b.type = 'button';
        b.onclick = () => {
          current = p;
          refresh();
        };
        radios.append(b);
      }
      list.hidden = current !== 'friends';
    };
    refresh();
    const save = h('button', 'rv-join-go', 'Enregistrer');
    save.type = 'button';
    save.onclick = () => {
      handlers.save(current, list.value.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_ALLOWED));
      this.close();
    };
    const leave = h('button', 'rv-leave', 'Quitter ce logement…');
    leave.type = 'button';
    leave.onclick = () => {
      if (confirm('Quitter ce logement ? Vos meubles reviendront dans vos poches.')) {
        handlers.leave();
        this.close();
      }
    };
    this.modal.append(h('div', 'rv-compose-label', 'Qui peut visiter ?'), radios, list, save, leave, h('div', 'rv-players-hint', 'Échap pour fermer'));
  }

  // ---------- décoration ----------

  /** Fait défiler la liste jusqu'à l'objet sélectionné (navigation aux flèches). */
  scrollDecorToSelection() {
    (this.decor.querySelector('.rv-decor-items > button.on:not(.rv-decor-done)') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  }

  setDecor(state: DecorState | null, handlers?: { select: (id: string) => void; pickup: () => void; move: () => void; done: () => void; group: (g: FurnitureGroup | 'all') => void }) {
    document.body.classList.toggle('decorating', !!state && !!handlers);
    if (!state || !handlers) {
      this.decor.hidden = true;
      this.decor.replaceChildren();
      return;
    }
    this.decor.hidden = false;
    this.decor.replaceChildren();
    this.decor.append(h('div', 'rv-decor-title', `🛋️ Décoration (${state.count}/${state.max})`));
    const touch = document.body.classList.contains('touch');
    this.decor.append(h('div', 'rv-decor-hint', state.holding
      ? touch ? `✋ ${state.holding} en main : visez sa nouvelle place puis 🛋️ Poser · ☰ : tourner · « Déplacer » : annuler` : `✋ ${state.holding} en main : cliquez pour le reposer · R : tourner · Échap ou clic droit : annuler`
      : state.move ? touch ? 'Visez un meuble (centre de l’écran) puis 🛋️ pour le saisir.' : 'Cliquez sur un meuble pour le saisir (ou clic droit sur n’importe quel meuble) · Échap : annuler'
      : touch
        ? state.pickup ? 'Visez un meuble (centre de l’écran) puis 🛋️ pour le ranger.' : 'Visez le sol puis 🛋️ Poser · ☰ : tourner'
        : state.pickup ? 'Cliquez sur un meuble pour le ranger · Échap : annuler' : 'Pointez et cliquez pour poser · R : tourner · molette ou ←/→ : objet · ↑/↓ : rayon · clic droit : déplacer un meuble · clic droit maintenu : tourner la vue'));
    if (state.tip && !state.pickup) this.decor.append(h('div', 'rv-decor-tip', state.tip));
    if (!state.items.length) this.decor.append(h('div', 'rv-decor-hint', 'Aucun meuble en poche : achetez-en chez l’antiquaire, la quincaillerie, le fleuriste, la librairie, le magasin de jouets ou l’animalerie.'));
    // rayons : on ne montre qu'une famille à la fois quand les poches se remplissent
    if (state.groups.length > 1) {
      const chips = h('div', 'rv-decor-groups');
      const chip = (id: FurnitureGroup | 'all', label: string, text: string, on: boolean) => {
        const b = h('button', on ? 'on' : '', text);
        b.type = 'button';
        b.title = label;
        b.onclick = () => handlers.group(id);
        chips.append(b);
      };
      chip('all', 'Tout', `Tout (${state.items.length})`, state.group === 'all');
      for (const g of state.groups) chip(g.id, g.label, `${g.icon} ${g.count}`, state.group === g.id);
      this.decor.append(chips);
    }
    // les articles et les boutons forment une rangée défilante sur téléphone (styles.scss) ; sur PC, une liste
    const list = h('div', 'rv-decor-items');
    this.decor.append(list);
    for (const it of state.items.filter((i) => state.group === 'all' || i.group === state.group)) {
      const b = h('button', !state.pickup && state.selected === it.id ? 'on' : '', `${it.icon} ${it.name} ×${it.qty}`);
      b.type = 'button';
      b.onclick = () => handlers.select(it.id);
      list.append(b);
    }
    const move = h('button', state.move || state.holding ? 'on rv-decor-pick' : 'rv-decor-pick', '✋ Déplacer un meuble');
    move.type = 'button';
    move.onclick = handlers.move;
    const pick = h('button', state.pickup ? 'on rv-decor-pick' : 'rv-decor-pick', '🧺 Ranger un meuble');
    pick.type = 'button';
    pick.onclick = handlers.pickup;
    const done = h('button', 'rv-decor-done', touch ? 'Terminer' : 'Terminer (F ou Échap)');
    done.type = 'button';
    done.onclick = handlers.done;
    list.append(move, pick, done);
    if (state.status) this.decor.append(h('div', 'rv-decor-status', state.status));
  }
}
