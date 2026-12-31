import { isTyping, lockPointer, releasePointerOnLeave } from './input';

/**
 * Souris du jeu (verrouillage du pointeur). Un panneau qui a besoin de la souris (liste des joueurs, poches, menu,
 * carte, discussion, journal…) la **réserve** avec `Pointer.hold(id)` et la **rend** avec `Pointer.release(id)` : quand
 * plus aucun panneau n'est ouvert, la souris est reprise toute seule.
 *
 * Règle : tout nouveau panneau passe par ici (jamais `document.exitPointerLock()` directement).
 *
 * Jamais de « Cliquez pour jouer » ni de souris libre dans le jeu : quand le navigateur refuse de verrouiller la souris
 * (après un Échap, il exige un geste), le **regard sans verrouillage** prend le relais (`Input.softLook` : curseur
 * masqué, la souris tourne déjà la caméra) jusqu'au prochain clic ou à la prochaine touche du jeu, qui la verrouille
 * sans rien afficher.
 */
class PointerControl {
  private canvas?: HTMLElement;
  private holds = new Set<string>();
  private relock = false;
  /** commandes tactiles actives : pas de souris à verrouiller */
  touch = () => false;
  /** prévenu à chaque prise de la souris (l'aide se range toute seule) */
  onLock: () => void = () => undefined;

  init(canvas: HTMLElement) {
    this.canvas = canvas;
    releasePointerOnLeave();
    document.addEventListener('pointerlockchange', () => {
      // quelqu'un a repris la main (clic dans le jeu) : plus rien à rendre
      if (this.locked) {
        this.relock = false;
        this.onLock();
      }
      this.update();
    });
    // la demande a échoué (pas de geste de l'utilisateur) : la prochaine touche ou le prochain clic la refera
    document.addEventListener('pointerlockerror', () => this.update());
    // une touche du jeu reprend la souris si rien ne la retient (après Échap, changement de fenêtre…)
    window.addEventListener('keydown', (e) => {
      if (this.locked || this.touch() || e.key === 'Escape' || isTyping(e.target)) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.key === 'Tab') return;
      // après les autres écouteurs : si cette touche ouvre un panneau (K, N, M…), il garde la souris
      setTimeout(() => {
        if (!this.busy && !this.locked && !document.querySelector('.rv-join')) this.request();
      }, 0);
    });
    this.update();
  }

  get locked() {
    return !!this.canvas && document.pointerLockElement === this.canvas;
  }

  /** vrai tant qu'un panneau retient la souris */
  get busy() {
    return this.holds.size > 0;
  }

  /** Un panneau s'ouvre : on libère la souris (en retenant qu'il faudra la reprendre). */
  hold(id: string) {
    if (this.locked) this.relock = true;
    this.holds.add(id);
    if (this.locked) document.exitPointerLock?.();
    this.update();
  }

  /**
   * Le panneau se ferme. Si c'était le dernier, la souris est reprise (sauf `relock = false` : le joueur a choisi autre
   * chose, par exemple la discussion fermée parce qu'on quitte le mode en ligne). Fermer un panneau est un geste (touche, clic) : la demande
   * aboutit, et c'est vrai même si la souris n'était pas verrouillée avant (panneau ouvert après un Échap).
   */
  release(id: string, relock = true) {
    if (!this.holds.delete(id)) return;
    if (!this.holds.size) {
      if (relock) this.request();
      this.relock = false;
    }
    this.update();
  }

  /** Entrée dans le jeu (connexion acceptée) : on prend la souris tout de suite, sans attendre un clic. */
  enter() {
    if (!this.busy) this.request();
    this.update();
  }

  /** Demande la souris au navigateur (sans effet au doigt) ; en cas d'échec, le regard sans verrouillage continue. */
  request() {
    if (this.locked || this.touch() || !this.canvas) return;
    lockPointer(this.canvas);
  }

  /** vrai quand la souris tourne la caméra sans être verrouillée (aucun panneau, pas d'écran d'accueil) */
  get soft() {
    return !this.touch() && !this.locked && !this.busy && !document.querySelector('.rv-join');
  }

  /** Curseur masqué sur le jeu pendant le regard sans verrouillage (aucune pancarte). */
  update() {
    document.body.classList.toggle('soft-look', this.soft);
  }

  /** Pour les tests. */
  debug() {
    return { holds: [...this.holds], relock: this.relock, locked: this.locked, soft: this.soft };
  }
}

export const Pointer = new PointerControl();
