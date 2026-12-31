import * as T from 'three';
import { Ctx } from './context';
import {
  STOCKS, WOOD, art, bed, bistro, bookcase, chair, counter, desk, fridge, glass, kitchenRun, lampStand, metal, plant, rug,
  screenMat, shelfUnit, sofa, tv,
} from './furniture';
import { FloorKind, RoomKit, RoomSpec } from './interiors';
import { buildGallery } from './museum';

/** Intérieurs des maisons, des appartements et des bâtiments publics. */

const TV_SHOWS = [
  'Le journal : « La neige a recouvert le village. Les habitants ne s\'en plaignent pas. »',
  'Un documentaire sur les canards du parc : « Ils ne font pas que cancaner. »',
  'Un jeu télévisé : « Combien de pièces dorées dans le village ? — Vingt-et-une ! — Bravo ! »',
  'La météo : « Demain, soleil… ou pluie. Ou neige. Nous ne sommes sûrs de rien. »',
  'Une émission de cuisine : « Le secret de la baguette ? Beaucoup de patience. »',
];

interface Resident { name: string; role: string; lines: string[] }

interface HomeVariant {
  title: string;
  wall: number;
  floor: FloorKind;
  sofa: number;
  rug: number;
  extra: 'piano' | 'aquarium' | 'easel' | 'toys';
  resident: Resident;
}

const HOUSES: HomeVariant[] = [
  { title: 'Maison chaleureuse', wall: 0xf3dcae, floor: 'wood', sofa: 0x6c8ebf, rug: 0xc0392b, extra: 'toys', resident: { name: 'Mme Martin', role: 'Habitante', lines: ['Entrez, entrez ! Je viens de faire du thé.', 'Les enfants ont encore laissé leurs jouets partout…', 'Cette maison est dans la famille depuis quatre générations.'] } },
  { title: 'Maison du pianiste', wall: 0xdfe9f2, floor: 'darkwood', sofa: 0x8e5a3c, rug: 0x2a4d69, extra: 'piano', resident: { name: 'Papi Léon', role: 'Retraité', lines: ['Je joue du piano tous les soirs. Les voisins adorent. Enfin, ils ne disent rien.', 'Un petit air de Satie, ça vous dit ?', 'À mon âge, on apprécie les visites.'] } },
  { title: 'Maison fleurie', wall: 0xd6ecd2, floor: 'wood', sofa: 0xb56576, rug: 0x6a994e, extra: 'aquarium', resident: { name: 'Odile', role: 'Jardinière', lines: ['Mes orchidées sont capricieuses, mais magnifiques.', 'Le poisson rouge s\'appelle Poisson. Je manque d\'imagination.', 'Un peu d\'eau pour les plantes ? Servez-vous.'] } },
  { title: 'Maison d\'artiste', wall: 0xf6d1de, floor: 'tile', sofa: 0x355070, rug: 0xe56b6f, extra: 'easel', resident: { name: 'Basile', role: 'Peintre', lines: ['Je peins le village sous tous les angles. Surtout celui de la boulangerie.', 'Mon chef-d\'œuvre ? Il est encore en cours. Depuis six ans.', 'Vous voulez poser ? Je ne fais que des portraits flatteurs.'] } },
];

