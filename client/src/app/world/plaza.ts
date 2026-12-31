import * as T from 'three';
import { Ctx } from './context';
import { box, canvasTex, cyl, gableRoof, mat, roofTexture, signTexture, sphere, stripeTexture, windowMaterial } from './kit';
import { addBench, addTrashBin, sparkle } from './props';
import { ZONES } from './layout';

const TWO_PI = Math.PI * 2;

/** Horloge à aiguilles qui suit l'heure du jeu. Repère : face tournée vers +Z. */
export function makeClock(ctx: Ctx, radius: number) {
  const g = new T.Group();
  const face = canvasTex(256, 256, (c) => {
    c.fillStyle = '#fbf7ea';
    c.beginPath(); c.arc(128, 128, 126, 0, TWO_PI); c.fill();
    c.strokeStyle = '#3a2d22'; c.lineWidth = 8; c.stroke();
    c.fillStyle = '#2b2118'; c.font = 'bold 30px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * TWO_PI;
      c.fillText(String(i), 128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92);
    }
  });
  const disc = new T.Mesh(new T.CircleGeometry(radius, 32), new T.MeshStandardMaterial({ map: face, emissive: 0xfff0c0, emissiveMap: face, emissiveIntensity: 0 }));
  g.add(disc);
  const handMat = mat(0x1d1510);
  const hourPivot = new T.Group(), minPivot = new T.Group();
  const hour = box(radius * 0.09, radius * 0.5, 0.05, handMat, 0, radius * 0.25, 0.04, false);
  const minute = box(radius * 0.06, radius * 0.78, 0.05, handMat, 0, radius * 0.39, 0.07, false);
  hourPivot.add(hour);
  minPivot.add(minute);
  g.add(hourPivot, minPivot);
  ctx.updaters.push(() => {
    const h = ctx.env.hour;
    minPivot.rotation.z = -(h % 1) * TWO_PI;
    hourPivot.rotation.z = -((h % 12) / 12) * TWO_PI;
    (disc.material as T.MeshStandardMaterial).emissiveIntensity = ctx.env.night * 0.9;
  });
  return g;
}

