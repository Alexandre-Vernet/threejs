import * as T from 'three';
import { DISTRICT_PLOTS, HOME_KINDS, VILLAGE_PLOTS, type HomeKind } from '@rivecourt/shared';
import { headingY } from '../core/rng';
import { Ctx } from './context';
import { ROOM_LOOK } from './homes';
import { box, brickTexture, cyl, gableRoof, mat, signTexture, sphere } from './kit';
import { PERIMETER, POIS, Rect } from './layout';
import { Lot, NEON } from './lot';
import { addBench, addBush } from './props';

/**
 * Quartier résidentiel des Tilleuls (sud-ouest, entre la voie ferrée et les champs) : maisons, immeubles
 * d'appartements, lofts, villas avec piscine et un château. Chaque logement est habitable gratuitement avec le
 * système des maisons (pancarte verte devant la porte, un seul logement par joueur, déménagement possible).
 *
 * Plan (en mètres, x = est, z = sud) :
 *  - Allée des Tilleuls, est-ouest (z ≈ 230), depuis l'avenue sud jusqu'à x = -340 ;
 *  - Avenue du Château, nord-sud (x = -150), de l'allée jusqu'à la cour d'honneur et au château (z ≈ 340-375).
 */

/** Centre de l'allée (est-ouest) et de l'avenue du château (nord-sud). */
export const TILLEULS = {
  /** l'allée va de l'avenue sud jusqu'au boulevard périphérique (à l'ouest) : pas de cul-de-sac */
  allee: { z: 230.5, x0: -(PERIMETER.c - PERIMETER.half), x1: -8.5 },
  avenue: { x: -150, z0: 234, z1: 330 },
  cour: { x: -150, z: 340, r: 13 },
  /** zone de tout le quartier (POI, tests) */
  zone: { minX: -342, maxX: -8.5, minZ: 222, maxZ: 396 } as Rect,
};

const ROAD_HALF = 3.5;
const WALK = 2.5;

/** Pièce d'un logement libre (visitable avant d'emménager). */
function vacantRoom(ctx: Ctx, kind: HomeKind) {
  const key = `vacant:${kind}`;
  if (ctx.interiors!.has(key)) return key;
  const def = HOME_KINDS[kind];
  ctx.interiors!.register({
    key, title: `${def.name} libre`, icon: def.icon, w: def.w, d: def.d, ...ROOM_LOOK[kind],
    build: (k) => {
      k.label(`${def.name.toUpperCase()} À PRENDRE`, '#1b7a45', '#ffffff', 3.4, 0.7, 0, 2.5, -k.d / 2 + 0.06);
      k.label('Gratuit : pancarte verte devant la porte', '#f4efe4', '#2b2b2b', 4.4, 0.45, 0, 1.7, -k.d / 2 + 0.06);
      k.box(1.6, 0.03, 0.8, 0x44302a, 0, 0.02, k.d / 2 - 0.5, k.g, false);
    },
  });
  return key;
}

