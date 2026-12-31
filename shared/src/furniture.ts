import { WALL_SPANS } from './furniture-spans';
import type { ItemDef } from './items';

/**
 * Catalogue des meubles et de la décoration. Partagé par le client (modèles 3D, boutiques, éditeur) et le serveur
 * (achats, règles de placement). Les formes sont dessinées par `client/src/app/world/furniture-models.ts`.
 */

/**
 * Couche de pose : `object` (au sol, occupe sa case), `floor` (tapis, se pose sous les meubles), `wall` (rideaux,
 * tableaux : collés à un mur, au-dessus des meubles) et `ceiling` (lustres : suspendus, au-dessus de tout).
 * Deux éléments de couches différentes ne se gênent jamais.
 */
export type FurnitureLayer = 'object' | 'floor' | 'wall' | 'ceiling';

export type FurnitureGroup =
  | 'salon'
  | 'chambre'
  | 'cuisine'
  | 'bureau'
  | 'lumiere'
  | 'plantes'
  | 'tapis'
  | 'mur'
  | 'enfants'
  | 'deco'
  | 'cloisons';

/** Rayons des boutiques (onglets du menu d'achat et de la liste de décoration). */
export const FURNITURE_GROUPS: readonly { id: FurnitureGroup; label: string; icon: string }[] = [
  { id: 'salon', label: 'Salon', icon: '🛋️' },
  { id: 'chambre', label: 'Chambre', icon: '🛏️' },
  { id: 'cuisine', label: 'Cuisine & bain', icon: '🍳' },
  { id: 'bureau', label: 'Bureau', icon: '💻' },
  { id: 'lumiere', label: 'Lumières', icon: '💡' },
  { id: 'plantes', label: 'Plantes', icon: '🪴' },
  { id: 'tapis', label: 'Tapis', icon: '🟥' },
  { id: 'mur', label: 'Murs', icon: '🖼️' },
  { id: 'enfants', label: 'Enfants', icon: '🧸' },
  { id: 'deco', label: 'Déco', icon: '🏺' },
  { id: 'cloisons', label: 'Cloisons', icon: '🧱' },
];

/** Un meuble du catalogue. */
export interface FurnitureDef extends ItemDef {
  /** emprise au sol en cases (largeur × profondeur, avant rotation) */
  fw: number;
  fd: number;
  layer: FurnitureLayer;
  /** forme dessinée par le client */
  model: string;
  group: FurnitureGroup;
  /** commerce qui le vend */
  shop?: string;
  /** couleur principale et secondaire du modèle (la même forme sert à plusieurs articles) */
  tint?: number;
  tint2?: number;
  /**
   * Éléments muraux : hauteur du bas et du haut de l'objet (m) quand il est posé à sa hauteur d'origine. Sert à borner
   * la hauteur de pose choisie par le joueur (voir `wallHeightRange`). Vérifié contre le dessin par les tests navigateur.
   */
  span?: readonly [number, number];
}

interface Extra {
  layer?: FurnitureLayer;
  tint?: number;
  tint2?: number;
}

const f = (
  id: string,
  name: string,
  icon: string,
  fw: number,
  fd: number,
  model: string,
  price: number | undefined,
  group: FurnitureGroup,
  shop?: string,
  extra: Extra = {},
): FurnitureDef => {
  const layer = extra.layer ?? 'object';
  const span = layer === 'wall' ? WALL_SPANS[id] : undefined;
  return {
    id,
    name,
    icon,
    category: 'furniture',
    fw,
    fd,
    layer,
    model,
    group,
    ...(price !== undefined ? { price } : {}),
    ...(shop ? { shop } : {}),
    ...(extra.tint !== undefined ? { tint: extra.tint } : {}),
    ...(extra.tint2 !== undefined ? { tint2: extra.tint2 } : {}),
    ...(span ? { span } : {}),
  };
};

const A = 'antiques';
const H = 'hardware';
const FL = 'florist';
const B = 'books';
const Y = 'toys';
const rug: Extra = { layer: 'floor' };
const wall: Extra = { layer: 'wall' };
const ceiling: Extra = { layer: 'ceiling' };

/**
 * Meubles et décoration : tout s'achète, chez l'antiquaire, la quincaillerie, le fleuriste, la librairie, le magasin de
 * jouets et l'animalerie (il n'y a plus d'établi : rien ne se fabrique).
 */
