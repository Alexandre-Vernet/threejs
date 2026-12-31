import { Action, Input } from '../core/input';
import { Hud } from './hud';

/** Détecte un appareil tactile sans souris (téléphone, tablette). */
export const isTouchDevice = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) && !window.matchMedia?.('(pointer: fine)').matches;

export interface TouchState {
  inCar: boolean;
  flying: boolean;
  /** une action est possible (texte de l'invite) */
  prompt: string | null;
  /** mode décoration : le bouton « Lancer » pose le meuble visé */
  decorating?: boolean;
}

/** Contexte du jeu qui fait apparaître des entrées du menu ☰ (en ligne, chez soi, en décoration, avec passagers). */
export interface TouchContext {
  online: boolean;
  /** administrateur en ligne : seul à pouvoir voler */
  admin: boolean;
  atOwnHome: boolean;
  decorating: boolean;
  hasPassengers: boolean;
  /** au volant de sa voiture */
  inCar: boolean;
}

/** Simule une touche du clavier : les modules qui écoutent `keydown` réagissent exactement comme au clavier. */
const pressKey = (code: string) => {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
};

interface Btn {
  el: HTMLButtonElement;
  action?: Action;
}

const JOY_R = 60; // rayon du joystick (px)
const LOOK_SPEED = 2.1; // pixels de doigt → « pixels souris »
const TAP_MS = 260;
const TAP_PX = 14;

/**
 * Commandes tactiles : joystick virtuel à gauche, glisser à droite pour regarder, toucher bref = interagir
 * (ou lancer une boule), boutons contextuels (sauter, s'accroupir, klaxon…) et menu ☰ pour toutes les
 * autres touches du clavier. Tout passe par `Input` : le gameplay est strictement le même qu'au clavier.
 */
export class TouchControls {
  readonly root = document.createElement('div');
  private joyBase = document.createElement('div');
  private joyKnob = document.createElement('div');
  private menu = document.createElement('div');
  /** barre de défilement du menu ☰ (les barres natives sont invisibles sur téléphone) */
  private scroller = document.createElement('div');
  private scrollThumb = document.createElement('div');
  private rotate = document.createElement('div');
  private joyId: number | null = null;
  private joyX = 0;
  private joyY = 0;
  private look: { id: number; x: number; y: number; t: number; moved: number } | null = null;
  private started = false;
  private btns: Record<string, Btn> = {};
  private lastKey = '';
  /** action du clic choisie (icône et nom court sur le gros bouton) */
  private action = { icon: '❄️', name: 'Lancer' };
  private handlers: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [];
  private menuItems: { el: HTMLElement; when?: (c: TouchContext) => boolean }[] = [];
  /** ouvre le menu pause (branché par le village) */
  onPause: () => void = () => undefined;
  /** fourni par le village : état du jeu pour adapter le menu */
  context: () => TouchContext = () => ({ online: false, admin: false, atOwnHome: false, decorating: false, hasPassengers: false, inCar: false });

  constructor(private canvas: HTMLCanvasElement, private input: Input, private hud: Hud, private onStart: () => void) {}

  /** Active les commandes tactiles (appelé dès le premier contact ou au démarrage sur mobile). */
  enable() {
    if (this.input.touchMode) return;
    this.input.touchMode = true;
    // au doigt, le regard ne passe pas par le verrouillage de la souris : le jeu répond tout de suite
    this.input.locked = true;
    document.body.classList.add('touch');
    // jamais de « Touchez l'écran pour jouer » : le premier toucher joue directement
    this.hud.setStartVisible(false);
    this.build();
    this.hud.setTouch(true);
  }

