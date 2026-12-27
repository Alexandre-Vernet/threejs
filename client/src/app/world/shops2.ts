import * as T from 'three';
import { ShopDef } from './buildings';
import { box, cyl, mat, sphere } from './kit';

/** Achat proposé devant la porte d'une boutique (prix en pièces dorées ; 0 = gratuit). */
export interface Purchase {
  label: string;
  price: number;
  /** réplique du commerçant après l'achat */
  reply: string;
  /** effet sonore / visuel : 'melody' joue un petit air, 'sparkle' des paillettes, 'puff' un nuage */
  fx?: 'melody' | 'sparkle' | 'puff' | 'bell';
  notes?: number[];
}

export type NewShop = ShopDef & { buy: Purchase };

const W = 16, D = 11;
const FRONT = D / 2;
/** fenêtre de vitrine (repère local de la boutique) */
const WIN_L = -W / 2 + 1.4, WIN_R = WIN_L + W * 0.5;

const rack = (g: T.Group, colors: number[], y: number, size = 0.32) => {
  colors.forEach((c, i) => g.add(box(size, size * 1.6, size, mat(c), WIN_L + 0.6 + i * ((WIN_R - WIN_L - 1.2) / colors.length), y, FRONT - 0.9, false)));
};

/** Enseigne en drapeau perpendiculaire à la façade. */
const flagSign = (g: T.Group, color: number, shape: (s: T.Group) => void) => {
  const s = new T.Group();
  s.add(box(0.08, 0.08, 1.4, mat(0x2b2f38, { metalness: 0.6 }), 0, 0, 0.6, false));
  shape(s);
  s.position.set(W / 2 - 0.6, 5.4, FRONT);
  g.add(s);
  void color;
};

