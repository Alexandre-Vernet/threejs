import { INVENTORY_SLOTS, STACK_MAX } from './constants';
import { FURNITURE, furnitureSoldBy } from './furniture';

/** Familles d'objets : les commerces n'achètent que certaines familles, et le cours du marché varie par famille. */
export type ItemCategory =
  | 'good'
  | 'fish'
  | 'mushroom'
  | 'fruit'
  | 'flower'
  | 'dish'
  | 'insect'
  | 'fossil'
  | 'farm'
  | 'furniture'
  | 'tool'
  | 'junk';

/** Un objet du jeu. Le catalogue vit dans `shared/` : le serveur s'y réfère pour valider prix et contenu des poches. */
export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  category: ItemCategory;
  /** prix d'achat en boutique (pièces) ; absent : non vendu en boutique */
  price?: number;
  /** valeur de revente de base (pièces) ; 0 ou absent : ne se revend pas */
  sell?: number;
  /** points de durabilité (outils) : l'objet n'est jamais empilé */
  durability?: number;
  /** objet à collectionner (poisson, champignon…) : enregistré dans la collection à la première prise */
  collectible?: boolean;
}

/** Une pile d'objets dans les poches (`dur` : durabilité restante d'un outil). */
export interface ItemStack {
  id: string;
  qty: number;
  dur?: number;
}

/** Prix par défaut (en pièces) d'un article de commerce. */
export const GOODS_PRICE = 1;
export const ROD_DURABILITY = 20;

const def = (d: ItemDef): ItemDef => d;

/** Articles de commerce : tous coûtent `GOODS_PRICE` et ne se revendent pas (sauf mention contraire). */
const good = (id: string, name: string, icon: string): ItemDef =>
  def({ id, name, icon, category: 'good', price: GOODS_PRICE });

/** Objets ajoutés avec la ferme, les insectes et les fossiles. */
const EXTRA_ITEMS: ItemDef[] = [
  // outils
  def({
    id: 'net',
    name: 'Filet à papillons',
    icon: '🥅',
    category: 'tool',
    price: 3,
    durability: 15,
  }),
  def({ id: 'shovel', name: 'Pelle', icon: '⛏️', category: 'tool', price: 3, durability: 15 }),
  // insectes (selon l'heure et la météo)
  def({
    id: 'papillon',
    name: 'Papillon',
    icon: '🦋',
    category: 'insect',
    sell: 3,
    collectible: true,
  }),
  def({
    id: 'abeille',
    name: 'Abeille',
    icon: '🐝',
    category: 'insect',
    sell: 2,
    collectible: true,
  }),
  def({
    id: 'coccinelle',
    name: 'Coccinelle',
    icon: '🐞',
    category: 'insect',
    sell: 2,
    collectible: true,
  }),
  def({
    id: 'escargot',
    name: 'Escargot',
    icon: '🐌',
    category: 'insect',
    sell: 1,
    collectible: true,
  }),
  def({
    id: 'luciole',
    name: 'Luciole',
    icon: '🌟',
    category: 'insect',
    sell: 4,
    collectible: true,
  }),
  def({
    id: 'scarabee',
    name: 'Scarabée',
    icon: '🪲',
    category: 'insect',
    sell: 5,
    collectible: true,
  }),
  // fossiles (à déterrer à la pelle)
  def({
    id: 'ammonite',
    name: 'Ammonite',
    icon: '🐚',
    category: 'fossil',
    sell: 8,
    collectible: true,
  }),
  def({
    id: 'fougere_fossile',
    name: 'Fougère fossile',
    icon: '🍃',
    category: 'fossil',
    sell: 6,
    collectible: true,
  }),
  def({
    id: 'trilobite',
    name: 'Trilobite',
    icon: '🦂',
    category: 'fossil',
    sell: 7,
    collectible: true,
  }),
  def({
    id: 'dent_requin',
    name: 'Dent de requin',
    icon: '🦷',
    category: 'fossil',
    sell: 10,
    collectible: true,
  }),
  def({
    id: 'os_dino',
    name: 'Os de dinosaure',
    icon: '🦴',
    category: 'fossil',
    sell: 15,
    collectible: true,
  }),
  def({ id: 'caillou', name: 'Caillou', icon: '🪨', category: 'junk' }),
  // produits de la ferme
  def({ id: 'oeuf', name: 'Œuf', icon: '🥚', category: 'farm', sell: 2 }),
  def({ id: 'lait', name: 'Lait', icon: '🥛', category: 'farm', sell: 3 }),
  def({ id: 'chou', name: 'Chou', icon: '🥬', category: 'farm', sell: 2 }),
  def({ id: 'tournesol', name: 'Tournesol', icon: '🌻', category: 'farm', sell: 2 }),
  def({ id: 'ble', name: 'Gerbe de blé', icon: '🌾', category: 'farm', sell: 1 }),
  // plats de la ferme
  def({
    id: 'omelette',
    name: 'Omelette',
    icon: '🍳',
    category: 'dish',
    sell: 7,
    collectible: true,
  }),
  def({
    id: 'soupe_chou',
    name: 'Soupe au chou',
    icon: '🍲',
    category: 'dish',
    sell: 12,
    collectible: true,
  }),
  def({
    id: 'galette',
    name: 'Galette de blé',
    icon: '🫓',
    category: 'dish',
    sell: 9,
    collectible: true,
  }),
];

