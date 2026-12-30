import * as T from 'three';
import { SHOP_BUYS, shopHasMenu } from '@rivecourt/shared';
import { ShopDef } from './buildings';
import { pay } from './civic';
import { Ctx } from './context';
import { STOCKS, WOOD, art, bistro, counter, glass, metal, plant, rug, shelfUnit } from './furniture';
import { FloorKind, RoomKit, RoomSpec } from './interiors';
import { Purchase } from './shops2';

/** Boutiques : une pièce meublée par commerce (comptoir, rayonnages, tables…) avec son commerçant et son achat. */

interface Theme {
  floor: FloorKind;
  counter: number;
  stock: string;
  side?: string;
  /** vitrine réfrigérée sur le comptoir */
  showcase?: string;
  tables?: number;
  extra?: string;
}

const THEMES: Record<string, Theme> = {
  bakery: { floor: 'tile', counter: 0xb5651d, stock: 'bread', side: 'bread', showcase: 'bread', extra: 'oven' },
  cafe: { floor: 'wood', counter: 0x5b3a29, stock: 'bottles', tables: 5, extra: 'coffee' },
  florist: { floor: 'wood', counter: 0xe4a0bc, stock: 'flowers', side: 'flowers', extra: 'buckets' },
  grocery: { floor: 'wood', counter: 0x7a5a2b, stock: 'fruit', side: 'cans', extra: 'crates' },
  pharmacy: { floor: 'tile', counter: 0xe9f3ee, stock: 'boxes', side: 'boxes', extra: 'cross' },
  books: { floor: 'carpet', counter: 0x6b4a2b, stock: 'books', side: 'books', tables: 1, extra: 'ladder' },
  post: { floor: 'lino', counter: 0xffd23f, stock: 'parcels', extra: 'pigeonholes' },
  pizza: { floor: 'checker', counter: 0x8b1e1e, stock: 'bottles', tables: 5, extra: 'oven' },
  hair: { floor: 'tile', counter: 0x5b2a86, stock: 'perfumes', extra: 'mirrors' },
  bank: { floor: 'marble', counter: 0x14304a, stock: 'tins', extra: 'vault' },
  music: { floor: 'darkwood', counter: 0x1b1b1f, stock: 'records', side: 'records', extra: 'guitars' },
  toys: { floor: 'carpet', counter: 0xe63946, stock: 'toys', side: 'toys', extra: 'teddy' },
  butcher: { floor: 'tile', counter: 0x9d0208, stock: 'meat', showcase: 'meat' },
  cheese: { floor: 'wood', counter: 0x7f5539, stock: 'cheese', side: 'cheese', showcase: 'cheese' },
  chocolate: { floor: 'darkwood', counter: 0x3e1f0d, stock: 'choc', side: 'choc', showcase: 'choc' },
  icecream: { floor: 'checker', counter: 0xff70a6, stock: 'cones', tables: 3, showcase: 'cones', extra: 'freezer' },
  optician: { floor: 'tile', counter: 0x1d4e89, stock: 'glasses', side: 'glasses', extra: 'mirrors' },
  bikes: { floor: 'concrete', counter: 0x333a40, stock: 'tools', extra: 'bikes' },
  pets: { floor: 'lino', counter: 0x00b4d8, stock: 'pets', extra: 'cages' },
  jeweler: { floor: 'carpet', counter: 0x14304a, stock: 'gems', showcase: 'gems', extra: 'cases' },
  hardware: { floor: 'concrete', counter: 0x6c757d, stock: 'tools', side: 'tools', extra: 'ladder' },
  fish: { floor: 'tile', counter: 0x0077b6, stock: 'fish', showcase: 'fish', extra: 'fishtank' },
  sushi: { floor: 'darkwood', counter: 0x2b2b2b, stock: 'bottles', tables: 3, extra: 'conveyor' },
  crepes: { floor: 'wood', counter: 0xc9a66b, stock: 'tins', tables: 3, extra: 'griddle' },
  tea: { floor: 'wood', counter: 0x5b6f3a, stock: 'tins', side: 'tins', tables: 3 },
  laundry: { floor: 'tile', counter: 0x4361ee, stock: 'soap', extra: 'machines' },
  tattoo: { floor: 'concrete', counter: 0x111111, stock: 'perfumes', extra: 'tattoo' },
  games: { floor: 'carpet', counter: 0x240046, stock: 'toys', extra: 'arcades' },
  antiques: { floor: 'darkwood', counter: 0x6b4226, stock: 'vases', side: 'vases', extra: 'clock' },
  photo: { floor: 'lino', counter: 0x2b2d42, stock: 'glasses', extra: 'backdrop' },
  perfume: { floor: 'carpet', counter: 0xd8a7ca, stock: 'perfumes', side: 'perfumes', showcase: 'perfumes' },
  cobbler: { floor: 'wood', counter: 0x6b4226, stock: 'shoes', side: 'shoes', extra: 'workbench' },
  burger: { floor: 'checker', counter: 0xe63946, stock: 'cans', tables: 4, extra: 'grill' },
};

