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
 * Prend la souris (verrouillage du pointeur) en mouvement brut (`unadjustedMovement`) quand le navigateur le permet :
 * sous Windows, Chrome envoie sinon de temps en temps des déplacements énormes et faux (demi-tour soudain, regard bloqué
 * en butée). Repli sur la demande classique si l'option n'existe pas. L'échec (pas de geste) est silencieux.
 */
export function lockPointer(el: HTMLElement) {
  const req = el.requestPointerLock as (o?: { unadjustedMovement?: boolean }) => Promise<void> | void;
  try {
    const p = req.call(el, { unadjustedMovement: true });
    void Promise.resolve(p).catch((e: unknown) => {
      // option refusée (navigateur ou système sans entrée brute) : demande classique
      if ((e as { name?: string })?.name === 'NotSupportedError') void Promise.resolve(req.call(el)).catch(() => undefined);
    });
  } catch {
    /* le navigateur exige un geste : « Cliquez pour jouer » s'affichera */
  }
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
      if (!this.locked || this.touchMode) return;
      const ev = e as MouseEvent;
      // filtre des sauts parasites : à la prise de la souris, et tout déplacement invraisemblable en un événement
      if (performance.now() - this.lockedAt < LOCK_SETTLE_MS) return;
      if (Math.abs(ev.movementX) > MAX_MOUSE_STEP || Math.abs(ev.movementY) > MAX_MOUSE_STEP) return;
      this.mouseDX += ev.movementX;
      this.mouseDY += ev.movementY;
    });
    this.on(canvas, 'mousedown', (e) => {
      if (this.touchMode && performance.now() - this.lastTouch < 1000) return;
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
