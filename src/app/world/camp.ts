import * as T from 'three';
import { rand } from '../core/rng';
import { Ctx } from './context';
import { box, cyl, gableRoof, mat, sphere, stripeTexture } from './kit';
import { ZONES } from './layout';
import { SIT_LIFT } from './props';

const TWO_PI = Math.PI * 2;

export function makeBalloon(colors: [string, string]) {
  const g = new T.Group();
  const tex = stripeTexture(colors[0], colors[1], 12);
  tex.repeat.set(1, 1);
  const env = new T.Mesh(new T.SphereGeometry(7, 28, 20), new T.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  env.scale.set(1, 1.15, 1);
  env.position.y = 12.2;
  env.castShadow = true;
  g.add(env);
  // jupe vers la nacelle
  const skirt = new T.Mesh(new T.CylinderGeometry(2.4, 1.1, 2.4, 20, 1, true), new T.MeshStandardMaterial({ map: tex, side: T.DoubleSide }));
  skirt.position.y = 4.1;
  g.add(skirt);
  // nacelle en osier
  const basket = new T.Mesh(new T.BoxGeometry(2.6, 1.3, 2.6), mat(0xa57b45));
  basket.position.y = 0.65;
  basket.castShadow = true;
  g.add(basket);
  g.add(box(2.8, 0.12, 2.8, mat(0x7a5530), 0, 1.3, 0));
  // cordes
  const ropeMat = new T.LineBasicMaterial({ color: 0x5a4630 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const pts = [new T.Vector3(sx * 1.3, 1.3, sz * 1.3), new T.Vector3(sx * 2.2, 5.1, sz * 2.2)];
    g.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), ropeMat));
  }
  // brûleur
  const burner = cyl(0.12, 0.12, 0.8, mat(0x888888, { metalness: 0.7 }), 0, 2.4, 0, 8);
  g.add(burner);
  const flame = new T.Mesh(new T.ConeGeometry(0.3, 1.4, 8), new T.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.85 }));
  flame.position.y = 3.4;
  g.add(flame);
  return { group: g, flame };
}

function buildCampfire(ctx: Ctx, x: number, z: number) {
  const g = new T.Group();
  const stone = mat(0x77736b), wood = mat(0x4b3220);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TWO_PI;
    const s = sphere(0.32, stone, Math.cos(a) * 1.15, 0.2, Math.sin(a) * 1.15, 6);
    s.scale.y = 0.7;
    g.add(s);
  }
  for (let i = 0; i < 5; i++) {
    const log = cyl(0.12, 0.14, 1.5, wood, 0, 0.55, 0, 6);
    log.rotation.set(0.9, (i / 5) * TWO_PI, 0, 'YXZ');
    g.add(log);
  }
  const fl = new T.Mesh(new T.ConeGeometry(0.5, 1.5, 7), new T.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.8 }));
  fl.position.y = 1.0;
  g.add(fl);
  const fl2 = new T.Mesh(new T.ConeGeometry(0.28, 1.0, 7), new T.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9 }));
  fl2.position.y = 0.85;
  g.add(fl2);
  g.position.set(x, 0, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 1.4, 1);
  const light = new T.PointLight(0xff8a30, 0, 24, 1.4);
  light.position.set(x, 1.6, z);
  ctx.scene.add(light);
  let boost = 0;
  let acc = 0;
  ctx.updaters.push((dt, t) => {
    boost = Math.max(0, boost - dt);
    const f = 1 + boost * 0.12;
    fl.scale.set(f * (1 + Math.sin(t * 13) * 0.08), f * (1 + Math.sin(t * 9 + 1) * 0.18), f * (1 + Math.cos(t * 11) * 0.08));
    fl2.scale.set(f * (1 + Math.cos(t * 15) * 0.1), f * (1 + Math.sin(t * 12) * 0.2), f);
    light.intensity = (35 + Math.sin(t * 17) * 6 + Math.sin(t * 7.3) * 5) * (0.35 + ctx.env.night * 0.65) * (1 + boost * 0.3);
    const near = (ctx.player.pos.x - x) ** 2 + (ctx.player.pos.z - z) ** 2 < 120 * 120;
    if (!near) return;
    acc += dt;
    while (acc > 0.03) {
      acc -= 0.03;
      ctx.effects.flame(x, 0.5, z);
      if (rand.chance(0.12 + boost * 0.1)) ctx.effects.spark(x, 1.4, z);
      if (rand.chance(0.08)) ctx.effects.smoke(x, 2.2, z, 1);
    }
  });
  ctx.interactables.push({
    pos: new T.Vector3(x, 0, z),
    radius: 5,
    label: () => 'Ajouter une bûche au feu',
    action: () => {
      boost = 8;
      ctx.effects.sparkleBurst(new T.Vector3(x, 1.5, z), 0xff9a3c, 40);
      ctx.sfx.crackle(new T.Vector3(x, 1, z));
      ctx.hud.toast('🔥 Le feu crépite joyeusement !');
    },
  });
  // troncs-bancs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TWO_PI + 0.4;
    const lx = x + Math.cos(a) * 3.4, lz = z + Math.sin(a) * 3.4;
    const holder = new T.Group();
    holder.position.set(lx, 0.34, lz);
    holder.rotation.y = -a - Math.PI / 2; // le tronc est tangent au cercle
    const log = cyl(0.32, 0.32, 2.2, mat(0x6b4a2e), 0, 0, 0, 10);
    log.rotation.z = Math.PI / 2;
    holder.add(log);
    ctx.scene.add(holder);
    ctx.colliders.addCircle(lx, lz, 0.9, 0.6);
    if (i === 1 || i === 3) {
      ctx.npcSpawns.push({
        pos: new T.Vector3(lx, 0.15, lz), yaw: Math.atan2(x - lx, z - lz), name: i === 1 ? 'Camille' : 'Noé', role: 'Campeur', anim: 'sit', lift: SIT_LIFT * 0.7, radius: 3.5,
        lines: ['On fait griller des chamallows. Vous en voulez ?', 'Regardez les étoiles, la nuit : on voit toute la Voie lactée d\'ici !'],
      });
    }
  }
}

