import * as T from 'three';
import { CAR_MODELS } from '../core/assets';
import { headingY } from '../core/rng';
import { Ctx } from './context';
import { box, cyl, mat, signTexture } from './kit';
import { ARMS, L, armPoint } from './layout';
import { PlayerCar } from './player';
import { addBench, addSign, addTrashBin } from './props';
import { makeCar } from './vehicle';

function addBusStop(ctx: Ctx, x: number, z: number, yaw: number) {
  const g = new T.Group();
  const frame = mat(0x2d3b4e, { metalness: 0.5 });
  const glass = new T.MeshStandardMaterial({ color: 0xa8d8ff, transparent: true, opacity: 0.35, roughness: 0.1 });
  for (const sx of [-1.7, 1.7]) g.add(box(0.1, 2.5, 0.1, frame, sx, 1.25, 0));
  g.add(box(3.8, 0.12, 1.5, frame, 0, 2.55, 0.1));
  g.add(box(3.4, 2.0, 0.05, glass, 0, 1.4, -0.7, false));
  g.add(box(3.4, 0.7, 0.9, mat(0x3c6e91), 0, 0.5, -0.2, false)); // banquette
  const sign = new T.Mesh(new T.PlaneGeometry(1.0, 1.7), new T.MeshStandardMaterial({ map: signTexture('BUS 7', '#c0392b', '#fff', 128, 128), emissive: 0xffffff, emissiveIntensity: 0 }));
  sign.position.set(-1.0, 1.4, -0.64);
  g.add(sign);
  g.position.set(x, L.curb, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  ctx.colliders.addObject(g, 0.05, 3);
}

/** Parking avec des voitures garées, panneaux, arrêt de bus, mobilier urbain, et la voiture du joueur. */
export function buildStreetProps(ctx: Ctx) {
  const { scene, rng } = ctx;

  // panneaux « 30 » avant chaque entrée de rond-point
  for (const arm of ARMS) {
    const p = armPoint(arm, 34, -(L.roadHalf + 0.9));
    addSign(ctx, p.x, p.z, headingY(arm.d.x, arm.d.z), '30', '#d32f2f');
    const p2 = armPoint(arm, 31, L.roadHalf + 0.9);
    addSign(ctx, p2.x, p2.z, headingY(-arm.d.x, -arm.d.z), '⟳', '#1b5fb4');
  }

  // arrêt de bus sur le trottoir sud de l'avenue ouest
  // (décalé si besoin : il ne doit jamais masquer la porte d'une maison)
  const doors = ctx.interiors?.doors ?? [];
  const clearOfDoors = (x: number, z: number, r: number) => doors.every((d) => Math.hypot(d.pos.x - x, d.pos.z - z) > r);
  const busX = [0, -4, 4, -8, 8, -12, 12, -16, 16].map((o) => -104 + o).find((x) => clearOfDoors(x, 7.4, 6.5)) ?? -104;
  addBusStop(ctx, busX, 7.4, Math.PI);
  addBench(ctx, busX + 8, 7.6, Math.PI);
  addTrashBin(ctx, busX - 6.5, 7.2);

  // bornes à incendie
  const hydrant = mat(0xc62828);
  for (const arm of ARMS) {
    const p = armPoint(arm, 60, L.roadHalf + 2.9);
    const h = cyl(0.18, 0.2, 0.7, hydrant, p.x, L.curb + 0.35, p.z, 8);
    scene.add(h);
    scene.add(cyl(0.22, 0.22, 0.1, hydrant, p.x, L.curb + 0.72, p.z, 8));
    ctx.colliders.addCircle(p.x, p.z, 0.3, 1);
  }

  // parking public derrière les boutiques
  const lot = { cx: -46, cz: 52, w: 30, d: 22 };
  const asphalt = new T.Mesh(new T.PlaneGeometry(lot.w, lot.d), new T.MeshStandardMaterial({ color: 0x4b4e55, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(lot.cx, 0.03, lot.cz);
  asphalt.receiveShadow = true;
  scene.add(asphalt);
  const lineMat = new T.MeshBasicMaterial({ color: 0xf4f4ee, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (let i = 0; i <= 8; i++) {
    for (const row of [-1, 1]) {
      const l = new T.Mesh(new T.PlaneGeometry(0.15, 5), lineMat);
      l.rotation.x = -Math.PI / 2;
      l.position.set(lot.cx - lot.w / 2 + 2 + i * 3.4, 0.04, lot.cz + row * 6.6);
      scene.add(l);
    }
  }
  const taken = [0, 2, 3, 5, 6, 8, 1, 4];
  taken.forEach((slot, i) => {
    if (i > 6) return;
    const row = i % 2 ? 1 : -1;
    const car = makeCar(ctx, rng, CAR_MODELS[i % CAR_MODELS.length]);
    const x = lot.cx - lot.w / 2 + 3.7 + slot * 3.4;
    const z = lot.cz + row * 6.6;
    car.holder.position.set(x, 0, z);
    car.holder.rotation.y = row > 0 ? 0 : Math.PI; // l'avant (−Z) pointe vers le centre du parking
    scene.add(car.holder);
    ctx.colliders.addBox(x - 1.2, x + 1.2, z - 2.4, z + 2.4, 2);
    ctx.updaters.push(() => car.setLights(ctx.env.night * 0.15, false));
  });
  // allée d'accès : le parking rejoint l'avenue sud entre les deux premières boutiques (voir FENCE_GAPS, clôture ouverte)
  const driveZ = 45, driveW = 5;
  const driveMat = (offset: number) => new T.MeshStandardMaterial({ color: 0x4b4e55, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset });
  const strip = (x0: number, x1: number, y: number, offset: number) => {
    const m = new T.Mesh(new T.PlaneGeometry(x1 - x0, driveW), driveMat(offset));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, driveZ);
    m.receiveShadow = true;
    scene.add(m);
  };
  const lotEdge = lot.cx + lot.w / 2;
  strip(lotEdge - 1, -8.5, 0.03, -2); // du parking au trottoir
  strip(-8.55, -L.roadHalf, L.curb + 0.015, -3); // bateau de trottoir : l'asphalte recouvre la bordure…
  // …et une petite rampe triangulaire sur la chaussée raccorde le tout (sans elle, la bordure fait une marche)
  const ramp = new T.Shape();
  ramp.moveTo(0, 0);
  ramp.lineTo(1.2, 0);
  ramp.lineTo(0, L.curb + 0.015 - 0.03);
  ramp.closePath();
  const rampMesh = new T.Mesh(new T.ExtrudeGeometry(ramp, { depth: driveW, bevelEnabled: false }), driveMat(-3));
  rampMesh.position.set(-L.roadHalf, 0.03, driveZ - driveW / 2);
  rampMesh.receiveShadow = true;
  scene.add(rampMesh);
  const dashMat = new T.MeshBasicMaterial({ color: 0xf4f4ee, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  for (let x = lotEdge + 1.5; x < -9; x += 3) {
    const d = new T.Mesh(new T.PlaneGeometry(1.4, 0.14), dashMat);
    d.rotation.x = -Math.PI / 2;
    d.position.set(x + 0.7, 0.045, driveZ);
    scene.add(d);
  }
  addSign(ctx, -8, 41, Math.PI / 2, 'P', '#1b5fb4');
  ctx.pavedAreas.push({ minX: lotEdge - 1, maxX: -L.roadHalf, minZ: driveZ - driveW / 2, maxZ: driveZ + driveW / 2 });
  ctx.noTree.push({ minX: lotEdge - 1, maxX: -L.roadHalf, minZ: driveZ - driveW, maxZ: driveZ + driveW });
  ctx.minimapStatics.push((g) => {
    g.fillStyle = '#4b4e55';
    g.fillRect(lotEdge - 1, driveZ - driveW / 2, -L.roadHalf - lotEdge + 1, driveW);
  });
  ctx.pavedAreas.push({ minX: lot.cx - lot.w / 2, maxX: lot.cx + lot.w / 2, minZ: lot.cz - lot.d / 2, maxZ: lot.cz + lot.d / 2 });
  ctx.noTree.push({ minX: lot.cx - lot.w / 2 - 3, maxX: lot.cx + lot.w / 2 + 3, minZ: lot.cz - lot.d / 2 - 3, maxZ: lot.cz + lot.d / 2 + 3 });
  ctx.minimapStatics.push((g) => {
    g.fillStyle = '#4b4e55';
    g.fillRect(lot.cx - lot.w / 2, lot.cz - lot.d / 2, lot.w, lot.d);
  });
  for (let k = 0; k < 4; k++) ctx.lamps.add(lot.cx - 12 + k * 8, lot.cz - 11.5, -Math.PI / 2);

  // voiture du joueur : garée sur l'îlot sud-ouest du rond-point
  const car = new PlayerCar(ctx, -17.5, 9.5, -Math.PI / 2);
  const collider = ctx.colliders.addDynamicBox(0, 0, 0, 0, 2);
  ctx.updaters.push(() => {
    collider.enabled = !car.occupied;
    const s = Math.abs(Math.sin(car.heading)), c = Math.abs(Math.cos(car.heading));
    const hx = s * 2.3 + c * 1.1, hz = c * 2.3 + s * 1.1;
    collider.minX = car.pos.x - hx;
    collider.maxX = car.pos.x + hx;
    collider.minZ = car.pos.z - hz;
    collider.maxZ = car.pos.z + hz;
    if (!car.occupied) car.model.setLights(ctx.env.night * 0.1, false);
  });
  ctx.interactables.push({
    pos: car.pos,
    radius: 5,
    label: () => (car.occupied ? null : 'Conduire la voiture'),
    action: () => ctx.player.enterCar(),
  });
  return car;
}