export const FURNITURE: readonly FurnitureDef[] = [
  // ---------- salon ----------
  f('sofa', 'Canapé bleu', '🛋️', 3, 1, 'sofa', 14, 'salon', A, { tint: 0x3a6ea5 }),
  f('sofa_red', 'Canapé rouge', '🛋️', 3, 1, 'sofa', 14, 'salon', A, { tint: 0xb23a48 }),
  f('sofa_green', 'Canapé vert', '🛋️', 3, 1, 'sofa', 14, 'salon', A, { tint: 0x3f8a5a }),
  f('sofa_cream', 'Canapé crème', '🛋️', 3, 1, 'sofa', 16, 'salon', A, { tint: 0xe8dcc0 }),
  f('loveseat', 'Causeuse', '🛋️', 2, 1, 'sofa', 10, 'salon', A, { tint: 0xd18b47 }),
  f('armchair', 'Fauteuil rouge', '🪑', 1, 1, 'armchair', 8, 'salon', A, { tint: 0xa23b3b }),
  f('armchair_green', 'Fauteuil vert', '🪑', 1, 1, 'armchair', 8, 'salon', A, { tint: 0x3d7a4d }),
  f('armchair_club', 'Fauteuil club', '🪑', 1, 1, 'armchair', 12, 'salon', A, { tint: 0x6b4226 }),
  f('armchair_mustard', 'Fauteuil moutarde', '🪑', 1, 1, 'armchair', 9, 'salon', A, {
    tint: 0xd9a21b,
  }),
  f('armchair_pink', 'Fauteuil rose', '🪑', 1, 1, 'armchair', 9, 'salon', A, { tint: 0xd98ca6 }),
  f('armchair_grey', 'Fauteuil gris', '🪑', 1, 1, 'armchair', 8, 'salon', A, { tint: 0x7a828c }),
  f('egg_chair', 'Fauteuil œuf', '🥚', 1, 1, 'eggchair', 18, 'salon', A, { tint: 0xe8e0cc }),
  f('sofa_grey', 'Canapé gris', '🛋️', 3, 1, 'sofa', 14, 'salon', A, { tint: 0x7a828c }),
  f('sofa_mustard', 'Canapé moutarde', '🛋️', 3, 1, 'sofa', 15, 'salon', A, { tint: 0xd9a21b }),
  f('sofa_pink', 'Canapé velours rose', '🛋️', 3, 1, 'sofa', 18, 'salon', A, { tint: 0xd98ca6 }),
  f('sofa_teal', 'Canapé canard', '🛋️', 3, 1, 'sofa', 16, 'salon', A, { tint: 0x1f7a7a }),
  f('sofa_leather', 'Canapé en cuir', '🛋️', 3, 1, 'sofa', 22, 'salon', A, { tint: 0x6b3f26 }),
  f('loveseat_cream', 'Causeuse crème', '🛋️', 2, 1, 'sofa', 11, 'salon', A, { tint: 0xe8dcc0 }),
  f('loveseat_green', 'Causeuse verte', '🛋️', 2, 1, 'sofa', 10, 'salon', A, { tint: 0x4f8a5f }),
  f('sofa_corner', 'Canapé d’angle gris', '🛋️', 3, 2, 'sofacorner', 28, 'salon', A, {
    tint: 0x8a96a8,
  }),
  f('sofa_corner_cream', 'Canapé d’angle crème', '🛋️', 3, 2, 'sofacorner', 30, 'salon', A, {
    tint: 0xe3d6bd,
  }),
  f('chesterfield', 'Chesterfield rouge', '🛋️', 3, 1, 'chesterfield', 26, 'salon', A, {
    tint: 0x7b2d26,
  }),
  f('chesterfield_green', 'Chesterfield vert', '🛋️', 3, 1, 'chesterfield', 26, 'salon', A, {
    tint: 0x2f5a3f,
  }),
  f('daybed', 'Méridienne', '🛋️', 2, 1, 'daybed', 16, 'salon', A, { tint: 0xc9a0a0 }),
  f('rocking', 'Rocking-chair', '🪑', 1, 1, 'rocking', 9, 'salon', A),
  f('chair', 'Chaise en bois', '🪑', 1, 1, 'chair', 3, 'salon', A),
  f('stool', 'Tabouret', '🪑', 1, 1, 'stool', 2, 'salon', A),
  f('bench', 'Banc', '🪑', 2, 1, 'bench', 6, 'salon', A),
  f('pouf', 'Pouf', '🟠', 1, 1, 'pouf', 4, 'salon', A, { tint: 0xc9763d }),
  f('beanbag', 'Pouf poire', '🟣', 1, 1, 'beanbag', 6, 'salon', A, { tint: 0x7b5ea7 }),
  f('table', 'Table', '🟫', 2, 1, 'table', 6, 'salon', A),
  f('coffee_table', 'Table basse', '☕', 2, 1, 'coffeetable', 7, 'salon', A),
  f('side_table', 'Table d’appoint', '⚪', 1, 1, 'sidetable', 4, 'salon', A),
  f('console', 'Console d’entrée', '🗄️', 2, 1, 'cabinet', 8, 'salon', A, { tint: 0xb08968 }),
  f('sideboard', 'Buffet', '🗄️', 3, 1, 'sideboard', 14, 'salon', A),
  f('cabinet', 'Vitrine à vaisselle', '🏺', 2, 1, 'glasscabinet', 16, 'salon', A),
  f('fireplace', 'Cheminée', '🔥', 2, 1, 'fireplace', 22, 'salon', A),
  f('woodstove', 'Poêle à bois', '🔥', 1, 1, 'woodstove', 20, 'salon', A),
  f('piano', 'Piano droit', '🎹', 2, 1, 'piano', 40, 'salon', A),
  f('gramophone', 'Gramophone', '📻', 1, 1, 'gramophone', 12, 'salon', A),
  f('clock_standing', 'Horloge comtoise', '🕰️', 1, 1, 'grandfather', 18, 'salon', A),
  f('coat_rack', 'Porte-manteau', '🧥', 1, 1, 'coatrack', 4, 'salon', A),
  f('tv', 'Télévision', '📺', 2, 1, 'tv', 15, 'salon', H),
  f('tv_big', 'Home cinéma', '📺', 3, 1, 'tvbig', 32, 'salon', H),

  // ---------- chambre ----------
  f('bed', 'Lit rouge', '🛏️', 2, 3, 'bed', 12, 'chambre', A, { tint: 0xc0504d }),
  f('bed_blue', 'Lit bleu', '🛏️', 2, 3, 'bed', 12, 'chambre', A, { tint: 0x4a82c0 }),
  f('bed_double', 'Grand lit', '🛏️', 3, 3, 'bed', 22, 'chambre', A, { tint: 0x6b8f71 }),
  f('bed_bunk', 'Lits superposés', '🛏️', 2, 3, 'bunk', 18, 'chambre', A),
  f('crib', 'Berceau', '🍼', 1, 2, 'crib', 10, 'chambre', A),
  f('nightstand', 'Table de chevet', '🗄️', 1, 1, 'nightstand', 4, 'chambre', A),
  f('wardrobe', 'Armoire', '🚪', 2, 1, 'wardrobe', 10, 'chambre', A),
  f('wardrobe_big', 'Grande armoire', '🚪', 3, 1, 'wardrobe', 16, 'chambre', A, { tint: 0xd8c3a5 }),
  f('dresser', 'Commode', '🗄️', 2, 1, 'dresser', 9, 'chambre', A),
  f('vanity', 'Coiffeuse', '💄', 2, 1, 'vanity', 12, 'chambre', A),
  f('hamper', 'Panier à linge', '🧺', 1, 1, 'hamper', 3, 'chambre', A),
  f('chest', 'Coffre en bois', '📦', 1, 1, 'chest', 6, 'chambre', A),
  f('mirror_standing', 'Miroir sur pied', '🪞', 1, 1, 'standmirror', 9, 'chambre', A),

  // ---------- cuisine et salle de bain ----------
  f('dining_table', 'Table à manger', '🍽️', 3, 2, 'diningtable', 14, 'cuisine', A),
  f('fridge', 'Réfrigérateur', '🧊', 1, 1, 'fridge', 18, 'cuisine', H),
  f('oven', 'Cuisinière', '🍳', 1, 1, 'oven', 16, 'cuisine', H),
  f('kitchen_sink', 'Évier', '🚰', 2, 1, 'kitchensink', 14, 'cuisine', H),
  f('counter', 'Plan de travail', '🍴', 2, 1, 'counter', 8, 'cuisine', H),
  f('island', 'Îlot de cuisine', '🍴', 2, 1, 'island', 16, 'cuisine', H),
  f('washer', 'Lave-linge', '🧺', 1, 1, 'washer', 16, 'cuisine', H),
  f('bathtub', 'Baignoire', '🛁', 2, 1, 'bathtub', 20, 'cuisine', H),
  f('washbasin', 'Lavabo', '🚰', 1, 1, 'washbasin', 8, 'cuisine', H),
  f('toilet', 'Toilettes', '🚽', 1, 1, 'toilet', 8, 'cuisine', H),

  // ---------- bureau ----------
  f('desk', 'Bureau', '🗄️', 2, 1, 'desk', 12, 'bureau', B),
  f('desk_pc', 'Poste informatique', '🖥️', 2, 1, 'deskpc', 30, 'bureau', H),
  f('computer', 'Ordinateur', '🖥️', 1, 1, 'computer', 22, 'bureau', H),
  f('printer', 'Imprimante', '🖨️', 1, 1, 'printer', 10, 'bureau', H),
  f('office_chair', 'Chaise de bureau', '🪑', 1, 1, 'officechair', 7, 'bureau', B),
  f('filing', 'Classeur', '🗄️', 1, 1, 'filing', 6, 'bureau', B),
  f('shelf', 'Bibliothèque', '📚', 2, 1, 'shelf', 8, 'bureau', B),
  f('bookcase_big', 'Grande bibliothèque', '📚', 3, 1, 'shelf', 14, 'bureau', B),
  f('bookstack', 'Piles de livres', '📚', 1, 1, 'bookstack', 3, 'bureau', B),
  f('globe', 'Globe terrestre', '🌍', 1, 1, 'globe', 8, 'bureau', B),
  f('telescope', 'Télescope', '🔭', 1, 1, 'telescope', 24, 'bureau', B),
  f('easel', 'Chevalet', '🎨', 1, 1, 'easel', 11, 'bureau', B),

  // ---------- lumières ----------
  f('lamp', 'Lampadaire', '💡', 1, 1, 'lamp', 5, 'lumiere', H),
  f('lamp_arc', 'Lampe arc', '💡', 1, 1, 'lamparc', 12, 'lumiere', H),
  f('lamp_table', 'Lampe de chevet', '💡', 1, 1, 'lamptable', 5, 'lumiere', H),
  f('lantern', 'Lanterne', '🏮', 1, 1, 'lantern', 5, 'lumiere', H),
  f('candelabra', 'Candélabre', '🕯️', 1, 1, 'candelabra', 9, 'lumiere', H),
  f('candle_tray', 'Plateau de bougies', '🕯️', 1, 1, 'candletray', 7, 'lumiere', H),
  f('candle_floor', 'Bougies de sol', '🕯️', 1, 1, 'floorcandles', 8, 'lumiere', H),
  f('candle_jars', 'Bougies en pots', '🕯️', 1, 1, 'candlejars', 5, 'lumiere', H),
  f('candle_pillar', 'Grande bougie colonne', '🕯️', 1, 1, 'pillarcandle', 6, 'lumiere', H),
  f('candle_sconce', 'Bougeoir mural', '🕯️', 1, 1, 'wallcandle', 6, 'lumiere', H, wall),
  f('candle_shelf', 'Étagère à bougies', '🕯️', 2, 1, 'candleshelf', 11, 'lumiere', H, wall),
  f(
    'candle_chandelier',
    'Lustre à bougies',
    '🕯️',
    1,
    1,
    'candlechandelier',
    16,
    'lumiere',
    H,
    ceiling,
  ),
  f('sconce_brass', 'Applique laiton', '💡', 1, 1, 'sconcebrass', 7, 'lumiere', H, wall),
  f('sconce_globe', 'Applique globe', '💡', 1, 1, 'sconceglobe', 7, 'lumiere', H, wall),
  f('wall_lantern', 'Lanterne murale', '🏮', 1, 1, 'walllantern', 8, 'lumiere', H, wall),
  f('reading_lamp', 'Liseuse murale', '💡', 1, 1, 'readinglamp', 9, 'lumiere', H, wall),
  f('moon_light', 'Lune lumineuse', '🌙', 1, 1, 'moonlight', 12, 'lumiere', H, wall),
  f('sun_lamp', 'Soleil lumineux', '☀️', 1, 1, 'sunlamp', 12, 'lumiere', H, wall),
  f('neon_moon', 'Néon lune', '🌙', 1, 1, 'neonshape', 13, 'lumiere', H, wall),
  f('neon_star', 'Néon étoile', '⭐', 1, 1, 'neonshape', 13, 'lumiere', H, wall),
  f('neon_bolt', 'Néon éclair', '⚡', 1, 1, 'neonshape', 13, 'lumiere', H, wall),
  f('neon_home', 'Néon maison', '🏠', 2, 1, 'neonshape', 15, 'lumiere', H, wall),
  f('chandelier', 'Lustre en cristal', '✨', 1, 1, 'chandelier', 18, 'lumiere', H, ceiling),
  f('chandelier_big', 'Grand lustre', '✨', 2, 2, 'chandelier', 30, 'lumiere', H, ceiling),
  f('pendant', 'Suspension', '💡', 1, 1, 'pendant', 8, 'lumiere', H, ceiling),
  f('paper_lantern', 'Lampion', '🏮', 1, 1, 'paperlantern', 6, 'lumiere', H, ceiling),
  f('ceiling_fan', 'Ventilateur de plafond', '🌀', 1, 1, 'fan', 12, 'lumiere', H, ceiling),
  f('disco', 'Boule à facettes', '🪩', 1, 1, 'disco', 18, 'lumiere', H, ceiling),
  f('sconce', 'Applique murale', '💡', 1, 1, 'sconce', 5, 'lumiere', H, wall),
  f('string_lights', 'Guirlande lumineuse', '✨', 3, 1, 'stringlights', 8, 'lumiere', H, wall),
  f('neon', 'Enseigne néon', '💖', 2, 1, 'neon', 14, 'lumiere', H, wall),

  // ---------- plantes ----------
  f('plant', 'Plante verte', '🪴', 1, 1, 'plant', 4, 'plantes', FL),
  f('cactus', 'Cactus', '🌵', 1, 1, 'cactus', 3, 'plantes', FL),
  f('monstera', 'Monstera', '🌿', 1, 1, 'monstera', 6, 'plantes', FL),
  f('fern', 'Fougère', '🌿', 1, 1, 'fern', 4, 'plantes', FL),
  f('bonsai', 'Bonsaï', '🌳', 1, 1, 'bonsai', 12, 'plantes', FL),
  f('palm', 'Palmier d’intérieur', '🌴', 1, 1, 'palm', 9, 'plantes', FL),
  f('ficus', 'Ficus', '🌳', 1, 1, 'ficus', 8, 'plantes', FL),
  f('tulips', 'Pot de tulipes', '🌷', 1, 1, 'tulips', 4, 'plantes', FL),
  f('sunflowers', 'Pot de tournesols', '🌻', 1, 1, 'sunflowers', 5, 'plantes', FL),
  f('orchid', 'Orchidée', '🌸', 1, 1, 'orchid', 10, 'plantes', FL),
  f('bamboo', 'Bambou', '🎍', 1, 1, 'bamboo', 7, 'plantes', FL),
  f('lemon_tree', 'Citronnier', '🍋', 1, 1, 'lemontree', 13, 'plantes', FL),
  f('xmas_tree', 'Sapin décoré', '🎄', 1, 1, 'xmastree', 15, 'plantes', FL),
  f('big_vase', 'Grand vase', '🏺', 1, 1, 'bigvase', 8, 'plantes', FL),
  f('planter_box', 'Jardinière', '🪴', 2, 1, 'planterbox', 7, 'plantes', FL),
  f('rubber_plant', 'Caoutchouc', '🪴', 1, 1, 'rubberplant', 7, 'plantes', FL),
  f('snake_plant', 'Sansevière', '🪴', 1, 1, 'snakeplant', 5, 'plantes', FL),
  f('aloe', 'Aloe vera', '🪴', 1, 1, 'aloe', 4, 'plantes', FL),
  f('succulents', 'Pot de succulentes', '🪴', 1, 1, 'succulents', 4, 'plantes', FL),
  f('pampas', 'Herbe de la pampa', '🌾', 1, 1, 'pampas', 9, 'plantes', FL),
  f('olive_tree', 'Olivier en pot', '🫒', 1, 1, 'olive', 15, 'plantes', FL),
  f('fiddle_leaf', 'Figuier lyre', '🌳', 1, 1, 'fiddle', 12, 'plantes', FL),
  f('lavender', 'Lavande', '💜', 1, 1, 'lavender', 5, 'plantes', FL),
  f('topiary', 'Buis taillé', '🟢', 1, 1, 'topiary', 8, 'plantes', FL),
  f('hydrangea', 'Hortensia', '💠', 1, 1, 'hydrangea', 7, 'plantes', FL),
  f('rose_bush', 'Rosier en pot', '🌹', 1, 1, 'rosebush', 8, 'plantes', FL),
  f('plant_stand', 'Plante sur support', '🪴', 1, 1, 'plantstand', 9, 'plantes', FL),
  f('hanging_plant', 'Plante suspendue', '🪴', 1, 1, 'hangingplant', 6, 'plantes', FL, ceiling),
  f('hanging_ivy', 'Suspension de lierre', '🌿', 1, 1, 'hangingivy', 7, 'plantes', FL, ceiling),
  f(
    'hanging_trio',
    'Trio de plantes suspendues',
    '🪴',
    2,
    1,
    'hangingtrio',
    14,
    'plantes',
    FL,
    ceiling,
  ),
  f('wall_pots', 'Pots muraux', '🪴', 2, 1, 'wallpots', 8, 'plantes', FL, wall),
  f('wall_ivy', 'Lierre mural', '🌿', 2, 1, 'wallivy', 9, 'plantes', FL, wall),
  f('macrame', 'Plante en macramé', '🪴', 1, 1, 'macrame', 6, 'plantes', FL, wall),
  f('plant_shelf', 'Étagère à plantes', '🪴', 2, 1, 'plantshelf', 10, 'plantes', FL, wall),
  f('wall_garden', 'Mur végétal', '🌿', 2, 1, 'wallgarden', 16, 'plantes', FL, wall),

  // ---------- tapis ----------
  f('rug', 'Tapis rouge', '🟥', 3, 2, 'rug', 6, 'tapis', A, {
    ...rug,
    tint: 0xb23a48,
    tint2: 0xf4e4b8,
  }),
  f('rug_blue', 'Tapis bleu', '🟦', 3, 2, 'rug', 7, 'tapis', A, {
    ...rug,
    tint: 0x3a6ea5,
    tint2: 0xe8f0fa,
  }),
  f('rug_green', 'Tapis vert', '🟩', 3, 2, 'rug', 7, 'tapis', A, {
    ...rug,
    tint: 0x3f8a5a,
    tint2: 0xf2ecd0,
  }),
  f('rug_striped', 'Tapis rayé', '🟨', 3, 2, 'rugstripe', 6, 'tapis', A, {
    ...rug,
    tint: 0xe9a23b,
    tint2: 0xfff3d6,
  }),
  f('rug_round', 'Tapis rond', '🟠', 2, 2, 'ruground', 8, 'tapis', A, {
    ...rug,
    tint: 0xd1763d,
    tint2: 0xf7dcb8,
  }),
  f('rug_star', 'Tapis étoilé', '⭐', 2, 2, 'rugstar', 9, 'tapis', A, {
    ...rug,
    tint: 0x2c3e73,
    tint2: 0xffd23f,
  }),
  f('rug_checker', 'Tapis damier', '🏁', 2, 2, 'rugchecker', 7, 'tapis', A, {
    ...rug,
    tint: 0x222831,
    tint2: 0xeeeeee,
  }),
  f('rug_big', 'Grand tapis persan', '🟫', 4, 3, 'rug', 16, 'tapis', A, {
    ...rug,
    tint: 0x7a2d3a,
    tint2: 0xe2c275,
  }),
  f('rug_runner', 'Tapis de couloir', '🟥', 1, 3, 'rug', 5, 'tapis', A, {
    ...rug,
    tint: 0x8d3b4a,
    tint2: 0xf0d9a0,
  }),
  f('rug_fur', 'Peau de mouton', '⬜', 2, 2, 'rugfur', 12, 'tapis', A, rug),
  f('rug_burgundy', 'Tapis bordeaux', '🟥', 3, 2, 'rug', 6, 'tapis', A, {
    ...rug,
    tint: 0x6d1f2f,
    tint2: 0xe8d5b0,
  }),
  f('rug_navy', 'Tapis marine', '🟦', 3, 2, 'rug', 7, 'tapis', A, {
    ...rug,
    tint: 0x1f3a5f,
    tint2: 0xe8eef5,
  }),
  f('rug_sage', 'Tapis sauge', '🟩', 3, 2, 'rug', 7, 'tapis', A, {
    ...rug,
    tint: 0x7f9a7a,
    tint2: 0xf2efe0,
  }),
  f('rug_mustard', 'Tapis moutarde', '🟨', 3, 2, 'rug', 7, 'tapis', A, {
    ...rug,
    tint: 0xd9a21b,
    tint2: 0xfff3d6,
  }),
  f('rug_blush', 'Tapis rose poudré', '🩷', 3, 2, 'rug', 7, 'tapis', A, {
    ...rug,
    tint: 0xe3a6b5,
    tint2: 0xfdf1ee,
  }),
  f('rug_ivory_big', 'Grand tapis ivoire', '⬜', 4, 3, 'rug', 14, 'tapis', A, {
    ...rug,
    tint: 0xe8dcc0,
    tint2: 0xb08968,
  }),
  f('rug_xl', 'Tapis géant bleu nuit', '🟦', 5, 3, 'rug', 20, 'tapis', A, {
    ...rug,
    tint: 0x1b2a49,
    tint2: 0xc9a66b,
  }),
  f('rug_hall_green', 'Tapis de couloir vert', '🟩', 1, 3, 'rug', 5, 'tapis', A, {
    ...rug,
    tint: 0x3f6a4a,
    tint2: 0xf0e6c8,
  }),
  f('rug_hall_blue', 'Long tapis de couloir', '🟦', 1, 4, 'rug', 6, 'tapis', A, {
    ...rug,
    tint: 0x2f5d8a,
    tint2: 0xf2e9d0,
  }),
  f('rug_stripe_blue', 'Tapis rayé bleu', '🟦', 3, 2, 'rugstripe', 6, 'tapis', A, {
    ...rug,
    tint: 0x3a6ea5,
    tint2: 0xf2f5fa,
  }),
  f('rug_stripe_green', 'Tapis rayé vert', '🟩', 3, 2, 'rugstripe', 6, 'tapis', A, {
    ...rug,
    tint: 0x4f8a5f,
    tint2: 0xf6f1de,
  }),
  f('rug_round_blue', 'Tapis rond bleu', '🔵', 2, 2, 'ruground', 8, 'tapis', A, {
    ...rug,
    tint: 0x3a6ea5,
    tint2: 0xe8f0fa,
  }),
  f('rug_round_pink', 'Tapis rond rose', '🩷', 2, 2, 'ruground', 8, 'tapis', A, {
    ...rug,
    tint: 0xe58aa2,
    tint2: 0xfde9ee,
  }),
  f('rug_round_big', 'Grand tapis rond sauge', '🟢', 3, 3, 'ruground', 12, 'tapis', A, {
    ...rug,
    tint: 0x7f9a7a,
    tint2: 0xf2efe0,
  }),
  f('rug_checker_red', 'Tapis damier rouge', '🟥', 2, 2, 'rugchecker', 7, 'tapis', A, {
    ...rug,
    tint: 0x8c1c13,
    tint2: 0xf2e8d5,
  }),
  f('rug_berber', 'Tapis berbère', '🔶', 3, 2, 'rugdiamond', 9, 'tapis', A, {
    ...rug,
    tint: 0xf1e8d6,
    tint2: 0x4a3b2a,
  }),
  f('rug_berber_grey', 'Tapis berbère gris', '🔷', 3, 2, 'rugdiamond', 9, 'tapis', A, {
    ...rug,
    tint: 0xd9dde2,
    tint2: 0x3d4350,
  }),
  f('rug_heart', 'Tapis cœur', '❤️', 2, 2, 'rugheart', 8, 'tapis', A, { ...rug, tint: 0xe63950 }),
  f('rug_flower', 'Tapis fleur', '🌸', 2, 2, 'rugflower', 8, 'tapis', A, {
    ...rug,
    tint: 0xff8fa3,
    tint2: 0xffd23f,
  }),
  f('rug_oval', 'Tapis ovale', '🥚', 3, 2, 'rugoval', 9, 'tapis', A, {
    ...rug,
    tint: 0x8d5a3b,
    tint2: 0xf0dcc0,
  }),
  f('rug_oval_blue', 'Tapis ovale bleu', '🥚', 3, 2, 'rugoval', 9, 'tapis', A, {
    ...rug,
    tint: 0x3a6ea5,
    tint2: 0xeaf1f8,
  }),
  f('rug_cow', 'Peau de vache', '🐄', 2, 2, 'rugcow', 12, 'tapis', A, rug),
  f('rug_cloud', 'Tapis nuage', '☁️', 2, 2, 'rugcloud', 9, 'tapis', Y, rug),
  f('rug_tartan', 'Tapis écossais', '🟥', 3, 2, 'rugtartan', 8, 'tapis', A, rug),
  f('rug_oriental', 'Tapis oriental', '🟫', 4, 3, 'rugoriental', 18, 'tapis', A, rug),
  f('rug_rainbow', 'Tapis arc-en-ciel', '🌈', 3, 2, 'rugrainbow', 9, 'tapis', Y, rug),
  f('rug_grass', 'Tapis pelouse', '🌱', 3, 2, 'ruggrass', 7, 'tapis', FL, rug),
  f('rug_yoga', 'Tapis de yoga', '🧘', 1, 2, 'rugyoga', 5, 'tapis', A, { ...rug, tint: 0x9b7fd1 }),
  f('rug_straw', 'Natte de paille', '🟫', 3, 2, 'rugstraw', 6, 'tapis', A, rug),
  f('rug_welcome', 'Paillasson « Welcome »', '🏠', 1, 1, 'rugwelcome', 3, 'tapis', A, rug),
  f('rug_mat', 'Paillasson', '🟫', 1, 1, 'rugmat', 2, 'tapis', A, rug),

  // ---------- murs (rideaux, tableaux, miroirs…) : se posent contre un mur ----------
  f('curtain_red', 'Rideaux rouges', '🟥', 2, 1, 'curtain', 6, 'mur', A, {
    ...wall,
    tint: 0xb23a48,
  }),
  f('curtain_blue', 'Rideaux bleus', '🟦', 2, 1, 'curtain', 6, 'mur', A, {
    ...wall,
    tint: 0x3a6ea5,
  }),
  f('curtain_green', 'Rideaux verts', '🟩', 2, 1, 'curtain', 6, 'mur', A, {
    ...wall,
    tint: 0x3f8a5a,
  }),
  f('curtain_yellow', 'Rideaux jaunes', '🟨', 2, 1, 'curtain', 6, 'mur', A, {
    ...wall,
    tint: 0xe9b93b,
  }),
  f('curtain_cream', 'Rideaux crème', '⬜', 2, 1, 'curtain', 6, 'mur', A, {
    ...wall,
    tint: 0xeadfc5,
  }),
  f('curtain_sheer', 'Voilage', '⬜', 2, 1, 'sheer', 5, 'mur', A, wall),
  f('painting_landscape', 'Tableau : paysage', '🖼️', 2, 1, 'painting', 8, 'mur', A, wall),
  f('painting_sea', 'Tableau : marine', '🌊', 2, 1, 'painting', 9, 'mur', A, wall),
  f('painting_portrait', 'Tableau : portrait', '🖼️', 1, 1, 'painting', 7, 'mur', A, wall),
  f('painting_abstract', 'Tableau : abstrait', '🎨', 1, 1, 'painting', 9, 'mur', A, wall),
  f('painting_flowers', 'Tableau : fleurs', '💐', 1, 1, 'painting', 7, 'mur', A, wall),
  f('photo_frames', 'Cadres photo', '🖼️', 2, 1, 'photoframes', 6, 'mur', A, wall),
  f('mirror_wall', 'Miroir mural', '🪞', 1, 1, 'wallmirror', 10, 'mur', A, wall),
  f('mirror_round', 'Miroir rond', '🪞', 1, 1, 'roundmirror', 11, 'mur', A, wall),
  f('clock_wall', 'Horloge murale', '🕰️', 1, 1, 'wallclock', 8, 'mur', A, wall),
  f('tapestry', 'Tapisserie', '🧶', 2, 1, 'tapestry', 14, 'mur', A, wall),
  f('shelf_wall', 'Étagère murale', '📚', 2, 1, 'wallshelf', 6, 'mur', A, wall),
  f('pennants', 'Guirlande de fanions', '🎏', 3, 1, 'pennants', 5, 'mur', A, wall),
  f('antlers', 'Trophée de cerf', '🦌', 1, 1, 'antlers', 15, 'mur', A, wall),
  f('poster', 'Affiche', '🎬', 1, 1, 'poster', 4, 'mur', B, wall),
  f('map', 'Carte du monde', '🗺️', 2, 1, 'worldmap', 7, 'mur', B, wall),
  f('whiteboard', 'Tableau blanc', '📝', 2, 1, 'whiteboard', 10, 'mur', B, wall),
  // tableaux
  f('painting_mountain', 'Tableau : montagne', '🏔️', 2, 1, 'painting', 9, 'mur', A, wall),
  f('painting_sunset', 'Tableau : coucher de soleil', '🌅', 2, 1, 'painting', 9, 'mur', A, wall),
  f('painting_city', 'Tableau : ville de nuit', '🌃', 2, 1, 'painting', 10, 'mur', A, wall),
  f('painting_village', 'Tableau : village', '🏘️', 2, 1, 'painting', 10, 'mur', A, wall),
  f('painting_cat', 'Tableau : chat', '🐱', 1, 1, 'painting', 7, 'mur', A, wall),
  f('painting_geometric', 'Tableau : géométrique', '🔷', 1, 1, 'painting', 8, 'mur', A, wall),
  f('painting_moon', 'Tableau : pleine lune', '🌕', 1, 1, 'painting', 8, 'mur', A, wall),
  f('painting_botanical', 'Planche botanique', '🍃', 1, 1, 'painting', 7, 'mur', A, wall),
  f('painting_boat', 'Tableau : voilier', '⛵', 1, 1, 'painting', 8, 'mur', A, wall),
  // cadres
  f('frame_gold', 'Cadre doré', '🖼️', 1, 1, 'frame', 6, 'mur', A, { ...wall, tint: 0xd4af37 }),
  f('frame_black', 'Cadre noir', '🖼️', 1, 1, 'frame', 5, 'mur', A, { ...wall, tint: 0x20242b }),
  f('frame_white', 'Cadre blanc', '🖼️', 1, 1, 'frame', 5, 'mur', A, { ...wall, tint: 0xf4f1ea }),
  f('frame_oval', 'Cadre ovale', '🖼️', 1, 1, 'ovalframe', 7, 'mur', A, wall),
  f('frame_gallery', 'Mur de cadres', '🖼️', 3, 1, 'gallery', 16, 'mur', A, wall),
  f('frame_triptych', 'Triptyque', '🖼️', 3, 1, 'triptych', 14, 'mur', A, wall),
  f('frame_family', 'Portraits de famille', '👨‍👩‍👧', 2, 1, 'familyframes', 9, 'mur', A, wall),
  f('polaroids', 'Photos polaroid', '📷', 2, 1, 'polaroids', 6, 'mur', A, wall),
  f('frame_ledge', 'Tablette à cadres', '🖼️', 2, 1, 'frameledge', 9, 'mur', A, wall),
  // miroirs, objets et étagères murales
  f('mirror_sun', 'Miroir soleil', '☀️', 1, 1, 'sunmirror', 13, 'mur', A, wall),
  f('mirror_arch', 'Miroir arche', '🪞', 1, 1, 'archmirror', 14, 'mur', A, wall),
  f('dreamcatcher', 'Attrape-rêves', '🕸️', 1, 1, 'dreamcatcher', 6, 'mur', A, wall),
  f('wall_plates', 'Assiettes décoratives', '🍽️', 2, 1, 'wallplates', 8, 'mur', A, wall),
  f('wall_baskets', 'Paniers muraux', '🧺', 2, 1, 'wallbaskets', 8, 'mur', A, wall),
  f('butterflies', 'Papillons muraux', '🦋', 2, 1, 'butterflies', 6, 'mur', A, wall),
  f('vinyls', 'Disques vinyles', '💿', 2, 1, 'vinyls', 7, 'mur', A, wall),
  f('wall_sculpture', 'Sculpture murale', '🌀', 1, 1, 'wallsculpture', 12, 'mur', A, wall),
  f('surfboard', 'Planche de surf', '🏄', 1, 1, 'surfboard', 11, 'mur', A, wall),
  f('float_shelves', 'Étagères flottantes', '📚', 2, 1, 'floatshelves', 9, 'mur', A, wall),

  // ---------- enfants ----------
  f('toy_chest', 'Coffre à jouets', '🧸', 1, 1, 'toychest', 7, 'enfants', Y),
  f('rocking_horse', 'Cheval à bascule', '🐴', 1, 1, 'rockinghorse', 12, 'enfants', Y),
  f('teddy', 'Ours en peluche géant', '🧸', 1, 1, 'teddy', 6, 'enfants', Y),
  f('blocks', 'Cubes en bois', '🧱', 1, 1, 'blocks', 4, 'enfants', Y),
  f('dollhouse', 'Maison de poupée', '🏠', 2, 1, 'dollhouse', 16, 'enfants', Y),
  f('tent', 'Tipi', '⛺', 1, 1, 'tent', 14, 'enfants', Y),
  f('slide', 'Toboggan', '🛝', 2, 1, 'slide', 20, 'enfants', Y),
  f('train_set', 'Circuit de train', '🚂', 2, 2, 'trainset', 18, 'enfants', Y),

  // ---------- déco ----------
  f('deco_shelf', 'Étagère de déco', '🏺', 1, 1, 'decoshelf', 12, 'deco', A),
  f('deco_shelf_white', 'Étagère de déco blanche', '🏺', 1, 1, 'decoshelf', 12, 'deco', A, {
    tint: 0xf1ece0,
  }),
  f('cube_shelf', 'Étagère à cubes', '🔲', 2, 1, 'cubeshelf', 14, 'deco', A),
  f('ladder_shelf', 'Étagère échelle', '🪜', 1, 1, 'laddershelf', 10, 'deco', A),
  f('low_shelf', 'Meuble bas décoré', '🗄️', 3, 1, 'lowshelf', 16, 'deco', A),
  f('basket', 'Panier en osier', '🧺', 1, 1, 'basket', 4, 'deco', A),
  f('floor_cushions', 'Coussins de sol', '🟣', 1, 1, 'floorcushions', 6, 'deco', A),
  f('umbrella_stand', 'Porte-parapluies', '☂️', 1, 1, 'umbrellastand', 5, 'deco', A),
  f('log_basket', 'Panier à bûches', '🪵', 1, 1, 'logbasket', 6, 'deco', A),
  f('magazine_rack', 'Porte-revues', '📰', 1, 1, 'magazinerack', 5, 'deco', A),
  f('dog_bed', 'Panier pour chien', '🐕', 1, 1, 'dogbed', 7, 'deco', A),
  f('cat_tree', 'Arbre à chat', '🐈', 1, 1, 'cattree', 14, 'deco', A),
  f('floor_vase', 'Grand vase de sol', '🏺', 1, 1, 'floorvase', 10, 'deco', A),
  f('suitcases', 'Valises vintage', '🧳', 1, 1, 'suitcases', 9, 'deco', A),
  f('stump', 'Rondin décoratif', '🪵', 1, 1, 'stump', 4, 'deco', A),
  f('statue', 'Statue de marbre', '🗿', 1, 1, 'statue', 20, 'deco', A),
  f('armor', 'Armure de chevalier', '🛡️', 1, 1, 'armor', 28, 'deco', A),
  f('fountain_in', 'Fontaine d’intérieur', '⛲', 1, 1, 'fountain', 24, 'deco', A),
  f('guitar', 'Guitare sur pied', '🎸', 1, 1, 'guitar', 15, 'deco', A),
  f('barrel', 'Tonneau', '🛢️', 1, 1, 'barrel', 5, 'deco', A),
  f('crates', 'Caisses en bois', '📦', 1, 1, 'crates', 3, 'deco', A),
  f('trash', 'Corbeille', '🗑️', 1, 1, 'trash', 2, 'deco', H),

  // ---------- anciennement fabriqués à l'établi (supprimé) : désormais en vente ----------
  f('aquarium', 'Aquarium', '🐠', 2, 1, 'aquarium', 20, 'deco', 'pets'),
  f('lampe_lucioles', 'Lampe à lucioles', '🏮', 1, 1, 'firefly', 14, 'lumiere', H),
  f('vase', 'Vase fleuri', '🏺', 1, 1, 'vase', 6, 'plantes', FL),
  f('vitrine_fossile', 'Vitrine à fossiles', '🦴', 2, 1, 'fossilcase', 18, 'deco', A),
  // ---------- cloisons : séparer les pièces (chambre, salle de bain…), à la quincaillerie et chez l'antiquaire ----------
  f('wall_white', 'Cloison blanche', '🧱', 3, 1, 'partition', 10, 'cloisons', H, {
    tint: 0xf4f1ea,
  }),
  f('wall_white_s', 'Petite cloison blanche', '🧱', 2, 1, 'partition', 7, 'cloisons', H, {
    tint: 0xf4f1ea,
  }),
  f('wall_sage', 'Cloison vert sauge', '🧱', 3, 1, 'partition', 10, 'cloisons', H, {
    tint: 0x9bb59a,
  }),
  f('wall_terracotta', 'Cloison terracotta', '🧱', 3, 1, 'partition', 10, 'cloisons', H, {
    tint: 0xc9714f,
  }),
  f('wall_blue', 'Cloison bleu nuit', '🧱', 3, 1, 'partition', 10, 'cloisons', H, {
    tint: 0x2f4a6b,
  }),
  f('wall_panel', 'Cloison lambrissée', '🪵', 3, 1, 'panelwall', 12, 'cloisons', H, {
    tint: 0xb08050,
  }),
  f('wall_brick', 'Cloison en briques', '🧱', 3, 1, 'brickwall', 12, 'cloisons', H),
  f('wall_door', 'Cloison avec passage', '🚪', 3, 1, 'partitiondoor', 12, 'cloisons', H, {
    tint: 0xf4f1ea,
  }),
  f(
    'wall_door_sage',
    'Cloison sauge avec passage',
    '🚪',
    3,
    1,
    'partitiondoor',
    12,
    'cloisons',
    H,
    {
      tint: 0x9bb59a,
    },
  ),
  f('wall_frosted', 'Cloison en verre dépoli', '🚿', 3, 1, 'frostedwall', 14, 'cloisons', H),
  f(
    'wall_frosted_s',
    'Petite cloison en verre dépoli',
    '🚿',
    2,
    1,
    'frostedwall',
    10,
    'cloisons',
    H,
  ),
  f('screen_wood', 'Paravent en bois', '🪟', 2, 1, 'screen', 8, 'cloisons', A, { tint: 0x8a5a35 }),
  f('screen_shoji', 'Paravent japonais', '🏯', 3, 1, 'screen', 12, 'cloisons', A, {
    tint: 0x3a2a1e,
    tint2: 0xf3ead6,
  }),
  f('curtain_divider', 'Rideau de séparation', '🎭', 3, 1, 'curtaindivider', 8, 'cloisons', A, {
    tint: 0xe8dcc0,
  }),
  f('curtain_divider_red', 'Rideau de velours', '🎭', 3, 1, 'curtaindivider', 10, 'cloisons', A, {
    tint: 0x8e2a3a,
  }),
  f('claustra', 'Claustra en bois', '🎋', 3, 1, 'claustra', 11, 'cloisons', H),
  f('shelf_divider', 'Demi-mur étagère', '📚', 2, 1, 'shelfdivider', 10, 'cloisons', B),
];

