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
/**
 * Sols construits posés sur le terrain (dalle d'un garage, terrasse, quai, plancher…) : aucune touffe d'herbe ne doit
 * les traverser. Relevés une fois dans la scène (avant la fusion de la géométrie statique), rangés par cases de 8 m ;
 * le test se fait dans le repère de l'objet (un sol tourné n'efface pas l'herbe autour de lui).
 */
function builtFloors(ctx: Ctx) {
  const CELL = 8;
  const cells = new Map<string, { inv: T.Matrix4; box: T.Box3 }[]>();
  const world = new T.Box3();
  ctx.scene.updateMatrixWorld(true);
  ctx.scene.traverse((o) => {
    const m = o as T.Mesh;
    if (!m.isMesh || (m as unknown as T.InstancedMesh).isInstancedMesh) return;
    const geo = m.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    world.copy(geo.boundingBox!).applyMatrix4(m.matrixWorld);
    const sx = world.max.x - world.min.x, sz = world.max.z - world.min.z;
    if (world.max.y - world.min.y > 0.5 || world.max.y < 0.005 || world.max.y > 0.45) return;
    if (sx * sz < 0.8 || sx * sz > 3000) return;
    // marge de 15 cm : une touffe est un cône de 18 cm de large
    const item = { inv: m.matrixWorld.clone().invert(), box: geo.boundingBox!.clone().expandByScalar(0.15) };
    for (let cx = Math.floor(world.min.x / CELL); cx <= Math.floor(world.max.x / CELL); cx++)
      for (let cz = Math.floor(world.min.z / CELL); cz <= Math.floor(world.max.z / CELL); cz++) {
        const k = `${cx},${cz}`;
        (cells.get(k) ?? cells.set(k, []).get(k)!).push(item);
      }
  });
  const v = new T.Vector3();
  return (x: number, z: number) => {
    const list = cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    if (!list) return false;
    // la touffe (0 à 36 cm de haut) traverse-t-elle le sol ? quelques points de sa hauteur, dans le repère du sol
    for (const f of list) for (const y of [0, 0.12, 0.24, 0.36]) if (f.box.containsPoint(v.set(x, y, z).applyMatrix4(f.inv))) return true;
    return false;
  };
}

export function scatterGrassDetail(ctx: Ctx) {
  const { rng, colliders } = ctx;
  const roads = roadRects(1.5);
  const onFloor = builtFloors(ctx);
  const ok = (x: number, z: number) => {
    const pt = { x, z };
    if (Math.hypot(x, z) < 17) return false;
    for (const r of roads) if (inRect(pt, r)) return false;
    for (const r of ctx.pavedAreas) if (inRect(pt, r)) return false;
    for (const r of ctx.roofs) if (inRect(pt, r)) return false;
    if (onFloor(x, z)) return false;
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
