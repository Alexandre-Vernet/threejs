import { Pointer } from '../core/pointer';
import { Ctx } from '../world/context';
import { L, POIS } from '../world/layout';
import { PIN_COLORS, QuestPin } from '../world/quests';

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 6;
/** zoom (par rapport à la vue d'ensemble) choisi quand on cherche une boutique dans la liste */
const FOCUS_ZOOM = 3.4;
/** durée (ms) du halo qui signale la boutique choisie */
const FOCUS_MS = 6000;
/** fond de carte dessiné à 2,5 px par mètre (la minimap se contente de 1) : net même zoomé */
const BG_SCALE = 2.5;

/**
 * Grande carte en plein écran (touche N, ou toucher la minimap) : tout le village, nord en haut, lieux nommés,
 * joueurs proches, pièces et événements. Molette ou pincement pour zoomer, glisser pour se déplacer.
 * Les boutiques et lieux publics sont toujours affichés (pastille bien visible, nom dès qu'il a la place) et listés
 * sur le côté : toucher un nom centre la carte dessus et l'entoure d'un halo.
 */
export class BigMap {
  private el = document.createElement('div');
  private canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private raf = 0;
  /** centre de la vue (m) et échelle (px CSS par mètre) */
  private cx = 0;
  private cz = 0;
  private zoom = 1;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private bg?: HTMLCanvasElement;
  private list = document.createElement('div');
  private listOpen = true;
  /** boutique choisie dans la liste (halo jusqu'à `until`) */
  private focus?: { x: number; z: number; title: string; until: number };

