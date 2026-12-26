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

  setStartVisible(v: boolean) {
    this.$('start').classList.toggle('hidden', !v);
  }

  setPrompt(text: string | null) {
    if (text === this.lastPrompt) return;
    this.lastPrompt = text;
    const el = this.$('prompt');
    el.classList.toggle('visible', !!text);
    if (text) el.textContent = text;
    this.$('crosshair').classList.toggle('active', !!text);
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

  setCoins(wallet: number, found: number, total: number) {
    this.$('coins').textContent = `🪙 ${wallet} · trouvées ${found}/${total}`;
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
    (document.querySelector('.hud') as HTMLElement).style.visibility = v ? 'visible' : 'hidden';
  }

  toggleHelp() {
    this.$('help').classList.toggle('hidden');
  }

  hideHelp() {
    this.$('help').classList.add('hidden');
  }

  toggleMap() {
    this.$('minimap').classList.toggle('hidden');
  }

  get minimapCanvas() {
    return this.$('minimap') as HTMLCanvasElement;
  }
}
