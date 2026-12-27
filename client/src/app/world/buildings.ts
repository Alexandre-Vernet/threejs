import * as T from 'three';
import { BUILDING_MODELS, KIT } from '../core/assets';
import { headingY } from '../core/rng';
import { Ctx } from './context';
import { ARMS, FENCE_GAPS, L, RESERVED, ZONES, armPoint, inRect } from './layout';
import { box, cyl, gableRoof, mat, roofTexture, signTexture, sphere, stripeTexture, windowMaterial } from './kit';
import { registerHouseRooms } from './rooms-places';
import { registerShopRoom } from './rooms-shops';

const FENCE_SCALE = 3.4;
const FENCE_W = 0.48 * FENCE_SCALE;

export interface ShopDef {
  id: string;
  sign: string;
  wall: number;
  signBg: string;
  awning: [string, string];
  keeper: string;
  role: string;
  lines: string[];
  props: (g: T.Group, w: number, d: number) => void;
  /** couleur des tuiles (défaut : terre cuite) */
  roof?: string;
  /** toit-terrasse moderne au lieu du toit à deux pans */
  flat?: boolean;
}

const SHOPS: ShopDef[] = [
  {
    id: 'bakery', sign: 'BOULANGERIE', wall: 0xf3dcae, signBg: '#8a4b22', awning: ['#d9432f', '#ffffff'],
    keeper: 'Jean-Pierre', role: 'Boulanger',
    lines: ['Bonjour ! Mes croissants sortent du four, sentez-moi ça !', 'La baguette tradition, c\'est le secret du village.', 'Il a neigé cette nuit, il faut de bonnes brioches pour se réchauffer !'],
    props: (g, w, d) => {
      // vitrine de pains
      const bread = mat(0xc68a3e);
      for (let i = 0; i < 6; i++) {
        const loaf = cyl(0.16, 0.16, 1.3, bread, -w / 2 + 1.8 + i * 0.5, 1.4, d / 2 - 1.1, 8);
        loaf.rotation.z = Math.PI / 2 - 0.2;
        g.add(loaf);
      }
    },
  },
  {
    id: 'cafe', sign: 'CAFÉ DU COIN', wall: 0xc9e2d0, signBg: '#22503a', awning: ['#2f7d5b', '#f3f3e6'],
    keeper: 'Colette', role: 'Cafetière',
    lines: ['Un petit noir ? Installez-vous en terrasse !', 'Le café est offert quand il neige… enfin, presque.', 'Les meilleurs potins du village se racontent ici.'],
    props: (g, w, d) => {
      // terrasse : tables rondes et chaises
      const wood = mat(0x8a5a33), cloth = mat(0xf4efe3);
      for (let i = 0; i < 3; i++) {
        const x = -w / 2 + 3 + i * 4.2, z = d / 2 + 2.3;
        g.add(cyl(0.7, 0.7, 0.08, cloth, x, 0.85, z, 14));
        g.add(cyl(0.06, 0.06, 0.85, wood, x, 0.42, z, 6));
        for (const a of [0.8, 2.4, 4.0, 5.6]) g.add(box(0.5, 0.06, 0.5, wood, x + Math.cos(a) * 1.15, 0.5, z + Math.sin(a) * 1.15));
      }
    },
  },
  {
    id: 'florist', sign: 'FLEURISTE', wall: 0xf6d1de, signBg: '#a1436b', awning: ['#e46fa2', '#ffffff'],
    keeper: 'Violette', role: 'Fleuriste',
    lines: ['Des tulipes, des roses… tout pour dire "merci" !', 'Les fleurs d\'hiver sont les plus courageuses.', 'Un bouquet pour le maire ? Il adore ça.'],
    props: (g, w, d) => {
      const colors = [0xff5a7a, 0xffd23f, 0xb86bff, 0xff8a3c, 0xffffff];
      const pot = mat(0x9a6a45);
      for (let i = 0; i < 6; i++) {
        const x = -w / 2 + 2 + i * 1.25, z = d / 2 + 1.4;
        g.add(cyl(0.38, 0.28, 0.6, pot, x, 0.3, z, 10));
        for (let k = 0; k < 4; k++) g.add(sphere(0.2, mat(colors[(i + k) % 5]), x + (k - 1.5) * 0.16, 0.8 + (k % 2) * 0.12, z + ((k * 7) % 3) * 0.08 - 0.08, 8));
      }
    },
  },
  {
    id: 'grocery', sign: 'ÉPICERIE', wall: 0xe6e0a8, signBg: '#5a6a1c', awning: ['#8fae2c', '#fffbe0'],
    keeper: 'Mamadou', role: 'Épicier',
    lines: ['Pommes, poires, clémentines : tout est de saison !', 'Je suis ouvert tous les jours, même le lendemain de Noël.', 'On m\'a dit qu\'une pièce dorée traîne près du puits…'],
    props: (g, w, d) => {
      const crate = mat(0xb98a54);
      const fruits = [0xe53935, 0xfb8c00, 0x7cb342, 0xfdd835];
      for (let i = 0; i < 4; i++) {
        const x = -w / 2 + 2 + i * 1.6, z = d / 2 + 1.3;
        g.add(box(1.3, 0.55, 0.9, crate, x, 0.28, z));
        for (let k = 0; k < 6; k++) g.add(sphere(0.17, mat(fruits[i]), x - 0.45 + (k % 3) * 0.45, 0.62, z - 0.2 + Math.floor(k / 3) * 0.4, 8));
      }
    },
  },
  {
    id: 'pharmacy', sign: 'PHARMACIE', wall: 0xdfe9f2, signBg: '#1b7a45', awning: ['#2aa563', '#ffffff'],
    keeper: 'Dr Fabre', role: 'Pharmacien',
    lines: ['Un bon vitamine C contre le rhume, voilà ce qu\'il vous faut.', 'Couvrez-vous bien : la météo change vite par ici.', 'La croix verte, c\'est moi.'],
    props: (g, w) => {
      const cross = mat(0x2dd36f, { emissive: 0x2dd36f, emissiveIntensity: 0.7 });
      g.add(box(0.5, 2.0, 0.25, cross, w / 2 - 0.8, 6.4, 7.2));
      g.add(box(2.0, 0.5, 0.25, cross, w / 2 - 0.8, 6.4, 7.2));
    },
  },
  {
    id: 'books', sign: 'LIBRAIRIE', wall: 0xe3cfb4, signBg: '#3c2a5c', awning: ['#5a3c91', '#f0e6ff'],
    keeper: 'Mme Verne', role: 'Libraire',
    lines: ['Un livre, c\'est un voyage sans valise.', 'Jules Verne a passé une nuit ici, dit-on.', 'Chut… on lit, ici !'],
    props: (g, w, d) => {
      const colors = [0xc0392b, 0x2980b9, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22];
      for (let i = 0; i < 12; i++) g.add(box(0.28, 0.9, 0.6, mat(colors[i % 6]), -w / 2 + 1.6 + i * 0.34, 0.95, d / 2 + 1.3));
      g.add(box(4.6, 0.12, 0.8, mat(0x7a5230), -w / 2 + 3.6, 0.45, d / 2 + 1.3));
    },
  },
];

