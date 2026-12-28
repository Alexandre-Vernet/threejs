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
  | 'deco';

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
  /** commerce qui le vend (absent : fabriqué à l'établi) */
  shop?: string;
  /** couleur principale et secondaire du modèle (la même forme sert à plusieurs articles) */
  tint?: number;
  tint2?: number;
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
): FurnitureDef => ({
  id,
  name,
  icon,
  category: 'furniture',
  fw,
  fd,
  layer: extra.layer ?? 'object',
  model,
  group,
  ...(price !== undefined ? { price } : {}),
  ...(shop ? { shop } : {}),
  ...(extra.tint !== undefined ? { tint: extra.tint } : {}),
  ...(extra.tint2 !== undefined ? { tint2: extra.tint2 } : {}),
});

const A = 'antiques';
const H = 'hardware';
const FL = 'florist';
const B = 'books';
const Y = 'toys';
const rug: Extra = { layer: 'floor' };
const wall: Extra = { layer: 'wall' };
const ceiling: Extra = { layer: 'ceiling' };

/**
 * Meubles et décoration : achetés chez l'antiquaire, la quincaillerie, le fleuriste, la librairie et le magasin de
 * jouets, ou fabriqués à l'établi (sans prix ni commerce).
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
  f('hanging_plant', 'Plante suspendue', '🪴', 1, 1, 'hangingplant', 6, 'plantes', FL, ceiling),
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
  f('statue', 'Statue de marbre', '🗿', 1, 1, 'statue', 20, 'deco', A),
  f('armor', 'Armure de chevalier', '🛡️', 1, 1, 'armor', 28, 'deco', A),
  f('fountain_in', 'Fontaine d’intérieur', '⛲', 1, 1, 'fountain', 24, 'deco', A),
  f('guitar', 'Guitare sur pied', '🎸', 1, 1, 'guitar', 15, 'deco', A),
  f('barrel', 'Tonneau', '🛢️', 1, 1, 'barrel', 5, 'deco', A),
  f('crates', 'Caisses en bois', '📦', 1, 1, 'crates', 3, 'deco', A),
  f('trash', 'Corbeille', '🗑️', 1, 1, 'trash', 2, 'deco', H),

  // ---------- fabriqués à l'établi ----------
  f('aquarium', 'Aquarium', '🐠', 2, 1, 'aquarium', undefined, 'deco'),
  f('lampe_lucioles', 'Lampe à lucioles', '🏮', 1, 1, 'firefly', undefined, 'lumiere'),
  f('vase', 'Vase fleuri', '🏺', 1, 1, 'vase', undefined, 'plantes'),
  f('vitrine_fossile', 'Vitrine à fossiles', '🦴', 2, 1, 'fossilcase', undefined, 'deco'),
];

const BY_ID = new Map(FURNITURE.map((d) => [d.id, d]));
export const furnitureDef = (id: string): FurnitureDef | undefined => BY_ID.get(id);

/** Meubles vendus par un commerce, dans l'ordre du catalogue. */
export const furnitureSoldBy = (shop: string): FurnitureDef[] =>
  FURNITURE.filter((d) => d.shop === shop);

/** Rayons représentés dans une liste de meubles, dans l'ordre d'affichage. */
export const groupsOf = (defs: readonly FurnitureDef[]) =>
  FURNITURE_GROUPS.filter((g) => defs.some((d) => d.group === g.id));