export const ITEMS: Readonly<Record<string, ItemDef>> = Object.fromEntries(
  [
    ...EXTRA_ITEMS,
    ...FURNITURE,
    // outils
    def({
      id: 'rod',
      name: 'Canne à pêche',
      icon: '🎣',
      category: 'tool',
      price: 4,
      durability: ROD_DURABILITY,
    }),
    // poissons de l'étang
    def({ id: 'gardon', name: 'Gardon', icon: '🐟', category: 'fish', sell: 1, collectible: true }),
    def({ id: 'carpe', name: 'Carpe', icon: '🐠', category: 'fish', sell: 3, collectible: true }),
    def({ id: 'perche', name: 'Perche', icon: '🐟', category: 'fish', sell: 2, collectible: true }),
    def({
      id: 'brochet',
      name: 'Brochet',
      icon: '🦈',
      category: 'fish',
      sell: 5,
      collectible: true,
    }),
    def({
      id: 'anguille',
      name: 'Anguille',
      icon: '🐍',
      category: 'fish',
      sell: 6,
      collectible: true,
    }),
    def({
      id: 'poisson_dore',
      name: 'Poisson doré',
      icon: '✨',
      category: 'fish',
      sell: 20,
      collectible: true,
    }),
    def({ id: 'botte', name: 'Vieille botte', icon: '🥾', category: 'junk' }),
    // cueillette
    def({ id: 'cepe', name: 'Cèpe', icon: '🍄', category: 'mushroom', sell: 3, collectible: true }),
    def({
      id: 'girolle',
      name: 'Girolle',
      icon: '🍄',
      category: 'mushroom',
      sell: 4,
      collectible: true,
    }),
    def({ id: 'pomme', name: 'Pomme', icon: '🍎', category: 'fruit', sell: 2, collectible: true }),
    def({
      id: 'cerise',
      name: 'Cerise',
      icon: '🍒',
      category: 'fruit',
      sell: 2,
      collectible: true,
    }),
    def({ id: 'mure', name: 'Mûre', icon: '🫐', category: 'fruit', sell: 1, collectible: true }),
    def({
      id: 'tulipe',
      name: 'Tulipe',
      icon: '🌷',
      category: 'flower',
      sell: 1,
      collectible: true,
    }),
    def({
      id: 'marguerite',
      name: 'Marguerite',
      icon: '🌼',
      category: 'flower',
      sell: 1,
      collectible: true,
    }),
    def({ id: 'rose', name: 'Rose', icon: '🌹', category: 'flower', sell: 2, collectible: true }),
    // plats cuisinés au feu de camp
    def({
      id: 'brochette',
      name: 'Brochette de champignons',
      icon: '🍢',
      category: 'dish',
      sell: 9,
      collectible: true,
    }),
    def({
      id: 'compote',
      name: 'Compote de pommes',
      icon: '🥣',
      category: 'dish',
      sell: 8,
      collectible: true,
    }),
    def({
      id: 'friture',
      name: 'Friture de gardons',
      icon: '🍤',
      category: 'dish',
      sell: 6,
      collectible: true,
    }),
    def({
      id: 'bouquet_sauvage',
      name: 'Bouquet sauvage',
      icon: '💐',
      category: 'dish',
      sell: 8,
      collectible: true,
    }),
    // articles de commerce
    good('baguette', 'Baguette', '🥖'),
    good('cafe', 'Café', '☕'),
    good('bouquet', 'Bouquet de fleurs', '💐'),
    good('clementines', 'Clémentines', '🍊'),
    good('vitamines', 'Vitamines', '💊'),
    good('roman', 'Roman', '📖'),
    good('timbre', 'Timbre de Noël', '✉️'),
    good('pizza', 'Pizza margherita', '🍕'),
    good('toupie', 'Toupie arc-en-ciel', '🪀'),
    good('terrine', 'Terrine', '🥫'),
    good('comte', 'Comté', '🧀'),
    good('chocolat', 'Chocolat chaud', '🍫'),
    good('glace', 'Glace trois boules', '🍨'),
    good('truite', 'Truite', '🐟'),
    good('makis', 'Plateau de makis', '🍣'),
    good('crepe', 'Crêpe au sucre', '🥞'),
    good('the', 'Thé et scone', '🫖'),
    good('burger', 'Menu burger', '🍔'),
  ].map((d) => [d.id, d]),
);

