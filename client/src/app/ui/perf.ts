import type * as T from 'three';

export interface PerfStats {
  /** images par seconde (moyenne sur la dernière demi-seconde) */
  fps: number;
  /** pire durée d'image sur la période (ms) */
  worstMs: number;
  /** appels de dessin et triangles de la dernière image */
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  /** résolution de rendu (pixel ratio de la résolution adaptative) */
  pixelRatio: number;
}

/**
 * Compteur de performance affiché avec `?debug` (et lu par les tests dans le navigateur via `__village.perf`) :
 * images par seconde, pire image, appels de dessin, triangles, mémoire GPU et résolution.
 */
export class PerfMeter {
  readonly el = document.createElement('div');
  stats: PerfStats = { fps: 0, worstMs: 0, calls: 0, triangles: 0, geometries: 0, textures: 0, pixelRatio: 1 };
  private frames = 0;
  private acc = 0;
  private worst = 0;

  constructor(private renderer: T.WebGLRenderer) {
    this.el.className = 'perf-meter';
    document.body.append(this.el);
  }

  /** À appeler après chaque rendu, avec la durée réelle de l'image (ms, non bornée). */
  tick(frameMs: number) {
    this.frames++;
    this.acc += frameMs;
    this.worst = Math.max(this.worst, frameMs);
    if (this.acc < 500) return;
    const info = this.renderer.info;
    this.stats = {
      fps: Math.round((this.frames * 1000) / this.acc),
      worstMs: Math.round(this.worst),
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      pixelRatio: Math.round(this.renderer.getPixelRatio() * 100) / 100,
    };
    this.frames = 0;
    this.acc = 0;
    this.worst = 0;
    const s = this.stats;
    this.el.textContent = `${s.fps} i/s · pire ${s.worstMs} ms · ${s.calls} dessins · ${(s.triangles / 1000).toFixed(0)} k tri · ${s.geometries} géo · ${s.textures} tex · ×${s.pixelRatio}`;
  }
}
