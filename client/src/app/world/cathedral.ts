import * as T from 'three';
import { Ctx, addRoof } from './context';
import { box, canvasTex, cyl, dayFill, gableRoof, mat, roofTexture } from './kit';
import { POIS, SITES } from './layout';
import { addBench, Shell, lit } from './props';
import { pavementMaterial, slab } from './terrain';

const TWO_PI = Math.PI * 2;

/** Vitrail : mosaïque de verres colorés, optionnellement circulaire (rosace). */
const stainedGlass = (w: number, h: number, round = false) =>
  canvasTex(round ? 256 : 128, 256, (c, cw, ch) => {
    c.fillStyle = '#1a1230';
    c.fillRect(0, 0, cw, ch);
    const colors = ['#e63946', '#f4a261', '#ffd23f', '#2a9d8f', '#4361ee', '#9b5de5', '#ef476f'];
    if (round) {
      const n = 16;
      for (let ring = 0; ring < 3; ring++) {
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * TWO_PI, a1 = ((i + 1) / n) * TWO_PI;
          c.fillStyle = colors[(i + ring * 3) % colors.length];
          c.beginPath();
          c.arc(cw / 2, ch / 2, 120 - ring * 36, a0, a1);
          c.arc(cw / 2, ch / 2, 120 - ring * 36 - 32, a1, a0, true);
          c.closePath();
          c.fill();
        }
      }
      c.fillStyle = '#ffd23f';
      c.beginPath();
      c.arc(cw / 2, ch / 2, 16, 0, TWO_PI);
      c.fill();
    } else {
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 3; x++) {
          c.fillStyle = colors[(x * 3 + y * 2) % colors.length];
          c.fillRect(x * 40 + 4, y * 30 + 24 + (x === 1 ? 0 : 10) * 0, 34, 26);
        }
      }
      c.fillStyle = '#e63946';
      c.beginPath();
      c.arc(cw / 2, 28, 18, Math.PI, 0);
      c.fill();
    }
    void w;
    void h;
  });

