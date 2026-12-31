import {
  COIN_IDS,
  QUEST_REWARDS,
  QUEST_REWARDS_V1,
  STARTING_MONEY,
  EARN_CAP_PER_HOUR,
  INVENTORY_SLOTS,
  ITEMS,
  MUSEUM_ITEMS,
  RECIPES,
  countItem,
  museumReward,
  SHOP_BUYS,
  addToInventory,
  earnRule,
  removeFromInventory,
  resalePrice,
  sellPrice,
  shopGood,
  type PetInfo,
  type WalletError,
} from '@rivecourt/shared';
import type { Profile } from './store';

/** Résultat d'une opération économique : le profil n'est modifié que si `ok` est vrai. */
export type EcoResult =
  | {
      ok: true;
      item?: string;
      gained?: number;
      isNew?: boolean;
      broken?: boolean;
      tool?: string;
      pet?: PetInfo;
    }
  | { ok: false; error: WalletError };

const HOUR_MS = 3_600_000;
/** On ne garde ni ne vérifie plus de ce nombre de réclamations dans la fenêtre d'une heure. */
const MAX_EARNED_ENTRIES = 200;

/** Dépense : refusée si le solde est insuffisant (le solde ne devient jamais négatif). */
export function spend(p: Profile, amount: number): EcoResult {
  if (!Number.isInteger(amount) || amount <= 0 || p.money < amount)
    return { ok: false, error: 'funds' };
  p.money -= amount;
  return { ok: true };
}

/** Récompense réclamée par le client : types de source connus, montant, délai entre deux réclamations et plafond horaire. */
export function earn(p: Profile, source: string, amount: number, now: number): EcoResult {
  // quête : récompense fixée par la table du serveur, versée une seule fois
  if (source.startsWith('quest:')) {
    const id = source.slice('quest:'.length);
    return QUEST_REWARDS[id] === amount ? claimQuest(p, id) : { ok: false, error: 'unknown' };
  }
  const rule = earnRule(source);
  if (!rule || amount <= 0 || amount > rule.max) return { ok: false, error: 'unknown' };
  const last = p.claims[source];
  if (last !== undefined && now - last < rule.cooldown * 1000)
    return { ok: false, error: 'cooldown' };
  const recent = p.earned.filter(([at]) => now - at < HOUR_MS);
  if (
    recent.reduce((n, [, a]) => n + a, 0) + amount > EARN_CAP_PER_HOUR ||
    recent.length >= MAX_EARNED_ENTRIES
  )
    return { ok: false, error: 'limit' };
  recent.push([now, amount]);
  p.earned = recent;
  p.claims[source] = now;
  // on oublie les vieilles sources pour ne pas gonfler le profil
  for (const [s, at] of Object.entries(p.claims))
    if (!s.startsWith('v:') && now - at > 25 * HOUR_MS) delete p.claims[s];
  p.money += amount;
  return { ok: true };
}

/** Marque (dans `claims`, jamais oubliée) d'un profil passé à l'économie rééquilibrée. */
export const ECONOMY_MARK = 'v:eco2';

/**
 * Rééquilibrage de l'économie, une fois par profil : un nouveau profil part avec `STARTING_MONEY` pièces ; un ancien
 * reçoit le même cadeau plus la différence des récompenses des quêtes qu'il avait déjà terminées. Renvoie le bonus.
 */
export function upgradeEconomy(
  p: Profile,
  now: number,
  fresh = false,
  start = STARTING_MONEY,
): number {
  if (ECONOMY_MARK in p.claims) return 0;
  p.claims[ECONOMY_MARK] = now;
  let bonus = start;
  if (!fresh)
    for (const id of p.questsDone)
      bonus += Math.max(0, (QUEST_REWARDS[id] ?? 0) - (QUEST_REWARDS_V1[id] ?? 0));
  p.money += bonus;
  return bonus;
}

/** Récompense d'une quête terminée : montant de la table du serveur, une seule fois par profil. */
export function claimQuest(p: Profile, id: string): EcoResult {
  const reward = QUEST_REWARDS[id];
  if (reward === undefined) return { ok: false, error: 'unknown' };
  if (p.questsDone.includes(id)) return { ok: false, error: 'duplicate' };
  p.questsDone.push(id);
  p.money += reward;
  return { ok: true };
}

/** Pièce dorée du village : une seule fois par joueur et par pièce. Rapporte 1 pièce. */
export function collect(p: Profile, coin: number): EcoResult {
  if (!Number.isInteger(coin) || coin < 0 || coin >= COIN_IDS)
    return { ok: false, error: 'unknown' };
  if (p.collected.includes(coin)) return { ok: false, error: 'duplicate' };
  p.collected.push(coin);
  p.money += 1;
  return { ok: true };
}

/** Enregistre l'objet dans la collection ; renvoie vrai si c'est la première fois. */
export function discover(p: Profile, itemId: string): boolean {
  if (!ITEMS[itemId]?.collectible || p.collection.includes(itemId)) return false;
  p.collection.push(itemId);
  return true;
}

