import * as T from 'three';
import { KIT } from '../core/assets';
import { Ctx } from './context';
import { InstanceItem, chunkedInstances } from './kit';
import { L, Rect, inRect, roadRects } from './layout';

/**
 * Arbres : sous-bois dans les zones demandées, arbres épars dans le village et grande forêt autour de la carte.
 * Tout est instancié (un draw call par type d'arbre) ; seuls les arbres accessibles ont une collision.
 */
export function scatterTrees(ctx: Ctx) {
  const { rng, colliders } = ctx;
  const roads = roadRects(7);
  const large: T.Matrix4[] = [], small: T.Matrix4[] = [];
  const q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3(), s = new T.Vector3();

  const free = (x: number, z: number, margin = 3.2) => {
    const pt = { x, z };
    if (Math.hypot(x, z) < 44) return false;
    for (const r of roads) if (inRect(pt, r)) return false;
    for (const r of ctx.noTree) if (inRect(pt, r)) return false;
    if (ctx.water.some((fn) => fn(x, z))) return false;
    return !colliders.isBlocked(x, z, margin);
  };

  const place = (x: number, z: number, collide: boolean) => {
    const isLarge = rng.chance(0.65);
    const sc = rng.range(7.5, 12);
    q.setFromEuler(e.set(0, rng.range(0, Math.PI * 2), 0));
    (isLarge ? large : small).push(new T.Matrix4().compose(p.set(x, 0, z), q, s.set(sc * 0.62, sc, sc * 0.62)));
    if (collide) colliders.addCircle(x, z, 0.7, 40);
  };

  const fill = (zone: Rect, count: number) => {
    let placed = 0, tries = 0;
    while (placed < count && tries++ < count * 25) {
      const x = rng.range(zone.minX, zone.maxX), z = rng.range(zone.minZ, zone.maxZ);
      if (free(x, z)) {
        place(x, z, true);
        placed++;
      }
    }
  };

  // sous-bois
  for (const t of ctx.treeZones) fill(t.zone, t.count);
  // alignements (rues plantées)
  for (const t of ctx.treeSpots ?? []) place(t.x, t.z, true);
  // arbres épars dans tout le village (arrière-cours, bords de champs…)
  fill({ minX: -L.mapLimit, maxX: L.mapLimit, minZ: -L.mapLimit, maxZ: L.mapLimit }, 560);

  // grande forêt autour de la carte (pas de collision : inaccessible)
  const R0 = L.mapLimit + 6;
  for (let i = 0; i < 1900; i++) {
    const side = rng.int(0, 3);
    const t = rng.range(-1, 1) * (R0 + 90), depth = rng.range(R0, R0 + 90);
    const x = side === 0 ? depth : side === 1 ? -depth : t;
    const z = side === 2 ? depth : side === 3 ? -depth : t;
    place(x, z, false);
  }

  // matériaux propres aux arbres (l'atlas du kit est partagé) : ils changent de teinte avec les saisons
  const seasonal = (ctx.seasonal ??= { foliage: [] });
  const own = new Map<T.Material, T.MeshStandardMaterial>();
  for (const group of [ctx.assets.instanced(KIT('tree-large'), large), ctx.assets.instanced(KIT('tree-small'), small)]) {
    group.traverse((o) => {
      const m = o as T.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      let copy = own.get(m.material);
      if (!copy) {
        copy = (m.material as T.MeshStandardMaterial).clone();
        own.set(m.material, copy);
        seasonal.foliage.push(copy);
      }
      m.material = copy;
    });
    ctx.scene.add(group);
  }
}

/** Touffes d'herbe et fleurs sauvages : cassent l'uniformité du sol (instanciées par cases, masquées au loin). */
export function scatterGrassDetail(ctx: Ctx) {
  const { rng, colliders } = ctx;
  const roads = roadRects(1.5);
  const ok = (x: number, z: number) => {
    const pt = { x, z };
    if (Math.hypot(x, z) < 17) return false;
    for (const r of roads) if (inRect(pt, r)) return false;
    for (const r of ctx.pavedAreas) if (inRect(pt, r)) return false;
    if (ctx.water.some((fn) => fn(x, z))) return false;
    return !colliders.isBlocked(x, z, 0.2);
  };
  const q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3(), s = new T.Vector3();

  const tuftGeo = new T.ConeGeometry(0.09, 0.36, 4);
  tuftGeo.translate(0, 0.18, 0);
  const tuftItems: InstanceItem[] = [];
  for (let tries = 0; tuftItems.length < 26000 && tries < 120000; tries++) {
    const x = rng.range(-L.mapLimit, L.mapLimit), z = rng.range(-L.mapLimit, L.mapLimit);
    if (!ok(x, z)) continue;
    q.setFromEuler(e.set(0, rng.range(0, 6.28), 0));
    tuftItems.push({
      matrix: new T.Matrix4().compose(p.set(x, 0, z), q, s.set(rng.range(0.7, 1.5), rng.range(0.6, 1.6), rng.range(0.7, 1.5))),
      color: new T.Color().setHSL(rng.range(0.22, 0.3), rng.range(0.5, 0.7), rng.range(0.2, 0.34)),
    });
  }
  const tufts = chunkedInstances(tuftGeo, new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), tuftItems, 48);

  const petalGeo = new T.SphereGeometry(0.09, 6, 5);
  petalGeo.translate(0, 0.32, 0);
  const palette = [0xffffff, 0xffd23f, 0xff6b9a, 0xb48cff, 0xff8a3c, 0x6fb7ff];
  const flowerItems: InstanceItem[] = [];
  for (let tries = 0; flowerItems.length < 3200 && tries < 40000; tries++) {
    const x = rng.range(-L.mapLimit, L.mapLimit), z = rng.range(-L.mapLimit, L.mapLimit);
    if (!ok(x, z)) continue;
    for (let k = 0; k < 3; k++) {
      flowerItems.push({ matrix: new T.Matrix4().makeTranslation(x + rng.range(-0.8, 0.8), 0, z + rng.range(-0.8, 0.8)), color: new T.Color(rng.pick(palette)) });
    }
  }
  const flowers = chunkedInstances(petalGeo, new T.MeshStandardMaterial({ roughness: 0.7 }), flowerItems, 48);
  ctx.scene.add(tufts.group, flowers.group);

  // les détails au sol ne sont visibles qu'à moins de ~140 m
  let acc = 1;
  ctx.updaters.push((dt) => {
    acc += dt;
    if (acc < 0.4) return;
    acc = 0;
    tufts.update(ctx.camera.position, 140);
    flowers.update(ctx.camera.position, 110);
  });
}
