import * as T from 'three';
import { MUSEUM_ITEMS, museumReward, type ItemDef } from '@rivecourt/shared';
import type { Ctx } from './context';
import type { RoomKit } from './interiors';
import { canvasTex, signTexture } from './kit';

const emojiCache = new Map<string, T.CanvasTexture>();
function emojiTexture(icon: string): T.CanvasTexture {
  let t = emojiCache.get(icon);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 64, 72);
    t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    emojiCache.set(icon, t);
  }
  return t;
}

/** Cartel de vitrine : nom de l'objet et, dessous, une ligne de précision (donateur…). */
function plaqueTexture(name: string, sub: string) {
  const w = 512, h = 205;
  return canvasTex(w, h, (g) => {
    g.fillStyle = '#3a2a1a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f4e4b8';
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#f4e4b8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold ${Math.min(64, (w - 60) / (name.length * 0.58))}px "Segoe UI", sans-serif`;
    g.fillText(name, w / 2, sub ? h * 0.4 : h / 2);
    if (sub) {
      g.font = `${Math.min(40, (w - 60) / (sub.length * 0.52))}px "Segoe UI", sans-serif`;
      g.fillText(sub, w / 2, h * 0.74);
    }
  });
}

const glass = new T.MeshStandardMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, depthWrite: false });

const HINT: Record<ItemDef['category'], string> = {
  fish: 'À pêcher à l’étang du parc.',
  mushroom: 'À ramasser autour du camping.',
  fruit: 'À cueillir dans le parc.',
  flower: 'À cueillir dans le parc.',
  dish: 'À cuisiner à la marmite du feu de camp.',
  good: '',
  tool: '',
  junk: '',
};

/** Les trois ailes de la galerie : (titre, objets exposés, mur, positions). */
const WINGS: { title: string; filter: (d: ItemDef) => boolean; wall: 'left' | 'back' | 'right'; positions: number[] }[] = [
  { title: 'POISSONS DE L’ÉTANG', filter: (d) => d.category === 'fish', wall: 'left', positions: [-6, -3.8, -1.6, 0.6, 2.8, 5] },
  { title: 'CUEILLETTE DU VILLAGE', filter: (d) => ['mushroom', 'fruit', 'flower'].includes(d.category), wall: 'back', positions: [-9.1, -6.5, -3.9, -1.3, 1.3, 3.9, 6.5, 9.1] },
  { title: 'CUISINE DU FEU DE CAMP', filter: (d) => d.category === 'dish', wall: 'right', positions: [-4, -1.6, 0.8, 3.2] },
];

/**
 * « Galerie des trouvailles » du musée : une vitrine par espèce ou plat, partagée par tous les joueurs.
 * Le premier qui offre un spécimen le voit exposé avec son nom sur le cartel (et touche une récompense).
 */
