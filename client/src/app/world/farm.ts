import * as T from 'three';
import { KIT } from '../core/assets';
import { rand } from '../core/rng';
import { Ctx } from './context';
import { box, cyl, gableRoof, mat, roofTexture, signTexture, sphere } from './kit';
import { ZONES } from './layout';

const TWO_PI = Math.PI * 2;

/** Le moulin : pivot des ailes centré sur le moyeu (l'ancien moulin tournait autour d'un axe décalé de 0,5 m). */
function buildWindmill(ctx: Ctx, x: number, z: number, yaw: number) {
  const g = new T.Group();
  const stone = new T.MeshStandardMaterial({ color: 0xe9e0c8, roughness: 0.95 });
  const wood = mat(0x7a4f2a), roof = mat(0xa14a2a);
  // tour légèrement conique
  const tower = new T.Mesh(new T.CylinderGeometry(2.4, 3.6, 13, 20), stone);
  tower.position.y = 6.5;
  tower.castShadow = tower.receiveShadow = true;
  g.add(tower);
  g.add(cyl(2.9, 2.9, 0.5, mat(0x8a8374), 0, 0.25, 0, 20));
  // coiffe
  const cap = new T.Mesh(new T.ConeGeometry(3.0, 3.6, 20), roof);
  cap.position.y = 15.1;
  cap.castShadow = true;
  g.add(cap);
  g.add(cyl(2.6, 2.6, 0.6, wood, 0, 13.3, 0, 20));
  // porte et fenêtres (face +z)
  g.add(box(1.4, 2.4, 0.3, wood, 0, 1.2, 3.35));
  for (const [wy, wz] of [[5, 2.85], [9, 2.55]] as const) {
    const win = box(0.8, 1.1, 0.2, mat(0x4a76a8, { emissive: 0xffd58a, emissiveIntensity: 0 }), 0, wy, wz);
    win.userData['isWindow'] = true;
    g.add(win);
  }
  // ailes : pivot au centre du moyeu
  const hub = new T.Group();
  hub.position.set(0, 13.2, 3.1);
  const sailMat = new T.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 1, side: T.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const arm = new T.Group();
    arm.rotation.z = (i / 4) * TWO_PI;
    arm.add(box(0.3, 11.5, 0.2, wood, 0, 5.75, 0));
    const cloth = box(2.0, 8.0, 0.05, sailMat, 1.15, 6.5, 0.06);
    arm.add(cloth);
    for (let k = 0; k < 6; k++) arm.add(box(2.1, 0.12, 0.1, wood, 1.15, 2.7 + k * 1.3, 0.07, false));
    hub.add(arm);
  }
  const axle = cyl(0.55, 0.55, 0.8, wood, 0, 0, -0.1, 12);
  axle.rotation.x = Math.PI / 2;
  hub.add(axle);
  g.add(hub);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  ctx.colliders.addCircle(x, z, 3.9, 40);

  let boost = 0;
  let speed = 0.4;
  ctx.updaters.push((dt, t) => {
    boost = Math.max(0, boost - dt);
    const wind = 0.45 + ctx.env.precip * 0.5 + Math.sin(t * 0.17) * 0.12;
    const target = wind + (boost > 0 ? 2.4 : 0);
    speed += (target - speed) * Math.min(1, dt * (boost > 0 ? 1.5 : 0.4));
    hub.rotation.z -= speed * dt;
    g.traverse((o) => {
      if (o.userData['isWindow']) ((o as T.Mesh).material as T.MeshStandardMaterial).emissiveIntensity = ctx.env.night * 1.2;
    });
  });
  ctx.interactables.push({
    pos: g.localToWorld(new T.Vector3(0, 0, 6)),
    radius: 6,
    label: () => 'Souffler un grand coup de vent',
    action: () => {
      boost = 9;
      ctx.sfx.whoosh();
      ctx.hud.toast('💨 Le moulin s\'emballe !');
    },
  });
}