function buildTownHall(ctx: Ctx, x: number, z: number, yaw: number) {
  const g = new T.Group();
  const wall = mat(0xf2e8d2), trim = mat(0xfffaf0), copper = mat(0x4f9b8a);
  const w = 26, d = 14, h = 11;
  g.add(box(w, h, d, wall, 0, h / 2, 0));
  g.add(box(w + 1, 0.6, d + 1, trim, 0, 0.3, 0)); // soubassement
  g.add(box(w + 0.8, 0.5, d + 0.8, trim, 0, h, 0)); // corniche
  // toit
  const roofMat = new T.MeshStandardMaterial({ map: roofTexture('#46606e'), roughness: 0.8 });
  const roof = gableRoof(w, d, 3.6, roofMat, 0.6);
  roof.position.y = h + 0.25;
  g.add(roof);
  // fenêtres sur deux niveaux
  for (let row = 0; row < 2; row++) {
    for (let i = -4; i <= 4; i++) {
      if (row === 0 && Math.abs(i) < 1) continue; // place de la porte
      const wn = new T.Mesh(new T.PlaneGeometry(1.5, 2.4), windowMaterial);
      wn.position.set(i * 2.7, 2.6 + row * 4.4, d / 2 + 0.03);
      g.add(wn);
      g.add(box(1.8, 0.14, 0.2, trim, i * 2.7, 2.6 + row * 4.4 + 1.3, d / 2 + 0.06, false));
    }
  }
  // porte
  g.add(box(2.4, 3.6, 0.3, mat(0x5a3a22), 0, 1.8, d / 2 + 0.08));
  // perron : colonnes + fronton + marches
  for (const cx of [-3.6, -1.2, 1.2, 3.6]) g.add(cyl(0.45, 0.5, 7.6, trim, cx, 4.0, d / 2 + 2.2, 14));
  g.add(box(10.5, 0.7, 3.8, trim, 0, 8.1, d / 2 + 2));
  const pedShape = new T.Shape();
  pedShape.moveTo(-5.6, 0); pedShape.lineTo(5.6, 0); pedShape.lineTo(0, 2.2); pedShape.closePath();
  const ped = new T.Mesh(new T.ExtrudeGeometry(pedShape, { depth: 3.6, bevelEnabled: false }), trim);
  ped.position.set(0, 8.45, d / 2 + 0.3);
  ped.castShadow = true;
  g.add(ped);
  for (let i = 0; i < 3; i++) g.add(box(11 - i * 0.6, 0.28, 1.2, trim, 0, 0.14 + i * 0.28, d / 2 + 4.2 - i * 0.9));
  // tour de l'horloge
  g.add(box(5, 8, 5, wall, 0, h + 4.6, 0));
  const spire = new T.Mesh(new T.ConeGeometry(4.0, 5, 4), copper);
  spire.position.set(0, h + 11.1, 0);
  spire.rotation.y = Math.PI / 4;
  spire.castShadow = true;
  g.add(spire);
  const clock = makeClock(ctx, 1.7);
  clock.position.set(0, h + 5.2, 2.55);
  g.add(clock);
  // enseigne
  const sign = new T.Mesh(new T.PlaneGeometry(6, 0.9), new T.MeshStandardMaterial({ map: signTexture('MAIRIE', '#1c3d6e'), roughness: 0.6 }));
  // 4 cm devant la face du fronton (à d/2 + 3,9) : à la même profondeur, l'enseigne scintillait
  sign.position.set(0, 9.6, d / 2 + 3.94);
  g.add(sign);
  // mât et drapeaux
  const poleX = -w / 2 - 2.2, poleZ = d / 2 + 3;
  g.add(cyl(0.1, 0.12, 12, mat(0xcfd3d8, { metalness: 0.5 }), poleX, 6, poleZ, 8));
  const flagGeo = new T.PlaneGeometry(3.2, 2.0, 12, 4);
  const flagTex = canvasTex(96, 64, (c, fw, fh) => {
    c.fillStyle = '#0055a4'; c.fillRect(0, 0, fw / 3, fh);
    c.fillStyle = '#fff'; c.fillRect(fw / 3, 0, fw / 3, fh);
    c.fillStyle = '#ef4135'; c.fillRect((2 * fw) / 3, 0, fw / 3, fh);
  });
  const flag = new T.Mesh(flagGeo, new T.MeshStandardMaterial({ map: flagTex, side: T.DoubleSide, roughness: 0.9 }));
  flag.position.set(poleX + 1.7, 10.5, poleZ);
  flag.castShadow = true;
  g.add(flag);
  const base = flagGeo.attributes['position'].array.slice() as Float32Array;
  ctx.updaters.push((_dt, t) => {
    const pos = flagGeo.attributes['position'] as T.BufferAttribute;
    const wind = 0.25 + ctx.env.precip * 0.35;
    for (let i = 0; i < pos.count; i++) {
      const px = base[i * 3] + 1.6;
      pos.setZ(i, Math.sin(px * 2.2 - t * 5) * 0.22 * px * wind * 2);
    }
    pos.needsUpdate = true;
  });

  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  ctx.colliders.addObject(g, 0, 40);

  // Le maire attend sur le perron
  const mayorPos = g.localToWorld(new T.Vector3(0, 0.84, d / 2 + 4.8));
  ctx.npcSpawns.push({
    pos: mayorPos, yaw, name: 'Monsieur le Maire', role: 'Maire', anim: 'idle', mayor: true, radius: 4,
    lines: ['Bienvenue !'],
  });
  return g;
}

