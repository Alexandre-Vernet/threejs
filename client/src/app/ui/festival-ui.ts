import { SEASONS, type FestivalMessage, type FestivalView, type Season } from '@rivecourt/shared';
import type { Hud } from './hud';

const fmt = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Fêtes du village et saison : petit panneau dans la colonne de droite pendant une fête (temps restant, classement,
 * mon score), annonces de début et de fin, et rappel de la saison à l'arrivée.
 */
export class FestivalUi {
  private el = document.createElement('div');
  private view: FestivalView | null = null;
  private endsAt = 0;
  private soonAt = 0;
  private soonText = '';
  private season: Season | null = null;
  private timer?: ReturnType<typeof setInterval>;

  constructor(private hud: Hud) {
    this.el.className = 'festival-panel';
    this.el.hidden = true;
    // dans la colonne de droite (course, quêtes, guide) : au centre, il chevauchait les bandeaux d'annonce
    (document.querySelector('.hud .side') ?? document.querySelector('.hud') ?? document.body).prepend(this.el);
  }

  /** La saison a changé (ou on vient d'arriver) : annonce. Renvoie `true` si elle est nouvelle. */
  setSeason(season: Season): boolean {
    if (this.season === season) return false;
    const first = this.season === null;
    this.season = season;
    const def = SEASONS[season];
    if (first) this.hud.toast(`${def.icon} C'est la saison : ${def.name.toLowerCase()} à Rivecourt`, 3500);
    else this.hud.banner(`${def.icon} ${def.name}`, 'Une nouvelle saison commence au village.', 4000);
    return true;
  }

  onMessage(m: FestivalMessage) {
    const prev = this.view;
    const hud = this.hud;
    if (m.state && (!prev || prev.kind !== m.state.kind || prev.title !== m.state.title))
      hud.banner(`${m.state.icon} ${m.state.title} !`, m.state.sub, 5000);
    else if (m.state && prev && m.state.kind === 'harvest' && m.state.mine > prev.mine)
      hud.toast(`${m.state.icon} ${m.state.title} : +${m.state.mine - prev.mine} 🪙`, 1800);
    if (m.results) {
      const medals = ['🥇', '🥈', '🥉'];
      const rows = m.results.scores
        .slice(0, 3)
        .map((s, i) => `${medals[i]} ${s.name} (${s.score})${s.prize ? ` +${s.prize} 🪙` : ''}`);
      hud.say(`${m.results.title} : c'est fini !`, rows.length ? rows.join('  ·  ') : 'Merci à tous les participants !', 8000);
    }
    this.view = m.state;
    this.endsAt = performance.now() + (m.state?.left ?? 0);
    this.soonAt = !m.state && m.next.in <= 2 * 60_000 ? performance.now() + m.next.in : 0;
    this.soonText = `${m.next.icon} ${m.next.title}`;
    this.render();
    if (!this.timer) this.timer = setInterval(() => this.render(), 1000);
  }

  clear() {
    this.view = null;
    this.soonAt = 0;
    this.season = null;
    this.render();
  }

  private render() {
    const v = this.view;
    const now = performance.now();
    if (!v && this.soonAt <= now) {
      this.el.hidden = true;
      return;
    }
    this.el.hidden = false;
    if (!v) {
      this.el.innerHTML = '';
      const t = document.createElement('div');
      t.className = 'festival-title';
      t.textContent = `${this.soonText} dans ${fmt(this.soonAt - now)}`;
      this.el.append(t);
      return;
    }
    this.el.innerHTML = '';
    const title = document.createElement('div');
    title.className = 'festival-title';
    title.textContent = `${v.icon} ${v.title} · ${fmt(this.endsAt - now)}`;
    const sub = document.createElement('div');
    sub.className = 'festival-sub';
    sub.textContent = v.kind === 'fishing' ? `Vos prises : ${v.mine}` : `Bonus gagné : ${v.mine} 🪙`;
    this.el.append(title, sub);
    if (v.board.length) {
      const list = document.createElement('ol');
      for (const s of v.board) {
        const li = document.createElement('li');
        li.textContent = `${s.name} — ${s.score}`;
        list.append(li);
      }
      this.el.append(list);
    }
  }
}
