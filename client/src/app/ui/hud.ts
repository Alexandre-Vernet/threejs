import { Pointer } from '../core/pointer';
import { controlSections, rowHtml, type ControlsContext } from './controls';

/** Quête telle qu'affichée dans le suivi et le journal. */
export interface QuestView {
  icon: string;
  title: string;
  desc: string;
  steps: { text: string; done: boolean; current: boolean }[];
  reward: string;
  done: boolean;
}

/**
 * Interface 2D (DOM) : tout est mis à jour impérativement, hors de la détection de changements d'Angular,
 * pour ne pas déclencher de cycle de change detection à chaque frame.
 */
export class Hud {
  private $ = (id: string) => document.getElementById(id)!;
  private dialogTimer?: ReturnType<typeof setTimeout>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private typeTimer?: ReturnType<typeof setInterval>;
  private lastPrompt: string | null = '';
  private lastClock = '';

  setLoading(frac: number, text: string) {
    this.$('loading-fill').style.width = `${Math.round(frac * 100)}%`;
    this.$('loading-text').textContent = text;
  }

  hideLoading() {
    this.$('loading').classList.add('done');
    setTimeout(() => this.$('loading').remove(), 1000);
  }

  setPrompt(text: string | null) {
    if (text === this.lastPrompt) return;
    this.lastPrompt = text;
    const el = this.$('prompt');
    el.classList.toggle('visible', !!text);
    // sur mobile, l'invite est un bouton à toucher : pas de « [E] »
    if (text) el.textContent = this.touch ? `👆 ${text.replace(/^\[E\]\s*/, '')}` : text;
    this.$('crosshair').classList.toggle('active', !!text);
  }

  /** vrai quand une interaction est proposée au joueur */
  get promptVisible() {
    return !!this.lastPrompt;
  }

  private touch = false;

  /** Interface tactile : aide adaptée et invites sans touche clavier. */
  setTouch(on: boolean) {
    this.touch = on;
    const p = this.lastPrompt;
    this.lastPrompt = '';
    this.setPrompt(p);
    this.renderHelp({ online: false, admin: false, touch: on });
  }

  private helpKey = '';

  /**
   * Aide (touche I, ☰ → Aide) : une ligne par famille de commandes, tirée de `ui/controls.ts` (la même liste que le
   * menu pause). Redessinée quand le contexte change (en ligne, administrateur, tactile).
   */
  renderHelp(c: ControlsContext) {
    const key = `${c.online}|${c.admin}|${c.touch}`;
    if (key === this.helpKey) return;
    this.helpKey = key;
    const items = controlSections(c)
      .map((sec) => `<li><b>${sec.icon} ${sec.title}</b> : ${sec.rows.map(rowHtml).join(' · ')}</li>`)
      .join('');
    this.$('help').innerHTML = `
      <b>${c.touch ? 'Commandes tactiles' : 'Commandes'}</b> <small>(${c.touch ? 'touchez pour fermer' : 'I pour fermer'})</small>
      <ul>${items}
        <li>Parlez aux habitants qui ont un <b>❗</b> au-dessus de la tête : ils ont des quêtes pour vous.</li>
      </ul>
      <i>Ramasse les pièces dorées 🪙 et apporte-les au maire pour lancer le feu d'artifice !</i>`;
  }

  say(name: string, text: string, ms = 4500) {
    clearTimeout(this.dialogTimer);
    clearInterval(this.typeTimer);
    this.$('dialog-name').textContent = name;
    const el = this.$('dialog-text');
    el.textContent = '';
    this.$('dialog').classList.add('visible');
    let i = 0;
    this.typeTimer = setInterval(() => {
      el.textContent = text.slice(0, ++i);
      if (i >= text.length) clearInterval(this.typeTimer);
    }, 18);
    this.dialogTimer = setTimeout(() => this.$('dialog').classList.remove('visible'), ms + text.length * 18);
  }

  toast(text: string, ms = 2400) {
    clearTimeout(this.toastTimer);
    const el = this.$('toast');
    el.textContent = text;
    el.classList.add('visible');
    this.toastTimer = setTimeout(() => el.classList.remove('visible'), ms);
  }

  setClock(clock: string, weatherIcon: string) {
    const key = clock + weatherIcon;
    if (key === this.lastClock) return;
    this.lastClock = key;
    this.$('clock').textContent = `🕒 ${clock}`;
    this.$('weather').textContent = weatherIcon;
  }