function buildChurch(ctx: Ctx, x: number, z: number, yaw: number) {
  const g = new T.Group();
  const wall = mat(0xe9dfc9), stone = mat(0xbdb3a0), roofCol = new T.MeshStandardMaterial({ map: roofTexture('#7b4a3a'), roughness: 0.85 });
  const nw = 14, nd = 22, nh = 9;
  // nef (ridge le long de Z)
  g.add(box(nw, nh, nd, wall, 0, nh / 2, -2));
  const roof = gableRoof(nd, nw, 5, roofCol, 0.6);
  roof.rotation.y = Math.PI / 2;
  roof.position.set(0, nh, -2);
  g.add(roof);
  // vitraux
  const glassMat = new T.MeshStandardMaterial({ color: 0x5f8fd6, emissive: 0x6aa0ff, emissiveIntensity: 0, transparent: true, opacity: 0.9 });
  ctx.updaters.push(() => (glassMat.emissiveIntensity = ctx.env.night * 0.9));
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const wv = new T.Mesh(new T.PlaneGeometry(1.3, 3.4), glassMat);
      wv.position.set(sx * (nw / 2 + 0.03), 4.6, -9 + i * 4.8);
      wv.rotation.y = sx * Math.PI / 2;
      g.add(wv);
    }
  }
  // clocher en façade
  const tw = 7.4, th = 22;
  const tz = nd / 2 - 2 + tw / 2 - 0.5;
  g.add(box(tw, th, tw, wall, 0, th / 2, tz));
  g.add(box(tw + 0.5, 0.6, tw + 0.5, stone, 0, th, tz));
  // beffroi ajouré
  for (const [bx, bz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.8, 4.4, 0.8, stone, bx * 2.9, th + 2.9, tz + bz * 2.9));
  const spire = new T.Mesh(new T.ConeGeometry(5.6, 9, 4), roofCol);
  spire.position.set(0, th + 5.1 + 4.5, tz);
  spire.rotation.y = Math.PI / 4;
  spire.castShadow = true;
  g.add(spire);
  const bell = new T.Mesh(new T.CylinderGeometry(0.4, 1.0, 1.4, 12), mat(0xc9a13b, { metalness: 0.7, roughness: 0.4 }));
  bell.position.set(0, th + 2.6, tz);
  g.add(bell);
  // croix
  g.add(box(0.2, 2.2, 0.2, mat(0xd4af37), 0, th + 15.6, tz));
  g.add(box(1.2, 0.2, 0.2, mat(0xd4af37), 0, th + 16.0, tz));
  // porte ogivale
  g.add(box(2.6, 4.2, 0.4, mat(0x4c3322), 0, 2.1, tz + tw / 2 + 0.05));
  const arch = new T.Mesh(new T.CylinderGeometry(1.3, 1.3, 0.4, 16, 1, false, 0, Math.PI), mat(0x4c3322));
  arch.rotation.x = Math.PI / 2;
  arch.position.set(0, 4.2, tz + tw / 2 + 0.05);
  g.add(arch);
  for (let i = 0; i < 4; i++) g.add(box(6.4 - i * 0.5, 0.25, 1.1, stone, 0, 0.12 + i * 0.25, tz + tw / 2 + 2.6 - i * 0.7));
  // horloges sur les faces avant et côtés
  const clockFront = makeClock(ctx, 1.5);
  clockFront.position.set(0, th - 3.2, tz + tw / 2 + 0.04);
  g.add(clockFront);
  for (const sx of [-1, 1]) {
    const c = makeClock(ctx, 1.5);
    c.position.set(sx * (tw / 2 + 0.04), th - 3.2, tz);
    c.rotation.y = sx * Math.PI / 2;
    g.add(c);
  }
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  ctx.colliders.addObject(g, 0.1, 60);

  // cloche
  const doorPos = g.localToWorld(new T.Vector3(0, 0, tz + tw / 2 + 4));
  let ringing = 0;
  ctx.landmarks.set('bell', { x: doorPos.x, z: doorPos.z });
  ctx.interactables.push({
    pos: doorPos,
    radius: 4.5,
    label: () => (ringing > 0 ? null : 'Sonner la cloche'),
    action: () => {
      ringing = 6;
      ctx.sfx.bell(doorPos);
      ctx.hud.toast('🔔 Dong ! Dong ! Dong !');
      ctx.game.emit('bell');
      const top = g.localToWorld(new T.Vector3(0, th + 3, tz));
      ctx.effects.sparkleBurst(top, 0xffe08a, 30);
      ctx.flushBirds?.(top);
    },
  });
  ctx.updaters.push((dt, t) => {
    if (ringing > 0) {
      ringing -= dt;
      bell.rotation.z = Math.sin(t * 9) * 0.5 * Math.min(1, ringing);
    } else bell.rotation.z = 0;
  });
  return g;
}

