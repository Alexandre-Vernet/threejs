import * as T from 'three';
import { Ctx, addRoof } from './context';
import { box, canvasTex, cyl, dayFill, mat, signTexture } from './kit';
import { POIS } from './layout';
import { Shell, lit } from './props';

const W = 34, D = 22, H = 14;
const SCREEN_W = 512, SCREEN_H = 288;

/** Courts-métrages dessinés en direct sur un canvas : route, espace, neige. */
function drawFilm(g: CanvasRenderingContext2D, t: number) {
  const w = SCREEN_W, h = SCREEN_H;
  g.clearRect(0, 0, w, h);
  const scene = Math.floor(t / 14) % 3;
  const k = t % 14;
  if (t < 1.5 || k < 1.6) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.font = 'bold 40px serif';
    g.textAlign = 'center';
    g.fillText(['LA ROUTE DU SOLEIL', 'LE GRAND VOYAGE', 'NEIGE ET COEUR'][scene], w / 2, h / 2);
    g.font = '18px serif';
    g.fillStyle = '#bbb';
    g.fillText('un film du Village', w / 2, h / 2 + 34);
    return;
  }
  if (scene === 0) {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#ff9a3c');
    sky.addColorStop(0.6, '#ffd89b');
    sky.addColorStop(1, '#f2a65a');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff3b0';
    g.beginPath();
    g.arc(360, 100 + Math.sin(t * 0.3) * 6, 38, 0, Math.PI * 2);
    g.fill();
    for (let layer = 0; layer < 3; layer++) {
      g.fillStyle = ['#b5651d', '#8a4b14', '#5e3210'][layer];
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, 150 + layer * 24 - Math.abs(Math.sin((x + t * (20 + layer * 30)) * 0.011 + layer)) * (50 - layer * 10));
      g.lineTo(w, h);
      g.fill();
    }
    g.fillStyle = '#2b2b2b';
    g.fillRect(0, 220, w, 70);
    g.fillStyle = '#ffd23f';
    for (let x = -40; x < w + 40; x += 60) g.fillRect(((x - t * 260) % (w + 80)) + 0, 252, 30, 5);
    // voiture
    const bob = Math.sin(t * 14) * 1.5;
    g.fillStyle = '#d62828';
    g.fillRect(180, 205 + bob, 110, 24);
    g.fillRect(205, 185 + bob, 60, 22);
    g.fillStyle = '#9fd3ff';
    g.fillRect(212, 190 + bob, 22, 14);
    g.fillRect(238, 190 + bob, 22, 14);
    g.fillStyle = '#111';
    for (const wx of [205, 265]) {
      g.beginPath();
      g.arc(wx, 231 + bob, 13, 0, Math.PI * 2);
      g.fill();
    }
  } else if (scene === 1) {
    g.fillStyle = '#05061a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    for (let i = 0; i < 90; i++) g.fillRect(((i * 97 + 1000 - t * (20 + (i % 5) * 25)) % w + w) % w, (i * 53) % h, (i % 3) + 1, (i % 3) + 1);
    const grad = g.createRadialGradient(400, 210, 10, 400, 210, 110);
    grad.addColorStop(0, '#9b5de5');
    grad.addColorStop(1, '#2b1a55');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(400, 210, 100, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f4a261';
    g.lineWidth = 6;
    g.beginPath();
    g.ellipse(400, 210, 150, 22, -0.4, 0, Math.PI * 2);
    g.stroke();
    // fusée
    const rx = 60 + k * 18, ry = 130 + Math.sin(t * 3) * 14;
    g.save();
    g.translate(rx, ry);
    g.rotate(0.15);
    g.fillStyle = '#e63946';
    g.fillRect(-40, -12, 70, 24);
    g.fillStyle = '#f1faee';
    g.beginPath();
    g.moveTo(30, -12);
    g.lineTo(58, 0);
    g.lineTo(30, 12);
    g.fill();
    g.fillStyle = '#4cc9f0';
    g.beginPath();
    g.arc(0, 0, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgba(255,${150 + Math.sin(t * 30) * 60},40,0.95)`;
    g.beginPath();
    g.moveTo(-40, -8);
    g.lineTo(-80 - Math.sin(t * 40) * 10, 0);
    g.lineTo(-40, 8);
    g.fill();
    g.restore();
  } else {
    g.fillStyle = '#1b2a49';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8f1ff';
    g.fillRect(0, 230, w, 70);
    // maisonnette
    g.fillStyle = '#8d5524';
    g.fillRect(190, 150, 130, 85);
    g.fillStyle = '#c1121f';
    g.beginPath();
    g.moveTo(180, 150);
    g.lineTo(255, 100);
    g.lineTo(330, 150);
    g.fill();
    g.fillStyle = '#ffd23f';
    g.fillRect(215, 175, 30, 28);
    g.fillRect(268, 175, 30, 28);
    for (let i = 0; i < 120; i++) {
      const x = ((i * 71 + Math.sin(t + i) * 12) % w + w) % w;
      const y = ((i * 37 + t * (30 + (i % 4) * 14)) % h + h) % h;
      g.fillStyle = '#fff';
      g.fillRect(x, y, 3, 3);
    }
    // cœur qui bat
    const s = 1 + Math.sin(t * 5) * 0.12;
    g.save();
    g.translate(255, 60);
    g.scale(s, s);
    g.fillStyle = '#ff4d6d';
    g.beginPath();
    g.moveTo(0, 20);
    g.bezierCurveTo(-40, -10, -20, -40, 0, -18);
    g.bezierCurveTo(20, -40, 40, -10, 0, 20);
    g.fill();
    g.restore();
    if (k > 10) {
      g.fillStyle = '#fff';
      g.font = 'bold 44px serif';
      g.textAlign = 'center';
      g.fillText('FIN', w / 2, 270);
    }
  }
}

const SOUNDTRACK = [
  [392, 440, 494, 587, 494, 440, 392, 330],
  [262, 330, 392, 523, 392, 330, 262, 196],
  [440, 523, 659, 523, 440, 392, 349, 330],
];

/** Cinéma Art déco : marquise lumineuse, affiches, hall avec confiserie, salle de 40 fauteuils et projection animée. */
export function buildCinema(ctx: Ctx) {
  const cx = -67, cz = 20;
  const g = new T.Group();
  const sh = new Shell(g);
  const wall = dayFill(0xe9d9b8, 0.7), gold = mat(0xd4af37, { metalness: 0.3, roughness: 0.4, emissive: 0x6a5513, emissiveIntensity: 0.8 }), dark = mat(0x23202b);
  const inner = lit(0x5b1e2e, 0.6), ceiling = lit(0x2b1a22, 0.2);
  const floor = lit(0x40131f, 0.4);

  g.add(box(W, 0.2, D, floor, 0, 0.1, 0, false));
  // murs : façade (porte 5 m), fond, côtés, cloison hall/salle (porte 4 m)
  sh.wallX(wall, -W / 2, W / 2, D / 2, 0.5, H, 0, 5);
  sh.wallX(wall, -W / 2, W / 2, -D / 2, 0.5, H);
  sh.wallZ(wall, -D / 2, D / 2, -W / 2, 0.5, H);
  sh.wallZ(wall, -D / 2, D / 2, W / 2, 0.5, H);
  sh.wallX(inner, -W / 2 + 0.3, W / 2 - 0.3, 3, 0.4, H - 4, 0, 4.5);
  sh.wall(wall, -W / 2, W / 2, -D / 2, D / 2, H, H + 0.4, false); // toit plat
  g.add(box(W - 1, 0.2, D - 1, ceiling, 0, H - 0.3, 0, false));
  // décor Art déco : pilastres et gradins sur la façade
  for (const sx of [-1, 1]) {
    g.add(box(2, H + 4, 1, gold, sx * (W / 2 - 1.2), (H + 4) / 2, D / 2 + 0.5));
    g.add(box(1.4, H + 7, 0.8, gold, sx * (W / 2 - 3.4), (H + 7) / 2, D / 2 + 0.45));
  }
  g.add(box(W - 8, 2.6, 0.8, wall, 0, H + 1.3, D / 2 + 0.3));
  // enseigne verticale « CINÉMA »
  const sign = new T.Mesh(
    new T.PlaneGeometry(3.4, 15),
    new T.MeshStandardMaterial({
      map: canvasTex(128, 512, (c, w, h) => {
        c.fillStyle = '#10111a';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#ff3b6b';
        c.font = 'bold 74px "Segoe UI", sans-serif';
        c.textAlign = 'center';
        [...'CINÉMA'].forEach((ch, i) => c.fillText(ch, w / 2, 76 + i * 78));
      }),
      emissive: 0xffffff, emissiveIntensity: 0,
    }),
  );
  sign.position.set(0, H + 4, D / 2 + 1.1);
  g.add(sign);
  const signMat = sign.material as T.MeshStandardMaterial;
  signMat.emissiveMap = signMat.map;
  // marquise au-dessus de l'entrée
  g.add(box(14, 0.7, 3.4, dark, 0, 5.6, D / 2 + 1.7));
  const marqueeTex = signTexture('LE LUMIÈRE — SÉANCE EN COURS', '#7b0f1f', '#ffd23f', 1024, 96);
  const marquee = new T.Mesh(new T.PlaneGeometry(13.2, 1.1), new T.MeshStandardMaterial({ map: marqueeTex, emissive: 0xffffff, emissiveMap: marqueeTex, emissiveIntensity: 0.8 }));
  marquee.position.set(0, 5.6, D / 2 + 3.45);
  g.add(marquee);
  const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.11, 6, 5), new T.MeshBasicMaterial({ color: 0xffffff }), 36);
  const mm = new T.Matrix4();
  for (let i = 0; i < 36; i++) {
    const u = i / 35;
    mm.makeTranslation(-6.8 + u * 13.6, 6.05 + (i % 2) * 0.0, D / 2 + 3.45 + 0.1);
    bulbs.setMatrixAt(i, mm);
    bulbs.setColorAt(i, new T.Color().setHSL((i * 0.07) % 1, 1, 0.65));
  }
  g.add(bulbs);
  for (const sx of [-1, 1]) g.add(cyl(0.18, 0.18, 5.6, gold, sx * 6.6, 2.8, D / 2 + 3.3, 8));
  // affiches (côté de l'entrée)
  const posters = [
    { t: 'LA ROUTE DU SOLEIL', c: '#ff9a3c', s: 'Un road-movie flamboyant. ★★★★' },
    { t: 'LE GRAND VOYAGE', c: '#5e60ce', s: 'Aux confins de la galaxie. ★★★★★' },
    { t: 'NEIGE ET COEUR', c: '#4cc9f0', s: 'Une romance sous la neige. ★★★' },
  ];
  posters.forEach((p, i) => {
    const px = (i - 1) * 9 + (i === 1 ? 0 : 0);
    const tex = canvasTex(128, 190, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, p.c);
      gr.addColorStop(1, '#10111a');
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      c.font = 'bold 15px serif';
      c.textAlign = 'center';
      p.t.split(' ').forEach((word, k) => c.fillText(word, w / 2, 40 + k * 20));
      c.fillStyle = 'rgba(255,255,255,0.8)';
      c.beginPath();
      c.arc(w / 2, 130, 26, 0, Math.PI * 2);
      c.fill();
    });
    const frame = box(2.6, 3.8, 0.12, gold, px === 0 ? 0 : px, 8.2 - 3.3 + 0.1, D / 2 + 0.3);
    const pm = new T.Mesh(new T.PlaneGeometry(2.3, 3.5), new T.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
    pm.position.set(frame.position.x, frame.position.y, D / 2 + 0.38);
    // les affiches sont accrochées de part et d'autre de la porte (x = ±8, ±12.5, 0 plus haut)
    const posX = [-9.5, 9.5, -13][i];
    frame.position.x = posX;
    pm.position.x = posX;
    frame.position.y = 3.0 + (i === 2 ? 0 : 0);
    pm.position.y = 3.0;
    g.add(frame, pm);
  });

  // hall : confiserie + borne à pop-corn
  g.add(box(9, 1.2, 1.6, mat(0x6b4226), -8, 0.7, 7.5));
  g.add(box(9.2, 0.15, 1.8, gold, -8, 1.35, 7.5));
  const popcorn = new T.Group();
  popcorn.add(box(1.3, 2.0, 1.3, mat(0xd62828), 0, 1.0, 0));
  popcorn.add(box(1.5, 0.5, 1.5, mat(0xfff3b0, { emissive: 0xffe066, emissiveIntensity: 0.6 }), 0, 2.2, 0));
  popcorn.position.set(-10.5, 1.4, 7.5);
  g.add(popcorn);
  g.add(box(2.2, 3.4, 0.2, lit(0x1b1f3a, 0.7), 11, 2.2, 7.5));
  g.add(box(3.2, 0.1, 3.2, new T.MeshStandardMaterial({ color: 0x8b1e2d, emissive: 0x2a0810, emissiveIntensity: 0.4 }), 0, 0.22, 7.2, false));
  const lustre = new T.Mesh(new T.SphereGeometry(0.7, 12, 10), new T.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffe2a0, emissiveIntensity: 1.2 }));
  lustre.position.set(0, H - 4.2, 7);
  g.add(lustre);

  // salle : écran, rideaux, fauteuils
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = SCREEN_W;
  screenCanvas.height = SCREEN_H;
  const sctx = screenCanvas.getContext('2d')!;
  const screenTex = new T.CanvasTexture(screenCanvas);
  screenTex.colorSpace = T.SRGBColorSpace;
  const idle = () => {
    sctx.fillStyle = '#0c0c12';
    sctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    sctx.fillStyle = '#ffd23f';
    sctx.font = 'bold 44px serif';
    sctx.textAlign = 'center';
    sctx.fillText('BIENTÔT', SCREEN_W / 2, SCREEN_H / 2 - 4);
    sctx.font = '22px serif';
    sctx.fillStyle = '#eee';
    sctx.fillText('Lancez la séance depuis le fond de la salle', SCREEN_W / 2, SCREEN_H / 2 + 36);
    screenTex.needsUpdate = true;
  };
  idle();
  const screen = new T.Mesh(new T.PlaneGeometry(20, 20 * (SCREEN_H / SCREEN_W)), new T.MeshStandardMaterial({ map: screenTex, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 1.0, roughness: 0.6 }));
  screen.position.set(0, 6.4, -D / 2 + 0.5);
  g.add(screen);
  for (const sx of [-1, 1]) g.add(box(2.4, 9, 1, mat(0x8b1e2d), sx * 11.8, 5.2, -D / 2 + 1));
  g.add(box(25, 1.2, 1, mat(0x8b1e2d), 0, 10.4, -D / 2 + 1));
  const seatGeo = new T.BoxGeometry(1.0, 0.5, 0.9);
  const seatBack = new T.BoxGeometry(1.0, 0.9, 0.2);
  const seats = new T.InstancedMesh(seatGeo, lit(0xb3122b, 0.6), 40);
  const backs = new T.InstancedMesh(seatBack, lit(0xb3122b, 0.6), 40);
  let si = 0;
  const seatPos: T.Vector3[] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) {
    const sx = (c - 4.5) * 1.5 + (c >= 5 ? 0.9 : -0.9), sz = -2 + r * 2.2 - 0 + 0.5 * 0;
    mm.makeTranslation(sx, 0.55, sz);
    seats.setMatrixAt(si, mm);
    mm.makeTranslation(sx, 1.05, sz + 0.5);
    backs.setMatrixAt(si, mm);
    seatPos.push(new T.Vector3(sx, 0.2, sz));
    si++;
  }
  g.add(seats, backs);

  // projecteur lumineux dans la salle pendant la séance
  const beam = new T.Mesh(new T.ConeGeometry(4.5, 14, 16, 1, true), new T.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
  beam.position.set(0, 7, 3.4);
  beam.rotation.x = -Math.PI / 2 - 0.0;
  beam.scale.set(1.4, 1, 0.5);
  beam.rotation.x = Math.PI / 2;
  beam.position.set(0, 6.3, 4.0);
  g.add(beam);

  // placement : façade vers la route (nord de l'avenue ouest) = -z monde → yaw π
  g.position.set(cx, 0, cz);
  g.rotation.y = Math.PI;
  addRoof(ctx, g, -W / 2, W / 2, -D / 2, D / 2, H);
  addRoof(ctx, g, -7, 7, D / 2, D / 2 + 3.4, 5.25); // sous la marquise
  ctx.scene.add(g);
  sh.commit(ctx);
  ctx.colliders.addBox(cx + 5, cx + 6.6, cz + 0.8, cz + 2.8, 2); // confiserie (monde, symétrie yaw π)

  // interactions
  const lobby = g.localToWorld(new T.Vector3(0, 0, 8));
  ctx.interactables.push({
    pos: lobby.clone(), radius: 4.5, label: () => 'Acheter du pop-corn 🍿',
    action: () => {
      ctx.effects.puff(g.localToWorld(new T.Vector3(-10.5, 3, 7.5)), 0xfff3b0, 14);
      ctx.hud.toast('🍿 Un grand pop-corn, bien salé ! Miam.', 2500);
      ctx.sfx.pop();
      ctx.game.visit('cinema', '🎬', 'Le cinéma');
    },
  });
  ctx.interactables.push({
    pos: g.localToWorld(new T.Vector3(0, 0, D / 2 + 3)), radius: 9, label: () => 'Lire les affiches',
    action: () => {
      const p = posters[Math.floor(Math.random() * posters.length)];
      ctx.hud.say('Affiche du Lumière', `${p.t} — ${p.s}`, 4500);
      ctx.game.visit('cinema', '🎬', 'Le cinéma');
    },
  });

  // séance
  let playing = false, ft = 0, notes = 0;
  const seatCenter = g.localToWorld(seatPos[24].clone().add(new T.Vector3(0.75, 0, 0)));
  ctx.interactables.push({
    pos: g.localToWorld(new T.Vector3(0, 0, 0.5)), radius: 6.5,
    label: () => (playing ? null : 'Lancer la séance et s\'installer'),
    action: () => {
      playing = true;
      ft = 0;
      notes = 0;
      ctx.player.sitAt(seatCenter, Math.PI); // face à l'écran (le fond de la salle est au sud en coordonnées monde)
      ctx.hud.toast('🎬 La séance commence… (bougez pour vous lever)', 3500);
      ctx.game.visit('cinema', '🎬', 'Le cinéma');
    },
  });
  ctx.updaters.push((dt, t) => {
    signMat.emissiveIntensity = 0.1 + ctx.env.night * 1.3;
    bulbs.visible = ctx.env.night > 0.2 || playing || Math.sin(t * 2) > -2;
    (beam.material as T.MeshBasicMaterial).opacity += ((playing ? 0.07 : 0) - (beam.material as T.MeshBasicMaterial).opacity) * Math.min(1, dt * 3);
    if (!playing) return;
    ft += dt;
    drawFilm(sctx, ft);
    screenTex.needsUpdate = true;
    if (ft > notes * 1.7 && notes < 25) {
      ctx.sfx.melody(SOUNDTRACK[Math.floor(notes / 8) % 3].slice(0, 4), 0.35, lobby);
      notes += 1;
      if (notes % 2 === 0) ctx.sfx.melody(SOUNDTRACK[Math.floor(ft / 14) % 3].slice(4), 0.35, lobby);
    }
    if (ft > 42) {
      playing = false;
      idle();
      ctx.hud.toast('🎬 Fin du film — applaudissements !', 3000);
      ctx.sfx.ding();
    }
  });
  ctx.npcSpawns.push(
    { pos: g.localToWorld(new T.Vector3(-8, 0.2, 9)), yaw: Math.PI + 0.2, name: 'Rita', role: 'Ouvreuse', lines: ['Bienvenue au Lumière ! La salle est au fond, la séance dure moins d\'une minute (budget oblige).', 'Pas de portable pendant la séance, s\'il vous plaît.'], anim: 'idle', radius: 5 },
    { pos: g.localToWorld(new T.Vector3(3, 0.2, 9.4)), yaw: Math.PI, name: 'Marcel', role: 'Projectionniste', lines: ['Je projette des films depuis quarante ans. Le numérique, c\'est moins romantique que la pellicule.', 'Ce soir : trois courts métrages d\'avant-garde !'], anim: 'emote-yes', radius: 5 },
  );
  ctx.noTree.push({ minX: cx - 24, maxX: cx + 24, minZ: cz - 14, maxZ: cz + 18 });
  POIS.push({ x: cx, z: cz, icon: '🎬', name: 'Cinéma' });
  ctx.landmarks.set('cinema', { x: cx, z: cz });
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#8b1e2d';
    c.fillRect(cx - W / 2, cz - D / 2, W, D);
  });
}
