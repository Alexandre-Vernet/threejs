import * as T from 'three';
import { CAR_MODELS } from '../core/assets';
import { Rng, rand } from '../core/rng';
import { Ctx } from './context';
import { box, canvasTex, cyl, dayFill, gableRoof, mat, roofTexture, sphere } from './kit';
import { Lot, NEON } from './lot';
import { addBench, addBush, addTrashBin, lit } from './props';
import { makeCar } from './vehicle';

/** Paie `price` pièces puis lance `fn` ; sinon prévient le joueur. Visiter un lieu est gratuit (`price` = 0). */
export const pay = (ctx: Ctx, price: number, fn: () => void) => {
  if (price > 0 && !ctx.game.spendCoins(price)) {
    ctx.hud.toast(`🪙 Il vous faut ${price} pièce${price > 1 ? 's' : ''} dorée${price > 1 ? 's' : ''} (trouvez-en dans le village !)`, 2800);
    ctx.sfx.beep(220, 0.25);
    return;
  }
  fn();
};

const parked = (lot: Lot, rng: Rng, x: number, z: number, yawLocal: number, model = rng.pick(CAR_MODELS)) => {
  const car = makeCar(lot.ctx, rng, model);
  car.holder.position.set(x, 0, z);
  car.holder.rotation.y = yawLocal;
  lot.add(car.holder);
  const along = Math.abs(Math.sin(yawLocal)) > 0.5;
  lot.solid(x - (along ? 2.4 : 1.2), x + (along ? 2.4 : 1.2), z - (along ? 1.2 : 2.4), z + (along ? 1.2 : 2.4), 2);
  lot.ctx.updaters.push(() => car.setLights(lot.ctx.env.night * 0.15, false));
  return car;
};

/** Gyrophare clignotant (deux couleurs) ; renvoie la fonction d'animation. */
const beacon = (lot: Lot, x: number, y: number, z: number, a = 0xff2222, b = 0x2255ff) => {
  const ma = new T.MeshStandardMaterial({ color: a, emissive: a, emissiveIntensity: 0 });
  const mb = new T.MeshStandardMaterial({ color: b, emissive: b, emissiveIntensity: 0 });
  lot.add(box(0.5, 0.22, 0.3, ma, x - 0.28, y, z, false), box(0.5, 0.22, 0.3, mb, x + 0.28, y, z, false));
  return (t: number, fast: boolean) => {
    const k = Math.sin(t * (fast ? 18 : 6)) > 0;
    ma.emissiveIntensity = k ? 2 : 0.05;
    mb.emissiveIntensity = k ? 0.05 : 2;
  };
};

/** Bloc de bâtiment générique à toit plat avec acrotère. */
const block = (lot: Lot, w: number, d: number, h: number, z0: number, color: number, trimColor = 0xf1f3f5, x = 0) => {
  const wall = dayFill(color, 0.6);
  lot.add(box(w, h, d, wall, x, h / 2, z0 - d / 2));
  lot.add(box(w + 0.5, 0.6, d + 0.5, mat(trimColor), x, h + 0.3, z0 - d / 2));
  lot.solid(x - w / 2, x + w / 2, z0 - d, z0, h + 0.6);
  return wall;
};

/** Porte vitrée (décor) sur une façade à z. */
const door = (lot: Lot, x: number, z: number, w = 2.2, h = 2.8, color = 0x2b2f38) => {
  lot.add(box(w + 0.3, h + 0.2, 0.1, mat(color), x, (h + 0.2) / 2, z + 0.04, false));
  lot.add(box(w, h, 0.06, new T.MeshStandardMaterial({ color: 0x9fd3f5, roughness: 0.1, metalness: 0.3, emissive: 0xffd58a, emissiveIntensity: 0.25 }), x, h / 2, z + 0.1, false));
};

/** Porte vitrée coulissante à deux vantaux (supermarché, salle de sport, médiathèque) : cadre, vitres et poignées. */
const slidingDoor = (lot: Lot, x: number, z: number, w: number, h: number, color: number) => {
  const frame = mat(color);
  lot.add(box(w + 0.5, h + 0.4, 0.14, mat(0x2b2f38), x, (h + 0.4) / 2, z + 0.06, false));
  const pane = new T.MeshStandardMaterial({ color: 0xb8e2f7, roughness: 0.08, metalness: 0.3, emissive: 0xffe8b0, emissiveIntensity: 0.35 });
  for (const s of [-1, 1]) {
    lot.add(box(w / 2 - 0.08, h, 0.06, pane, x + (s * w) / 4, h / 2, z + 0.16, false));
    lot.add(box(0.1, h, 0.1, frame, x + (s * w) / 2 - s * 0.05, h / 2, z + 0.16, false));
    lot.add(box(0.06, 0.9, 0.06, mat(0xd8dde2, { metalness: 0.7 }), x + s * 0.28, h * 0.5, z + 0.24, false));
  }
  lot.add(box(0.1, h, 0.1, frame, x, h / 2, z + 0.16, false));
  lot.add(box(w + 0.2, 0.18, 0.1, frame, x, h + 0.05, z + 0.16, false));
  lot.add(box(w + 0.6, 0.04, 1.6, mat(0x44302a), x, 0.045, z + 0.9, false));
};

// ---------------------------------------------------------------------------------------------------------------------

/** École avec cour de récréation : toboggan, balançoires, panier de basket, marelle. */
export function buildSchool(lot: Lot) {
  const { ctx } = lot;
  const W = 44, Dp = 13, H = 9, z0 = -36;
  block(lot, W, Dp, H, z0, 0xf6e7c1, 0xc0392b);
  // toit en tuiles au-dessus
  const roof = gableRoof(W, Dp, 3.4, new T.MeshStandardMaterial({ map: roofTexture('#8e3b2d'), roughness: 0.8 }), 0.6);
  roof.position.set(0, H + 0.6, z0 - Dp / 2);
  lot.add(roof);
  lot.windows(10, 2, -19.5, 4.3, 2.3, 3.6, z0 + 0.03, 1, 2.2, 2.0);
  door(lot, 0, z0, 3.6, 3.0, 0x1d4e89);
  lot.sign('ÉCOLE JULES-FERRY', '#1d4e89', '#ffffff', 14, 1.6, 0, H - 1.1, z0 + 0.08);
  // horloge
  lot.add(cyl(1.1, 1.1, 0.2, mat(0xffffff), 0, H + 2.0, z0 + 0.1, 20).rotateX(Math.PI / 2));
  const hand = box(0.08, 0.8, 0.05, mat(0x111111), 0, H + 2.0, z0 + 0.25, false);
  lot.add(hand);
  // cour
  lot.ground(-W / 2 - 2, W / 2 + 2, z0 + 0.5, -2, 0xb7a99a, 0.03, '#b7a99a');
  lot.paint(-14, -6, -16, -6, 24, (g, w, h) => {
    // marelle
    g.fillStyle = 'rgba(0,0,0,0)';
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 6;
    g.font = 'bold 34px sans-serif';
    g.fillStyle = '#ffffff';
    const cells = [[0, 0], [0, 1], [-0.5, 2], [0.5, 2], [0, 3], [-0.5, 4], [0.5, 4], [0, 5]];
    cells.forEach(([cx, cy], i) => {
      const x = w / 2 + cx * 52 - 26, y = h - 20 - (cy + 1) * 52;
      g.strokeRect(x, y, 52, 52);
      g.fillText(String(i + 1), x + 16, y + 38);
    });
    g.strokeStyle = '#ffd23f';
    g.beginPath();
    g.arc(w / 2, 50, 36, 0, Math.PI * 2);
    g.stroke();
  }, 0.05);
  // toboggan
  const red = mat(0xe63946), yellow = mat(0xffd23f), blue = mat(0x3a86ff);
  for (const sx of [-0.7, 0.7]) lot.add(box(0.12, 2.6, 0.12, blue, 8 + sx, 1.3, -18));
  lot.add(box(1.6, 0.15, 1.6, yellow, 8, 2.6, -18));
  const slide = box(1.2, 0.1, 4.2, red, 8, 1.35, -15.4);
  slide.rotation.x = -0.6;
  lot.add(slide);
  lot.solid(7, 9, -19, -13.5, 2.8);
  // balançoires animées
  const swings: T.Group[] = [];
  lot.add(box(6, 0.15, 0.15, mat(0x495057), 15, 3.2, -22));
  for (const sx of [-3, 3]) {
    const a = box(0.12, 3.4, 0.12, mat(0x495057), 15 + sx, 1.6, -22);
    lot.add(a);
  }
  for (const sx of [-1.4, 1.4]) {
    const sw = new T.Group();
    sw.add(box(0.03, 2.2, 0.03, mat(0x222222), -0.35, -1.1, 0, false), box(0.03, 2.2, 0.03, mat(0x222222), 0.35, -1.1, 0, false), box(0.8, 0.08, 0.35, red, 0, -2.2, 0));
    sw.position.set(15 + sx, 3.15, -22);
    lot.add(sw);
    swings.push(sw);
  }
  lot.solid(11.8, 18.2, -22.3, -21.7, 3.3);
  // panier de basket
  lot.add(cyl(0.12, 0.12, 3.6, mat(0x495057), -18, 1.8, -24, 8), box(1.8, 1.1, 0.08, mat(0xffffff), -18, 3.6, -23.6));
  const hoop = new T.Mesh(new T.TorusGeometry(0.3, 0.03, 6, 16), mat(0xff6b00));
  hoop.rotation.x = Math.PI / 2;
  hoop.position.set(-18, 3.2, -23.1);
  lot.add(hoop);
  lot.paint(-22, -14, -24, -10, 12, (g, w, h) => {
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.beginPath();
    g.arc(w / 2, 4, 40, 0, Math.PI);
    g.stroke();
  }, 0.045);
  lot.solid(-18.2, -17.8, -24.2, -23.8, 4);
  // clôture de la cour avec portail
  lot.fence(-W / 2 - 2, -2, -3, -2, 1.1, 0x2a9d8f);
  lot.fence(3, -2, W / 2 + 2, -2, 1.1, 0x2a9d8f);
  lot.fence(-W / 2 - 2, -2, -W / 2 - 2, z0, 1.1, 0x2a9d8f);
  lot.fence(W / 2 + 2, -2, W / 2 + 2, z0, 1.1, 0x2a9d8f);
  // mât et drapeau
  lot.add(cyl(0.08, 0.08, 8, mat(0xdee2e6, { metalness: 0.6 }), -5, 4, -4, 8));
  const flag = new T.Group();
  flag.add(box(0.6, 1.0, 0.02, mat(0x0055a4), 0.3, 0, 0, false), box(0.6, 1.0, 0.02, mat(0xffffff), 0.9, 0, 0, false), box(0.6, 1.0, 0.02, mat(0xef4135), 1.5, 0, 0, false));
  flag.position.set(-5, 7.4, -4);
  lot.add(flag);
  lot.solid(-5.2, -4.8, -4.2, -3.8, 8);

  ctx.crowds.push({ zone: lot.rect(-W / 2, W / 2, z0 + 2, -4), count: 9, kids: true });
  lot.npc(-3, z0 + 3, 0, 'Mme Lemaître', 'Institutrice', ['La récré dure encore dix minutes !', 'Aujourd\'hui, leçon de géographie : le village a quatre avenues et un rond-point.', 'Les enfants adorent la marelle. Moi aussi, en secret.'], 'idle', 5);
  lot.act(3.5, z0 + 1.5, 4, () => 'Sonner la cloche de la récré', () => {
    ctx.sfx.bell(lot.world(0, H, z0));
    ctx.hud.toast('🔔 Driiiing ! C\'est la récré !', 2500);
    ctx.flushBirds?.(lot.world(0, 0, z0));
    ctx.game.visit('school', '🏫', 'L\'école');
  });
  lot.coin(8, -18, 3.4);
  lot.poi('🏫', 'École', 0, z0 - 5);
  lot.noTree(-W / 2 - 3, W / 2 + 3, z0 - Dp - 2, 0);
  lot.map('#f6e7c1', -W / 2, W / 2, z0 - Dp, z0);
  ctx.updaters.push((_dt, t) => {
    swings.forEach((s, i) => (s.rotation.x = Math.sin(t * 2.2 + i * 1.7) * 0.55));
    hand.rotation.z = -t * 0.1;
    flag.rotation.y = Math.sin(t * 1.3) * 0.25;
  });
}

