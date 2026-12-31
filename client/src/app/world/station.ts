import * as T from 'three';
import { Ctx, addRoof, DynamicObstacle } from './context';
import { box, canvasTex, cyl, dayFill, gableRoof, mat, signTexture, windowMaterial } from './kit';
import { L, POIS, SITES } from './layout';
import { makeClock } from './plaza';
import { addBench, Shell, lit } from './props';
import { pavementMaterial, slab } from './terrain';

const RAIL_Z = SITES.railZ;
const X_MIN = -L.armEnd, X_MAX = L.armEnd;
const HEAD_STOP = 106;
const PLATFORM_H = 0.9;
const TRAIN_LEN = 66;

function buildTrain(ctx: Ctx) {
  const train = new T.Group();
  const red = mat(0xb5121b), cream = mat(0xf1ead8), blue = mat(0x1d4e89), dark = mat(0x20232b, { metalness: 0.5 });
  // locomotive : de x = -11 à 0 (l'avant est vers +x)
  train.add(box(11, 3.4, 3.0, red, -5.5, 2.5, 0));
  train.add(box(4.2, 1.1, 2.8, mat(0x8f0d14), -8.2, 4.7, 0));
  train.add(box(0.2, 1.2, 2.6, new T.MeshStandardMaterial({ color: 0xa8d8ff, roughness: 0.1 }), -0.1, 3.4, 0));
  train.add(box(10.5, 0.5, 3.1, dark, -5.5, 0.95, 0));
  for (const sz of [-1, 1]) {
    const lamp = new T.Mesh(new T.CircleGeometry(0.28, 12), new T.MeshStandardMaterial({ color: 0xfff6cf, emissive: 0xfff2b0, emissiveIntensity: 1.5 }));
    lamp.position.set(0.02, 1.6, sz * 1.0);
    lamp.rotation.y = Math.PI / 2;
    train.add(lamp);
  }
  train.add(box(3, 0.1, 0.1, dark, -6, 5.9, 0), box(0.1, 0.1, 2.2, dark, -6, 5.9, 0), box(0.1, 1.1, 0.1, dark, -6, 5.3, 0));
  // wagons
  const wagonCount = 4;
  const winMat = windowMaterial;
  for (let i = 0; i < wagonCount; i++) {
    const cx = -11 - 1 - 6.25 - i * 13.5;
    train.add(box(12.5, 3.4, 3.0, cream, cx, 2.5, 0));
    train.add(box(12.55, 0.7, 3.05, blue, cx, 1.55, 0));
    train.add(box(12.55, 0.25, 3.05, blue, cx, 3.95, 0, false));
    for (const sz of [-1, 1]) {
      const band = new T.Mesh(new T.PlaneGeometry(11, 1.1), winMat);
      band.position.set(cx, 2.95, sz * 1.51);
      if (sz < 0) band.rotation.y = Math.PI;
      train.add(band);
      for (const dx of [-5.2, 5.2]) train.add(box(1.2, 2.4, 0.06, mat(0x2f6fb3), cx + dx, 2.2, sz * 1.52, false));
    }
    train.add(box(12.5, 0.4, 3.0, mat(0xd9d3c0), cx, 4.4, 0, false));
  }
  for (let i = 0; i < 6; i++) {
    const bx = -3 - i * 11.4;
    for (const sz of [-1, 1]) {
      const wheel = cyl(0.55, 0.55, 0.2, dark, bx, 0.55, sz * 1.0, 12);
      wheel.rotation.x = Math.PI / 2;
      train.add(wheel);
      const wheel2 = wheel.clone();
      wheel2.position.x = bx - 1.6;
      train.add(wheel2);
    }
  }
  train.position.set(X_MIN - 100, 0.3, RAIL_Z);
  train.userData['dynamic'] = true;
  ctx.scene.add(train);
  return train;
}