function buildTents(ctx: Ctx, cx: number, cz: number) {
  const cols = [0xe4572e, 0x29a3a3, 0xf2c230, 0x7b5fd1];
  [[-12, -9, 0.7], [-13, 9, -0.6], [12, 10, 2.5], [9, -12, 3.5]].forEach(([dx, dz, yaw], i) => {
    const g = new T.Group();
    const tent = gableRoof(3.4, 3.0, 2.2, new T.MeshStandardMaterial({ color: cols[i], roughness: 0.9, side: T.DoubleSide }), 0.1);
    g.add(tent);
    g.add(box(0.05, 1.7, 1.6, mat(0x1d1d22), 1.7, 0.85, 0));
    g.position.set(cx + dx, 0, cz + dz);
    g.rotation.y = yaw;
    ctx.scene.add(g);
    g.updateMatrixWorld(true);
    ctx.colliders.addObject(g, 0.2, 2.5);
  });
}

function buildRideableBalloon(ctx: Ctx, x: number, z: number) {
  const { group, flame } = makeBalloon(['#e63946', '#fff4e0']);
  group.position.set(x, 0.05, z);
  ctx.scene.add(group);
  ctx.colliders.addBox(x - 1.5, x + 1.5, z - 1.5, z + 1.5, 1.6);
  // piquets d'amarrage
  for (const a of [0.4, 2.0, 3.6, 5.2]) {
    const px = x + Math.cos(a) * 3.2, pz = z + Math.sin(a) * 3.2;
    ctx.scene.add(cyl(0.08, 0.08, 0.9, mat(0x5a3a1e), px, 0.45, pz, 6));
  }
  type S = 'idle' | 'up' | 'cruise' | 'down';
  let state: S = 'idle';
  let tState = 0;
  const home = new T.Vector3(x, 0.05, z);
  const orbit = new T.Vector3(0, 0, 0);
  let angle = 0;
  const player = ctx.player;
  ctx.updaters.push((dt, t) => {
    flame.scale.set(1, 0.8 + Math.sin(t * 20) * 0.3 + (state === 'up' ? 0.5 : 0), 1);
    flame.visible = state === 'idle' ? Math.sin(t * 0.6) > 0.8 : true;
    tState += dt;
    switch (state) {
      case 'idle':
        group.position.y = 0.05 + Math.sin(t * 0.8) * 0.01;
        break;
      case 'up': {
        const k = Math.min(1, tState / 14);
        const e = k * k * (3 - 2 * k);
        group.position.y = 0.05 + e * 52;
        group.position.x = home.x + e * 10;
        group.position.z = home.z - e * 6;
        if (k >= 1) {
          state = 'cruise';
          tState = 0;
          angle = Math.atan2(group.position.z - orbit.z, group.position.x - orbit.x);
        }
        break;
      }
      case 'cruise': {
        // grand tour du village autour du rond-point
        const R = 130;
        angle += dt * 0.055;
        const tx = orbit.x + Math.cos(angle) * R, tz = orbit.z + Math.sin(angle) * R;
        group.position.x += (tx - group.position.x) * Math.min(1, dt * 0.6);
        group.position.z += (tz - group.position.z) * Math.min(1, dt * 0.6);
        group.position.y = 52 + Math.sin(t * 0.3) * 4;
        break;
      }
      case 'down': {
        const k = Math.min(1, tState / 12);
        group.position.x += (home.x - group.position.x) * Math.min(1, dt * 0.5);
        group.position.z += (home.z - group.position.z) * Math.min(1, dt * 0.5);
        group.position.y += (0.05 - group.position.y) * Math.min(1, dt * 0.35);
        if (k >= 1 && group.position.y < 0.6) {
          group.position.copy(home);
          state = 'idle';
          player.ride(null);
          player.pos.set(x + 3, 0, z + 3.5);
          ctx.hud.toast('🎈 Atterrissage réussi !');
        }
        break;
      }
    }
  });
  ctx.interactables.push({
    pos: group.position, // référence vivante : suit la montgolfière en vol (pour pouvoir redescendre)
    radius: 4.2,
    label: () => (state === 'idle' ? 'Monter dans la montgolfière' : state === 'cruise' ? 'Redescendre' : null),
    action: () => {
      if (state === 'idle') {
        player.ride(group, new T.Vector3(0, 0.15, 0));
        state = 'up';
        tState = 0;
        ctx.hud.toast('🎈 Décollage ! Profitez de la vue sur le village', 3500);
        ctx.sfx.whoosh();
      } else if (state === 'cruise') {
        state = 'down';
        tState = 0;
        ctx.hud.toast('Descente en cours…');
      }
    },
  });
}

