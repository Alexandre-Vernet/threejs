import type { Ctx } from '../world/context';
import { isTouchDevice } from './touch';

const KEY = 'rivecourt.guide.v1';

interface Step {
  id: string;
  /** texte au clavier, puis sur écran tactile */
  text: [string, string];
  /** n'apparaît qu'une fois connecté au village en ligne */
  online?: boolean;
}

const STEPS: Step[] = [
  { id: 'move', text: ['Faites quelques pas (ZQSD ou flèches)', 'Faites quelques pas (pouce gauche)'] },
  { id: 'talk', text: ['Parlez à un habitant avec E (❗ : il a une quête)', 'Parlez à un habitant (✋ ; ❗ : il a une quête)'] },
  { id: 'coin', text: ['Ramassez une pièce dorée 🪙', 'Ramassez une pièce dorée 🪙'] },
  { id: 'enter', text: ['Entrez dans une boutique (E sur la porte)', 'Entrez dans une boutique (✋ sur la porte)'] },
  { id: 'chat', text: ['Dites bonjour aux autres (Entrée)', 'Dites bonjour aux autres (💬)'], online: true },
  { id: 'pockets', text: ['Ouvrez vos poches (K)', 'Ouvrez vos poches (🎒)'], online: true },
];

/**
 * « Premiers pas » : une petite liste d'objectifs pour la première visite, cochés au fil du jeu. Elle disparaît
 * quand tout est fait ou qu'on la ferme, et ne revient plus (réglage gardé dans le navigateur).
 */
export class Guide {
  private done = new Set<string>();
  private closed = false;
  private online = false;
  private el = document.createElement('div');
  private start?: { x: number; z: number };

  constructor(
    private ctx: Ctx,
    private pos: () => { x: number; z: number },
  ) {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { done?: string[]; closed?: boolean } | null;
      if (raw) {
        this.done = new Set(raw.done ?? []);
        this.closed = !!raw.closed;
      }
    } catch {
      /* réglage illisible : on repart du début */
    }
    if (this.closed) return;
    this.el.className = 'guide';
    (document.querySelector('.hud .side') ?? document.querySelector('.hud'))?.prepend(this.el);
    for (const s of STEPS) if (s.id !== 'move') ctx.game.on(s.id, () => this.tick(s.id));
    ctx.game.on('online', () => {
      this.online = true;
      this.render();
    });
    ctx.updaters.push(() => this.watchMove());
    this.render();
  }

  private watchMove() {
    if (this.closed || this.done.has('move')) return;
    const p = this.pos();
    this.start ??= { x: p.x, z: p.z };
    if (Math.hypot(p.x - this.start.x, p.z - this.start.z) > 8) this.tick('move');
  }

  private steps() {
    return STEPS.filter((s) => !s.online || this.online);
  }

  private tick(id: string) {
    if (this.closed || this.done.has(id)) return;
    this.done.add(id);
    this.save();
    if (this.steps().every((s) => this.done.has(s.id))) {
      this.ctx.hud.toast('🎉 Vous connaissez l’essentiel ! I pour revoir les commandes', 4500);
      this.ctx.sfx.melody([523, 659, 784, 1047], 0.12);
      this.close();
    } else {
      this.ctx.sfx.ding();
      this.render();
    }
  }

  private close() {
    this.closed = true;
    this.save();
    this.el.remove();
  }

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ done: [...this.done], closed: this.closed }));
    } catch {
      /* stockage indisponible : le guide vaut pour la session */
    }
  }

  private render() {
    const touch = isTouchDevice() ? 1 : 0;
    this.el.replaceChildren();
    const head = document.createElement('div');
    head.className = 'guide-head';
    head.textContent = '👣 Premiers pas';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'guide-skip';
    skip.textContent = '✕';
    skip.title = 'Fermer le guide';
    skip.addEventListener('click', () => this.close());
    head.append(skip);
    this.el.append(head);
    for (const s of this.steps()) {
      const row = document.createElement('div');
      const ok = this.done.has(s.id);
      row.className = ok ? 'guide-step done' : 'guide-step';
      row.textContent = `${ok ? '✅' : '▫️'} ${s.text[touch]}`;
      this.el.append(row);
    }
  }
}
