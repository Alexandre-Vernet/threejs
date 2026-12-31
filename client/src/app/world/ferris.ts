import * as T from 'three';
import { Ctx } from './context';
import { box, cyl, mat } from './kit';
import { POIS, SITES } from './layout';

const R = 13, N = 12;

/** Grande roue à gondoles : on peut monter à bord pour un tour complet. */
export function buildFerris(ctx: Ctx) {
  const { x, z } = SITES.ferris;
  const root = new T.Group();
  root.position.set(x, 0, z);
  const steel = mat(0xe9edf2, { metalness: 0.5, roughness: 0.4 });
  const wheel = new T.Group();
  wheel.position.y = R + 2.5;
  root.add(wheel);
  for (const zz of [-1.4, 1.4]) {
    const ring = new T.Mesh(new T.TorusGeometry(R, 0.16, 6, 48), steel);
    ring.position.z = zz;
    wheel.add(ring);
    const inner = new T.Mesh(new T.TorusGeometry(R * 0.55, 0.1, 6, 36), steel);
    inner.position.z = zz;
    wheel.add(inner);
  }
  const bulbMat = new T.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.16, 6, 5), bulbMat, N * 6);
  const m = new T.Matrix4();
  let bi = 0;
  for (let i = 0; i < N * 6; i++) {
    const a = (i / (N * 6)) * Math.PI * 2;
    m.makeTranslation(Math.cos(a) * (R + 0.2), Math.sin(a) * (R + 0.2), 1.5);
    bulbs.setMatrixAt(bi, m);
    bulbs.setColorAt(bi, new T.Color().setHSL(i / (N * 6), 1, 0.6));
    bi++;
  }
  wheel.add(bulbs);
  const gondolas: T.Group[] = [];
  const palette = [0xe63946, 0xffd23f, 0x2a9d8f, 0x4361ee, 0xf4a261, 0x9b5de5];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const spoke = box(R, 0.12, 0.12, steel, R / 2, 0, 0, false);
    const spokeGroup = new T.Group();
    spokeGroup.rotation.z = a;
    spokeGroup.add(spoke);
    for (const zz of [-1.4, 1.4]) {
      const s2 = box(R, 0.1, 0.1, steel, R / 2, 0, zz, false);
      spokeGroup.add(s2);
    }
    wheel.add(spokeGroup);
    const gon = new T.Group();
    gon.add(box(2.4, 0.15, 2.4, mat(0x44474f), 0, -1.7, 0, false));
    gon.add(box(2.4, 1.2, 2.4, mat(palette[i % palette.length]), 0, -1.0, 0, false));
    gon.add(box(2.6, 0.2, 2.6, mat(0xf2f2f2), 0, -0.3, 0, false));
    gon.add(cyl(0.05, 0.05, 1.2, steel, 0, 0.3, 0, 5));
    gon.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    wheel.add(gon);
    gondolas.push(gon);
  }
  // pied en A
  for (const zz of [-1, 1]) for (const sx of [-1, 1]) {
    const leg = box(0.5, R + 3.2, 0.5, mat(0xb8bec8), sx * 3.2, (R + 3.2) / 2, zz * 2.2);
    leg.rotation.z = sx * 0.25;
    root.add(leg);
  }
  root.add(box(9, 0.4, 7, mat(0x70757f), 0, 0.2, 0));
  // guichet
  const booth = box(2.6, 2.6, 2.0, mat(0xd62828), 8, 1.3, 9);
  root.add(booth, box(3.2, 0.3, 2.6, mat(0xf5f5f5), 8, 2.7, 9));
  ctx.scene.add(root);
  ctx.colliders.addBox(x - 5, x + 5, z - 3.5, z + 3.5, 6);
  ctx.colliders.addBox(x + 6.7, x + 9.3, z + 8, z + 10, 3);

  const anchor = new T.Object3D();
  ctx.scene.add(anchor);
  const tmp = new T.Vector3();
  let riding = false, rideT = 0, speed = 0.1, ride = -1;
  ctx.updaters.push((dt, t) => {
    speed += ((riding ? 0.13 : 0.11) - speed) * Math.min(1, dt);
    wheel.rotation.z -= speed * dt;
    gondolas.forEach((gnd) => (gnd.rotation.z = -wheel.rotation.z));
    bulbMat.color.setHSL((t * 0.3) % 1, 0.9, 0.7);
    if (riding) {
      rideT += dt;
      gondolas[ride].getWorldPosition(tmp);
      anchor.position.set(tmp.x, tmp.y - 1.6, tmp.z);
      if (rideT > (Math.PI * 2 * 1.05) / speed) {
        riding = false;
        ctx.player.ride(null);
        ctx.player.teleportTo(x + 8, 0, z + 12, Math.PI);
        ctx.hud.toast('🎡 Fin du tour, merci !', 2500);
      }
    }
  });
  const base = new T.Vector3(x, 0, z + 6);
  ctx.interactables.push({
    pos: base, radius: 11,
    label: () => (riding ? null : 'Monter dans la grande roue'),
    action: () => {
      // gondole la plus basse (la plus proche du sol)
      let best = 0, by = 1e9;
      gondolas.forEach((gnd, i) => {
        gnd.getWorldPosition(tmp);
        if (tmp.y < by) {
          by = tmp.y;
          best = i;
        }
      });
      ride = best;
      riding = true;
      rideT = 0;
      ctx.player.ride(anchor, new T.Vector3(0, 0, 0));
      ctx.hud.toast('🎡 Accrochez-vous ! Un tour complet, avec vue sur tout le village.', 3500);
      ctx.sfx.melody([523, 659, 784, 659], 0.25);
      ctx.game.visit('ferris', '🎡', 'La grande roue');
    },
  });
  // devant le guichet, tourné vers les visiteurs (qui arrivent de l'avenue, côté +z), et non vers le mur du guichet
  ctx.npcSpawns.push({ pos: new T.Vector3(x + 8, 0, z + 11), yaw: 0, name: 'Fernand', role: 'Forain', lines: ['Un tour de grande roue ? C\'est offert aujourd\'hui, c\'est le lendemain de Noël !', 'Du sommet, on voit le circuit, le moulin et même la montagne enneigée.'], anim: 'emote-yes', radius: 5 });
  ctx.noTree.push({ minX: x - 16, maxX: x + 16, minZ: z - 8, maxZ: z + 16 });
  POIS.push({ x, z, icon: '🎡', name: 'Grande roue' });
  ctx.landmarks.set('ferris', { x, z });
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#e9edf2';
    c.beginPath();
    c.arc(x, z, 5, 0, Math.PI * 2);
    c.fill();
  });
}
