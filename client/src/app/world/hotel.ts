import * as T from 'three';
import { Ctx, addRoof } from './context';
import { box, canvasTex, cyl, dayFill, mat, signTexture, sphere, windowMaterial } from './kit';
import { POIS } from './layout';
import { Shell, lit, localBox } from './props';

const W = 40, D = 18, LOBBY_H = 4.6, H = 25;

/** Hôtel de 7 étages : hall enterrable, ascenseur vers une toit-terrasse avec piscine et bar, chambre à louer (dormir = passer la nuit). */
export function buildHotel(ctx: Ctx) {
  const cx = 186, cz = 22;
  const g = new T.Group();
  const sh = new Shell(g);
  const wall = dayFill(0xe8dcc3, 0.7), trim = dayFill(0xf7f2e4, 0.6), brown = mat(0x4b3626);
  const marble = lit(0xe9e3d6, 0.5), carpet = lit(0x7a1f2b, 0.5);

  // hall
  g.add(box(W, 0.2, D, marble, 0, 0.1, 0, false));
  sh.wallX(wall, -W / 2, W / 2, D / 2, 0.5, LOBBY_H, 0, 6, 3.6);
  sh.wallX(wall, -W / 2, W / 2, -D / 2, 0.5, LOBBY_H);
  sh.wallZ(wall, -D / 2, D / 2, -W / 2, 0.5, LOBBY_H);
  sh.wallZ(wall, -D / 2, D / 2, W / 2, 0.5, LOBBY_H);
  g.add(box(W - 1, 0.2, D - 1, lit(0xf5efe0, 0.4), 0, LOBBY_H - 0.1, 0, false));
  // étages : bloc plein avec fenêtres instanciées
  g.add(box(W, H - LOBBY_H, D, wall, 0, (H + LOBBY_H) / 2, 0));
  g.add(box(W + 1.4, 0.6, D + 1.4, trim, 0, LOBBY_H + 0.2, 0));
  g.add(box(W + 1.0, 0.8, D + 1.0, trim, 0, H + 0.2, 0));
  const winGeo = new T.PlaneGeometry(1.6, 2.0);
  const rows = 6, cols = 12;
  const wins = new T.InstancedMesh(winGeo, windowMaterial, rows * cols * 2);
  const m = new T.Matrix4(), q = new T.Quaternion();
  let wi = 0;
  for (const face of [1, -1]) {
    q.setFromEuler(new T.Euler(0, face > 0 ? 0 : Math.PI, 0));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      m.compose(new T.Vector3((c - (cols - 1) / 2) * 3.2, LOBBY_H + 2.4 + r * 3.3, face * (D / 2 + 0.03)), q, new T.Vector3(1, 1, 1));
      wins.setMatrixAt(wi++, m);
    }
  }
  g.add(wins);
  // balcons filants
  for (let r = 0; r < rows; r++) g.add(box(W - 2, 0.15, 1.0, trim, 0, LOBBY_H + 1.2 + r * 3.3, D / 2 + 0.5, false));
  // auvent d'entrée + colonnes + porte tambour
  g.add(box(12, 0.5, 5, mat(0x1d3557), 0, LOBBY_H - 0.4, D / 2 + 2.5));
  for (const sx of [-1, 1]) g.add(cyl(0.3, 0.3, LOBBY_H - 0.5, trim, sx * 5.5, (LOBBY_H - 0.5) / 2, D / 2 + 4.4, 12));
  const revolving = new T.Group();
  for (let i = 0; i < 4; i++) {
    const blade = box(0.08, 2.8, 1.3, new T.MeshStandardMaterial({ color: 0xa8d8ff, transparent: true, opacity: 0.5 }), 0, 1.5, 0.65, false);
    const arm = new T.Group();
    arm.add(blade);
    arm.rotation.y = (i / 4) * Math.PI * 2;
    revolving.add(arm);
  }
  revolving.position.set(0, 0, D / 2 + 0.2);
  g.add(revolving);
  // grande enseigne
  const sign = new T.Mesh(new T.PlaneGeometry(26, 2.6), new T.MeshStandardMaterial({ map: signTexture('GRAND HÔTEL DES CIMES  ★★★★', '#0f1d3a', '#ffd23f', 1536, 160), emissive: 0xffffff, emissiveIntensity: 0.2 }));
  sign.position.set(0, H + 2.4, D / 2 - 0.2);
  g.add(sign);
  const signMat = sign.material as T.MeshStandardMaterial;
  signMat.emissiveMap = signMat.map;
  g.add(box(26.4, 0.3, 0.3, trim, 0, H + 3.9, D / 2 - 0.2), box(26.4, 0.3, 0.3, trim, 0, H + 0.9, D / 2 - 0.2));
  for (const sx of [-1, 1]) g.add(box(0.3, 3.3, 0.3, trim, sx * 13.1, H + 2.4, D / 2 - 0.2));

  // intérieur du hall
  g.add(box(10, 0.04, 8, carpet, 0, 0.22, 3, false));
  const desk = box(8, 1.3, 1.4, brown, -10, 0.85, -4.5);
  g.add(desk, box(8.4, 0.12, 1.8, mat(0xc9a13b, { metalness: 0.5 }), -10, 1.55, -4.5));
  for (const sx of [-1, 1]) g.add(box(2.6, 0.6, 1.2, lit(0x2d4a7a, 0.6), sx * 6 + 5, 0.5, 4.5), box(2.6, 1.0, 0.3, lit(0x2d4a7a, 0.6), sx * 6 + 5, 0.95, 5.0));
  for (const px of [-17, 17]) {
    g.add(cyl(0.45, 0.35, 0.8, mat(0xb26a3b), px, 0.5, 6.5, 10));
    g.add(sphere(0.9, mat(0x2f8f46), px, 1.7, 6.5, 8));
  }
  const chand = new T.Mesh(new T.IcosahedronGeometry(0.9, 1), new T.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffe2a0, emissiveIntensity: 1.2 }));
  chand.position.set(0, LOBBY_H - 1.2, 0);
  g.add(chand);
  // ascenseur
  g.add(box(3.4, 3.3, 0.3, lit(0x9aa3b2, 0.5), 14, 1.75, -D / 2 + 0.5));
  g.add(box(0.06, 3.0, 0.1, mat(0x333844), 14, 1.75, -D / 2 + 0.7));
  g.add(box(0.6, 0.9, 0.2, new T.MeshStandardMaterial({ color: 0x222, emissive: 0x4cff6a, emissiveIntensity: 1 }), 12, 1.5, -D / 2 + 0.55));

  // toit-terrasse
  const roof = new T.Group();
  roof.position.y = H;
  const deck = new T.MeshStandardMaterial({ color: 0xb08a5e, roughness: 0.9 });
  roof.add(box(W - 0.4, 0.15, D - 0.4, deck, 0, 0.07, 0, false));
  for (const [rx0, rx1, rz0, rz1] of [[-W / 2, W / 2, D / 2 - 0.2, D / 2], [-W / 2, W / 2, -D / 2, -D / 2 + 0.2], [-W / 2, -W / 2 + 0.2, -D / 2, D / 2], [W / 2 - 0.2, W / 2, -D / 2, D / 2]] as const) {
    const rail = new T.Mesh(new T.BoxGeometry(rx1 - rx0, 1.1, rz1 - rz0), new T.MeshStandardMaterial({ color: 0xa8d8ff, transparent: true, opacity: 0.45 }));
    rail.position.set((rx0 + rx1) / 2, 0.65, (rz0 + rz1) / 2);
    roof.add(rail);
    roof.add(box(rx1 - rx0 + 0.1, 0.1, rz1 - rz0 + 0.1, mat(0x2c3340), (rx0 + rx1) / 2, 1.2, (rz0 + rz1) / 2, false));
  }
  // piscine
  const poolRect = { x0: -13, x1: 3, z0: -3, z1: 6 };
  roof.add(box(poolRect.x1 - poolRect.x0 + 1, 0.3, poolRect.z1 - poolRect.z0 + 1, mat(0xf4f1e8), (poolRect.x0 + poolRect.x1) / 2, 0.15, (poolRect.z0 + poolRect.z1) / 2, false));
  const water = new T.Mesh(new T.PlaneGeometry(poolRect.x1 - poolRect.x0, poolRect.z1 - poolRect.z0), new T.MeshStandardMaterial({ color: 0x35c5e8, roughness: 0.1, metalness: 0.2, emissive: 0x0a4a66, emissiveIntensity: 0.5, transparent: true, opacity: 0.9 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set((poolRect.x0 + poolRect.x1) / 2, 0.33, (poolRect.z0 + poolRect.z1) / 2);
  roof.add(water);
  // transats, parasols
  const colors = [0xe63946, 0xf4a261, 0x2a9d8f, 0xfff3d6];
  for (let i = 0; i < 6; i++) {
    const lx = -12 + i * 2.6, lz = 8.0;
    const lounger = new T.Group();
    lounger.add(box(0.8, 0.14, 2.0, mat(colors[i % 4]), 0, 0.45, 0, false));
    const back = box(0.8, 0.14, 0.8, mat(colors[i % 4]), 0, 0.75, -1.0, false);
    back.rotation.x = 0.7;
    lounger.add(back);
    lounger.position.set(lx, 0.1, lz);
    roof.add(lounger);
  }
  for (const px of [-9, -1]) {
    roof.add(cyl(0.05, 0.05, 2.6, mat(0xdddddd), px, 1.4, 7.4, 6));
    const par = new T.Mesh(new T.ConeGeometry(1.8, 0.7, 12), mat(px < -5 ? 0xe63946 : 0xffd23f));
    par.position.set(px, 2.7, 7.4);
    par.castShadow = true;
    roof.add(par);
  }
  // bar
  roof.add(box(6, 1.1, 1.0, brown, 12, 0.7, 4.5), box(6.2, 0.1, 1.2, mat(0xc9a13b), 12, 1.3, 4.5, false));
  for (let i = 0; i < 4; i++) roof.add(cyl(0.22, 0.22, 0.7, mat(0xe63946), 10.2 + i * 1.2, 0.5, 6.0, 8));
  const bottles = new T.InstancedMesh(new T.CylinderGeometry(0.08, 0.08, 0.4, 6), new T.MeshStandardMaterial({ color: 0x7ee08a, emissive: 0x2a7a44, emissiveIntensity: 0.5 }), 8);
  for (let i = 0; i < 8; i++) {
    m.makeTranslation(10.2 + i * 0.55, 1.65, 3.8);
    bottles.setMatrixAt(i, m);
  }
  roof.add(bottles);
  // cabine d'ascenseur
  roof.add(box(5, 3.6, 4, wall, 14, 1.8, -5.5));
  roof.add(box(0.1, 2.6, 1.8, lit(0x9aa3b2, 0.5), 11.45, 1.4, -5.5, false));
  // guirlande lumineuse
  const festoon = new T.InstancedMesh(new T.SphereGeometry(0.1, 6, 5), new T.MeshBasicMaterial({ color: 0xffffff }), 40);
  for (let i = 0; i < 40; i++) {
    m.makeTranslation(-19 + i, 2.9 + Math.sin(i * 0.8) * 0.15, -8.4);
    festoon.setMatrixAt(i, m);
    festoon.setColorAt(i, new T.Color().setHSL(i / 40, 0.9, 0.7));
  }
  roof.add(festoon);
  g.add(roof);

  // placement : façade vers l'avenue (nord)
  g.position.set(cx, 0, cz);
  g.rotation.y = Math.PI;
  addRoof(ctx, g, -W / 2, W / 2, -D / 2, D / 2, H);
  addRoof(ctx, g, -6, 6, D / 2, D / 2 + 5, LOBBY_H - 0.65); // auvent d'entrée
  ctx.scene.add(g);
  sh.commit(ctx);
  // pas de boîte pleine sur l'empreinte (elle bloquerait le hall) : seuls les murs du hall ont une collision
  // garde-corps et mobilier de la terrasse : obstacles en l'air (base à la hauteur du toit), sinon ils fermaient la porte
  // tambour au rez-de-chaussée (tout ce qui est au-dessus du toit descendait jusqu'au sol)
  const rails: [number, number, number, number][] = [[-W / 2, W / 2, D / 2 - 0.3, D / 2], [-W / 2, W / 2, -D / 2, -D / 2 + 0.3], [-W / 2, -W / 2 + 0.3, -D / 2, D / 2], [W / 2 - 0.3, W / 2, -D / 2, D / 2]];
  rails.forEach(([a, b, c, d]) => {
    const bx = localBox(ctx, g, a, b, c, d, H + 3, H);
    bx.enabled = true;
  });
  localBox(ctx, g, 11.5, 16.5, -7.6, -3.4, H + 4, H); // cabine
  localBox(ctx, g, 8.5, 15.5, 4.0, 5.0, H + 1.6, H); // bar
  for (let i = 0; i < 6; i++) localBox(ctx, g, -12.5 + i * 2.6, -11.5 + i * 2.6, 6.9, 9.1, H + 0.9, H);

  // hauteur du sol sur la terrasse (uniquement quand le joueur est déjà en haut)
  const inv = new T.Matrix4();
  ctx.groundHeights.push((x, z) => {
    if (ctx.player.pos.y < H - 3) return null;
    inv.copy(g.matrixWorld).invert();
    const l = new T.Vector3(x, 0, z).applyMatrix4(inv);
    return Math.abs(l.x) < W / 2 && Math.abs(l.z) < D / 2 ? H + 0.15 : null;
  });

  // interactions
  const elevator = g.localToWorld(new T.Vector3(12, 0, -D / 2 + 2.5));
  const roofSpot = g.localToWorld(new T.Vector3(8.5, H + 0.15, -3.5));
  const roofExit = g.localToWorld(new T.Vector3(11.7, H + 0.15, -5.5));
  ctx.interactables.push({
    pos: elevator, radius: 4.2, label: () => 'Ascenseur : toit-terrasse',
    action: () => {
      ctx.player.teleportTo(roofSpot.x, H + 0.15, roofSpot.z, Math.PI + 0.3);
      ctx.sfx.melody([784, 988], 0.12);
      ctx.hud.toast('🛗 Bienvenue au rooftop — la vue est splendide !', 3500);
      ctx.game.visit('hotel', '🏨', 'L\'hôtel');
    },
  });
  ctx.interactables.push({
    pos: roofExit, radius: 4, label: () => 'Redescendre au rez-de-chaussée',
    action: () => {
      ctx.player.teleportTo(elevator.x, 0, elevator.z + (cz > 0 ? -2.2 : 2.2), 0);
      ctx.sfx.melody([988, 784], 0.12);
    },
  });
  const desk2 = g.localToWorld(new T.Vector3(-10, 0, -2.5));
  ctx.interactables.push({
    pos: desk2, radius: 4.5, label: () => 'Louer une chambre (dormir jusqu\'à 7 h)',
    action: () => {
      ctx.env.hour = 7;
      ctx.hud.say('Réception', 'Chambre 304, vue sur la montagne. Bonne nuit… et bon matin ! Il est maintenant 7 h.', 4500);
      ctx.sfx.melody([523, 440, 392, 330], 0.3);
      ctx.game.visit('hotel', '🏨', 'L\'hôtel');
    },
  });
  ctx.npcSpawns.push(
    { pos: g.localToWorld(new T.Vector3(-10, 0.2, -5.7)), yaw: Math.PI, name: 'Hélène', role: 'Réceptionniste', lines: ['Bienvenue au Grand Hôtel des Cimes ! Le rooftop est accessible par l\'ascenseur, au fond du hall.', 'Les chambres ont toutes vue sur le village ou la montagne.'], anim: 'emote-yes', radius: 5 },
    { pos: g.localToWorld(new T.Vector3(14, H + 0.15, 6.0)), yaw: Math.PI, name: 'Julien', role: 'Barman', lines: ['Un mocktail de saison ? Orange sanguine, gingembre, une pointe de neige.', 'Du toit, on voit même le circuit et la montgolfière !'], anim: 'holding-both', radius: 5 },
    { pos: g.localToWorld(new T.Vector3(-6, 0.2, 5)), yaw: Math.PI + 1, name: 'M. Dubois', role: 'Client', lines: ['J\'attends mon taxi. Ou le train. Je ne sais plus.'], anim: 'idle', radius: 4 },
  );
  ctx.updaters.push((dt, t) => {
    revolving.rotation.y += dt * 0.6;
    water.position.y = H - H + 0.33 + Math.sin(t * 2) * 0.01;
    signMat.emissiveIntensity = 0.15 + ctx.env.night * 1.2;
    chand.rotation.y += dt;
  });
  ctx.noTree.push({ minX: cx - 26, maxX: cx + 26, minZ: cz - 16, maxZ: cz + 22 });
  POIS.push({ x: cx, z: cz, icon: '🏨', name: 'Hôtel' });
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#e8dcc3';
    c.fillRect(cx - W / 2, cz - D / 2, W, D);
  });
  void canvasTex;
}
