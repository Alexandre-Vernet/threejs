import { Sfx, Volumes } from '../core/audio';
import { Pointer } from '../core/pointer';

/** Les curseurs du menu : clé du réglage, icône, titre et précision. */
const SLIDERS: { key: keyof Volumes; icon: string; title: string; hint: string }[] = [
  { key: 'master', icon: '🔊', title: 'Volume général', hint: 'tout le son du jeu' },
  { key: 'effects', icon: '🎺', title: 'Effets sonores', hint: 'klaxon, pas, animaux, cloches, sirènes…' },
  { key: 'ambience', icon: '🌧️', title: 'Pluie et vent', hint: 'le bruit de fond de la météo' },
  { key: 'music', icon: '🎵', title: 'Musique et radio', hint: 'musique d’ambiance et radio de la voiture' },
];

/**
 * Curseurs du son (un par famille), interrupteurs (tout couper, musique d'ambiance) et retour aux valeurs par défaut :
 * utilisés par le menu du son (touche M) et par le menu pause (onglet « Réglages »).
 */
export class SoundControls {
  readonly el = document.createElement('div');
  private sliders = new Map<keyof Volumes, { input: HTMLInputElement; out: HTMLElement }>();
  private muted = document.createElement('input');
  private music = document.createElement('input');

  constructor(private sfx: Sfx) {
    this.el.className = 'sound-controls';
    for (const s of SLIDERS) {
      const row = document.createElement('label');
      row.className = 'sound-row';
      const label = document.createElement('span');
      label.className = 'sound-label';
      label.innerHTML = `<span class="sound-ico">${s.icon}</span><span><b>${s.title}</b><small>${s.hint}</small></span>`;
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.step = '1';
      input.dataset['key'] = s.key;
      input.setAttribute('aria-label', s.title);
      const out = document.createElement('output');
      out.className = 'sound-value';
      // le réglage s'applique en direct ; un petit son d'essai est joué quand on lâche le curseur
      input.addEventListener('input', () => {
        this.sfx.setVolume(s.key, Number(input.value) / 100);
        this.refresh();
      });
      input.addEventListener('change', () => this.sfx.preview(s.key));
      row.append(label, input, out);
      this.el.append(row);
      this.sliders.set(s.key, { input, out });
    }

    const toggles = document.createElement('div');
    toggles.className = 'sound-toggles';
    const toggle = (box: HTMLInputElement, text: string, onChange: (on: boolean) => void) => {
      const l = document.createElement('label');
      box.type = 'checkbox';
      box.addEventListener('change', () => {
        onChange(box.checked);
        this.refresh();
      });
      l.append(box, document.createTextNode(` ${text}`));
      toggles.append(l);
    };
    this.muted.dataset['key'] = 'muted';
    this.music.dataset['key'] = 'music';
    toggle(this.muted, '🔇 Couper tout le son', (on) => this.sfx.setMuted(on));
    toggle(this.music, '🎶 Musique d’ambiance', (on) => this.sfx.setMusic(on));
    this.el.append(toggles);

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'sound-reset';
    reset.textContent = '↺ Son par défaut';
    reset.addEventListener('click', () => {
      this.sfx.resetVolumes();
      this.refresh();
    });
    this.el.append(reset);
  }

  /** Recopie les réglages du son dans les curseurs et les cases. */
  refresh() {
    for (const [key, s] of this.sliders) {
      const pct = Math.round(this.sfx.volumes[key] * 100);
      s.input.value = String(pct);
      s.input.style.setProperty('--fill', `${pct}%`);
      s.out.textContent = `${pct} %`;
      s.input.disabled = this.sfx.muted;
    }
    this.muted.checked = this.sfx.muted;
    this.music.checked = this.sfx.music;
    this.music.disabled = this.sfx.muted;
  }

  focus() {
    this.sliders.get('master')?.input.focus({ preventScroll: true });
  }
}

/**
 * Menu du son (touche M, ou ☰ → « Réglages du son » sur téléphone). Les réglages sont gardés dans le navigateur (`Sfx`).
 */
export class SoundPanel {
  private el = document.createElement('div');
  private controls: SoundControls;

  constructor(sfx: Sfx, private gameCanvas: HTMLCanvasElement) {
    this.el.className = 'sound-panel';
    this.el.hidden = true;
    // un clic hors de la fenêtre la ferme
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
    // M ferme le menu même quand un curseur a le focus (le jeu ignore les touches tapées dans un champ)
    this.el.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) {
        e.stopPropagation();
        this.close();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (!this.el.hidden && e.key === 'Escape') this.close();
    });

    const card = document.createElement('div');
    card.className = 'sound-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Réglages du son');
    const head = document.createElement('div');
    head.className = 'sound-head';
    const title = document.createElement('b');
    title.textContent = '🔊 Son';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'sound-close';
    close.textContent = '✕';
    close.title = 'Fermer (M ou Échap)';
    close.addEventListener('click', () => this.close());
    head.append(title, close);
    this.controls = new SoundControls(sfx);
    const hint = document.createElement('small');
    hint.className = 'sound-keys';
    hint.textContent = 'M ou Échap : fermer · Maj+M : couper / rétablir le son';
    card.append(head, this.controls.el, hint);
    this.el.append(card);
    document.body.append(this.el);
  }

  get isOpen() {
    return !this.el.hidden;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    if (this.isOpen) return;
    // la souris sert à régler les curseurs : on la libère, et on la reprend à la fermeture
    Pointer.hold('sound');
    this.controls.refresh();
    this.el.hidden = false;
    this.controls.focus();
  }

  close() {
    if (!this.isOpen) return;
    this.el.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
    Pointer.release('sound');
  }
}