function buildHome(k: RoomKit, ctx: Ctx, v: HomeVariant) {
  const { w, d } = k;
  rug(k, -1.6, 1.4, 5.4, 3.6, v.rug);
  tv(k, -2.2, -d / 2 + 0.4);
  sofa(k, -2.2, 2.0, Math.PI, v.sofa);
  k.box(1.3, 0.4, 0.7, WOOD, -2.2, 0.2, 0.7);
  bookcase(k, -w / 2 + 0.3, -0.6, 1.9, Math.PI / 2);
  kitchenRun(k, 3.0, -d / 2 + 0.4, 3.6);
  fridge(k, 5.4, -d / 2 + 0.45);
  bistro(k, 3.8, 1.8, 4);
  art(k, w / 2 - 0.05, 2.0, 0.4, -Math.PI / 2, 1.2, 0.9, v.rug, 0xffd23f);
  art(k, -w / 2 + 0.05, 2.1, 3.0, Math.PI / 2, 0.9, 1.2, 0x2a9d8f, 0xf4a261);
  plant(k, -w / 2 + 0.8, d / 2 - 0.8);
  plant(k, w / 2 - 0.8, d / 2 - 0.8, 1.2);
  lampStand(k, -4.6, 2.8);
  switch (v.extra) {
    case 'piano': {
      const g = k.grp(-4.7, -3.2, Math.PI / 2);
      k.box(1.5, 1.0, 0.7, 0x15171a, 0, 0.5, 0, g);
      k.box(1.4, 0.05, 0.3, 0xf8f8f8, 0, 1.0, 0.25, g, false);
      for (let i = 0; i < 9; i++) k.box(0.05, 0.04, 0.18, 0x111111, -0.6 + i * 0.15, 1.04, 0.2, g, false);
      k.solidAt(-4.7, -3.2, 0.7, 1.5);
      k.act(-3.7, -3.2, 2.4, () => 'Jouer du piano', () => { ctx.sfx.melody([523, 587, 659, 523, 659, 784, 659], 0.22, k.world(-4.7, 1, -3.2)); ctx.game.emit('piano'); });
      break;
    }
    case 'aquarium': {
      const g = k.grp(4.8, 3.6, -Math.PI / 2);
      k.box(1.6, 0.8, 0.6, 0x355070, 0, 0.4, 0, g);
      const tank = new T.Mesh(new T.BoxGeometry(1.5, 0.7, 0.5), new T.MeshStandardMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.4 }));
      tank.position.y = 1.15;
      g.add(tank);
      k.box(0.2, 0.1, 0.05, 0xff7f50, 0, 1.15, 0, g, false);
      k.solidAt(4.8, 3.6, 0.6, 1.6);
      break;
    }
    case 'easel': {
      for (let i = 0; i < 2; i++) {
        const g = k.grp(-4.4 + i * 1.3, -2.4, 0.3 - i * 0.5);
        k.box(0.06, 1.7, 0.06, WOOD, -0.4, 0.85, 0, g, false);
        k.box(0.06, 1.7, 0.06, WOOD, 0.4, 0.85, 0, g, false);
        k.box(0.9, 0.7, 0.04, [0xf4efe3, 0xfff0c9][i], 0, 1.2, 0.08, g, false);
        k.box(0.5, 0.3, 0.05, [0xe63946, 0x4361ee][i], 0, 1.2, 0.1, g, false);
        k.solidAt(-4.4 + i * 1.3, -2.4, 1, 0.6);
      }
      break;
    }
    default: {
      for (let i = 0; i < 6; i++) k.box(0.3, 0.3, 0.3, [0xe63946, 0x3a86ff, 0xffbe0b, 0x8338ec, 0x06d6a0, 0xff8a3c][i], -4.2 + (i % 3) * 0.5, 0.17 + (i % 2) * 0.01, 3.2 + Math.floor(i / 3) * 0.5, k.g, false);
    }
  }
  k.npc({ x: 2.2, z: -0.9, yaw: -0.4, ...v.resident, anim: 'idle', radius: 5 });
  k.act(-2.2, 3.4, 2.4, () => 'Regarder la télé', () => ctx.hud.say('📺 Télévision', TV_SHOWS[Math.floor(Math.random() * TV_SHOWS.length)], 3500));
  k.act(5.4, -d / 2 + 1.6, 2.2, () => 'Ouvrir le frigo', () => ctx.hud.toast('🧀 Un reste de tarte aux pommes… Vous n\'osez pas y toucher.', 2600));
}

const FLATS: Omit<HomeVariant, 'extra'>[] = [
  { title: 'Appartement lumineux', wall: 0xf1f3f5, floor: 'wood', sofa: 0x4cc9f0, rug: 0xf72585, resident: { name: 'Camille', role: 'Étudiante', lines: ['Quatrième étage, sans ascenseur… on s\'habitue.', 'La vue sur le village vaut bien les escaliers.', 'Je révise mes partiels. Enfin, je regarde la télé.'] } },
  { title: 'Studio cosy', wall: 0xfde2e4, floor: 'darkwood', sofa: 0x9d4edd, rug: 0x3a86ff, resident: { name: 'Nicolas', role: 'Télétravailleur', lines: ['Je travaille de chez moi. Mon bureau, c\'est le canapé.', 'Le wifi passe mal. Il paraît que c\'est à cause du clocher.', 'Un café ? La machine est capricieuse mais courageuse.'] } },
  { title: 'Appartement bohème', wall: 0xe9edc9, floor: 'tile', sofa: 0xe76f51, rug: 0x2a9d8f, resident: { name: 'Zoé', role: 'Musicienne', lines: ['Chut, les voisins dorment… jusqu\'à ce que je joue de la batterie.', 'Je compose un morceau sur le bruit de la fontaine.', 'Mon ukulélé et moi, on se comprend.'] } },
];

function buildFlat(k: RoomKit, ctx: Ctx, v: Omit<HomeVariant, 'extra'>) {
  const { w, d } = k;
  rug(k, 0, 0.8, 4.2, 3, v.rug);
  bed(k, w / 2 - 1.2, -d / 2 + 1.4, 0, v.sofa);
  sofa(k, -1.5, 2.2, Math.PI, v.sofa, 2.0);
  tv(k, -1.5, -d / 2 + 0.4, 0, 1.1);
  kitchenRun(k, -w / 2 + 1.6, -d / 2 + 0.4, 2.6);
  fridge(k, -w / 2 + 3.4, -d / 2 + 0.45);
  desk(k, w / 2 - 1.6, 1.8, Math.PI / 2, 1.4, 0.7);
  chair(k, w / 2 - 2.5, 1.8, -Math.PI / 2);
  k.box(0.45, 0.04, 0.35, 0x15171a, w / 2 - 1.6, 0.79, 1.8, k.g, false);
  k.box(0.4, 0.28, 0.03, screenMat, w / 2 - 1.55, 1.0, 1.8, k.g, false);
  plant(k, -w / 2 + 0.7, d / 2 - 0.7);
  art(k, 0, 2.0, -d / 2 + 0.06, 0, 1.4, 1.0, v.rug, 0xffd23f);
  lampStand(k, w / 2 - 0.8, 0.2);
  k.npc({ x: 2.0, z: -1.0, yaw: -0.3, ...v.resident, anim: 'idle', radius: 4.5 });
  k.act(-1.5, 3.4, 2.2, () => 'Regarder la télé', () => ctx.hud.say('📺 Télévision', TV_SHOWS[Math.floor(Math.random() * TV_SHOWS.length)], 3500));
}

