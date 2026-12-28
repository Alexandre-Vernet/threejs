import { Ctx } from '../world/context';
import { L, POIS } from '../world/layout';

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 6;
/** zoom (par rapport à la vue d'ensemble) à partir duquel les boutiques apparaissent, puis leur nom */
const SHOPS_ZOOM = 1.8;
const SHOP_NAMES_ZOOM = 3;
/** fond de carte dessiné à 2,5 px par mètre (la minimap se contente de 1) : net même zoomé */
const BG_SCALE = 2.5;

/**
 * Grande carte en plein écran (touche N, ou toucher la minimap) : tout le village, nord en haut, lieux nommés,
 * joueurs proches, pièces et événements. Molette ou pincement pour zoomer, glisser pour se déplacer.
 */
export class BigMap {
  private el = document.createElement('div');
  private canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private raf = 0;
  private relock = false;
  /** centre de la vue (m) et échelle (px CSS par mètre) */
  private cx = 0;
  private cz = 0;
  private zoom = 1;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private bg?: HTMLCanvasElement;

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
    btn('✕', 'Fermer', () => this.close());
    head.append(title, hint, tools);
    this.el.append(head, this.canvas);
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
    this.relock = document.pointerLockElement === this.gameCanvas;
    document.exitPointerLock?.();
    this.el.hidden = false;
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
    if (this.relock) {
      try {
        void this.gameCanvas.requestPointerLock?.();
      } catch {
        /* le navigateur exige un clic : « Cliquez pour jouer » s'affiche */
      }
    }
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

    // lieux : les grands repères toujours nommés, les boutiques quand on a zoomé
    const rel = this.zoom / this.fitZoom();
    // un nom qui en chevaucherait un autre déjà écrit est omis (il apparaît en zoomant)
    const taken: [number, number, number, number][] = [];
    const text = (t: string, x: number, y: number, size: number, color: string) => {
      g.font = `600 ${Math.round(size * dpr)}px 'Segoe UI', system-ui, sans-serif`;
      const hw = g.measureText(t).width / 2 + 2 * dpr;
      const box: [number, number, number, number] = [x - hw, y, x + hw, y + size * 1.25 * dpr];
      if (taken.some((r) => box[0] < r[2] && box[2] > r[0] && box[1] < r[3] && box[3] > r[1])) return;
      taken.push(box);
      g.lineWidth = 3 * dpr;
      g.strokeStyle = 'rgba(0, 0, 0, 0.65)';
      g.fillStyle = color;
      g.strokeText(t, x, y);
      g.fillText(t, x, y);
    };
    const shops = rel >= SHOPS_ZOOM ? (this.ctx.interiors?.places() ?? []) : [];
    const visible = shops.filter((p) => {
      const x = sx(p.x), y = sy(p.z);
      return x > -60 && y > -20 && x < w + 60 && y < h + 20;
    });
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${Math.round(13 * dpr)}px sans-serif`;
    for (const p of visible) g.fillText(p.icon, sx(p.x), sy(p.z));
    g.textBaseline = 'top';
    for (const p of POIS) text(p.name, sx(p.x), sy(p.z) + Math.max(7 * k, 6 * dpr) + 2 * dpr, 12, '#ffe9a8');
    if (rel >= SHOP_NAMES_ZOOM) for (const p of visible) text(p.title, sx(p.x), sy(p.z) + 9 * dpr, 10, '#e8f0ff');

    // points dynamiques (pièces, habitants, événements, joueurs)
    const labels: { x: number; y: number; text: string }[] = [];
    const pins: { x: number; y: number; icon: string; color: string; label: string | undefined }[] = [];
    for (const src of this.ctx.minimapSources) {
      for (const d of src()) {
        const x = sx(d.x), y = sy(d.z);
        if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
        if (d.icon) {
          pins.push({ x, y, icon: d.icon, color: d.color, label: d.label });
          continue;
        }
        g.fillStyle = d.color;
        g.beginPath();
        g.arc(x, y, (d.label ? Math.max(3, d.size) : Math.max(1.2, d.size * 0.5 * Math.min(1.8, Math.sqrt(rel)))) * dpr, 0, Math.PI * 2);
        g.fill();
        if (d.label) {
          g.strokeStyle = '#fff';
          g.lineWidth = 1.5 * dpr;
          g.stroke();
          labels.push({ x, y, text: d.label });
        }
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

    // ma maison, ma voiture : pastilles avec icône
    for (const p of pins) {
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.strokeStyle = p.color;
      g.lineWidth = 3 * dpr;
      g.beginPath();
      g.arc(p.x, p.y, 13 * dpr, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.font = `${Math.round(17 * dpr)}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#000';
      g.fillText(p.icon, p.x, p.y + dpr);
      if (p.label) {
        g.font = `700 ${Math.round(12 * dpr)}px 'Segoe UI', system-ui, sans-serif`;
        g.textBaseline = 'top';
        g.lineWidth = 3 * dpr;
        g.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        g.fillStyle = '#ffffff';
        g.strokeText(p.label, p.x, p.y + 15 * dpr);
        g.fillText(p.label, p.x, p.y + 15 * dpr);
      }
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
