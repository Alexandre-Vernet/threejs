import * as T from 'three';
import { KIT } from '../core/assets';
import { clamp, rand } from '../core/rng';
import { BALL_RADIUS, FOOT_TEAMS, type BallState } from '@rivecourt/shared';
import { Ctx } from './context';
import { box, canvasTex, cyl, mat, sphere } from './kit';
import { ZONES } from './layout';
import { addBench } from './props';

const TWO_PI = Math.PI * 2;

export const POND = { cx: -80, cz: -62, r: 17 };

function buildPond(ctx: Ctx) {
  const { scene } = ctx;
  const { cx, cz, r } = POND;
  const sand = new T.Mesh(new T.CircleGeometry(r + 1.8, 48), new T.MeshStandardMaterial({ color: 0xcdbd8e, roughness: 1 }));
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(cx, 0.025, cz);
  sand.receiveShadow = true;
  scene.add(sand);

  const ripple = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = 'rgba(255,255,255,0)';
    c.clearRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 2.5;
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * w, y = Math.random() * h, rad = 6 + Math.random() * 18;
      c.beginPath();
      c.arc(x, y, rad, Math.PI * 0.1, Math.PI * 0.9);
      c.stroke();
    }
  });
  ripple.repeat.set(5, 5);
  const waterMat = new T.MeshStandardMaterial({ color: 0x3a8fc4, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.9, emissive: 0x0b2d4a, emissiveIntensity: 0.25 });
  const water = new T.Mesh(new T.CircleGeometry(r, 56), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, 0.05, cz);
  water.receiveShadow = true;
  scene.add(water);
  const shimmer = new T.Mesh(new T.CircleGeometry(r, 56), new T.MeshBasicMaterial({ map: ripple, transparent: true, opacity: 0.35, depthWrite: false, blending: T.AdditiveBlending }));
  shimmer.rotation.x = -Math.PI / 2;
  shimmer.position.set(cx, 0.06, cz);
  scene.add(shimmer);
  ctx.updaters.push((dt) => {
    ripple.offset.x += dt * 0.012;
    ripple.offset.y += dt * 0.006;
    shimmer.material.opacity = 0.18 + (1 - ctx.env.night) * 0.3;
  });
  ctx.water.push((x, z) => (x - cx) ** 2 + (z - cz) ** 2 < r * r);

  // nénuphars et roseaux
  const pad = new T.InstancedMesh(new T.CylinderGeometry(0.55, 0.55, 0.02, 10), mat(0x3f9a4d), 16);
  const m = new T.Matrix4();
  for (let i = 0; i < 16; i++) {
    const a = rand.range(0, TWO_PI), d = rand.range(3, r - 2.5);
    m.makeTranslation(cx + Math.cos(a) * d, 0.08, cz + Math.sin(a) * d);
    pad.setMatrixAt(i, m);
  }
  scene.add(pad);
  const reeds = new T.InstancedMesh(new T.CylinderGeometry(0.03, 0.05, 1.6, 4), mat(0x6b8f3a), 60);
  for (let i = 0; i < 60; i++) {
    const a = rand.range(0, TWO_PI), d = r - rand.range(0.2, 1.4);
    m.compose(new T.Vector3(cx + Math.cos(a) * d, 0.8, cz + Math.sin(a) * d), new T.Quaternion().setFromEuler(new T.Euler(rand.range(-0.2, 0.2), 0, rand.range(-0.2, 0.2))), new T.Vector3(1, rand.range(0.7, 1.4), 1));
    reeds.setMatrixAt(i, m);
  }
  scene.add(reeds);

  // pont en arc
  const L = 2 * r + 4, H = 1.5, W = 3.6, n = 18;
  const bridge = new T.Group();
  const plank = mat(0x9a7248), rail = mat(0x6d4c2e);
  const heightAt = (u: number) => H * (1 - (u / (L / 2)) ** 2);
  for (let i = 0; i < n; i++) {
    const u0 = -L / 2 + (i / n) * L, u1 = -L / 2 + ((i + 1) / n) * L;
    const y0 = heightAt(u0), y1 = heightAt(u1);
    const len = Math.hypot(u1 - u0, y1 - y0);
    const seg = box(len + 0.06, 0.25, W, plank, (u0 + u1) / 2, (y0 + y1) / 2 - 0.125, 0);
    seg.rotation.z = Math.atan2(y1 - y0, u1 - u0);
    bridge.add(seg);
    for (const sz of [-1, 1]) {
      const post = box(0.12, 1.0, 0.12, rail, u0, y0 + 0.5, sz * (W / 2 - 0.08));
      bridge.add(post);
      const r2 = box(len + 0.06, 0.1, 0.1, rail, (u0 + u1) / 2, (y0 + y1) / 2 + 0.95, sz * (W / 2 - 0.08));
      r2.rotation.z = seg.rotation.z;
      bridge.add(r2);
    }
  }
  bridge.position.set(cx, 0.05, cz);
  scene.add(bridge);
  ctx.groundHeights.push((x, z) => {
    const u = x - cx;
    if (Math.abs(u) > L / 2 || Math.abs(z - cz) > W / 2 - 0.1) return null;
    return 0.05 + heightAt(u);
  });
  for (const sz of [-1, 1]) {
    const zc = cz + sz * (W / 2 - 0.08);
    ctx.colliders.addBox(cx - L / 2, cx + L / 2, zc - 0.12, zc + 0.12, 5);
  }

  // ponton et pêcheur
  const dockZ = cz + r + 0.5;
  const dock = box(3, 0.2, 6, mat(0x8a6a44), cx + 8, 0.18, dockZ - 2.2);
  scene.add(dock);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) scene.add(cyl(0.12, 0.12, 0.9, rail, cx + 8 + sx * 1.3, 0.05, dockZ - 2.2 + sz * 2.8, 6));
  ctx.npcSpawns.push({
    pos: new T.Vector3(cx + 8, 0.28, dockZ - 3.6), yaw: Math.PI, name: 'Roland', role: 'Pêcheur', anim: 'holding-both', radius: 4,
    lines: ['Chut ! Vous allez faire fuir les poissons.', 'Depuis ce matin : une botte et une vieille chaussette.', 'On dit qu\'une pièce dorée est tombée près du ponton…'],
  });
  // canne à pêche + bouchon
  const rod = cyl(0.015, 0.025, 3.2, mat(0x5a3a1e), cx + 8.3, 1.4, dockZ - 4.7, 5);
  rod.rotation.x = -0.9;
  scene.add(rod);
  const bob = sphere(0.1, mat(0xff3b30), cx + 8.3, 0.1, dockZ - 9, 8);
  scene.add(bob);
  const line = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(cx + 8.3, 2.6, dockZ - 6.3), bob.position.clone()]), new T.LineBasicMaterial({ color: 0xeeeeee }));
  scene.add(line);
  let bite = rand.range(10, 25);
  ctx.updaters.push((dt, t) => {
    bite -= dt;
    bob.position.y = 0.1 + Math.sin(t * 2.2) * 0.02 - (bite < 0.8 && bite > 0 ? 0.12 : 0);
    if (bite <= 0) {
      bite = rand.range(14, 30);
      ctx.effects.splash(bob.position.clone(), 0.5);
      ctx.sfx.splash(bob.position);
    }
  });

  // canards
  for (let i = 0; i < 7; i++) ctx.creatures.add('duck', { cx, cz, r: r - 3 }, { scale: 1.5, floating: true, baseY: 0.12 });
  // bancs autour de l'étang
  [[-2.4, -1.4], [-0.5, 1.1], [1.9, 1.1]].forEach(([a, flip], i) => {
    const ang = a + Math.PI / 2 * (i === 0 ? 0 : 0);
    const bx = cx + Math.cos(ang + 0.2) * (r + 4), bz = cz + Math.sin(ang + 0.2) * (r + 4);
    addBench(ctx, bx, bz, Math.atan2(cx - bx, cz - bz), {
      npc: i === 1 ? [{ name: 'Simone', role: 'Retraitée', lines: ['Je donne du pain aux canards tous les matins.', 'Ils sont de plus en plus gourmands !'] }] : [],
    });
    void flip;
  });
  ctx.pavedAreas.push({ minX: cx - r - 3, maxX: cx + r + 3, minZ: cz - r - 3, maxZ: cz + r + 3 });
  ctx.noTree.push({ minX: cx - r - 7, maxX: cx + r + 7, minZ: cz - r - 7, maxZ: cz + r + 9 });
  ctx.game.coinSpots.push(new T.Vector3(cx + 8, 1.0, dockZ - 5.5), new T.Vector3(cx, 2.4, cz));
  ctx.minimapStatics.push((g) => {
    g.fillStyle = '#4aa0d6';
    g.beginPath();
    g.arc(cx, cz, r, 0, TWO_PI);
    g.fill();
    g.fillStyle = '#8a6a44';
    g.fillRect(cx - L / 2, cz - 1.8, L, 3.6);
  });
}

