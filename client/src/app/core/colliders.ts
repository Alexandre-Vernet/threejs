import * as T from 'three';

export interface BoxCollider {
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** Hauteur du sommet : on peut passer par-dessus si les pieds sont plus hauts. */
  top: number;
  /** Hauteur de la base pour un obstacle en l'air (garde-corps d'un toit-terrasse) : on passe dessous si la tête est plus basse. */
  bottom?: number;
  enabled?: boolean;
  /** collider qui se déplace (voiture du joueur) : toujours testé, hors de la grille */
  dynamic?: boolean;
}

export interface CircleCollider {
  x: number; z: number; r: number; top: number;
  enabled?: boolean;
}

export interface Point2 { x: number; z: number }

/**
 * Collisions 2D (plan XZ) cercle contre boîtes / cercles.
 * Remplace l'ancien code de collision commenté et inopérant de `animate()` (la position « précédente » n'était jamais restaurée).
 */
const CELL = 8;
/** taille du corps qui se déplace : sous un obstacle dont la base est plus haute, on passe librement */
const BODY_HEIGHT = 1.8;
const key = (ix: number, iz: number) => (ix + 2048) * 4096 + (iz + 2048);

export class Colliders {
  boxes: BoxCollider[] = [];
  circles: CircleCollider[] = [];
  /**
   * Grille spatiale (cases de 8 m) : une requête ne teste que les obstacles voisins au lieu de
   * parcourir les milliers de boîtes de la carte (habitants, voitures, joueur à chaque frame).
   */
  private grid = new Map<number, (BoxCollider | CircleCollider)[]>();
  private dynamicBoxes: BoxCollider[] = [];
  private stamp = 0;
  private seen = new WeakMap<object, number>();

  addBox(minX: number, maxX: number, minZ: number, maxZ: number, top = 50, bottom?: number): BoxCollider {
    const b: BoxCollider = { minX, maxX, minZ, maxZ, top };
    if (bottom !== undefined) b.bottom = bottom;
    this.boxes.push(b);
    this.insert(b, minX, maxX, minZ, maxZ);
    return b;
  }

  /** Boîte mobile (mise à jour à chaque frame par son propriétaire). */
  addDynamicBox(minX = 0, maxX = 0, minZ = 0, maxZ = 0, top = 50): BoxCollider {
    const b: BoxCollider = { minX, maxX, minZ, maxZ, top, dynamic: true };
    this.boxes.push(b);
    this.dynamicBoxes.push(b);
    return b;
  }

  addCircle(x: number, z: number, r: number, top = 50): CircleCollider {
    const c = { x, z, r, top };
    this.circles.push(c);
    this.insert(c, x - r, x + r, z - r, z + r);
    return c;
  }

  private insert(item: BoxCollider | CircleCollider, minX: number, maxX: number, minZ: number, maxZ: number) {
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz);
        const list = this.grid.get(k);
        if (list) list.push(item);
        else this.grid.set(k, [item]);
      }
    }
  }

  /** Obstacles proches d'un cercle (sans doublons). */
  private near(p: Point2, radius: number, out: (BoxCollider | CircleCollider)[]) {
    out.length = 0;
    const s = ++this.stamp;
    const x0 = Math.floor((p.x - radius) / CELL), x1 = Math.floor((p.x + radius) / CELL);
    const z0 = Math.floor((p.z - radius) / CELL), z1 = Math.floor((p.z + radius) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = this.grid.get(key(ix, iz));
        if (!list) continue;
        for (const it of list) {
          if (this.seen.get(it) === s) continue;
          this.seen.set(it, s);
          out.push(it);
        }
      }
    }
    for (const b of this.dynamicBoxes) out.push(b);
    return out;
  }

  private scratch: (BoxCollider | CircleCollider)[] = [];

  /** Ajoute une boîte depuis l'emprise monde d'un objet 3D (valable pour les rotations multiples de 90°). */
  addObject(obj: T.Object3D, shrink = 0, top?: number): BoxCollider {
    obj.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(obj);
    return this.addBox(box.min.x + shrink, box.max.x - shrink, box.min.z + shrink, box.max.z - shrink, top ?? box.max.y);
  }

  /** Repousse le point `p` hors de tous les colliders ; renvoie true s'il y a eu contact. */
  resolve(p: Point2, radius: number, feetY = 0): boolean {
    let hit = false;
    // les obstacles voisins sont cherchés une fois (avec une marge pour la 2e passe)
    const items = this.near(p, radius + 1, this.scratch);
    for (let iter = 0; iter < 2; iter++) {
      for (const it of items) {
        if (it.enabled === false || feetY >= it.top) continue;
        if ('minX' in it) {
          if (it.bottom !== undefined && feetY + BODY_HEIGHT <= it.bottom) continue;
          const b = it;
          const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
          const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
          const dx = p.x - cx;
          const dz = p.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= radius * radius) continue;
          hit = true;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            p.x = cx + (dx / d) * radius;
            p.z = cz + (dz / d) * radius;
          } else {
            // centre à l'intérieur : on sort par le bord le plus proche
            const left = p.x - b.minX, right = b.maxX - p.x, up = p.z - b.minZ, down = b.maxZ - p.z;
            const m = Math.min(left, right, up, down);
            if (m === left) p.x = b.minX - radius;
            else if (m === right) p.x = b.maxX + radius;
            else if (m === up) p.z = b.minZ - radius;
            else p.z = b.maxZ + radius;
          }
        } else {
          const c = it;
          const dx = p.x - c.x;
          const dz = p.z - c.z;
          const min = radius + c.r;
          const d2 = dx * dx + dz * dz;
          if (d2 >= min * min) continue;
          hit = true;
          const d = Math.sqrt(d2) || 1e-4;
          p.x = c.x + (dx / d) * min;
          p.z = c.z + (dz / d) * min;
        }
      }
    }
    return hit;
  }

  /** Test sans modification : un cercle posé en (x, z) touche-t-il un obstacle ? */
  isBlocked(x: number, z: number, radius: number): boolean {
    const p = { x, z };
    return this.resolve(p, radius, 0);
  }
}