interface StallDef { name: string; role: string; awning: [string, string]; goods: number[]; lines: string[] }
const STALLS: StallDef[] = [
  { name: 'Roger', role: 'Marchand de fruits', awning: ['#e53935', '#fff'], goods: [0xe53935, 0xfb8c00, 0x7cb342, 0xfdd835], lines: ['Des clémentines ! Des vraies, de Corse !', 'Goûtez-moi cette pomme, elle est croquante.'] },
  { name: 'Nadine', role: 'Fromagère', awning: ['#fdd835', '#fffde7'], goods: [0xffe082, 0xfff3c4, 0xf4d58d], lines: ['Un bon comté pour les restes de fête ?', 'Le fromage, c\'est la vie.'] },
  { name: 'Hakim', role: 'Marchand de jouets', awning: ['#1e88e5', '#fff'], goods: [0xe91e63, 0x4caf50, 0xffc107, 0x03a9f4], lines: ['Des jouets en bois, faits main !', 'Les soldes de Noël, c\'est maintenant. Les prix sont fous.'] },
  { name: 'Mireille', role: 'Marchande de marrons', awning: ['#6d4c41', '#ffe0b2'], goods: [0x7b4a2a, 0x8d5b36], lines: ['Marrons chauds ! Marrons chauds !', 'Ça réchauffe les mains et le cœur.'] },
  { name: 'Gilles', role: 'Artisan', awning: ['#8e24aa', '#f3e5f5'], goods: [0xab47bc, 0x7e57c2, 0xffca28], lines: ['Des bougies, du savon, des bonnets… tout fait main.', 'Un cadeau pour quelqu\'un de spécial ?'] },
  { name: 'Odile', role: 'Vendeuse de crêpes', awning: ['#ef6c00', '#fff3e0'], goods: [0xffcc80, 0xffb74d], lines: ['Crêpes sucrées, salées, à vous de choisir !', 'Sucre ou Nutella ? Il n\'y a pas de mauvaise réponse.'] },
];

function addStall(ctx: Ctx, def: StallDef, x: number, z: number, yaw: number, index: number) {
  const g = new T.Group();
  const wood = mat(0x8a5a33);
  const w = 4.2, d = 2.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.12, 2.8, 0.12, wood, sx * (w / 2 - 0.1), 1.4, sz * (d / 2 - 0.1)));
  g.add(box(w, 0.85, 0.9, wood, 0, 0.425, d / 2 - 0.5)); // comptoir avant (assez bas : on voit le marchand)
  g.add(box(w, 0.1, 1.2, mat(0xc9a06a), 0, 0.87, d / 2 - 0.5));
  g.add(box(w, 2.6, 0.1, wood, 0, 1.3, -d / 2 + 0.05)); // fond
  // toit rayé en pente
  const stripes = stripeTexture(def.awning[0], def.awning[1], 8);
  const roofM = new T.Mesh(new T.BoxGeometry(w + 0.8, 0.1, d + 1.0), [mat(0xffffff), mat(0xffffff), new T.MeshStandardMaterial({ map: stripes }), mat(0xffffff), mat(0xffffff), mat(0xffffff)]);
  roofM.position.set(0, 3.0, 0.2);
  roofM.rotation.x = 0.12;
  roofM.castShadow = true;
  g.add(roofM);
  // marchandises
  def.goods.forEach((c, i) => {
    const gm = mat(c);
    for (let k = 0; k < 4; k++) g.add(sphere(0.2, gm, -w / 2 + 0.7 + i * (w / def.goods.length) + (k % 2) * 0.35, 1.12, d / 2 - 0.35 - Math.floor(k / 2) * 0.4, 8));
  });
  // guirlande lumineuse
  const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.07, 6, 5), new T.MeshBasicMaterial({ color: 0xffffff }), 12);
  const m = new T.Matrix4();
  for (let i = 0; i < 12; i++) {
    m.makeTranslation(-w / 2 + (i / 11) * w, 2.85 - Math.sin((i / 11) * Math.PI) * -0.0, d / 2 + 0.6);
    bulbs.setMatrixAt(i, m);
    bulbs.setColorAt(i, new T.Color().setHSL((i * 0.19 + index * 0.1) % 1, 1, 0.6));
  }
  g.add(bulbs);
  g.position.set(x, 0.1, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  ctx.colliders.addBox(x - (Math.abs(Math.cos(yaw)) * w + Math.abs(Math.sin(yaw)) * d) / 2, x + (Math.abs(Math.cos(yaw)) * w + Math.abs(Math.sin(yaw)) * d) / 2,
    z - (Math.abs(Math.sin(yaw)) * w + Math.abs(Math.cos(yaw)) * d) / 2, z + (Math.abs(Math.sin(yaw)) * w + Math.abs(Math.cos(yaw)) * d) / 2, 3);
  const vendor = g.localToWorld(new T.Vector3(0, 0, -0.1));
  vendor.y = 0.1;
  ctx.npcSpawns.push({ pos: vendor, yaw, name: def.name, role: def.role, lines: def.lines, anim: index % 2 ? 'emote-yes' : 'idle', radius: 5, givesCoin: index === 3 });
}

