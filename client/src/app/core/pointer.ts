import { isTyping, lockPointer, releasePointerOnLeave } from './input';

/**
 * Souris du jeu (verrouillage du pointeur). Un panneau qui a besoin de la souris (liste des joueurs, poches, menu,
 * carte, discussion…) la **réserve** avec `Pointer.hold(id)` et la **rend** avec `Pointer.release(id)` : quand plus
 * aucun panneau n'est ouvert, la souris est reprise toute seule si elle était verrouillée avant. Résultat : on ouvre
 * Tab, on le referme, et on est de nouveau dans le jeu, sans « Cliquez pour jouer ».
 *
 * Règle : tout nouveau panneau passe par ici (jamais `document.exitPointerLock()` directement).
 *
 * « Cliquez pour jouer » doit apparaître le moins possible :
 * - jamais au doigt (`touch` : il n'y a pas de souris à verrouiller) ;
 * - jamais pendant qu'un panneau retient la souris (on s'en sert pour choisir) ;
 * - seulement après un court délai (les allers-retours panneau → jeu ne la font pas clignoter) ;
 * - et une touche du jeu (déplacement, saut…) reprend aussi la souris : après un Échap ou un changement de fenêtre,
 *   il suffit de recommencer à jouer, au clavier comme à la souris.
 * Limite du navigateur : un Échap ne compte pas comme un geste ; le navigateur exige alors un clic ou une touche.
 */
class PointerControl {
  private canvas?: HTMLElement;
  private holds = new Set<string>();
  private relock = false;
  /** le joueur a déjà joué (premier clic, connexion) : avant, l'écran de départ garde la main */
  private started = false;
  private showTimer?: ReturnType<typeof setTimeout>;
  private shown = false;
  /** commandes tactiles actives : la pancarte n'apparaît jamais */
  touch = () => false;
  /** affiche / masque « Cliquez pour jouer » (branché par le village) */
  onShow: (visible: boolean) => void = () => undefined;
  /** prévenu à chaque prise de la souris (l'aide se range toute seule) */
  onLock: () => void = () => undefined;

  init(canvas: HTMLElement) {
    this.canvas = canvas;
    releasePointerOnLeave();
    document.addEventListener('pointerlockchange', () => {
      // quelqu'un a repris la main (clic dans le jeu) : plus rien à rendre
      if (this.locked) {
        this.relock = false;
        this.started = true;
        this.onLock();
      }
      this.update();
    });
    // la demande a échoué (pas de geste de l'utilisateur) : la prochaine touche ou le prochain clic la refera
    document.addEventListener('pointerlockerror', () => this.update());
    // une touche du jeu reprend la souris si rien ne la retient (après Échap, changement de fenêtre…)
    window.addEventListener('keydown', (e) => {
      if (this.locked || this.touch() || !this.started || e.key === 'Escape' || isTyping(e.target)) return;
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
    this.started = true;
    if (!this.busy) this.request();
    this.update();
  }

  /** Demande la souris au navigateur (sans effet au doigt) ; l'échec laisse simplement la pancarte s'afficher. */
  request() {
    if (this.locked || this.touch() || !this.canvas) return;
    lockPointer(this.canvas);
  }

  /** Met à jour la pancarte : cachée tout de suite, montrée seulement si la souris manque encore un instant après. */
  update() {
    const want = !this.touch() && !this.locked && !this.busy;
    clearTimeout(this.showTimer);
    if (!want) {
      if (this.shown) this.onShow((this.shown = false));
      return;
    }
    if (this.shown) return;
    // avant le premier clic, la pancarte s'affiche sans attendre (c'est l'invitation à commencer)
    if (!this.started) return void this.onShow((this.shown = true));
    this.showTimer = setTimeout(() => {
      if (!this.touch() && !this.locked && !this.busy) this.onShow((this.shown = true));
    }, 700);
  }

  /** Pour les tests. */
  debug() {
    return { holds: [...this.holds], relock: this.relock, locked: this.locked, shown: this.shown };
  }
}

export const Pointer = new PointerControl();
