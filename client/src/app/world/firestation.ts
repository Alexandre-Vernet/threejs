import * as T from 'three';
import { Ctx, addRoof } from './context';
import { box, cyl, dayFill, mat, signTexture, windowMaterial } from './kit';
import { POIS } from './layout';
import { Shell, lit } from './props';

function fireTruck() {
  const g = new T.Group();
  const red = mat(0xc1121f), white = mat(0xf5f5f5), dark = mat(0x1b1d22);
  g.add(box(2.6, 2.4, 3.2, red, 0, 1.9, 3.0)); // cabine
  g.add(box(2.4, 0.9, 0.1, new T.MeshStandardMaterial({ color: 0x9fd3ff, roughness: 0.1 }), 0, 2.5, 4.62, false));
  g.add(box(2.7, 2.6, 6.4, red, 0, 2.0, -1.0)); // caisson
  g.add(box(2.72, 0.35, 6.4, white, 0, 1.4, -1.0, false));
  g.add(box(2.5, 0.4, 7.2, mat(0xaeb4bd, { metalness: 0.7 }), 0, 3.5, -1.2)); // échelle
  for (let i = 0; i < 12; i++) g.add(box(0.5, 0.06, 0.06, mat(0xaeb4bd), 0, 3.75, -4.2 + i * 0.6, false));
  const bar = new T.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1010, emissiveIntensity: 0 });
  const bar2 = new T.MeshStandardMaterial({ color: 0x000030, emissive: 0x2050ff, emissiveIntensity: 0 });
  g.add(new T.Mesh(new T.BoxGeometry(0.9, 0.22, 0.4), bar)).children[g.children.length - 1].position.set(-0.55, 3.4, 4.0);
  g.add(new T.Mesh(new T.BoxGeometry(0.9, 0.22, 0.4), bar2)).children[g.children.length - 1].position.set(0.55, 3.4, 4.0);
  for (const sx of [-1, 1]) for (const wz of [3.2, -2.4]) {
    const w = cyl(0.65, 0.65, 0.5, dark, sx * 1.25, 0.65, wz, 14);
    w.rotation.z = Math.PI / 2;
    g.add(w);
  }
  return { g, bar, bar2 };
}

