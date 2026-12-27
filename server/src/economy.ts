import {
  COIN_IDS,
  EARN_CAP_PER_HOUR,
  GOODS_PRICE,
  INVENTORY_SLOTS,
  SHOP_GOODS,
  addToInventory,
  earnRule,
  type WalletError,
} from '@rivecourt/shared';
import type { Profile } from './store';

/** Résultat d'une opération économique : le profil n'est modifié que si `ok` est vrai. */
export type EcoResult = { ok: true; item?: string } | { ok: false; error: WalletError };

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
  for (const [s, at] of Object.entries(p.claims)) if (now - at > 25 * HOUR_MS) delete p.claims[s];
  p.money += amount;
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

/** Achat de l'article d'un commerce : prix du catalogue, poches limitées. */
export function buy(p: Profile, shop: string): EcoResult {
  const item = SHOP_GOODS[shop];
  if (!item) return { ok: false, error: 'unknown' };
  if (p.money < GOODS_PRICE) return { ok: false, error: 'funds' };
  const inventory = addToInventory(p.inventory, item.id, 1, INVENTORY_SLOTS);
  if (!inventory) return { ok: false, error: 'full' };
  p.money -= GOODS_PRICE;
  p.inventory = inventory;
  return { ok: true, item: item.id };
}