/** Achats des commerces d'origine (qui n'en avaient pas) : comptoir de l'intérieur. */
const BUYS: Record<string, Purchase> = {
  bakery: { label: 'Acheter une baguette', price: 1, reply: 'Craquante à souhait ! Bon appétit.', fx: 'puff' },
  cafe: { label: 'Commander un café', price: 1, reply: 'Un petit noir, bien serré. Installez-vous !', fx: 'puff' },
  florist: { label: 'Acheter un bouquet', price: 1, reply: 'Un bouquet de saison, avec ma bénédiction.', fx: 'sparkle' },
  grocery: { label: 'Acheter des clémentines', price: 1, reply: 'Les meilleures du marché, croyez-moi !', fx: 'sparkle' },
  pharmacy: { label: 'Prendre des vitamines', price: 1, reply: 'Une par jour, et un grand verre d\'eau.', fx: 'sparkle' },
  books: { label: 'Acheter un roman', price: 1, reply: 'Bon voyage ! N\'oubliez pas de le finir.', fx: 'bell' },
  post: { label: 'Acheter un timbre', price: 1, reply: 'Un timbre de Noël. Il arrivera… un jour.', fx: 'bell' },
  pizza: { label: 'Commander une pizza', price: 1, reply: 'Margherita al forno ! Buon appetito !', fx: 'puff' },
  hair: { label: 'Se faire coiffer', price: 1, reply: 'Voilà ! Vous êtes superbe.', fx: 'sparkle' },
  bank: { label: 'Placer une pièce', price: 0, reply: 'Votre pièce est en sécurité. Elle ne rapportera rien, mais elle est en sécurité.', fx: 'bell' },
};

/** Icône de chaque commerce (carte, liste des boutiques, nom du lieu à l'entrée) : on les reconnaît d'un coup d'œil. */
const SHOP_ICONS: Record<string, string> = {
  bakery: '🥖', cafe: '☕', florist: '💐', grocery: '🍎', pharmacy: '💊', books: '📖', post: '✉️', pizza: '🍕',
  hair: '💇', bank: '🏦', music: '🎸', toys: '🧸', butcher: '🥩', cheese: '🧀', chocolate: '🍫', icecream: '🍦',
  optician: '👓', bikes: '🚲', pets: '🐾', jeweler: '💍', hardware: '🔨', fish: '🐟', sushi: '🍣', crepes: '🥞',
  tea: '🫖', laundry: '🧺', tattoo: '🖋️', games: '🕹️', antiques: '🏺', photo: '📷', perfume: '🌸', cobbler: '👞',
  burger: '🍔',
};

/** Enregistre (une seule fois) la pièce d'une boutique et renvoie sa clé. */
export function registerShopRoom(ctx: Ctx, def: ShopDef & { buy?: Purchase }): string {
  const key = `shop:${def.id}`;
  const interiors = ctx.interiors!;
  if (interiors.has(key)) return key;
  const theme = THEMES[def.id] ?? { floor: 'wood', counter: 0x7a5a2b, stock: 'boxes' };
  const buy = def.buy ?? BUYS[def.id] ?? { label: 'Acheter un article', price: 1, reply: 'Merci de votre visite !', fx: 'bell' as const };
  const spec: RoomSpec = {
    key, title: def.sign.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()),
    icon: SHOP_ICONS[def.id] ?? '🛍️', w: 14, d: 10, floor: theme.floor, wall: lighten(def.wall), accent: parseInt(def.awning[0].slice(1), 16),
    build: (k) => buildShop(k, ctx, def, theme, buy),
  };
  interiors.register(spec);
  return key;
}

const lighten = (c: number) => new T.Color(c).lerp(new T.Color(0xffffff), 0.35).getHex();