const EXTRA_SHOPS: ShopDef[] = [
  {
    id: 'post', sign: 'LA POSTE', wall: 0xf4d35e, signBg: '#1d4e89', awning: ['#1d4e89', '#ffd23f'],
    keeper: 'Bernadette', role: 'Factrice',
    lines: ["Un timbre pour la lune ? Je n'ai que des timbres de Noël, désolée.", 'Le courrier arrive toujours… le lendemain.', 'Une lettre pour le maire ? Il en reçoit beaucoup.'],
    props: (g, w, d) => {
      const box1 = mat(0xffd23f);
      for (let i = 0; i < 4; i++) g.add(box(0.9, 0.7, 0.7, box1, -w / 2 + 1.5 + i * 1.2, 0.45, d / 2 + 1.2));
    },
  },
  {
    id: 'pizza', sign: 'PIZZERIA ROMA', wall: 0xf0c9a0, signBg: '#8b1e1e', awning: ['#2a9d4a', '#ffffff'],
    keeper: 'Luigi', role: 'Pizzaïolo',
    lines: ['Une margherita ? Elle est cuite au feu de bois, comme il se doit !', "Pas d'ananas ici. Jamais. Mamma mia !", 'Ma pâte repose quarante-huit heures, comme un bon pilote avant la course.'],
    props: (g, w, d) => {
      const pizza = mat(0xe8a23a);
      for (let i = 0; i < 3; i++) g.add(cyl(0.55, 0.55, 0.05, pizza, -w / 2 + 2.2 + i * 2.2, 1.0, d / 2 + 1.3, 14));
      g.add(cyl(0.06, 0.06, 1.0, mat(0x555555), -w / 2 + 2.2, 0.5, d / 2 + 1.3, 6));
    },
  },
  {
    id: 'hair', sign: 'COIFFURE ÉLISE', wall: 0xd5c3f0, signBg: '#5b2a86', awning: ['#9b5de5', '#ffffff'],
    keeper: 'Élise', role: 'Coiffeuse',
    lines: ['Une petite coupe pour la nouvelle année ?', 'Je coiffe même les personnages en carton, si si.', 'Vous avez un joli casque de cheveux, dites donc !'],
    props: (g, w, d) => {
      g.add(cyl(0.12, 0.12, 2.6, mat(0xf2f2f2), w / 2 - 1.2, 1.3, d / 2 + 0.9, 8));
      for (let i = 0; i < 8; i++) g.add(cyl(0.14, 0.14, 0.28, mat(i % 2 ? 0xd62828 : 0x1d4e89), w / 2 - 1.2, 0.3 + i * 0.3, d / 2 + 0.9, 8));
    },
  },
  {
    id: 'bank', sign: 'BANQUE DES CIMES', wall: 0xdad7cd, signBg: '#14304a', awning: ['#14304a', '#d4af37'],
    keeper: 'M. Argentier', role: 'Banquier',
    lines: ['Vos pièces dorées sont en sécurité ici. Enfin, théoriquement.', "Le taux d'intérêt d'une pièce trouvée dans un puits est de… une pièce.", "Je ne prête qu'aux riches. Et aux boulangers."],
    props: (g, w, d) => {
      for (const sx of [-1, 1]) g.add(cyl(0.3, 0.3, 3.4, mat(0xefe8d8), sx * 2.2 + w / 2 - 6, 1.7, d / 2 + 1.2, 12));
    },
  },
];