/** Achat de l'article d'un commerce : prix du catalogue, poches limitées. */
export function buy(p: Profile, shop: string, itemId?: string): EcoResult {
  const good = shopGood(shop, itemId);
  if (!good) return { ok: false, error: 'unknown' };
  if (p.money < good.price) return { ok: false, error: 'funds' };
  const inventory = addToInventory(p.inventory, good.item.id, 1, INVENTORY_SLOTS);
  if (!inventory) return { ok: false, error: 'full' };
  p.money -= good.price;
  p.inventory = inventory;
  return { ok: true, item: good.item.id };
}

/**
 * Vend `qty` objets des poches à leur prix d'achat (`resalePrice` : 100 %, un outil usé au prorata) ; refusé s'il
 * n'y en a pas assez. Les piles les plus petites partent d'abord (comme `removeFromInventory`).
 */
export function sellItem(p: Profile, itemId: string, qty: number, day: number): EcoResult {
  if (!ITEMS[itemId]) return { ok: false, error: 'unknown' };
  if (countItem(p.inventory, itemId) < qty) return { ok: false, error: 'nothing' };
  let left = qty;
  let gained = 0;
  const next = p.inventory.map((s) => ({ ...s }));
  for (const s of next.filter((x) => x.id === itemId).sort((a, b) => a.qty - b.qty)) {
    const take = Math.min(left, s.qty);
    gained += resalePrice(itemId, day, s.dur) * take;
    s.qty -= take;
    left -= take;
    if (left === 0) break;
  }
  p.inventory = next.filter((s) => s.qty > 0);
  p.money += gained;
  return { ok: true, gained };
}

/** Vend tout ce que le commerce rachète, au cours du jour `day`. */
export function sell(p: Profile, shop: string, day: number): EcoResult {
  const accepted = SHOP_BUYS[shop];
  if (!accepted) return { ok: false, error: 'unknown' };
  let gained = 0;
  const keep = p.inventory.filter((s) => {
    const d = ITEMS[s.id];
    if (!d?.sell || !accepted.includes(d.category)) return true;
    gained += sellPrice(s.id, day) * s.qty;
    return false;
  });
  if (keep.length === p.inventory.length) return { ok: false, error: 'nothing' };
  p.inventory = keep;
  p.money += gained;
  return { ok: true, gained };
}

/** Cueillette : l'emplacement doit être prêt et à portée (vérifiés par l'appelant) ; `r` est un tirage dans [0, 1). */

/** Indice de la canne utilisable dans les poches (durabilité restante), ou -1. */
export function findTool(p: Profile, id: string): number {
  return p.inventory.findIndex((s) => s.id === id && (s.dur ?? 0) > 0);
}

export const findRod = (p: Profile): number => findTool(p, 'rod');

/** Use un point de durabilité de la canne ; renvoie vrai si elle vient de se casser (elle disparaît des poches). */
export function wearTool(p: Profile, id: string): boolean {
  const i = findTool(p, id);
  if (i < 0) return false;
  const tool = p.inventory[i]!;
  tool.dur = (tool.dur ?? 1) - 1;
  if (tool.dur > 0) return false;
  p.inventory = p.inventory.filter((_, k) => k !== i);
  return true;
}

export const wearRod = (p: Profile): boolean => wearTool(p, 'rod');

/** Range une prise dans les poches (et la collection). Les poches pleines : la prise est perdue. */
export function keepCatch(p: Profile, item: string): EcoResult {
  const inventory = addToInventory(p.inventory, item, 1, INVENTORY_SLOTS);
  if (!inventory) return { ok: false, error: 'full' };
  p.inventory = inventory;
  return { ok: true, item, isNew: discover(p, item) };
}

/** Offre un spécimen au musée : l'objet quitte les poches (la vitrine doit être libre, vérifié par l'appelant) et rapporte une récompense. */
export function donate(p: Profile, itemId: string): EcoResult {
  if (!MUSEUM_ITEMS.some((d) => d.id === itemId)) return { ok: false, error: 'unknown' };
  const inventory = removeFromInventory(p.inventory, itemId, 1);
  if (!inventory || countItem(p.inventory, itemId) < 1) return { ok: false, error: 'nothing' };
  const gained = museumReward(itemId);
  p.inventory = inventory;
  p.money += gained;
  return { ok: true, gained };
}

/** Cuisine une recette : consomme les ingrédients, donne le plat. */
export function cook(p: Profile, recipeId: string): EcoResult {
  const recipe = RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, error: 'unknown' };
  let inventory = p.inventory;
  for (const [id, qty] of Object.entries(recipe.needs)) {
    const next = removeFromInventory(inventory, id, qty);
    if (!next) return { ok: false, error: 'nothing' };
    inventory = next;
  }
  const withDish = addToInventory(inventory, recipe.dish, 1, INVENTORY_SLOTS);
  if (!withDish) return { ok: false, error: 'full' };
  p.inventory = withDish;
  return { ok: true, item: recipe.dish, isNew: discover(p, recipe.dish) };
}