/** Cathédrale gothique enterrable : nef, transept, deux tours, rosace, vitraux, bancs, autel, orgue, cierges. */
export function buildCathedral(ctx: Ctx) {
  const { x, z } = SITES.cathedral;
  const g = new T.Group();
  const sh = new Shell(g);
  const stone = dayFill(0xd8d0bd, 0.55), dark = mat(0x8d8574), inside = lit(0xe9e2d0, 0.5);
  const roofMat = new T.MeshStandardMaterial({ map: roofTexture('#4d5b66'), roughness: 0.8 });
  const glassTex = stainedGlass(1.5, 4);
  const glassMat = new T.MeshStandardMaterial({ map: glassTex, emissive: 0xffffff, emissiveMap: glassTex, emissiveIntensity: 0.6, side: T.DoubleSide });
  const roseTex = stainedGlass(8, 8, true);
  const roseMat = new T.MeshStandardMaterial({ map: roseTex, emissive: 0xffffff, emissiveMap: roseTex, emissiveIntensity: 0.6, transparent: true });

  const NW = 9, NZ0 = -30, NZ1 = 26, H = 18, T_ = 0.9;
  // sol
  const floorTex = canvasTex(128, 128, (c, w, h) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      c.fillStyle = (i + j) % 2 ? '#c9bfa6' : '#8d8470';
      c.fillRect((i * w) / 4, (j * h) / 4, w / 4, h / 4);
    }
  });
  floorTex.repeat.set(10, 22);
  g.add(box(2 * NW + 40, 0.2, 90, new T.MeshStandardMaterial({ map: floorTex, emissive: 0xffffff, emissiveMap: floorTex, emissiveIntensity: 0.12 }), 0, 0.1, -2, false));
  // murs de la nef (latéraux) avec baies
  const TZ0 = -14, TZ1 = 2, TX = 20, TH = 16;
  // les murs de la nef s'ouvrent sur le transept par de grands arcs (12 m de haut)
  sh.wallZ(stone, NZ0, NZ1, -NW, T_, H, (TZ0 + TZ1) / 2, TZ1 - TZ0, 12);
  sh.wallZ(stone, NZ0, NZ1, NW, T_, H, (TZ0 + TZ1) / 2, TZ1 - TZ0, 12);
  sh.wallX(stone, -NW, NW, NZ0, T_, H); // chevet
  // bras du transept
  sh.wallX(stone, -TX, -NW, TZ1, T_, TH);
  sh.wallX(stone, -TX, -NW, TZ0, T_, TH);
  sh.wallZ(stone, TZ0, TZ1, -TX, T_, TH);
  sh.wallX(stone, NW, TX, TZ1, T_, TH);
  sh.wallX(stone, NW, TX, TZ0, T_, TH);
  sh.wallZ(stone, TZ0, TZ1, TX, T_, TH);
  // façade : murs entre les tours + portail
  sh.wallX(stone, -6, 6, NZ1, 1.6, 26, 0, 5, 8.5);
  // tours (pleines au rez-de-chaussée, creuses en haut visuellement)
  for (const sx of [-1, 1]) {
    sh.wall(stone, sx > 0 ? 6 : -16.5, sx > 0 ? 16.5 : -6, NZ1, NZ1 + 10, 0, 46);
    const spire = new T.Mesh(new T.ConeGeometry(7.4, 22, 8), roofMat);
    spire.position.set(sx * 11.25, 46 + 11, NZ1 + 5);
    spire.rotation.y = Math.PI / 8;
    spire.castShadow = true;
    g.add(spire);
    for (const cx of [-3.4, 3.4]) for (const cz of [-3.4, 3.4]) g.add(box(0.9, 4.5, 0.9, dark, sx * 11.25 + cx, 48.2, NZ1 + 5 + cz));
    const bell = new T.Mesh(new T.CylinderGeometry(0.7, 1.5, 2.2, 12), mat(0xc9a13b, { metalness: 0.7, roughness: 0.4 }));
    bell.position.set(sx * 11.25, 47.5, NZ1 + 5);
    g.add(bell);
    // fenêtres en lancette des tours
    for (let k = 0; k < 4; k++) {
      const wv = new T.Mesh(new T.PlaneGeometry(1.4, 4), glassMat);
      wv.position.set(sx * 11.25, 8 + k * 9, NZ1 + 10.03);
      g.add(wv);
    }
    g.add(box(0.3, 3, 0.3, mat(0xd4af37), sx * 11.25, 46 + 22 + 1.5, NZ1 + 5));
  }
  // portail et rosace
  g.add(box(6.6, 0.6, 1.8, dark, 0, 8.7, NZ1 + 0.2));
  const rose = new T.Mesh(new T.CircleGeometry(4.2, 32), roseMat);
  rose.position.set(0, 16.5, NZ1 + 0.85);
  g.add(rose);
  g.add(box(9.4, 0.5, 1.2, dark, 0, 11.9, NZ1 + 0.3));
  const gable = new T.Shape();
  gable.moveTo(-6.2, 0);
  gable.lineTo(6.2, 0);
  gable.lineTo(0, 8);
  gable.closePath();
  const gm = new T.Mesh(new T.ExtrudeGeometry(gable, { depth: 1.6, bevelEnabled: false }), stone);
  gm.position.set(0, 26, NZ1 - 0.8);
  gm.castShadow = true;
  g.add(gm);
  for (let k = 0; k < 4; k++) g.add(box(10 - k * 0.8, 0.3, 1.1, dark, 0, 0.15 + k * 0.3, NZ1 + 2.3 - k * 0.7)); // marches
  // toitures
  // la toiture s'arrête 0,2 m avant la face de la façade : son pignon ardoise coïncidait avec elle et scintillait
  const nave = gableRoof(NZ1 - NZ0 - 0.4, 2 * NW, 8, roofMat, 0.8);
  nave.rotation.y = Math.PI / 2;
  nave.position.set(0, H, (NZ0 + NZ1) / 2);
  g.add(nave);
  const trans = gableRoof(2 * TX, TZ1 - TZ0, 5, roofMat, 0.6);
  trans.position.set(0, TH, (TZ0 + TZ1) / 2);
  g.add(trans);
  // flèche de la croisée
  const croisee = new T.Mesh(new T.ConeGeometry(2.2, 18, 8), roofMat);
  croisee.position.set(0, H + 8 + 9, (TZ0 + TZ1) / 2);
  croisee.castShadow = true;
  g.add(croisee);
  g.add(box(0.2, 2.4, 0.2, mat(0xd4af37), 0, H + 8 + 19, (TZ0 + TZ1) / 2));
  g.add(box(1.2, 0.2, 0.2, mat(0xd4af37), 0, H + 8 + 19.6, (TZ0 + TZ1) / 2));
  // arcs-boutants décoratifs
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) {
    g.add(box(1.2, H - 3, 1.2, stone, sx * (NW + 4.4), (H - 3) / 2, NZ0 + 6 + k * 10));
    const diag = box(0.55, 0.55, 6.6, dark, sx * (NW + 2.5), H - 3.2, NZ0 + 6 + k * 10);
    diag.rotation.set(0, Math.PI / 2, 0);
    diag.rotation.order = 'YXZ';
    diag.rotation.z = sx * 0.55;
    g.add(diag);
  }
  // vitraux sur les murs de la nef (intérieur + extérieur) et du transept
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      for (const side of [-1, 1]) {
        const wv = new T.Mesh(new T.PlaneGeometry(2.6, 8), glassMat);
        wv.position.set(sx * (NW + (side > 0 ? 0.48 : -0.48)), 9.5, NZ0 + 6 + k * 10);
        wv.rotation.y = sx * (side > 0 ? 1 : -1) * Math.PI / 2;
        g.add(wv);
      }
    }
  }
  const apse = new T.Mesh(new T.PlaneGeometry(6, 11), glassMat);
  apse.position.set(0, 9, NZ0 + 0.5);
  g.add(apse);

  // intérieur : tapis, bancs, autel, orgue, cierges
  g.add(box(3, 0.04, NZ1 - NZ0 - 6, new T.MeshStandardMaterial({ color: 0x8b1e2d, emissive: 0x3a0810, emissiveIntensity: 0.4 }), 0, 0.22, (NZ0 + NZ1) / 2 + 2, false));
  const pewGeo = new T.BoxGeometry(3.4, 0.5, 0.7);
  const backGeo = new T.BoxGeometry(3.4, 1.0, 0.12);
  const pews = new T.InstancedMesh(pewGeo, lit(0x7a4f2a, 0.5), 28);
  const backs = new T.InstancedMesh(backGeo, lit(0x7a4f2a, 0.5), 28);
  const m = new T.Matrix4();
  let pi = 0;
  for (let r = 0; r < 14; r++) for (const sx of [-1, 1]) {
    const pz = 20 - r * 2.4;
    m.makeTranslation(sx * 3.6, 0.5, pz);
    pews.setMatrixAt(pi, m);
    m.makeTranslation(sx * 3.6, 0.9, pz - 0.35);
    backs.setMatrixAt(pi, m);
    pi++;
  }
  g.add(pews, backs);
  // autel
  g.add(box(5, 1.2, 2, mat(0xe8e2d2), 0, 0.8, NZ0 + 5));
  g.add(box(5.4, 0.2, 2.4, mat(0xc9a13b, { metalness: 0.5 }), 0, 1.5, NZ0 + 5));
  g.add(box(0.3, 3.2, 0.3, mat(0xd4af37, { metalness: 0.6 }), 0, 3.0, NZ0 + 5));
  g.add(box(1.6, 0.3, 0.3, mat(0xd4af37, { metalness: 0.6 }), 0, 3.8, NZ0 + 5));
  g.add(box(6, 0.4, 3, dark, 0, 0.4, NZ0 + 5));
  // orgue en tribune
  g.add(box(14, 0.3, 3.5, mat(0x6d4a2b), 0, 6.0, NZ1 - 2.2));
  for (let i = 0; i < 17; i++) {
    const h = 3 + Math.abs(Math.sin(i * 0.7)) * 4.5;
    g.add(cyl(0.2, 0.2, h, mat(0xc9ced6, { metalness: 0.8, roughness: 0.3 }), -6.4 + i * 0.8, 6.2 + h / 2, NZ1 - 0.5, 8));
  }
  // cierges
  const flameMat = new T.MeshBasicMaterial({ color: 0xffb347 });
  const candleCount = 24;
  const candles = new T.InstancedMesh(new T.CylinderGeometry(0.07, 0.07, 0.4, 6), mat(0xfff3d6), candleCount);
  const flames = new T.InstancedMesh(new T.SphereGeometry(0.08, 6, 5), flameMat, candleCount);
  const lightMask: boolean[] = [];
  const candlePos: T.Vector3[] = [];
  for (let i = 0; i < candleCount; i++) {
    const cx = -NW + 1.4 + (i % 6) * 0.45, cz = -4 + Math.floor(i / 6) * 0.5;
    candlePos.push(new T.Vector3(cx, 0.9, cz));
    lightMask.push(i < 8);
  }
  g.add(box(3.2, 0.7, 2.4, dark, -NW + 2.7, 0.35, -3));
  g.add(candles, flames);
  const refreshCandles = () => {
    candlePos.forEach((p, i) => {
      m.makeTranslation(p.x, p.y, p.z);
      candles.setMatrixAt(i, m);
      m.makeTranslation(p.x, p.y + (lightMask[i] ? 0.28 : -50), p.z);
      flames.setMatrixAt(i, m);
    });
    candles.instanceMatrix.needsUpdate = true;
    flames.instanceMatrix.needsUpdate = true;
  };
  refreshCandles();

  // plafonds (la face intérieure des toits est invisible : on ajoute des plans doubles faces)
  const vault = lit(0xcfc6b0, 0.6);
  vault.side = T.DoubleSide;
  const ceilN = new T.Mesh(new T.PlaneGeometry(2 * NW, NZ1 - NZ0), vault);
  ceilN.rotation.x = Math.PI / 2;
  ceilN.position.set(0, H - 0.05, (NZ0 + NZ1) / 2);
  g.add(ceilN);
  const ceilT = new T.Mesh(new T.PlaneGeometry(2 * TX, TZ1 - TZ0), vault);
  ceilT.rotation.x = Math.PI / 2;
  ceilT.position.set(0, TH - 0.05, (TZ0 + TZ1) / 2);
  g.add(ceilT);
  // toit plat intérieur (ciel de nef) : voûte claire
  g.add(box(2 * NW - 1.6, 0.3, NZ1 - NZ0 - 1.6, inside, 0, H - 0.2, (NZ0 + NZ1) / 2, false));

  g.position.set(x, 0, z);
  // nef et transept couverts ; le dallage (parvis compris) ne laisse pas passer l'herbe
  addRoof(ctx, g, -NW, NW, NZ0, NZ1, H);
  addRoof(ctx, g, -TX, TX, TZ0, TZ1, TH);
  ctx.pavedAreas.push({ minX: x - NW - 20, maxX: x + NW + 20, minZ: z - 47, maxZ: z + 43 });
  ctx.scene.add(g);
  sh.commit(ctx);
  // décor extérieur : parvis dallé, statues, bancs, lampadaires, chemin vers le parc
  const pave = pavementMaterial();
  ctx.scene.add(slab([[x - 28, z + NZ1 + 11], [x + 28, z + NZ1 + 11], [x + 28, z + NZ1 + 36], [x - 28, z + NZ1 + 36]], 0.1, pave));
  ctx.scene.add(slab([[x - 3.5, z + NZ1 + 36], [x + 3.5, z + NZ1 + 36], [x + 3.5, z + NZ1 + 62], [x - 3.5, z + NZ1 + 62]], 0.1, pave));
  ctx.pavedAreas.push({ minX: x - 30, maxX: x + 30, minZ: z + NZ1 + 10, maxZ: z + NZ1 + 64 });
  ctx.noTree.push({ minX: x - 34, maxX: x + 34, minZ: z + NZ0 - 6, maxZ: z + NZ1 + 66 });
  for (const sx of [-1, 1]) {
    // statues de saints sur piédestal
    const st = new T.Group();
    st.add(box(1.4, 1.6, 1.4, dark, 0, 0.8, 0));
    st.add(cyl(0.35, 0.45, 2.2, stone, 0, 2.7, 0, 8));
    st.add(new T.Mesh(new T.SphereGeometry(0.4, 10, 8), stone)).position.set(0, 4.0, 0);
    st.position.set(x + sx * 9, 0.1, z + NZ1 + 16);
    ctx.scene.add(st);
    ctx.colliders.addCircle(x + sx * 9, z + NZ1 + 16, 1, 5);
    addBench(ctx, x + sx * 17, z + NZ1 + 24, Math.PI, {
      npc: sx > 0 ? [{ name: 'Père Antoine', role: 'Curé', lines: ['Que la paix soit avec vous. Vous pouvez allumer un cierge, si le cœur vous en dit.', 'La cathédrale a été bâtie en deux cents ans… et rénovée en deux semaines, vous imaginez ?'] }] : [],
    });
    ctx.lamps.add(x + sx * 24, z + NZ1 + 14, sx > 0 ? Math.PI : 0);
    ctx.lamps.add(x + sx * 24, z + NZ1 + 33, sx > 0 ? Math.PI : 0);
  }

  const door = g.localToWorld(new T.Vector3(0, 0, NZ1 + 5));
  let ringing = 0;
  ctx.interactables.push({
    pos: door, radius: 8, label: () => (ringing > 0 ? null : 'Faire sonner les cloches de la cathédrale'),
    action: () => {
      ringing = 9;
      for (let i = 0; i < 6; i++) setTimeout(() => ctx.sfx.bell(door.clone().setY(40)), i * 1500);
      ctx.flushBirds?.(door.clone().setY(40));
      ctx.hud.toast('🔔 Les cloches de la cathédrale résonnent sur tout le village !', 3500);
      ctx.game.visit('cathedral', '⛪', 'La cathédrale');
    },
  });
  ctx.updaters.push((dt) => (ringing = Math.max(0, ringing - dt)));
  const organPos = g.localToWorld(new T.Vector3(0, 0, NZ1 - 5));
  ctx.interactables.push({
    pos: organPos, radius: 7, label: () => 'Jouer de l\'orgue',
    action: () => {
      ctx.sfx.organ([294, 262, 247, 220, 196, 220, 247, 294, 262, 220, 147], 0.7, organPos);
      ctx.hud.toast('🎹 Toccata et fugue… à votre façon', 4000);
      ctx.game.visit('cathedral', '⛪', 'La cathédrale');
    },
  });
  const candleSpot = g.localToWorld(new T.Vector3(-NW + 2.7, 0, -1.5));
  ctx.interactables.push({
    pos: candleSpot, radius: 4.5, label: () => 'Allumer un cierge',
    action: () => {
      const i = lightMask.indexOf(false);
      if (i >= 0) {
        lightMask[i] = true;
        refreshCandles();
      }
      ctx.effects.sparkleBurst(g.localToWorld(candlePos[Math.max(0, i)].clone().add(new T.Vector3(0, 0.6, 0))), 0xffc670, 12);
      ctx.hud.toast('🕯️ Vous allumez un cierge et faites un vœu…', 2500);
      ctx.game.visit('cathedral', '⛪', 'La cathédrale');
    },
  });
  // flammes qui vacillent
  ctx.updaters.push((_dt, t) => {
    flameMat.color.setHSL(0.09, 1, 0.55 + Math.sin(t * 14) * 0.08);
  });
  ctx.npcSpawns.push({ pos: g.localToWorld(new T.Vector3(-3, 0.2, 8)), yaw: Math.PI / 2, name: 'Sœur Marie', role: 'Religieuse', lines: ['Chut… écoutez comme le silence résonne ici.', 'On dit que la rosace s\'illumine d\'une lumière magique au coucher du soleil.'], anim: 'idle', radius: 4 });

  // éclairage doux des vitraux la nuit : plus lumineux quand il fait jour
  ctx.updaters.push(() => {
    const k = 0.25 + (1 - ctx.env.night) * 0.9;
    glassMat.emissiveIntensity = k;
    roseMat.emissiveIntensity = k;
  });
  POIS.push({ x, z: z - 10, icon: '⛪', name: 'Cathédrale' });
  ctx.landmarks.set('cathedral', { x, z: z - 10 });
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#d8d0bd';
    c.fillRect(x - NW, z + NZ0, 2 * NW, NZ1 - NZ0);
    c.fillRect(x - TX, z + TZ0, 2 * TX, TZ1 - TZ0);
    c.fillRect(x - 16.5, z + NZ1, 33, 10);
    c.fillStyle = '#c9c3b6';
    c.fillRect(x - 28, z + NZ1 + 11, 56, 25);
    c.fillRect(x - 3.5, z + NZ1 + 36, 7, 26);
  });
}
