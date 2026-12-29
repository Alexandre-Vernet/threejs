import type { GuideProgress } from '@rivecourt/shared';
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
    this.ctx.progress?.changed();
    if (this.steps().every((s) => this.done.has(s.id))) {
      this.ctx.hud.toast('🎉 Vous connaissez l’essentiel ! I pour revoir les commandes', 4500);
      this.ctx.sfx.melody([523, 659, 784, 1047], 0.12);
      this.close();
    } else {
      this.ctx.sfx.ding();
      this.render();
    }
  }

  private close(notify = true) {
    this.closed = true;
    this.save();
    this.el.remove();
    if (notify) this.ctx.progress?.changed();
  }

  /** État à conserver sur le serveur (voir `ProgressSync`). */
  export(): GuideProgress {
    return { done: [...this.done], closed: this.closed };
  }

  /**
   * Reprend l'état venu du serveur (autre appareil) : les objectifs accomplis s'ajoutent aux nôtres, et une liste
   * terminée ou fermée ailleurs disparaît ici aussi.
   */
  restore(p: GuideProgress) {
    this.online = true;
    let changed = false;
    for (const id of p.done) {
      if (this.done.has(id)) continue;
      this.done.add(id);
      changed = true;
    }
    if (this.closed) {
      if (changed) this.save();
      return;
    }
    if (p.closed || this.steps().every((s) => this.done.has(s.id))) return this.close(false);
    if (changed) this.save();
    this.render();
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
    const steps = this.steps();
    const left = steps.filter((s) => !this.done.has(s.id));
    const title = document.createElement('span');
    title.className = 'guide-title';
    title.textContent = '👣 Premiers pas';
    // sur téléphone : « 👣 2/6 ▸ objectif suivant » sur une seule ligne (styles.scss)
    const count = document.createElement('span');
    count.className = 'guide-count';
    count.textContent = `👣 ${steps.length - left.length}/${steps.length}`;
    head.append(title, count);
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'guide-skip';
    skip.textContent = '✕';
    skip.title = 'Fermer le guide';
    skip.addEventListener('click', () => this.close());
    head.append(skip);
    this.el.append(head);
    if (left[0]) {
      const next = document.createElement('div');
      next.className = 'guide-next';
      next.textContent = `▸ ${left[0].text[touch]}`;
      this.el.append(next);
    }
    for (const s of steps) {
      const row = document.createElement('div');
      const ok = this.done.has(s.id);
      row.className = ok ? 'guide-step done' : 'guide-step';
      row.textContent = `${ok ? '✅' : '▫️'} ${s.text[touch]}`;
      this.el.append(row);
    }
  }
}