/** Maisons du village : 4 modèles d'intérieur ; renvoie les clés. */
export function registerHouseRooms(ctx: Ctx): string[] {
  return HOUSES.map((v, i) => {
    const key = `house:${i}`;
    ctx.interiors!.register({ key, title: v.title, icon: '🏠', w: 12, d: 9, floor: v.floor, wall: v.wall, accent: 0xffffff, build: (k) => buildHome(k, ctx, v) });
    return key;
  });
}

/** Appartements d'immeuble : 3 modèles. */
export function registerFlatRooms(ctx: Ctx): string[] {
  return FLATS.map((v, i) => {
    const key = `flat:${i}`;
    ctx.interiors!.register({ key, title: v.title, icon: '🏢', w: 10, d: 8, floor: v.floor, wall: v.wall, accent: 0xffffff, build: (k) => buildFlat(k, ctx, v) });
    return key;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Bâtiments publics

const note = (ctx: Ctx, who: string, text: string) => () => ctx.hud.say(who, text, 4200);

function buildSchool(k: RoomKit, ctx: Ctx) {
  const { d } = k;
  // tableau noir
  k.box(6, 1.6, 0.08, 0x1f3d2b, 0, 1.9, -d / 2 + 0.07, k.g, false);
  k.label('LEÇON DU JOUR : LE VILLAGE', '#1f3d2b', '#f4efe3', 5.6, 0.5, 0, 2.2, -d / 2 + 0.12);
  k.box(5.8, 0.05, 0.1, WOOD, 0, 1.08, -d / 2 + 0.1, k.g, false);
  desk(k, 0, -d / 2 + 1.7, 0, 1.8, 0.8, 0x8a5a33);
  chair(k, 0, -d / 2 + 2.6, Math.PI, 0xb5651d);
  for (let r = 0; r < 3; r++) for (let c = -2; c <= 2; c++) {
    if (c === 0) continue;
    const x = c * 3.2 + (c > 0 ? -0.4 : 0.4), z = -1 + r * 2.2;
    desk(k, x, z, 0, 1.2, 0.6, 0xd9b88a);
    chair(k, x, z + 0.7, Math.PI, 0x3a86ff);
  }
  for (let i = 0; i < 6; i++) k.box(0.9, 1.1, 0.04, [0xff7f50, 0x4cc9f0, 0xffd23f, 0x90be6d][i % 4], -9 + i * 3.6, 1.8, d / 2 - 0.08, k.g, false);
  k.box(0.4, 0.7, 0.4, 0x6c757d, 8.8, 0.35, -d / 2 + 0.7);
  k.ball(0.3, 0x2a9d8f, 8.8, 1.0, -d / 2 + 0.7, k.g, 10);
  plant(k, -10, -d / 2 + 0.8);
  k.npc({ x: 2.2, z: -d / 2 + 2.2, yaw: 0.2, name: 'M. Hugo', role: 'Instituteur', anim: 'emote-yes', radius: 5,
    lines: ['Aujourd\'hui : le village a quatre avenues, un rond-point et vingt-et-une pièces dorées.', 'Qui peut me dire combien font sept fois huit ? Vous, au fond ?', 'La récréation, c\'est aussi un cours. De sociologie.'] });
  k.act(0, -d / 2 + 3.4, 3.6, () => 'Lire le tableau', note(ctx, '📚 Le tableau', 'Aujourd\'hui : « Un village, c\'est un rond-point, des voisins et de bonnes baguettes. »'));
}

function buildHospital(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  const at = counter(k, -5, -d / 2 + 2.2, 5, 0xe9f3ee);
  void at;
  k.label('ACCUEIL — URGENCES', '#0b7285', '#ffffff', 4, 0.6, -5, 2.5, -d / 2 + 0.07);
  for (let i = 0; i < 4; i++) {
    const x = 1.5 + (i % 2) * 4.2, z = -4 + Math.floor(i / 2) * 4.2, g = k.grp(x, z);
    k.box(1.0, 0.45, 2.0, 0xdfe6ea, 0, 0.45, 0, g);
    k.box(0.9, 0.12, 1.9, 0xffffff, 0, 0.75, 0, g, false);
    k.box(0.8, 0.14, 0.4, 0xffffff, 0, 0.86, -0.7, g, false);
    k.cyl(0.04, 0.04, 1.3, metal, 0.6, 1.15, -0.6, g, 6);
    k.box(0.2, 0.3, 0.1, 0xc0e8f6, 0.6, 1.7, -0.6, g, false);
    k.solidAt(x, z, 1.1, 2.1, 0, 1);
    k.box(1.8, 0.05, 0.05, 0x9ad1d4, x, 2.1, z + 1.2, k.g, false);
    k.box(0.05, 0.9, 0.05, 0x9ad1d4, x - 0.9, 1.65, z + 1.2, k.g, false);
  }
  for (let i = 0; i < 6; i++) { k.box(0.9, 0.45, 0.5, 0x4a90a4, -8 + (i % 3) * 1.1, 0.25, 2.8 + Math.floor(i / 3) * 1.4, k.g); }
  k.solid(-8.5, -4.7, 2.5, 4.5, 1);
  k.box(0.5, 1.9, 0.5, 0xeaf6fb, w / 2 - 0.7, 0.95, -d / 2 + 0.7);
  plant(k, w / 2 - 0.8, d / 2 - 0.8);
  k.npc({ x: -5, z: -d / 2 + 1.1, yaw: 0, name: 'Léa', role: 'Infirmière', anim: 'idle', radius: 5, lines: ['Respirez calmement. Je vous prends la tension… ah non, c\'est la mienne.', 'Rien de grave : vous avez juste trop marché dans la neige.', 'Les urgences sont calmes. Les canards ont été sages cette semaine.'] });
  k.act(-5, -d / 2 + 4.0, 3.4, () => 'Prendre un sirop (gratuit)', () => { ctx.hud.toast('🍯 Glou glou… Vous vous sentez en pleine forme !', 2400); ctx.sfx.ding(); });
}

function buildPolice(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  desk(k, -3, -2.2, 0, 2.4, 0.9, 0x4a5568);
  chair(k, -3, -3.3, 0, 0x2b2f38);
  k.box(0.5, 0.3, 0.4, 0x2b2f38, -3.8, 0.9, -2.2, k.g, false);
  // cellules
  for (let i = 0; i < 2; i++) {
    const cx = w / 2 - 2.2 - i * 4.0, g = k.grp(cx, -d / 2 + 1.8);
    for (let b = -4; b <= 4; b++) k.box(0.05, 2.6, 0.05, 0x4a4f57, b * 0.4, 1.3, 1.6, g, false);
    k.box(3.4, 0.08, 0.08, 0x4a4f57, 0, 2.6, 1.6, g, false);
    k.box(1.6, 0.4, 0.8, 0x8d99ae, -0.8, 0.4, -0.6, g);
    k.solidAt(cx, -d / 2 + 1.8 + 1.6, 3.4, 0.2);
  }
  // avis de recherche
  k.label('AVIS DE RECHERCHE', '#f4efe3', '#2b2f38', 2.2, 0.5, -6.2, 2.6, -d / 2 + 0.07);
  k.box(1.5, 1.4, 0.05, 0xf4efe3, -6.2, 1.5, -d / 2 + 0.07, k.g, false);
  k.ball(0.35, 0x444444, -6.2, 1.7, -d / 2 + 0.12, k.g, 8);
  k.box(0.6, 0.5, 0.04, 0x444444, -6.2, 1.2, -d / 2 + 0.12, k.g, false);
  for (let i = 0; i < 3; i++) k.box(0.5, 0.5, 0.5, 0x6b705c, -w / 2 + 1 + i * 0.6, 0.25, d / 2 - 1.2);
  plant(k, w / 2 - 0.8, d / 2 - 0.8);
  k.npc({ x: -3, z: -4.2, yaw: 0, name: 'Agent Duval', role: 'Policier', anim: 'idle', radius: 5, lines: ['Un voleur de sacs rôde parfois dans le village. Gardez un œil sur vos affaires !', 'La cellule est vide. Les canards n\'ont pas été arrêtés cette semaine.', 'Si vous voyez quelqu\'un courir en criant « pas moi ! », c\'est lui.'] });
  k.act(-6.2, -d / 2 + 1.6, 2.6, () => 'Lire l\'avis de recherche', note(ctx, '🚨 Avis de recherche', 'Voleur de sacs : court très vite, ne pas poursuivre à la légère. Récompense : une pièce dorée.'));
}

function buildMuseum(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  const cols: [number, number][] = [[0xe76f51, 0xf4a261], [0x264653, 0x2a9d8f], [0x6a4c93, 0xffca3a], [0x1982c4, 0x8ac926], [0xff595e, 0xffca3a]];
  cols.forEach(([a, b], i) => art(k, -8 + i * 4, 2.1, -d / 2 + 0.07, 0, 2.2, 1.5, a, b));
  for (let i = 0; i < 3; i++) {
    art(k, -w / 2 + 0.07, 2.1, -3 + i * 3.4, Math.PI / 2, 1.6, 1.2, cols[i][0], cols[i][1]);
    art(k, w / 2 - 0.07, 2.1, -3 + i * 3.4, -Math.PI / 2, 1.6, 1.2, cols[i + 2][0], cols[i + 2][1]);
  }
  // socles et statues
  for (let i = 0; i < 4; i++) {
    const x = -6 + i * 4, z = 1.2 + (i % 2) * 2, g = k.grp(x, z);
    k.box(1.0, 1.0, 1.0, 0xefe8d8, 0, 0.5, 0, g);
    k.ball(0.32, [0xd4af37, 0xc0c0c0, 0xcd7f32, 0x9fb8c8][i], 0, 1.4, 0, g, 10);
    k.cyl(0.18, 0.28, 0.5, [0xd4af37, 0xc0c0c0, 0xcd7f32, 0x9fb8c8][i], 0, 1.05, 0, g, 8);
    k.solidAt(x, z, 1.0, 1.0);
  }
  // squelette de dinosaure
  const dino = k.grp(0, -3.2);
  for (let i = 0; i < 9; i++) k.box(0.08, 0.5 - Math.abs(i - 4) * 0.04, 0.5, 0xf4efe3, 0, 1.4, -2.0 + i * 0.5, dino, false).rotation.z = 0;
  k.box(0.1, 0.1, 5, 0xf4efe3, 0, 1.2, 0, dino, false);
  k.ball(0.3, 0xf4efe3, 0, 1.7, 2.6, dino, 8);
  for (const sx of [-0.3, 0.3]) k.box(0.09, 1.0, 0.09, 0xf4efe3, sx, 0.6, 0.4, dino, false);
  k.solidAt(0, -3.2, 1.2, 5.2);
  k.npc({ x: 6, z: -2, yaw: -0.4, name: 'Gardien Roch', role: 'Gardien', anim: 'idle', radius: 5, lines: ['Ne touchez pas aux œuvres, même avec des gants de neige.', 'Le squelette s\'appelle Gertrude II. Il paraît qu\'il bouge la nuit.', 'Cette toile représente… un rond-point. Je crois.'] });
  buildGallery(k, ctx);
  k.act(0, 3.4, 3.4, () => 'Admirer les tableaux', note(ctx, '🖼️ Cartel', '« Rond-point sous la neige », huile sur toile. Artiste inconnu — probablement un habitant pressé.'));
}

function buildConcert(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  const stageZ = -d / 2 + 2.6;
  k.box(w - 2, 0.5, 5.2, 0x4a2c17, 0, 0.25, stageZ);
  ctx.groundHeights.push((x, z) => (x > k.ox - w / 2 + 1 && x < k.ox + w / 2 - 1 && z > k.oz + stageZ - 2.6 && z < k.oz + stageZ + 2.6 ? 0.5 : null));
  for (let i = 0; i < 2; i++) k.box(2.4, 5.2, 0.2, 0x7b1e3a, (i ? 1 : -1) * (w / 2 - 2.2), 2.6, -d / 2 + 0.3);
  k.label('SALLE DES ÉTOILES', '#1b1b1f', '#ffd23f', 6, 0.9, 0, 3.0, -d / 2 + 0.07);
  // instruments : batterie, piano, micros
  const drum = k.grp(-4.5, stageZ, 0, 0.5);
  k.cyl(0.4, 0.4, 0.5, 0xd62828, 0, 0.4, 0, drum, 14);
  for (const sx of [-0.6, 0.6]) k.cyl(0.3, 0.3, 0.06, 0xd4af37, sx, 1.1, -0.3, drum, 14);
  const piano = k.grp(4.5, stageZ, -0.3, 0.5);
  k.box(1.6, 0.9, 1.0, 0x15171a, 0, 0.45, 0, piano);
  k.box(1.5, 0.05, 0.35, 0xf8f8f8, 0, 0.92, 0.4, piano, false);
  for (const sx of [-1.5, 0, 1.5]) { const m = k.grp(sx, stageZ + 1.2, 0, 0.5); k.cyl(0.02, 0.02, 1.4, 0x333333, 0, 0.7, 0, m, 5); k.ball(0.07, 0x222222, 0, 1.45, 0, m, 6); }
  // rangées de fauteuils
  for (let r = 0; r < 4; r++) for (let c = -4; c <= 4; c++) {
    if (c === 0) continue;
    const x = c + (c > 0 ? 0.6 : -0.6), z = 1 + r * 1.6, s = k.grp(x, z);
    k.box(0.8, 0.4, 0.7, 0x9d0208, 0, 0.35, 0, s);
    k.box(0.8, 0.7, 0.14, 0x9d0208, 0, 0.8, 0.3, s);
  }
  // deux blocs de fauteuils séparés par une allée centrale (la porte est côté +z, la scène au fond)
  k.solid(-5.1, -1.15, 0.4, 5.3, 1);
  k.solid(1.15, 5.1, 0.4, 5.3, 1);
  k.npc({ x: 3.2, z: stageZ + 0.6, yaw: 0.2, name: 'Miles', role: 'Saxophoniste', anim: 'holding-both', radius: 6, lift: 0.5, lines: ['Un petit air de jazz ? Le public est… absent. Alors c\'est vous mon public !', 'Ce soir, big band au complet. Venez avec votre cravate.', 'Le swing, ça ne s\'apprend pas, ça se ressent.'] });
  k.act(4.5, stageZ + 1.2, 2.6, () => 'Jouer quelques notes', () => { ctx.sfx.melody([392, 440, 523, 587, 523, 440, 392, 330], 0.2, k.world(4.5, 1, stageZ)); ctx.game.emit('piano'); });
}

function buildSupermarket(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  const kinds = ['cans', 'fruit', 'boxes', 'bottles', 'cones', 'tins', 'soap', 'bread'];
  for (let i = 0; i < 4; i++) {
    const x = -8 + i * 5.4;
    // deux rayons dos à dos : celui du côté entrée regarde vers +z, l'autre vers -z
    shelfUnit(k, x, -1.5, 4, 0, STOCKS[kinds[i]], 4);
    shelfUnit(k, x, -2.2, 4, Math.PI, STOCKS[kinds[i + 4]], 4);
  }
  // rayons réfrigérés au fond
  for (let i = 0; i < 4; i++) {
    const g = k.grp(-7.5 + i * 5, -d / 2 + 0.7);
    k.box(3.6, 2.0, 0.9, 0xdfe9f2, 0, 1.0, 0, g);
    const pane = new T.Mesh(new T.BoxGeometry(3.4, 1.7, 0.1), glass);
    pane.position.set(0, 1.0, 0.5);
    g.add(pane);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) k.box(0.3, 0.3, 0.3, STOCKS['soap'].colors[(r + c) % 3] + c * 0x010100, -1.5 + c * 0.42, 0.4 + r * 0.5, 0.1, g, false);
    k.solidAt(-7.5 + i * 5, -d / 2 + 0.7, 3.6, 0.9);
  }
  // caisses
  for (let i = 0; i < 2; i++) {
    const x = 3 + i * 3.6, g = k.grp(x, 4.4);
    k.box(2.2, 0.95, 0.8, 0x2b8a3e, 0, 0.48, 0, g);
    k.box(0.5, 0.2, 0.4, 0x2b2f38, 0.6, 1.1, 0, g, false);
    k.solidAt(x, 4.4, 2.2, 0.8, 0, 1.2);
  }
  // présentoir des promotions (coin à gauche de l'entrée) : palette, cartons et pyramide de boîtes. Volumes décalés les
  // uns des autres : aucune face ne se superpose à une autre (sinon elles scintillent)
  {
    const g = k.grp(-w / 2 + 1.75, d / 2 - 1.2);
    k.box(1.9, 0.14, 1.3, 0xb08455, 0, 0.07, 0, g);
    k.box(1.7, 0.5, 1.1, 0xc9a26b, 0, 0.39, 0, g);
    k.box(1.72, 0.06, 1.12, 0xe03131, 0, 0.5, 0, g, false); // bandeau rouge autour des cartons
    const cans = [0xe03131, 0xfab005, 0x1c7ed6];
    for (let layer = 0; layer < 3; layer++)
      for (let i = 0; i < 4 - layer; i++)
        for (let j = 0; j < 3 - layer; j++)
          k.cyl(0.15, 0.15, 0.3, cans[(i + j + layer) % 3], -0.56 + layer * 0.19 + i * 0.37, 0.8 + layer * 0.31, -0.37 + layer * 0.19 + j * 0.37, g, 10);
    k.box(0.06, 1.6, 0.06, 0x495057, 0.9, 0.8, -0.5, g);
    k.label('PROMO −30 %', '#e03131', '#ffffff', 0.9, 0.42, 0.94, 1.75, -0.5, Math.PI / 2, g); // tournée vers les rayons
  }
  k.solid(-w / 2 + 0.7, -w / 2 + 2.8, d / 2 - 1.9, d / 2 - 0.5, 1.6);
  k.npc({ x: 4.1, z: 5.4, yaw: Math.PI, name: 'Josiane', role: 'Caissière', anim: 'idle', radius: 5, lines: ['Promotion du jour : trois paquets de pâtes pour le prix de deux !', 'Vous avez la carte de fidélité ?', 'Le rayon chocolat est vide depuis Noël, désolée.'] });
  k.act(0, 1.2, 3.8, () => 'Faire les courses', () => {
    ctx.hud.toast('🛒 Un panier plein de bonnes choses !', 2400);
    ctx.sfx.bell();
    ctx.game.emit('buy', 'supermarket');
  });
}

function buildLibrary(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  for (let i = 0; i < 4; i++) shelfUnit(k, -8 + i * 5.3, -d / 2 + 0.3, 4.4, 0, STOCKS['books'], 5);
  shelfUnit(k, -w / 2 + 0.3, 0.6, 4.4, Math.PI / 2, STOCKS['books'], 5);
  shelfUnit(k, w / 2 - 0.3, 0.6, 4.4, -Math.PI / 2, STOCKS['books'], 5);
  for (let i = 0; i < 4; i++) {
    const x = -4.5 + (i % 2) * 9, z = -1.2 + Math.floor(i / 2) * 3.4;
    desk(k, x, z, 0, 3.2, 1.2, 0x8a5a33);
    k.box(0.5, 0.05, 0.35, STOCKS['books'].colors[i], x - 0.7, 0.8, z, k.g, false);
    for (const dz of [-0.9, 0.9]) for (const dx of [-0.8, 0.8]) chair(k, x + dx, z + dz, dz > 0 ? Math.PI : 0, 0x6b4226);
    lampStand(k, x, z + 0.1, 0x2a9d8f);
  }
  // comptoir à gauche de l'entrée (le passage depuis la porte reste libre)
  const deskX = -6.5;
  const g = k.grp(deskX, d / 2 - 1.4);
  k.box(3.2, 0.95, 0.8, 0x6b4a2b, 0, 0.48, 0, g);
  k.solidAt(deskX, d / 2 - 1.4, 3.2, 0.8, 0, 1);
  plant(k, w / 2 - 0.8, d / 2 - 0.9);
  k.npc({ x: deskX, z: d / 2 - 2.4, yaw: Math.PI, name: 'M. Dewey', role: 'Bibliothécaire', anim: 'idle', radius: 5, lines: ['Chuuut… Ah non, vous pouvez parler, il n\'y a personne.', 'Le livre le plus emprunté ? « Comment attraper une pièce dorée ».', 'Nous prêtons aussi des films et des jeux de société. Et des parapluies.'] });
  k.act(deskX, d / 2 - 3.2, 3.2, () => 'Emprunter un livre', () => { ctx.hud.toast('📖 Vous empruntez « Voyage au centre du rond-point ». À rendre sous trois semaines.', 3000); ctx.game.emit('borrow'); });
}

function buildBowling(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  for (let i = 0; i < 4; i++) {
    const x = -8 + i * 5.2, g = k.grp(x, -d / 2 + 6.4);
    k.box(2.0, 0.06, 10.6, 0xd9a066, 0, 0.1, 0, g, false);
    k.box(0.35, 0.1, 10.6, 0x3a2a20, -1.2, 0.1, 0, g, false);
    k.box(0.35, 0.1, 10.6, 0x3a2a20, 1.2, 0.1, 0, g, false);
    for (let p = 0; p < 10; p++) {
      const row = p < 4 ? 0 : p < 7 ? 1 : p < 9 ? 2 : 3, n = [4, 3, 2, 1][row], idx = p - [0, 4, 7, 9][row];
      k.cyl(0.05, 0.07, 0.35, 0xffffff, (idx - (n - 1) / 2) * 0.28, 0.3, -5 + row * 0.25, g, 6);
    }
    k.box(2.6, 0.9, 0.5, 0x15171a, 0, 0.45, -5.6, g);
    k.solidAt(x, -d / 2 + 6.4 - 5.6, 2.6, 0.5, 0, 1);
    k.solidAt(x - 1.2, -d / 2 + 6.4, 0.4, 10.6, 0, 0.3);
    k.solidAt(x + 1.2, -d / 2 + 6.4, 0.4, 10.6, 0, 0.3);
    const ball = k.grp(x - 1.9, d / 2 - 3);
    k.ball(0.18, [0xe63946, 0x4361ee, 0x2a9d8f, 0xffbe0b][i], 0, 0.9, 0, ball, 10);
    k.cyl(0.25, 0.25, 0.8, 0x2b2f38, 0, 0.4, 0, ball, 8);
  }
  const bar = counter(k, w / 2 - 3.2, d / 2 - 1.6, 5, 0x1864ab);
  void bar;
  k.label('BOWLING — CHAUSSURES OBLIGATOIRES', '#1864ab', '#ffffff', 6, 0.6, 0, 2.7, d / 2 - 0.07, Math.PI);
  k.npc({ x: w / 2 - 3.2, z: d / 2 - 2.6, yaw: Math.PI, name: 'Dédé', role: 'Gérant du bowling', anim: 'idle', radius: 5, lines: ['Chaussures obligatoires ! Taille 42, c\'est ça ?', 'Le record de la piste 3 tient depuis 1987.', 'Visez la quille du milieu, et priez.'] });
  k.act(0, d / 2 - 3.6, 3.6, () => 'Faire une partie', () => {
    const pins = Math.floor(Math.random() * 11);
    ctx.sfx.boom();
    ctx.hud.toast(pins === 10 ? '🎳 STRIKE !!! Dédé en perd ses chaussures.' : `🎳 ${pins} quille${pins > 1 ? 's' : ''} au sol${pins === 0 ? '… la gouttière a gagné.' : ' !'}`, 3000);
    ctx.game.emit('bowling', pins);
  });
}

function buildGym(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  k.box(w - 1, 2.4, 0.06, 0xdff3ff, 0, 1.7, -d / 2 + 0.06, k.g, false).material = new T.MeshStandardMaterial({ color: 0xdff3ff, metalness: 0.9, roughness: 0.08 });
  for (let i = 0; i < 4; i++) {
    const x = -6 + i * 2, g = k.grp(x, -d / 2 + 2.2);
    k.box(0.8, 0.3, 1.6, 0x2b2f38, 0, 0.3, 0, g);
    k.box(0.7, 0.04, 1.3, 0x111111, 0, 0.47, 0.05, g, false);
    k.box(0.06, 1.1, 0.06, 0x2b2f38, -0.3, 1.0, -0.7, g, false);
    k.box(0.06, 1.1, 0.06, 0x2b2f38, 0.3, 1.0, -0.7, g, false);
    k.box(0.7, 0.3, 0.1, screenMat, 0, 1.55, -0.7, g, false);
    k.solidAt(x, -d / 2 + 2.2, 0.8, 1.6);
  }
  for (let i = 0; i < 3; i++) {
    const x = -5 + i * 2.6, g = k.grp(x, 1.8);
    k.box(0.5, 0.4, 1.6, 0x15171a, 0, 0.4, 0, g);
    k.box(1.6, 0.06, 0.06, 0x888888, 0, 1.2, -0.6, g, false);
    for (const sx of [-0.8, 0.8]) k.cyl(0.25, 0.25, 0.12, 0x111111, sx, 1.2, -0.6, g, 12).rotation.z = Math.PI / 2;
    k.solidAt(x, 1.8, 1.4, 1.6);
  }
  for (let i = 0; i < 6; i++) k.cyl(0.14, 0.14, 0.14, 0x111111, 5 + (i % 3) * 0.5, 0.1 + Math.floor(i / 3) * 0.14, -1.8 + (i % 2) * 0.4, k.g, 10);
  k.box(0.5, 1.1, 0.1, 0xf76707, w / 2 - 0.7, 1.4, -2.2, k.g, false);
  k.npc({ x: 6.2, z: 3, yaw: -1.2, name: 'Coach Tony', role: 'Coach sportif', anim: 'emote-yes', radius: 5, lines: ['Allez, dix pompes ! Neuf… huit… bon, cinq ça ira.', 'Le meilleur exercice ? Faire le tour du village à pied !', 'Hydratation, sommeil, crêpes. Le trio du champion.'] });
  k.act(-3.7, 3.4, 3.2, () => 'Soulever des haltères', () => { ctx.sfx.thud(); ctx.hud.toast('💪 Une… deux… trois… Les muscles commencent à chauffer !', 2600); ctx.game.emit('gym'); });
}

/** Bâtiments publics : clés des pièces (`civic:<id>`). */
export function registerCivicRooms(ctx: Ctx) {
  const reg = (id: string, spec: Omit<RoomSpec, 'key' | 'build' | 'badge'>, build: (k: RoomKit, ctx: Ctx) => void) =>
    ctx.interiors!.register({ ...spec, key: `civic:${id}`, badge: true, build: (k) => build(k, ctx) });
  reg('school', { title: 'Salle de classe', icon: '🏫', w: 22, d: 14, floor: 'wood', wall: 0xf6e7c1, accent: 0xc0392b }, buildSchool);
  reg('hospital', { title: 'Hôpital', icon: '🏥', w: 22, d: 14, floor: 'lino', wall: 0xf8f9fa, accent: 0x74c0fc }, buildHospital);
  reg('police', { title: 'Commissariat', icon: '🚓', w: 18, d: 12, floor: 'concrete', wall: 0xdbe4ee, accent: 0x1d3557 }, buildPolice);
  reg('museum', { title: 'Musée', icon: '🖼️', w: 30, d: 20, floor: 'marble', wall: 0xeee4cf, accent: 0xb08968 }, buildMuseum);
  reg('concert', { title: 'Salle de concert', icon: '🎵', w: 24, d: 18, floor: 'darkwood', wall: 0x5a3b6e, accent: 0xffd23f }, buildConcert);
  reg('supermarket', { title: 'Supermarché', icon: '🛒', w: 24, d: 14, floor: 'tile', wall: 0xf1f3f5, accent: 0x2b8a3e }, buildSupermarket);
  reg('library', { title: 'Médiathèque', icon: '📚', w: 22, d: 14, floor: 'carpet', wall: 0xe9ecef, accent: 0x495057 }, buildLibrary);
  reg('bowling', { title: 'Bowling', icon: '🎳', w: 24, d: 18, floor: 'darkwood', wall: 0x4dabf7, accent: 0xffffff }, buildBowling);
  reg('gym', { title: 'Salle de sport', icon: '💪', w: 18, d: 12, floor: 'concrete', wall: 0x6c757d, accent: 0xf76707 }, buildGym);
}
