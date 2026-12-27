import { AVATAR_COUNT, nicknameKey } from '@rivecourt/shared';

/** Profil du joueur, mémorisé dans le navigateur (il n'y a pas de compte : un jeton aléatoire fait office d'identité). */
export interface Profile {
  name: string;
  avatar: number;
  token: string;
}

const KEY = 'rivecourt.profile';
const MUTED_KEY = 'rivecourt.muted';

const randomToken = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('');

export function loadProfile(): Profile {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Profile> | null;
    const avatar = Number(raw?.avatar);
    return {
      name: typeof raw?.name === 'string' ? raw.name : '',
      avatar: Number.isInteger(avatar) && avatar >= 0 && avatar < AVATAR_COUNT ? avatar : Math.floor(Math.random() * AVATAR_COUNT),
      token: typeof raw?.token === 'string' && raw.token.length >= 8 ? raw.token : randomToken(),
    };
  } catch {
    return { name: '', avatar: Math.floor(Math.random() * AVATAR_COUNT), token: randomToken() };
  }
}

export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* stockage indisponible (navigation privée…) : le profil ne sera pas gardé */
  }
}

/** Joueurs masqués par l'utilisateur (comparés par pseudo normalisé, car les identifiants changent à chaque session). */
export function loadMuted(): Set<string> {
  try {
    const list = JSON.parse(localStorage.getItem(MUTED_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveMuted(muted: Set<string>) {
  try {
    localStorage.setItem(MUTED_KEY, JSON.stringify([...muted]));
  } catch {
    /* ignoré */
  }
}

export const muteKey = nicknameKey;