function buildChristmasTree(ctx: Ctx, x: number, z: number) {
  const g = new T.Group();
  const leaf = new T.MeshStandardMaterial({ color: 0x1f6b3a, roughness: 0.9, flatShading: true });
  g.add(cyl(0.5, 0.7, 1.6, mat(0x5b3a1e), 0, 0.8, 0, 8));
  const layers: [number, number, number][] = [[4.4, 4.2, 1.2], [3.6, 3.8, 3.6], [2.8, 3.4, 6.0], [2.0, 3.0, 8.2]];
  layers.forEach(([r, h, y]) => {
    const c = new T.Mesh(new T.ConeGeometry(r, h, 12), leaf);
    c.position.y = y + h / 2;
    c.castShadow = true;
    g.add(c);
  });
  const star = new T.Mesh(new T.OctahedronGeometry(0.55, 0), new T.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd23f, emissiveIntensity: 1.5 }));
  star.position.y = 11.8;
  g.add(star);

  // boules + guirlandes
  const rng = ctx.rng;
  const ornaments = new T.InstancedMesh(new T.SphereGeometry(0.2, 8, 6), new T.MeshStandardMaterial({ roughness: 0.3, metalness: 0.5 }), 90);
  const lightCount = 150;
  const lightPos = new Float32Array(lightCount * 3);
  const lightCol = new Float32Array(lightCount * 3);
  const m = new T.Matrix4();
  const surface = (): T.Vector3 => {
    const [r, h, y] = rng.pick(layers);
    const t = Math.sqrt(rng.next()) * 0.92;
    const a = rng.range(0, TWO_PI);
    const rr = r * (1 - t) + 0.15;
    return new T.Vector3(Math.cos(a) * rr, y + t * h + 0.1, Math.sin(a) * rr);
  };
  for (let i = 0; i < 90; i++) {
    const p = surface();
    m.makeTranslation(p.x, p.y, p.z);
    ornaments.setMatrixAt(i, m);
    ornaments.setColorAt(i, new T.Color().setHSL(rng.pick([0, 0.08, 0.13, 0.6, 0.85]), 0.9, 0.5));
  }
  g.add(ornaments);
  for (let i = 0; i < lightCount; i++) {
    const p = surface();
    lightPos.set([p.x, p.y, p.z], i * 3);
  }
  const lightGeo = new T.BufferGeometry();
  lightGeo.setAttribute('position', new T.BufferAttribute(lightPos, 3));
  lightGeo.setAttribute('color', new T.BufferAttribute(lightCol, 3));
  const dotTex = canvasTex(32, 32, (c) => {
    const gr = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
  });
  const lights = new T.Points(lightGeo, new T.PointsMaterial({ size: 0.7, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
  lights.frustumCulled = false;
  g.add(lights);
  const palette = [new T.Color(0xff3b3b), new T.Color(0xffd23f), new T.Color(0x41d3ff), new T.Color(0x6bff7a), new T.Color(0xff6bd5)];
  let fast = 0;
  ctx.updaters.push((dt, t) => {
    fast = Math.max(0, fast - dt);
    const speed = fast > 0 ? 9 : 2.2;
    const boost = 0.5 + ctx.env.night * 0.9;
    for (let i = 0; i < lightCount; i++) {
      const c = palette[(i + Math.floor(Math.max(0, t) * speed * 0.5)) % palette.length];
      const k = (0.55 + 0.45 * Math.sin(t * speed + i * 1.7)) * boost;
      lightCol.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    lightGeo.attributes['color'].needsUpdate = true;
    star.rotation.y += dt;
    (star.material as T.MeshStandardMaterial).emissiveIntensity = 0.8 + ctx.env.night * 2;
  });

  // cadeaux au pied
  const wrap = [0xd62828, 0x2a9d8f, 0xf4a261, 0x6a4c93];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TWO_PI + 0.3, r = 3.8 + (i % 2) * 0.8;
    const s = 0.7 + (i % 3) * 0.25;
    const px = Math.cos(a) * r, pz = Math.sin(a) * r;
    g.add(box(s, s, s, mat(wrap[i % 4]), px, s / 2, pz));
    g.add(box(s + 0.02, s + 0.02, 0.12, mat(0xffffff), px, s / 2, pz));
  }
  g.position.set(x, 0.1, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 2.6, 30);
  ctx.interactables.push({
    pos: new T.Vector3(x, 0, z),
    radius: 8,
    label: () => 'Admirer le sapin',
    action: () => {
      fast = 6;
      ctx.hud.toast('🎄 Joyeux Noël (avec un jour de retard) !');
      sparkle(ctx, new T.Vector3(x, 6, z));
      ctx.sfx.ding();
    },
  });
}

function buildCarousel(ctx: Ctx, x: number, z: number) {
  const g = new T.Group();
  const rot = new T.Group();
  g.add(cyl(3.4, 3.4, 0.3, mat(0xf0e4c8), 0, 0.25, 0, 24));
  const horseCols = [0xf4f1ea, 0xc58b4a, 0x6b4b3a, 0xe7c7d9, 0x8fb8de, 0xf2d06b];
  rot.add(cyl(0.35, 0.35, 4.2, mat(0xd4af37, { metalness: 0.6 }), 0, 2.4, 0, 12));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TWO_PI;
    const hx = Math.cos(a) * 2.4, hz = Math.sin(a) * 2.4;
    const h = new T.Group();
    h.add(cyl(0.05, 0.05, 3.6, mat(0xd4af37, { metalness: 0.6 }), 0, 2.2, 0, 6));
    const body = mat(horseCols[i]);
    h.add(box(0.5, 0.55, 1.2, body, 0, 1.55, 0));
    h.add(box(0.28, 0.7, 0.3, body, 0, 1.95, 0.55));
    h.add(box(0.26, 0.28, 0.5, body, 0, 2.2, 0.8));
    for (const lx of [-0.15, 0.15]) for (const lz of [-0.4, 0.4]) h.add(box(0.1, 0.5, 0.1, body, lx, 1.05, lz));
    h.position.set(hx, 0, hz);
    h.rotation.y = -a + Math.PI / 2;
    h.userData['phase'] = i;
    rot.add(h);
  }
  const canopyTex = stripeTexture('#e63946', '#f1faee', 12);
  const canopy = new T.Mesh(new T.ConeGeometry(3.9, 1.8, 24), new T.MeshStandardMaterial({ map: canopyTex }));
  canopy.position.y = 5.4;
  canopy.castShadow = true;
  rot.add(canopy);
  rot.add(cyl(3.9, 3.9, 0.25, mat(0xe63946), 0, 4.5, 0, 24));
  const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.1, 6, 5), new T.MeshBasicMaterial({ color: 0xffffff }), 24);
  const m = new T.Matrix4();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TWO_PI;
    m.makeTranslation(Math.cos(a) * 3.85, 4.3, Math.sin(a) * 3.85);
    bulbs.setMatrixAt(i, m);
    bulbs.setColorAt(i, new T.Color().setHSL(i / 24, 1, 0.65));
  }
  rot.add(bulbs);
  g.add(rot);
  g.position.set(x, 0.1, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 3.5, 2);
  let spin = 0.5, boost = 0;
  ctx.updaters.push((dt, t) => {
    boost = Math.max(0, boost - dt);
    spin += ((boost > 0 ? 2.2 : 0.55) - spin) * Math.min(1, dt * 1.5);
    rot.rotation.y += dt * spin;
    rot.children.forEach((c) => {
      if (c.userData['phase'] !== undefined) c.position.y = Math.sin(t * 2.4 + c.userData['phase'] * 1.4) * 0.22 + 0.22;
    });
  });
  ctx.interactables.push({
    pos: new T.Vector3(x, 0, z),
    radius: 6,
    label: () => 'Faire tourner le manège',
    action: () => {
      boost = 14;
      ctx.sfx.melody([523, 659, 784, 659, 880, 784, 659, 523], 0.22);
      ctx.hud.toast('🎠 Tourne, tourne, petit manège !');
    },
  });
}

