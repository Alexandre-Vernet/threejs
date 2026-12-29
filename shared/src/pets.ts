/**
 * Animaux de compagnie : adoptés à l'animalerie (il faut un logement), ils vivent dans la maison de leur maître et n'en
 * sortent jamais. Le serveur garde la liste (espèce + prénom) dans le profil ; le client dessine et anime chaque animal.
 */

export interface PetDef {
  id: string;
  name: string;
  icon: string;
  /** prix d'adoption (pièces) */
  price: number;
  /** phrase de présentation dans le menu de l'animalerie */
  blurb: string;
  /** prénoms possibles (le serveur en tire un au hasard à l'adoption) */
  names: readonly string[];
  /** vrai : se promène dans toute la pièce ; faux : vit dans un bocal posé dans un coin */
  roams: boolean;
}

export const PETS: readonly PetDef[] = [
  {
    id: 'hamster',
    name: 'Hamster',
    icon: '🐹',
    price: 8,
    blurb: 'Petit, curieux, il fait le tour de la pièce à toute vitesse.',
    names: ['Noisette', 'Cacahuète', 'Pépito', 'Biscotte', 'Praline'],
    roams: true,
  },
  {
    id: 'poissons',
    name: 'Poissons rouges',
    icon: '🐠',
    price: 10,
    blurb: 'Un bocal posé dans un coin de la maison, avec ses deux poissons.',
    names: ['Nemo & Dory', 'Bulle & Écaille', 'Goutte & Paillette', 'Flipper & Splash'],
    roams: false,
  },
  {
    id: 'tortue',
    name: 'Tortue',
    icon: '🐢',
    price: 14,
    blurb: 'Elle prend son temps. Beaucoup de temps.',
    names: ['Rapido', 'Léonard', 'Caillou', 'Galette', 'Mamie Tortue'],
    roams: true,
  },
  {
    id: 'lapin',
    name: 'Lapin',
    icon: '🐇',
    price: 18,
    blurb: 'Il saute partout et adore les caresses derrière les oreilles.',
    names: ['Pompon', 'Carotte', 'Neige', 'Caramel', 'Bambou'],
    roams: true,
  },
  {
    id: 'perroquet',
    name: 'Perroquet',
    icon: '🦜',
    price: 24,
    blurb: 'Coloré, bavard, il trottine d’un meuble à l’autre.',
    names: ['Coco', 'Jacquot', 'Arc-en-ciel', 'Mango', 'Capitaine'],
    roams: true,
  },
  {
    id: 'chat',
    name: 'Chat',
    icon: '🐈',
    price: 26,
    blurb: 'Il se promène à son rythme et ronronne quand on le caresse.',
    names: ['Minou', 'Mistigri', 'Filou', 'Câline', 'Moustache', 'Réglisse'],
    roams: true,
  },
  {
    id: 'chien',
    name: 'Chien',
    icon: '🐕',
    price: 30,
    blurb: 'Fidèle et joueur, il remue la queue dès qu’on l’approche.',
    names: ['Rex', 'Pistache', 'Choupette', 'Tango', 'Ulysse', 'Biscuit'],
    roams: true,
  },
];

/** Nombre maximal d'animaux par joueur. */
export const MAX_PETS = 4;

/** Un animal adopté : son espèce et son prénom. */
export interface PetInfo {
  kind: string;
  name: string;
}

const BY_ID = new Map(PETS.map((p) => [p.id, p]));
export const petDef = (id: string): PetDef | undefined => BY_ID.get(id);

/** Nettoie une liste d'animaux lue en base ou reçue : espèces connues, prénoms courts, au plus `MAX_PETS`. */
export function sanitizePets(raw: unknown): PetInfo[] {
  if (!Array.isArray(raw)) return [];
  const out: PetInfo[] = [];
  for (const p of raw) {
    if (typeof p !== 'object' || p === null) continue;
    const { kind, name } = p as Record<string, unknown>;
    if (typeof kind !== 'string' || !BY_ID.has(kind)) continue;
    if (typeof name !== 'string' || name.length === 0 || name.length > 40) continue;
    out.push({ kind, name });
    if (out.length >= MAX_PETS) break;
  }
  return out;
}