function buildPlayground(ctx: Ctx) {
  const { scene } = ctx;
  const cx = -108, cz = -26;
  const metal = mat(0xe84a4a), blue = mat(0x2f80d1), yellow = mat(0xf2c230), wood = mat(0x9a7248);
  const sand = new T.Mesh(new T.PlaneGeometry(26, 20), new T.MeshStandardMaterial({ color: 0xe0cf9a, roughness: 1 }));
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(cx, 0.03, cz);
  sand.receiveShadow = true;
  scene.add(sand);

  // balançoires
  const swing = new T.Group();
  for (const sx of [-3.2, 3.2]) {
    for (const sz of [-1.2, 1.2]) {
      const leg = cyl(0.08, 0.08, 4.1, metal, sx, 1.95, sz, 6);
      leg.rotation.x = sz > 0 ? -0.3 : 0.3;
      swing.add(leg);
    }
  }
  const topBar = cyl(0.09, 0.09, 6.8, metal, 0, 3.8, 0, 8);
  topBar.rotation.z = Math.PI / 2;
  swing.add(topBar);
  const seats: T.Group[] = [];
  for (const sx of [-1.2, 1.2]) {
    const s = new T.Group();
    s.position.set(sx, 3.8, 0);
    s.add(cyl(0.015, 0.015, 3, mat(0x555555), -0.3, -1.5, 0, 4), cyl(0.015, 0.015, 3, mat(0x555555), 0.3, -1.5, 0, 4));
    s.add(box(0.8, 0.07, 0.3, blue, 0, -3.0, 0));
    swing.add(s);
    seats.push(s);
  }
  swing.position.set(cx - 7, 0.03, cz - 5);
  scene.add(swing);
  ctx.colliders.addBox(cx - 7 - 3.4, cx - 7 + 3.4, cz - 5 - 1.5, cz - 5 + 1.5, 1.5);
  let push = 0;
  ctx.interactables.push({
    pos: new T.Vector3(cx - 7, 0, cz - 5),
    radius: 6.5,
    label: () => 'Pousser la balançoire',
    action: () => {
      push = 7;
      ctx.sfx.whoosh();
    },
  });

  // toboggan
  const slide = new T.Group();
  const ramp = box(1.2, 0.1, 5, yellow, 0, 1.45, 1.2);
  ramp.rotation.x = 0.45;
  slide.add(ramp);
  for (let i = 0; i < 6; i++) slide.add(box(1.0, 0.07, 0.12, metal, 0, 0.3 + i * 0.42, -1.4 - i * 0.0));
  for (const sx of [-0.55, 0.55]) slide.add(box(0.08, 3, 0.08, metal, sx, 1.6, -1.45));
  slide.add(box(1.4, 0.1, 1.2, blue, 0, 2.95, -1.2));
  slide.position.set(cx + 6, 0.03, cz - 4);
  slide.rotation.y = -Math.PI / 2;
  scene.add(slide);
  ctx.colliders.addBox(cx + 3, cx + 9.5, cz - 6, cz - 2, 3);

  // tourniquet
  const spinner = new T.Group();
  spinner.add(cyl(1.6, 1.6, 0.12, blue, 0, 0.35, 0, 16));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TWO_PI;
    const bar = box(0.07, 0.7, 2.8, metal, 0, 0.8, 0);
    bar.rotation.y = a;
    bar.position.set(0, 0.8, 0);
    spinner.add(bar);
  }
  spinner.add(cyl(0.12, 0.12, 0.8, metal, 0, 0.6, 0, 8));
  spinner.position.set(cx + 4, 0.03, cz + 5);
  scene.add(spinner);
  ctx.colliders.addCircle(cx + 4, cz + 5, 1.7, 1.2);
  let spin = 0.4;
  ctx.interactables.push({
    pos: spinner.position,
    radius: 4.2,
    label: () => 'Faire tourner le tourniquet',
    action: () => {
      spin = 5;
      ctx.sfx.whoosh();
    },
  });

  // bascule
  const seesaw = new T.Group();
  seesaw.add(box(5, 0.14, 0.5, wood, 0, 0.6, 0));
  seesaw.add(box(0.5, 0.5, 0.5, metal, 0, 0.25, 0, false));
  const board = seesaw.children[0];
  seesaw.position.set(cx - 5, 0.03, cz + 5);
  scene.add(seesaw);
  ctx.colliders.addBox(cx - 7.6, cx - 2.4, cz + 4.5, cz + 5.5, 1.1);

  // bac à sable
  scene.add(box(4, 0.3, 3, mat(0xb08a52), cx + 4, 0.15, cz + 1.2, false));
  scene.add(box(3.6, 0.05, 2.6, mat(0xf0e0a8), cx + 4, 0.28, cz + 1.2, false));

  ctx.updaters.push((dt, t) => {
    push = Math.max(0, push - dt * 0.8);
    seats.forEach((s, i) => (s.rotation.x = Math.sin(t * 2.2 + i * 1.2) * (0.25 + push * 0.14)));
    spin += (0.4 - spin) * Math.min(1, dt * 0.4);
    spinner.rotation.y += spin * dt;
    board.rotation.z = Math.sin(t * 1.3) * 0.12;
  });

  // clôture basse autour de l'aire de jeux (portail côté sud-est)
  const fm: T.Matrix4[] = [];
  const addF = (x: number, z: number, rot: number) => fm.push(new T.Matrix4().compose(new T.Vector3(x, 0, z), new T.Quaternion().setFromEuler(new T.Euler(0, rot, 0)), new T.Vector3(4, 3.2, 4)));
  for (let x = -13; x <= 13; x += 1.92) {
    addF(cx + x, cz - 10, 0);
    if (x < 2 || x > 6) addF(cx + x, cz + 10, 0);
  }
  for (let z = -10; z <= 10; z += 1.92) {
    addF(cx - 13, cz + z, Math.PI / 2);
    addF(cx + 13, cz + z, Math.PI / 2);
  }
  scene.add(ctx.assets.instanced(KIT('fence'), fm));
  ctx.colliders.addBox(cx - 13.2, cx + 13.2, cz - 10.2, cz - 9.8, 1.0);
  ctx.colliders.addBox(cx - 13.2, cx - 12.8, cz - 10, cz + 10, 1.0);
  ctx.colliders.addBox(cx + 12.8, cx + 13.2, cz - 10, cz + 10, 1.0);
  ctx.colliders.addBox(cx - 13, cx + 2, cz + 9.8, cz + 10.2, 1.0);
  ctx.colliders.addBox(cx + 6, cx + 13, cz + 9.8, cz + 10.2, 1.0);
  ctx.pavedAreas.push({ minX: cx - 13, maxX: cx + 13, minZ: cz - 10, maxZ: cz + 10 });
  ctx.noTree.push({ minX: cx - 18, maxX: cx + 18, minZ: cz - 14, maxZ: cz + 14 });
  ctx.crowds.push({ zone: { minX: cx - 12, maxX: cx + 12, minZ: cz - 9, maxZ: cz + 9 }, count: 4, kids: true });
  ctx.game.coinSpots.push(new T.Vector3(cx + 10, 1.0, cz + 7));
  ctx.minimapStatics.push((g) => {
    g.fillStyle = '#e0cf9a';
    g.fillRect(cx - 13, cz - 10, 26, 20);
  });
}

