import { ACTIONS, Actions } from '../world/actions';
import { isTyping } from '../core/input';
import { Pointer } from '../core/pointer';

/**
 * Barre des actions du clic (en bas de l'écran) : touches 1 à 7, molette, ou toucher d'une case. L'action choisie est
 * celle du clic gauche (et du bouton « Lancer » sur téléphone).
 */
export class ActionBar {
  private el = document.createElement('div');
  private slots: HTMLButtonElement[] = [];

  constructor(private actions: Actions, canvas: HTMLElement, private toast: (text: string) => void, private blocked: () => boolean) {
    this.el.className = 'action-bar';
    ACTIONS.forEach((a, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = `${a.name} (touche ${i + 1})`;
      b.innerHTML = `<span class="ico">${a.icon}</span><small>${i + 1}</small>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        actions.select(i);
      });
      // au doigt : toucher la case choisit l'action sans déclencher le regard ni le lancer
      b.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
      this.el.append(b);
      this.slots.push(b);
    });
    document.body.append(this.el);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || this.blocked()) return;
      const m = /^Digit([1-9])$/.exec(e.code);
      if (m && Number(m[1]) <= ACTIONS.length) actions.select(Number(m[1]) - 1);
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!(document.pointerLockElement || Pointer.soft) || this.blocked()) return;
        e.preventDefault();
        actions.cycle(e.deltaY > 0 ? 1 : -1);
      },
      { passive: false },
    );
    actions.onChange = (i) => {
      this.render();
      const a = ACTIONS[i]!;
      this.toast(`${a.icon} ${a.name}`);
    };
    this.render();
  }

  private render() {
    this.slots.forEach((b, i) => b.classList.toggle('on', i === this.actions.index));
  }

  setVisible(v: boolean) {
    this.el.hidden = !v;
  }
}