function buildShop(k: RoomKit, ctx: Ctx, def: ShopDef, theme: Theme, buy: Purchase) {
  const { w, d } = k;
  const stock = STOCKS[theme.stock] ?? STOCKS['boxes'];
  const side = theme.side ? STOCKS[theme.side] : undefined;
  // rayonnages : deux blocs au fond (le centre reste libre pour le commerçant), un le long de chaque mur du fond
  shelfUnit(k, -w / 2 + 1.9, -d / 2 + 0.3, 3.2, 0, stock);
  shelfUnit(k, w / 2 - 1.9, -d / 2 + 0.3, 3.2, 0, side ?? stock);
  if (side) {
    shelfUnit(k, -w / 2 + 0.3, -1.9, 3.4, Math.PI / 2, side, 3);
    shelfUnit(k, w / 2 - 0.3, -1.9, 3.4, -Math.PI / 2, side, 3);
  }
  // enseigne du magasin au mur du fond
  k.label(def.sign, def.signBg, '#ffffff', 4.2, 0.9, 0, 2.7, -d / 2 + 0.06);
  k.box(5.6, 0.9, 0.1, WOOD, 0, 0.45, -d / 2 + 0.1);
  // comptoir
  const at = counter(k, 0, -2.2, 6, theme.counter, theme.showcase ? STOCKS[theme.showcase] : undefined);
  void at;
  k.npc({ x: 0, z: -3.3, yaw: 0, name: def.keeper, role: def.role, lines: def.lines, anim: 'idle', radius: 5.5 });
  const buyLabel = () => (shopHasMenu(def.id) && ctx.game.openShop ? 'Voir les articles en vente' : buy.price ? `${buy.label} (${buy.price} 🪙)` : buy.label);
  if (SHOP_BUYS[def.id]) {
    // ce commerce rachète aussi des trouvailles : deux actions côte à côte sur le comptoir
    k.act(-1.9, -0.6, 2.6, buyLabel, () => purchase(ctx, k, def, buy));
    k.act(1.9, -0.6, 2.6, () => {
      const v = ctx.game.sellValue?.(def.id) ?? 0;
      return v > 0 ? `Vendre mes trouvailles (+${v} 🪙)` : null;
    }, () => sellFinds(ctx, k, def));
  } else k.act(0, -0.6, 3.6, buyLabel, () => purchase(ctx, k, def, buy));
  // tables pour manger sur place
  const spots: [number, number][] = [[-4.2, 1.8], [4.2, 1.8], [-4.2, 3.7], [4.2, 3.7], [-2.2, 3.3], [2.2, 3.3]];
  const cloth = new T.Color(def.awning[0]).lerp(new T.Color(0xffffff), 0.4).getHex();
  for (let i = 0; i < (theme.tables ?? 0); i++) bistro(k, spots[i][0], spots[i][1], 3, cloth);
  if (!theme.tables) plant(k, w / 2 - 0.8, d / 2 - 0.8);
  plant(k, -w / 2 + 0.8, d / 2 - 0.8);
  rug(k, 0, 2.6, 4.2, 1.8, new T.Color(def.awning[0]).getHex());
  art(k, w / 2 - 0.05, 2.2, 3.0, -Math.PI / 2, 1.4, 1, new T.Color(def.wall).getHex() ^ 0x303030, 0xffd23f);
  EXTRAS[theme.extra ?? '']?.(k, def);
}

/** Vente des trouvailles (poissons, fruits…) au commerçant, au cours du jour : le serveur règle la somme. */
function sellFinds(ctx: Ctx, k: RoomKit, def: ShopDef) {
  ctx.game.sellGoods?.(def.id, (ok) => {
    if (!ok) return;
    ctx.effects.sparkleBurst(k.world(0, 1.6, -0.6), 0xffd23f, 24);
    ctx.sfx.ding();
    ctx.hud.say(def.keeper, 'Merci ! Voilà pour vous. Revenez demain : les cours changent tous les jours !', 4200);
  });
}