/** Terrain de foot avec un ballon qu'on peut pousser / frapper. */
function buildPitch(ctx: Ctx) {
  const { scene } = ctx;
  const cx = -55, cz = -92, w = 34, d = 20;
  const stripes = canvasTex(64, 64, (c) => {
    c.fillStyle = '#4c9a3f'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#58a84a'; c.fillRect(0, 0, 32, 64);
  });
  stripes.repeat.set(6, 1);
  const field = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ map: stripes, roughness: 1 }));
  field.rotation.x = -Math.PI / 2;
  field.position.set(cx, 0.03, cz);
  field.receiveShadow = true;
  scene.add(field);
  const lineMat = new T.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const addLine = (lw: number, ld: number, x: number, z: number) => {
    const l = new T.Mesh(new T.PlaneGeometry(lw, ld), lineMat);
    l.rotation.x = -Math.PI / 2;
    l.position.set(cx + x, 0.04, cz + z);
    scene.add(l);
  };
  addLine(w, 0.15, 0, -d / 2); addLine(w, 0.15, 0, d / 2); addLine(0.15, d, -w / 2, 0); addLine(0.15, d, w / 2, 0); addLine(0.15, d, 0, 0);
  const circle = new T.Mesh(new T.RingGeometry(2.9, 3.05, 32), lineMat);
  circle.rotation.x = -Math.PI / 2;
  circle.position.set(cx, 0.04, cz);
  scene.add(circle);

  // cages
  const goalMouth: { x: number; z0: number; z1: number; dir: number }[] = [];
  for (const side of [-1, 1]) {
    const gx = cx + side * (w / 2);
    const white = mat(0xffffff);
    scene.add(cyl(0.07, 0.07, 2.4, white, gx, 1.2, cz - 3.2, 6), cyl(0.07, 0.07, 2.4, white, gx, 1.2, cz + 3.2, 6));
    const bar = cyl(0.07, 0.07, 6.4, white, gx, 2.4, cz, 6);
    bar.rotation.x = Math.PI / 2;
    scene.add(bar);
    const net = new T.Mesh(new T.PlaneGeometry(6.4, 2.4), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, side: T.DoubleSide, wireframe: true }));
    net.position.set(gx + side * 1.6, 1.2, cz);
    net.rotation.y = Math.PI / 2;
    scene.add(net);
    ctx.colliders.addBox(gx + side * 0.2 - 0.1, gx + side * 0.2 + 0.1, cz - 3.3, cz - 3.1, 2.4);
    ctx.colliders.addBox(gx + side * 0.2 - 0.1, gx + side * 0.2 + 0.1, cz + 3.1, cz + 3.3, 2.4);
    goalMouth.push({ x: gx, z0: cz - 3.2, z1: cz + 3.2, dir: side });
  }

  // ballon
  const ballTex = canvasTex(128, 64, (c, bw, bh) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, bw, bh);
    c.fillStyle = '#222';
    for (let i = 0; i < 9; i++) { c.beginPath(); c.arc((i + 0.5) * (bw / 9), 12 + (i % 2) * 36, 8, 0, TWO_PI); c.fill(); }
  });
  const ball = new T.Mesh(new T.SphereGeometry(0.24, 16, 12), new T.MeshStandardMaterial({ map: ballTex, roughness: 0.5 }));
  ball.castShadow = true;
  const start = new T.Vector3(cx, 0.24, cz + 2);
  ball.position.copy(start);
  scene.add(ball);
  const vel = new T.Vector3();
  let celebrate = 0;
  const player = ctx.player;
  const fwd = new T.Vector3();

  // ---------- en ligne : le serveur simule le ballon, le client l'affiche et envoie les frappes ----------
  let kick: ((dx: number, dz: number, p: number) => void) | null = null;
  /** dernier état reçu, extrapolé jusqu'au suivant */
  let srv: BallState | null = null;
  let srvAge = 0;
  let kickCooldown = 0;
  const score = (s: [number, number]) => `${FOOT_TEAMS.w} ${s[0]} – ${s[1]} ${FOOT_TEAMS.e}`;
  const sendKick = (dx: number, dz: number, power: number) => {
    if (!kick || kickCooldown > 0) return;
    const len = Math.hypot(dx, dz) || 1;
    kickCooldown = 0.25;
    kick(dx / len, dz / len, clamp(power, 0, 1));
    // prédiction : le ballon part tout de suite, le serveur corrige au message suivant
    if (srv) {
      const sp = 4 + 12 * clamp(power, 0, 1);
      srv = { ...srv, x: ball.position.x, y: ball.position.y, z: ball.position.z, vx: (dx / len) * sp, vz: (dz / len) * sp, vy: Math.max(srv.vy, 1.2 + 4.3 * power) };
      srvAge = 0;
    }
  };
  ctx.pitch = {
    setServer: (fn) => {
      kick = fn;
      srv = null;
      if (!fn) {
        ball.position.copy(start);
        vel.set(0, 0, 0);
      }
    },
    apply: (m) => {
      if (!kick) return;
      const first = !srv;
      srv = m.b;
      srvAge = 0;
      if (first) ball.position.set(m.b.x, m.b.y, m.b.z);
      if (m.goal) {
        ctx.hud.toast(`⚽ BUUUUT${m.by ? ` de ${m.by}` : ''} ! ${score(m.score)}`, 3500);
        ctx.sfx.melody([523, 659, 784, 1047, 784, 1047], 0.14);
        ctx.effects.sparkleBurst(new T.Vector3(m.goal === 'w' ? cx - w / 2 : cx + w / 2, 1.5, cz), 0xffffff, 50);
      }
      if (m.win) ctx.hud.banner(`🏆 Victoire des ${FOOT_TEAMS[m.win]} !`, `Score final : ${score(m.score)} · nouveau match`, 5000);
    },
  };
  const serverUpdate = (dt: number) => {
    kickCooldown -= dt;
    const p = ball.position;
    // frappe en marchant dessus (ou en voiture)
    const dx = p.x - player.pos.x, dz = p.z - player.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 0.85 * 0.85 && !player.inCar) sendKick(dx, dz, (Math.max(player.speed, 1.2) * 1.5 + 1.5) / 16);
    else if (player.inCar && d2 < 3.2 * 3.2) sendKick(dx, dz, 1);
    if (!srv) return;
    // extrapolation de l'état du serveur (gravité, frottement au sol), puis lissage
    srvAge += dt;
    const s = srv;
    let ty = s.y + s.vy * srvAge - 9 * srvAge * srvAge;
    if (ty < BALL_RADIUS) ty = BALL_RADIUS;
    const f = ty <= BALL_RADIUS ? Math.exp(-1.1 * srvAge) : 1;
    const span = srvAge * (1 + f) / 2;
    const tx = s.x + s.vx * span, tz = s.z + s.vz * span;
    const k = 1 - Math.exp(-dt * 14);
    const ox = p.x, oz = p.z;
    p.x += (tx - p.x) * k;
    p.y += (ty - p.y) * k;
    p.z += (tz - p.z) * k;
    ball.rotation.x += (p.z - oz) / 0.24;
    ball.rotation.z -= (p.x - ox) / 0.24;
  };

  ctx.updaters.push((dt) => {
    if (kick) return serverUpdate(dt);
    const p = ball.position;
    // frappe en marchant dessus
    const dx = p.x - player.pos.x, dz = p.z - player.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 0.85 * 0.85 && !player.inCar) {
      const dist = Math.sqrt(d2) || 1;
      const sp = Math.max(player.speed, 1.2) * 1.5 + 1.5;
      vel.x = (dx / dist) * sp;
      vel.z = (dz / dist) * sp;
      vel.y = Math.max(vel.y, 1.2);
    } else if (player.inCar && d2 < 3.2 * 3.2) {
      vel.x = (dx / Math.sqrt(d2 || 1)) * (6 + player.speed);
      vel.z = (dz / Math.sqrt(d2 || 1)) * (6 + player.speed);
      vel.y = 3;
    }
    vel.y -= 18 * dt;
    p.addScaledVector(vel, dt);
    if (p.y < 0.24) {
      p.y = 0.24;
      if (Math.abs(vel.y) > 2) {
        vel.y *= -0.55;
        ctx.sfx.thud();
      } else vel.y = 0;
      const f = Math.exp(-1.1 * dt);
      vel.x *= f;
      vel.z *= f;
    }
    // collisions (arbres, bancs…) : rebond
    const q = { x: p.x, z: p.z };
    if (ctx.colliders.resolve(q, 0.24, 0)) {
      const nx = q.x - p.x, nz = q.z - p.z;
      const nl = Math.hypot(nx, nz) || 1;
      const dot = (vel.x * nx + vel.z * nz) / nl;
      if (dot < 0) {
        vel.x -= 1.7 * dot * (nx / nl);
        vel.z -= 1.7 * dot * (nz / nl);
      }
      p.x = q.x;
      p.z = q.z;
    }
    const sp2 = Math.hypot(vel.x, vel.z);
    ball.rotation.x += (vel.z * dt) / 0.24;
    ball.rotation.z -= (vel.x * dt) / 0.24;
    void sp2;
    // but ?
    celebrate -= dt;
    for (const gm of goalMouth) {
      if (celebrate <= 0 && Math.abs(p.x - gm.x) < 0.8 && p.x * gm.dir > gm.x * gm.dir - 0.3 && p.z > gm.z0 && p.z < gm.z1 && p.y < 2.4) {
        celebrate = 4;
        ctx.hud.toast('⚽ BUUUUT !!!', 3000);
        ctx.sfx.melody([523, 659, 784, 1047, 784, 1047], 0.14);
        ctx.effects.sparkleBurst(new T.Vector3(gm.x, 1.5, cz), 0xffffff, 50);
        setTimeout(() => {
          p.copy(start);
          vel.set(0, 0, 0);
        }, 2500);
      }
    }
    if (p.distanceTo(start) > 150) {
      p.copy(start);
      vel.set(0, 0, 0);
    }
  });
  ctx.interactables.push({
    pos: ball.position,
    radius: 4,
    label: () => 'Tirer dans le ballon',
    action: () => {
      player.forward(fwd);
      ctx.sfx.thud();
      if (kick) return sendKick(fwd.x, fwd.z, 1);
      vel.set(fwd.x * 16, 5.5, fwd.z * 16);
    },
  });
  ctx.pavedAreas.push({ minX: cx - w / 2 - 1, maxX: cx + w / 2 + 1, minZ: cz - d / 2 - 1, maxZ: cz + d / 2 + 1 });
  ctx.noTree.push({ minX: cx - w / 2 - 4, maxX: cx + w / 2 + 4, minZ: cz - d / 2 - 4, maxZ: cz + d / 2 + 4 });
  ctx.minimapStatics.push((g) => {
    g.fillStyle = '#58a84a';
    g.fillRect(cx - w / 2, cz - d / 2, w, d);
  });
}

