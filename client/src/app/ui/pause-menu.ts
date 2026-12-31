import { Sfx } from '../core/audio';
import { isTyping } from '../core/input';
import { Pointer } from '../core/pointer';
import { Settings } from '../core/settings';
import { controlSections, type ControlsContext } from './controls';
import { SoundControls } from './sound-panel';

/** Ce que le village fournit au menu pause. */
export interface PauseHost {
  context(): ControlsContext;
  /** chiffres de la partie (pièces, quêtes, collection…) */
  stats(): { icon: string; label: string; value: string }[];
  /** raccourcis vers les autres menus (journal, carte, poches…), ouverts après la fermeture du menu pause */
  shortcuts(): { icon: string; label: string; run: () => void }[];
  /** ligne d'état sous le titre (heure, météo, joueurs en ligne…) */
  subtitle(): string;
}

type Tab = 'game' | 'settings' | 'controls';

const TABS: { id: Tab; label: string }[] = [
  { id: 'game', label: '🏡 Partie' },
  { id: 'settings', label: '⚙️ Réglages' },
  { id: 'controls', label: '⌨️ Commandes' },
];

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

/**
 * Menu pause (Échap sur PC, ☰ → « Pause et réglages » au téléphone) : reprendre, raccourcis et chiffres de la
 * partie, réglages (son, souris, affichage) et liste des commandes (en lecture seule).
 *
 * Échap libère la souris avant que la page ne reçoive la touche : le menu s'ouvre donc aussi quand la souris est
 * perdue sans qu'un panneau ne l'ait demandé (`Pointer.busy` faux). Un panneau ouvert (carte, poches, décoration…)
 * garde la main sur Échap : le menu ne s'ouvre pas par-dessus.
 * En solo, le jeu est réellement en pause (`frozen`) ; en ligne, le village continue de vivre.
 */
export class PauseMenu {
  private el = h('div', 'pause');
  private card = h('div', 'pause-card');
  private body = h('div', 'pause-body');
  private subtitle = h('div', 'pause-sub');
  private tabs = new Map<Tab, HTMLButtonElement>();
  private tab: Tab = 'game';
  private sound: SoundControls;
  private openedAt = 0;
  private closedAt = 0;
  private wasLocked = false;
  /** vrai quand Échap appartient à autre chose (décoration de la maison : lâcher le meuble, terminer) */
  blocked: () => boolean = () => false;