export function buildStation(ctx: Ctx) {
  const { scene } = ctx;
  // voies : ballast, traverses, rails
  scene.add(box(X_MAX - X_MIN, 0.22, 4.4, mat(0x8a8479), 0, 0.11, RAIL_Z, false));
  const sleepers = new T.InstancedMesh(new T.BoxGeometry(0.35, 0.14, 2.7), mat(0x5c4630), Math.floor((X_MAX - X_MIN) / 1.3));
  const m = new T.Matrix4();
  for (let i = 0; i < sleepers.count; i++) {
    m.makeTranslation(X_MIN + i * 1.3, 0.28, RAIL_Z);
    sleepers.setMatrixAt(i, m);
  }
  sleepers.frustumCulled = false;
  scene.add(sleepers);
  for (const sz of [-0.72, 0.72]) scene.add(box(X_MAX - X_MIN, 0.14, 0.12, mat(0xb9bec6, { metalness: 0.8, roughness: 0.3 }), 0, 0.42, RAIL_Z + sz, false));
  ctx.noTree.push({ minX: X_MIN, maxX: X_MAX, minZ: RAIL_Z - 8, maxZ: RAIL_Z + 10 });
  ctx.pavedAreas.push({ minX: X_MIN, maxX: X_MAX, minZ: RAIL_Z - 3, maxZ: RAIL_Z + 3 });

  // passage à niveau en x = 0
  const arms: { pivot: T.Group; dir: number; box: ReturnType<Ctx['colliders']['addBox']> }[] = [];
  const lampsRed: T.MeshStandardMaterial[] = [];
  const blockers: DynamicObstacle[] = [{ x: -2.5, z: RAIL_Z - 3.5, radius: 1.9 }, { x: 2.5, z: RAIL_Z + 3.5, radius: 1.9 }];
  const crossing = [
    { x: -5.8, z: RAIL_Z - 3.5, dir: 1 },
    { x: 5.8, z: RAIL_Z + 3.5, dir: -1 },
  ];
  crossing.forEach((c) => {
    const pole = new T.Group();
    pole.add(cyl(0.1, 0.1, 3.6, mat(0xf2f2f2), 0, 1.8, 0, 8));
    const cross1 = box(2.0, 0.28, 0.06, mat(0xf2f2f2), 0, 3.5, 0), cross2 = cross1.clone();
    cross1.rotation.z = 0.7;
    cross2.rotation.z = -0.7;
    pole.add(cross1, cross2);
    for (const lx of [-0.4, 0.4]) {
      const lm = new T.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1414, emissiveIntensity: 0 });
      lampsRed.push(lm);
      const l = new T.Mesh(new T.SphereGeometry(0.2, 8, 6), lm);
      l.position.set(lx, 2.7, 0.05);
      pole.add(l);
    }
    pole.position.set(c.x + c.dir * 0.4, 0, c.z);
    scene.add(pole);
    const pivot = new T.Group();
    pivot.position.set(c.x, 1.0, c.z);
    const bar = new T.Mesh(new T.BoxGeometry(5.4, 0.16, 0.16), new T.MeshStandardMaterial({ color: 0xf2f2f2 }));
    bar.position.x = c.dir * 2.7;
    pivot.add(bar);
    for (let k = 0; k < 4; k++) pivot.add(box(0.6, 0.18, 0.18, mat(0xd62828), c.dir * (0.9 + k * 1.3), 0, 0, false));
    pivot.userData['dynamic'] = true;
    scene.add(pivot);
    const bx = c.dir > 0 ? ctx.colliders.addBox(c.x, c.x + 5.4, c.z - 0.2, c.z + 0.2, 1.4) : ctx.colliders.addBox(c.x - 5.4, c.x, c.z - 0.2, c.z + 0.2, 1.4);
    bx.enabled = false;
    arms.push({ pivot, dir: c.dir, box: bx });
  });

  const train = buildTrain(ctx);
  type S = 'away' | 'arrive' | 'stop' | 'leave';
  let state: S = 'away';
  let timer = 6;
  let v = 0;
  let head = X_MIN - 100;
  let riding = false;
  let closed = false;
  let armAngle = 1.45;
  let bellT = 0;
  let hornDone = false;
  const crossPos = new T.Vector3(0, 1, RAIL_Z);

  // quai et gare
  const sx = SITES.station.x;
  const pave = pavementMaterial();
  scene.add(slab([[40, RAIL_Z - 6.4], [108, RAIL_Z - 6.4], [108, RAIL_Z - 2.2], [40, RAIL_Z - 2.2]], PLATFORM_H, pave));
  scene.add(slab([[40, RAIL_Z - 14], [108, RAIL_Z - 14], [108, RAIL_Z - 6.4], [40, RAIL_Z - 6.4]], 0.12, pave));
  scene.add(box(68, 0.02, 0.35, mat(0xffd23f), 74, PLATFORM_H + 0.01, RAIL_Z - 2.5, false));
  ctx.pavedAreas.push({ minX: 36, maxX: 112, minZ: RAIL_Z - 15, maxZ: RAIL_Z });
  ctx.groundHeights.push((x, z) => (x > 40 && x < 108 && z > RAIL_Z - 6.4 && z < RAIL_Z - 2.2 ? PLATFORM_H : null));
  // marches aux extrémités (rampes visuelles)
  // abri de quai
  const canopy = new T.Group();
  canopy.add(box(42, 0.25, 4.6, mat(0x2c4a6e), 0, 4.6, 0));
  for (let i = 0; i < 7; i++) canopy.add(box(0.25, 3.7, 0.25, mat(0x3d4552), -18 + i * 6, 2.75 + 0, -1.8, false));
  canopy.position.set(74, PLATFORM_H, RAIL_Z - 4.4);
  scene.add(canopy);
  addRoof(ctx, canopy, -21, 21, -2.3, 2.3, 4.45); // ni pluie ni neige sous l'abri de quai
  for (let i = 0; i < 7; i++) ctx.colliders.addCircle(56 + i * 6, RAIL_Z - 6.2, 0.3, 6);
  addBench(ctx, 64, RAIL_Z - 5.6, Math.PI, { npc: [{ name: 'Mme Robin', role: 'Voyageuse', lines: ['J\'attends le train de 14 h 12. Il est toujours à l\'heure… ou presque.', 'Moi je prends toujours le dernier wagon, il est plus calme.'] }] });
  addBench(ctx, 86, RAIL_Z - 5.6, Math.PI);
  // enseignes de quai
  for (const px of [46, 102]) {
    const s = new T.Mesh(new T.PlaneGeometry(6, 1.4), new T.MeshStandardMaterial({ map: signTexture('GARE DU VILLAGE', '#1d4e89', '#ffffff', 512, 112), emissive: 0xffffff, emissiveIntensity: 0.1 }));
    s.position.set(px, PLATFORM_H + 2.4, RAIL_Z - 2.7);
    scene.add(s, cyl(0.08, 0.08, 2.8, mat(0x3d4552), px - 2.7, PLATFORM_H + 1.4, RAIL_Z - 2.7, 6), cyl(0.08, 0.08, 2.8, mat(0x3d4552), px + 2.7, PLATFORM_H + 1.4, RAIL_Z - 2.7, 6));
  }

  // bâtiment voyageurs (façade vers les voies = sud, yaw 0)
  const g = new T.Group();
  const sh = new Shell(g);
  const wall = dayFill(0xe6d3a8, 0.7), brick = mat(0xb5603a), floor = lit(0xcfc7b4, 0.4);
  const BW = 28, BD = 10;
  g.add(box(BW, 0.2, BD, floor, 0, 0.1, 0, false));
  sh.wallX(wall, -BW / 2, BW / 2, BD / 2, 0.5, 7, -4, 5, 3.6);
  sh.wallX(wall, -BW / 2, BW / 2, -BD / 2, 0.5, 7);
  sh.wallZ(wall, -BD / 2, BD / 2, -BW / 2, 0.5, 7);
  sh.wallZ(wall, -BD / 2, BD / 2, BW / 2, 0.5, 7);
  g.add(box(BW + 1.4, 0.4, BD + 1.4, brick, 0, 7.2, 0));
  const roof = gableRoof(BW, BD, 3.2, mat(0x6b2f22), 0.7);
  roof.position.y = 7.4;
  g.add(roof);
  g.add(box(6, 6, 5, wall, 0, 10.2, 0));
  const clock = makeClock(ctx, 1.9);
  clock.position.set(0, 10.6, 2.52);
  g.add(clock);
  const spire = new T.Mesh(new T.ConeGeometry(4.6, 3, 4), mat(0x6b2f22));
  spire.position.set(0, 14.6, 0);
  spire.rotation.y = Math.PI / 4;
  g.add(spire);
  const sign = new T.Mesh(new T.PlaneGeometry(9, 1.4), new T.MeshStandardMaterial({ map: signTexture('GARE', '#1d4e89', '#fff', 512, 100) }));
  sign.position.set(-4, 5.5, BD / 2 + 0.3);
  g.add(sign);
  for (const wx of [-10, -8, 6, 9]) {
    const w = new T.Mesh(new T.PlaneGeometry(1.5, 2.2), windowMaterial);
    w.position.set(wx, 3, BD / 2 + 0.28);
    g.add(w);
  }
  // guichet et horaires
  // comptoir à hauteur de guichet (1,1 m) : le chef de gare se voit en entier derrière, et non plus une tête posée dessus
  g.add(box(5, 0.85, 1.2, mat(0x6b4226), 8, 0.2 + 0.425, -2));
  g.add(box(5.2, 0.08, 1.4, mat(0xc9a13b), 8, 1.09, -2));
  const board = canvasTex(256, 160, (c, w, h) => {
    c.fillStyle = '#0b1020';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffd23f';
    c.font = 'bold 20px monospace';
    c.fillText('DÉPARTS', 12, 26);
    c.fillStyle = '#fff';
    c.font = '16px monospace';
    ['08:12  Belvédère', '10:47  Les Cimes', '14:12  Belvédère', '17:35  Terminus', '21:03  Nuit blanche'].forEach((l, i) => c.fillText(l, 12, 56 + i * 20));
  });
  const boardMesh = new T.Mesh(new T.PlaneGeometry(4.8, 3), new T.MeshStandardMaterial({ map: board, emissive: 0xffffff, emissiveMap: board, emissiveIntensity: 0.7 }));
  boardMesh.position.set(-10, 3.2, -BD / 2 + 0.4);
  g.add(boardMesh);
  g.position.set(sx, 0, RAIL_Z - 19);
  addRoof(ctx, g, -BW / 2, BW / 2, -BD / 2, BD / 2, 7);
  scene.add(g);
  sh.commit(ctx);
  ctx.npcSpawns.push(
    { pos: g.localToWorld(new T.Vector3(8, 0.2, -3.3)), yaw: 0, name: 'Raymond', role: 'Chef de gare', lines: ['Le train s\'arrête à quai pendant quelques secondes : montez sur le quai et appuyez sur E.', 'Attention à la bordure du quai !', 'Trois fois par jour, le train fait le tour du village. Enfin, de la ligne.'], anim: 'emote-yes', radius: 5 },
    { pos: new T.Vector3(92, PLATFORM_H, RAIL_Z - 4.4), yaw: 0, name: 'Inès', role: 'Voyageuse', lines: ['Je pars voir ma grand-mère de l\'autre côté de la montagne !'], anim: 'idle', radius: 4 },
  );

  // sol des abords (parvis de gare)
  scene.add(slab([[40, RAIL_Z - 33], [108, RAIL_Z - 33], [108, RAIL_Z - 14], [40, RAIL_Z - 14]], 0.08, pave));
  ctx.pavedAreas.push({ minX: 36, maxX: 112, minZ: RAIL_Z - 34, maxZ: RAIL_Z });
  ctx.noTree.push({ minX: 30, maxX: 116, minZ: RAIL_Z - 36, maxZ: RAIL_Z + 10 });
  for (const lx of [46, 74, 102]) ctx.lamps.add(lx, RAIL_Z - 16, Math.PI / 2);

  // ---- interactions et horaire ----
  const trainPos = new T.Vector3();
  const boarding = new T.Vector3(HEAD_STOP - 30, PLATFORM_H, RAIL_Z - 3.2);
  const rider = new T.Object3D();
  scene.add(rider);
  ctx.interactables.push({
    pos: boarding, radius: 12,
    label: () => (state === 'stop' && !riding && timer > 3 ? 'Monter à bord du train (excursion)' : state === 'stop' ? null : 'Attendre le prochain train'),
    action: () => {
      if (state !== 'stop') {
        ctx.hud.say('Panneau', 'Prochain train : voir les horaires. Le train va bientôt arriver — attendez sur le quai !', 3500);
        return;
      }
      riding = true;
      timer = 1.2; // le train repart
      ctx.player.ride(rider, new T.Vector3(0, 0, 0));
      ctx.hud.toast('🚂 En voiture ! Direction l\'est…', 3500);
      ctx.game.visit('train', '🚂', 'La gare et le train');
      ctx.game.emit('train');
    },
  });
  ctx.interactables.push({
    pos: new T.Vector3(g.position.x + 8, 0, g.position.z - 2), radius: 6, label: () => 'Lire les horaires',
    action: () => {
      ctx.hud.say('Horaires', 'Départs : 08:12 Belvédère · 10:47 Les Cimes · 14:12 Belvédère · 17:35 Terminus. (En pratique : un train toutes les 90 s environ.)', 6000);
      ctx.game.visit('train', '🚂', 'La gare et le train');
    },
  });

  ctx.updaters.push((dt, t) => {
    const tail = head - TRAIN_LEN;
    // barrières : fermées quand le train approche ou traverse
    closed = state !== 'away' && head > -170 && tail < 30;
    const target = closed ? 0 : 1.45;
    armAngle += clamp3(target - armAngle, -dt * 0.6, dt * 0.6);
    arms.forEach((a) => (a.pivot.rotation.z = a.dir * armAngle));
    const down = armAngle < 0.25;
    arms.forEach((a) => (a.box.enabled = armAngle < 0.9));
    if (closed && !down) {
      /* en cours de fermeture */
    }
    // obstacles pour les voitures (dès que la barrière est amorcée)
    for (const b of blockers) {
      const i = ctx.obstacles.indexOf(b);
      if (closed && i < 0) ctx.obstacles.push(b);
      else if (!closed && i >= 0 && armAngle > 1.2) ctx.obstacles.splice(i, 1);
    }
    // feux clignotants + cloche
    const warn = closed || armAngle < 1.4;
    lampsRed.forEach((lm, i) => (lm.emissiveIntensity = warn && Math.sin(t * 7 + (i % 2) * Math.PI) > 0 ? 3 : 0));
    if (warn) {
      bellT -= dt;
      if (bellT <= 0) {
        bellT = 0.45;
        ctx.sfx.crossingBell(crossPos);
      }
    }

    // le train
    timer -= dt;
    if (state === 'away') {
      train.visible = false;
      if (timer <= 0) {
        state = 'arrive';
        head = X_MIN - 60;
        v = 22;
        train.visible = true;
        hornDone = false;
      }
    } else if (state === 'arrive') {
      const d = HEAD_STOP - head;
      const vt = Math.min(26, Math.sqrt(Math.max(0, 2 * 1.5 * d)));
      v += clamp3(vt - v, -2.2 * dt, 1.5 * dt);
      head += v * dt;
      if (!hornDone && head > -190) {
        hornDone = true;
        ctx.sfx.trainHorn(trainPos);
      }
      if (d < 0.4 && v < 0.35) {
        state = 'stop';
        head = HEAD_STOP;
        v = 0;
        timer = 18;
        ctx.sfx.crossingBell(trainPos);
      }
    } else if (state === 'stop') {
      v = 0;
      if (timer <= 0) {
        state = 'leave';
        ctx.sfx.trainHorn(trainPos);
      }
    } else {
      v += clamp3(26 - v, -dt, 1.3 * dt);
      head += v * dt;
      if (riding && head > 200) {
        riding = false;
        ctx.player.ride(null);
        ctx.player.teleportTo(boarding.x - 6, PLATFORM_H, RAIL_Z - 3.4, Math.PI);
        ctx.hud.toast('🚂 Terminus : retour à la gare', 3000);
      }
      if (head - TRAIN_LEN > X_MAX + 30) {
        state = 'away';
        timer = 50 + Math.random() * 40;
        train.visible = false;
      }
    }
    train.position.x = head;
    trainPos.set(head - 20, 2, RAIL_Z);
    rider.position.set(head - 30, PLATFORM_H + 0.9, RAIL_Z);

    // sécurité : on ne reste pas sur les rails devant un train en mouvement
    const p = ctx.player.pos;
    if (!riding && state !== 'away' && v > 1.5 && Math.abs(p.z - RAIL_Z) < 2.6 && p.x < head + 4 && p.x > head - TRAIN_LEN - 2 && p.y < 3) {
      ctx.player.teleportTo(p.x, 0, RAIL_Z - 8);
      ctx.hud.toast('⚠️ Attention au train !', 2000);
    }
  });
  POIS.push({ x: sx, z: RAIL_Z - 18, icon: '🚉', name: 'Gare' });
  ctx.landmarks.set('train', { x: boarding.x, z: boarding.z });
  ctx.minimapStatics.push((c) => {
    c.strokeStyle = '#4a3f33';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(X_MIN, RAIL_Z);
    c.lineTo(X_MAX, RAIL_Z);
    c.stroke();
    c.strokeStyle = '#d9d2c0';
    c.lineWidth = 1;
    c.setLineDash([3, 3]);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#e6d3a8';
    c.fillRect(sx - 14, RAIL_Z - 24, 28, 10);
  });
  ctx.minimapSources.push(() => (state === 'away' ? [] : [{ x: head - TRAIN_LEN / 2, z: RAIL_Z, color: '#ff5a4d', size: 4 }]));
}

const clamp3 = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