/** Caserne : deux baies ouvertes, tour de séchage, camion qui clignote, sirène et lance à incendie. */
export function buildFireStation(ctx: Ctx) {
  const cx = 17, cz = -100; // avenue nord, côté est : la façade regarde l'ouest (la route)
  const g = new T.Group();
  const sh = new Shell(g);
  const brick = dayFill(0xb04a35, 0.7), trim = dayFill(0xf2efe6, 0.6), floor = lit(0xb9bcc2, 0.4);
  const W = 22, D = 14, H = 8;
  g.add(box(W, 0.2, D, floor, 0, 0.1, 0, false));
  // façade : deux baies de 5 m
  const z = D / 2;
  sh.wall(brick, -W / 2, -W / 2 + 1.5, z - 0.3, z + 0.3, 0, H);
  sh.wall(brick, -W / 2 + 1.5 + 5, -W / 2 + 1.5 + 6.2, z - 0.3, z + 0.3, 0, H);
  sh.wall(brick, -W / 2 + 1.5 + 6.2 + 5, W / 2, z - 0.3, z + 0.3, 0, H);
  sh.wall(brick, -W / 2 + 1.5, W / 2 - 1.5, z - 0.3, z + 0.3, 4.2, H, false);
  sh.wallX(brick, -W / 2, W / 2, -D / 2, 0.5, H);
  sh.wallZ(brick, -D / 2, D / 2, -W / 2, 0.5, H);
  sh.wallZ(brick, -D / 2, D / 2, W / 2, 0.5, H);
  g.add(box(W + 1, 0.5, D + 1, trim, 0, H + 0.2, 0));
  g.add(box(W - 1, 0.2, D - 1, lit(0xe9e6dc, 0.2), 0, H - 0.1, 0, false));
  // tour de séchage des tuyaux
  g.add(box(4.5, 17, 4.5, brick, W / 2 - 2.6, 8.5, -D / 2 + 2.6));
  g.add(box(5.2, 0.6, 5.2, trim, W / 2 - 2.6, 17.2, -D / 2 + 2.6));
  const spire = new T.Mesh(new T.ConeGeometry(3.4, 3, 4), mat(0x7a2a1d));
  spire.position.set(W / 2 - 2.6, 19, -D / 2 + 2.6);
  spire.rotation.y = Math.PI / 4;
  g.add(spire);
  const sign = new T.Mesh(new T.PlaneGeometry(9, 1.2), new T.MeshStandardMaterial({ map: signTexture('SAPEURS-POMPIERS', '#8b0f19', '#fff', 768, 100) }));
  sign.position.set(0, 7.0, z + 0.4);
  g.add(sign);
  for (const wx of [-W / 2 + 1.5 + 5.6, W / 2 - 1.5 - 5.6]) { /* poteaux entre les baies */ g.add(box(1.0, 4.2, 0.7, trim, wx, 2.1, z + 0.1)); }
  const win = new T.Mesh(new T.PlaneGeometry(1.4, 1.2), windowMaterial);
  win.position.set(0, 6, z + 0.32);
  g.add(win);
  // camion dans la baie de gauche (l'avant regarde la rue : +z local), second camion dehors
  const t1 = fireTruck();
  t1.g.position.set(-5, 0.2, -1.5);
  g.add(t1.g);
  // casiers et tuyaux
  g.add(box(0.6, 2.4, 4, mat(0x8892a0), -W / 2 + 1.0, 1.4, -2));
  for (let i = 0; i < 3; i++) g.add(cyl(0.35, 0.35, 0.3, mat(0xe6b422), W / 2 - 3.2, 0.5 + i * 0.3, 4, 12));

  g.position.set(cx, 0, cz);
  g.rotation.y = -Math.PI / 2;
  addRoof(ctx, g, -W / 2, W / 2, -D / 2, D / 2, H);
  ctx.scene.add(g);
  sh.commit(ctx);

  // lance à incendie : contre la façade, à droite des baies (la route reste libre : aucune collision sur la chaussée,
  // et la sortie des camions aussi)
  const hose = g.localToWorld(new T.Vector3(W / 2 - 1, 0, D / 2 + 0.8));
  const hyd = cyl(0.2, 0.22, 0.8, mat(0xc62828), hose.x, 0.4, hose.z, 8);
  ctx.scene.add(hyd);
  ctx.colliders.addCircle(hose.x, hose.z, 0.35, 1);
  let spray = 0, siren = 0;
  ctx.interactables.push({
    pos: hose, radius: 4.5, label: () => (spray > 0 ? null : 'Utiliser la lance à incendie'),
    action: () => {
      spray = 5;
      ctx.sfx.splash(hose);
      ctx.game.visit('firestation', '🚒', 'La caserne');
    },
  });
  const truckPos = g.localToWorld(new T.Vector3(-5, 0, 2));
  ctx.interactables.push({
    pos: truckPos, radius: 7, label: () => (siren > 0 ? null : 'Faire hurler la sirène'),
    action: () => {
      siren = 6;
      ctx.sfx.siren(truckPos, 6);
      ctx.hud.toast('🚨 Pin-pon ! Pin-pon !', 3000);
      ctx.game.visit('firestation', '🚒', 'La caserne');
    },
  });
  ctx.npcSpawns.push({ pos: g.localToWorld(new T.Vector3(1, 0.2, 4.4)), yaw: Math.PI, name: 'Capitaine Brûlot', role: 'Pompier', lines: ['Ici, on éteint les feux de cheminée et on sort les chats des arbres.', 'Vous voulez essayer la lance ? Visez les fleurs, elles ont soif.', 'Pour la sirène, c\'est le gros bouton rouge. Pas le petit rouge, le gros rouge.'], anim: 'emote-yes', radius: 6 });
  let acc = 0;
  const dir = new T.Vector3(1, 0, 0);
  ctx.updaters.push((dt, t) => {
    siren = Math.max(0, siren - dt);
    const on = siren > 0;
    t1.bar.emissiveIntensity = on && Math.sin(t * 12) > 0 ? 4 : 0;
    t1.bar2.emissiveIntensity = on && Math.sin(t * 12) <= 0 ? 4 : 0;
    if (spray > 0) {
      spray -= dt;
      acc += dt * 90;
      // le jet part de la borne vers la route (direction locale +z)
      dir.set(0, 0, 1).transformDirection(g.matrixWorld);
      while (acc >= 1) {
        acc -= 1;
        ctx.effects.waterJet(hose.x, 1.2, hose.z, dir.x * (8 + Math.random() * 3), 4.5 + Math.random() * 1.5, dir.z * (8 + Math.random() * 3));
      }
    }
  });
  ctx.noTree.push({ minX: 0, maxX: 34, minZ: -118, maxZ: -82 });
  POIS.push({ x: cx, z: cz, icon: '🚒', name: 'Caserne' });
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#b04a35';
    c.fillRect(cx - D / 2, cz - W / 2, D, W);
  });
}
