/**
 * Gestion du clavier basée sur la position physique des touches (`event.code`) :
 *  - ZQSD (AZERTY) et WASD (QWERTY) sont la même position physique → fonctionne sur les deux claviers ;
 *  - maintenir Shift ne « bloque » plus les touches (avant, `e.key` valait 'Z' au lieu de 'z' avec Shift,
 *    donc le keyup n'était jamais reconnu et le joueur avançait tout seul) ;
 *  - on n'appelle preventDefault que sur les touches du jeu (F5, F12, Ctrl+R… refonctionnent) ;
 *  - tout est relâché quand la fenêtre perd le focus.
 */
export type Action =
  | 'forward' | 'backward' | 'left' | 'right'
  | 'jump' | 'down' | 'sprint' | 'crouch'
  | 'photo' | 'journal' | 'radio' | 'interact' | 'horn' | 'fly' | 'time' | 'weather' | 'map' | 'help' | 'skipTime' | 'sound'
  | 'callCar';

const BINDINGS: Record<string, Action> = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'backward', ArrowDown: 'backward',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'jump',
  ControlLeft: 'down', ControlRight: 'down',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
  KeyC: 'crouch',
  KeyE: 'interact',
  KeyH: 'horn',
  KeyV: 'fly',
  KeyT: 'time',
  KeyY: 'skipTime',
  KeyR: 'weather',
  KeyN: 'map',
  KeyI: 'help', F1: 'help',
  KeyP: 'photo',
  KeyJ: 'journal',
  KeyB: 'radio',
  KeyM: 'sound',
  KeyU: 'callCar',
};

/** Vrai si la cible de l'événement est un champ de saisie. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/**
 * Prend la souris (verrouillage du pointeur), demande classique. Pas de mouvement brut (`unadjustedMovement`) : sous
 * Windows, Chrome confine alors le curseur au rectangle de la fenêtre, et ce confinement pouvait survivre à la fermeture
 * du jeu (curseur bloqué par des « murs invisibles » sur le bureau). Les sauts parasites de Chrome sont filtrés dans
 * `Input` (`MAX_MOUSE_STEP`, `LOCK_SETTLE_MS`). L'échec (pas de geste) est silencieux.
 */
export function lockPointer(el: HTMLElement) {
  try {
    void Promise.resolve(el.requestPointerLock() as unknown).catch(() => undefined);
  } catch {
    /* le navigateur exige un geste : « Cliquez pour jouer » s'affichera */
  }
}

/** La page se ferme ou passe en arrière-plan : on rend la souris au système sans attendre le navigateur. */
export function releasePointerOnLeave() {
  const leave = () => {
    if (document.pointerLockElement) document.exitPointerLock?.();
  };
  window.addEventListener('pagehide', leave);
  window.addEventListener('beforeunload', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave();
  });
}

/** au-delà, un déplacement de souris reçu en un seul événement est un artefact du navigateur (≈ 60° de rotation) */
const MAX_MOUSE_STEP = 480;
/** juste après la prise de la souris, Chrome envoie l'écart entre l'ancien curseur et le centre : on l'ignore */
const LOCK_SETTLE_MS = 150;

export class Input {
  private held = new Set<Action>();
  private pressedThisFrame = new Set<Action>();
  private mouseDownThisFrame = false;
  private rightDownThisFrame = false;
  mouseDX = 0;
  mouseDY = 0;
  locked = false;
  /** instant de la dernière prise de la souris (filtre des sauts parasites) */
  private lockedAt = 0;
  /** commandes tactiles actives (téléphone / tablette) */
  touchMode = false;
  /** les flèches ne déplacent plus le joueur (un menu les utilise : décoration de la maison) */
  arrowsFree = false;
  /**
   * Curseur libre (décoration de la maison) : la souris n'est pas verrouillée, un clic sur le jeu compte sans la
   * reprendre, le curseur vise (`cursor`) et le clic droit maintenu fait tourner la vue (`dragLook`). Un clic droit
   * bref reste un clic droit (saisir un meuble).
   */
  freeCursor = false;
  /** position du curseur sur le jeu, en coordonnées normalisées (-1…1, y vers le haut) */
  readonly cursor = { x: 0, y: 0, inside: false };
  /** clic droit maintenu et déplacé : la vue tourne */
  dragLook = false;
  private rightPress?: { x: number; y: number };
  /** joystick analogique : x = droite, y = avant (-1…1) ; 0 au repos */
  axisX = 0;
  axisY = 0;
  /** horodatage du dernier contact tactile (ignore les événements souris émulés qui suivent) */
  lastTouch = 0;

  private handlers: [EventTarget, string, EventListener][] = [];

