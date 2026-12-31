import * as T from 'three';
import { KIT } from '../core/assets';
import { Ctx } from './context';
import { cyl, mat, sphere } from './kit';
import { L, ZONES } from './layout';
import { addBench, addTrashBin } from './props';
import { slab, pavementMaterial } from './terrain';

/** Rond-point : fontaine animée avec vœux, massifs fleuris, et le mobilier des quatre angles. */
export function buildCenter(ctx: Ctx) {
  const { scene, rng, colliders, effects, sfx, hud } = ctx;
  const stone = mat(0xb9b4a8, { roughness: 0.9 });
  const darkStone = mat(0x8d887c);
  const fountain = new T.Group();
  fountain.position.set(0, 0.32, 0);
  // bassin
  fountain.add(cyl(3.8, 3.9, 0.9, stone, 0, 0.45, 0, 32));
  const waterMat = new T.MeshStandardMaterial({ color: 0x4aa8d8, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.88, emissive: 0x0a2a44, emissiveIntensity: 0.3 });
  const water = new T.Mesh(new T.CylinderGeometry(3.45, 3.45, 0.05, 32), waterMat);
  water.position.y = 0.78;
  fountain.add(water);
  fountain.add(cyl(3.9, 3.9, 0.12, darkStone, 0, 0.9, 0, 32));
  // colonne et vasques
  fountain.add(cyl(0.45, 0.6, 1.8, stone, 0, 1.7, 0, 16));
  fountain.add(cyl(1.7, 0.9, 0.5, stone, 0, 2.15, 0, 20));
  const upper = new T.Mesh(new T.CylinderGeometry(1.45, 1.45, 0.06, 20), waterMat);
  upper.position.y = 2.42;
  fountain.add(upper);
  fountain.add(sphere(0.35, darkStone, 0, 2.7, 0, 12));
  scene.add(fountain);
  colliders.addCircle(0, 0, 4.0, 1.3);

  // Massifs fleuris et buissons autour de la fontaine
  const flowerCols = [0xff5a7a, 0xffd23f, 0xff8a3c, 0xc07bff, 0xffffff];
  const flowers = new T.InstancedMesh(new T.SphereGeometry(0.16, 6, 5), mat(0xffffff), 90);
  const m = new T.Matrix4();
  for (let i = 0; i < 90; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(4.5, 7.3);
    m.makeTranslation(Math.cos(a) * r, 0.5 + rng.range(0, 0.12), Math.sin(a) * r);
    flowers.setMatrixAt(i, m);
    flowers.setColorAt(i, new T.Color(rng.pick(flowerCols)));
  }
  scene.add(flowers);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, r = rng.range(5.0, 7.0);
    const b = new T.Mesh(new T.SphereGeometry(0.55, 8, 6), mat(0x3f8a38));
    b.position.set(Math.cos(a) * r, 0.5, Math.sin(a) * r);
    b.scale.y = 0.7;
    scene.add(b);
  }

  // Jets d'eau + vœux
  let acc = 0;
  ctx.updaters.push((dt, t) => {
    water.position.y = 0.78 + Math.sin(t * 2) * 0.01;
    const pl = ctx.player.pos;
    if (pl.x * pl.x + pl.z * pl.z > 90 * 90) return;
    acc += dt * 70;
    while (acc >= 1) {
      acc -= 1;
      effects.fountainJet(0, 3.0, 0);
    }
  });
  ctx.landmarks.set('wish', { x: 0, z: 0 });
  ctx.interactables.push({
    pos: new T.Vector3(0, 0, 0),
    radius: 7.5,
    label: () => (ctx.game.coins > 0 ? 'Faire un vœu (1 🪙)' : 'Fontaine — pas de pièce pour un vœu'),
    action: () => {
      if (!ctx.game.spendCoins(1)) {
        hud.toast('Il vous faut une pièce 🪙');
        return;
      }
      const from = ctx.player.pos.clone();
      from.y = 1.2;
      effects.splash(new T.Vector3(from.x * 0.5, 1, from.z * 0.5), 1.2);
      effects.sparkleBurst(new T.Vector3(0, 2.2, 0), 0xffe680, 40);
      sfx.splash(new T.Vector3(0, 1, 0));
      ctx.game.emit('wish');
      if (rng.chance(0.3)) {
        ctx.game.addCoin('wish');
        ctx.game.addCoin('wish');
        hud.toast('✨ La fontaine exauce votre vœu : +2 pièces !');
        sfx.ding();
      } else {
        hud.toast('Vous jetez une pièce et faites un vœu… 💫');
      }
    },
  });

  // Mobilier d'angle : bancs tournés vers le rond-point, poubelles, jardinières, arbres en bacs
  const K = 21;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = sx * (K - 1), bz = sz * (K - 1);
      const yaw = Math.atan2(-bx, -bz);
      addBench(ctx, bx, bz, yaw, { npc: sx === 1 && sz === -1 ? [{ name: 'Mamie Odette', role: 'Habitante', lines: ['À mon âge, on regarde les voitures tourner en rond. C\'est un bon spectacle !', 'Les jeunes courent trop vite…'] }] : [] });
      addTrashBin(ctx, sx * (K + 3), sz * (K - 1));
    }
  }
  const planter = KIT('planter');
  const mats: T.Matrix4[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const k of [0, 1]) {
        const x = sx * (k ? 17.5 : 24.5), z = sz * (k ? 24.5 : 17.5);
        mats.push(new T.Matrix4().compose(new T.Vector3(x, L.curb, z), new T.Quaternion(), new T.Vector3(7, 7, 7)));
        colliders.addCircle(x, z, 1.4, 1);
      }
    }
  }
  scene.add(ctx.assets.instanced(planter, mats));
  // arbres en angle
  const trees: T.Matrix4[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * 24, z = sz * 24;
      trees.push(new T.Matrix4().compose(new T.Vector3(x, L.curb, z), new T.Quaternion().setFromEuler(new T.Euler(0, rng.range(0, 6), 0)), new T.Vector3(7, 7, 7)));
      colliders.addCircle(x, z, 0.6, 20);
    }
  }
  scene.add(ctx.assets.instanced(KIT('tree-small'), trees));

  // pavé de la place : plaque légèrement surélevée, motifs
  const pave = pavementMaterial();
  const z = ZONES.plaza;
  const plazaSlab = slab(
    [[z.minX + 2, z.minZ + 2], [z.maxX - 2, z.minZ + 2], [z.maxX - 2, z.maxZ - 2], [z.minX + 2, z.maxZ - 2]],
    0.1,
    pave,
  );
  scene.add(plazaSlab);
  ctx.noTree.push({ minX: -30, maxX: 30, minZ: -30, maxZ: 30 });
  ctx.pavedAreas.push({ minX: z.minX + 1, maxX: z.maxX - 1, minZ: z.minZ + 1, maxZ: z.maxZ - 1 }, { minX: -L.corner, maxX: L.corner, minZ: -L.corner, maxZ: L.corner });
  // minimap
  ctx.minimapStatics.push((g) => {
    g.fillStyle = '#c9c3b6';
    g.fillRect(z.minX, z.minZ, z.maxX - z.minX, z.maxZ - z.minZ);
    g.fillStyle = '#4aa8d8';
    g.beginPath();
    g.arc(0, 0, 3.8, 0, Math.PI * 2);
    g.fill();
  });
}