export function buildGallery(k: RoomKit, ctx: Ctx) {
  const { w, d } = k;
  const museum = ctx.game.museum;
  const cases: { def: ItemDef; icon: T.Sprite; filled: T.Mesh; empty: T.Mesh; donor: string; base: number }[] = [];

  const plaque = (text: string, sub: string, g: T.Object3D) =>
    k.panel(0.8, 0.32, plaqueTexture(text, sub), 0, 0.58, 0.46, 0, g);

  for (const wing of WINGS) {
    const defs = MUSEUM_ITEMS.filter(wing.filter);
    // les vitrines regardent vers le centre de la salle ; la porte est au milieu du mur sud
    const rot = wing.wall === 'left' ? Math.PI / 2 : wing.wall === 'right' ? -Math.PI / 2 : 0;
    // titre de l'aile
    if (wing.wall === 'back') k.label(wing.title, '#3a2a1a', '#f4e4b8', 6, 0.7, 0, 3.35, -d / 2 + 0.07);
    else k.label(wing.title, '#3a2a1a', '#f4e4b8', 5, 0.6, wing.wall === 'left' ? -w / 2 + 0.07 : w / 2 - 0.07, 3.2, 0, rot);

    defs.forEach((def, i) => {
      const p = wing.positions[i];
      if (p === undefined) return;
      const x = wing.wall === 'left' ? -w / 2 + 1.0 : wing.wall === 'right' ? w / 2 - 1.0 : p;
      const z = wing.wall === 'back' ? -d / 2 + 0.9 : p;
      const g = k.grp(x, z, rot);
      k.box(0.9, 0.9, 0.9, 0xefe8d8, 0, 0.45, 0, g);
      k.box(0.96, 0.06, 0.96, 0xb08968, 0, 0.93, 0, g, false);
      k.box(0.86, 0.7, 0.86, glass, 0, 1.31, 0, g, false);
      k.box(0.9, 0.05, 0.9, 0xb08968, 0, 1.69, 0, g, false);
      k.solidAt(x, z, 0.95, 0.95, rot);

      const icon = new T.Sprite(new T.SpriteMaterial({ map: emojiTexture(def.icon), transparent: true, fog: false }));
      icon.scale.setScalar(0.55);
      icon.position.set(0, 1.3, 0);
      g.add(icon);
      // cartel vide ou garni (remplacé quand un joueur offre le spécimen)
      const empty = plaque('???', 'Vitrine vide', g);
      const filled = plaque(def.name, '', g);
      filled.visible = false;
      cases.push({ def, icon, filled, empty, donor: '', base: 1.3 });

      k.act(x, z, 2.2, () => {
        const donor = museum.exhibits.get(def.id);
        if (donor) return `Cartel : ${def.name}`;
        if (museum.donate && museum.owned(def.id) > 0) return `Offrir au musée : ${def.name} (+${museumReward(def.id)} 🪙)`;
        return `Vitrine vide : ${def.name}`;
      }, () => {
        const donor = museum.exhibits.get(def.id);
        if (donor) {
          ctx.hud.say(`${def.icon} ${def.name}`, `Offert au musée par ${donor}.`, 4200);
        } else if (museum.donate && museum.owned(def.id) > 0) {
          museum.donate(def.id);
        } else {
          const hint = HINT[def.category];
          ctx.hud.say('Vitrine vide', `Le musée cherche un spécimen : ${def.icon} ${def.name}. ${hint}${museum.donate ? '' : ' (Connectez-vous au village pour exposer vos trouvailles.)'}`, 5200);
        }
      });
    });
  }

  // panneau de la galerie : avancement
  k.act(w / 2 - 3.5, d / 2 - 3.2, 2.6, () => 'Lire le panneau de la galerie', () => {
    const n = MUSEUM_ITEMS.filter((it) => museum.exhibits.has(it.id)).length;
    ctx.hud.say('Galerie des trouvailles', `${n} vitrine${n > 1 ? 's' : ''} garnie${n > 1 ? 's' : ''} sur ${MUSEUM_ITEMS.length}. Chaque habitant peut offrir une espèce du village : le premier à le faire voit son nom sur le cartel.`, 6500);
  });

  // mise à jour : les vitrines se garnissent quand un joueur offre un spécimen (le plus rapidement possible, pour tous)
  let t = 0;
  ctx.updaters.push((dt) => {
    if (!k.active()) return;
    t += dt;
    for (const c of cases) {
      const donor = museum.exhibits.get(c.def.id) ?? '';
      if (donor !== c.donor) {
        c.donor = donor;
        c.filled.visible = !!donor;
        c.empty.visible = !donor;
        if (donor) {
          const mat = c.filled.material as T.MeshStandardMaterial;
          mat.map?.dispose();
          mat.map = plaqueTexture(c.def.name, `offert par ${donor}`);
          mat.needsUpdate = true;
        }
      }
      c.icon.visible = !!donor;
      if (donor) {
        c.icon.position.y = c.base + Math.sin(t * 1.6 + c.def.id.length) * 0.05;
      }
    }
  });
}