function buildBarn(ctx: Ctx, x: number, z: number, yaw: number) {
  const g = new T.Group();
  const red = mat(0xa8322b), white = mat(0xf5f0e6);
  const w = 14, d = 22, h = 8;
  g.add(box(w, h, d, red, 0, h / 2, 0));
  const roofM = new T.MeshStandardMaterial({ map: roofTexture('#5a5f66'), roughness: 0.7 });
  const roof = gableRoof(d, w, 5.2, roofM, 0.7);
  roof.rotation.y = Math.PI / 2;
  roof.position.y = h;
  g.add(roof);
  // grande porte à croisillons
  g.add(box(6.2, 5.2, 0.3, white, 0, 2.6, d / 2 + 0.08));
  g.add(box(5.6, 4.6, 0.32, red, 0, 2.6, d / 2 + 0.1));
  for (const s of [-1, 1]) {
    const diag = box(0.25, 6.4, 0.34, white, 0, 2.6, d / 2 + 0.12);
    diag.rotation.z = s * 0.7;
    g.add(diag);
  }
  g.add(box(0.25, 4.6, 0.34, white, 0, 2.6, d / 2 + 0.12));
  // lucarne du fenil
  g.add(box(2.2, 2.2, 0.3, white, 0, h + 1.6, d / 2 + 0.08));
  g.add(box(1.8, 1.8, 0.32, mat(0x2a1a14), 0, h + 1.6, d / 2 + 0.1));
  // enseigne
  const sign = new T.Mesh(new T.PlaneGeometry(4.8, 0.9), new T.MeshStandardMaterial({ map: signTexture('FERME DES TROIS CHÊNES', '#5b2d1e', '#ffe9c2', 640, 120) }));
  sign.position.set(0, 6.2, d / 2 + 0.14);
  g.add(sign);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  ctx.colliders.addObject(g, 0.1, 30);
  return g;
}

function buildSilo(ctx: Ctx, x: number, z: number) {
  const g = new T.Group();
  const metal = new T.MeshStandardMaterial({ color: 0xc9d1d9, metalness: 0.55, roughness: 0.4 });
  g.add(cyl(2.8, 2.8, 14, metal, 0, 7, 0, 20));
  const dome = new T.Mesh(new T.SphereGeometry(2.8, 20, 10, 0, TWO_PI, 0, Math.PI / 2), metal);
  dome.position.y = 14;
  dome.castShadow = true;
  g.add(dome);
  for (let i = 0; i < 4; i++) g.add(cyl(2.85, 2.85, 0.12, mat(0x7d8791), 0, 2.5 + i * 3.2, 0, 20));
  g.position.set(x, 0, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 3, 30);
}

function buildTractor(ctx: Ctx, x: number, z: number, yaw: number) {
  const g = new T.Group();
  const green = mat(0x2f8f46), dark = mat(0x222428), yellow = mat(0xf2c230);
  g.add(box(1.5, 1.2, 3, green, 0, 1.4, 0.6));
  g.add(box(1.5, 0.9, 1.6, green, 0, 1.15, 2.3));
  g.add(box(1.7, 1.9, 1.6, yellow, 0, 2.6, -0.3));
  g.add(box(1.5, 1.5, 1.4, new T.MeshStandardMaterial({ color: 0xa8d8ff, transparent: true, opacity: 0.6 }), 0, 2.7, -0.3));
  g.add(cyl(0.1, 0.1, 1.2, dark, 0.5, 2.6, 1.5, 6));
  for (const sx of [-0.9, 0.9]) {
    const bw = cyl(0.95, 0.95, 0.55, dark, sx, 0.95, -0.4, 16);
    bw.rotation.z = Math.PI / 2;
    g.add(bw);
    const fw = cyl(0.55, 0.55, 0.4, dark, sx, 0.55, 2.3, 14);
    fw.rotation.z = Math.PI / 2;
    g.add(fw);
  }
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  ctx.colliders.addBox(x - 1.9, x + 1.9, z - 1.9, z + 1.9, 4);
  // fumée d'échappement quand le joueur est proche
  let acc = 0;
  ctx.updaters.push((dt) => {
    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    const p = ctx.player.pos;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < 60 * 60) {
      const e = g.localToWorld(new T.Vector3(0.5, 3.3, 1.5));
      ctx.effects.smoke(e.x, e.y, e.z, 0.5);
    }
  });
  ctx.interactables.push({
    pos: new T.Vector3(x, 0, z),
    radius: 4.5,
    label: () => 'Klaxonner le tracteur',
    action: () => ctx.sfx.honk(new T.Vector3(x, 1, z)),
  });
}