  /** Écoute le premier contact (appareils hybrides avec écran tactile). */
  listen() {
    if (isTouchDevice()) this.enable();
    const opts: AddEventListenerOptions = { passive: false };
    this.on(window, 'touchstart', () => this.enable(), { passive: true });
    this.on(this.canvas, 'touchstart', (e) => this.touchStart(e as TouchEvent), opts);
    this.on(this.canvas, 'touchmove', (e) => this.touchMove(e as TouchEvent), opts);
    this.on(this.canvas, 'touchend', (e) => this.touchEnd(e as TouchEvent), opts);
    this.on(this.canvas, 'touchcancel', (e) => this.touchEnd(e as TouchEvent), opts);
    // l'aide se referme d'un toucher
    this.on(document.getElementById('help')!, 'touchstart', (e) => {
      e.preventDefault();
      this.input.lastTouch = performance.now();
      if (!this.started) this.start();
      this.hud.hideHelp();
    }, opts);
    // l'invite d'interaction est un gros bouton sur mobile
    this.on(document.getElementById('prompt')!, 'touchstart', (e) => {
      e.preventDefault();
      this.input.lastTouch = performance.now();
      this.input.tapVirtual('interact');
    }, opts);
  }

  private on(t: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions) {
    t.addEventListener(type, fn, opts);
    this.handlers.push([t, type, fn, opts]);
  }

  private build() {
    const r = this.root;
    r.className = 'touch-ui';
    this.joyBase.className = 'joy-base';
    this.joyKnob.className = 'joy-knob';
    this.joyBase.appendChild(this.joyKnob);
    r.appendChild(this.joyBase);

    const pad = document.createElement('div');
    pad.className = 'touch-pad';
    r.appendChild(pad);
    // boutons principaux (maintenus)
    this.btns['interact'] = this.button(pad, 'interact', '✋', 'tbtn big interact', 'interact', false);
    this.btns['jump'] = this.button(pad, 'jump', '⤒', 'tbtn big', 'jump', true);
    this.btns['crouch'] = this.button(pad, 'crouch', '⤓', 'tbtn', 'crouch', true);
    this.btns['sprint'] = this.button(pad, 'sprint', '🏃', 'tbtn', 'sprint', true);
    this.btns['throw'] = this.button(pad, 'throw', '❄️', 'tbtn', undefined, false, () => this.input.clickVirtual());
    this.btns['horn'] = this.button(pad, 'horn', '📯', 'tbtn', 'horn', false);
    this.btns['radio'] = this.button(pad, 'radio', '📻', 'tbtn', 'radio', false);

    // menu ☰ : toutes les autres touches
    this.button(r, 'menu', '☰', 'tbtn menu-btn', undefined, false, () => this.toggleMenu());
    this.menu.className = 'touch-menu hidden';
    const items: [string, string, () => void, ((c: TouchContext) => boolean)?][] = [
      ['⏸️', 'Pause et réglages', () => this.onPause()],
      ['🛋️', 'Décorer ma maison', () => pressKey('KeyF'), (c) => c.atOwnHome && !c.decorating],
      ['✅', 'Terminer la décoration', () => pressKey('KeyF'), (c) => c.decorating],
      ['🔄', 'Tourner le meuble', () => pressKey('KeyR'), (c) => c.decorating],
      ['🚗', 'Mes passagers', () => pressKey('KeyX'), (c) => c.hasPassengers],
      ['🧲', 'Appeler ma voiture', () => this.input.tapVirtual('callCar'), (c) => !c.inCar],
      ['😀', 'Émotes', () => pressKey('KeyG'), (c) => c.online],
      ['🤝', 'Amis', () => pressKey('KeyL'), (c) => c.online],
      ['📜', 'Journal de quêtes', () => this.input.tapVirtual('journal')],
      ['📸', 'Photo', () => this.input.tapVirtual('photo')],
      ['🕊️', 'Mode vol', () => this.input.tapVirtual('fly'), (c) => c.admin],
      // le temps et la météo sont communs à tous en ligne : ces trois entrées ne servent qu'en solo
      ['⏩', 'Vitesse du temps', () => this.input.tapVirtual('time'), (c) => !c.online],
      ['🕒', '+3 heures', () => this.input.tapVirtual('skipTime'), (c) => !c.online],
      ['🌦️', 'Météo', () => this.input.tapVirtual('weather'), (c) => !c.online],
      ['🗺️', 'Carte', () => this.input.tapVirtual('map')],
      ['🔊', 'Réglages du son', () => this.input.tapVirtual('sound')],
      ['❔', 'Aide', () => this.input.tapVirtual('help')],
      // triche du mode hors ligne : en ligne, le serveur tient les comptes
      ['🛠️', 'Admin : +20 🪙', () => document.getElementById('admin')?.click(), (c) => !c.online],
      ['⛶', 'Plein écran', () => this.fullscreen()],
    ];
    for (const [icon, label, fn, when] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-item';
      b.innerHTML = `<span>${icon}</span>${label}`;
      // l'entrée se déclenche au relâchement : un glissement du doigt fait défiler le menu sans rien choisir
      this.bindScrollTap(b, () => {
        fn();
        if (label !== 'Plein écran' && label !== 'Tourner le meuble') this.toggleMenu(false);
      });
      this.menu.appendChild(b);
      this.menuItems.push({ el: b, when });
    }
    r.appendChild(this.menu);
    this.scroller.className = 'menu-scroller hidden';
    this.scrollThumb.className = 'menu-scroller-thumb';
    this.scroller.appendChild(this.scrollThumb);
    r.appendChild(this.scroller);
    this.on(this.menu, 'scroll', () => this.updateScroller(), { passive: true });
    this.on(window, 'resize', () => this.updateScroller());

    // message « tournez votre téléphone »
    this.rotate.className = 'rotate-hint';
    this.rotate.innerHTML = '<div class="rotate-phone">📱</div><p>Tournez votre téléphone<br>en mode paysage</p><small>pour profiter du village en grand</small>';
    const cont = document.createElement('button');
    cont.type = 'button';
    cont.textContent = 'Continuer en portrait';
    this.bindTap(cont, () => this.rotate.classList.add('dismissed'));
    this.rotate.appendChild(cont);
    document.body.appendChild(this.rotate);

    document.body.appendChild(r);
  }

