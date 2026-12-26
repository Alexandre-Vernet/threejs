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
  | 'photo' | 'radio' | 'interact' | 'horn' | 'fly' | 'time' | 'weather' | 'map' | 'help' | 'skipTime';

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
  KeyB: 'radio',
};

export class Input {
  private held = new Set<Action>();
  private pressedThisFrame = new Set<Action>();
  private mouseDownThisFrame = false;
  mouseDX = 0;
  mouseDY = 0;
  locked = false;

  private handlers: [EventTarget, string, EventListener][] = [];

  constructor(private canvas: HTMLElement) {
    this.on(window, 'keydown', (e) => {
      const ev = e as KeyboardEvent;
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
    this.on(window, 'blur', () => this.held.clear());
    this.on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) this.held.clear();
    });
    this.on(document, 'mousemove', (e) => {
      if (!this.locked) return;
      const ev = e as MouseEvent;
      this.mouseDX += ev.movementX;
      this.mouseDY += ev.movementY;
    });
    this.on(canvas, 'mousedown', () => {
      if (this.locked) this.mouseDownThisFrame = true;
      else canvas.requestPointerLock();
    });
  }

  private on(target: EventTarget, type: string, fn: EventListener) {
    target.addEventListener(type, fn);
    this.handlers.push([target, type, fn]);
  }

  down(a: Action) {
    return this.held.has(a);
  }

  /** Vrai une seule fois par appui. */
  pressed(a: Action) {
    return this.pressedThisFrame.has(a);
  }

  /** Clic gauche (verrouillé) depuis la dernière frame. */
  clicked() {
    return this.mouseDownThisFrame;
  }

  endFrame() {
    this.pressedThisFrame.clear();
    this.mouseDownThisFrame = false;
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  dispose() {
    this.handlers.forEach(([t, type, fn]) => t.removeEventListener(type, fn));
    this.handlers = [];
  }
}
