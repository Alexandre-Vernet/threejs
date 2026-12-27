import { NICKNAME_MAX, NICKNAME_MIN } from './constants';

/** Lettres (accents compris), chiffres, espace, tiret, tiret bas et point. */
const ALLOWED = /^[\p{L}\p{N} ._-]+$/u;

export type NicknameError = 'too-short' | 'too-long' | 'invalid-chars';

/** Nettoie un pseudo saisi : espaces superflus supprimés ou réduits. */
export function normalizeNickname(raw: string): string {
  return raw.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/** Renvoie `null` si le pseudo est valide, sinon la raison du refus. (Le filtre de mots interdits est côté serveur.) */
export function validateNickname(raw: string): NicknameError | null {
  const name = normalizeNickname(raw);
  if (name.length < NICKNAME_MIN) return 'too-short';
  if (name.length > NICKNAME_MAX) return 'too-long';
  if (!ALLOWED.test(name)) return 'invalid-chars';
  return null;
}

/** Clé de comparaison : deux pseudos qui ne diffèrent que par la casse ou les accents sont considérés identiques. */
export function nicknameKey(raw: string): string {
  return normalizeNickname(raw).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