function buildFireflies(ctx: Ctx) {
  const n = 90;
  const base: T.Vector3[] = [];
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const z = i < 60 ? ZONES.park : ZONES.camp;
    base.push(new T.Vector3(rand.range(z.minX, z.maxX), rand.range(0.6, 2.8), rand.range(z.minZ, z.maxZ)));
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  const tex = canvasTex(32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(220,255,120,1)'); g.addColorStop(1, 'rgba(220,255,120,0)');
    c.fillStyle = g; c.fillRect(0, 0, 32, 32);
  });
  const pts = new T.Points(geo, new T.PointsMaterial({ size: 0.7, map: tex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 }));
  pts.frustumCulled = false;
  ctx.scene.add(pts);
  ctx.updaters.push((_dt, t) => {
    const mtl = pts.material as T.PointsMaterial;
    mtl.opacity = clamp(ctx.env.night * 1.1, 0, 1) * (ctx.env.weather === 'clear' ? 1 : 0.3);
    pts.visible = mtl.opacity > 0.02;
    if (!pts.visible) return;
    for (let i = 0; i < n; i++) {
      const b = base[i];
      pos[i * 3] = b.x + Math.sin(t * 0.5 + i) * 2.5;
      pos[i * 3 + 1] = b.y + Math.sin(t * 0.9 + i * 2.1) * 0.6;
      pos[i * 3 + 2] = b.z + Math.cos(t * 0.4 + i * 1.3) * 2.5;
    }
    geo.attributes['position'].needsUpdate = true;
  });
}

/** Le parc : étang avec pont et canards, pêcheur, aire de jeux, terrain de foot, bancs, lucioles. */
export function buildPark(ctx: Ctx) {
  ctx.minimapStatics.push((g) => {
    g.fillStyle = 'rgba(40,110,50,0.55)';
    g.fillRect(ZONES.park.minX, ZONES.park.minZ, ZONES.park.maxX - ZONES.park.minX, ZONES.park.maxZ - ZONES.park.minZ);
  });
  buildPond(ctx);
  buildPlayground(ctx);
  buildPitch(ctx);
  buildFireflies(ctx);
  ctx.crowds.push({ zone: ZONES.park, count: 6 });
  ctx.treeZones.push({ zone: ZONES.park, count: 90 });
}