  constructor(
    sfx: Sfx,
    private host: PauseHost,
  ) {
    this.sound = new SoundControls(sfx);
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Pause');
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
    const head = h('div', 'pause-head');
    const title = h('b', '', '⏸️ Pause');
    const close = h('button', 'pause-close', '✕');
    close.type = 'button';
    close.title = 'Reprendre (Échap)';
    close.onclick = () => this.close();
    head.append(title, close);
    const bar = h('div', 'pause-tabs');
    for (const t of TABS) {
      const b = h('button', '', t.label);
      b.type = 'button';
      b.dataset['tab'] = t.id;
      b.onclick = () => this.show(t.id);
      bar.append(b);
      this.tabs.set(t.id, b);
    }
    const resume = h('button', 'pause-resume', '▶ Reprendre');
    resume.type = 'button';
    resume.onclick = () => this.close();
    this.card.append(head, this.subtitle, bar, this.body, resume);
    this.el.append(this.card);
    document.body.append(this.el);

    // Échap (souris déjà libre) : ouvre ou ferme le menu. Capture : on voit l'état d'avant les autres panneaux, qui
    // se ferment eux-mêmes sur la même touche
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || e.repeat) return;
        if (this.isOpen) {
          // juste après une ouverture par la perte de la souris, c'est la même touche Échap : on ne referme pas
          if (performance.now() - this.openedAt < 400) return;
          e.preventDefault();
          // Échap n'est pas un geste pour le navigateur : la demande de souris échouerait (ou serait aussitôt perdue
          // et rouvrirait le menu). La caméra suit déjà la souris (regard sans verrouillage) ; le prochain clic ou la
          // prochaine touche du jeu la verrouille
          this.close(false);
          return;
        }
        if (this.canOpen() && !isTyping(e.target)) {
          e.preventDefault();
          this.open();
        }
      },
      true,
    );
    // souris perdue sans qu'un panneau l'ait demandé : c'est Échap (ou un changement de fenêtre) → pause. Pas juste
    // après une fermeture : le même Échap (ou la reprise de la souris qui échoue aussitôt) ne doit pas rouvrir le menu
    document.addEventListener('pointerlockchange', () => {
      const locked = !!document.pointerLockElement;
      const justClosed = performance.now() - this.closedAt < 1500;
      if (this.wasLocked && !locked && !this.isOpen && !justClosed && this.canOpen()) this.open();
      this.wasLocked = locked;
    });
  }

  get isOpen() {
    return !this.el.hidden;
  }

  /** le jeu peut être mis en pause : pas sur l'écran d'accueil, aucun panneau ne retient la souris */
  private canOpen() {
    return !Pointer.busy && !this.blocked() && !document.querySelector('.rv-join');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(tab: Tab = 'game') {
    if (this.isOpen) return;
    this.openedAt = performance.now();
    Pointer.hold('pause');
    this.el.hidden = false;
    document.body.classList.add('paused');
    this.show(tab);
  }

  close(relock = true) {
    if (!this.isOpen) return;
    this.closedAt = performance.now();
    this.el.hidden = true;
    document.body.classList.remove('paused');
    (document.activeElement as HTMLElement | null)?.blur?.();
    Pointer.release('pause', relock);
  }

  /** Affiche un onglet (redessiné à chaque fois : les chiffres sont à jour). */
  show(tab: Tab) {
    this.tab = tab;
    for (const [id, b] of this.tabs) b.classList.toggle('on', id === tab);
    this.subtitle.textContent = this.host.subtitle();
    this.body.replaceChildren();
    this.body.scrollTop = 0;
    if (tab === 'game') this.renderGame();
    else if (tab === 'settings') this.renderSettings();
    else this.renderControls();
  }

  private renderGame() {
    const shortcuts = h('div', 'pause-shortcuts');
    for (const s of this.host.shortcuts()) {
      const b = h('button', '', '');
      b.type = 'button';
      b.append(h('span', 'ico', s.icon), h('span', '', s.label));
      b.onclick = () => {
        // le raccourci ouvre un autre panneau : la souris reste libre (pas de reprise entre les deux)
        this.close(false);
        s.run();
      };
      shortcuts.append(b);
    }
    const stats = h('div', 'pause-stats');
    for (const s of this.host.stats()) {
      const card = h('div', 'pause-stat');
      card.append(h('span', 'ico', s.icon), h('b', '', s.value), h('small', '', s.label));
      stats.append(card);
    }
    const tip = h('p', 'pause-tip', this.host.context().online
      ? '🌍 En ligne, le village continue de vivre pendant la pause.'
      : '⏸️ En solo, le temps est arrêté pendant la pause.');
    this.body.append(shortcuts, stats, tip);
  }

  private renderSettings() {
    const s = Settings.get();
    const section = (title: string) => this.body.appendChild(h('h3', '', title));
    section('🔊 Son');
    this.sound.refresh();
    this.body.append(this.sound.el);

    section(this.host.context().touch ? '👆 Regard' : '🖱️ Souris');
    const sens = h('label', 'pause-row');
    const range = h('input');
    range.type = 'range';
    range.min = '25';
    range.max = '300';
    range.step = '5';
    range.value = String(Math.round(s.sensitivity * 100));
    range.dataset['key'] = 'sensitivity';
    range.setAttribute('aria-label', 'Sensibilité');
    const out = h('output', 'pause-value', `${range.value} %`);
    range.oninput = () => {
      out.textContent = `${range.value} %`;
      Settings.set({ sensitivity: Number(range.value) / 100 });
    };
    const label = h('span', 'pause-label');
    label.append(h('b', '', 'Sensibilité'), h('small', '', 'vitesse à laquelle la vue tourne'));
    sens.append(label, range, out);
    this.body.append(sens);
    this.checkbox('invertY', '↕️ Inverser le regard vertical', s.invertY);

    section('🖥️ Affichage');
    this.checkbox('minimap', '🗺️ Afficher la minimap', s.minimap);
    this.checkbox('eco', '🔋 Économie d’énergie (image un peu moins fine, moins de chauffe)', s.eco);
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (el.requestFullscreen || el.webkitRequestFullscreen) {
      const full = h('button', 'pause-button', document.fullscreenElement ? '⛶ Quitter le plein écran' : '⛶ Plein écran');
      full.type = 'button';
      full.onclick = () => {
        if (document.fullscreenElement) void document.exitFullscreen?.();
        else void Promise.resolve((el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el))?.()).catch(() => undefined);
        setTimeout(() => this.show('settings'), 300);
      };
      this.body.append(full);
    }
    const reset = h('button', 'pause-button', '↺ Réglages par défaut (hors son)');
    reset.type = 'button';
    reset.onclick = () => {
      Settings.reset();
      this.show('settings');
    };
    this.body.append(reset);
  }

  private checkbox(key: 'invertY' | 'minimap' | 'eco', text: string, checked: boolean) {
    const l = h('label', 'pause-check');
    const box = h('input');
    box.type = 'checkbox';
    box.checked = checked;
    box.dataset['key'] = key;
    box.onchange = () => Settings.set({ [key]: box.checked });
    l.append(box, h('span', '', text));
    this.body.append(l);
  }

  private renderControls() {
    const c = this.host.context();
    for (const sec of controlSections(c)) {
      this.body.append(h('h3', '', `${sec.icon} ${sec.title}`));
      const list = h('dl', 'pause-keys');
      for (const r of sec.rows) {
        const dt = h('dt');
        for (const k of r.keys) dt.append(k === '…' ? document.createTextNode('–') : h('kbd', '', k));
        list.append(dt, h('dd', '', r.text));
      }
      this.body.append(list);
    }
    if (!c.touch) this.body.append(h('p', 'pause-tip', 'Les touches ne se changent pas ; ZQSD et WASD marchent tous les deux (même position sur le clavier).'));
  }

  /** Pour les tests. */
  debug() {
    return { open: this.isOpen, tab: this.tab };
  }
}