function buildWell(ctx: Ctx, x: number, z: number) {
  const g = new T.Group();
  const stone = mat(0x9a948a), wood = mat(0x7a4f2a);
  g.add(cyl(1.1, 1.2, 1.1, stone, 0, 0.55, 0, 14));
  g.add(cyl(0.85, 0.85, 0.05, new T.MeshStandardMaterial({ color: 0x1b3a57 }), 0, 1.05, 0, 14));
  for (const sx of [-1, 1]) g.add(box(0.14, 2.2, 0.14, wood, sx * 1.05, 2.0, 0));
  const roof = new T.Mesh(new T.ConeGeometry(1.9, 1.0, 4), mat(0x8a3a2a));
  roof.position.y = 3.4;
  roof.rotation.y = Math.PI / 4;
  g.add(roof);
  const bucket = cyl(0.2, 0.16, 0.3, wood, 0, 1.9, 0, 8);
  g.add(bucket);
  g.position.set(x, 0, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 1.3, 4);
  let used = false;
  ctx.interactables.push({
    pos: new T.Vector3(x, 0, z),
    radius: 3.6,
    label: () => 'Tirer de l\'eau du puits',
    action: () => {
      ctx.sfx.splash(new T.Vector3(x, 1, z));
      ctx.effects.splash(new T.Vector3(x, 1.1, z), 0.9);
      if (!used) {
        used = true;
        ctx.game.addCoin('well');
        ctx.hud.toast('🪣 Quelque chose brille au fond du seau… une pièce !');
      } else ctx.hud.toast('🪣 De l\'eau fraîche !');
    },
  });
}

function buildScarecrow(ctx: Ctx, x: number, z: number) {
  const g = new T.Group();
  const wood = mat(0x7a4f2a);
  g.add(box(0.12, 2.6, 0.12, wood, 0, 1.3, 0));
  g.add(box(2.0, 0.1, 0.1, wood, 0, 2.0, 0));
  g.add(box(0.9, 1.1, 0.35, mat(0x3b6fd1), 0, 1.7, 0));
  g.add(sphere(0.3, mat(0xe8c98a), 0, 2.55, 0, 10));
  const hat = cyl(0.55, 0.55, 0.06, mat(0x9a7a3a), 0, 2.78, 0, 12);
  g.add(hat, cyl(0.3, 0.3, 0.35, mat(0x9a7a3a), 0, 2.95, 0, 12));
  g.position.set(x, 0, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 0.4, 3);
  ctx.updaters.push((_dt, t) => (g.rotation.y = Math.sin(t * 0.7) * 0.15 + 0.4));
}