/** Article vendu par chaque commerce : identifiant du commerce → identifiant d'objet. */
export const SHOP_GOODS: Readonly<Record<string, string>> = {
  bakery: 'baguette',
  cafe: 'cafe',
  florist: 'bouquet',
  grocery: 'clementines',
  pharmacy: 'vitamines',
  books: 'roman',
  post: 'timbre',
  pizza: 'pizza',
  toys: 'toupie',
  butcher: 'terrine',
  cheese: 'comte',
  chocolate: 'chocolat',
  icecream: 'glace',
  hardware: 'rod',
  antiques: 'chair',
  fish: 'truite',
  sushi: 'makis',
  crepes: 'crepe',
  tea: 'the',
  burger: 'burger',
  // l'animalerie vend des animaux (adoptés dans un menu à part) et l'aquarium : voir `shopHasMenu`
  pets: 'aquarium',
};

/** Familles d'objets rachetées par chaque commerce (en plus de ce qu'il vend). */
export const SHOP_BUYS: Readonly<Record<string, readonly ItemCategory[]>> = {
  fish: ['fish'],
  sushi: ['fish'],
  grocery: ['fruit', 'mushroom', 'farm'],
  pets: ['insect'],
  antiques: ['fossil'],
  florist: ['flower'],
  tea: ['dish'],
  crepes: ['dish'],
};

export function itemDef(id: string): ItemDef | undefined {
  return ITEMS[id];
}

/** Article vendu par un commerce, avec son prix. */
/** Articles supplémentaires vendus par un commerce (la quincaillerie propose plusieurs outils). */
export const SHOP_EXTRA: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  ['hardware', 'florist', 'antiques', 'books', 'toys', 'pets'].map((shop) => [
    shop,
    [
      ...(shop === 'hardware' ? ['net', 'shovel'] : []),
      // le catalogue de meubles et de décoration : chaque commerce vend les siens (voir `FurnitureDef.shop`)
      ...furnitureSoldBy(shop)
        .map((d) => d.id)
        .filter((id) => id !== SHOP_GOODS[shop]),
    ],
  ]),
);