export function buildResidential(ctx: Ctx) {
  const { scene } = ctx;
  const out = (t: { x: number; z: number }) => new T.Vector3(t.x, 0, t.z);

  // ---------- attribution des parcelles (dans l'ordre de DISTRICT_PLOTS) ----------
  const used = new Set<number>();
  const nextPlot = (kind: HomeKind) => {
    const i = DISTRICT_PLOTS.findIndex((k, j) => k === kind && !used.has(j));
    if (i < 0) throw new Error(`Plus de parcelle « ${kind} » dans le quartier`);
    used.add(i);
    return VILLAGE_PLOTS + i;
  };
  const addHomeDoor = (lot: Lot, kind: HomeKind, x: number, z: number, toRoad: { x: number; z: number }) =>
    ctx.interiors!.addDoor(vacantRoom(ctx, kind), lot.world(x, 0, z), out(toRoad), 3.2, nextPlot(kind));

  const lotAt = (x: number, z: number, toRoad: { x: number; z: number }, w: number) => {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = headingY(toRoad.x, toRoad.z);
    scene.add(g);
    g.updateMatrixWorld(true);
    return new Lot(ctx, g, w);
  };

  // ---------- voirie ----------
  const asphalt = new T.MeshStandardMaterial({ color: 0x55585e, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const walk = new T.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const stone = new T.MeshStandardMaterial({ color: 0xd9cdb3, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const pave = (r: Rect, material: T.Material, y: number, color: string) => {
    const m = new T.Mesh(new T.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ), material);
    m.rotation.x = -Math.PI / 2;
    m.position.set((r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2);
    m.receiveShadow = true;
    scene.add(m);
    ctx.pavedAreas.push(r);
    ctx.noTree.push({ minX: r.minX - 1.5, maxX: r.maxX + 1.5, minZ: r.minZ - 1.5, maxZ: r.maxZ + 1.5 });
    ctx.minimapStatics.push((c) => {
      c.fillStyle = color;
      c.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    });
  };
  const A = TILLEULS.allee, V = TILLEULS.avenue, C = TILLEULS.cour;
  // allée des Tilleuls : chaussée + trottoirs (le trottoir sud s'interrompt au carrefour)
  pave({ minX: A.x0, maxX: A.x1, minZ: A.z - ROAD_HALF, maxZ: A.z + ROAD_HALF }, asphalt, 0.03, '#6b6e74');
  pave({ minX: A.x0, maxX: A.x1, minZ: A.z - ROAD_HALF - WALK, maxZ: A.z - ROAD_HALF }, walk, 0.05, '#cfc6b4');
  pave({ minX: A.x0, maxX: V.x - ROAD_HALF - WALK, minZ: A.z + ROAD_HALF, maxZ: A.z + ROAD_HALF + WALK }, walk, 0.05, '#cfc6b4');
  pave({ minX: V.x + ROAD_HALF + WALK, maxX: A.x1, minZ: A.z + ROAD_HALF, maxZ: A.z + ROAD_HALF + WALK }, walk, 0.05, '#cfc6b4');
  // avenue du Château
  pave({ minX: V.x - ROAD_HALF, maxX: V.x + ROAD_HALF, minZ: V.z0, maxZ: V.z1 }, asphalt, 0.03, '#6b6e74');
  for (const sx of [-1, 1])
    pave({ minX: V.x + sx * ROAD_HALF + (sx < 0 ? -WALK : 0), maxX: V.x + sx * ROAD_HALF + (sx > 0 ? WALK : 0), minZ: A.z + ROAD_HALF + WALK, maxZ: V.z1 }, walk, 0.05, '#cfc6b4');
  // cour d'honneur pavée (disque) devant le château
  const cour = new T.Mesh(new T.CircleGeometry(C.r, 40), stone);
  cour.rotation.x = -Math.PI / 2;
  cour.position.set(C.x, 0.06, C.z);
  cour.receiveShadow = true;
  scene.add(cour);
  ctx.pavedAreas.push({ minX: C.x - C.r, maxX: C.x + C.r, minZ: C.z - C.r, maxZ: C.z + C.r });
  ctx.noTree.push({ minX: C.x - C.r - 2, maxX: C.x + C.r + 2, minZ: C.z - C.r - 2, maxZ: C.z + C.r + 2 });
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#d9cdb3';
    c.beginPath();
    c.arc(C.x, C.z, C.r, 0, Math.PI * 2);
    c.fill();
  });

  // haie le long de la voie ferrée (côté nord de l'allée)
  const hedge = mat(0x3e7d3a);
  const hz = A.z - ROAD_HALF - WALK - 1.2;
  scene.add(box(A.x1 - 16 - A.x0, 1.2, 1.2, hedge, (A.x0 + A.x1 - 16) / 2, 0.6, hz));
  ctx.colliders.addBox(A.x0, A.x1 - 16, hz - 0.6, hz + 0.6, 1.2);

  // arche d'entrée au-dessus de l'allée
  {
    const g = new T.Group();
    const pillar = mat(0xe9e2d0);
    for (const sx of [-1, 1]) g.add(box(1.0, 7, 1.0, pillar, sx * 6.0, 3.5, 0), box(1.4, 0.5, 1.4, mat(0xcfc6b0), sx * 6.0, 7.2, 0));
    g.add(box(13.0, 1.5, 0.7, mat(0x5c8a3a), 0, 7.2, 0));
    const tex = signTexture('QUARTIER DES TILLEULS', '#5c8a3a', '#ffffff', 1024, 112);
    const m = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1 });
    NEON.push({ m, day: 0.1, night: 1 });
    for (const face of [1, -1]) {
      const s = new T.Mesh(new T.PlaneGeometry(11.6, 1.3), m);
      s.position.set(0, 7.2, face * 0.37);
      if (face < 0) s.rotation.y = Math.PI;
      g.add(s);
    }
    g.position.set(-22, 0, A.z);
    g.rotation.y = Math.PI / 2; // repère local : x = travers de l'allée
    scene.add(g);
    for (const sx of [-1, 1]) ctx.colliders.addCircle(-22, A.z - sx * 6.0, 0.8, 8);
  }

  // lampadaires (alternés de chaque côté)
  for (let k = 0, x = -30; x >= A.x0 + 4; x -= 22, k++) {
    if (k % 2 === 0) ctx.lamps.add(x, A.z - ROAD_HALF - 1, -Math.PI / 2);
    else if (Math.abs(x - V.x) > 8) ctx.lamps.add(x, A.z + ROAD_HALF + 1, Math.PI / 2);
  }
  for (let k = 0, z = A.z + 18; z <= V.z1; z += 24, k++) {
    if (k % 2 === 0) ctx.lamps.add(V.x - ROAD_HALF - 1, z, 0);
    else ctx.lamps.add(V.x + ROAD_HALF + 1, z, Math.PI);
  }

  // tilleuls alignés : derrière la haie de l'allée et dans les jardins de devant de l'avenue du Château
  const spots = (ctx.treeSpots ??= []);
  for (let x = -34; x >= A.x0 + 6; x -= 15) spots.push({ x, z: hz - 3.2 });
  // entre deux maisons (loin des portes et des boîtes aux lettres)
  for (const z of [242.5, 269, 295, 321.5]) for (const sx of [-1, 1]) spots.push({ x: V.x + sx * (ROAD_HALF + WALK + 1.6), z });

  const southLot = (x: number, w: number) => lotAt(x, A.z + ROAD_HALF + WALK, { x: 0, z: -1 }, w);

  // ---------- immeubles d'appartements (4 logements chacun) ----------
  const apartments = (lot: Lot, color: number, name: string) => {
    const W = 24, D = 12, z0 = -3, fh = 3.1, floors = 4, H = floors * fh + 0.8;
    lot.add(box(W, H, D, mat(color), 0, H / 2, z0 - D / 2));
    lot.add(box(W + 0.5, 0.5, D + 0.5, mat(0xf1f3f5), 0, H + 0.25, z0 - D / 2));
    lot.add(box(W + 0.1, 0.9, D + 0.1, mat(0x7c8189), 0, 0.45, z0 - D / 2));
    lot.solid(-W / 2, W / 2, z0 - D, z0, H + 0.5);
    lot.windows(8, floors - 1, -10.5, 3, fh + 1.7, fh, z0 + 0.03, 1, 1.4, 1.6);
    lot.windows(8, floors, -10.5, 3, 1.7, fh, z0 - D - 0.03, -1, 1.4, 1.6);
    lot.windows(3, 1, -6, 6, 1.7, 0, z0 + 0.03, 1, 1.4, 1.3);
    lot.sideWindows(3, floors, z0 - 9, 3, 1.7, fh, W / 2 + 0.03, 1);
    lot.sideWindows(3, floors, z0 - 9, 3, 1.7, fh, -W / 2 - 0.03, -1);
    const rail = mat(0x343a40, { metalness: 0.5 });
    for (let f = 1; f < floors; f++)
      for (const bx of [-9, -3, 3, 9]) lot.add(box(2.8, 0.15, 1.0, mat(0xf8f9fa), bx, f * fh + 0.95, z0 + 0.5), box(2.8, 0.8, 0.05, rail, bx, f * fh + 1.4, z0 + 1.0, false));
    for (const dx of [-9, -3, 3, 9]) {
      lot.add(box(1.4, 2.3, 0.1, mat(0x6f4518), dx, 1.15, z0 + 0.05, false), box(2.0, 0.12, 1.0, mat(0x495057), dx, 2.5, z0 + 0.5, false));
      addHomeDoor(lot, 'appartement', dx, z0 + 0.9, { x: 0, z: -1 });
    }
    lot.sign(name, '#1d3557', '#ffffff', 9, 0.9, 0, H - 0.9, z0 + 0.06, 0, 0.8);
    lot.noTree(-W / 2 - 1, W / 2 + 1, z0 - D - 1, 0);
    lot.map(`#${new T.Color(color).getHexString()}`, -W / 2, W / 2, z0 - D, z0);
    for (const bx of [-11.2, 11.2]) {
      const p = lot.world(bx, 0, z0 + 1.2);
      addBush(ctx, p.x, p.z, 0.7);
    }
  };

  // ---------- lofts (ancienne fabrique en brique, 3 logements) ----------
  const brickTex = brickTexture('#9c4a33');
  brickTex.repeat.set(5, 2);
  const brick = new T.MeshStandardMaterial({ map: brickTex, roughness: 0.9 });
  const lofts = (lot: Lot) => {
    const W = 26, D = 13, z0 = -3, H = 9;
    lot.add(box(W, H, D, brick, 0, H / 2, z0 - D / 2));
    lot.add(box(W + 0.4, 0.4, D + 0.4, mat(0x3d3d3d), 0, H + 0.2, z0 - D / 2));
    // toit en sheds (dents de scie) avec verrières
    for (let i = 0; i < 4; i++) {
      const roof = gableRoof(W / 4 - 0.2, D - 1, 2.2, mat(0x5f6368, { metalness: 0.4 }), 0);
      roof.rotation.y = Math.PI / 2;
      roof.position.set(-W / 2 + W / 8 + (i * W) / 4, H + 0.4, z0 - D / 2);
      lot.add(roof);
    }
    lot.add(cyl(0.6, 0.8, 7, brick, 9, H + 3.5, z0 - D + 2, 10));
    lot.solid(-W / 2, W / 2, z0 - D, z0, H + 2.5);
    // grandes fenêtres d'atelier
    lot.windows(2, 1, -4, 8, 1.9, 0, z0 + 0.03, 1, 2.6, 2.4);
    lot.windows(6, 1, -10.8, 4.32, 6.0, 0, z0 + 0.03, 1, 2.8, 3.0);
    lot.windows(6, 2, -10.8, 4.32, 2.2, 3.8, z0 - D - 0.03, -1, 2.8, 2.8);
    lot.sideWindows(3, 2, z0 - 10, 3.6, 2.2, 3.8, W / 2 + 0.03, 1);
    lot.sideWindows(3, 2, z0 - 10, 3.6, 2.2, 3.8, -W / 2 - 0.03, -1);
    for (const dx of [-8, 0, 8]) {
      lot.add(box(1.8, 2.6, 0.1, mat(0x263238, { metalness: 0.4 }), dx, 1.3, z0 + 0.05, false));
      addHomeDoor(lot, 'loft', dx, z0 + 0.9, { x: 0, z: -1 });
    }
    lot.sign('LES ATELIERS · LOFTS', '#263238', '#ffcc66', 10, 1.0, 0, H - 1.6, z0 + 0.06, 0, 1);
    lot.noTree(-W / 2 - 1, W / 2 + 1, z0 - D - 1, 0);
    lot.map('#9c4a33', -W / 2, W / 2, z0 - D, z0);
  };

  // ---------- villas (piscine dans le jardin) ----------
  const water = new T.MeshStandardMaterial({ color: 0x3fa7d6, roughness: 0.1, metalness: 0.2, emissive: 0x0b3a55, emissiveIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const villa = (lot: Lot, accent: number) => {
    const z0 = -4, W = 16, D = 11, H = 3.8;
    const white = mat(0xf7f5ef), wood = mat(accent);
    lot.add(box(W, H, D, white, 0, H / 2, z0 - D / 2));
    lot.add(box(W + 1.2, 0.3, D + 1.2, mat(0x3b3b3b), 0, H + 0.15, z0 - D / 2));
    lot.add(box(10, 3.2, 8, white, -2.5, H + 1.9, z0 - 6.5));
    lot.add(box(10.8, 0.3, 8.8, mat(0x3b3b3b), -2.5, H + 3.65, z0 - 6.5));
    lot.add(box(4, 3.2, 0.2, wood, -5, H + 1.9, z0 - 2.4)); // bardage bois
    lot.add(box(3.2, H - 0.2, 0.2, wood, -5.4, H / 2, z0 + 0.05));
    lot.solid(-W / 2, W / 2, z0 - D, z0, H + 4);
    lot.windows(2, 1, 3.2, 3.2, 1.7, 0, z0 + 0.03, 1, 2.8, 2.6);
    lot.windows(2, 1, -2.2, 3.4, H + 1.9, 0, z0 - 2.47, 1, 2.6, 1.8);
    lot.windows(4, 1, -5.4, 3.6, 1.7, 0, z0 - D - 0.03, -1, 2.8, 2.6);
    lot.sideWindows(2, 1, z0 - 8, 4, 1.7, 0, W / 2 + 0.03, 1);
    lot.add(box(1.4, 2.5, 0.1, mat(0x2b2f38), 0.4, 1.25, z0 + 0.05, false), box(3.0, 0.12, 1.6, mat(0x3b3b3b), 0.4, 2.7, z0 + 0.8, false));
    addHomeDoor(lot, 'villa', 0.4, z0 + 0.9, { x: 0, z: -1 });
    // allée, piscine, plage
    lot.add(box(1.6, 0.04, 3.6, mat(0xbfb6a3), 0.4, 0.04, z0 + 1.9, false));
    const pz0 = z0 - D - 3, pz1 = pz0 - 8;
    lot.add(box(13, 0.06, 10, mat(0xe6dccb), 0, 0.04, (pz0 + pz1) / 2, false));
    const pool = new T.Mesh(new T.PlaneGeometry(11, 7), water);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.08, (pz0 + pz1) / 2);
    lot.add(pool);
    const pr = lot.rect(-5.5, 5.5, pz1 + 0.5, pz0 - 0.5);
    ctx.water.push((x, z) => x > pr.minX && x < pr.maxX && z > pr.minZ && z < pr.maxZ);
    for (const sx of [-2.5, 2.5]) lot.add(box(0.7, 0.1, 1.9, mat(0xffffff), sx, 0.3, pz0 + 1.6), box(0.75, 0.3, 1.9, mat(accent), sx, 0.15, pz0 + 1.6));
    // haies du jardin
    const hw = lot.w / 2 - 0.5, back = pz1 - 2.5;
    lot.add(box(0.8, 1.3, -back - 1, hedge, -hw, 0.65, (back - 1) / 2), box(0.8, 1.3, -back - 1, hedge, hw, 0.65, (back - 1) / 2));
    lot.add(box(lot.w - 1, 1.3, 0.8, hedge, 0, 0.65, back));
    lot.solid(-hw - 0.4, -hw + 0.4, back, -1, 1.3);
    lot.solid(hw - 0.4, hw + 0.4, back, -1, 1.3);
    lot.solid(-hw, hw, back - 0.4, back + 0.4, 1.3);
    for (const bx of [-4, 4.6]) {
      const p = lot.world(bx, 0, z0 + 1.4);
      addBush(ctx, p.x, p.z, 0.8, 0x4f9a4a);
    }
    ctx.treeZones.push({ zone: lot.rect(-hw + 2, -8.5, back + 2, z0 - 2), count: 2 });
    lot.noTree(-W / 2 - 1.5, W / 2 + 1.5, z0 - D - 1.5, 0);
    lot.noTree(-7, 7, pz1 - 1.5, pz0 + 1.5);
    lot.map('#f7f5ef', -W / 2, W / 2, z0 - D, z0);
    lot.map('#3fa7d6', -5.5, 5.5, pz1, pz0);
  };

  // ---------- maisons de l'avenue du Château ----------
  const WALLS = [0xf6e7cb, 0xe9c9a8, 0xdfe7ec, 0xf2d0c4, 0xd8e2c8, 0xf5f0e1];
  const ROOFS = [0xa4442b, 0x5b6470, 0x8b5a3c];
  const house = (lot: Lot, i: number, toRoad: { x: number; z: number }) => {
    const z0 = -3.5, W = 11, D = 8, H = 5.6;
    const wall = mat(WALLS[i % WALLS.length]!);
    lot.add(box(W, H, D, wall, 0, H / 2, z0 - D / 2));
    const roof = gableRoof(W, D, 3, mat(ROOFS[i % ROOFS.length]!), 0.5);
    roof.position.set(0, H, z0 - D / 2);
    lot.add(roof);
    lot.add(box(0.8, 2.2, 0.8, mat(0x8d6e63), i % 2 ? 3 : -3, H + 2, z0 - D / 2 - 1.5));
    lot.solid(-W / 2, W / 2, z0 - D, z0, H + 3);
    lot.windows(2, 2, -3.4, 6.8, 1.6, 2.6, z0 + 0.03, 1, 1.4, 1.3);
    lot.windows(3, 2, -3.4, 3.4, 1.6, 2.6, z0 - D - 0.03, -1, 1.4, 1.3);
    lot.add(box(1.3, 2.3, 0.1, mat([0x2f6fb0, 0x6a4326, 0x2b7a4b][i % 3]!), 0, 1.15, z0 + 0.05, false));
    lot.add(box(2.4, 0.14, 1.3, mat(0xf1f3f5), 0, 2.6, z0 + 0.65, false));
    for (const sx of [-1.05, 1.05]) lot.add(box(0.12, 2.6, 0.12, mat(0xf1f3f5), sx, 1.3, z0 + 1.2, false));
    addHomeDoor(lot, 'maison', 0, z0 + 0.9 + 0.6, toRoad);
    lot.add(box(1.4, 0.04, 2.4, mat(0xbfb6a3), 0, 0.04, z0 + 2.4, false));
    const hw = lot.w / 2 - 0.4;
    lot.add(box(0.6, 1.0, 20, hedge, -hw, 0.5, -10.5), box(0.6, 1.0, 20, hedge, hw, 0.5, -10.5));
    lot.solid(-hw - 0.3, -hw + 0.3, -20.5, -0.5, 1);
    lot.solid(hw - 0.3, hw + 0.3, -20.5, -0.5, 1);
    for (const bx of [-3.4, 3.4]) {
      const p = lot.world(bx, 0, z0 + 1.1);
      addBush(ctx, p.x, p.z, 0.6, 0x4f9a4a);
    }
    ctx.treeZones.push({ zone: lot.rect(-hw + 2, hw - 2, -20, -14), count: 1 });
    lot.noTree(-W / 2 - 1, W / 2 + 1, z0 - D - 1, 0);
    lot.map(`#${new T.Color(WALLS[i % WALLS.length]!).getHexString()}`, -W / 2, W / 2, z0 - D, z0);
  };

  // ---------- château ----------
  const chateau = (lot: Lot) => {
    const z0 = -2, W = 28, D = 14, H = 11;
    const pierre = mat(0xe8dcc4), ardoise = mat(0x4a5562), trim = mat(0xcfc2a4);
    lot.add(box(W, H, D, pierre, 0, H / 2, z0 - D / 2));
    lot.add(box(W + 0.4, 0.5, D + 0.4, trim, 0, H + 0.25, z0 - D / 2));
    const roof = gableRoof(W, D, 6, ardoise, 0.4);
    roof.position.set(0, H + 0.5, z0 - D / 2);
    lot.add(roof);
    for (const sx of [-1, 1])
      for (const tz of [z0, z0 - D]) {
        lot.add(cyl(2.8, 2.8, 15, pierre, sx * W / 2, 7.5, tz, 16), cyl(0.05, 3.3, 6, ardoise, sx * W / 2, 18, tz, 16));
        lot.solid(sx * W / 2 - 2.8, sx * W / 2 + 2.8, tz - 2.8, tz + 2.8, 15);
        if (tz === z0) lot.windows(1, 3, sx * W / 2, 0, 3, 4, tz + 2.83, 1, 1.0, 1.8);
      }
    // avant-corps central, fronton et drapeau
    lot.add(box(8, H + 2, 1.6, pierre, 0, (H + 2) / 2, z0 + 0.8));
    const fronton = gableRoof(1.6, 8, 2.4, trim, 0.2);
    fronton.rotation.y = Math.PI / 2;
    fronton.position.set(0, H + 2, z0 + 0.8);
    lot.add(fronton);
    lot.add(cyl(0.06, 0.06, 4, mat(0x2b2f38), 0, H + 6.4, z0 + 0.8, 6), box(1.6, 1.0, 0.05, mat(0x1d4e89), 0.85, H + 7.8, z0 + 0.8, false));
    lot.solid(-4, 4, z0, z0 + 1.6, H + 2);
    lot.solid(-W / 2, W / 2, z0 - D, z0, H + 6);
    lot.windows(8, 3, -12.25, 3.5, 2.2, 3.4, z0 + 0.03, 1, 1.3, 2.2);
    lot.windows(1, 2, 0, 0, 5.6, 3.4, z0 + 1.63, 1, 1.6, 2.2);
    lot.windows(8, 3, -12.25, 3.5, 2.2, 3.4, z0 - D - 0.03, -1, 1.3, 2.2);
    // grande porte à deux battants en chêne clair, encadrée de pierre, avec lanternes allumées la nuit (elle était presque noire)
    const oak = mat(0x9a6a3a), oakDark = mat(0x6f4724), brass = mat(0xd4af37, { metalness: 0.7, roughness: 0.3 });
    lot.add(box(3.6, 4.1, 0.16, trim, 0, 2.05, z0 + 1.68, false));
    for (const s of [-1, 1]) {
      lot.add(box(1.5, 3.7, 0.1, oak, s * 0.77, 1.85, z0 + 1.76, false));
      lot.add(box(1.1, 1.3, 0.04, oakDark, s * 0.77, 2.6, z0 + 1.82, false), box(1.1, 1.3, 0.04, oakDark, s * 0.77, 1.0, z0 + 1.82, false));
      lot.add(box(0.07, 0.5, 0.07, brass, s * 0.2, 1.8, z0 + 1.86, false));
    }
    lot.add(box(0.06, 3.7, 0.06, oakDark, 0, 1.85, z0 + 1.84, false), box(3.9, 0.3, 0.3, trim, 0, 4.25, z0 + 1.68, false));
    const lanternGlow = new T.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffc860, emissiveIntensity: 0.8 });
    for (const s of [-1, 1]) lot.add(box(0.3, 0.5, 0.3, lanternGlow, s * 2.4, 2.6, z0 + 1.75, false), box(0.4, 0.08, 0.4, mat(0x2a2e36), s * 2.4, 2.9, z0 + 1.75, false));
    lot.add(box(4.8, 0.1, 1.2, trim, 0, 0.05, z0 + 2.3, false)); // seuil (à ras du sol : on le franchit sans marche)
    addHomeDoor(lot, 'chateau', 0, z0 + 2.5, { x: 0, z: -1 });
    // parterres à la française de part et d'autre de la cour
    for (const sx of [-1, 1]) {
      for (const [x0, x1, za, zb] of [[15.5, 23, 2, 3], [15.5, 23, 11, 12], [15.5, 16.5, 2, 12], [22, 23, 2, 12]] as const) {
        const cx = sx * (x0 + x1) / 2, cz = (za + zb) / 2;
        lot.add(box(x1 - x0, 0.9, zb - za, hedge, cx, 0.45, cz));
        lot.solid(cx - (x1 - x0) / 2, cx + (x1 - x0) / 2, za, zb, 0.9);
      }
      lot.add(cyl(0.9, 0.9, 0.5, mat(0xd8a7b1), sx * 19.25, 0.25, 7, 12));
    }
    // parc derrière le château
    ctx.treeZones.push({ zone: lot.rect(-24, 24, -40, -22), count: 10 });
    lot.noTree(-W / 2 - 4, W / 2 + 4, z0 - D - 4, 1);
    lot.noTree(-24, 24, 1, 13);
    lot.map('#e8dcc4', -W / 2 - 2.8, W / 2 + 2.8, z0 - D - 2.8, z0 + 2.8);
    lot.poi('🏰', 'Château des Tilleuls', 0, -8);
  };

  // ---------- placement ----------
  apartments(southLot(-76, 26), 0xe9c46a, 'RÉSIDENCE DES TILLEULS');
  lofts(southLot(-105, 28));
  apartments(southLot(-195, 26), 0xa8dadc, 'RÉSIDENCE DU CHÂTEAU');
  [-225, -256, -287, -318].forEach((x, i) => villa(southLot(x, 30), [0xa47148, 0x6b705c, 0x8d5b4c, 0x7f6a52][i]!));
  for (let i = 0; i < 6; i++) {
    const east = i % 2 === 0;
    const toRoad = east ? { x: -1, z: 0 } : { x: 1, z: 0 };
    const z = 256 + Math.floor(i / 2) * 26;
    house(lotAt(V.x + (east ? 1 : -1) * (ROAD_HALF + WALK), z, toRoad, 24), i, toRoad);
  }
  chateau(lotAt(C.x, C.z + C.r, { x: 0, z: -1 }, 48));
  if (used.size !== DISTRICT_PLOTS.length) console.warn(`[quartier] ${DISTRICT_PLOTS.length - used.size} parcelle(s) sans porte`);

  // fontaine au milieu de la cour d'honneur
  {
    const s = mat(0xd9cdb3);
    // bassin resserré (3 m de rayon) : la cour garde un large anneau libre pour en faire le tour en voiture
    scene.add(cyl(2.7, 2.9, 0.6, s, C.x, 0.3, C.z, 24), cyl(0.35, 0.45, 2.2, s, C.x, 1.1, C.z, 10), cyl(1.1, 0.5, 0.35, s, C.x, 2.2, C.z, 14));
    const w = cyl(2.45, 2.45, 0.06, water, C.x, 0.6, C.z, 24);
    scene.add(w);
    scene.add(sphere(0.25, mat(0xbfe6ff, { emissive: 0x3fa7d6, emissiveIntensity: 0.4 }), C.x, 2.5, C.z, 8));
    ctx.colliders.addCircle(C.x, C.z, 2.95, 0.7);
    // bancs sur les côtés (est et ouest), au bord de la cour et pas au milieu du passage ; ils regardent la fontaine
    // (l'assise regarde +z local). Entre le bassin et les bancs : plus de 7 m de large pour les voitures.
    for (const a of [0.45, -0.45, Math.PI - 0.45, Math.PI + 0.45]) addBench(ctx, C.x + Math.cos(a) * 11.2, C.z + Math.sin(a) * 11.2, Math.atan2(-Math.cos(a), -Math.sin(a)));
  }

  // habitants
  ctx.npcSpawns.push(
    {
      pos: new T.Vector3(-40, 0.2, A.z + ROAD_HALF + 1.2), yaw: Math.PI, name: 'Mme Lefèvre', role: 'Gardienne du quartier', anim: 'wave', radius: 4.5,
      lines: [
        'Bienvenue aux Tilleuls ! Maisons, appartements, lofts, villas… et même un château. Tout est gratuit !',
        'Pour emménager, approchez-vous de la pancarte verte « À LOUER » devant une porte.',
        'Un seul logement par habitant, mais vous pouvez déménager quand vous voulez : vos meubles vous suivent dans vos poches.',
      ],
    },
    {
      pos: new T.Vector3(C.x + 6, 0.2, C.z - 9), yaw: Math.PI, name: 'Gaston', role: 'Jardinier du château', anim: 'idle', radius: 4.5,
      lines: ['Les parterres à la française, ça se taille au cordeau !', 'Le château est libre… Il faudra beaucoup de meubles pour le remplir.'],
    },
  );
  ctx.crowds.push(
    { zone: { minX: A.x0 + 10, maxX: A.x1 - 10, minZ: A.z + ROAD_HALF + 0.4, maxZ: A.z + ROAD_HALF + WALK - 0.4 }, count: 3 },
    { zone: { minX: V.x - ROAD_HALF - WALK + 0.4, maxX: V.x - ROAD_HALF - 0.4, minZ: A.z + 10, maxZ: V.z1 }, count: 1 },
  );
  POIS.push({ x: V.x, z: A.z + 40, icon: '🏘️', name: 'Quartier des Tilleuls' });
}
