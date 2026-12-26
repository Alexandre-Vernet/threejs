import * as T from 'three';
import { clamp } from '../core/rng';

/** Points de contrôle du circuit (x, z) — le sens de course est celui de la liste (ligne droite des stands vers l'est). */
const CONTROL: [number, number][] = [
  [135, -88], [155, -87], [180, -86], [205, -86], [222, -98], [226, -118], [210, -136], [190, -142],
  [196, -162], [220, -182], [208, -210], [170, -218], [142, -202], [150, -176], [132, -152], [126, -118],
];

const N = 600;

/**
 * Géométrie du circuit : spline fermée rééchantillonnée à pas constant.
 * `heading` suit la convention du reste du jeu : avant = (sin h, cos h).
 */
export class Track {
  readonly width = 12;
  readonly xs = new Float32Array(N);
  readonly zs = new Float32Array(N);
  readonly hs = new Float32Array(N);
  /** courbure signée (>0 : tourne à gauche) */
  readonly kappa = new Float32Array(N);
  /** vitesse maximale en courbe (m/s) pour les pilotes IA */
  readonly vlim = new Float32Array(N);
  readonly length: number;
  readonly ds: number;
  /** indice de la ligne de départ / arrivée */
  readonly startIdx: number;

  constructor() {
    const curve = new T.CatmullRomCurve3(CONTROL.map(([x, z]) => new T.Vector3(x, 0, z)), true, 'centripetal');
    this.length = curve.getLength();
    const pts = curve.getSpacedPoints(N);
    this.ds = this.length / N;
    for (let i = 0; i < N; i++) {
      this.xs[i] = pts[i].x;
      this.zs[i] = pts[i].z;
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      this.hs[i] = Math.atan2(this.xs[b] - this.xs[a], this.zs[b] - this.zs[a]);
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 3 + N) % N, b = (i + 3) % N;
      let dh = this.hs[b] - this.hs[a];
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      this.kappa[i] = dh / (6 * this.ds);
      this.vlim[i] = clamp(Math.sqrt(9.5 / Math.max(Math.abs(this.kappa[i]), 1e-4)), 9, 60);
    }
    // le freinage se prépare en amont (deux passes pour fermer la boucle)
    for (let pass = 0; pass < 2; pass++) {
      for (let k = N * 2; k >= 0; k--) {
        const i = k % N, nx = (i + 1) % N;
        this.vlim[i] = Math.min(this.vlim[i], Math.sqrt(this.vlim[nx] ** 2 + 2 * 8 * this.ds));
      }
    }
    // ligne de départ : sur la première ligne droite, vers x = 180
    let best = 0, bd = 1e9;
    for (let i = 0; i < N; i++) {
      const d = Math.abs(this.xs[i] - 180) + (this.zs[i] > -95 ? 0 : 1000);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    this.startIdx = best;
  }

  get n() {
    return N;
  }

  /** Position (x, z) et cap à l'abscisse curviligne `s` (m), avec un décalage latéral (positif = à droite). */
  at(s: number, lateral = 0) {
    const f = (((s / this.ds) % N) + N) % N;
    const i = Math.floor(f), j = (i + 1) % N, t = f - i;
    const x = this.xs[i] + (this.xs[j] - this.xs[i]) * t;
    const z = this.zs[i] + (this.zs[j] - this.zs[i]) * t;
    let dh = this.hs[j] - this.hs[i];
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const h = this.hs[i] + dh * t;
    // normale à droite : (-fz, fx) avec f = (sin h, cos h)
    return { x: x - Math.cos(h) * lateral, z: z + Math.sin(h) * lateral, h, i };
  }

  /** Comme `at`, mais `s` est mesuré depuis la ligne de départ. */
  atStart(s: number, lateral = 0) {
    return this.at(this.startIdx * this.ds + s, lateral);
  }

  vlimAt(s: number) {
    return this.vlim[Math.floor((((s / this.ds) % N) + N) % N)];
  }

  /** Point le plus proche de (x, z) ; `hint` + `window` limitent la recherche (anti-raccourcis). */
  nearest(x: number, z: number, hint = -1, window = N) {
    let best = -1, bd = Infinity;
    const count = hint < 0 ? N : Math.min(N, window * 2 + 1);
    for (let k = 0; k < count; k++) {
      const i = hint < 0 ? k : (hint - window + k + N * 4) % N;
      const d = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return { i: best, dist: Math.sqrt(bd) };
  }

  /** Abscisse curviligne (m) de l'indice `i` mesurée depuis la ligne de départ, dans [0, length[ */
  sOfIndex(i: number) {
    return ((((i - this.startIdx) % N) + N) % N) * this.ds;
  }
}