function buildFields(ctx: Ctx) {
  const { scene } = ctx;
  const field = (x0: number, z0: number, w: number, d: number, kind: 'wheat' | 'cabbage' | 'sunflower') => {
    const soil = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }));
    soil.rotation.x = -Math.PI / 2;
    soil.position.set(x0 + w / 2, 0.04, z0 + d / 2);
    soil.receiveShadow = true;
    scene.add(soil);
    const rows = Math.floor(w / 2.2);
    const per = Math.floor(d / 1.1);
    const total = rows * per;
    const m = new T.Matrix4();
    if (kind === 'wheat') {
      const geo = new T.ConeGeometry(0.22, 1.2, 4);
      geo.translate(0, 0.6, 0);
      const inst = new T.InstancedMesh(geo, mat(0xdcb45a), total);
      let i = 0;
      for (let r = 0; r < rows; r++) for (let p = 0; p < per; p++) {
        m.compose(new T.Vector3(x0 + 1.1 + r * 2.2 + rand.range(-0.3, 0.3), 0.04, z0 + 0.6 + p * 1.1 + rand.range(-0.2, 0.2)), new T.Quaternion(), new T.Vector3(1, rand.range(0.8, 1.2), 1));
        inst.setMatrixAt(i++, m);
      }
      scene.add(inst);
    } else if (kind === 'cabbage') {
      const inst = new T.InstancedMesh(new T.SphereGeometry(0.42, 8, 6), mat(0x5fae45), total);
      let i = 0;
      for (let r = 0; r < rows; r++) for (let p = 0; p < per; p++) {
        m.makeTranslation(x0 + 1.1 + r * 2.2, 0.3, z0 + 0.6 + p * 1.1);
        m.scale(new T.Vector3(1, 0.7, 1));
        inst.setMatrixAt(i++, m);
      }
      scene.add(inst);
    } else {
      // tournesols qui se tournent vers le soleil
      const n = rows * Math.floor(per / 2);
      const stem = new T.InstancedMesh(new T.CylinderGeometry(0.05, 0.07, 1.8, 5), mat(0x4a8a35), n);
      const headGeo = new T.CylinderGeometry(0.4, 0.4, 0.1, 12);
      headGeo.rotateX(Math.PI / 2); // face tournée vers +z
      const heads = new T.InstancedMesh(headGeo, mat(0xf5c518), n);
      const centers = new T.InstancedMesh(new T.CylinderGeometry(0.22, 0.22, 0.12, 10).rotateX(Math.PI / 2), mat(0x5a3a1e), n);
      const pts: T.Vector3[] = [];
      let i = 0;
      for (let r = 0; r < rows; r++) for (let p = 0; p < Math.floor(per / 2); p++) {
        const v = new T.Vector3(x0 + 1.1 + r * 2.2, 0, z0 + 0.8 + p * 2.2);
        pts.push(v);
        m.makeTranslation(v.x, 0.9, v.z);
        stem.setMatrixAt(i, m);
        i++;
      }
      scene.add(stem, heads, centers);
      const q = new T.Quaternion(), s = new T.Vector3(1, 1, 1);
      ctx.updaters.push(() => {
        // azimut du soleil : il se déplace de l'est (+x) vers l'ouest (-x)
        const az = Math.atan2(Math.cos(((ctx.env.hour - 6) / 24) * TWO_PI), 0.32);
        q.setFromEuler(new T.Euler(-0.2, az, 0));
        pts.forEach((v, k) => {
          m.compose(new T.Vector3(v.x + Math.sin(az) * 0.15, 1.9, v.z + Math.cos(az) * 0.15), q, s);
          heads.setMatrixAt(k, m);
          m.compose(new T.Vector3(v.x + Math.sin(az) * 0.2, 1.9, v.z + Math.cos(az) * 0.2), q, s);
          centers.setMatrixAt(k, m);
        });
        heads.instanceMatrix.needsUpdate = true;
        centers.instanceMatrix.needsUpdate = true;
      });
    }
  };
  field(96, 74, 26, 42, 'wheat');
  field(126, 74, 26, 20, 'cabbage');
  field(126, 98, 26, 20, 'sunflower');
  ctx.pavedAreas.push({ minX: 95, maxX: 153, minZ: 73, maxZ: 119 });
  ctx.noTree.push({ minX: 90, maxX: 156, minZ: 68, maxZ: 122 });
}

/** Clôture rectangulaire (instanciée) avec portail ; renvoie les colliders correspondants. */
function fenceRect(ctx: Ctx, minX: number, maxX: number, minZ: number, maxZ: number, gate?: { side: 'n' | 's' | 'e' | 'w'; at: number; width: number }) {
  const fm: T.Matrix4[] = [];
  const add = (x: number, z: number, rot: number) => fm.push(new T.Matrix4().compose(new T.Vector3(x, 0, z), new T.Quaternion().setFromEuler(new T.Euler(0, rot, 0)), new T.Vector3(4, 3.2, 4)));
  const step = 1.92;
  const inGate = (side: string, v: number) => gate && gate.side === side && Math.abs(v - gate.at) < gate.width / 2;
  for (let x = minX; x <= maxX; x += step) {
    if (!inGate('n', x)) add(x, minZ, 0);
    if (!inGate('s', x)) add(x, maxZ, 0);
  }
  for (let z = minZ; z <= maxZ; z += step) {
    if (!inGate('w', z)) add(minX, z, Math.PI / 2);
    if (!inGate('e', z)) add(maxX, z, Math.PI / 2);
  }
  ctx.scene.add(ctx.assets.instanced(KIT('fence'), fm));
  const seg = (a: number, b: number, fixed: number, horiz: boolean, side: string) => {
    const gs = gate && gate.side === side ? [gate.at - gate.width / 2, gate.at + gate.width / 2] : null;
    const parts = gs ? [[a, gs[0]], [gs[1], b]] : [[a, b]];
    for (const [p, q] of parts) {
      if (horiz) ctx.colliders.addBox(p, q, fixed - 0.25, fixed + 0.25, 1.0);
      else ctx.colliders.addBox(fixed - 0.25, fixed + 0.25, p, q, 1.0);
    }
  };
  seg(minX, maxX, minZ, true, 'n');
  seg(minX, maxX, maxZ, true, 's');
  seg(minZ, maxZ, minX, false, 'w');
  seg(minZ, maxZ, maxX, false, 'e');
}