/** Le camping : tentes, feu de camp, campeurs, et la montgolfière à bord de laquelle on peut survoler le village. */
export function buildCamp(ctx: Ctx) {
  const Z = ZONES.camp;
  const cx = -92, cz = 104;
  ctx.minimapStatics.push((g) => {
    g.fillStyle = 'rgba(120,150,70,0.5)';
    g.fillRect(Z.minX, Z.minZ, Z.maxX - Z.minX, Z.maxZ - Z.minZ);
  });
  buildCampfire(ctx, cx, cz);
  buildTents(ctx, cx, cz);
  buildRideableBalloon(ctx, -58, 128);
  ctx.npcSpawns.push({
    pos: new T.Vector3(cx + 4.8, 0, cz + 5), yaw: Math.atan2(-4.8, -5), name: 'Fanny', role: 'Guitariste', anim: 'holding-both', radius: 4, givesCoin: true,
    lines: ['♪ Dans le feu de camp, les étincelles dansent… ♪', 'Je compose une chanson sur ce village.'],
  });
  ctx.noTree.push({ minX: cx - 22, maxX: cx + 22, minZ: cz - 20, maxZ: cz + 20 }, { minX: -72, maxX: -44, minZ: 112, maxZ: 144 });
  ctx.treeZones.push({ zone: Z, count: 80 });
  ctx.crowds.push({ zone: { minX: cx - 18, maxX: cx + 18, minZ: cz - 16, maxZ: cz + 16 }, count: 2 });
  ctx.game.coinSpots.push(new T.Vector3(-130, 1.0, 140), new T.Vector3(-45, 1.0, 76));

  // deux montgolfières décoratives qui dérivent au loin
  const decor = [makeBalloon(['#2a9d8f', '#fff']), makeBalloon(['#f4a261', '#264653'])];
  decor.forEach((b, i) => {
    b.group.scale.setScalar(1.7);
    ctx.scene.add(b.group);
    ctx.updaters.push((_dt, t) => {
      const a = t * 0.012 + i * 3.1;
      b.group.position.set(Math.cos(a) * (230 + i * 60), 95 + Math.sin(t * 0.2 + i) * 8, Math.sin(a) * (230 + i * 60));
      b.group.rotation.y = t * 0.05 + i;
    });
  });
}
