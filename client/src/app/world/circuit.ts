import * as T from 'three';
import { Ctx, addRoof } from './context';
import { box, canvasTex, cyl, mat, signTexture, windowMaterial } from './kit';
import { addSign, localBox } from './props';
import { Track } from './track';
import { POIS } from './layout';

/** Ruban de piste entre deux décalages latéraux de la ligne médiane. */
function ribbon(track: Track, offA: number, offB: number, y: number, uvPerMeter: number, material: T.Material) {
  const n = track.n;
  const pos = new Float32Array((n + 1) * 6), uv = new Float32Array((n + 1) * 4);
  const idx: number[] = [];
  for (let k = 0; k <= n; k++) {
    const i = k % n;
    const h = track.hs[i];
    const nx = -Math.cos(h), nz = Math.sin(h);
    pos.set([track.xs[i] + nx * offA, y, track.zs[i] + nz * offA, track.xs[i] + nx * offB, y, track.zs[i] + nz * offB], k * 6);
    uv.set([0, k * track.ds * uvPerMeter, 1, k * track.ds * uvPerMeter], k * 4);
    if (k < n) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // les triangles sont dans le sens « vers le bas » selon le signe des décalages : on force le haut
  const normals = g.attributes['normal'] as T.BufferAttribute;
  if (normals.getY(0) < 0) g.setIndex(idx.map((_v, k) => idx[k - (k % 3) + [0, 2, 1][k % 3]]));
  g.computeVertexNormals();
  const m = new T.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

function buildTrackSurface(ctx: Ctx, track: Track) {
  const W = track.width;
  const speck = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#383b42';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const v = 40 + Math.random() * 40;
      g.fillStyle = `rgb(${v},${v},${v + 4})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
  speck.repeat.set(1, 1);
  const asphalt = new T.MeshStandardMaterial({ map: speck, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  // uv.y = s * 1/8 → une tuile tous les 8 m
  ctx.scene.add(ribbon(track, -W / 2, W / 2, 0.045, 1 / 5, asphalt));

  const kerbTex = canvasTex(32, 64, (g) => {
    g.fillStyle = '#d62828'; g.fillRect(0, 0, 32, 32);
    g.fillStyle = '#f5f5f0'; g.fillRect(0, 32, 32, 32);
  });
  const kerbMat = new T.MeshStandardMaterial({ map: kerbTex, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  ctx.scene.add(ribbon(track, -W / 2 - 1.1, -W / 2, 0.05, 1 / 2.2, kerbMat), ribbon(track, W / 2, W / 2 + 1.1, 0.05, 1 / 2.2, kerbMat));
  const edge = new T.MeshBasicMaterial({ color: 0xf5f5f0, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  ctx.scene.add(ribbon(track, -W / 2 + 0.25, -W / 2 + 0.5, 0.052, 1, edge), ribbon(track, W / 2 - 0.5, W / 2 - 0.25, 0.052, 1, edge));

  // pneus de protection à l'extérieur des virages serrés
  const tyreGeo = new T.CylinderGeometry(0.5, 0.5, 0.42, 10);
  const items: { m: T.Matrix4; c: T.Color }[] = [];
  const red = new T.Color(0xd62828), white = new T.Color(0xf2f2f2), black = new T.Color(0x1a1a1d);
  for (let i = 0; i < track.n; i += 3) {
    const k = track.kappa[i];
    if (Math.abs(k) < 0.018) continue;
    const h = track.hs[i];
    const side = k > 0 ? 1 : -1; // virage à gauche → extérieur = droite (+)
    const off = side * (W / 2 + 3.2);
    const x = track.xs[i] - Math.cos(h) * off, z = track.zs[i] + Math.sin(h) * off;
    for (let level = 0; level < 2; level++) {
      items.push({ m: new T.Matrix4().makeTranslation(x, 0.21 + level * 0.42, z), c: (Math.floor(i / 9) % 2 ? red : white).clone().lerp(black, level ? 0.2 : 0) });
    }
    if ((i / 3) % 3 === 0) ctx.colliders.addCircle(x, z, 0.8, 1.2);
  }
  const tyres = new T.InstancedMesh(tyreGeo, new T.MeshStandardMaterial({ roughness: 0.9 }), items.length);
  items.forEach((it, i) => {
    tyres.setMatrixAt(i, it.m);
    tyres.setColorAt(i, it.c);
  });
  tyres.castShadow = true;
  tyres.frustumCulled = false;
  ctx.scene.add(tyres);
}

/** Ligne de départ, damier et portique à 5 feux. Renvoie les ampoules (pour le compte à rebours). */
function buildStartGantry(ctx: Ctx, track: Track) {
  const p = track.atStart(0);
  const g = new T.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.h + Math.PI; // le groupe regarde vers l'arrière (les pilotes arrivent du côté +z local)
  const W = track.width;
  const check = canvasTex(128, 32, (c, w, h) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      c.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      c.fillRect((x * w) / 16, (y * h) / 4, w / 16, h / 4);
    }
  });
  const line = new T.Mesh(new T.PlaneGeometry(W, 1.6), new T.MeshBasicMaterial({ map: check, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.055;
  g.add(line);
  const steel = mat(0x2c3340, { metalness: 0.6 });
  for (const sx of [-1, 1]) g.add(box(0.5, 7, 0.5, steel, sx * (W / 2 + 1.8), 3.5, 0));
  g.add(box(W + 4.4, 1.4, 0.7, steel, 0, 7.2, 0));
  const banner = new T.Mesh(new T.PlaneGeometry(W + 3.6, 1.1), new T.MeshStandardMaterial({ map: signTexture('GRAND PRIX DU VILLAGE', '#101827', '#ffd23f', 1024, 128), emissive: 0xffffff, emissiveIntensity: 0.0 }));
  banner.position.set(0, 7.2, 0.37);
  g.add(banner);
  const back = banner.clone();
  back.position.z = -0.37;
  back.rotation.y = Math.PI;
  g.add(back);
  // 5 feux (devant : sens de la course = -z local)
  const lights: T.Mesh[] = [];
  const lightMat = () => new T.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1010, emissiveIntensity: 0 });
  for (let i = 0; i < 5; i++) {
    const l = new T.Mesh(new T.SphereGeometry(0.28, 10, 8), lightMat());
    l.position.set((i - 2) * 1.5, 6.1, 0.0);
    g.add(l);
    lights.push(l);
  }
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  for (const sx of [-1, 1]) {
    const w = g.localToWorld(new T.Vector3(sx * (W / 2 + 1.8), 0, 0));
    ctx.colliders.addCircle(w.x, w.z, 0.5, 8);
  }
  return lights;
}

/** Tribune à gradins avec sièges colorés et spectateurs qui s'agitent pendant les courses. */
function buildGrandstand(ctx: Ctx, x: number, z: number, len: number, yaw: number) {
  const g = new T.Group();
  const rows = 7, rowD = 1.25, rowH = 0.55;
  const concrete = mat(0x9a9da3);
  for (let r = 0; r < rows; r++) g.add(box(len, rowH * (r + 1), rowD, concrete, 0, (rowH * (r + 1)) / 2, -r * rowD));
  const seatGeo = new T.BoxGeometry(0.55, 0.12, 0.45);
  const seatsPerRow = Math.floor(len / 0.9);
  const seats = new T.InstancedMesh(seatGeo, new T.MeshStandardMaterial({ roughness: 0.7 }), rows * seatsPerRow);
  const bodyGeo = new T.BoxGeometry(0.42, 0.6, 0.3);
  bodyGeo.translate(0, 0.45, 0);
  const headGeo = new T.SphereGeometry(0.17, 8, 6);
  headGeo.translate(0, 0.98, 0);
  const people: { x: number; y: number; z: number }[] = [];
  const colors = [0xe63946, 0x1d3557, 0xf4a261, 0x2a9d8f];
  const m = new T.Matrix4();
  let si = 0;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < seatsPerRow; k++) {
      const sx = -len / 2 + 0.7 + k * 0.9, sy = rowH * (r + 1) + 0.06, sz = -r * rowD + 0.1;
      m.makeTranslation(sx, sy, sz);
      seats.setMatrixAt(si, m);
      seats.setColorAt(si, new T.Color(colors[Math.floor((k / seatsPerRow) * 4)]));
      si++;
      if (ctx.rng.chance(0.72)) people.push({ x: sx, y: sy + 0.08, z: sz });
    }
  }
  g.add(seats);
  const bodies = new T.InstancedMesh(bodyGeo, new T.MeshStandardMaterial({ roughness: 0.9 }), people.length);
  const heads = new T.InstancedMesh(headGeo, new T.MeshStandardMaterial({ roughness: 0.8, color: 0xe8b98a }), people.length);
  people.forEach((p, i) => {
    bodies.setColorAt(i, new T.Color().setHSL(ctx.rng.next(), 0.6, 0.5));
    heads.setColorAt(i, new T.Color().setHSL(0.07, 0.5, ctx.rng.range(0.3, 0.75)));
    m.makeTranslation(p.x, p.y, p.z);
    bodies.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
  });
  g.add(bodies, heads);
  // toit en auvent
  const roofW = len + 2;
  const roof = box(roofW, 0.25, rows * rowD + 3, mat(0xf2f2f2), 0, rowH * rows + 4.4, -(rows * rowD) / 2 + 0.6);
  roof.rotation.x = 0.07;
  g.add(roof);
  for (const sx of [-1, 1, 0]) g.add(box(0.3, rowH * rows + 4.4, 0.3, mat(0x444a55), sx * (len / 2 - 0.5), (rowH * rows + 4.4) / 2, -rows * rowD + 0.5));
  const sign = new T.Mesh(new T.PlaneGeometry(len * 0.7, 1.6), new T.MeshStandardMaterial({ map: signTexture('TRIBUNE PRINCIPALE', '#c1121f', '#fff', 1024, 128) }));
  sign.position.set(0, rowH * rows + 5.0, 1.0);
  g.add(sign);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  addRoof(ctx, g, -roofW / 2, roofW / 2, -rows * rowD + 0.5, 2, rowH * rows + 4.2); // sous la tribune : à l'abri
  localBox(ctx, g, -len / 2, len / 2, -rows * rowD, 0.6, 6);

  // les spectateurs s'agitent quand une course est en cours
  const tmpM = new T.Matrix4();
  return (t: number, excited: boolean) => {
    if (!excited) return;
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      const jump = Math.max(0, Math.sin(t * 7 + i * 1.7)) * 0.18;
      tmpM.makeTranslation(p.x, p.y + jump, p.z);
      bodies.setMatrixAt(i, tmpM);
      heads.setMatrixAt(i, tmpM);
    }
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  };
}

const TEAMS: { name: string; color: number; model: string; mech: string; lines: string[]; spec: string }[] = [
  { name: 'ÉCURIE FOUDRE', color: 0xf5c518, model: 'models/car/vehicle-racer.glb', mech: 'Bruno', lines: ['On a changé les pneus ce matin, elle colle à la piste !', 'Le record du tour ? Il est à nous, bien sûr.'], spec: 'Foudre F1 — 420 ch, 0-100 km/h en 2,9 s' },
  { name: 'SCUDERIA SOLEIL', color: 0xff5a1f, model: 'models/car/vehicle-speedster.glb', mech: 'Gianni', lines: ['Bella macchina, vero ? Ne touchez à rien, s\'il vous plaît.', 'Le secret, c\'est l\'aérodynamique… et les pâtes.'], spec: 'Soleil SS — 390 ch, appuis aérodynamiques record' },
  { name: 'TEAM AURORE', color: 0x4cc9f0, model: 'models/car/vehicle-vintage-racer.glb', mech: 'Élise', lines: ['Un modèle d\'époque restauré à la main. Un bijou !', 'Elle est lente en ligne droite, mais quelle élégance.'], spec: 'Aurore 1952 — 180 ch, carrosserie en aluminium' },
  { name: 'RACING MISTRAL', color: 0x80ed99, model: 'models/car/vehicle-suv.glb', mech: 'Karim', lines: ['C\'est notre voiture d\'endurance : 24 heures sans broncher.', 'Elle a l\'air d\'un 4x4, mais elle vole.'], spec: 'Mistral GT — 510 ch, réservoir 90 L' },
  { name: 'ÉQUIPE TEMPÊTE', color: 0x9b5de5, model: 'models/car/vehicle-racer.glb', mech: 'Sofia', lines: ['Notre pilote adore les virages en épingle.', 'Pas de pluie, pas de gloire !'], spec: 'Tempête T9 — spécialiste des pistes mouillées' },
  { name: 'ATELIER COMÈTE', color: 0xef476f, model: 'models/car/vehicle-speedster.glb', mech: 'Théo', lines: ['On est une petite écurie, mais on a du cœur.', 'Vous voulez voir le moteur ? Interdit, c\'est secret !'], spec: 'Comète C1 — prototype électrique, 300 kW' },
];

/** Rangée d'écuries : 6 stands ouverts côté piste, avec monoplace, mécanicien, pneus et caisse à outils. */
function buildPaddock(ctx: Ctx, x0: number, z: number) {
  const bayW = 8.2, bayD = 9, bayH = 4.6;
  const concrete = mat(0xb9bcc2), dark = mat(0x23262d);
  TEAMS.forEach((team, i) => {
    const g = new T.Group();
    const accent = mat(team.color, { emissive: team.color, emissiveIntensity: 0.08 });
    const floor = mat(0x6d7078, { emissive: 0xffffff, emissiveIntensity: 0.12 });
    g.add(box(bayW, 0.12, bayD, floor, 0, 0.06, 0));
    g.add(box(bayW, bayH, 0.3, concrete, 0, bayH / 2, -bayD / 2 + 0.15)); // fond
    g.add(box(0.3, bayH, bayD, concrete, -bayW / 2 + 0.15, bayH / 2, 0)); // séparations
    if (i === TEAMS.length - 1) g.add(box(0.3, bayH, bayD, concrete, bayW / 2 - 0.15, bayH / 2, 0));
    g.add(box(bayW, 0.35, bayD + 0.6, mat(0xe9eaee), 0, bayH + 0.17, 0.2)); // toit
    g.add(box(bayW, 1.0, 0.4, accent, 0, bayH - 0.45, bayD / 2 - 0.2)); // linteau coloré
    const sign = new T.Mesh(new T.PlaneGeometry(bayW - 0.6, 0.8), new T.MeshStandardMaterial({ map: signTexture(team.name, '#14161c', '#' + team.color.toString(16).padStart(6, '0'), 512, 96), emissive: 0xffffff, emissiveIntensity: 0.0 }));
    sign.position.set(0, bayH - 0.45, bayD / 2 + 0.03);
    g.add(sign);
    // rideau relevé
    g.add(box(bayW - 0.6, 0.25, 1.6, mat(0xd0d3d8), 0, bayH - 1.1, bayD / 2 - 1.0));
    // monoplace sur cales
    const car = ctx.assets.clone(team.model);
    car.traverse((o) => {
      const mm = o as T.Mesh;
      if (mm.isMesh) {
        const c = (mm.material as T.MeshStandardMaterial).clone();
        c.color.set(team.color).lerp(new T.Color(0xffffff), 0.35);
        mm.material = c;
      }
    });
    const holder = new T.Group();
    car.scale.setScalar(5);
    car.updateMatrixWorld(true);
    const bb = new T.Box3().setFromObject(car);
    car.position.y = 0.3 - bb.min.y;
    car.rotation.y = Math.PI; // l'avant (−z modèle) regarde la piste (+z local)
    holder.add(car);
    holder.position.set(0, 0, -0.3);
    g.add(holder);
    g.add(box(2.2, 0.3, 4.6, dark, 0, 0.2, -0.3));
    // pneus empilés + caisse à outils + bidon
    for (let k = 0; k < 3; k++) g.add(cyl(0.5, 0.5, 0.42, mat(0x18181b), -bayW / 2 + 1.1, 0.33 + k * 0.42, -bayD / 2 + 1.2, 12));
    g.add(box(1.0, 1.1, 0.6, mat(0xc1121f), bayW / 2 - 1.2, 0.65, -bayD / 2 + 1.0));
    g.add(box(1.0, 0.1, 0.6, mat(0xdddddd), bayW / 2 - 1.2, 1.25, -bayD / 2 + 1.0));
    // lumière intérieure
    g.add(box(bayW - 1.6, 0.1, 0.4, new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffee, emissiveIntensity: 1.2 }), 0, bayH - 0.2, -0.5, false));

    g.position.set(x0 + i * bayW, 0, z);
    g.rotation.y = Math.PI; // façade côté piste (nord)
    ctx.scene.add(g);
    g.updateMatrixWorld(true);
    addRoof(ctx, g, -bayW / 2, bayW / 2, -bayD / 2, bayD / 2, bayH - 0.3); // stand couvert
    localBox(ctx, g, -bayW / 2, bayW / 2, -bayD / 2, -bayD / 2 + 0.3, 8);
    localBox(ctx, g, -bayW / 2, -bayW / 2 + 0.3, -bayD / 2, bayD / 2, 8);
    if (i === TEAMS.length - 1) localBox(ctx, g, bayW / 2 - 0.3, bayW / 2, -bayD / 2, bayD / 2, 8);
    localBox(ctx, g, -1.2, 1.2, -2.6, 2.0, 2);
    const carPos = g.localToWorld(new T.Vector3(0, 0, -0.3));
    ctx.interactables.push({
      pos: carPos, radius: 6, label: () => 'Admirer la monoplace',
      action: () => {
        ctx.hud.say(team.name, team.spec, 4000);
        ctx.game.visit('paddock', '🏎️', 'Les écuries');
        ctx.effects.sparkleBurst(carPos.clone().setY(1.6), team.color, 18);
      },
    });
    ctx.npcSpawns.push({
      pos: g.localToWorld(new T.Vector3(bayW / 2 - 1.8, 0.12, 1.5)), yaw: Math.PI / 2 + Math.PI,
      name: team.mech, role: `Mécanicien — ${team.name.toLowerCase()}`, lines: team.lines, anim: i % 2 ? 'interact-right' : 'holding-both', radius: 5,
    });
  });
  const totalW = TEAMS.length * bayW;
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#c9ccd1';
    c.fillRect(x0 - bayW / 2, z - bayD / 2, totalW, bayD);
  });
}

/** Tour de contrôle avec grand écran affichant les meilleurs temps. */
function buildTower(ctx: Ctx, x: number, z: number) {
  const g = new T.Group();
  const wall = mat(0xe8eaee), trim = mat(0x2c3340);
  g.add(box(12, 4.5, 8, wall, 0, 2.25, 0));
  g.add(box(14, 0.4, 10, trim, 0, 4.7, 0));
  g.add(box(12, 3.4, 8, mat(0xdfe3e8), 0, 6.6, 0));
  const glass = new T.Mesh(new T.PlaneGeometry(11, 2.4), windowMaterial);
  glass.position.set(0, 6.8, 4.03);
  g.add(glass);
  g.add(box(14, 0.4, 10, trim, 0, 8.5, 0));
  for (let i = -2; i <= 2; i++) g.add(box(0.08, 3.4, 0.08, trim, i * 2.3, 6.6, 4.1));
  g.add(cyl(0.08, 0.1, 6, trim, 4.5, 11.5, 0, 6));
  // écran des temps (repère local : +z = côté piste)
  const cv = document.createElement('canvas');
  cv.width = 768;
  cv.height = 256;
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  const screen = new T.Mesh(new T.PlaneGeometry(10, 3.3), new T.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9 }));
  screen.position.set(0, 2.4, 4.03);
  g.add(screen);
  const draw = (rows: { name: string; t: number }[]) => {
    const c = cv.getContext('2d')!;
    c.fillStyle = '#0a0d14';
    c.fillRect(0, 0, 768, 256);
    c.fillStyle = '#ffd23f';
    c.font = 'bold 34px "Segoe UI", sans-serif';
    c.fillText('🏁 MEILLEURS TOURS', 24, 44);
    c.font = '600 30px "Segoe UI", sans-serif';
    rows.slice(0, 5).forEach((r, i) => {
      c.fillStyle = i === 0 ? '#7CFC8A' : '#ffffff';
      c.fillText(`${i + 1}. ${r.name}`, 24, 92 + i * 34);
      c.textAlign = 'right';
      c.fillText(fmtTime(r.t), 744, 92 + i * 34);
      c.textAlign = 'left';
    });
    tex.needsUpdate = true;
  };
  g.position.set(x, 0, z);
  g.rotation.y = Math.PI; // la façade vitrée regarde la piste (nord)
  ctx.scene.add(g);
  g.updateMatrixWorld(true);
  localBox(ctx, g, -6, 6, -4, 4, 14);
  const pos = g.localToWorld(new T.Vector3(0, 0, 8));
  return { draw, pos };
}

export const fmtTime = (t: number) => {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
};

export interface Circuit {
  track: Track;
  lights: T.Mesh[];
  drawBoard: (rows: { name: string; t: number }[]) => void;
  towerPos: T.Vector3;
  animateCrowd: (t: number, excited: boolean) => void;
}

/** Circuit complet : piste, vibreurs, pneus, portique, tribunes, écuries, tour, route d'accès. */
export function buildCircuit(ctx: Ctx): Circuit {
  const track = new Track();
  buildTrackSurface(ctx, track);
  const lights = buildStartGantry(ctx, track);

  // route d'accès depuis l'avenue est + aire des stands (voie des stands)
  const asphalt = new T.MeshStandardMaterial({ color: 0x4a4d55, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const road = new T.Mesh(new T.PlaneGeometry(8, 72), asphalt);
  road.rotation.x = -Math.PI / 2;
  road.position.set(144, 0.03, -44.5);
  road.receiveShadow = true;
  ctx.scene.add(road);
  const apron = new T.Mesh(new T.PlaneGeometry(78, 8), new T.MeshStandardMaterial({ color: 0x5b5e66, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(188, 0.032, -77);
  ctx.scene.add(apron);
  const pitLine = new T.Mesh(new T.PlaneGeometry(78, 0.2), new T.MeshBasicMaterial({ color: 0xffd23f, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  pitLine.rotation.x = -Math.PI / 2;
  pitLine.position.set(188, 0.04, -80.6);
  ctx.scene.add(pitLine);
  const paddockPave = new T.Mesh(new T.PlaneGeometry(76, 22), new T.MeshStandardMaterial({ color: 0x8e9197, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  paddockPave.rotation.x = -Math.PI / 2;
  paddockPave.position.set(188, 0.025, -50);
  ctx.scene.add(paddockPave);
  addSign(ctx, 150, -10.5, -Math.PI / 2, 'CIRCUIT ▶', '#1b5fb4', false);
  addSign(ctx, 138.5, -10.5, Math.PI / 2, '◀ CIRCUIT', '#1b5fb4', false);

  buildPaddock(ctx, 154, -68);
  const tower = buildTower(ctx, 216, -68);
  const crowdA = buildGrandstand(ctx, 186, -100, 46, 0);
  // seconde tribune dans la courbe de l'épingle
  const crowdB = buildGrandstand(ctx, 146, -100, 22, 0);

  // drapeaux et banderoles le long de la ligne droite
  const flagTex = canvasTex(64, 32, (c, w, h) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? '#fff' : '#111';
      c.fillRect((i * w) / 4, (j * h) / 2, w / 4, h / 2);
    }
  });
  const flagMat = new T.MeshStandardMaterial({ map: flagTex, side: T.DoubleSide });
  // Posés à partir du tracé (et non à des coordonnées en dur) : à 3,5 m au-delà du vibreur côté tribunes, jamais sur
  // la chaussée. Ils s'arrêtent avant l'entrée du premier virage (côté intérieur, la piste s'en rapprocherait).
  const flagPole = mat(0xcccccc);
  for (let k = 0; k < 8; k++) {
    const p = track.atStart(-32 + k * 8, -(track.width / 2 + 4.6));
    const dx = Math.sin(p.h), dz = Math.cos(p.h); // sens de la course
    ctx.scene.add(cyl(0.05, 0.05, 4, flagPole, p.x, 2, p.z, 6));
    ctx.colliders.addCircle(p.x, p.z, 0.2, 4);
    const f = new T.Mesh(new T.PlaneGeometry(1.4, 0.9), flagMat);
    f.position.set(p.x + dx * 0.7, 3.6, p.z + dz * 0.7);
    f.rotation.y = p.h - Math.PI / 2; // face aux stands et aux tribunes, bord vers la piste
    ctx.scene.add(f);
  }
  ctx.lamps.add(150, -74, -Math.PI / 2);
  for (let k = 0; k < 5; k++) ctx.lamps.add(160 + k * 12, -58, Math.PI / 2);

  // poteaux d'éclairage du circuit pour les courses de nuit
  for (let i = 0; i < track.n; i += 40) {
    const h = track.hs[i];
    const off = -(track.width / 2 + 5);
    const x = track.xs[i] - Math.cos(h) * off, z = track.zs[i] + Math.sin(h) * off;
    ctx.lamps.add(x, z, Math.atan2(-(track.zs[i] - z), track.xs[i] - x));
  }

  ctx.noTree.push({ minX: 112, maxX: 236, minZ: -232, maxZ: -40 }, { minX: 136, maxX: 152, minZ: -90, maxZ: -4 });
  ctx.pavedAreas.push({ minX: 112, maxX: 236, minZ: -232, maxZ: -40 });
  ctx.minimapStatics.push((g) => {
    g.fillStyle = 'rgba(70,75,85,0.9)';
    g.strokeStyle = '#4b4e55';
    g.lineWidth = track.width;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i <= track.n; i += 4) {
      const k = i % track.n;
      if (i === 0) g.moveTo(track.xs[k], track.zs[k]);
      else g.lineTo(track.xs[k], track.zs[k]);
    }
    g.closePath();
    g.stroke();
    g.fillStyle = '#4b4e55';
    g.fillRect(140, -80, 8, 72);
  });
  POIS.push({ x: 180, z: -86, icon: '🏁', name: 'Circuit' });

  return {
    track, lights, drawBoard: tower.draw, towerPos: tower.pos,
    animateCrowd: (t, excited) => {
      crowdA(t, excited);
      crowdB(t + 1.3, excited);
    },
  };
}
