import * as T from 'three';
import { nameColor } from '../world/remote-players';
import type { RemotePlayers } from '../world/remote-players';
import type { Ctx } from '../world/context';

/** En dessous de cette distance (m), un joueur hors de l'écran n'a pas de flèche (il est juste à côté de vous). */
const MIN_DIST = 10;

/**
 * Flèches de repérage : un vrai joueur qui n'est pas à l'écran (derrière vous, de côté, au loin) est signalé par une
 * flèche collée au bord de l'écran, avec son pseudo et sa distance. Les habitants du village n'en ont jamais :
 * c'est ce qui permet de retrouver des joueurs dans le village.
 */
export class PlayerMarkers {
  private root = document.createElement('div');
  private items = new Map<number, { el: HTMLElement; arrow: HTMLElement; label: HTMLElement; text: string; w: number }>();
  private tmp = new T.Vector3();

  constructor(
    private ctx: Ctx,
    private remote: RemotePlayers,
  ) {
    this.root.className = 'rv-markers';
    document.querySelector('.hud')?.append(this.root);
    ctx.updaters.push(() => this.update());
  }

  private item(id: number, name: string, friend: boolean) {
    let it = this.items.get(id);
    if (!it) {
      const el = document.createElement('div');
      el.className = 'rv-marker';
      const arrow = document.createElement('span');
      arrow.className = 'rv-marker-arrow';
      arrow.textContent = '▶';
      const label = document.createElement('span');
      label.className = 'rv-marker-label';
      el.append(arrow, label);
      this.root.append(el);
      it = { el, arrow, label, text: '', w: 140 };
      this.items.set(id, it);
    }
    const color = friend ? '#ffd23f' : nameColor(name);
    it.el.style.setProperty('--c', color);
    return it;
  }

  private update() {
    const hud = this.ctx.hud;
    const cam = this.ctx.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const touch = document.body.classList.contains('touch');
    // marges : barre d'état en haut, chat et commandes en bas
    const mt = touch ? 54 : 70;
    const mb = touch ? 96 : 130;
    const seen = new Set<number>();
    const present = new Set<number>();
    if (!hud.uiHidden) {
      cam.updateMatrixWorld();
      for (const p of this.remote.markerTargets()) {
        present.add(p.id);
        const v = this.tmp.set(p.x, p.y, p.z);
        const dist = Math.hypot(v.x - cam.position.x, v.y - cam.position.y, v.z - cam.position.z);
        if (dist < MIN_DIST) continue;
        const c = v.clone().applyMatrix4(cam.matrixWorldInverse); // repère de la caméra : −z devant
        const front = c.z < 0;
        const ndc = v.clone().project(cam);
        if (front && Math.abs(ndc.x) < 0.94 && ndc.y > -0.9 && ndc.y < 0.92) continue; // visible à l'écran : son étiquette suffit
        const it = this.item(p.id, p.name, p.friend);
        seen.add(p.id);
        // direction à l'écran (y vers le bas) ; derrière vous, la flèche se place sur le bord du côté où tourner
        // (la droite si le joueur est pile derrière), plutôt qu'en haut ou en bas où elle ne dirait rien
        let dx = c.x,
          dy = -c.y;
        if (!front) {
          dx = c.x >= 0 ? 1 : -1;
          dy = 0;
        }
        if (Math.hypot(dx, dy) < 1e-3) dx = 1;
        const len = Math.hypot(dx, dy);
        dx /= len;
        dy /= len;
        const cx = w / 2;
        const cy = (mt + (h - mb)) / 2;
        // la pastille est centrée sur son point : on garde sa demi-largeur à l'intérieur de l'écran
        const halfW = w / 2 - 8 - it.w / 2;
        const halfH = (h - mb - mt) / 2;
        const t = Math.min(halfW / Math.max(Math.abs(dx), 1e-6), halfH / Math.max(Math.abs(dy), 1e-6));
        it.el.style.transform = `translate(${(cx + dx * t).toFixed(1)}px, ${(cy + dy * t).toFixed(1)}px)`;
        it.arrow.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
        const text = `${p.name} · ${Math.round(dist / 5) * 5} m`;
        if (text !== it.text) {
          it.text = text;
          it.label.textContent = text;
          it.el.style.display = '';
          it.w = it.el.offsetWidth || it.w;
        }
        it.el.style.display = '';
      }
    }
    for (const [id, it] of this.items) {
      if (!present.has(id)) {
        // joueur parti : on retire le repère
        it.el.remove();
        this.items.delete(id);
      } else if (!seen.has(id)) it.el.style.display = 'none'; // à l'écran ou tout près : pas de flèche
    }
  }
}