/** Construit une boutique en coquille (intérieur visible par la vitrine). Avant = +Z. */
export function buildShop(def: ShopDef): { group: T.Group; w: number; d: number; keeperLocal: T.Vector3 } {
  const w = 16, d = 11, h = 9, floorH = 3.7;
  const g = new T.Group();
  const wall = mat(def.wall);
  const trim = mat(0xf7f3e8);
  const inside = mat(0xfaf5ea, { emissive: 0xffe2a8, emissiveIntensity: 0.18 });
  const floor = mat(0x9a7448, { emissive: 0xffe2a8, emissiveIntensity: 0.1 });
  const t = 0.4;

  // fondations / sol intérieur
  g.add(box(w, 0.2, d, floor, 0, 0.1, 0));
  // murs : arrière + côtés
  g.add(box(w, floorH, t, wall, 0, floorH / 2, -d / 2 + t / 2));
  g.add(box(t, floorH, d, wall, -w / 2 + t / 2, floorH / 2, 0));
  g.add(box(t, floorH, d, wall, w / 2 - t / 2, floorH / 2, 0));
  // intérieur clair (fond)
  g.add(box(w - 2 * t, floorH - 0.2, 0.05, inside, 0, floorH / 2 + 0.1, -d / 2 + t + 0.03, false));
  // plafond + étage plein
  g.add(box(w, h - floorH, d, wall, 0, floorH + (h - floorH) / 2, 0));

  // façade du rez-de-chaussée avec vitrine et porte
  const fz = d / 2 - t / 2;
  const winL = -w / 2 + 1.4, winR = winL + w * 0.5;
  const doorX = w / 2 - 2.8;
  const pier = (x0: number, x1: number, y0: number, y1: number) => g.add(box(x1 - x0, y1 - y0, t, wall, (x0 + x1) / 2, (y0 + y1) / 2, fz));
  pier(-w / 2, winL, 0, floorH);
  pier(winL, winR, 0, 1.0);
  pier(winL, winR, 3.0, floorH);
  pier(winR, doorX - 1.0, 0, floorH);
  pier(doorX - 1.0, doorX + 1.0, 2.8, floorH);
  pier(doorX + 1.0, w / 2, 0, floorH);
  // vitrine
  const glass = new T.Mesh(new T.PlaneGeometry(winR - winL, 2.0), windowMaterial);
  glass.position.set((winL + winR) / 2, 2.0, d / 2 - 0.05);
  g.add(glass);
  for (const x of [winL, winR, (winL + winR) / 2]) g.add(box(0.12, 2.1, 0.14, trim, x, 2.0, d / 2 - 0.02));
  g.add(box(winR - winL, 0.12, 0.14, trim, (winL + winR) / 2, 3.0, d / 2 - 0.02));
  // encadrement de porte + paillasson
  g.add(box(0.14, 2.8, 0.2, trim, doorX - 1.0, 1.4, d / 2));
  g.add(box(0.14, 2.8, 0.2, trim, doorX + 1.0, 1.4, d / 2));
  g.add(box(2.0, 0.04, 1.0, mat(0x44302a), doorX, 0.04, d / 2 + 0.6));
  // vantail de porte : l'ouverture n'est plus un trou béant donnant sur un faux intérieur (le vrai est une pièce à part)
  const leaf = mat(new T.Color(def.awning[0]).getHex());
  g.add(box(1.84, 2.72, 0.08, leaf, doorX, 1.36, d / 2 - 0.12));
  const doorGlass = new T.Mesh(new T.PlaneGeometry(1.2, 1.15), windowMaterial);
  doorGlass.position.set(doorX, 1.9, d / 2 - 0.07);
  g.add(doorGlass);
  g.add(box(1.3, 0.08, 0.1, trim, doorX, 1.32, d / 2 - 0.06));
  g.add(box(0.06, 0.3, 0.08, mat(0xd4af37, { metalness: 0.7, roughness: 0.3 }), doorX - 0.7, 1.05, d / 2 - 0.04));

  // étage : fenêtres + volets
  const shutter = mat(0x3c5f8a);
  for (const x of [-5.2, 0, 5.2]) {
    const wn = new T.Mesh(new T.PlaneGeometry(1.7, 2.2), windowMaterial);
    wn.position.set(x, floorH + 2.3, d / 2 + 0.03);
    g.add(wn);
    g.add(box(1.9, 0.12, 0.16, trim, x, floorH + 3.45, d / 2 + 0.05));
    g.add(box(1.9, 0.12, 0.3, trim, x, floorH + 1.18, d / 2 + 0.1));
    g.add(box(0.45, 2.2, 0.1, shutter, x - 1.15, floorH + 2.3, d / 2 + 0.05));
    g.add(box(0.45, 2.2, 0.1, shutter, x + 1.15, floorH + 2.3, d / 2 + 0.05));
  }

  // toit en tuiles (arête le long de x)
  if (def.flat) {
    // acrotère + petits équipements techniques
    g.add(box(w + 0.4, 0.6, d + 0.4, trim, 0, h + 0.3, 0));
    g.add(box(w - 0.6, 0.1, d - 0.6, mat(0x55585e), 0, h + 0.62, 0, false));
    g.add(box(2.2, 1.2, 1.6, mat(0xa9adb3, { metalness: 0.4 }), -w / 4, h + 1.2, -1.5));
  } else {
    const roofMat = new T.MeshStandardMaterial({ map: roofTexture(def.roof), roughness: 0.8 });
    const roof = gableRoof(w, d, 3.2, roofMat, 0.7);
    roof.position.y = h;
    g.add(roof);
    // cheminée
    g.add(box(1.0, 2.6, 1.0, mat(0x8a4a38), -w / 3, h + 2.0, -1.5));
  }

  // auvent rayé
  const stripes = stripeTexture(def.awning[0], def.awning[1], 10);
  const awning = new T.Mesh(new T.BoxGeometry(winR - winL + 3.2, 0.1, 2.4), [mat(0xffffff), mat(0xffffff), new T.MeshStandardMaterial({ map: stripes }), mat(0xffffff), mat(0xffffff), mat(0xffffff)]);
  awning.position.set((winL + winR) / 2 + 1, floorH + 0.25, d / 2 + 1.1);
  awning.rotation.x = 0.28;
  awning.castShadow = true;
  g.add(awning);

  // enseigne
  const sign = new T.Mesh(new T.PlaneGeometry(7.2, 1.5), new T.MeshStandardMaterial({ map: signTexture(def.sign, def.signBg), roughness: 0.6 }));
  sign.position.set((winL + winR) / 2 + 1, floorH + 0.9, d / 2 + 0.15);
  g.add(sign);

  // intérieur : comptoir + étagères
  g.add(box(6.5, 1.1, 1.0, mat(0x70492a), -1, 0.75, 0.6));
  const goods = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0xe67e22];
  for (let i = 0; i < 14; i++) g.add(box(0.5, 0.5, 0.5, mat(goods[i % 5], { emissive: goods[i % 5], emissiveIntensity: 0.05 }), -w / 2 + 1.2 + i * 0.95, 1.2 + (i % 3) * 0.7, -d / 2 + 1.2, false));
  def.props(g, w, d);

  return { group: g, w, d, keeperLocal: new T.Vector3(-1, 0.2, -0.6) };
}