function purchase(ctx: Ctx, k: RoomKit, def: ShopDef, b: Purchase) {
  // plusieurs articles (outils de la quincaillerie) : en ligne, on choisit dans un menu
  if (shopHasMenu(def.id) && ctx.game.openShop) {
    ctx.game.openShop(def.id, def.keeper);
    return;
  }
  const serve = () => {
    const at = k.world(0, 1.6, -0.6);
    if (b.fx === 'melody') ctx.sfx.melody(b.notes ?? [523, 659, 784], 0.16);
    else if (b.fx === 'sparkle') ctx.effects.sparkleBurst(at, 0xffd23f, 24);
    else if (b.fx === 'puff') ctx.effects.puff(at, 0xffffff, 10);
    else ctx.sfx.bell();
    ctx.sfx.voice(1.1);
    let reply = b.reply;
    if (def.id === 'games') {
      const score = Math.floor(Math.random() * 99 + 1) * 1000;
      reply = score > 90000 ? `${score} points ! NOUVEAU RECORD ! Votre nom est sur la borne !` : `${score} points. Pas mal, mais le record est à 999 990…`;
    }
    ctx.hud.say(def.keeper, reply, 4200);
    ctx.game.emit('buy', def.id);
  };
  // en ligne, l'article est facturé par le serveur et rangé dans les poches ; sinon paiement local
  if (!ctx.game.buyGoods?.(def.id, (ok) => ok && serve())) pay(ctx, b.price, serve);
}

// ---------------------------------------------------------------------------------------------------------------------
// Aménagements spécifiques (fond de boutique : z ≈ -4.5 ; zone libre côté porte : z > 0)

const back = (k: RoomKit) => -k.d / 2;