  constructor(
    private ctx: Ctx,
    private paintBackground: (g: CanvasRenderingContext2D) => void,
    private gameCanvas: HTMLCanvasElement,
  ) {
    this.el.className = 'bigmap';
    this.el.hidden = true;
    const head = document.createElement('div');
    head.className = 'bigmap-head';
    const title = document.createElement('b');
    title.textContent = '🗺️ Rivecourt';
    const hint = document.createElement('span');
    hint.className = 'bigmap-hint';
    hint.textContent = 'molette ou pincer : zoom · glisser : se déplacer · N ou Échap : fermer';
    const tools = document.createElement('div');
    tools.className = 'bigmap-tools';
    const btn = (text: string, label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.title = label;
      b.addEventListener('click', fn);
      tools.append(b);
    };
    btn('＋', 'Zoomer', () => this.zoomBy(1.4));
    btn('－', 'Dézoomer', () => this.zoomBy(1 / 1.4));
    btn('◎', 'Me retrouver', () => this.centerOnMe());
    btn('🛍️', 'Quêtes, boutiques et lieux', () => this.toggleList());
    btn('✕', 'Fermer', () => this.close());
    head.append(title, hint, tools);
    const body = document.createElement('div');
    body.className = 'bigmap-body';
    this.list.className = 'bigmap-shops';
    body.append(this.canvas, this.list);
    this.el.append(head, body);
    // sur un petit écran, la liste reste repliée au départ (bouton 🛍️)
    this.listOpen = window.innerWidth >= 900 && window.innerHeight >= 520;
    document.body.append(this.el);

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
    }, { passive: false });
    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      this.pinch = this.spread();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.offsetX, y: e.offsetY };
      if (this.pointers.size === 1) {
        this.cx -= (next.x - prev.x) / this.zoom;
        this.cz -= (next.y - prev.y) / this.zoom;
        this.clamp();
      }
      this.pointers.set(e.pointerId, next);
      if (this.pointers.size === 2) {
        const d = this.spread();
        if (this.pinch > 0 && d > 0) {
          const [a, b] = [...this.pointers.values()];
          this.zoomBy(d / this.pinch, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
        }
        this.pinch = d;
      }
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinch = this.spread();
    };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => {
      if (!this.el.hidden && e.key === 'Escape') this.close();
    });
    window.addEventListener('resize', () => {
      if (!this.el.hidden) this.fit(false);
    });
  }

  get isOpen() {
    return !this.el.hidden;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    if (this.isOpen) return;
    Pointer.hold('bigmap');
    this.el.hidden = false;
    this.renderList();
    this.bg ??= this.makeBackground();
    this.fit(true);
    const loop = () => {
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  close() {
    if (!this.isOpen) return;
    this.el.hidden = true;
    cancelAnimationFrame(this.raf);
    this.pointers.clear();
    Pointer.release('bigmap');
  }

  private placeCache?: { x: number; z: number; icon: string; title: string }[];

  /** Boutiques et lieux publics, une entrée par lieu (un commerce à deux portes n'apparaît qu'une fois). */
  places() {
    if (this.placeCache?.length) return this.placeCache;
    const out: { x: number; z: number; icon: string; title: string }[] = (this.placeCache = []);
    for (const p of this.ctx.interiors?.places() ?? []) {
      if (out.some((q) => q.title === p.title && Math.hypot(q.x - p.x, q.z - p.z) < 25)) continue;
      out.push(p);
    }
    return out;
  }

  private toggleList(force?: boolean) {
    this.listOpen = force ?? !this.listOpen;
    this.renderList();
    this.fit(false);
  }

  /**
   * Liste à côté de la carte : quêtes en cours (où aller), quêtes à prendre, puis boutiques (ordre alphabétique).
   * Toucher une ligne centre la carte dessus.
   */
  private renderList() {
    this.list.hidden = !this.listOpen;
    this.el.classList.toggle('with-shops', this.listOpen);
    if (!this.listOpen) return;
    const on = (title: string) => (this.focus?.title === title && performance.now() < this.focus.until ? 'on' : '');
    const row = (icon: string, text: string, target: { x: number; z: number; title: string }, color?: string, sub?: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = on(target.title);
      const i = document.createElement('span');
      i.textContent = icon;
      i.className = 'ico';
      if (color) i.style.setProperty('--pin', color);
      const label = document.createElement('span');
      label.className = 'txt';
      label.textContent = text;
      if (sub) {
        const s = document.createElement('small');
        s.textContent = sub;
        label.append(s);
      }
      b.append(i, label);
      b.addEventListener('click', () => this.focusOn(target));
      return b;
    };
    const head = (text: string) => {
      const b = document.createElement('b');
      b.textContent = text;
      return b;
    };
    const out: HTMLElement[] = [];
    // quêtes : une ligne par quête (le repère le plus proche)
    const pins = this.ctx.quests?.mapPins() ?? [];
    const me = this.ctx.player.pos;
    const nearest = (list: QuestPin[]) => {
      const by = new Map<string, QuestPin>();
      for (const p of list) {
        const cur = by.get(p.title);
        if (!cur || Math.hypot(p.x - me.x, p.z - me.z) < Math.hypot(cur.x - me.x, cur.z - me.z)) by.set(p.title, p);
      }
      return [...by.values()];
    };
    const doing = nearest(pins.filter((p) => p.kind !== 'start'));
    const offers = nearest(pins.filter((p) => p.kind === 'start')).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
    if (doing.length) {
      out.push(head(`📜 Quêtes en cours (${doing.length})`));
      for (const p of doing) out.push(row(p.icon, p.title, { x: p.x, z: p.z, title: p.title }, PIN_COLORS[p.kind], p.kind === 'end' ? `Revenir voir ${p.label}` : p.label));
    }
    if (offers.length) {
      out.push(head(`❗ Quêtes à prendre (${offers.length})`));
      for (const p of offers) out.push(row('❗', p.label, { x: p.x, z: p.z, title: p.title }, PIN_COLORS.start, p.title));
    }
    const places = [...this.places()].sort((a, b) => a.title.localeCompare(b.title, 'fr'));
    out.push(head(`🛍️ Boutiques et lieux (${places.length})`));
    for (const p of places) out.push(row(p.icon, p.title, p));
    this.list.replaceChildren(...out);
  }

  /** Centre la carte sur un lieu, zoomé, avec un halo qui pulse quelques secondes. */
  focusOn(p: { x: number; z: number; title: string }) {
    this.focus = { x: p.x, z: p.z, title: p.title, until: performance.now() + FOCUS_MS };
    this.zoom = Math.max(this.zoom, this.fitZoom() * FOCUS_ZOOM);
    this.cx = p.x;
    this.cz = p.z;
    this.clamp();
    // sur un petit écran, la liste se replie pour laisser voir la carte
    if (window.innerWidth < 900 || window.innerHeight < 520) this.toggleList(false);
    else this.renderList();
  }

  private makeBackground() {
    const c = document.createElement('canvas');
    c.width = c.height = Math.round(2 * (L.mapLimit + 12) * BG_SCALE);
    const g = c.getContext('2d')!;
    g.setTransform(BG_SCALE, 0, 0, BG_SCALE, c.width / 2, c.height / 2);
    this.paintBackground(g);
    return c;
  }

  private spread() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** Taille du canvas ; à l'ouverture, tout le village tient dans l'écran, centré. */
  private fit(reset: boolean) {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    if (reset) {
      this.zoom = Math.min(r.width, r.height) / (2 * (L.mapLimit + 12));
      this.cx = this.cz = 0;
    }
    this.clamp();
  }

  private fitZoom() {
    const r = this.canvas.getBoundingClientRect();
    return Math.min(r.width, r.height) / (2 * (L.mapLimit + 12));
  }

  private zoomBy(f: number, sx?: number, sy?: number) {
    const r = this.canvas.getBoundingClientRect();
    const px = sx ?? r.width / 2;
    const py = sy ?? r.height / 2;
    // le point sous le curseur reste en place
    const wx = this.cx + (px - r.width / 2) / this.zoom;
    const wz = this.cz + (py - r.height / 2) / this.zoom;
    const base = this.fitZoom();
    this.zoom = Math.min(base * MAX_ZOOM, Math.max(base * MIN_ZOOM, this.zoom * f));
    this.cx = wx - (px - r.width / 2) / this.zoom;
    this.cz = wz - (py - r.height / 2) / this.zoom;
    this.clamp();
  }

  private centerOnMe() {
    const p = this.ctx.player.pos;
    this.zoom = Math.max(this.zoom, this.fitZoom() * 3);
    this.cx = p.x;
    this.cz = p.z;
    this.clamp();
  }

  private clamp() {
    const lim = L.mapLimit;
    this.cx = Math.min(lim, Math.max(-lim, this.cx));
    this.cz = Math.min(lim, Math.max(-lim, this.cz));
  }

  private draw() {
    const { g, canvas } = this;
    const dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
    const w = canvas.width, h = canvas.height;
    const k = this.zoom * dpr;
    const sx = (x: number) => w / 2 + (x - this.cx) * k;
    const sy = (z: number) => h / 2 + (z - this.cz) * k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#3f6b33';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = true;
    const bg = this.bg!;
    const kb = k / BG_SCALE;
    g.setTransform(kb, 0, 0, kb, w / 2 - this.cx * k, h / 2 - this.cz * k);
    g.drawImage(bg, -bg.width / 2, -bg.height / 2);
    g.setTransform(1, 0, 0, 1, 0, 0);

    // lieux : les grands repères toujours nommés ; les boutiques toujours visibles (pastille), nommées dès qu'il y a la place
    const rel = this.zoom / this.fitZoom();
    // un nom qui en chevaucherait un autre déjà écrit est omis (il apparaît en zoomant)
    const taken: [number, number, number, number][] = [];
    const text = (t: string, x: number, y: number, size: number, color: string, force = false) => {
      g.font = `700 ${Math.round(size * dpr)}px 'Segoe UI', system-ui, sans-serif`;
      const hw = g.measureText(t).width / 2 + 2 * dpr;
      const box: [number, number, number, number] = [x - hw, y, x + hw, y + size * 1.25 * dpr];
      if (!force && taken.some((r) => box[0] < r[2] && box[2] > r[0] && box[1] < r[3] && box[3] > r[1])) return;
      taken.push(box);
      g.lineWidth = 3.5 * dpr;
      g.strokeStyle = 'rgba(0, 0, 0, 0.75)';
      g.fillStyle = color;
      g.strokeText(t, x, y);
      g.fillText(t, x, y);
    };
    const visible = this.places().filter((p) => {
      const x = sx(p.x), y = sy(p.z);
      return x > -60 && y > -20 && x < w + 60 && y < h + 20;
    });
    // pastille : grossit un peu avec le zoom (lisible d'ensemble, pas envahissante de près)
    const r = Math.min(17, 10 + 2.2 * Math.sqrt(rel)) * dpr;
    const now = performance.now();
    const focus = this.focus && now < this.focus.until ? this.focus : undefined;
    if (this.focus && !focus) {
      this.focus = undefined;
      this.renderList();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const p of visible) {
      const x = sx(p.x), y = sy(p.z);
      g.fillStyle = 'rgba(255, 255, 255, 0.96)';
      g.strokeStyle = '#ff8c1a';
      g.lineWidth = 2.5 * dpr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.font = `${Math.round(r * 1.15)}px sans-serif`;
      g.fillStyle = '#000';
      g.fillText(p.icon, x, y + dpr);
    }
    if (focus) {
      // halo qui pulse autour de la boutique cherchée
      const x = sx(focus.x), y = sy(focus.z);
      const pulse = (now / 700) % 1;
      g.strokeStyle = `rgba(255, 210, 63, ${1 - pulse})`;
      g.lineWidth = 4 * dpr;
      g.beginPath();
      g.arc(x, y, r + (6 + 26 * pulse) * dpr, 0, Math.PI * 2);
      g.stroke();
    }
    g.textBaseline = 'top';
    // points dynamiques (pièces, habitants, événements, joueurs) et repères (ma maison, ma voiture, quêtes)
    const dots: { x: number; y: number; color: string; size: number; label: string | undefined }[] = [];
    const pins: { x: number; y: number; icon: string; color: string; label: string | undefined; minor: boolean }[] = [];
    for (const src of this.ctx.minimapSources) {
      for (const d of src()) {
        const x = sx(d.x), y = sy(d.z);
        if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
        if (d.icon) pins.push({ x, y, icon: d.icon, color: d.color, label: d.label, minor: !!d.minor });
        else dots.push({ x, y, color: d.color, size: d.size, label: d.label });
      }
    }
    // les quêtes à prendre, plus petites, sont dessous
    pins.sort((a, b) => Number(b.minor) - Number(a.minor));
    const pinR = (p: { minor: boolean }) => (p.minor ? 10 : 13) * dpr;

    // noms, par priorité (un nom qui en chevauche un autre est omis) : la boutique cherchée (toujours), les repères
    // (maison, voiture, objectifs de quêtes), les grands lieux, les quêtes à prendre, puis les boutiques
    if (focus) text(focus.title, sx(focus.x), sy(focus.z) + r + 3 * dpr, 15, '#ffd23f', true);
    for (const p of pins) if (p.label && !p.minor) text(p.label, p.x, p.y + pinR(p) + 2 * dpr, 12, '#ffffff');
    for (const p of POIS) text(p.name, sx(p.x), sy(p.z) + Math.max(7 * k, 6 * dpr) + 2 * dpr, 13, '#ffe9a8');
    for (const p of pins) if (p.label && p.minor) text(p.label, p.x, p.y + pinR(p) + 2 * dpr, 11, '#ffe08a');
    const shopSize = rel >= 2 ? 13 : 12;
    for (const p of visible) if (p.title !== focus?.title) text(p.title, sx(p.x), sy(p.z) + r + 3 * dpr, shopSize, '#ffffff');

    const labels: { x: number; y: number; text: string }[] = [];
    for (const d of dots) {
      g.fillStyle = d.color;
      g.beginPath();
      g.arc(d.x, d.y, (d.label ? Math.max(3, d.size) : Math.max(1.2, d.size * 0.5 * Math.min(1.8, Math.sqrt(rel)))) * dpr, 0, Math.PI * 2);
      g.fill();
      if (d.label) {
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5 * dpr;
        g.stroke();
        labels.push({ x: d.x, y: d.y, text: d.label });
      }
    }
    g.font = `700 ${Math.round(12 * dpr)}px 'Segoe UI', system-ui, sans-serif`;
    g.textBaseline = 'bottom';
    g.lineWidth = 3 * dpr;
    g.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    g.fillStyle = '#ffd6f2';
    for (const l of labels) {
      g.strokeText(l.text, l.x, l.y - 6 * dpr);
      g.fillText(l.text, l.x, l.y - 6 * dpr);
    }

    for (const p of pins) {
      const pr = pinR(p);
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.strokeStyle = p.color;
      g.lineWidth = 3 * dpr;
      g.beginPath();
      g.arc(p.x, p.y, pr, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.font = `${Math.round(pr * 1.3)}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#000';
      g.fillText(p.icon, p.x, p.y + dpr);
    }

    // moi : flèche dans la direction du regard (nord en haut : la flèche tourne de -yaw)
    const pl = this.ctx.player.pos;
    g.setTransform(dpr, 0, 0, dpr, sx(pl.x), sy(pl.z));
    g.rotate(-this.ctx.camera.rotation.y);
    g.fillStyle = '#ff3b30';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(8, 9);
    g.lineTo(0, 4);
    g.lineTo(-8, 9);
    g.closePath();
    g.fill();
    g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}