/** Marge (m) gardée entre un objet mural et le sol ou le plafond. */
const WALL_MARGIN = 0.15;
/** Étendue verticale supposée d'un élément mural sans `span`. */
const DEFAULT_SPAN: readonly [number, number] = [1.2, 2.2];

/** Étendue verticale (bas, haut) d'un élément mural à sa hauteur d'origine, en mètres. */
export const wallSpan = (def: Pick<FurnitureDef, 'span'>): readonly [number, number] =>
  def.span ?? DEFAULT_SPAN;

/** mètres → décimètres, sans bruit d'arrondi flottant */
const dm = (m: number) => Math.round(m * 10_000) / 1_000;

/**
 * Décalages de hauteur permis (en dm, au dixième de mètre) d'un élément mural dans une pièce de hauteur `roomH` :
 * il reste entre le sol et le plafond, à `WALL_MARGIN` de chaque. `min ≤ 0 ≤ max` dans toutes les pièces du jeu.
 */
export function wallHeightRange(
  def: Pick<FurnitureDef, 'span'>,
  roomH: number,
): { min: number; max: number } {
  const [bottom, top] = wallSpan(def);
  return {
    min: Math.ceil(dm(WALL_MARGIN - bottom) - 1e-9),
    max: Math.floor(dm(roomH - WALL_MARGIN - top) + 1e-9),
  };
}

const BY_ID = new Map(FURNITURE.map((d) => [d.id, d]));
export const furnitureDef = (id: string): FurnitureDef | undefined => BY_ID.get(id);

/** Meubles vendus par un commerce, dans l'ordre du catalogue. */
export const furnitureSoldBy = (shop: string): FurnitureDef[] =>
  FURNITURE.filter((d) => d.shop === shop);

/** Rayons représentés dans une liste de meubles, dans l'ordre d'affichage. */
export const groupsOf = (defs: readonly FurnitureDef[]) =>
  FURNITURE_GROUPS.filter((g) => defs.some((d) => d.group === g.id));