/** Hôpital : bloc blanc, entrée des urgences, ambulance, héliport avec hélicoptère. */
export function buildHospital(lot: Lot, rng: Rng) {
  const { ctx } = lot;
  const W = 40, Dp = 18, H = 21, z0 = -24;
  block(lot, W, Dp, H, z0, 0xf8f9fa, 0x74c0fc);
  lot.windows(11, 5, -18, 3.6, 5.5, 3.4, z0 + 0.03);
  lot.add(box(W + 0.2, 4.2, 0.3, mat(0x74c0fc), 0, 2.1, z0 + 0.1));
  door(lot, 0, z0 + 0.2, 4, 3.2, 0xe9ecef);
  // auvent des urgences
  lot.add(box(14, 0.4, 7, mat(0xe03131), 0, 4.4, z0 + 3.6));
  lot.roof(-7, 7, z0 + 0.1, z0 + 7.1, 4.2);
  for (const sx of [-6.5, 6.5]) lot.add(cyl(0.22, 0.22, 4.2, mat(0xdee2e6), sx, 2.1, z0 + 6.8, 10));
  lot.solid(-6.8, -6.2, z0 + 6.5, z0 + 7.1, 4.2);
  lot.solid(6.2, 6.8, z0 + 6.5, z0 + 7.1, 4.2);
  lot.sign('URGENCES', '#e03131', '#ffffff', 8, 1.2, 0, 5.1, z0 + 7.15, 0, 1.4);
  lot.sign('HÔPITAL SAINT-LUC', '#1864ab', '#ffffff', 18, 2, 0, H - 1.6, z0 + 0.1);
  // grande croix rouge lumineuse
  const cross = new T.MeshStandardMaterial({ color: 0xff3333, emissive: 0xff2222, emissiveIntensity: 0.4 });
  lot.add(box(1.2, 4, 0.4, cross, W / 2 - 3, H - 5, z0 + 0.25, false), box(4, 1.2, 0.4, cross, W / 2 - 3, H - 5, z0 + 0.25, false));
  // héliport sur le toit
  lot.paint(-8, 8, z0 - Dp / 2 - 8, z0 - Dp / 2 + 8, 16, (g, w, h) => {
    g.fillStyle = '#3d4148';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(w / 2, h / 2, w / 2 - 12, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = 'bold 150px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('H', w / 2, h / 2 + 8);
  }, H + 0.62);
  ctx.pavedAreas.pop(); // l'héliport est sur le toit : pas une surface au sol
  const heli = new T.Group();
  const body = sphere(1.3, mat(0xe03131), 0, 1.3, 0, 14);
  body.scale.set(1, 0.9, 1.6);
  heli.add(body, box(0.35, 0.35, 4, mat(0xe03131), 0, 1.5, 3), box(0.08, 1.2, 0.6, mat(0xffffff), 0.2, 1.8, 4.9));
  for (const sx of [-0.9, 0.9]) heli.add(box(0.1, 0.1, 3.2, mat(0x343a40), sx, 0.15, 0));
  heli.add(box(1.9, 0.08, 0.1, mat(0x343a40), 0, 0.4, 0.8), box(1.9, 0.08, 0.1, mat(0x343a40), 0, 0.4, -0.8));
  const rotor = new T.Group();
  rotor.add(box(9, 0.06, 0.3, mat(0x222222), 0, 0, 0, false), box(0.3, 0.06, 9, mat(0x222222), 0, 0, 0, false));
  rotor.position.y = 2.6;
  heli.add(rotor);
  heli.position.set(0, H + 0.6, z0 - Dp / 2);
  heli.rotation.y = 0.6;
  lot.add(heli);
  // ambulance (fourgon)
  const amb = new T.Group();
  amb.add(box(2.2, 2.4, 5.4, mat(0xffffff), 0, 1.5, 0), box(2.22, 0.4, 5.42, mat(0x2b8a3e), 0, 1.3, 0), box(2.0, 0.8, 0.1, new T.MeshStandardMaterial({ color: 0x9fd3f5, roughness: 0.1 }), 0, 2.0, -2.72, false));
  for (const [wx, wz] of [[-1, -1.8], [1, -1.8], [-1, 1.8], [1, 1.8]]) amb.add(cyl(0.42, 0.42, 0.3, mat(0x1b1b1b), wx * 1.05, 0.42, wz, 12).rotateZ(Math.PI / 2));
  amb.position.set(-11, 0, z0 + 4.5);
  amb.rotation.y = Math.PI / 2;
  lot.add(amb);
  lot.solid(-13.8, -8.2, z0 + 3.3, z0 + 5.7, 3);
  const flash = beacon(lot, -11, 2.85, z0 + 4.5, 0x2255ff, 0xff2222);
  // parvis
  lot.ground(-W / 2, W / 2, z0 + 0.5, -1, 0x9aa0a6, 0.03, '#9aa0a6');
  for (const sx of [-15, 15]) addBench(ctx, lot.world(sx, 0, z0 + 8).x, lot.world(sx, 0, z0 + 8).z, lot.yaw());
  lot.npc(-2.5, z0 + 2, 0, 'Dr Pasteur', 'Médecin', ['Mangez cinq fruits et légumes par jour. Et une crêpe le dimanche.', 'Une boule de neige dans l\'œil ? Ça arrive plus souvent qu\'on ne le croit !', 'L\'hélicoptère est prêt à décoller en cas d\'urgence.'], 'emote-yes', 5);
  lot.npc(3, z0 + 3.5, -0.4, 'Inès', 'Infirmière', ['Il faut bien s\'hydrater, même en hiver !', 'Le service pédiatrie a des murs peints de dinosaures.'], 'idle', 4);
  let emergency = 0;
  lot.act(0, z0 + 2.2, 4.2, () => 'Passer une consultation', () => {
    const verdicts = ['Tension parfaite, cœur d\'athlète. Continuez à marcher dans le village !', 'Un léger manque de chocolat chaud. Ordonnance : un passage chez le chocolatier.', 'Tout va bien ! Vous avez juste un peu trop couru après les pièces dorées.', 'Petit coup de froid : bonnet obligatoire jusqu\'au printemps.'];
    ctx.hud.say('Dr Pasteur', rand.pick(verdicts), 5000);
    ctx.sfx.melody([660, 880], 0.15);
    emergency = 5;
    ctx.sfx.siren(lot.world(-11, 2, z0 + 4.5), 3);
    ctx.game.visit('hospital', '🏥', 'L\'hôpital');
  });
  lot.coin(10, z0 + 10);
  lot.poi('🏥', 'Hôpital', 0, z0 - Dp / 2);
  lot.noTree(-W / 2 - 3, W / 2 + 3, z0 - Dp - 3, 0);
  lot.map('#f8f9fa', -W / 2, W / 2, z0 - Dp, z0);
  void rng;
  ctx.updaters.push((dt, t) => {
    rotor.rotation.y += dt * (emergency > 0 ? 25 : 0.6);
    emergency = Math.max(0, emergency - dt);
    flash(t, emergency > 0);
    cross.emissiveIntensity = 0.4 + ctx.env.night * 1.5;
  });
}

/** Commissariat de police avec voiture à gyrophare. */
export function buildPolice(lot: Lot, rng: Rng) {
  const { ctx } = lot;
  const W = 26, Dp = 14, H = 9, z0 = -14;
  block(lot, W, Dp, H, z0, 0xdbe4ee, 0x1d3557);
  lot.add(box(W + 0.1, 1.0, Dp + 0.1, mat(0x1d3557), 0, 3.9, z0 - Dp / 2));
  lot.windows(6, 2, -10.5, 4.2, 2.1, 4.2, z0 + 0.03);
  door(lot, 0, z0, 2.6, 3, 0x1d3557);
  lot.sign('POLICE MUNICIPALE', '#1d3557', '#ffffff', 12, 1.5, 0, H - 1.6, z0 + 0.08);
  lot.add(cyl(0.08, 0.08, 7, mat(0xdee2e6, { metalness: 0.6 }), 10, 3.5, -3, 8));
  lot.add(box(1.8, 1.1, 0.03, mat(0x0055a4), 10.9, 6.3, -3, false));
  lot.solid(9.8, 10.2, -3.2, -2.8, 7);
  // voiture de police
  const car = parked(lot, rng, -7, -6, Math.PI / 2, CAR_MODELS[2]);
  car.holder.traverse((o) => {
    const m = o as T.Mesh;
    if (m.isMesh) (m.material as T.MeshStandardMaterial).color.set(0xf8f9fa);
  });
  car.holder.add(box(2.0, 0.3, 1.0, mat(0x1d3557), 0, 0.85, 0, false));
  const flash = beacon(lot, -7, 2.0, -6);
  lot.ground(-W / 2 - 1, W / 2 + 1, z0 + 0.5, -1, 0x868e96, 0.03, '#868e96');
  lot.npc(2.5, z0 + 2.2, 0, 'Brigadier Lebrun', 'Policier', ['Tout est calme au village. Sauf les canards, ils sont agités.', 'On m\'a signalé des jets de boules de neige. Vous ne sauriez rien à ce sujet ?', 'Respectez le 30 km/h près du rond-point !'], 'idle', 5);
  let alarm = 0;
  lot.act(-7, -3, 4.5, () => 'Déclencher le gyrophare', () => {
    alarm = 4;
    ctx.sfx.siren(lot.world(-7, 1, -6), 4);
    ctx.hud.toast('🚨 Pin-pon ! (le brigadier vous regarde d\'un air sévère)', 3000);
    ctx.game.visit('police', '🚓', 'Le commissariat');
  });
  lot.poi('🚓', 'Police', 0, z0 - Dp / 2);
  lot.noTree(-W / 2 - 2, W / 2 + 2, z0 - Dp - 2, 0);
  lot.map('#dbe4ee', -W / 2, W / 2, z0 - Dp, z0);
  ctx.updaters.push((dt, t) => {
    alarm = Math.max(0, alarm - dt);
    flash(t, alarm > 0);
  });
}

/** Musée des beaux-arts : escalier, colonnade, fronton, statue et bannières. */
export function buildMuseum(lot: Lot) {
  const { ctx } = lot;
  const W = 36, Dp = 22, H = 12, z0 = -14;
  const stone = dayFill(0xeee4cf, 0.6);
  lot.add(box(W, H, Dp, stone, 0, H / 2 + 1.2, z0 - Dp / 2));
  lot.solid(-W / 2, W / 2, z0 - Dp, z0, H + 1.2);
  // soubassement + marches
  for (let i = 0; i < 4; i++) lot.add(box(W + 4 - i * 0.8, 0.3, 6 - i * 1.2, mat(0xe3d9c6), 0, 0.15 + i * 0.3, z0 + 3 - i * 0.6));
  const steps = lot.rect(-W / 2 - 2, W / 2 + 2, z0 - 0.5, z0 + 6);
  ctx.groundHeights.push((x, z) => {
    const r = steps;
    return x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ ? 0.6 : null;
  });
  // colonnes
  for (let i = 0; i < 8; i++) {
    const x = -W / 2 + 2.5 + i * ((W - 5) / 7);
    lot.add(cyl(0.65, 0.75, H - 1, stone, x, (H - 1) / 2 + 1.2, z0 + 2.2, 16), box(1.7, 0.4, 1.7, mat(0xe3d9c6), x, H + 0.4, z0 + 2.2));
    lot.solid(x - 0.7, x + 0.7, z0 + 1.5, z0 + 2.9, H);
  }
  lot.add(box(W + 1, 1.2, 4.2, stone, 0, H + 1.2, z0 + 1.1));
  lot.roof(-W / 2, W / 2, z0, z0 + 3.2, H + 0.6); // sous la colonnade
  // fronton
  const pedShape = new T.Shape();
  pedShape.moveTo(-W / 2 - 0.5, 0);
  pedShape.lineTo(W / 2 + 0.5, 0);
  pedShape.lineTo(0, 4.5);
  pedShape.closePath();
  const ped = new T.Mesh(new T.ExtrudeGeometry(pedShape, { depth: 4, bevelEnabled: false }), stone);
  ped.position.set(0, H + 1.8, z0 - 0.9);
  ped.castShadow = true;
  lot.add(ped);
  lot.sign('MUSÉE DES BEAUX-ARTS', '#7f5539', '#fff8e7', 16, 1.4, 0, H + 1.2, z0 + 3.25, 0, 0.6);
  // grande porte à deux battants, au sommet des marches (le bas de la façade est à 1,2 m)
  const oak = mat(0x5a3418);
  lot.add(box(4.4, 5.0, 0.2, mat(0xcfc2a4), 0, 1.2 + 2.5, z0 + 0.08, false));
  for (const sx of [-1, 1]) {
    lot.add(box(1.9, 4.5, 0.12, oak, sx * 1.0, 1.2 + 2.25, z0 + 0.2, false));
    lot.add(box(1.5, 0.12, 0.05, mat(0x3b2410), sx * 1.0, 1.2 + 3.2, z0 + 0.27, false));
    lot.add(box(1.5, 0.12, 0.05, mat(0x3b2410), sx * 1.0, 1.2 + 1.3, z0 + 0.27, false));
    lot.add(sphere(0.08, mat(0xd4af37, { metalness: 0.7, roughness: 0.3 }), sx * 0.2, 1.2 + 2.2, z0 + 0.3, 8));
  }
  lot.add(box(0.06, 4.5, 0.06, mat(0x3b2410), 0, 1.2 + 2.25, z0 + 0.28, false));
  // bannières d'exposition
  const banners = [['IMPRESSIONNISTES', '#3a5a40'], ['DINOSAURES', '#9d0208']] as const;
  banners.forEach(([txt, bg], i) => {
    const tex = canvasTex(128, 512, (c, w, h) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd23f';
      c.fillRect(0, 0, w, 10);
      c.fillRect(0, h - 10, w, 10);
      c.fillStyle = '#ffffff';
      c.font = `bold ${Math.min(52, 470 / txt.length)}px "Segoe UI", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      [...txt].forEach((ch, k) => c.fillText(ch, w / 2, 30 + (k + 0.5) * ((h - 60) / txt.length)));
    });
    const b = new T.Mesh(new T.PlaneGeometry(1.5, 6), new T.MeshStandardMaterial({ map: tex, roughness: 0.8, side: T.DoubleSide }));
    b.position.set((i ? 1 : -1) * (W / 2 - 2.5), 7, z0 + 2.95);
    lot.add(b, box(1.8, 0.08, 0.08, mat(0x343a40), b.position.x, 10.05, z0 + 2.95, false));
  });
  // statue du penseur (abstraite) sur socle
  lot.add(box(2, 1.6, 2, mat(0xadb5bd), -12, 0.8, -2.5));
  const bronze = mat(0x7a5c3a, { metalness: 0.6, roughness: 0.4 });
  lot.add(sphere(0.6, bronze, -12, 2.3, -2.5, 10), sphere(0.35, bronze, -12, 3.2, -2.3, 10), cyl(0.2, 0.25, 0.9, bronze, -12, 1.95, -2.1, 8));
  lot.solid(-13, -11, -3.5, -1.5, 3.5);
  // squelette de dinosaure géant (sur la pelouse, côté droit)
  const bone = mat(0xf1e9d2);
  const dino = new T.Group();
  for (let i = 0; i < 12; i++) {
    const k = i / 11;
    dino.add(sphere(0.35 - k * 0.15, bone, -3 + i * 0.6, 3.2 + Math.sin(k * Math.PI) * 0.8 - k * 1.2, 0, 8));
    if (i > 2 && i < 8) dino.add(box(0.1, 1.6, 0.1, bone, -3 + i * 0.6, 2.4, 0.4, false), box(0.1, 1.6, 0.1, bone, -3 + i * 0.6, 2.4, -0.4, false));
  }
  const skull = box(1.4, 0.8, 0.8, bone, -3.8, 3.6, 0);
  dino.add(skull);
  for (const [lx, lz] of [[-1, 0.5], [-1, -0.5], [1.8, 0.5], [1.8, -0.5]]) dino.add(box(0.2, 2.6, 0.2, bone, lx, 1.3, lz));
  dino.position.set(11, 0, -3.5);
  lot.add(dino);
  lot.solid(7, 15, -4.3, -2.7, 4);
  lot.npc(2, z0 + 4.5, 0, 'Mme Monet', 'Conservatrice', ['Notre collection compte trois cents tableaux… et un squelette de dinosaure !', 'Ne touchez pas les toiles, même avec des gants de neige.', 'La statue s\'appelle "L\'Habitant pensif". Il pense à son déjeuner.'], 'emote-yes', 5);
  const facts = [
    'Salle 1 : « Les Nymphéas du Village », peints au bord de l\'étang par un artiste distrait.',
    'Salle 2 : le tableau « Rond-point au crépuscule » — remarquez les phares, huile sur toile, 1898.',
    'Salle 3 : une sculpture de la montgolfière en allumettes. 40 000 allumettes !',
    'Salle 4 : le squelette du « Villagosaurus », retrouvé sous la ferme en 1952.',
    'Salle 5 : la toute première pièce dorée du village, frappée en 1789.',
  ];
  let fi = 0;
  lot.act(0, z0 + 4.6, 4.5, () => 'Visiter l\'exposition', () => pay(ctx, 0, () => {
    ctx.hud.say('Guide du musée', facts[fi++ % facts.length], 6000);
    ctx.sfx.melody([523, 659, 784], 0.2);
    ctx.effects.sparkleBurst(lot.world(0, 2, z0 + 3), 0xffd23f, 20);
    ctx.game.visit('museum', '🖼️', 'Le musée');
  }), 0.6);
  lot.coin(11, -1.8, 4.3);
  lot.poi('🏛️', 'Musée', 0, z0 - Dp / 2);
  lot.noTree(-W / 2 - 3, W / 2 + 3, z0 - Dp - 3, 0);
  lot.map('#eee4cf', -W / 2, W / 2, z0 - Dp, z0);
}

/** Salle de concert : marquise à ampoules qui clignotent, grosse note de musique, musicien de rue. */
export function buildConcertHall(lot: Lot) {
  const { ctx } = lot;
  const W = 32, Dp = 22, H = 13, z0 = -12;
  block(lot, W, Dp, H, z0, 0x3d2c4e, 0xffd23f);
  // marquise
  lot.add(box(20, 2.4, 3, mat(0x1b1b1f), 0, 5.4, z0 + 1.5));
  lot.roof(-10, 10, z0, z0 + 3, 4.2);
  lot.sign('SALLE DES ÉTOILES', '#1b1b1f', '#ffd23f', 18, 1.6, 0, 5.6, z0 + 3.05, 0, 1.6);
  const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.12, 6, 5), new T.MeshBasicMaterial({ color: 0xffffff }), 44);
  const m = new T.Matrix4();
  for (let i = 0; i < 44; i++) {
    const top = i < 22;
    m.makeTranslation(-9.6 + (i % 22) * 0.915, top ? 6.75 : 4.25, z0 + 3.05);
    bulbs.setMatrixAt(i, m);
  }
  lot.add(bulbs);
  door(lot, -4, z0, 3, 3.2, 0x5a189a);
  door(lot, 4, z0, 3, 3.2, 0x5a189a);
  // affiche
  lot.sign('CE SOIR : JAZZ & SWING', '#5a189a', '#ffffff', 3, 4, -13, 2.6, z0 + 0.1, 0, 0.8).rotation.z = 0;
  // grande note de musique sur le toit
  const note = new T.Group();
  const gold = new T.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffb703, emissiveIntensity: 0.4, metalness: 0.5 });
  const head = sphere(1.0, gold, 0, 1.0, 0, 14);
  head.scale.set(1.3, 0.9, 0.6);
  note.add(head, box(0.3, 5, 0.3, gold, 1.15, 3.4, 0), box(1.6, 0.6, 0.3, gold, 1.9, 5.6, 0));
  note.position.set(0, H + 0.6, z0 - Dp / 2);
  lot.add(note);
  lot.ground(-W / 2, W / 2, z0 + 0.5, -1, 0x6c5b7b, 0.03, '#3d2c4e');
  lot.npc(10, -4, -0.6, 'Miles', 'Saxophoniste', ['Un petit air de jazz pour vous ? C\'est gratuit, mais les applaudissements sont bienvenus !', 'Ce soir, je joue avec le big band. Venez !', 'Le swing, ça ne s\'apprend pas, ça se ressent.'], 'holding-both', 5);
  const tunes = [
    [392, 440, 494, 587, 494, 440, 392, 330, 392],
    [523, 494, 440, 392, 440, 494, 523, 587, 659],
    [330, 392, 440, 523, 440, 392, 330, 294, 262],
  ];
  let ti = 0, show = 0;
  lot.act(0, z0 + 2, 5, () => 'Écouter le concert', () => {
    const tune = tunes[ti++ % tunes.length];
    ctx.sfx.melody(tune, 0.22, lot.world(0, 3, z0));
    show = tune.length * 0.22 + 0.5;
    ctx.hud.toast('🎷 Le big band entame un standard de swing…', 3000);
    ctx.game.visit('concert', '🎵', 'La salle de concert');
  });
  lot.coin(-10, -3);
  lot.poi('🎵', 'Salle de concert', 0, z0 - Dp / 2);
  lot.noTree(-W / 2 - 2, W / 2 + 2, z0 - Dp - 2, 0);
  lot.map('#3d2c4e', -W / 2, W / 2, z0 - Dp, z0);
  const col = new T.Color();
  let acc = 0;
  ctx.updaters.push((dt, t) => {
    note.rotation.y = Math.sin(t * 0.8) * 0.5;
    note.position.y = H + 0.6 + Math.sin(t * 2) * 0.2;
    gold.emissiveIntensity = 0.4 + ctx.env.night * 1.2;
    acc += dt;
    if (acc > 0.12) {
      acc = 0;
      for (let i = 0; i < 44; i++) bulbs.setColorAt(i, col.setHSL(0.13, 1, (i + Math.floor(t * 8)) % 3 === 0 ? 0.85 : 0.25 + ctx.env.night * 0.1));
      bulbs.instanceColor!.needsUpdate = true;
    }
    if (show > 0) {
      show -= dt;
      if (Math.random() < dt * 6) ctx.effects.sparkleBurst(lot.world(rand.range(-8, 8), rand.range(6, 12), z0 + 2), new T.Color().setHSL(Math.random(), 0.9, 0.6).getHex(), 8);
    }
  });
}

/** Supermarché avec parking, voitures garées et caddies. */
export function buildSupermarket(lot: Lot, rng: Rng) {
  const { ctx } = lot;
  const W = 46, Dp = 24, H = 7.5, z0 = -26;
  block(lot, W, Dp, H, z0, 0xf1f3f5, 0x2b8a3e);
  lot.add(box(W + 0.1, 1.6, 0.2, mat(0x2b8a3e), 0, H - 0.8, z0 + 0.1));
  // grande vitrine
  lot.add(box(W - 8, 3.2, 0.08, new T.MeshStandardMaterial({ color: 0x9fd3f5, roughness: 0.1, metalness: 0.3, emissive: 0xffe8b0, emissiveIntensity: 0.3 }), 0, 2.0, z0 + 0.06, false));
  lot.sign('SUPER MARCHÉ FRAIS', '#2b8a3e', '#ffffff', 22, 1.6, 0, H - 0.8, z0 + 0.25, 0, 1.2);
  lot.add(box(10, 0.3, 3, mat(0x2b8a3e), 0, 3.8, z0 + 1.5));
  lot.roof(-5, 5, z0, z0 + 3, 3.65); // auvent de l'entrée
  // porte d'entrée coulissante (deux vantaux) : sans elle la façade n'était qu'une vitre sans ouverture
  slidingDoor(lot, 0, z0, 4.6, 3.3, 0x2b8a3e);
  // parking
  lot.ground(-W / 2, W / 2, z0 + 0.5, -1, 0x4b4e55, 0.03, '#4b4e55');
  for (let i = 0; i <= 10; i++) lot.add(box(0.15, 0.01, 4.6, new T.MeshBasicMaterial({ color: 0xf4f4ee }), -20 + i * 4, 0.045, -6, false));
  for (let i = 0; i < 10; i++) if (rng.chance(0.65)) parked(lot, rng, -18 + i * 4, -6, i % 2 ? 0 : Math.PI);
  // caddies
  const metal = mat(0xadb5bd, { metalness: 0.7, roughness: 0.3 });
  for (let i = 0; i < 6; i++) {
    const c = new T.Group();
    c.add(box(0.7, 0.6, 1.0, new T.MeshStandardMaterial({ color: 0xadb5bd, wireframe: true }), 0, 0.75, 0, false), box(0.7, 0.05, 1.0, metal, 0, 0.45, 0, false), box(0.7, 0.05, 0.05, mat(0xe03131), 0, 1.1, 0.55, false));
    c.position.set(14 + i * 0.35, 0, z0 + 3.5);
    lot.add(c);
  }
  lot.solid(13.5, 16.5, z0 + 2.9, z0 + 4.1, 1.2);
  // abri chariots : un toit posé sur quatre poteaux (il flottait dans le vide, sans rien pour le porter)
  {
    const sx = 15, sz = z0 + 3.5;
    const pole = mat(0xadb5bd, { metalness: 0.6, roughness: 0.4 });
    lot.add(box(4.4, 0.1, 2.4, mat(0x2b8a3e), sx, 2.35, sz), box(4.46, 0.04, 2.46, mat(0xf1f3f5), sx, 2.43, sz, false));
    lot.roof(sx - 2.2, sx + 2.2, sz - 1.2, sz + 1.2, 2.3);
    for (const dx of [-2, 2])
      for (const dz of [-1, 1]) {
        lot.add(cyl(0.06, 0.06, 2.35, pole, sx + dx, 1.175, sz + dz, 8));
        lot.solid(sx + dx - 0.08, sx + dx + 0.08, sz + dz - 0.08, sz + dz + 0.08, 2.4);
      }
  }
  addTrashBin(ctx, lot.world(-12, 0, z0 + 1.5).x, lot.world(-12, 0, z0 + 1.5).z);
  lot.npc(-3, z0 + 1.8, 0, 'Josiane', 'Caissière', ['Promotion du jour : trois paquets de pâtes pour le prix de deux !', 'Vous avez la carte de fidélité ?', 'Le rayon chocolat est vide depuis Noël, désolée.'], 'idle', 4.5);
  const lists = ['🛒 Pâtes, tomates, parmesan… et un paquet de bonbons pour la route !', '🛒 Lait, œufs, farine : c\'est parti pour des crêpes ce soir.', '🛒 Clémentines, chocolat, guirlandes en promo. Joyeuses fêtes !'];
  lot.act(3, z0 + 2, 4.5, () => 'Faire les courses', () => pay(ctx, 0, () => {
    ctx.hud.toast(rand.pick(lists), 3800);
    ctx.sfx.beep(1200, 0.08);
    setTimeout(() => ctx.sfx.beep(1200, 0.08), 250);
    ctx.game.visit('supermarket', '🛒', 'Le supermarché');
  }));
  lot.coin(-20, -3);
  lot.poi('🛒', 'Supermarché', 0, z0 - Dp / 2);
  lot.noTree(-W / 2 - 2, W / 2 + 2, z0 - Dp - 2, 0);
  lot.map('#f1f3f5', -W / 2, W / 2, z0 - Dp, z0);
}

/** Station-service : auvent lumineux, pompes, boutique, totem des prix. */
export function buildGasStation(lot: Lot, rng: Rng) {
  const { ctx } = lot;
  lot.ground(-16, 16, -26, -0.5, 0x5c5f66, 0.03, '#5c5f66');
  // auvent
  const under = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.2 });
  NEON.push({ m: under, day: 0.2, night: 1.2 });
  lot.add(box(22, 0.8, 11, mat(0xf03e3e), 0, 5.4, -10), box(21.5, 0.05, 10.5, under, 0, 4.97, -10, false));
  lot.roof(-11, 11, -15.5, -4.5, 4.95);
  for (const [px, pz] of [[-9, -6], [9, -6], [-9, -14], [9, -14]]) {
    lot.add(box(0.5, 5, 0.5, mat(0xe9ecef), px, 2.5, pz));
    lot.solid(px - 0.3, px + 0.3, pz - 0.3, pz + 0.3, 5);
  }
  lot.sign('ÉTOILE CARBURANT', '#f03e3e', '#ffffff', 10, 0.7, 0, 5.4, -4.48, 0, 1.2);
  // îlots de pompes
  for (const px of [-4, 4]) {
    lot.add(box(1.2, 0.25, 6, mat(0xdee2e6), px, 0.12, -10));
    for (const pz of [-12, -8]) {
      lot.add(box(0.9, 1.8, 0.6, mat(0x343a40), px, 1.15, pz), box(0.7, 0.4, 0.62, mat(0x74c0fc, { emissive: 0x339af0, emissiveIntensity: 0.6 }), px, 1.7, pz, false));
    }
    lot.solid(px - 0.6, px + 0.6, -13, -7, 2);
  }
  // boutique
  block(lot, 14, 8, 4.2, -18, 0xffffff, 0xf03e3e);
  lot.add(box(10, 2.4, 0.06, new T.MeshStandardMaterial({ color: 0x9fd3f5, roughness: 0.1, emissive: 0xffe8b0, emissiveIntensity: 0.3 }), 0, 1.6, -17.95, false));
  // totem des prix
  lot.add(box(0.4, 6, 0.4, mat(0x343a40), 14, 3, -2));
  const totem = lot.sign('SP95 1,79  ·  GAZOLE 1,69', '#111111', '#ffd23f', 2.6, 3.2, 14, 5, -1.78, 0, 1.4);
  totem.rotation.z = 0;
  lot.solid(13.7, 14.3, -2.3, -1.7, 6);
  parked(lot, rng, -4, -15.5, 0);
  lot.npc(1.5, -16.5, 0, 'Kévin', 'Pompiste', ['Le plein, monsieur-dame ? Je vérifie aussi l\'huile.', 'Un café de la machine ? Il est… liquide.', 'Les pilotes du circuit viennent faire le plein ici avant les courses.'], 'idle', 4.5);
  lot.act(4, -6, 4, () => 'Faire le plein', () => pay(ctx, 0, () => {
    ctx.hud.toast('⛽ Glouglouglou… Réservoir plein ! La route vous appartient.', 3200);
    ctx.sfx.whoosh();
    ctx.effects.puff(lot.world(4, 1.2, -6), 0xe9ecef, 8);
    ctx.game.visit('gas', '⛽', 'La station-service');
  }));
  lot.poi('⛽', 'Station-service', 0, -10);
  lot.noTree(-17, 17, -27, 0);
}

/** Garage automobile : atelier ouvert, voiture sur le pont élévateur, piles de pneus. */
export function buildGarage(lot: Lot, rng: Rng) {
  const { ctx } = lot;
  const W = 20, Dp = 14, H = 7, z0 = -6;
  const wall = dayFill(0xced4da, 0.6);
  // atelier ouvert en façade
  lot.add(box(W, H, 0.4, wall, 0, H / 2, z0 - Dp + 0.2), box(0.4, H, Dp, wall, -W / 2 + 0.2, H / 2, z0 - Dp / 2), box(0.4, H, Dp, wall, W / 2 - 0.2, H / 2, z0 - Dp / 2));
  lot.add(box(W, 0.4, Dp, mat(0x868e96), 0, H, z0 - Dp / 2), box(W, H - 4.5, 0.4, wall, 0, 4.5 + (H - 4.5) / 2, z0 - 0.2));
  lot.add(box(W - 0.8, 0.1, Dp - 0.8, lit(0x495057, 0.4), 0, 0.05, z0 - Dp / 2, false));
  // l'atelier est couvert : ni pluie, ni neige, ni herbe dedans
  lot.roof(-W / 2, W / 2, z0 - Dp, z0, H - 0.2);
  lot.solid(-W / 2, -W / 2 + 0.4, z0 - Dp, z0, H);
  lot.solid(W / 2 - 0.4, W / 2, z0 - Dp, z0, H);
  lot.solid(-W / 2, W / 2, z0 - Dp, z0 - Dp + 0.4, H);
  lot.sign('GARAGE MÉCANIQUE MARCEL', '#e8590c', '#ffffff', 14, 1.4, 0, 5.6, z0 + 0.02, 0, 1.1);
  // pont élévateur avec voiture qui monte et descend
  for (const sx of [-1.6, 1.6]) lot.add(box(0.3, 3.2, 0.3, mat(0xfab005), -4 + sx, 1.6, z0 - 8));
  const lift = new T.Group();
  lift.add(box(3.6, 0.15, 5, mat(0xfab005), 0, 0, 0));
  const liftCar = makeCar(ctx, rng);
  liftCar.holder.position.y = 0.08;
  lift.add(liftCar.holder);
  lift.position.set(-4, 0.4, z0 - 8);
  lot.add(lift);
  lot.solid(-6.2, -1.8, z0 - 10.8, z0 - 5.2, 2);
  // pneus
  const tire = mat(0x1b1b1b);
  for (let s = 0; s < 3; s++) for (let k = 0; k < 4; k++) lot.add(cyl(0.45, 0.45, 0.3, tire, 6 + s * 1.1, 0.15 + k * 0.31, z0 - 3, 12));
  lot.solid(5.4, 8.9, z0 - 3.6, z0 - 2.4, 1.3);
  lot.add(box(3, 1, 0.8, mat(0xc92a2a), 6, 0.5, z0 - 11.5));
  lot.ground(-W / 2, W / 2, z0, -1, 0x6c6f75, 0.03, '#ced4da');
  lot.npc(1.5, z0 - 6, -0.5, 'Marcel', 'Garagiste', ['Votre voiture fait un drôle de bruit ? C\'est sûrement le carburateur.', 'Je répare tout ce qui a des roues. Même les caddies.', 'La voiture sur le pont ? Elle attend une vidange depuis 1998.'], 'interact-right', 6);
  const diags = ['Diagnostic : tout va bien ! Le bruit, c\'était la radio.', 'Diagnostic : il manque un peu d\'air dans le pneu arrière gauche. C\'est réglé !', 'Diagnostic : votre klaxon est trop timide. Je l\'ai rendu plus joyeux.'];
  lot.act(0, z0 + 1.5, 5, () => 'Demander un diagnostic', () => {
    ctx.hud.say('Marcel', rand.pick(diags), 4500);
    ctx.sfx.honk(lot.world(0, 1, z0));
  });
  lot.noTree(-W / 2 - 2, W / 2 + 2, z0 - Dp - 2, 0);
  lot.map('#ced4da', -W / 2, W / 2, z0 - Dp, z0);
  ctx.updaters.push((_dt, t) => (lift.position.y = 0.4 + (Math.sin(t * 0.3) * 0.5 + 0.5) * 1.6));
}

/** Salle de sport : façade vitrée, haltère géant sur le toit. */
export function buildGym(lot: Lot) {
  const { ctx } = lot;
  const W = 20, Dp = 14, H = 8, z0 = -5;
  block(lot, W, Dp, H, z0, 0x343a40, 0xf76707);
  lot.add(box(W - 2, 5, 0.08, new T.MeshStandardMaterial({ color: 0x9fd3f5, roughness: 0.1, metalness: 0.3, emissive: 0xffe8b0, emissiveIntensity: 0.25 }), 0, 3, z0 + 0.06, false));
  // tapis de course visibles derrière la vitre
  for (let i = 0; i < 4; i++) lot.add(box(1.0, 0.4, 2, mat(0x111111), -6 + i * 4, 0.2, z0 - 1.6, false), box(1.0, 1.2, 0.1, mat(0x495057), -6 + i * 4, 1, z0 - 2.6, false));
  lot.sign('FITNESS CLUB', '#f76707', '#ffffff', 10, 1.4, 0, H - 1.2, z0 + 0.15, 0, 1.3);
  slidingDoor(lot, 0, z0, 3.6, 3.2, 0xf76707);
  const db = new T.Group();
  const iron = mat(0x212529, { metalness: 0.6 });
  db.add(box(6, 0.4, 0.4, mat(0xadb5bd, { metalness: 0.8 }), 0, 0, 0));
  for (const sx of [-3, 3]) db.add(cyl(1.2, 1.2, 0.8, iron, sx, 0, 0, 16).rotateZ(Math.PI / 2));
  db.position.set(0, H + 2, z0 - Dp / 2);
  lot.add(db);
  lot.npc(-4, z0 + 2, 0, 'Coach Tony', 'Coach sportif', ['Allez, dix pompes ! Neuf… huit… bon, cinq ça ira.', 'Le meilleur exercice ? Faire le tour du village à pied !', 'Hydratation, sommeil, crêpes. Le trio du champion.'], 'emote-yes', 5);
  let reps = 0;
  lot.act(0, z0 + 1.6, 4, () => 'S\'entraîner', () => {
    reps++;
    ctx.hud.toast(`💪 Séance terminée ! Force +${reps * 5} (record personnel)`, 2600);
    [440, 554, 659].forEach((f, i) => setTimeout(() => ctx.sfx.beep(f, 0.12), i * 150));
    ctx.game.visit('gym', '💪', 'La salle de sport');
  });
  lot.noTree(-W / 2 - 2, W / 2 + 2, z0 - Dp - 2, 0);
  lot.map('#343a40', -W / 2, W / 2, z0 - Dp, z0);
  ctx.updaters.push((_dt, t) => (db.position.y = H + 2 + Math.abs(Math.sin(t * 1.5)) * 0.8));
}

/** Bowling rétro avec quille géante. */
export function buildBowling(lot: Lot) {
  const { ctx } = lot;
  const W = 26, Dp = 20, H = 8, z0 = -6;
  block(lot, W, Dp, H, z0, 0x4dabf7, 0xffffff);
  lot.add(box(W + 0.1, 1.5, Dp + 0.1, mat(0xff6b6b), 0, 1.5, z0 - Dp / 2));
  door(lot, 0, z0, 3, 3, 0x1864ab);
  lot.sign('BOWLING STRIKE', '#ff6b6b', '#ffffff', 14, 2, 0, H - 1.6, z0 + 0.15, 0, 1.6);
  // quille géante
  const pin = new T.Group();
  const white = mat(0xffffff);
  pin.add(sphere(1.4, white, 0, 1.4, 0, 14), sphere(0.85, white, 0, 3.3, 0, 14), cyl(0.55, 0.8, 1.4, white, 0, 2.6, 0, 14), cyl(0.58, 0.58, 0.3, mat(0xe03131), 0, 2.8, 0, 14));
  pin.position.set(-7, H + 0.6, z0 - Dp / 2);
  lot.add(pin);
  const ball = sphere(1.3, mat(0x5f3dc4, { metalness: 0.3, roughness: 0.2 }), 6, H + 1.9, z0 - Dp / 2, 16);
  lot.add(ball);
  lot.npc(3, z0 + 2, 0, 'Dédé', 'Gérant du bowling', ['Chaussures obligatoires ! Taille 42, c\'est ça ?', 'Le record de la piste 3 tient depuis 1987.', 'Visez la quille du milieu, et priez.'], 'idle', 4.5);
  lot.act(-3, z0 + 1.6, 4.2, () => 'Faire une partie', () => pay(ctx, 0, () => {
    const pins = rand.int(3, 10);
    ctx.sfx.whoosh();
    setTimeout(() => ctx.sfx.thud(), 700);
    setTimeout(() => {
      if (pins === 10) {
        ctx.hud.toast('🎳 STRIKE !!! Toutes les quilles sont tombées !', 3500);
        ctx.sfx.melody([523, 659, 784, 1047], 0.12);
        ctx.effects.sparkleBurst(lot.world(-7, H + 3, z0 - 10), 0xffd23f, 40);
      } else ctx.hud.toast(`🎳 ${pins} quille${pins > 1 ? 's' : ''} sur 10 ! Pas mal.`, 2800);
    }, 900);
    ctx.game.visit('bowling', '🎳', 'Le bowling');
  }));
  lot.poi('🎳', 'Bowling', 0, z0 - Dp / 2);
  lot.noTree(-W / 2 - 2, W / 2 + 2, z0 - Dp - 2, 0);
  lot.map('#4dabf7', -W / 2, W / 2, z0 - Dp, z0);
  ctx.updaters.push((_dt, t) => {
    ball.rotation.x = t * 2;
    pin.rotation.z = Math.sin(t * 1.2) * 0.08;
  });
}

const PASTELS = [0xf4a261, 0xe9c46a, 0x8ecae6, 0xcdb4db, 0xb7e4c7, 0xffc8dd, 0xf6bd60, 0xa8dadc, 0xe5989b, 0xd4a373];

/** Immeuble d'habitation (hauteur et couleur aléatoires), balcons, porte numérotée. */
export function buildApartments(lot: Lot, rng: Rng) {
  const { ctx } = lot;
  const W = 16, Dp = 12, floors = rng.int(3, 7), fh = 3.1, H = floors * fh + 1, z0 = -2;
  const color = rng.pick(PASTELS);
  block(lot, W, Dp, H, z0, color, 0xf8f9fa);
  lot.add(box(W + 0.1, 1.0, Dp + 0.1, mat(0x6c757d), 0, 0.5, z0 - Dp / 2));
  lot.windows(4, floors, -5.4, 3.6, 2.6, fh, z0 + 0.03);
  lot.windows(4, floors, -5.4, 3.6, 2.6, fh, z0 - Dp - 0.03, -1);
  lot.sideWindows(3, floors, z0 - 9, 3.4, 2.6, fh, W / 2 + 0.03, 1);
  lot.sideWindows(3, floors, z0 - 9, 3.4, 2.6, fh, -W / 2 - 0.03, -1);
  // balcons avec garde-corps et plantes
  const rail = mat(0x343a40, { metalness: 0.5 });
  for (let f = 1; f < floors; f++) {
    for (const bx of [-3.6, 3.6]) {
      lot.add(box(3.4, 0.15, 1.2, mat(0xf8f9fa), bx, f * fh + 1, z0 + 0.6), box(3.4, 0.9, 0.05, rail, bx, f * fh + 1.5, z0 + 1.2, false));
      if (rng.chance(0.4)) lot.add(sphere(0.35, mat(0x40916c), bx + 1.1, f * fh + 1.45, z0 + 0.7, 8));
    }
  }
  door(lot, 0, z0, 1.8, 2.6, 0x6f4518);
  lot.sign(`${rng.int(2, 98)}`, '#1d3557', '#ffffff', 0.7, 0.5, 1.5, 2.9, z0 + 0.08, 0, 0.6);
  // château d'eau sur le toit
  if (rng.chance(0.5)) {
    lot.add(cyl(1.2, 1.2, 2, mat(0x8d6e63), 4, H + 1.6, z0 - 8, 12));
    for (const sx of [-0.8, 0.8]) lot.add(box(0.15, 1.4, 0.15, mat(0x495057), 4 + sx, H + 0.6, z0 - 8, false));
  } else lot.add(box(3, 1.8, 3, mat(0xadb5bd), -4, H + 1.5, z0 - 7));
  if (rng.chance(0.5)) {
    const bc = lot.world(-6, 0, z0 + 1.2);
    addBush(ctx, bc.x, bc.z, 0.8);
  }
  lot.noTree(-W / 2 - 1, W / 2 + 1, z0 - Dp - 1, 0);
  lot.map(`#${new T.Color(color).getHexString()}`, -W / 2, W / 2, z0 - Dp, z0);
}

/** Court de tennis avec filet, clôture grillagée et deux joueurs. */
export function buildTennis(lot: Lot) {
  const { ctx } = lot;
  const x0 = -16, x1 = 16, z0 = -30, z1 = -2;
  lot.paint(x0, x1, z0, z1, 10, (g, w, h) => {
    g.fillStyle = '#2f9e44';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c2410c';
    g.fillRect(w * 0.12, h * 0.15, w * 0.76, h * 0.7);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.strokeRect(w * 0.12, h * 0.15, w * 0.76, h * 0.7);
    g.strokeRect(w * 0.12, h * 0.25, w * 0.76, h * 0.5);
    g.beginPath();
    g.moveTo(w * 0.3, h * 0.25); g.lineTo(w * 0.3, h * 0.75);
    g.moveTo(w * 0.7, h * 0.25); g.lineTo(w * 0.7, h * 0.75);
    g.moveTo(w * 0.3, h * 0.5); g.lineTo(w * 0.7, h * 0.5);
    g.stroke();
  });
  lot.map('#c2410c', x0, x1, z0, z1);
  // filet
  lot.add(box(0.05, 1, 20, new T.MeshStandardMaterial({ color: 0xffffff, wireframe: true }), 0, 0.5, -16, false), box(0.08, 0.08, 20, mat(0xffffff), 0, 1.0, -16, false));
  for (const sz of [-10, 10]) lot.add(cyl(0.06, 0.06, 1.1, mat(0x343a40), 0, 0.55, -16 + sz, 6));
  lot.solid(-0.15, 0.15, -26, -6, 1);
  // grillage
  const wire = new T.MeshStandardMaterial({ color: 0x2b2f38, wireframe: true });
  for (const [a, b, c, d] of [[x0, x1, z0, z0], [x0, x0, z0, z1], [x1, x1, z0, z1]] as const) {
    const len = Math.hypot(b - a, d - c);
    const along = b !== a;
    lot.add(box(along ? len : 0.05, 3, along ? 0.05 : len, wire, (a + b) / 2, 1.5, (c + d) / 2, false));
    lot.solid(Math.min(a, b) - 0.1, Math.max(a, b) + 0.1, Math.min(c, d) - 0.1, Math.max(c, d) + 0.1, 3);
  }
  const ball = sphere(0.1, mat(0xd8f550, { emissive: 0x9acd32, emissiveIntensity: 0.4 }), 0, 1.5, -16, 8);
  lot.add(ball);
  lot.npc(-11, -16, Math.PI / 2, 'Yannick', 'Joueur de tennis', ['Jeu, set et match ! Enfin… presque.', 'Mon revers est imparable. Mon coup droit, un peu moins.'], 'sprint', 4);
  lot.npc(11, -16, -Math.PI / 2, 'Amélie', 'Joueuse de tennis', ['Quinze-zéro ! Vous voulez jouer après nous ?', 'La terre battue, c\'est la meilleure surface.'], 'idle', 4);
  addBench(ctx, lot.world(-13, 0, -4).x, lot.world(-13, 0, -4).z, lot.yaw(Math.PI));
  lot.act(0, -3, 4, () => 'Regarder un échange', () => {
    const r = rand.int(3, 25);
    ctx.hud.toast(`🎾 Échange de ${r} coups… ${r > 15 ? 'quel rallye ! Le public applaudit.' : 'faute au filet !'}`, 3000);
    ctx.game.visit('tennis', '🎾', 'Le court de tennis');
  });
  lot.noTree(x0 - 1, x1 + 1, z0 - 1, 0);
  ctx.updaters.push((_dt, t) => {
    const k = (t * 0.6) % 2, u = k < 1 ? k : 2 - k;
    ball.position.set(-10 + u * 20, 0.6 + Math.sin(u * Math.PI) * 2.2, -16 + Math.sin(t * 0.9) * 3);
  });
}

/** Skatepark : rampes, rail, tag sur un mur, jeunes en planche. */
export function buildSkatepark(lot: Lot) {
  const { ctx } = lot;
  const concrete = mat(0xb0b4ba);
  lot.ground(-18, 18, -32, -2, 0xa5a9b0, 0.03, '#a5a9b0');
  const ramp = (x: number, z: number, w: number, h: number, l: number, yaw: number) => {
    const s = new T.Shape();
    s.moveTo(0, 0);
    s.lineTo(l, 0);
    s.lineTo(l, h);
    s.quadraticCurveTo(l * 0.35, h * 0.05, 0, 0);
    const geo = new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 10 });
    geo.translate(-l / 2, 0, -w / 2);
    const m = new T.Mesh(geo, concrete);
    m.castShadow = m.receiveShadow = true;
    m.position.set(x, 0, z);
    m.rotation.y = yaw;
    lot.add(m);
  };
  ramp(-12, -18, 8, 2.8, 5, 0);
  ramp(12, -18, 8, 2.8, 5, Math.PI);
  lot.add(box(6, 0.6, 4, concrete, 0, 0.3, -25));
  lot.add(box(8, 0.08, 0.08, mat(0xfab005, { metalness: 0.7 }), 0, 0.7, -10));
  for (const sx of [-3.5, 3.5]) lot.add(box(0.08, 0.7, 0.08, mat(0x343a40), sx, 0.35, -10, false));
  lot.solid(-15, -9.4, -22, -14, 2.8);
  lot.solid(9.4, 15, -22, -14, 2.8);
  lot.solid(-3, 3, -27, -23, 0.6);
  // mur à tags
  const wall = box(30, 3, 0.4, mat(0xffffff), 0, 1.5, -32.5);
  const tex = new T.CanvasTexture((() => {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e9ecef';
    g.fillRect(0, 0, 1024, 128);
    const cols = ['#f72585', '#4cc9f0', '#ffd60a', '#06d6a0', '#ff6b00'];
    g.font = 'bold italic 92px "Comic Sans MS", sans-serif';
    ['SKATE', '★', 'RIDE', '☺', 'VILLAGE'].forEach((w, i) => {
      g.fillStyle = cols[i];
      g.strokeStyle = '#111';
      g.lineWidth = 5;
      g.strokeText(w, 20 + i * 205, 100);
      g.fillText(w, 20 + i * 205, 100);
    });
    return c;
  })());
  tex.colorSpace = T.SRGBColorSpace;
  wall.material = new T.MeshStandardMaterial({ map: tex });
  lot.add(wall);
  lot.solid(-15, 15, -32.7, -32.3, 3);
  // skateurs qui font des allers-retours
  const boards: T.Group[] = [];
  for (let i = 0; i < 2; i++) {
    const b = new T.Group();
    b.add(box(0.25, 0.05, 0.9, mat(i ? 0xf72585 : 0x4cc9f0), 0, 0.12, 0, false));
    lot.add(b);
    boards.push(b);
  }
  // un skateur debout sur chaque planche
  const riders: [string, string, string[]][] = [
    ['Lucas', 'Skateur', ['Le half-pipe, c’est comme la vie : on monte, on redescend, on remonte.', 'Attention, je passe !']],
    ['Clara', 'Skateuse', ['Je m’entraîne pour le concours de la vallée !', 'Mon record : trois allers-retours sans tomber.']],
  ];
  boards.forEach((b, i) => {
    ctx.npcSpawns.push({ pos: lot.world(0, 0.2, -18 + i * 3), yaw: 0, name: riders[i]![0], role: riders[i]![1], lines: riders[i]![2], anim: 'idle', radius: 3, ride: b });
  });
  ctx.crowds.push({ zone: lot.rect(-16, 16, -30, -4), count: 5, kids: true });
  lot.npc(-15, -4, 0.5, 'Tony', 'Skateur', ['Un kickflip ? Regarde bien… raté. Encore !', 'Ce skatepark, c\'est le meilleur de la vallée.'], 'wave', 4);
  lot.act(0, -8, 4, () => 'Tenter une figure', () => {
    const tricks = ['Ollie réussi !', 'Kickflip… presque !', 'Grind sur le rail, magnifique !', 'Chute spectaculaire, mais vous vous relevez avec style.'];
    ctx.hud.toast(`🛹 ${rand.pick(tricks)}`, 2600);
    ctx.sfx.whoosh();
    ctx.game.visit('skate', '🛹', 'Le skatepark');
  });
  lot.coin(0, -25, 1.6);
  lot.noTree(-19, 19, -34, 0);
  ctx.updaters.push((_dt, t) => {
    boards.forEach((b, i) => {
      const k = Math.sin(t * 0.9 + i * 2);
      b.position.set(k * 12, Math.max(0, Math.abs(k) - 0.6) * 5, -18 + i * 3);
      b.rotation.y = Math.PI / 2;
    });
  });
}

/** Château d'eau du village. */
export function buildWaterTower(lot: Lot) {
  const { ctx } = lot;
  const metal = mat(0xadb5bd, { metalness: 0.5 });
  const z = -10;
  for (const [sx, sz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    const leg = box(0.4, 18, 0.4, metal, sx * 0.85, 9, z + sz * 0.85);
    leg.rotation.set(sz * 0.05, 0, -sx * 0.05);
    lot.add(leg);
  }
  lot.add(cyl(0.9, 0.9, 18, metal, 0, 9, z, 12));
  const tank = cyl(5, 5, 6, mat(0x74c0fc), 0, 21, z, 24);
  const cap = new T.Mesh(new T.ConeGeometry(5.3, 2.4, 24), mat(0x1864ab));
  cap.position.set(0, 25.2, z);
  lot.add(tank, cap);
  lot.sign('VILLAGE DES CIMES', '#74c0fc', '#1d3557', 8, 1.6, 0, 21, z + 5.05, 0, 0.3);
  lot.solid(-3.5, 3.5, z - 3.5, z + 3.5, 18);
  lot.poi('🗼', 'Château d\'eau', 0, z);
  lot.noTree(-7, 7, z - 7, z + 7);
  void ctx;
}

/** Petit square fleuri avec fontaine et bancs. */
export function buildSquare(lot: Lot) {
  const { ctx } = lot;
  const hw = lot.w / 2 - 1;
  lot.ground(-hw, hw, -24, -1, 0xd6ccc2, 0.03, '#d6ccc2');
  lot.add(cyl(3, 3.2, 0.7, mat(0xced4da), 0, 0.35, -12, 20));
  const water = cyl(2.7, 2.7, 0.05, new T.MeshStandardMaterial({ color: 0x4dabf7, roughness: 0.1, transparent: true, opacity: 0.85 }), 0, 0.68, -12, 20);
  lot.add(water, cyl(0.3, 0.4, 1.8, mat(0xced4da), 0, 1.2, -12, 10));
  lot.solid(-3.2, 3.2, -15.2, -8.8, 0.7);
  for (const [bx, bz, a] of [[-hw + 2, -12, Math.PI / 2], [hw - 2, -12, -Math.PI / 2], [0, -22, 0]] as const) {
    const p = lot.world(bx, 0, bz);
    addBench(ctx, p.x, p.z, lot.yaw(a), rand.chance(0.6) ? { npc: [{}] } : {});
  }
  const colors = [0xff5a7a, 0xffd23f, 0xb86bff, 0xffffff];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = lot.world(Math.cos(a) * 6.5, 0, -12 + Math.sin(a) * 6.5);
    addBush(ctx, p.x, p.z, 0.7, 0x2f8f46);
    lot.add(sphere(0.25, mat(colors[i % 4]), Math.cos(a) * 6.5, 1.2, -12 + Math.sin(a) * 6.5, 8));
  }
  let acc = 0;
  ctx.updaters.push((dt) => {
    acc += dt;
    if (acc < 0.15) return;
    acc = 0;
    const p = lot.world(0, 2.1, -12);
    const pl = ctx.player.pos;
    if ((p.x - pl.x) ** 2 + (p.z - pl.z) ** 2 < 70 * 70) ctx.effects.fountainJet(p.x, p.y, p.z);
  });
  lot.noTree(-hw, hw, -24, -1);
  lot.coin(0, -12, 1.8);
}

/** Stade municipal : pelouse rayée, buts, tribunes, projecteurs. */
export function buildStadium(lot: Lot) {
  const { ctx } = lot;
  const FW = 56, FD = 36, fz = -26; // centre du terrain en z
  lot.paint(-FW / 2 - 3, FW / 2 + 3, fz - FD / 2 - 3, fz + FD / 2 + 3, 8, (g, w, h) => {
    const m = 3 * 8;
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? '#2f9e44' : '#37b24d';
      g.fillRect((i * w) / 12, 0, w / 12 + 1, h);
    }
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.strokeRect(m, m, w - 2 * m, h - 2 * m);
    g.beginPath();
    g.moveTo(w / 2, m); g.lineTo(w / 2, h - m);
    g.stroke();
    g.beginPath();
    g.arc(w / 2, h / 2, 9 * 8, 0, Math.PI * 2);
    g.stroke();
    for (const sx of [0, 1]) {
      const x = sx ? w - m - 16 * 8 : m;
      g.strokeRect(x, h / 2 - 20 * 8, 16 * 8, 40 * 8 > h - 2 * m ? h - 2 * m : 40 * 8);
      g.strokeRect(sx ? w - m - 5.5 * 8 : m, h / 2 - 9 * 8, 5.5 * 8, 18 * 8);
    }
  });
  // buts
  const white = mat(0xffffff);
  const net = new T.MeshStandardMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.6 });
  for (const sx of [-1, 1]) {
    const x = sx * (FW / 2);
    lot.add(box(0.15, 2.44, 0.15, white, x, 1.22, fz - 3.66), box(0.15, 2.44, 0.15, white, x, 1.22, fz + 3.66), box(0.15, 0.15, 7.5, white, x, 2.44, fz));
    lot.add(box(1.5, 2.4, 7.3, net, x + sx * 0.8, 1.2, fz, false));
    lot.solid(x - 0.1 + (sx > 0 ? 0 : -1.6), x + 0.1 + (sx > 0 ? 1.6 : 0), fz - 3.8, fz + 3.8, 2.5);
  }
  // tribunes (gradins) au fond et sur les côtés
  const seat = [0xe03131, 0x1c7ed6, 0xf8f9fa];
  for (let r = 0; r < 6; r++) {
    lot.add(box(FW + 4, 0.6, 1.4, mat(0x868e96), 0, 0.3 + r * 0.6, fz - FD / 2 - 4 - r * 1.4), box(FW + 4, 0.3, 0.6, mat(seat[r % 3]), 0, 0.75 + r * 0.6, fz - FD / 2 - 4 - r * 1.4, false));
  }
  lot.add(box(FW + 4, 0.4, 9, mat(0xdee2e6), 0, 8, fz - FD / 2 - 7.5));
  for (const sx of [-FW / 2 - 1, FW / 2 + 1]) lot.add(box(0.4, 8, 0.4, mat(0x868e96), sx, 4, fz - FD / 2 - 3.5));
  lot.solid(-FW / 2 - 2, FW / 2 + 2, fz - FD / 2 - 12.5, fz - FD / 2 - 3.3, 4);
  lot.sign('STADE MUNICIPAL', '#1c7ed6', '#ffffff', 20, 2, 0, 9.6, fz - FD / 2 - 3.1, 0, 1);
  // tableau d'affichage
  lot.add(box(8, 4, 0.5, mat(0x111111), FW / 2 - 4, 11.5, fz - FD / 2 - 11));
  const score = lot.sign('VILLAGE 2 - 1 VISITEURS', '#111111', '#ffd60a', 7.6, 2.2, FW / 2 - 4, 11.5, fz - FD / 2 - 10.7, 0, 1.4);
  // projecteurs
  const flood = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 0 });
  NEON.push({ m: flood, day: 0, night: 2.5 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (FW / 2 + 5), z = fz + sz * (FD / 2 + 2);
    lot.add(box(0.6, 20, 0.6, mat(0x868e96), x, 10, z), box(3, 2, 0.4, flood, x, 20.5, z, false));
    lot.solid(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 20);
  }
  // barrière d'entrée côté rue
  lot.fence(-FW / 2 - 4, -4, -5, -4, 1.0, 0x1c7ed6);
  lot.fence(5, -4, FW / 2 + 4, -4, 1.0, 0x1c7ed6);
  lot.sign('ENTRÉE', '#1c7ed6', '#ffffff', 3, 0.8, 0, 3.2, -4, 0, 0.6);
  for (const sx of [-5, 5]) lot.add(box(0.4, 3.6, 0.4, mat(0x1c7ed6), sx, 1.8, -4));
  lot.add(box(10.4, 0.4, 0.4, mat(0x1c7ed6), 0, 3.7, -4));
  // ballon et joueurs
  const ballMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const ball = sphere(0.22, ballMat, 0, 0.22, fz, 12);
  lot.add(ball);
  ctx.crowds.push({ zone: lot.rect(-FW / 2 + 4, FW / 2 - 4, fz - FD / 2 + 3, fz + FD / 2 - 3), count: 8, kids: true });
  lot.npc(-FW / 2 + 1.5, fz, Math.PI / 2, 'Fabien', 'Gardien de but', ['Personne ne me marque de penalty. Personne !', 'J\'ai des gants chauffants pour l\'hiver.'], 'idle', 5);
  lot.npc(-8, -6, 0, 'Coach Aimé', 'Entraîneur', ['On joue en 4-4-2, avec un libéro dans la boulangerie.', 'Venez tirer un penalty, on cherche des recrues !'], 'emote-yes', 5);
  let goals = 0, kick = 0;
  const spot = lot.act(-FW / 2 + 11, fz, 4, () => 'Tirer un penalty', () => {
    kick = 1.2;
    ctx.sfx.thud();
    const scored = rand.chance(0.6);
    setTimeout(() => {
      if (scored) {
        goals++;
        ctx.hud.toast(`⚽ BUUUT !!! (${goals} but${goals > 1 ? 's' : ''} marqué${goals > 1 ? 's' : ''})`, 3000);
        ctx.sfx.melody([523, 523, 659, 784], 0.14);
        ctx.effects.sparkleBurst(lot.world(-FW / 2, 1.5, fz), 0xffffff, 30);
        if (goals === 3) {
          ctx.hud.toast('🏆 Triplé ! Le coach vous offre une pièce.', 3500);
          ctx.game.addCoin('stadium');
        }
      } else ctx.hud.toast('🧤 Arrêté par Fabien ! Il fait une petite danse.', 2800);
    }, 600);
    ctx.game.visit('stadium', '⚽', 'Le stade');
  });
  void spot;
  lot.poi('⚽', 'Stade', 0, fz);
  lot.noTree(-FW / 2 - 7, FW / 2 + 7, fz - FD / 2 - 14, 0);
  lot.map('#2f9e44', -FW / 2 - 3, FW / 2 + 3, fz - FD / 2 - 3, fz + FD / 2 + 3);
  void score;
  ctx.updaters.push((dt, t) => {
    if (kick > 0) {
      kick -= dt;
      const u = 1 - kick / 1.2;
      ball.position.set(-FW / 2 + 11 - u * 11, 0.22 + Math.sin(Math.min(u, 1) * Math.PI) * 1.6, fz + Math.sin(u * 4) * 0.8);
    } else ball.position.set(Math.sin(t * 0.4) * 14, 0.22, fz + Math.sin(t * 0.7) * 8);
    ball.rotation.x = t * 3;
  });
}