/** Identifiants de tous les articles vendus par un commerce (le premier est celui du comptoir). */
export function shopOffers(shop: string): string[] {
  const main = SHOP_GOODS[shop];
  return main ? [main, ...(SHOP_EXTRA[shop] ?? [])] : [];
}

/** Commerce dont le comptoir ouvre un menu d'articles (plusieurs articles, ou l'animalerie et ses animaux). */
export const shopHasMenu = (shop: string): boolean =>
  shop === 'pets' || shopOffers(shop).length > 1;

/** Article d'un commerce avec son prix ; `itemId` choisit parmi plusieurs articles (le premier par défaut). */
export function shopGood(
  shop: string,
  itemId?: string,
): { item: ItemDef; price: number } | undefined {
  const offers = shopOffers(shop);
  const id = itemId ?? offers[0];
  const item = id && offers.includes(id) ? ITEMS[id] : undefined;
  return item ? { item, price: item.price ?? GOODS_PRICE } : undefined;
}

/**
 * Ajoute `qty` objets dans des poches de `slots` emplacements (piles de `STACK_MAX` au plus ; un outil n'est jamais empilé).
 * Renvoie les nouvelles poches, ou `null` s'il n'y a pas assez de place (les poches d'origine ne changent pas).
 */
export function addToInventory(
  inventory: readonly ItemStack[],
  id: string,
  qty: number,
  slots: number = INVENTORY_SLOTS,
): ItemStack[] | null {
  const next = inventory.map((s) => ({ ...s }));
  const durability = ITEMS[id]?.durability;
  let left = qty;
  if (durability === undefined) {
    for (const stack of next) {
      if (stack.id !== id || left === 0 || stack.dur !== undefined) continue;
      const add = Math.min(left, STACK_MAX - stack.qty);
      stack.qty += add;
      left -= add;
    }
  }
  while (left > 0) {
    if (next.length >= slots) return null;
    if (durability !== undefined) {
      next.push({ id, qty: 1, dur: durability });
      left -= 1;
    } else {
      const add = Math.min(left, STACK_MAX);
      next.push({ id, qty: add });
      left -= add;
    }
  }
  return next;
}

/** Nombre total d'un objet dans les poches. */
export function countItem(inventory: readonly ItemStack[], id: string): number {
  return inventory.reduce((n, s) => (s.id === id ? n + s.qty : n), 0);
}

/** Retire `qty` objets des poches (en vidant les piles les plus petites d'abord) ; `null` s'il n'y en a pas assez. */
export function removeFromInventory(
  inventory: readonly ItemStack[],
  id: string,
  qty: number,
): ItemStack[] | null {
  if (countItem(inventory, id) < qty) return null;
  const next = inventory.map((s) => ({ ...s }));
  let left = qty;
  const stacks = next.filter((s) => s.id === id).sort((a, b) => a.qty - b.qty);
  for (const s of stacks) {
    const take = Math.min(left, s.qty);
    s.qty -= take;
    left -= take;
    if (left === 0) break;
  }
  return next.filter((s) => s.qty > 0);
}

/**
 * Garde-meuble : les meubles qui ne tiennent pas dans les poches (déménagement, maison libérée après une longue
 * absence, meuble rangé poches pleines). Sans limite de place : une pile par article.
 */
export function addToStorage(storage: readonly ItemStack[], id: string, qty = 1): ItemStack[] {
  const next = storage.map((s) => ({ ...s }));
  const stack = next.find((s) => s.id === id);
  if (stack) stack.qty += qty;
  else next.push({ id, qty });
  return next;
}

/** Retire un exemplaire du garde-meuble ; `null` s'il n'y en a pas. */
export function takeFromStorage(storage: readonly ItemStack[], id: string): ItemStack[] | null {
  const stack = storage.find((s) => s.id === id);
  if (!stack) return null;
  return storage
    .map((s) => (s === stack ? { ...s, qty: s.qty - 1 } : { ...s }))
    .filter((s) => s.qty > 0);
}

// ---------- marché ----------

/** Jour (UTC) : le cours des objets change chaque jour. */
export const dayIndex = (ms: number): number => Math.floor(ms / 86_400_000);

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};