  /** Fondu au noir : `onBlack` s'exécute écran noir (téléportation…), puis l'image revient. */
  fade(onBlack: () => void) {
    const el = this.$('fade');
    el.classList.add('on');
    setTimeout(() => {
      onBlack();
      setTimeout(() => el.classList.remove('on'), 60);
    }, 280);
  }

  /** Nom du lieu où l'on se trouve (intérieurs) ; `null` le masque. */
  setPlace(text: string | null) {
    const el = this.$('place');
    document.body.classList.toggle('in-place', !!text);
    el.style.display = text ? 'block' : 'none';
    if (text) el.textContent = text;
  }

  /** Annonce d'un événement (bandeau violet en haut de l'écran). */
  banner(title: string, sub = '', ms = 5000) {
    clearTimeout(this.bannerTimer);
    const el = this.$('banner');
    el.textContent = title;
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      el.appendChild(s);
    }
    el.classList.add('visible');
    this.bannerTimer = setTimeout(() => el.classList.remove('visible'), ms);
  }

  private bannerTimer?: ReturnType<typeof setTimeout>;

  /** Viseur du télescope (cercle noir autour de l'image). */
  setScope(on: boolean) {
    this.$('scope').classList.toggle('on', on);
    (document.querySelector('.hud') as HTMLElement).classList.toggle('scope-on', on);
    if (!on) this.setScopeText('');
  }

  setScopeText(text: string) {
    const el = this.$('scope-text');
    if (el.textContent !== text) el.textContent = text;
  }

  /**
   * Suivi des quêtes en cours (panneau en haut à gauche) : volontairement limité aux 3 premières pour ne pas masquer le
   * jeu ; le total est dans l'en-tête et le journal (J) les montre toutes.
   */
  setTracker(views: QuestView[]) {
    const el = this.$('quests');
    el.classList.toggle('visible', views.length > 0);
    el.replaceChildren();
    if (!views.length) return;
    const head = document.createElement('div');
    head.className = 'qh';
    head.textContent = views.length > 3 ? `📜 Quêtes (${views.length}) · J : journal` : '📜 Quêtes · J : journal';
    el.appendChild(head);
    for (const [i, v] of views.slice(0, 3).entries()) {
      const q = document.createElement('div');
      q.className = 'q';
      const t = document.createElement('div');
      t.className = 'qt';
      // sur téléphone, seule l'icône reste devant l'objectif (le titre est dans le journal)
      const name = document.createElement('span');
      name.className = 'qn';
      name.textContent = ` ${v.title}`;
      t.append(v.icon, name);
      const s = document.createElement('div');
      s.className = 'qs';
      const cur = v.steps.find((x) => x.current);
      s.textContent = cur ? `▸ ${cur.text}` : '✔ Terminée';
      q.append(t, s);
      if (i === 0 && views.length > 1) {
        const n = document.createElement('span');
        n.className = 'qmore';
        n.textContent = `+${views.length - 1}`;
        q.append(n);
      }
      el.appendChild(q);
    }
    if (views.length > 3) {
      const more = document.createElement('div');
      more.className = 'qs';
      more.textContent = `… et ${views.length - 3} autre${views.length - 3 > 1 ? 's' : ''} : J pour tout voir`;
      el.appendChild(more);
    }
  }

  private journalEsc?: (e: KeyboardEvent) => void;
  /** fermeture du journal par sa croix (branché par les quêtes) */
  onJournalClose: () => void = () => undefined;

  get journalOpen() {
    return this.$('journal').classList.contains('visible');
  }

  /** Affiche / masque le journal de quêtes. */
  setJournal(open: boolean, active: QuestView[], done: QuestView[], available: string[]) {
    const el = this.$('journal');
    const was = el.classList.contains('visible');
    el.classList.toggle('visible', open);
    // journal ouvert : la souris est rendue (on le fait défiler, on clique sa croix) et la caméra ne bouge plus ;
    // Échap le referme (sans ouvrir la pause : le journal retient la souris)
    if (open && !was) {
      Pointer.hold('journal');
      this.journalEsc = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        this.onJournalClose();
      };
      window.addEventListener('keydown', this.journalEsc, true);
    } else if (!open && was) {
      if (this.journalEsc) window.removeEventListener('keydown', this.journalEsc, true);
      this.journalEsc = undefined;
      Pointer.release('journal');
    }
    if (!open) return;
    el.replaceChildren();
    const h = document.createElement('h2');
    h.textContent = '📜 Journal de quêtes';
    // sur téléphone, il n'y a ni touche J ni Échap : une croix ferme le journal
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'jclose';
    x.textContent = '✕';
    x.title = 'Fermer le journal';
    x.addEventListener('click', () => this.onJournalClose());
    h.appendChild(x);
    el.appendChild(h);
    const section = (title: string, list: QuestView[]) => {
      if (!list.length) return;
      const h3 = document.createElement('h3');
      h3.textContent = title;
      el.appendChild(h3);
      for (const v of list) {
        const q = document.createElement('div');
        q.className = v.done ? 'jq done' : 'jq';
        const t = document.createElement('div');
        t.className = 'jt';
        t.textContent = `${v.icon} ${v.title}${v.done ? ' — terminée' : ''}`;
        const d = document.createElement('div');
        d.className = 'jd';
        d.textContent = `${v.desc} · Récompense : ${v.reward}`;
        q.append(t, d);
        if (!v.done) {
          const ul = document.createElement('ul');
          for (const s of v.steps) {
            const li = document.createElement('li');
            li.textContent = (s.done ? '✔ ' : s.current ? '▸ ' : '· ') + s.text;
            li.className = s.done ? 'ok' : s.current ? 'cur' : '';
            ul.appendChild(li);
          }
          q.appendChild(ul);
        }
        el.appendChild(q);
      }
    };
    section('En cours', active);
    if (!active.length) {
      const p = document.createElement('p');
      p.textContent = 'Aucune quête en cours. Parlez aux habitants qui ont un ❗ au-dessus de la tête !';
      el.appendChild(p);
    }
    section('Terminées', done);
    if (available.length) {
      const h3 = document.createElement('h3');
      h3.textContent = 'À découvrir';
      el.appendChild(h3);
      const p = document.createElement('p');
      p.className = 'jd';
      p.textContent = available.join(' · ');
      el.appendChild(p);
    }
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'J pour fermer';
    el.appendChild(hint);
  }

  setCoins(wallet: number, found: number, total: number) {
    const el = this.$('coins');
    el.textContent = `🪙 ${wallet}`;
    // le détail des pièces trouvées est masqué sur téléphone (interface épurée, voir styles.scss)
    const more = document.createElement('span');
    more.className = 'found';
    more.textContent = ` · trouvées ${found}/${total}`;
    el.append(more);
  }

  setSpeed(kmh: number | null) {
    const el = this.$('speedo');
    el.style.display = kmh === null ? 'none' : 'block';
    if (kmh !== null) el.textContent = `${Math.round(kmh)} km/h`;
  }

  /** Bouton « mode admin » : appelle `cb` au clic (Échap pour libérer la souris d'abord). */
  onAdmin(cb: () => void) {
    this.$('admin').addEventListener('click', (e) => {
      e.stopPropagation();
      cb();
      (e.currentTarget as HTMLElement).blur();
    });
  }

  addBadge(icon: string, label: string) {
    const el = document.createElement('span');
    el.textContent = icon;
    el.title = label;
    this.$('badges').appendChild(el);
  }

  /** Panneau de course / chrono ; `null` le masque. */
  setRace(text: string | null) {
    const el = this.$('race');
    el.style.display = text === null ? 'none' : 'block';
    if (text !== null) el.textContent = text;
  }

  setCountdown(text: string | null, color = '#fff') {
    const el = this.$('countdown');
    el.style.display = text === null ? 'none' : 'block';
    if (text !== null) {
      el.textContent = text;
      el.style.color = color;
    }
  }

  /** Masque / affiche toute l'interface (mode photo). */
  setVisible(v: boolean) {
    this.hidden = !v;
    (document.querySelector('.hud') as HTMLElement).style.visibility = v ? 'visible' : 'hidden';
  }

  private hidden = false;

  /** vrai quand l'interface est masquée (mode photo) : les pseudos 3D le sont aussi */
  get uiHidden() {
    return this.hidden;
  }

  toggleHelp() {
    this.$('help').classList.toggle('hidden');
  }

  hideHelp() {
    this.$('help').classList.add('hidden');
  }

  toggleMap() {
    const hidden = this.$('minimap').classList.toggle('hidden');
    this.toast(hidden ? '🗺️ Minimap masquée (Maj+N pour la remettre)' : '🗺️ Minimap affichée', 1800);
  }

  get minimapCanvas() {
    return this.$('minimap') as HTMLCanvasElement;
  }
}
