/**
 * Filtre de mots interdits (français). Volontairement simple : le texte est normalisé (accents, majuscules,
 * « leet speak » comme 0 → o, 4 → a) avant la comparaison. Les mots longs et sans ambiguïté sont cherchés partout
 * dans le texte ; les mots courts ou qui se glissent dans des mots innocents (« salopette », « bordure »)
 * seulement comme mots entiers.
 */

/** Cherchés n'importe où dans le texte. */
const SUBSTRINGS = [
  'connard',
  'connasse',
  'encule',
  'putain',
  'pedophile',
  'merdique',
  'branleur',
  'trouduc',
  'degueulasse',
  'raclure',
  'hitler',
  'enfoire',
];

/** Cherchés comme mots entiers seulement (le pluriel en « s » est reconnu aussi). */
const WORDS = new Set([
  'pute',
  'nique',
  'niquer',
  'fdp',
  'ntm',
  'tg',
  'pd',
  'batard',
  'bouffon',
  'merde',
  'con',
  'conne',
  'debile',
  'cretin',
  'abruti',
  'salaud',
  'bite',
  'couille',
  'cul',
  'chier',
  'foutre',
  'pouffiasse',
  'salope',
  'ordure',
  'nazi',
  'ducon',
]);

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
  '€': 'e',
};

/** minuscules, sans accents, « leet » remplacé, séries de lettres identiques réduites à deux. */
export function normalize(text: string): string {
  const base = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[0-9@$!€]/g, (c) => LEET[c] ?? c);
  return base.replace(/(.)\1{2,}/g, '$1$1');
}

/** Garde les lettres seulement (« c.o.n » → « con »). */
const letters = (s: string) => s.replace(/[^a-z]/g, '');
/** Réduit toutes les lettres doubles (« saalope » → « salope ») : reconnaît aussi les mots étirés. */
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');

const SQUEEZED = SUBSTRINGS.map(squeeze);
const WORDS_SQUEEZED = new Set([...WORDS].map(squeeze));

function isBannedWord(raw: string): boolean {
  const sq = squeeze(letters(normalize(raw)));
  if (!sq) return false;
  if (WORDS_SQUEEZED.has(sq) || WORDS_SQUEEZED.has(sq.replace(/s$/, ''))) return true;
  return SQUEEZED.some((w) => sq.includes(w));
}

/** Vrai si le texte contient un mot interdit (utilisé pour refuser un pseudo). */
export function containsBannedWord(text: string): boolean {
  if (text.split(/\s+/).some(isBannedWord) || text.split(/[\s._-]+/).some(isBannedWord))
    return true;
  // mots collés ou coupés par des séparateurs : on cherche aussi dans le texte sans séparateurs
  const joined = squeeze(letters(normalize(text)));
  return SQUEEZED.some((w) => joined.includes(w));
}

/** Remplace chaque mot interdit par des étoiles (utilisé pour le chat). */
export function maskBannedWords(text: string): string {
  return text.replace(/\S+/g, (word) => {
    if (!isBannedWord(word)) return word;
    const trailing = /[^\p{L}\p{N}]+$/u.exec(word)?.[0] ?? '';
    return '*'.repeat(Math.min(word.length - trailing.length, 8)) + trailing;
  });
}
