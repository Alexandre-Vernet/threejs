import { MAX_PETS, petDef, type PetInfo } from '@rivecourt/shared';
import type { EcoResult } from './economy';
import type { Profile } from './store';

/**
 * Adoption d'un animal : il faut un logement, de la place (`MAX_PETS`) et assez de pièces. Le prix est celui du
 * catalogue ; le prénom est tiré par le serveur (`pick` ∈ [0, 1[).
 */
export function adopt(p: Profile, hasHome: boolean, kind: string, pick: number): EcoResult {
  const def = petDef(kind);
  if (!def) return { ok: false, error: 'unknown' };
  if (!hasHome) return { ok: false, error: 'no-home' };
  if (p.pets.length >= MAX_PETS) return { ok: false, error: 'pets-full' };
  if (p.money < def.price) return { ok: false, error: 'funds' };
  // un prénom pas encore porté par un de ses animaux, si possible
  const taken = new Set(p.pets.map((x) => x.name));
  const free = def.names.filter((n) => !taken.has(n));
  const names = free.length ? free : def.names;
  const name = names[Math.min(names.length - 1, Math.floor(pick * names.length))]!;
  const pet: PetInfo = { kind: def.id, name };
  p.money -= def.price;
  p.pets = [...p.pets, pet];
  return { ok: true, pet };
}