export const NEW_SHOPS: NewShop[] = [
  {
    id: 'music', sign: 'DISQUAIRE & MUSIQUE', wall: 0x2e2a3a, signBg: '#d6336c', awning: ['#1b1b1f', '#f7c948'], flat: true,
    keeper: 'Ziggy', role: 'Disquaire',
    lines: ['Vinyles, guitares, ukulélés… ici on vit en 33 tours !', 'Le jazz, c\'est la musique des rues de ce village.', 'Essayez la guitare en vitrine, elle est accordée !'],
    buy: { label: 'Jouer de la guitare en vitrine', price: 0, reply: 'Pas mal ! Revenez quand vous voulez former un groupe.', fx: 'melody', notes: [392, 494, 587, 784, 587, 494, 392] },
    props: (g) => {
      // guitares accrochées + vinyles
      const wood = mat(0xc77c2e), black = mat(0x111111);
      for (let i = 0; i < 3; i++) {
        const x = WIN_L + 1.4 + i * 2.2;
        g.add(sphere(0.42, wood, x, 1.5, FRONT - 0.8, 10), sphere(0.32, wood, x, 2.05, FRONT - 0.8, 10), box(0.12, 1.2, 0.1, black, x, 2.8, FRONT - 0.8, false));
      }
      for (let i = 0; i < 4; i++) {
        const v = cyl(0.55, 0.55, 0.03, black, WIN_L + 1 + i * 1.9, 3.2 + (i % 2) * 0.1, FRONT + 0.25, 20);
        v.rotation.x = Math.PI / 2;
        g.add(v, cyl(0.18, 0.18, 0.04, mat([0xe63946, 0xffd23f, 0x2a9d8f, 0xffffff][i]), WIN_L + 1 + i * 1.9, 3.2 + (i % 2) * 0.1, FRONT + 0.27, 10).rotateX(Math.PI / 2));
      }
      flagSign(g, 0, (s) => s.add(cyl(0.5, 0.5, 0.06, black, 0, -0.5, 1.0, 20).rotateZ(Math.PI / 2)));
    },
  },
  {
    id: 'toys', sign: 'LE COFFRE À JOUETS', wall: 0xffe08a, signBg: '#e63946', awning: ['#3a86ff', '#ffbe0b'],
    keeper: 'Pépin', role: 'Marchand de jouets',
    lines: ['Toupies, trains en bois, cerfs-volants : il y en a pour tous les âges !', 'Le Père Noël vient se fournir ici, chut…', 'Le train électrique en vitrine roule tout seul !'],
    buy: { label: 'Acheter une toupie', price: 1, reply: 'Une toupie arc-en-ciel, elle tourne pendant des heures !', fx: 'sparkle' },
    props: (g) => {
      const cols = [0xe63946, 0x3a86ff, 0xffbe0b, 0x8338ec, 0x06d6a0];
      for (let i = 0; i < 5; i++) {
        const x = WIN_L + 0.9 + i * 1.5;
        g.add(box(0.7, 0.7, 0.7, mat(cols[i]), x, 1.35, FRONT - 0.9), sphere(0.25, mat(cols[(i + 2) % 5]), x, 1.95, FRONT - 0.9, 10));
      }
      // ours en peluche géant devant la porte
      const brown = mat(0xa86b3c);
      g.add(sphere(0.6, brown, W / 2 - 0.9, 0.65, FRONT + 1.2, 12), sphere(0.42, brown, W / 2 - 0.9, 1.5, FRONT + 1.2, 12));
      for (const sx of [-0.28, 0.28]) g.add(sphere(0.14, brown, W / 2 - 0.9 + sx, 1.88, FRONT + 1.2, 8));
    },
  },
  {
    id: 'butcher', sign: 'BOUCHERIE GASTON', wall: 0xf4e1d2, signBg: '#9d0208', awning: ['#9d0208', '#ffffff'],
    keeper: 'Gaston', role: 'Boucher',
    lines: ['Ma terrine de campagne a gagné un prix à la foire !', 'Le saucisson, ça se coupe en biais. Toujours.', 'Je garde des os pour le chien du fermier.'],
    buy: { label: 'Goûter la terrine', price: 1, reply: 'Alors ? C\'est la recette de ma grand-mère !', fx: 'puff' },
    props: (g) => {
      const sausage = mat(0x8c2f39);
      for (let i = 0; i < 9; i++) g.add(cyl(0.09, 0.09, 0.8, sausage, WIN_L + 0.8 + i * 0.75, 2.4, FRONT - 0.7, 6));
      g.add(box(WIN_R - WIN_L - 0.4, 0.05, 0.05, mat(0x555555), (WIN_L + WIN_R) / 2, 2.85, FRONT - 0.7, false));
      g.add(box(WIN_R - WIN_L - 0.6, 0.9, 1.0, mat(0xe9ecef), (WIN_L + WIN_R) / 2, 0.7, FRONT - 1.2));
    },
  },
  {
    id: 'cheese', sign: 'FROMAGERIE DES ALPAGES', wall: 0xfff1c1, signBg: '#7f5539', awning: ['#ffd166', '#ffffff'],
    keeper: 'Heidi', role: 'Fromagère',
    lines: ['Comté 24 mois, tomme, reblochon… goûtez !', 'Le fromage, c\'est du lait qui a pris le temps de réfléchir.', 'Les vaches de la ferme me donnent le meilleur lait.'],
    buy: { label: 'Déguster un morceau de comté', price: 1, reply: 'Fruité, n\'est-ce pas ? 24 mois de cave !', fx: 'puff' },
    props: (g) => {
      const cheese = mat(0xf6c453), rind = mat(0xd4a24c);
      for (let i = 0; i < 4; i++) {
        const x = WIN_L + 1.1 + i * 1.9;
        g.add(cyl(0.7, 0.7, 0.45, rind, x, 1.25, FRONT - 1.0, 18), cyl(0.5, 0.5, 0.4, cheese, x, 1.7, FRONT - 1.0, 18));
      }
      // meule géante sur le trottoir
      const wheel = cyl(0.9, 0.9, 0.6, cheese, W / 2 - 1.0, 0.95, FRONT + 1.3, 20);
      wheel.rotation.x = Math.PI / 2;
      g.add(wheel);
    },
  },
  {
    id: 'chocolate', sign: 'CHOCOLATIER', wall: 0x6b4226, signBg: '#3e1f0d', awning: ['#7b3f00', '#f3d9b1'],
    keeper: 'Praline', role: 'Chocolatière',
    lines: ['Un carré de noir 70 % ? C\'est bon pour le moral !', 'Mes truffes sont roulées à la main, une par une.', 'En hiver, je vends des chocolats chauds épais comme de la crème.'],
    buy: { label: 'Acheter un chocolat chaud', price: 1, reply: 'Attention, c\'est chaud ! Avec une guimauve en prime.', fx: 'puff' },
    props: (g) => {
      const choc = mat(0x4a2511), gold = mat(0xd4af37, { metalness: 0.7, roughness: 0.3 });
      for (let i = 0; i < 6; i++) g.add(box(0.8, 0.12, 0.5, i % 2 ? choc : gold, WIN_L + 0.8 + i * 1.25, 1.2 + (i % 3) * 0.5, FRONT - 0.9));
      g.add(cyl(0.5, 0.7, 1.6, choc, (WIN_L + WIN_R) / 2, 1.8, FRONT - 1.4, 12));
    },
  },
  {
    id: 'icecream', sign: 'GLACIER TUTTI FRUTTI', wall: 0xffd6e8, signBg: '#ff70a6', awning: ['#ff70a6', '#e9ff70'],
    keeper: 'Gina', role: 'Glacière',
    lines: ['Pistache, fraise, citron… et même goût sapin pour Noël !', 'Une glace en hiver ? Évidemment, c\'est le meilleur moment.', 'Mon cornet géant, là dehors, c\'est mon fierté.'],
    buy: { label: 'Commander une glace trois boules', price: 1, reply: 'Pistache, fraise, chocolat. Le trio gagnant !', fx: 'sparkle' },
    props: (g) => {
      // cornet géant sur le trottoir
      const cone = new T.Mesh(new T.ConeGeometry(0.55, 1.8, 14), mat(0xd9a05b));
      cone.rotation.x = Math.PI;
      cone.position.set(W / 2 - 1.0, 1.4, FRONT + 1.3);
      g.add(cone, sphere(0.55, mat(0xff99c8), W / 2 - 1.0, 2.5, FRONT + 1.3, 12), sphere(0.45, mat(0xa0e57c), W / 2 - 1.0, 3.1, FRONT + 1.3, 12));
      g.add(cyl(0.06, 0.06, 2.3, mat(0x777777), W / 2 - 1.0, 0.6, FRONT + 1.3, 6));
      const cols = [0xff99c8, 0xfcf6bd, 0xd0f4de, 0xa9def9, 0xe4c1f9, 0x8d5524];
      cols.forEach((c, i) => g.add(box(0.9, 0.3, 0.7, mat(c), WIN_L + 0.8 + i * 1.25, 1.15, FRONT - 1.0)));
    },
  },
  {
    id: 'optician', sign: 'OPTIQUE BELLEVUE', wall: 0xe0f2fe, signBg: '#0369a1', awning: ['#0ea5e9', '#ffffff'], flat: true,
    keeper: 'M. Lorgnon', role: 'Opticien',
    lines: ['Lisez la dernière ligne : E… T… O… I… L… E ?', 'Avec de bonnes lunettes, on voit les étoiles depuis l\'observatoire.', 'Des lunettes de soleil pour la neige, c\'est indispensable !'],
    buy: { label: 'Essayer des lunettes de soleil', price: 0, reply: 'Elles vous vont à merveille ! Vous avez l\'air d\'une star.', fx: 'sparkle' },
    props: (g) => {
      // grandes lunettes en enseigne
      flagSign(g, 0, (s) => {
        const m = mat(0x111827);
        for (const sx of [-0.4, 0.4]) {
          const ring = new T.Mesh(new T.TorusGeometry(0.32, 0.06, 6, 18), m);
          ring.rotation.y = Math.PI / 2;
          ring.position.set(0, -0.5, 1.0 + sx);
          s.add(ring);
        }
      });
      for (let i = 0; i < 6; i++) g.add(box(0.7, 0.18, 0.1, mat(i % 2 ? 0x111827 : 0xb45309), WIN_L + 1 + i * 1.15, 1.6 + (i % 2) * 0.6, FRONT - 0.7, false));
    },
  },
  {
    id: 'bikes', sign: 'CYCLES DU COL', wall: 0xd8f3dc, signBg: '#2d6a4f', awning: ['#40916c', '#ffffff'],
    keeper: 'Lucien', role: 'Réparateur de vélos',
    lines: ['Une crevaison ? Donnez-moi cinq minutes.', 'Le col derrière le village, je le monte tous les dimanches.', 'Un vélo bien huilé, c\'est un vélo heureux.'],
    buy: { label: 'Faire gonfler ses pneus (bonne humeur)', price: 0, reply: 'Pfff pfff pfff… Voilà, gonflé à bloc !', fx: 'puff' },
    props: (g) => {
      const frame = mat(0xe63946), tire = mat(0x1b1b1b);
      for (let i = 0; i < 3; i++) {
        const b = new T.Group();
        for (const wx of [-0.55, 0.55]) {
          const wheel = new T.Mesh(new T.TorusGeometry(0.36, 0.05, 6, 16), tire);
          wheel.position.set(wx, 0.4, 0);
          b.add(wheel);
        }
        b.add(box(1.1, 0.06, 0.06, frame, 0, 0.62, 0, false), box(0.06, 0.4, 0.06, frame, -0.2, 0.8, 0, false), box(0.35, 0.05, 0.08, mat(0x222222), -0.2, 1.0, 0, false));
        b.position.set(WIN_L + 1.2 + i * 2.5, 0.12, FRONT + 1.2);
        g.add(b);
      }
    },
  },
  {
    id: 'pets', sign: 'ANIMALERIE ARCHE DE NOÉ', wall: 0xcaf0f8, signBg: '#0077b6', awning: ['#00b4d8', '#ffffff'],
    keeper: 'Noé', role: 'Animalier',
    lines: ['Les poissons rouges ont une mémoire de trois secondes… ou pas !', 'Le perroquet dit "Bonjour" mieux que moi.', 'Les canards de l\'étang viennent parfois quémander des graines.'],
    buy: { label: 'Nourrir les poissons de l\'aquarium', price: 0, reply: 'Juste une pincée ! Regardez-les frétiller.', fx: 'sparkle' },
    props: (g) => {
      // aquarium en vitrine
      const glass = new T.MeshStandardMaterial({ color: 0x48cae4, transparent: true, opacity: 0.45, roughness: 0.1, emissive: 0x023e8a, emissiveIntensity: 0.4 });
      g.add(box(WIN_R - WIN_L - 1, 1.3, 1.0, glass, (WIN_L + WIN_R) / 2, 1.75, FRONT - 1.0, false));
      for (let i = 0; i < 6; i++) g.add(sphere(0.12, mat(i % 2 ? 0xff7b00 : 0xffd60a, { emissive: 0xff7b00, emissiveIntensity: 0.3 }), WIN_L + 1 + i * 1.1, 1.5 + (i % 3) * 0.3, FRONT - 0.8, 6));
      // cage à oiseaux dehors
      g.add(cyl(0.45, 0.45, 1.0, new T.MeshStandardMaterial({ color: 0xd4af37, wireframe: true }), W / 2 - 0.9, 1.1, FRONT + 1.1, 10), sphere(0.15, mat(0x2ecc71), W / 2 - 0.9, 1.1, FRONT + 1.1, 8));
    },
  },
  {
    id: 'jeweler', sign: 'JOAILLERIE DIAMANTINE', wall: 0x1f2a44, signBg: '#bfa046', awning: ['#1f2a44', '#e9d8a6'], flat: true,
    keeper: 'Mme Carat', role: 'Joaillière',
    lines: ['Ce diamant ? Il vaut plus que tout le village. Ne touchez pas !', 'Vos pièces dorées sont… charmantes. Mais un peu petites.', 'L\'or ne s\'oxyde jamais. Comme les bons souvenirs.'],
    buy: { label: 'Admirer le gros diamant', price: 0, reply: 'Cinquante-deux facettes. Il brille même la nuit !', fx: 'sparkle' },
    props: (g) => {
      const diamond = new T.Mesh(new T.OctahedronGeometry(0.45), new T.MeshStandardMaterial({ color: 0xdff6ff, metalness: 0.2, roughness: 0, emissive: 0x9ad1ff, emissiveIntensity: 0.6 }));
      diamond.position.set((WIN_L + WIN_R) / 2, 1.9, FRONT - 1.0);
      diamond.name = 'spin';
      g.add(diamond, cyl(0.4, 0.5, 1.0, mat(0x111111), (WIN_L + WIN_R) / 2, 0.9, FRONT - 1.0, 12));
      for (let i = 0; i < 4; i++) g.add(new T.Mesh(new T.TorusGeometry(0.2, 0.05, 6, 14), mat(0xd4af37, { metalness: 0.9, roughness: 0.2 })).translateX(WIN_L + 0.8 + i * 0.7).translateY(1.4).translateZ(FRONT - 0.8));
    },
  },
  {
    id: 'hardware', sign: 'QUINCAILLERIE BRICO', wall: 0xffd8a8, signBg: '#d9480f', awning: ['#f76707', '#343a40'],
    keeper: 'Robert', role: 'Quincaillier',
    lines: ['Une vis, un clou, une clé de 12 ? J\'ai tout.', 'Si ça ne tient pas, c\'est qu\'il manque du scotch.', 'Le maire m\'a commandé 300 ampoules pour les guirlandes !'],
    buy: { label: 'Acheter une canne à pêche', price: 4, reply: 'Solide, souple, garantie vingt prises. L\'étang du parc est tout indiqué !', fx: 'bell' },
    props: (g) => {
      // brouettes et pelles devant
      const red = mat(0xd9480f), metal = mat(0x9ca3af, { metalness: 0.6 });
      g.add(box(1.2, 0.5, 0.8, red, WIN_L + 1.5, 0.6, FRONT + 1.3), cyl(0.22, 0.22, 0.12, mat(0x222222), WIN_L + 0.7, 0.25, FRONT + 1.3, 10).rotateZ(Math.PI / 2));
      for (let i = 0; i < 4; i++) {
        const sh = box(0.06, 1.6, 0.06, mat(0x8d6e63), WIN_L + 4 + i * 0.6, 0.95, FRONT + 0.7, false);
        sh.rotation.z = 0.15;
        g.add(sh, box(0.32, 0.4, 0.04, metal, WIN_L + 4.12 + i * 0.6, 0.2, FRONT + 0.7, false));
      }
      rack(g, [0x868e96, 0xfab005, 0x495057, 0xe03131, 0x1971c2, 0x2f9e44], 2.2);
    },
  },
  {
    id: 'fish', sign: 'POISSONNERIE LA MARÉE', wall: 0xd0ebff, signBg: '#1864ab', awning: ['#1c7ed6', '#ffffff'],
    keeper: 'Yann', role: 'Poissonnier',
    lines: ['Arrivage du matin ! Enfin… du lac.', 'Le pêcheur de l\'étang me vend parfois ses truites.', 'Ça sent la marée ? C\'est l\'odeur de la fraîcheur !'],
    buy: { label: 'Acheter une truite', price: 1, reply: 'Toute fraîche ! À la poêle avec du beurre et des amandes.', fx: 'puff' },
    props: (g) => {
      // étal de glace avec poissons
      g.add(box(WIN_R - WIN_L, 0.9, 1.3, mat(0xffffff), (WIN_L + WIN_R) / 2, 0.6, FRONT + 1.0));
      g.add(box(WIN_R - WIN_L - 0.2, 0.1, 1.2, mat(0xe7f5ff, { emissive: 0xd0ebff, emissiveIntensity: 0.3 }), (WIN_L + WIN_R) / 2, 1.1, FRONT + 1.0, false));
      const fish = mat(0x8fa9bf, { metalness: 0.5, roughness: 0.3 });
      for (let i = 0; i < 7; i++) {
        const f = sphere(0.22, fish, WIN_L + 0.8 + i * 1.05, 1.22, FRONT + 1.0, 8);
        f.scale.set(2.2, 0.5, 0.8);
        g.add(f);
      }
    },
  },
  {
    id: 'sushi', sign: 'SUSHI SAKURA', wall: 0xfff0f3, signBg: '#c9184a', awning: ['#ff4d6d', '#ffffff'], flat: true,
    keeper: 'Kenji', role: 'Chef sushi',
    lines: ['Irasshaimase ! Bienvenue !', 'Le riz, c\'est 80 % du secret. Le reste, c\'est de la patience.', 'Mon cerisier en fleur, devant, fleurit même en hiver… il est en papier.'],
    buy: { label: 'Commander un plateau de makis', price: 1, reply: 'Saumon, avocat, concombre. Itadakimasu !', fx: 'sparkle' },
    props: (g) => {
      // lanternes rouges et cerisier en papier
      const lantern = mat(0xe63946, { emissive: 0xff3b3b, emissiveIntensity: 0.5 });
      for (let i = 0; i < 3; i++) {
        const l = sphere(0.35, lantern, WIN_L + 1.2 + i * 2.6, 3.4, FRONT + 0.6, 10);
        l.scale.y = 1.3;
        l.name = 'lantern';
        g.add(l);
      }
      g.add(cyl(0.12, 0.18, 2.2, mat(0x5c3d2e), W / 2 - 0.9, 1.1, FRONT + 1.3, 8));
      for (let k = 0; k < 6; k++) g.add(sphere(0.45, mat(0xffb3c6), W / 2 - 0.9 + Math.cos(k) * 0.5, 2.4 + (k % 2) * 0.3, FRONT + 1.3 + Math.sin(k) * 0.5, 8));
    },
  },
  {
    id: 'crepes', sign: 'CRÊPERIE BIGOUDÈNE', wall: 0xf8f1e5, signBg: '#003049', awning: ['#003049', '#fcbf49'],
    keeper: 'Maïwenn', role: 'Crêpière',
    lines: ['Complète œuf-jambon-fromage ou beurre-sucre ?', 'Une bolée de cidre avec ça ?', 'Ma galette-saucisse est réputée jusqu\'à la gare !'],
    buy: { label: 'Acheter une crêpe au sucre', price: 1, reply: 'Bien dorée, avec une pointe de beurre salé. Trugarez !', fx: 'puff' },
    props: (g) => {
      g.add(box(2.2, 1.0, 1.0, mat(0x6c757d, { metalness: 0.5 }), W / 2 - 1.4, 0.6, FRONT + 1.4));
      for (const sx of [-0.5, 0.5]) g.add(cyl(0.42, 0.42, 0.05, mat(0x212529), W / 2 - 1.4 + sx, 1.13, FRONT + 1.4, 14), cyl(0.38, 0.38, 0.03, mat(0xe9c46a), W / 2 - 1.4 + sx, 1.17, FRONT + 1.4, 14));
      // napperons blancs sur la vitrine
      for (let i = 0; i < 4; i++) g.add(new T.Mesh(new T.CircleGeometry(0.45, 12), mat(0xffffff)).translateX(WIN_L + 1 + i * 1.9).translateY(1.6).translateZ(FRONT + 0.02));
    },
  },
  {
    id: 'tea', sign: 'SALON DE THÉ', wall: 0xe9f5db, signBg: '#606c38', awning: ['#a3b18a', '#fefae0'],
    keeper: 'Mlle Earl', role: 'Maîtresse de thé',
    lines: ['Thé vert, thé noir, rooibos ou tisane du jardin ?', 'Le thé, c\'est une pause dans le temps.', 'Mes scones sont servis avec de la confiture maison.'],
    buy: { label: 'Prendre un thé et un scone', price: 1, reply: 'Laissez infuser trois minutes, pas une de plus !', fx: 'puff' },
    props: (g) => {
      const wood = mat(0xdda15e), cloth = mat(0xfefae0);
      for (let i = 0; i < 2; i++) {
        const x = WIN_L + 2 + i * 4.5, z = FRONT + 2.2;
        g.add(cyl(0.6, 0.6, 0.06, cloth, x, 0.82, z, 14), cyl(0.05, 0.05, 0.82, wood, x, 0.41, z, 6));
        g.add(cyl(0.12, 0.1, 0.22, mat(0xffffff), x + 0.15, 0.96, z, 10), sphere(0.13, mat(0xbc6c25), x - 0.2, 0.92, z + 0.1, 8));
        for (const a of [0, Math.PI]) g.add(box(0.45, 0.06, 0.45, wood, x + Math.cos(a) * 1.0, 0.48, z));
      }
    },
  },
  {
    id: 'laundry', sign: 'LAVERIE BULLE', wall: 0xe7f5ff, signBg: '#4dabf7', awning: ['#74c0fc', '#ffffff'], flat: true,
    keeper: 'Simone', role: 'Gérante de laverie',
    lines: ['Programme 40 °C, essorage 1200 tours. Le bonheur.', 'On retrouve toujours une chaussette orpheline.', 'Les gens se racontent tout pendant le séchage…'],
    buy: { label: 'Lancer une machine', price: 0, reply: 'Glouglou… Le linge sera tout doux dans 45 minutes.', fx: 'puff' },
    props: (g) => {
      const white = mat(0xf1f3f5), door = mat(0x339af0, { emissive: 0x1c7ed6, emissiveIntensity: 0.3 });
      for (let i = 0; i < 5; i++) {
        const x = WIN_L + 0.9 + i * 1.5;
        g.add(box(1.2, 1.3, 0.9, white, x, 0.85, FRONT - 1.0));
        const d = cyl(0.36, 0.36, 0.05, door, x, 0.95, FRONT - 0.53, 16);
        d.rotation.x = Math.PI / 2;
        d.name = 'drum';
        g.add(d);
      }
    },
  },
  {
    id: 'tattoo', sign: 'TATOUAGE ENCRE NOIRE', wall: 0x212529, signBg: '#000000', awning: ['#212529', '#e03131'], flat: true,
    keeper: 'Raven', role: 'Tatoueuse',
    lines: ['Un petit tatouage de sapin pour fêter l\'hiver ?', 'Je fais aussi des tatouages éphémères pour les enfants.', 'Mon plus beau : une montgolfière sur le dos d\'un pilote.'],
    buy: { label: 'Se faire un tatouage éphémère', price: 0, reply: 'Une petite étoile sur la main. Elle part au lavage !', fx: 'sparkle' },
    props: (g) => {
      // néon rouge en forme de cœur
      const neon = mat(0xff006e, { emissive: 0xff006e, emissiveIntensity: 1.2 });
      for (const sx of [-0.3, 0.3]) g.add(sphere(0.4, neon, (WIN_L + WIN_R) / 2 + sx, 2.1, FRONT - 0.6, 10));
      const tip = new T.Mesh(new T.ConeGeometry(0.62, 0.8, 4), neon);
      tip.rotation.z = Math.PI;
      tip.position.set((WIN_L + WIN_R) / 2, 1.55, FRONT - 0.6);
      g.add(tip);
    },
  },
  {
    id: 'games', sign: 'ARCADE PIXEL', wall: 0x3c096c, signBg: '#7209b7', awning: ['#f72585', '#4cc9f0'], flat: true,
    keeper: 'Max', role: 'Gérant de salle d\'arcade',
    lines: ['Record actuel : 999 990 points. Qui dit mieux ?', 'Insert coin… euh, pièce dorée !', 'Le flipper du fond tilte si on le secoue trop.'],
    buy: { label: 'Faire une partie de borne d\'arcade', price: 1, reply: '', fx: 'melody', notes: [523, 659, 784, 1047, 784, 1047] },
    props: (g) => {
      const cols = [0xf72585, 0x4cc9f0, 0xffd60a, 0x80ffdb];
      for (let i = 0; i < 4; i++) {
        const x = WIN_L + 1 + i * 2;
        g.add(box(1.1, 2.0, 0.9, mat(0x10002b), x, 1.2, FRONT - 1.2));
        const screen = box(0.9, 0.7, 0.05, mat(cols[i], { emissive: cols[i], emissiveIntensity: 1 }), x, 1.75, FRONT - 0.74, false);
        screen.name = 'screen';
        g.add(screen);
      }
    },
  },
  {
    id: 'antiques', sign: 'ANTIQUITÉS & CURIOSITÉS', wall: 0xddb892, signBg: '#582f0e', awning: ['#7f4f24', '#ede0d4'],
    keeper: 'M. Tempus', role: 'Antiquaire',
    lines: ['Cette horloge a sonné pour Napoléon. Enfin, je crois.', 'Tout ici a une histoire. Parfois même deux.', 'Le gramophone marche encore, écoutez !'],
    buy: { label: 'Écouter le vieux gramophone', price: 0, reply: 'Un air de 1925… Ça craque, c\'est ça le charme.', fx: 'melody', notes: [330, 392, 440, 392, 330, 294, 330] },
    props: (g) => {
      // gramophone + horloge comtoise
      const brass = mat(0xc9a227, { metalness: 0.7, roughness: 0.3 });
      const horn = new T.Mesh(new T.ConeGeometry(0.55, 1.0, 14, 1, true), brass);
      horn.rotation.z = -1.0;
      horn.position.set(WIN_L + 2, 2.0, FRONT - 0.9);
      g.add(horn, box(0.8, 0.5, 0.8, mat(0x6f4518), WIN_L + 1.5, 1.3, FRONT - 0.9));
      g.add(box(0.7, 2.6, 0.5, mat(0x6f4518), WIN_R - 1.0, 1.4, FRONT - 1.0), cyl(0.26, 0.26, 0.05, mat(0xfff8e7), WIN_R - 1.0, 2.3, FRONT - 0.73, 14).rotateX(Math.PI / 2));
    },
  },
  {
    id: 'photo', sign: 'STUDIO PHOTO FLASH', wall: 0xf1f3f5, signBg: '#343a40', awning: ['#495057', '#ffffff'], flat: true,
    keeper: 'Agnès', role: 'Photographe',
    lines: ['Souriez ! … Raté, vous avez cligné des yeux.', 'Appuyez sur P n\'importe où pour faire une photo du village !', 'Le meilleur moment, c\'est l\'heure dorée, juste avant le coucher du soleil.'],
    buy: { label: 'Poser pour un portrait', price: 0, reply: 'Clic ! Superbe. Votre photo est dans la vitrine… en imagination.', fx: 'sparkle' },
    props: (g) => {
      // appareil photo géant en enseigne + cadres
      flagSign(g, 0, (s) => {
        s.add(box(0.3, 0.7, 1.0, mat(0x212529), 0, -0.5, 1.0, false));
        s.add(cyl(0.22, 0.22, 0.3, mat(0x868e96, { metalness: 0.6 }), 0.2, -0.5, 1.0, 12).rotateZ(Math.PI / 2));
      });
      for (let i = 0; i < 4; i++) {
        g.add(box(1.4, 1.0, 0.06, mat(0x212529), WIN_L + 1 + i * 1.9, 1.9, FRONT - 0.6, false));
        g.add(box(1.2, 0.8, 0.02, mat([0xffd8a8, 0xa5d8ff, 0xb2f2bb, 0xffc9c9][i], { emissive: 0xffffff, emissiveIntensity: 0.1 }), WIN_L + 1 + i * 1.9, 1.9, FRONT - 0.56, false));
      }
    },
  },
  {
    id: 'perfume', sign: 'PARFUMERIE ROSE', wall: 0xfcd5ce, signBg: '#b5838d', awning: ['#e5989b', '#ffffff'],
    keeper: 'Rose', role: 'Parfumeuse',
    lines: ['Note de tête : sapin. Note de cœur : chocolat chaud. Note de fond : feu de cheminée.', 'Un parfum, c\'est un souvenir en flacon.', 'Les fleurs de la fleuriste finissent parfois ici.'],
    buy: { label: 'Essayer un parfum', price: 0, reply: 'Pschitt ! Vous sentez la lavande des champs maintenant.', fx: 'sparkle' },
    props: (g) => {
      const cols = [0xffafcc, 0xcdb4db, 0xbde0fe, 0xffc8dd, 0xa2d2ff];
      cols.forEach((c, i) => {
        const x = WIN_L + 1 + i * 1.5;
        g.add(box(0.4, 0.6, 0.4, new T.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.75, roughness: 0.05 }), x, 1.45, FRONT - 0.9, false), sphere(0.12, mat(0xd4af37, { metalness: 0.8 }), x, 1.85, FRONT - 0.9, 8));
      });
    },
  },
  {
    id: 'cobbler', sign: 'CORDONNERIE & CLÉS', wall: 0xe6ccb2, signBg: '#7f5539', awning: ['#9c6644', '#ede0d4'],
    keeper: 'Firmin', role: 'Cordonnier',
    lines: ['Talons, semelles, clés minute : on répare tout ici !', 'Une bonne chaussure dure toute une vie.', 'J\'ai ressemelé les bottes du maire trois fois cette année.'],
    buy: { label: 'Faire cirer ses chaussures', price: 0, reply: 'Brillantes comme un sou neuf !', fx: 'sparkle' },
    props: (g) => {
      // botte géante en enseigne
      flagSign(g, 0, (s) => {
        s.add(box(0.25, 0.9, 0.4, mat(0x6f1d1b), 0, -0.5, 0.9, false), box(0.25, 0.3, 0.8, mat(0x6f1d1b), 0, -0.8, 1.1, false));
      });
      for (let i = 0; i < 6; i++) g.add(box(0.35, 0.3, 0.7, mat(i % 2 ? 0x432818 : 0x99582a), WIN_L + 0.8 + i * 1.2, 1.25 + (i % 2) * 0.6, FRONT - 0.9));
    },
  },
  {
    id: 'burger', sign: 'BURGER DU COIN', wall: 0xffd166, signBg: '#ef476f', awning: ['#ef476f', '#ffd166'], flat: true,
    keeper: 'Sam', role: 'Cuisinier',
    lines: ['Double cheese, frites maison, milkshake vanille ?', 'Nos frites sont coupées à la main avec les patates de la ferme.', 'Le drive ? On sert même les pilotes du circuit !'],
    buy: { label: 'Commander un menu burger', price: 1, reply: 'Et voilà ! Attention, la sauce secrète est… secrète.', fx: 'puff' },
    props: (g) => {
      // burger géant sur le toit-terrasse
      const y = 9.6;
      g.add(cyl(1.6, 1.4, 0.5, mat(0xd08c3e), 0, y, 0, 18), cyl(1.65, 1.65, 0.35, mat(0x6b3e26), 0, y + 0.45, 0, 18), cyl(1.75, 1.75, 0.1, mat(0xffd60a), 0, y + 0.68, 0, 18), cyl(1.7, 1.7, 0.1, mat(0x52b788), 0, y + 0.78, 0, 18));
      const top = new T.Mesh(new T.SphereGeometry(1.6, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe09f3e));
      top.position.y = y + 0.85;
      top.castShadow = true;
      g.add(top);
      for (let i = 0; i < 3; i++) g.add(box(0.6, 0.06, 0.6, mat(0xef476f), WIN_L + 2 + i * 2.5, 0.85, FRONT + 2.0), cyl(0.05, 0.05, 0.85, mat(0x999999), WIN_L + 2 + i * 2.5, 0.42, FRONT + 2.0, 6));
    },
  },
];

/** Petites animations d'objets nommés (diamants, néons, tambours, écrans…) ; renvoie null s'il n'y a rien à animer. */
export function shopAnimator(g: T.Object3D): ((t: number, night: number) => void) | null {
  const list: T.Object3D[] = [];
  g.traverse((o) => {
    if (['spin', 'drum', 'lantern', 'screen'].includes(o.name)) list.push(o);
  });
  if (!list.length) return null;
  return (t, night) => {
    for (const o of list) {
      if (o.name === 'spin') o.rotation.y = t * 1.2;
      else if (o.name === 'drum') o.rotation.y = t * 6;
      else if (o.name === 'lantern') o.rotation.z = Math.sin(t * 1.5 + o.position.x) * 0.08;
      else {
        const m = (o as T.Mesh).material as T.MeshStandardMaterial;
        m.emissiveIntensity = 0.6 + 0.4 * Math.abs(Math.sin(t * 3 + o.position.x)) + night * 0.4;
      }
    }
  };
}