  constructor(private canvas: HTMLElement) {
    this.on(window, 'keydown', (e) => {
      const ev = e as KeyboardEvent;
      if (isTyping(ev.target)) return; // saisie dans un champ de texte (pseudo, chat) : on ne vole pas les touches
      if (this.arrowsFree && ev.code.startsWith('Arrow')) {
        ev.preventDefault();
        return;
      }
      const action = BINDINGS[ev.code];
      if (!action) return;
      if (ev.ctrlKey && ev.code === 'KeyR') return; // laisse Ctrl+R recharger la page
      ev.preventDefault();
      if (!ev.repeat) this.pressedThisFrame.add(action);
      this.held.add(action);
    });
    this.on(window, 'keyup', (e) => {
      const action = BINDINGS[(e as KeyboardEvent).code];
      if (action) this.held.delete(action);
    });
    this.on(window, 'blur', () => this.releaseAll());
    this.on(document, 'pointerlockchange', () => {
      // au doigt, le regard ne dépend pas du verrouillage de la souris (un appareil hybride peut en émettre)
      if (this.touchMode) return;
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) this.lockedAt = performance.now();
      else this.held.clear();
    });
    this.on(document, 'mousemove', (e) => {
      const ev = e as MouseEvent;
      if (this.freeCursor && !this.locked && !this.touchMode) {
        const r = this.canvas.getBoundingClientRect();
        this.cursor.x = ((ev.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        this.cursor.y = -(((ev.clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
        this.cursor.inside = Math.abs(this.cursor.x) <= 1 && Math.abs(this.cursor.y) <= 1 && ev.target === this.canvas;
        const p = this.rightPress;
        if (p && (this.dragLook || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 6)) {
          this.dragLook = true;
          if (Math.abs(ev.movementX) < MAX_MOUSE_STEP && Math.abs(ev.movementY) < MAX_MOUSE_STEP) {
            this.mouseDX += ev.movementX;
            this.mouseDY += ev.movementY;
          }
        }
        return;
      }
      if (!this.locked || this.touchMode) return;
      // filtre des sauts parasites : à la prise de la souris, et tout déplacement invraisemblable en un événement
      if (performance.now() - this.lockedAt < LOCK_SETTLE_MS) return;
      if (Math.abs(ev.movementX) > MAX_MOUSE_STEP || Math.abs(ev.movementY) > MAX_MOUSE_STEP) return;
      this.mouseDX += ev.movementX;
      this.mouseDY += ev.movementY;
    });
    this.on(canvas, 'contextmenu', (e) => {
      if (this.freeCursor) e.preventDefault();
    });
    this.on(window, 'mouseup', (e) => {
      const ev = e as MouseEvent;
      if (ev.button !== 2 || !this.rightPress) return;
      // clic droit bref (sans glisser) : c'est un vrai clic droit
      if (!this.dragLook) this.rightDownThisFrame = true;
      this.rightPress = undefined;
      this.dragLook = false;
    });
    this.on(canvas, 'mousedown', (e) => {
      if (this.touchMode && performance.now() - this.lastTouch < 1000) return;
      if (this.freeCursor && !this.locked) {
        const ev = e as MouseEvent;
        if (ev.button === 2) this.rightPress = { x: ev.clientX, y: ev.clientY };
        else if (ev.button === 0) this.mouseDownThisFrame = true;
        return;
      }
      if (!this.locked) return void lockPointer(canvas);
      // le clic droit sert à saisir un meuble en décoration ; il ne compte pas comme un clic d'action
      if ((e as MouseEvent).button === 2) this.rightDownThisFrame = true;
      else this.mouseDownThisFrame = true;
    });
  }

  private on(target: EventTarget, type: string, fn: EventListener) {
    target.addEventListener(type, fn);
    this.handlers.push([target, type, fn]);
  }

  down(a: Action) {
    if (this.held.has(a)) return true;
    // le joystick se comporte comme les touches de direction (et pousse à fond = courir)
    switch (a) {
      case 'forward': return this.axisY > 0.3;
      case 'backward': return this.axisY < -0.3;
      case 'right': return this.axisX > 0.3;
      case 'left': return this.axisX < -0.3;
      case 'sprint': return Math.hypot(this.axisX, this.axisY) > 0.97;
      default: return false;
    }
  }

  /** vrai quand le joystick est utilisé (déplacement analogique) */
  get analog() {
    return this.axisX !== 0 || this.axisY !== 0;
  }

  /** Bouton virtuel maintenu (équivalent à appuyer / relâcher une touche). */
  holdVirtual(a: Action, on: boolean) {
    if (on) {
      if (!this.held.has(a)) this.pressedThisFrame.add(a);
      this.held.add(a);
    } else this.held.delete(a);
  }

  /** Appui bref virtuel (une seule frame). */
  tapVirtual(a: Action) {
    this.pressedThisFrame.add(a);
  }

  /** Clic virtuel (lancer de boule). */
  clickVirtual() {
    this.mouseDownThisFrame = true;
  }

  /** Regard au doigt (en pixels, comme la souris). */
  lookBy(dx: number, dy: number) {
    this.mouseDX += dx;
    this.mouseDY += dy;
  }

  releaseAll() {
    this.held.clear();
    this.axisX = this.axisY = 0;
  }

  /** Vrai une seule fois par appui. */
  pressed(a: Action) {
    return this.pressedThisFrame.has(a);
  }

  /** Passe en curseur libre (décoration) ou en revient. */
  setFreeCursor(on: boolean) {
    this.freeCursor = on;
    this.dragLook = false;
    this.rightPress = undefined;
    this.cursor.inside = false;
  }

  /** Clic gauche (verrouillé) depuis la dernière frame. */
  clicked() {
    return this.mouseDownThisFrame;
  }

  /** Clic droit (verrouillé) depuis la dernière frame. */
  rightClicked() {
    return this.rightDownThisFrame;
  }

  endFrame() {
    this.pressedThisFrame.clear();
    this.mouseDownThisFrame = false;
    this.rightDownThisFrame = false;
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  dispose() {
    this.handlers.forEach(([t, type, fn]) => t.removeEventListener(type, fn));
    this.handlers = [];
  }
}