/** La ferme : moulin, grange, silo, champs, enclos avec animaux, tracteur, puits, épouvantail. */
export function buildFarm(ctx: Ctx) {
  const { creatures } = ctx;
  ctx.minimapStatics.push((g) => {
    g.fillStyle = 'rgba(190,170,90,0.45)';
    g.fillRect(ZONES.farm.minX, ZONES.farm.minZ, ZONES.farm.maxX - ZONES.farm.minX, ZONES.farm.maxZ - ZONES.farm.minZ);
    g.fillStyle = '#a8322b';
    g.fillRect(41, 84, 14, 22);
  });

  buildWindmill(ctx, 118, 62, Math.PI); // face avant tournée vers la route
  buildBarn(ctx, 48, 96, Math.PI / 2);
  buildSilo(ctx, 48, 76);
  buildTractor(ctx, 66, 72, 0.5);
  buildWell(ctx, 84, 88);
  buildScarecrow(ctx, 120, 90);
  buildFields(ctx);

  // maison de ferme (modèle du kit)
  const house = ctx.assets.clone('models/city-kit/glb/building-type-d.glb');
  house.scale.setScalar(10);
  house.position.set(82, 0, 108);
  house.rotation.y = Math.PI;
  ctx.scene.add(house);
  ctx.colliders.addObject(house, 0.3, 14);

  // enclos
  fenceRect(ctx, 34, 86, 20, 58, { side: 'n', at: 60, width: 4 });
  fenceRect(ctx, 92, 150, 20, 52, { side: 'n', at: 120, width: 4 });
  const paddockA = { minX: 35, maxX: 85, minZ: 21, maxZ: 57 };
  const paddockB = { minX: 93, maxX: 149, minZ: 21, maxZ: 51 };
  for (let i = 0; i < 5; i++) creatures.add('cow', paddockA, { scale: 1.2 });
  for (let i = 0; i < 2; i++) creatures.add('pig', paddockA, { scale: 1.2 });
  for (let i = 0; i < 7; i++) creatures.add('sheep', paddockB, { scale: 1.2 });
  // poules dans la cour
  const yard = { minX: 58, maxX: 80, minZ: 78, maxZ: 100 };
  for (let i = 0; i < 7; i++) creatures.add('chicken', yard, { scale: 1.3 });
  // poulailler
  const coop = new T.Group();
  coop.add(box(2.6, 1.6, 2, mat(0xb98a54), 0, 1.0, 0));
  const coopRoof = gableRoof(2.6, 2, 0.9, mat(0x7a2e22), 0.2);
  coopRoof.position.y = 1.8;
  coop.add(coopRoof);
  coop.position.set(76, 0, 80);
  ctx.scene.add(coop);
  ctx.colliders.addBox(74.5, 77.5, 79, 81, 3);
  // balles de foin
  const hay = mat(0xd8b95a);
  for (const [hx, hz] of [[60, 66], [62, 68.6], [58, 69], [64, 64]]) {
    const b = cyl(0.8, 0.8, 1.2, hay, hx, 0.8, hz, 14);
    b.rotation.z = Math.PI / 2;
    ctx.scene.add(b);
    ctx.colliders.addCircle(hx, hz, 0.9, 1.6);
  }
  // fermier
  ctx.npcSpawns.push({
    pos: new T.Vector3(70, 0, 92), yaw: -2.5, name: 'Gérard', role: 'Fermier', anim: 'idle', radius: 4, givesCoin: true,
    lines: ['Mes vaches donnent le meilleur lait du canton !', 'Le moulin ? Il tourne depuis 1832. Enfin, pas le même moulin…', 'Un coup de vent et il file comme une toupie, ce moulin !'],
  });
  ctx.crowds.push({ zone: yard, count: 2 });
  ctx.treeZones.push({ zone: { minX: 30, maxX: 36, minZ: 60, maxZ: 120 }, count: 6 });
  ctx.game.coinSpots.push(new T.Vector3(38, 1.0, 100), new T.Vector3(142, 1.0, 112), new T.Vector3(110, 1.0, 40));
}