/** La grande place : mairie, église, marché de Noël, sapin illuminé, manège, bancs. */
export function buildPlaza(ctx: Ctx) {
  const Z = ZONES.plaza;
  buildTownHall(ctx, Z.maxX - 7.5, -52, -Math.PI / 2);
  buildChurch(ctx, 62, Z.minZ + 14, 0);
  buildChristmasTree(ctx, 62, -50);
  buildCarousel(ctx, 90, -22 - 4);

  // marché : deux rangées d'étals
  const rowA = [38, 49, 60, 71];
  rowA.forEach((x, i) => addStall(ctx, STALLS[i], x, -22.5, 0, i));
  // les deux étals côté église regardent la grande place (vers le sapin), pas l'église
  addStall(ctx, STALLS[4], 40, -72, 0, 4);
  addStall(ctx, STALLS[5], 51, -72, 0, 5);

  // bancs autour du sapin + poubelles
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TWO_PI + Math.PI / 4;
    const bx = 62 + Math.cos(a) * 9, bz = -50 + Math.sin(a) * 9;
    addBench(ctx, bx, bz, Math.atan2(62 - bx, -50 - bz), {
      npc: i === 1 ? [{ name: 'Mme Lefèvre', role: 'Habitante', lines: ['Je viens ici chaque jour regarder les lumières du sapin.'] }, { name: 'Gaston', role: 'Habitant', lines: ['Hmm ? Ah oui, bonjour. Je lis mon journal.'] }] : [],
    });
  }
  addTrashBin(ctx, 56, -42);
  addTrashBin(ctx, 68, -58);

  // lampadaires de la place
  for (let x = 36; x <= 92; x += 14) {
    ctx.lamps.add(x, -14.5, Math.PI / 2);
    ctx.lamps.add(x, -82, -Math.PI / 2);
  }
  for (let zz = -34; zz >= -76; zz -= 14) {
    ctx.lamps.add(31, zz, 0);
    ctx.lamps.add(86, zz, Math.PI);
  }
  ctx.noTree.push(Z);
  ctx.crowds.push({ zone: { minX: Z.minX + 4, maxX: Z.maxX - 14, minZ: Z.minZ + 24, maxZ: Z.maxZ - 6 }, count: 12 });
  ctx.game.coinSpots.push(new T.Vector3(45, 1.0, -34), new T.Vector3(79, 1.0, -66), new T.Vector3(95, 1.0, -88));
}