const EXTRAS: Record<string, (k: RoomKit, def: ShopDef) => void> = {
  oven: (k) => {
    const g = k.grp(0, back(k) + 0.9);
    k.box(2.0, 1.0, 1.1, 0x8a4a38, 0, 0.5, 0, g);
    k.ball(0.8, 0xa65a42, 0, 1.2, 0, g, 12);
    k.box(0.9, 0.5, 0.1, 0x1a0f0a, 0, 0.7, 0.58, g, false);
    k.box(0.4, 0.4, 0.04, 0xff7a1a, 0, 0.7, 0.6, g, false).material = new T.MeshBasicMaterial({ color: 0xff8a2a });
    k.solidAt(0, back(k) + 0.9, 2, 1.1);
  },
  coffee: (k) => {
    const g = k.grp(0, back(k) + 0.6);
    k.box(2.6, 0.95, 0.7, 0x3a2a20, 0, 0.48, 0, g);
    k.box(1.0, 0.7, 0.55, 0xb8bec6, -0.4, 1.3, 0, g).material = metal;
    k.cyl(0.05, 0.05, 0.3, 0x15171a, -0.4, 1.0, 0.25, g, 6);
    for (let i = 0; i < 3; i++) k.cyl(0.07, 0.06, 0.1, 0xffffff, 0.5 + i * 0.3, 1.0, 0.1, g, 8);
    k.solidAt(0, back(k) + 0.6, 2.6, 0.7);
  },
  buckets: (k) => {
    const cols = [0xff5a7a, 0xffd23f, 0xb86bff, 0xff8a3c, 0xffffff, 0x4cc9f0];
    for (let i = 0; i < 6; i++) {
      // trois seaux à gauche, trois à droite : le passage central reste libre jusqu'au comptoir
      const x = i < 3 ? -5.2 + i * 1.1 : 3.0 + (i - 3) * 1.1, z = 1.2 + Math.floor(i / 3) * 1.4;
      const g = k.grp(x, z);
      k.cyl(0.32, 0.26, 0.5, 0x9aa7b0, 0, 0.25, 0, g, 10);
      for (let n = 0; n < 7; n++) k.ball(0.13, cols[(i + n) % cols.length], Math.cos(n * 0.9) * 0.2, 0.62 + (n % 3) * 0.05, Math.sin(n * 0.9) * 0.2, g, 6);
      k.solidAt(x, z, 0.7, 0.7);
    }
  },
  crates: (k) => {
    for (let i = 0; i < 5; i++) {
      const x = i < 3 ? -5.2 + i * 1.3 : 3.4 + (i - 3) * 1.3, g = k.grp(x, 2.2);
      k.box(1.1, 0.5, 0.8, 0xb98a54, 0, 0.25, 0, g);
      for (let n = 0; n < 6; n++) k.ball(0.15, [0xe53935, 0xfb8c00, 0x7cb342, 0xfdd835, 0xe53935][i % 5], -0.35 + (n % 3) * 0.35, 0.58, -0.17 + Math.floor(n / 3) * 0.34, g, 7);
      k.solidAt(x, 2.2, 1.1, 0.8, 0, 0.6);
    }
  },
  cross: (k) => {
    const c = new T.MeshBasicMaterial({ color: 0x2dd36f });
    k.box(0.35, 1.2, 0.08, c, 0, 2.5, back(k) + 0.1, k.g, false);
    k.box(1.2, 0.35, 0.08, c, 0, 2.5, back(k) + 0.1, k.g, false);
    for (const sx of [-1, 1]) {
      const g = k.grp(sx * 3.2, 2.2);
      k.box(1.4, 1.2, 0.5, 0xf1f3f5, 0, 0.6, 0, g);
      k.box(1.3, 0.04, 0.4, 0x2dd36f, 0, 1.22, 0, g, false);
      k.solidAt(sx * 3.2, 2.2, 1.4, 0.5);
    }
  },
  ladder: (k) => {
    const g = k.grp(-k.w / 2 + 1.0, 2.2, Math.PI / 2);
    for (const sx of [-0.3, 0.3]) k.box(0.05, 2.4, 0.05, WOOD, sx, 1.2, 0.2, g, false).rotation.x = -0.2;
    for (let i = 0; i < 6; i++) k.box(0.6, 0.04, 0.05, WOOD, 0, 0.3 + i * 0.4, 0.2 - i * 0.08, g, false);
    bistro(k, 4, 2.4, 2, 0xe9ddc2);
  },
  pigeonholes: (k) => {
    const g = k.grp(0, back(k) + 0.35);
    k.box(5.2, 2.2, 0.4, 0x4a5568, 0, 1.1, 0, g);
    const cols = [0xffd23f, 0xffffff, 0xff7f50];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) k.box(0.55, 0.38, 0.05, cols[(r + c) % 3], -2.25 + c * 0.64, 0.4 + r * 0.5, 0.22, g, false);
    k.solidAt(0, back(k) + 0.35, 5.2, 0.4);
    for (const sx of [-4, 4]) { const p = k.grp(sx, 2.4); k.box(0.9, 0.7, 0.9, 0xffd23f, 0, 0.35, 0, p); k.solidAt(sx, 2.4, 0.9, 0.9); }
  },
  mirrors: (k) => {
    for (let i = 0; i < 3; i++) {
      const x = -4.5 + i * 3.2, g = k.grp(x, back(k) + 0.3 + 0.0);
      k.box(1.5, 1.7, 0.06, 0x2b2f38, 0, 1.55, 0.0, g);
      k.box(1.35, 1.55, 0.05, 0xdff3ff, 0, 1.55, 0.04, g, false).material = new T.MeshStandardMaterial({ color: 0xdff3ff, metalness: 0.9, roughness: 0.08 });
      const c = k.grp(x, back(k) + 1.5, Math.PI, 0);
      k.cyl(0.3, 0.3, 0.1, 0x8e2de2, 0, 0.5, 0, c, 10);
      k.box(0.6, 0.5, 0.12, 0x8e2de2, 0, 1.0, 0.25, c, false);
      k.cyl(0.05, 0.05, 0.5, metal, 0, 0.25, 0, c, 6);
      k.solidAt(x, back(k) + 1.5, 0.8, 0.8);
    }
  },
  vault: (k) => {
    const g = k.grp(0, back(k) + 0.35);
    k.cyl(1.3, 1.3, 0.35, 0x8d9aa8, 0, 1.45, 0, g, 24).rotation.x = Math.PI / 2;
    k.cyl(0.9, 0.9, 0.4, 0xb8c4d0, 0, 1.45, 0.05, g, 24).rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) k.box(0.7, 0.07, 0.07, 0xd4af37, Math.cos((i / 6) * Math.PI) * 0.0, 1.45, 0.3, g, false).rotation.z = (i / 6) * Math.PI;
    k.ball(0.15, 0xd4af37, 0, 1.45, 0.34, g, 8);
    for (const sx of [-1, 1]) k.cyl(0.25, 0.25, 3.3, 0xefe8d8, sx * 5.4, 1.65, 3.2, k.g, 14);
  },
  guitars: (k) => {
    for (let i = 0; i < 4; i++) {
      const x = -4.8 + i * 1.5;
      const g = k.grp(x, back(k) + 0.25, 0, 1.5);
      k.ball(0.32, [0xc77c2e, 0xd62828, 0x2a9d8f, 0x3a86ff][i], 0, -0.3, 0.12, g, 10);
      k.ball(0.24, [0xc77c2e, 0xd62828, 0x2a9d8f, 0x3a86ff][i], 0, 0.1, 0.12, g, 10);
      k.box(0.08, 0.9, 0.05, 0x1a1a1a, 0, 0.7, 0.1, g, false);
    }
    const g = k.grp(4, 2.5);
    k.cyl(0.55, 0.55, 0.9, 0x1b1b1f, 0, 0.45, 0, g, 14);
    for (const dx of [-0.28, 0.28]) k.cyl(0.18, 0.18, 0.04, 0xcccccc, dx, 0.92, 0, g, 10);
    k.solidAt(4, 2.5, 1.1, 1.1);
  },
  teddy: (k) => {
    const g = k.grp(-4.6, 3.3);
    const fur = 0xa86b3c;
    k.ball(0.8, fur, 0, 0.8, 0, g, 12);
    k.ball(0.55, fur, 0, 1.85, 0, g, 12);
    for (const sx of [-0.4, 0.4]) { k.ball(0.18, fur, sx, 2.3, 0, g, 8); k.ball(0.07, 0x111111, sx * 0.5, 1.95, 0.5, g, 6); }
    k.ball(0.15, 0x222222, 0, 1.78, 0.53, g, 6);
    k.solidAt(-4.6, 3.3, 1.5, 1.5);
  },
  freezer: (k) => {
    const g = k.grp(-4.2, back(k) + 0.6);
    k.box(2.2, 1.0, 0.9, 0xe9f7fb, 0, 0.5, 0, g);
    const pane = new T.Mesh(new T.BoxGeometry(2.1, 0.12, 0.8), glass);
    pane.position.y = 1.06;
    g.add(pane);
    for (let i = 0; i < 6; i++) k.ball(0.17, [0xff70a6, 0xe9ff70, 0x8ecae6, 0xffd6e8, 0xb5651d, 0xffffff][i], -0.85 + i * 0.34, 0.98, (i % 2) * 0.2 - 0.1, g, 8);
    k.solidAt(-4.2, back(k) + 0.6, 2.2, 0.9);
  },
  bikes: (k) => {
    const cols = [0xe63946, 0x3a86ff, 0x2a9d8f, 0xffbe0b];
    for (let i = 0; i < 4; i++) {
      const x = i < 2 ? -4.6 + i * 1.7 : 2.9 + (i - 2) * 1.7, g = k.grp(x, 2.2, (Math.PI / 2) * (i % 2 ? 1 : -1));
      for (const wx of [-0.55, 0.55]) k.cyl(0.33, 0.33, 0.05, 0x222222, wx, 0.34, 0, g, 14).rotation.z = Math.PI / 2;
      k.box(1.1, 0.05, 0.05, cols[i], 0, 0.62, 0, g, false);
      k.box(0.05, 0.4, 0.05, cols[i], 0.3, 0.45, 0, g, false);
      k.box(0.35, 0.05, 0.1, 0x111111, -0.35, 0.82, 0, g, false);
      k.box(0.05, 0.05, 0.5, 0x222222, 0.5, 0.86, 0, g, false);
      k.solidAt(x, 2.2, 0.5, 1.4, 0);
    }
    const wall = k.grp(-3, back(k) + 0.3, 0, 2);
    k.cyl(0.4, 0.4, 0.06, 0x222222, 0, 0, 0.1, wall, 12).rotation.x = Math.PI / 2;
  },
  cages: (k) => {
    for (let i = 0; i < 4; i++) {
      const x = -4.6 + i * 3.0, g = k.grp(x, 2.4);
      k.box(1.3, 0.3, 0.9, 0x6b4226, 0, 0.3, 0, g);
      const cage = new T.Mesh(new T.BoxGeometry(1.3, 0.8, 0.9), glass);
      cage.position.y = 0.85;
      g.add(cage);
      k.ball(0.22, [0xf4a261, 0xeeeeee, 0x8d6e63, 0xffd166][i], 0, 0.88, 0, g, 8);
      k.ball(0.12, [0xf4a261, 0xeeeeee, 0x8d6e63, 0xffd166][i], 0.15, 1.08, 0.1, g, 6);
      k.solidAt(x, 2.4, 1.3, 0.9);
    }
  },
  cases: (k) => {
    for (const sx of [-4.2, 4.2]) {
      const g = k.grp(sx, 2.0);
      k.box(2.2, 0.9, 0.9, 0x14304a, 0, 0.45, 0, g);
      const pane = new T.Mesh(new T.BoxGeometry(2.1, 0.4, 0.8), glass);
      pane.position.y = 1.1;
      g.add(pane);
      for (let i = 0; i < 6; i++) k.ball(0.09, STOCKS['gems'].colors[i % 5], -0.85 + i * 0.34, 0.96, 0, g, 6);
      k.solidAt(sx, 2.0, 2.2, 0.9);
    }
  },
  fishtank: (k) => {
    const g = k.grp(-4.5, 3.0);
    k.box(2.4, 0.8, 0.9, 0x1d4e89, 0, 0.4, 0, g);
    const tank = new T.Mesh(new T.BoxGeometry(2.3, 1.1, 0.8), new T.MeshStandardMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.35, roughness: 0.05 }));
    tank.position.y = 1.35;
    g.add(tank);
    for (let i = 0; i < 5; i++) k.box(0.22, 0.1, 0.06, [0xf4a261, 0xe76f51, 0xffd166, 0x90be6d, 0xf8f9fa][i], -0.8 + i * 0.4, 1.0 + (i % 3) * 0.3, (i % 2) * 0.2 - 0.1, g, false);
    k.solidAt(-4.5, 3.0, 2.4, 0.9);
  },
  conveyor: (k) => {
    const g = k.grp(0, 2.3);
    k.box(8.0, 0.7, 0.9, 0x2b2b2b, 0, 0.35, 0, g);
    k.box(7.8, 0.05, 0.6, 0x55575c, 0, 0.74, 0, g, false);
    for (let i = 0; i < 8; i++) {
      k.cyl(0.2, 0.2, 0.06, [0xffffff, 0xe63946, 0xffd23f, 0x2a9d8f][i % 4], -3.4 + i * 0.97, 0.8, 0, g, 10);
      k.ball(0.1, i % 2 ? 0xf4a261 : 0xfff1c1, -3.4 + i * 0.97, 0.9, 0, g, 6);
    }
    k.solidAt(0, 2.3, 8, 0.9, 0, 1);
  },
  griddle: (k) => {
    const g = k.grp(0, back(k) + 0.6);
    k.box(2.0, 0.9, 0.7, 0x3a2a20, 0, 0.45, 0, g);
    k.cyl(0.4, 0.4, 0.05, 0x15171a, -0.5, 0.95, 0, g, 16);
    k.cyl(0.4, 0.4, 0.05, 0x15171a, 0.5, 0.95, 0, g, 16);
    k.solidAt(0, back(k) + 0.6, 2, 0.7);
  },
  machines: (k) => {
    for (let i = 0; i < 6; i++) {
      const x = -5.2 + i * 1.5, g = k.grp(x, back(k) + 0.55);
      k.box(1.1, 1.2, 0.8, 0xf1f3f5, 0, 0.6, 0, g);
      k.cyl(0.38, 0.38, 0.06, 0x333a40, 0, 0.62, 0.4, g, 16).rotation.x = Math.PI / 2;
      k.cyl(0.3, 0.3, 0.07, 0x4cc9f0, 0, 0.62, 0.43, g, 16).rotation.x = Math.PI / 2;
      k.solidAt(x, back(k) + 0.55, 1.1, 0.8);
    }
    for (const sx of [-1, 1]) bistro(k, sx * 4.4, 2.6, 0, 0xffffff);
  },
  tattoo: (k) => {
    const g = k.grp(-3.8, 2.2, Math.PI / 6);
    k.box(0.8, 0.45, 1.8, 0x111111, 0, 0.45, 0, g);
    k.box(0.8, 0.9, 0.3, 0x111111, 0, 0.8, -0.8, g);
    k.cyl(0.05, 0.05, 1.4, metal, 0.7, 1.3, 0.2, g, 6);
    k.solidAt(-3.8, 2.2, 1.2, 2);
    for (let i = 0; i < 6; i++) k.box(0.7, 0.9, 0.04, [0xe63946, 0x4cc9f0, 0xffbe0b][i % 3], -5 + i * 2, 2.1, back(k) + 0.1, k.g, false);
  },
  arcades: (k) => {
    // trois bornes contre chaque mur latéral, face à la salle : l'allée centrale reste libre
    for (let i = 0; i < 6; i++) {
      const left = i < 3, x = left ? -6.3 : 6.3, z = 0.2 + (i % 3) * 1.7;
      const g = k.grp(x, z, left ? Math.PI / 2 : -Math.PI / 2);
      k.box(0.9, 1.9, 0.8, [0xd62828, 0x4361ee, 0x7209b7, 0x06d6a0][i % 4], 0, 0.95, 0, g);
      k.box(0.7, 0.55, 0.05, new T.MeshStandardMaterial({ color: 0x111111, emissive: [0xff5a7a, 0x57c7ff, 0xe9ff70][i % 3], emissiveIntensity: 0.9 }), 0, 1.45, 0.43, g, false);
      k.box(0.7, 0.1, 0.4, 0x222222, 0, 0.95, 0.5, g, false);
      k.solidAt(x, z, 0.9, 0.8, left ? Math.PI / 2 : -Math.PI / 2);
    }
  },
  clock: (k) => {
    const g = k.grp(-4.3, 3.0);
    k.box(0.7, 2.2, 0.5, 0x4a2c17, 0, 1.1, 0, g);
    k.cyl(0.25, 0.25, 0.04, 0xf4efe3, 0, 1.6, 0.27, g, 16).rotation.x = Math.PI / 2;
    k.box(0.04, 0.2, 0.02, 0x111111, 0, 1.66, 0.3, g, false);
    k.solidAt(-4.3, 3.0, 0.7, 0.5);
    for (let i = 0; i < 3; i++) {
      const t = k.grp(3.6 + (i % 2) * 0.5, 1.6 + i * 1.3);
      k.cyl(0.5, 0.5, 0.7, 0x6b4226, 0, 0.35, 0, t, 12);
      k.cyl(0.14, 0.2, 0.4, [0x4aa3a2, 0xc77c2e, 0x7b4fa6][i], 0, 0.9, 0, t, 8);
      k.solidAt(3.6 + (i % 2) * 0.5, 1.6 + i * 1.3, 1, 1);
    }
  },
  backdrop: (k) => {
    k.box(5, 3, 0.1, 0xcfe0ee, 0, 1.5, back(k) + 0.3, k.g, false);
    const g = k.grp(0, 1.4, Math.PI);
    k.cyl(0.05, 0.05, 1.5, 0x333333, 0, 0.75, 0, g, 6);
    k.box(0.5, 0.35, 0.4, 0x15171a, 0, 1.6, 0, g);
    k.cyl(0.14, 0.14, 0.2, 0x555a63, 0, 1.6, 0.3, g, 10).rotation.x = Math.PI / 2;
    k.solidAt(0, 1.4, 0.8, 0.8);
    for (const sx of [-2.8, 2.8]) { const l = k.grp(sx, 0.2); k.cyl(0.03, 0.03, 2.2, 0x333333, 0, 1.1, 0, l, 5); k.box(0.7, 0.5, 0.08, 0xfff7d6, 0, 2.2, 0, l, false).material = new T.MeshBasicMaterial({ color: 0xfff7d6 }); }
  },
  workbench: (k) => {
    const g = k.grp(0, back(k) + 0.55);
    k.box(3, 0.9, 0.9, 0x6b4226, 0, 0.45, 0, g);
    for (let i = 0; i < 5; i++) k.box(0.3, 0.18, 0.14, [0x6b4226, 0x111111, 0x8b0000][i % 3], -1.1 + i * 0.5, 1.0, 0.1, g, false);
    k.cyl(0.05, 0.05, 0.9, metal, 1.2, 1.35, 0.1, g, 6);
    k.solidAt(0, back(k) + 0.55, 3, 0.9);
  },
  grill: (k) => {
    const g = k.grp(0, back(k) + 0.6);
    k.box(3.2, 0.95, 0.8, 0xb8bec6, 0, 0.48, 0, g).material = metal;
    k.box(1.2, 0.08, 0.6, 0x15171a, -0.6, 0.98, 0, g, false);
    for (let i = 0; i < 3; i++) k.cyl(0.18, 0.18, 0.04, 0x7a3b1d, -0.9 + i * 0.4, 1.03, 0, g, 10);
    k.box(1.6, 0.5, 0.5, 0xd62828, 0.5, 1.4, -0.1, g);
    k.solidAt(0, back(k) + 0.6, 3.2, 0.8);
  },
};