const FACTORS = [0.7, 0.85, 1, 1, 1.15, 1.3, 1.5];

/** Cours du jour d'une famille d'objets (0,7 → 1,5 fois le prix de base) : identique pour tous les joueurs. */
export function marketFactor(category: ItemCategory, day: number): number {
  return FACTORS[hash(`${category}:${day}`) % FACTORS.length]!;
}

/** Prix de revente d'un objet un jour donné (au moins 1 pièce pour un objet qui se revend). */
export function sellPrice(id: string, day: number): number {
  const d = ITEMS[id];
  if (!d?.sell) return 0;
  return Math.max(1, Math.round(d.sell * marketFactor(d.category, day)));
}

/**
 * Prix de revente d'un objet depuis les poches (« Vendre ») : 100 % de son prix d'achat ; un outil usé vaut au prorata
 * de ce qu'il lui reste (`dur`) ; un objet qui ne s'achète pas (poisson, insecte…) vaut son cours du jour.
 */
export function resalePrice(id: string, day: number, dur?: number): number {
  const d = ITEMS[id];
  if (!d) return 0;
  if (d.price === undefined) return sellPrice(id, day);
  if (d.durability && dur !== undefined)
    return Math.round((d.price * Math.max(0, Math.min(dur, d.durability))) / d.durability);
  return d.price;
}

/** Total obtenu en vendant tout ce qu'accepte un commerce, et les piles concernées. */
export function sellable(
  inventory: readonly ItemStack[],
  shop: string,
): { stacks: ItemStack[]; total: number } {
  const accepted = SHOP_BUYS[shop];
  if (!accepted) return { stacks: [], total: 0 };
  return sellableIn(inventory, accepted, dayIndex(Date.now()));
}

export function sellableIn(
  inventory: readonly ItemStack[],
  categories: readonly ItemCategory[],
  day: number,
): { stacks: ItemStack[]; total: number } {
  const stacks = inventory.filter((s) => {
    const d = ITEMS[s.id];
    return d?.sell && categories.includes(d.category);
  });
  return { stacks, total: stacks.reduce((n, s) => n + sellPrice(s.id, day) * s.qty, 0) };
}

// ---------- récompenses réclamées par le client ----------

/** Règles des récompenses réclamées par le client (anti-abus : pas de validation fine des quêtes avant la phase 3). */
export interface EarnRule {
  /** délai minimal (secondes) entre deux réclamations de la même source */
  cooldown: number;
  /** montant maximal par réclamation */
  max: number;
}

/** Règles par type de source (début de l'identifiant, avant « : »). */
export const EARN_RULES: Readonly<Record<string, EarnRule>> = {
  event: { cooldown: 0, max: 6 },
  race: { cooldown: 45, max: 12 },
  npc: { cooldown: 24 * 3600, max: 1 },
  wish: { cooldown: 0, max: 2 },
  stadium: { cooldown: 1800, max: 1 },
  well: { cooldown: 24 * 3600, max: 1 },
};

/** Total maximal de pièces gagnables par réclamation (toutes sources) sur une heure glissante. */
export const EARN_CAP_PER_HOUR = 120;

/** Pièces d'un nouveau profil : de quoi meubler un peu sa maison dès l'arrivée (un canapé, une table, une lampe…). */
export const STARTING_MONEY = 25;

export function earnRule(source: string): EarnRule | undefined {
  return EARN_RULES[source.split(':')[0] ?? ''];
}

// ---------- musée ----------

/** Espèces et plats que le musée peut exposer (une vitrine chacun, partagée par tous les joueurs). */
export const MUSEUM_ITEMS: readonly ItemDef[] = Object.values(ITEMS).filter((d) => d.collectible);

/** Récompense (pièces) pour le premier joueur qui offre un spécimen au musée. */
export function museumReward(id: string): number {
  const sell = ITEMS[id]?.sell ?? 0;
  return Math.max(3, sell * 2);
}