/**
 * Position latérale de la porte d'entrée de chaque modèle de maison (a → u), en mètres depuis l'origine du modèle
 * (+ = à droite quand on regarde la façade depuis la rue). Mesurée sur le rendu de chaque modèle : le portail,
 * le chemin et l'entrée des intérieurs visent ainsi la vraie porte.
 */
const HOUSE_DOOR_X = [0, -6, 0, 1.8, 0, 0.7, -5.7, 0, 0, -0.4, 2.3, 1.7, 0.7, -1.7, 4.4, -4.4, 4.5, 0, 0, 0, 0.7];

/** Maisons et boutiques le long des rues, clôtures, chemins, lampadaires, fumée de cheminée. */
export function buildStreets(ctx: Ctx) {
  const { assets, rng, scene, colliders } = ctx;
  const fenceM: T.Matrix4[] = [];
  const planterM: T.Matrix4[] = [];
  const pathM: T.Matrix4[] = [];
  const chimneys: T.Vector3[] = [];
  const q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(), p = new T.Vector3();
  const place = (list: T.Matrix4[], x: number, z: number, rot: number, scale: number) => {
    q.setFromEuler(e.set(0, rot, 0));
    list.push(new T.Matrix4().compose(p.set(x, 0, z), q, s.setScalar(scale)));
  };

  const houseRooms = registerHouseRooms(ctx);
  let houseIndex = 0;
  let shopIndex = 0;
  let extraIndex = 0;
  let lastModel = -1;
  const forbidden = [ZONES.plaza, ZONES.park, ZONES.farm, ...RESERVED];

  for (const arm of ARMS) {
    for (const side of [-1, 1]) {
      const toRoad = { x: -side * arm.n.x, z: -side * arm.n.z };
      const yaw = headingY(toRoad.x, toRoad.z);
      for (let d = L.houseStart; d <= L.houseEnd; d += L.houseStep) {
        const c = armPoint(arm, d, side * L.houseOffset);
        if (forbidden.some((r) => inRect(c, r, 9))) continue;
        const isExtraSlot = arm.name === 'N' && (d === 122 || d === 144);
        const isShopSlot = (arm.name === 'S' && d <= 96) || isExtraSlot;

        let obj: T.Object3D;
        /** décalage de la porte par rapport au centre de la parcelle, le long de l'avenue (m) */
        let gateT = 0;
        if (isShopSlot) {
          const def = isExtraSlot ? EXTRA_SHOPS[extraIndex++ % EXTRA_SHOPS.length] : SHOPS[shopIndex++ % SHOPS.length];
          const shop = buildShop(def);
          obj = shop.group;
          obj.position.set(c.x, 0, c.z);
          obj.rotation.y = yaw;
          scene.add(obj);
          obj.updateMatrixWorld(true);
          colliders.addObject(obj, 0.2, 14);
          const keeper = obj.localToWorld(shop.keeperLocal.clone());
          ctx.npcSpawns.push({
            pos: keeper, yaw, name: def.keeper, role: def.role, lines: def.lines, anim: 'idle', givesCoin: def.id === 'grocery', radius: 10.5,
            // vu à travers la vitrine : décor. On parle au commerçant à l'intérieur de la boutique.
            interactive: false,
          });
          // la porte (à droite de la vitrine) mène à l'intérieur de la boutique
          const doorWorld = obj.localToWorld(new T.Vector3(shop.w / 2 - 2.8, 0, shop.d / 2 + 1.6));
          ctx.interiors!.addDoor(registerShopRoom(ctx, def), doorWorld, new T.Vector3(toRoad.x, 0, toRoad.z));
          gateT = (doorWorld.x - c.x) * arm.d.x + (doorWorld.z - c.z) * arm.d.z;
          // la coque de la boutique n'est qu'un décor : on n'y entre pas, et on n'y plante rien
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => obj.localToWorld(new T.Vector3((sx * shop.w) / 2, 0, (sz * shop.d) / 2)));
          const foot = { minX: Math.min(...corners.map((q) => q.x)), maxX: Math.max(...corners.map((q) => q.x)), minZ: Math.min(...corners.map((q) => q.z)), maxZ: Math.max(...corners.map((q) => q.z)) };
          colliders.addBox(foot.minX, foot.maxX, foot.minZ, foot.maxZ, 14);
          ctx.noTree.push({ minX: foot.minX - 1, maxX: foot.maxX + 1, minZ: foot.minZ - 1, maxZ: foot.maxZ + 1 });
        } else {
          let idx = rng.int(0, BUILDING_MODELS.length - 1);
          if (idx === lastModel) idx = (idx + 1) % BUILDING_MODELS.length;
          lastModel = idx;
          obj = assets.clone(BUILDING_MODELS[idx]);
          obj.scale.setScalar(10);
          obj.position.set(c.x, 0, c.z);
          obj.rotation.y = yaw; // l'avant (porte) du modèle est +Z : il regarde maintenant la route
          scene.add(obj);
          obj.updateMatrixWorld(true);
          const bb = new T.Box3().setFromObject(obj);
          colliders.addBox(bb.min.x + 0.3, bb.max.x - 0.3, bb.min.z + 0.3, bb.max.z - 0.3, bb.max.y);
          // la porte d'entrée, au milieu de la façade côté rue : mène à l'un des 4 intérieurs de maison
          const bc = bb.getCenter(new T.Vector3());
          const front = Math.abs(toRoad.x) * (bb.max.x - bb.min.x) / 2 + Math.abs(toRoad.z) * (bb.max.z - bb.min.z) / 2;
          const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
          const lateral = c.x * right.x + c.z * right.z + (HOUSE_DOOR_X[idx] ?? 0);
          const depth = bc.x * toRoad.x + bc.z * toRoad.z + front + 0.9;
          const doorPos = new T.Vector3(right.x * lateral + toRoad.x * depth, 0, right.z * lateral + toRoad.z * depth);
          ctx.interiors!.addDoor(houseRooms[houseIndex % houseRooms.length], doorPos, new T.Vector3(toRoad.x, 0, toRoad.z), 3.6, houseIndex);
          houseIndex++;
          gateT = (doorPos.x - c.x) * arm.d.x + (doorPos.z - c.z) * arm.d.z;
          if (rng.chance(0.5)) chimneys.push(new T.Vector3(c.x + rng.range(-3, 3), bb.max.y * 0.97, c.z + rng.range(-3, 3)));
        }

        // Clôture le long de la parcelle côté route, avec un portail au milieu
        const fenceOff = side * 10.3;
        const rotFence = Math.atan2(-arm.d.z, arm.d.x);
        // ouvertures (entrée du parking…) : pas de clôture ni de collision sur ces tronçons
        const gaps = FENCE_GAPS.filter((g) => g.arm === arm.name && g.side === side);
        const inGap = (s: number, margin = 0) => gaps.some((g) => s > g.s0 - margin && s < g.s1 + margin);
        for (let t = -9.6; t <= 9.6; t += FENCE_W) {
          if (Math.abs(t - gateT) < 1.9 || inGap(d + t, 0.8)) continue;
          const f = armPoint(arm, d + t, fenceOff);
          place(fenceM, f.x, f.z, rotFence, FENCE_SCALE);
        }
        {
          // intervalles de la clôture le long de l'avenue, privés de l'ouverture devant la porte et des autres ouvertures
          let spans: [number, number][] = [
            [d - 9.8, Math.min(d + gateT - 1.9, d + 9.8)],
            [Math.max(d + gateT + 1.9, d - 9.8), d + 9.8],
          ];
          for (const g of gaps) {
            spans = spans.flatMap(([lo, hi]): [number, number][] => {
              if (hi <= g.s0 || lo >= g.s1) return [[lo, hi]];
              const out: [number, number][] = [];
              if (lo < g.s0) out.push([lo, g.s0]);
              if (hi > g.s1) out.push([g.s1, hi]);
              return out;
            });
          }
          for (const [lo, hi] of spans) {
            if (hi - lo < 0.3) continue;
            const a = armPoint(arm, lo, fenceOff), b = armPoint(arm, hi, fenceOff);
            colliders.addBox(Math.min(a.x, b.x) - 0.3, Math.max(a.x, b.x) + 0.3, Math.min(a.z, b.z) - 0.3, Math.max(a.z, b.z) + 0.3, 0.9);
          }
        }
        // chemin de pierres vers la porte + jardinières
        const pth = armPoint(arm, d + gateT, side * 9.7);
        place(pathM, pth.x, pth.z, headingY(arm.n.x, arm.n.z), 7);
        for (const t of [-5.5, 5.5]) {
          if (Math.abs(t - gateT) < 2.6) continue; // jamais devant la porte
          const pl = armPoint(arm, d + t, side * 11.6);
          place(planterM, pl.x, pl.z, rotFence, 7);
        }

        // Lampadaire (un emplacement sur deux, alterné de chaque côté de la rue)
        if (Math.round((d - L.houseStart) / L.houseStep) % 2 === (side > 0 ? 0 : 1) && !inGap(d + 11, 1.8)) {
          const lp = armPoint(arm, d + 11, side * 7.7);
          ctx.lamps.add(lp.x, lp.z, Math.atan2(-toRoad.z, toRoad.x));
        }
      }
    }
  }

  scene.add(assets.instanced(KIT('fence'), fenceM));
  scene.add(assets.instanced(KIT('planter'), planterM));
  scene.add(assets.instanced(KIT('path-stones-long'), pathM, false));

  // Lampadaires autour du rond-point
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = L.ringOuter + 1.2;
    ctx.lamps.add(Math.cos(a) * r, Math.sin(a) * r, Math.atan2(Math.sin(a), -Math.cos(a)));
  }

  // Les vitrines et fenêtres des commerces s'allument la nuit
  ctx.updaters.push(() => (windowMaterial.emissiveIntensity = ctx.env.night * 1.4));

  // Fumée des cheminées (uniquement près du joueur)
  let acc = 0;
  ctx.updaters.push((dt) => {
    acc += dt;
    if (acc < 0.45) return;
    acc = 0;
    const pl = ctx.player.pos;
    for (const c of chimneys) {
      if ((c.x - pl.x) ** 2 + (c.z - pl.z) ** 2 < 110 * 110) ctx.effects.smoke(c.x, c.y, c.z, 1 + ctx.env.precip);
    }
  });

}
