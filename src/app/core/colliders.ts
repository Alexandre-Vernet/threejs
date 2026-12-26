import * as T from 'three';

export interface BoxCollider {
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** Hauteur du sommet : on peut passer par-dessus si les pieds sont plus hauts. */
  top: number;
  enabled?: boolean;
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
export class Colliders {
  boxes: BoxCollider[] = [];
  circles: CircleCollider[] = [];

  addBox(minX: number, maxX: number, minZ: number, maxZ: number, top = 50): BoxCollider {
    const b = { minX, maxX, minZ, maxZ, top };
    this.boxes.push(b);
    return b;
  }

  addCircle(x: number, z: number, r: number, top = 50): CircleCollider {
    const c = { x, z, r, top };
    this.circles.push(c);
    return c;
  }

  /** Ajoute une boîte depuis l'emprise monde d'un objet 3D (valable pour les rotations multiples de 90°). */
  addObject(obj: T.Object3D, shrink = 0, top?: number): BoxCollider {
    obj.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(obj);
    return this.addBox(box.min.x + shrink, box.max.x - shrink, box.min.z + shrink, box.max.z - shrink, top ?? box.max.y);
  }

  /** Repousse le point `p` hors de tous les colliders ; renvoie true s'il y a eu contact. */
  resolve(p: Point2, radius: number, feetY = 0): boolean {
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      for (const b of this.boxes) {
        if (b.enabled === false || feetY >= b.top) continue;
        const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
        let dx = p.x - cx;
        let dz = p.z - cz;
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
      }
      for (const c of this.circles) {
        if (c.enabled === false || feetY >= c.top) continue;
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
    return hit;
  }

  /** Test sans modification : un cercle posé en (x, z) touche-t-il un obstacle ? */
  isBlocked(x: number, z: number, radius: number): boolean {
    const p = { x, z };
    return this.resolve(p, radius, 0);
  }
}
