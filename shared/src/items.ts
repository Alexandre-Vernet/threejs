import { STACK_MAX } from './constants';

/** Un objet du jeu. Le catalogue vit dans `shared/` : le serveur s'y réfère pour valider prix et contenu des poches. */
export interface ItemDef {
  id: string;
  name: string;
  icon: string;
}

/** Une pile d'objets dans les poches. */
export interface ItemStack {
  id: string;
  qty: number;
}

/** Prix (en pièces) d'un article de commerce. */
export const GOODS_PRICE = 1;

/** Articles vendus par les commerces d'alimentation et de loisirs : identifiant du commerce → objet. */
export const SHOP_GOODS: Readonly<Record<string, ItemDef>> = {
  bakery: { id: 'baguette', name: 'Baguette', icon: '🥖' },
  cafe: { id: 'cafe', name: 'Café', icon: '☕' },
  florist: { id: 'bouquet', name: 'Bouquet de fleurs', icon: '💐' },
  grocery: { id: 'clementines', name: 'Clémentines', icon: '🍊' },
  pharmacy: { id: 'vitamines', name: 'Vitamines', icon: '💊' },
  books: { id: 'roman', name: 'Roman', icon: '📖' },
  post: { id: 'timbre', name: 'Timbre de Noël', icon: '✉️' },
  pizza: { id: 'pizza', name: 'Pizza margherita', icon: '🍕' },
  toys: { id: 'toupie', name: 'Toupie arc-en-ciel', icon: '🪀' },
  butcher: { id: 'terrine', name: 'Terrine', icon: '🥫' },
  cheese: { id: 'comte', name: 'Comté', icon: '🧀' },
  chocolate: { id: 'chocolat', name: 'Chocolat chaud', icon: '🍫' },
  icecream: { id: 'glace', name: 'Glace trois boules', icon: '🍨' },
  hardware: { id: 'scotch', name: 'Rouleau de scotch', icon: '📎' },
  fish: { id: 'truite', name: 'Truite', icon: '🐟' },
  sushi: { id: 'makis', name: 'Plateau de makis', icon: '🍣' },
  crepes: { id: 'crepe', name: 'Crêpe au sucre', icon: '🥞' },
  tea: { id: 'the', name: 'Thé et scone', icon: '🫖' },
  burger: { id: 'burger', name: 'Menu burger', icon: '🍔' },
};

const BY_ID = new Map<string, ItemDef>(Object.values(SHOP_GOODS).map((d) => [d.id, d]));

export function itemDef(id: string): ItemDef | undefined {
  return BY_ID.get(id);
}

/**
 * Ajoute `qty` objets dans des poches de `slots` emplacements (piles de `STACK_MAX` au plus).
 * Renvoie les nouvelles poches, ou `null` s'il n'y a pas assez de place (les poches d'origine ne changent pas).
 */
export function addToInventory(
  inventory: readonly ItemStack[],
  id: string,
  qty: number,
  slots: number,
): ItemStack[] | null {
  const next = inventory.map((s) => ({ ...s }));
  let left = qty;
  for (const stack of next) {
    if (stack.id !== id || left === 0) continue;
    const add = Math.min(left, STACK_MAX - stack.qty);
    stack.qty += add;
    left -= add;
  }
  while (left > 0) {
    if (next.length >= slots) return null;
    const add = Math.min(left, STACK_MAX);
    next.push({ id, qty: add });
    left -= add;
  }
  return next;
}

/** Nombre total d'un objet dans les poches. */
export function countItem(inventory: readonly ItemStack[], id: string): number {
  return inventory.reduce((n, s) => (s.id === id ? n + s.qty : n), 0);
}

/** Règles des récompenses réclamées par le client (anti-abus : pas de validation fine des quêtes avant la phase 3). */
export interface EarnRule {
  /** délai minimal (secondes) entre deux réclamations de la même source */
  cooldown: number;
  /** montant maximal par réclamation */
  max: number;
}

/** Règles par type de source (début de l'identifiant, avant « : »). */
export const EARN_RULES: Readonly<Record<string, EarnRule>> = {
  quest: { cooldown: 0, max: 20 },
  event: { cooldown: 0, max: 5 },
  race: { cooldown: 45, max: 12 },
  npc: { cooldown: 24 * 3600, max: 1 },
  wish: { cooldown: 0, max: 2 },
  stadium: { cooldown: 1800, max: 1 },
  well: { cooldown: 24 * 3600, max: 1 },
};

/** Total maximal de pièces gagnables par réclamation (toutes sources) sur une heure glissante. */
export const EARN_CAP_PER_HOUR = 120;

export function earnRule(source: string): EarnRule | undefined {
  return EARN_RULES[source.split(':')[0] ?? ''];
}