/** Médiathèque moderne : grande façade vitrée, livres géants. */
export function buildLibrary(lot: Lot) {
  const { ctx } = lot;
  const W = 26, Dp = 16, H = 10, z0 = -6;
  block(lot, W, Dp, H, z0, 0xe9ecef, 0x495057);
  lot.add(box(W - 4, H - 2, 0.08, new T.MeshStandardMaterial({ color: 0x9fd3f5, roughness: 0.05, metalness: 0.3, emissive: 0xffe8b0, emissiveIntensity: 0.3 }), 0, H / 2, z0 + 0.06, false));
  // étagères visibles derrière la vitre
  const cols = [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22];
  for (let s = 0; s < 3; s++) for (let i = 0; i < 18; i++) lot.add(box(0.3, 1.0, 0.6, mat(cols[(i + s) % 6]), -9 + i * 1.05, 1.1 + s * 2.8, z0 - 1.2, false));
  // pile de livres géants
  const books = new T.Group();
  [[0xe63946, 0], [0x457b9d, 0.3], [0xf4a261, -0.2], [0x2a9d8f, 0.15]].forEach(([c, r], i) => {
    const b = box(4, 0.8, 3, mat(c), 0, 0.4 + i * 0.8, 0);
    b.rotation.y = r;
    books.add(b);
  });
  books.position.set(-9, 0, -2.5);
  lot.add(books);
  lot.solid(-11.3, -6.7, -4.3, -0.7, 3.2);
  lot.sign('MÉDIATHÈQUE', '#495057', '#ffffff', 10, 1.4, 0, H - 0.7, z0 + 0.15, 0, 1);
  slidingDoor(lot, 0, z0, 3.8, 3.2, 0x495057);
  lot.npc(3, z0 + 2, 0, 'M. Dewey', 'Bibliothécaire', ['Chuuut… Ah, vous êtes dehors. Bonjour !', 'Nous prêtons des livres, des films et même des jeux de société.', 'Le livre le plus emprunté ? « Comment attraper une pièce dorée ».'], 'idle', 4.5);
  const reads = [
    '📖 « Le Tour du village en 80 secondes », un classique !',
    '📖 « Vingt mille lieues sous l\'étang », par un canard anonyme.',
    '📖 « Les Misérables… qui n\'ont pas trouvé de pièces ».',
    '📖 « Le Petit Prince du rond-point ».',
    '📖 « Guerre et Paix entre la boulangerie et la pizzeria ».',
  ];
  lot.act(0, z0 + 1.6, 4, () => 'Emprunter un livre', () => {
    ctx.hud.toast(rand.pick(reads), 3500);
    ctx.sfx.melody([660, 523], 0.15);
    ctx.game.visit('library', '📚', 'La médiathèque');
  });
  lot.poi('📚', 'Médiathèque', 0, z0 - Dp / 2);
  lot.noTree(-W / 2 - 2, W / 2 + 2, z0 - Dp - 2, 0);
  lot.map('#e9ecef', -W / 2, W / 2, z0 - Dp, z0);
}
