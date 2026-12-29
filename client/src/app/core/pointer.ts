/**
 * Souris du jeu (verrouillage du pointeur). Un panneau qui a besoin de la souris (liste des joueurs, poches, menu,
 * carte, discussion…) la **réserve** avec `Pointer.hold(id)` et la **rend** avec `Pointer.release(id)` : quand plus
 * aucun panneau n'est ouvert, la souris est reprise toute seule si elle était verrouillée avant. Résultat : on ouvre
 * Tab, on le referme, et on est de nouveau dans le jeu, sans « Cliquez pour jouer ».
 *
 * Règle : tout nouveau panneau passe par ici (jamais `document.exitPointerLock()` directement).
 * Limite du navigateur : après un Échap (geste que le navigateur traite lui-même), il exige un clic.
 */
class PointerControl {
  private canvas?: HTMLElement;
  private holds = new Set<string>();
  private relock = false;
  /** prévenu à chaque changement (l'écran « Cliquez pour jouer » se met à jour) */
  onChange: () => void = () => undefined;

  init(canvas: HTMLElement) {
    this.canvas = canvas;
    document.addEventListener('pointerlockchange', () => {
      // quelqu'un a repris la main (clic dans le jeu) : plus rien à rendre
      if (this.locked) this.relock = false;
      this.onChange();
    });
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
    document.exitPointerLock?.();
    this.onChange();
  }

  /**
   * Le panneau se ferme. Si c'était le dernier, la souris est reprise (sauf `relock = false` : le joueur a choisi autre
   * chose, par exemple ouvrir un autre panneau ou quitter la partie).
   */
  release(id: string, relock = true) {
    if (!this.holds.delete(id)) return;
    if (!relock) this.relock = false;
    if (!this.holds.size && this.relock) {
      this.relock = false;
      try {
        // la promesse est rejetée si le navigateur exige un clic : « Cliquez pour jouer » reste alors affiché
        void Promise.resolve(this.canvas?.requestPointerLock?.()).catch(() => undefined);
      } catch {
        /* idem */
      }
    }
    this.onChange();
  }

  /** Pour les tests. */
  debug() {
    return { holds: [...this.holds], relock: this.relock, locked: this.locked };
  }
}

export const Pointer = new PointerControl();