  private bindTap(el: HTMLElement, fn: () => void) {
    this.on(el, 'touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.lastTouch = performance.now();
      fn();
    }, { passive: false });
    this.on(el, 'click', (e) => {
      if (performance.now() - this.input.lastTouch < 800) return;
      e.stopPropagation();
      fn();
    });
  }

  /**
   * Toucher qui ne déclenche qu'au relâchement, et seulement si le doigt n'a pas glissé : pour les éléments d'une
   * zone défilante (menu ☰), où `touchstart` + `preventDefault` empêcheraient de faire défiler.
   */
  private bindScrollTap(el: HTMLElement, fn: () => void) {
    let from: { x: number; y: number } | null = null;
    this.on(el, 'touchstart', (e) => {
      e.stopPropagation();
      const t = (e as TouchEvent).changedTouches[0];
      from = { x: t?.clientX ?? 0, y: t?.clientY ?? 0 };
      this.input.lastTouch = performance.now();
    }, { passive: true });
    this.on(el, 'touchmove', (e) => {
      const t = (e as TouchEvent).changedTouches[0];
      if (from && t && Math.hypot(t.clientX - from.x, t.clientY - from.y) > TAP_PX) from = null;
    }, { passive: true });
    this.on(el, 'touchcancel', () => (from = null), { passive: true });
    this.on(el, 'touchend', (e) => {
      this.input.lastTouch = performance.now();
      if (!from) return;
      from = null;
      e.preventDefault();
      e.stopPropagation();
      fn();
    }, { passive: false });
    this.on(el, 'click', (e) => {
      if (performance.now() - this.input.lastTouch < 800) return;
      e.stopPropagation();
      fn();
    });
  }

  /** Place la poignée de la barre de défilement du menu ; elle n'apparaît que si le menu déborde. */
  private updateScroller() {
    const m = this.menu;
    const open = !m.classList.contains('hidden');
    const overflow = m.scrollHeight - m.clientHeight;
    this.scroller.classList.toggle('hidden', !open || overflow <= 2);
    if (!open || overflow <= 2) return;
    const r = m.getBoundingClientRect();
    const track = r.height - 24;
    const thumb = Math.max(28, (m.clientHeight / m.scrollHeight) * track);
    this.scroller.style.left = `${r.right - 11}px`;
    this.scroller.style.top = `${r.top + 12}px`;
    this.scroller.style.height = `${track}px`;
    this.scrollThumb.style.height = `${thumb}px`;
    this.scrollThumb.style.transform = `translateY(${(m.scrollTop / overflow) * (track - thumb)}px)`;
  }

  private button(parent: HTMLElement, id: string, icon: string, cls: string, action: Action | undefined, hold: boolean, tap?: () => void): Btn {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `${cls} b-${id}`;
    el.innerHTML = `<span class="ico">${icon}</span><span class="lbl"></span>`;
    const btn: Btn = { el, action };
    // l'action est lue à chaque appui (elle change selon le contexte : s'accroupir / descendre en vol)
    let held: Action | null = null;
    const down = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.lastTouch = performance.now();
      if (!this.started) this.start();
      el.classList.add('down');
      if (tap) tap();
      else if (btn.action && hold) this.input.holdVirtual((held = btn.action), true);
      else if (btn.action) this.input.tapVirtual(btn.action);
    };
    const up = (e: Event) => {
      e.preventDefault();
      el.classList.remove('down');
      if (held) this.input.holdVirtual(held, false);
      held = null;
    };
    const opts = { passive: false };
    this.on(el, 'touchstart', down, opts);
    this.on(el, 'touchend', up, opts);
    this.on(el, 'touchcancel', up, opts);
    parent.appendChild(el);
    return btn;
  }

  private toggleMenu(force?: boolean) {
    const open = force ?? this.menu.classList.contains('hidden');
    if (open) {
      const c = this.context();
      for (const it of this.menuItems) it.el.hidden = !!it.when && !it.when(c);
    }
    this.menu.classList.toggle('hidden', !open);
    if (open) this.menu.scrollTop = 0;
    this.updateScroller();
  }

  private fullscreen() {
    const d = document as Document & { webkitExitFullscreen?: () => void; webkitFullscreenElement?: Element };
    if (document.fullscreenElement || d.webkitFullscreenElement) {
      (document.exitFullscreen ?? d.webkitExitFullscreen)?.call(document);
      return;
    }
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const req = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el);
    try {
      const p = req?.() as Promise<void> | undefined;
      p?.then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => undefined)).catch(() => undefined);
    } catch {
      /* plein écran indisponible (iPhone) : on continue sans */
    }
  }

  private start() {
    this.started = true;
    this.input.locked = true;
    this.fullscreen();
    this.onStart();
  }

  // ---------- Joystick et regard ----------
  private touchStart(e: TouchEvent) {
    e.preventDefault();
    this.enable();
    this.input.lastTouch = performance.now();
    // le premier toucher lance la partie (son, plein écran) et compte déjà comme un geste du jeu
    if (!this.started) this.start();
    this.toggleMenu(false);
    for (const t of Array.from(e.changedTouches)) {
      if (this.joyId === null && t.clientX < window.innerWidth * 0.42) {
        this.joyId = t.identifier;
        this.joyX = t.clientX;
        this.joyY = t.clientY;
        this.joyBase.style.left = `${t.clientX}px`;
        this.joyBase.style.top = `${t.clientY}px`;
        this.joyBase.classList.add('active');
        this.setKnob(0, 0);
      } else if (!this.look) {
        this.look = { id: t.identifier, x: t.clientX, y: t.clientY, t: performance.now(), moved: 0 };
      }
    }
  }

  private touchMove(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.joyId) {
        let dx = t.clientX - this.joyX, dy = t.clientY - this.joyY;
        const d = Math.hypot(dx, dy);
        // le joystick suit le doigt s'il va trop loin
        if (d > JOY_R * 1.6) {
          const k = (d - JOY_R * 1.6) / d;
          this.joyX += dx * k;
          this.joyY += dy * k;
          this.joyBase.style.left = `${this.joyX}px`;
          this.joyBase.style.top = `${this.joyY}px`;
          dx = t.clientX - this.joyX;
          dy = t.clientY - this.joyY;
        }
        const len = Math.min(JOY_R, Math.hypot(dx, dy));
        const a = Math.atan2(dy, dx);
        const kx = (Math.cos(a) * len) / JOY_R, ky = (Math.sin(a) * len) / JOY_R;
        this.input.axisX = kx;
        this.input.axisY = -ky;
        this.setKnob(kx * JOY_R, ky * JOY_R);
        this.joyBase.classList.toggle('sprint', Math.hypot(kx, ky) > 0.97);
      } else if (this.look && t.identifier === this.look.id) {
        const dx = t.clientX - this.look.x, dy = t.clientY - this.look.y;
        this.look.moved += Math.abs(dx) + Math.abs(dy);
        this.look.x = t.clientX;
        this.look.y = t.clientY;
        this.input.lookBy(dx * LOOK_SPEED, dy * LOOK_SPEED);
      }
    }
  }

  private touchEnd(e: TouchEvent) {
    e.preventDefault();
    this.input.lastTouch = performance.now();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.joyId) {
        this.joyId = null;
        this.input.axisX = this.input.axisY = 0;
        this.joyBase.classList.remove('active', 'sprint');
      } else if (this.look && t.identifier === this.look.id) {
        // toucher bref : interagir s'il y a quelque chose à faire, sinon lancer une boule
        if (performance.now() - this.look.t < TAP_MS && this.look.moved < TAP_PX) {
          if (this.hud.promptVisible) this.input.tapVirtual('interact');
          else this.input.clickVirtual();
        }
        this.look = null;
      }
    }
  }

  private setKnob(x: number, y: number) {
    this.joyKnob.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
  }

  /** Le bouton « Lancer » prend l'icône de l'action choisie dans la barre des actions. */
  setAction(icon: string, name: string) {
    this.action = { icon, name: name.split(' ')[0]! };
    this.lastKey = '';
  }

  /** Adapte les boutons au contexte (à pied, en voiture, en vol, action possible). */
  sync(s: TouchState) {
    if (!this.input.touchMode) return;
    const key = `${s.inCar}|${s.flying}|${s.prompt}|${!!s.decorating}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const b = this.btns;
    const show = (id: string, v: boolean) => b[id].el.classList.toggle('hidden', !v);
    const label = (id: string, icon: string, text: string) => {
      b[id].el.querySelector('.ico')!.textContent = icon;
      b[id].el.querySelector('.lbl')!.textContent = text;
    };
    show('interact', !!s.prompt || s.inCar);
    label('interact', s.inCar ? '🚪' : '✋', s.inCar ? 'Sortir' : 'Action');
    b['interact'].el.classList.toggle('pulse', !!s.prompt && !s.inCar);
    label('jump', s.inCar ? '🛑' : s.flying ? '⬆️' : '⤒', s.inCar ? 'Frein' : s.flying ? 'Monter' : 'Sauter');
    // en vol, « s'accroupir » devient « descendre » (touche Ctrl)
    b['crouch'].action = s.flying ? 'down' : 'crouch';
    show('crouch', !s.inCar);
    label('crouch', s.flying ? '⬇️' : '⤓', s.flying ? 'Descendre' : 'Accroupi');
    label('sprint', s.inCar ? '🚀' : '🏃', s.inCar ? 'Turbo' : 'Courir');
    show('throw', !s.inCar);
    if (s.decorating) label('throw', '🛋️', 'Poser');
    else label('throw', this.action.icon, this.action.name);
    show('horn', s.inCar);
    label('horn', '📯', 'Klaxon');
    show('radio', s.inCar);
    label('radio', '📻', 'Radio');
  }

  dispose() {
    this.handlers.forEach(([t, type, fn, o]) => t.removeEventListener(type, fn, o));
    this.root.remove();
    this.rotate.remove();
  }
}
