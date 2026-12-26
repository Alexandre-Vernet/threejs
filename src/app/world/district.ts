import * as T from 'three';
import { headingY, rand } from '../core/rng';
import { buildShop } from './buildings';
import {
  buildApartments, buildBowling, buildConcertHall, buildGarage, buildGasStation, buildGym, buildHospital, buildLibrary,
  buildMuseum, buildPolice, buildSchool, buildSkatepark, buildSquare, buildStadium, buildSupermarket, buildTennis,
  buildWaterTower, pay,
} from './civic';
import { Ctx } from './context';
import { box, cyl, mat, signTexture } from './kit';
import { ARMS, Arm, L, armPoint } from './layout';
import { Lot, NEON } from './lot';
import { NEW_SHOPS, NewShop, shopAnimator } from './shops2';

/** Distance entre l'axe de l'avenue et la façade des parcelles (trottoir + bande de verdure). */
const FRONT_OFF = 11.5;
const GAP = 2;

type Spec = { w: number; build: (lot: Lot) => void };

const shopSpec = (ctx: Ctx, id: string): Spec => {
  const def = NEW_SHOPS.find((s) => s.id === id);
  if (!def) throw new Error(`Boutique inconnue : ${id}`);
  return { w: 18, build: (lot) => placeShop(ctx, lot, def) };
};

function placeShop(ctx: Ctx, lot: Lot, def: NewShop) {
  const shop = buildShop(def);
  shop.group.position.set(0, 0, -shop.d / 2);
  lot.add(shop.group);
  lot.g.updateMatrixWorld(true);
  ctx.colliders.addObject(shop.group, 0.2, 14);
  ctx.npcSpawns.push({
    pos: shop.group.localToWorld(shop.keeperLocal.clone()), yaw: lot.yaw(), name: def.keeper, role: def.role, lines: def.lines, anim: 'idle', radius: 10.5,
  });
  const doorPos = shop.group.localToWorld(new T.Vector3(shop.w / 2 - 2.8, 0, shop.d / 2 + 1.6));
  const b = def.buy;
  ctx.interactables.push({
    pos: doorPos, radius: 3.2,
    label: () => (b.price ? `${b.label} (${b.price} 🪙)` : b.label),
    action: () => pay(ctx, b.price, () => {
      const at = doorPos.clone().setY(1.6);
      if (b.fx === 'melody') ctx.sfx.melody(b.notes ?? [523, 659, 784], 0.16, at);
      else if (b.fx === 'sparkle') ctx.effects.sparkleBurst(at, 0xffd23f, 24);
      else if (b.fx === 'puff') ctx.effects.puff(at, 0xffffff, 10);
      else ctx.sfx.bell(at);
      ctx.sfx.voice(1.1);
      let reply = b.reply;
      if (def.id === 'games') {
        const score = rand.int(1, 99) * 1000;
        reply = score > 90000 ? `${score} points ! NOUVEAU RECORD ! Votre nom est sur la borne !` : `${score} points. Pas mal, mais le record est à 999 990…`;
      }
      ctx.hud.say(def.keeper, reply, 4200);
    }),
  });
  ctx.minimapStatics.push((c) => {
    const r = lot.rect(-shop.w / 2, shop.w / 2, -shop.d, 0);
    c.fillStyle = `#${new T.Color(def.wall).getHexString()}`;
    c.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
  });
  const anim = shopAnimator(shop.group);
  if (anim) ctx.updaters.push((_dt, t) => anim(t, ctx.env.night));
}

/** Arche d'entrée de quartier au-dessus de l'avenue. */
function addArch(ctx: Ctx, arm: Arm, d: number, title: string, color: string) {
  const g = new T.Group();
  const stone = mat(0xe9e2d0);
  for (const sx of [-1, 1]) {
    g.add(box(1.2, 8, 1.2, stone, sx * 7.4, 4, 0));
    g.add(box(1.6, 0.6, 1.6, mat(0xcfc6b0), sx * 7.4, 8.2, 0));
  }
  g.add(box(16.4, 1.8, 0.8, mat(new T.Color(color).getHex()), 0, 8.2, 0));
  const tex = signTexture(title, color, '#ffffff', 1024, 112);
  const m = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1 });
  NEON.push({ m, day: 0.1, night: 1 });
  for (const face of [1, -1]) {
    const s = new T.Mesh(new T.PlaneGeometry(14.5, 1.6), m);
    s.position.set(0, 8.2, face * 0.42);
    if (face < 0) s.rotation.y = Math.PI;
    g.add(s);
  }
  const p = armPoint(arm, d, 0);
  g.position.set(p.x, 0, p.z);
  g.rotation.y = headingY(arm.d.x, arm.d.z) + Math.PI / 2;
  ctx.scene.add(g);
  for (const sx of [-1, 1]) {
    const q = armPoint(arm, d, sx * 7.4);
    ctx.colliders.addCircle(q.x, q.z, 0.9, 8);
  }
}

/** Éolienne animée (au loin, dans les champs). */
function addWindTurbine(ctx: Ctx, x: number, z: number, yaw: number) {
  const white = mat(0xf1f3f5);
  const g = new T.Group();
  g.add(cyl(0.8, 1.5, 44, white, 0, 22, 0, 14), box(2, 2, 5, white, 0, 44.5, -0.6));
  const rotor = new T.Group();
  for (let i = 0; i < 3; i++) {
    const blade = new T.Group();
    const b = box(1.1, 19, 0.3, white, 0, 9.5, 0);
    blade.add(b);
    blade.rotation.z = (i / 3) * Math.PI * 2;
    rotor.add(blade);
  }
  rotor.add(cyl(0.8, 0.8, 1.6, white, 0, 0, 0, 12).rotateX(Math.PI / 2));
  rotor.position.set(0, 44.5, 2.2);
  g.add(rotor);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 1.6, 60);
  ctx.noTree.push({ minX: x - 8, maxX: x + 8, minZ: z - 8, maxZ: z + 8 });
  const speed = 0.5 + Math.random() * 0.4;
  ctx.updaters.push((dt) => (rotor.rotation.z += dt * speed * (1 + ctx.env.precip)));
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(x, z, 2.5, 0, Math.PI * 2);
    c.fill();
  });
}

/**
 * Faubourgs : les quatre avenues se prolongent au-delà des maisons vers de nouveaux quartiers
 * (commerces, école, hôpital, musée, stade, supermarché…).
 */
export function buildDistricts(ctx: Ctx) {
  const { rng } = ctx;
  const S = (id: string) => shopSpec(ctx, id);
  const apt: Spec = { w: 18, build: (l) => buildApartments(l, rng) };
  const PLAN: Record<Arm['name'], { title: string; color: string; sides: Record<'1' | '-1', Spec[]> }> = {
    E: {
      title: 'ZONE COMMERCIALE DU LEVANT', color: '#2b8a3e',
      sides: {
        '1': [{ w: 48, build: (l) => buildSupermarket(l, rng) }, { w: 34, build: (l) => buildGasStation(l, rng) }, { w: 22, build: (l) => buildGarage(l, rng) }, S('burger'), { w: 22, build: buildGym }, S('hardware')],
        '-1': [{ w: 28, build: buildBowling }, S('games'), S('icecream'), S('sushi'), apt, { w: 34, build: buildTennis }, apt],
      },
    },
    N: {
      title: 'QUARTIER DES ARTS', color: '#7f5539',
      sides: {
        '1': [{ w: 42, build: buildMuseum }, S('music'), S('antiques'), S('photo'), { w: 34, build: buildConcertHall }, S('tattoo')],
        '-1': [apt, apt, S('crepes'), S('tea'), S('perfume'), { w: 38, build: buildSkatepark }, { w: 16, build: buildWaterTower }],
      },
    },
    W: {
      title: 'QUARTIER DES ÉCOLES', color: '#1d4e89',
      sides: {
        '1': [{ w: 50, build: buildSchool }, S('toys'), { w: 28, build: buildLibrary }, S('jeweler'), apt, apt],
        '-1': [{ w: 70, build: buildStadium }, S('bikes'), S('pets'), apt, apt],
      },
    },
    S: {
      title: 'QUARTIER DU MARCHÉ NEUF', color: '#9d0208',
      sides: {
        '1': [{ w: 44, build: (l) => buildHospital(l, rng) }, S('optician'), S('cheese'), S('butcher'), S('fish'), apt, { w: 26, build: buildSquare }],
        '-1': [{ w: 30, build: (l) => buildPolice(l, rng) }, S('chocolate'), S('laundry'), S('cobbler'), apt, apt, { w: 30, build: buildSquare }],
      },
    },
  };

  for (const arm of ARMS) {
    const plan = PLAN[arm.name];
    addArch(ctx, arm, L.outerStart - 12, plan.title, plan.color);
    for (const side of [1, -1] as const) {
      const toRoad = { x: -side * arm.n.x, z: -side * arm.n.z };
      const yaw = headingY(toRoad.x, toRoad.z);
      let d = L.outerStart;
      for (const spec of plan.sides[String(side) as '1' | '-1']) {
        const mid = d + spec.w / 2;
        if (mid + spec.w / 2 > L.outerEnd + 4) console.warn(`Parcelle hors limite (${arm.name}${side}) à ${mid}`);
        const c = armPoint(arm, mid, side * FRONT_OFF);
        const g = new T.Group();
        g.position.set(c.x, 0, c.z);
        g.rotation.y = yaw;
        ctx.scene.add(g);
        g.updateMatrixWorld(true);
        spec.build(new Lot(ctx, g, spec.w));
        d += spec.w + GAP;
      }
      // lampadaires, alternés de chaque côté
      for (let k = 0, dd = L.outerStart + 4; dd <= L.outerEnd; dd += 24, k++) {
        if (k % 2 !== (side > 0 ? 0 : 1)) continue;
        const lp = armPoint(arm, dd, side * 7.7);
        ctx.lamps.add(lp.x, lp.z, Math.atan2(-toRoad.z, toRoad.x));
      }
      // passants sur le trottoir
      const a = armPoint(arm, L.outerStart, side * 6), b = armPoint(arm, L.outerEnd, side * 13);
      ctx.crowds.push({ zone: { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) }, count: 3 });
      // quelques pièces sur le trottoir
      const cp = armPoint(arm, L.outerStart + 60 + (side > 0 ? 40 : 0), side * 7);
      ctx.game.coinSpots.push(new T.Vector3(cp.x, 1, cp.z));
    }
  }

  // éoliennes dans les grands champs des coins de la carte
  for (const [x, z] of [[330, 330], [370, 270], [-330, 330], [-280, 380], [330, -330], [380, -280], [-330, -330], [-370, -270]]) {
    addWindTurbine(ctx, x, z, Math.PI * 0.25 + rng.range(-0.2, 0.2));
  }

  // enseignes lumineuses : intensité selon la nuit
  ctx.updaters.push(() => {
    const n = ctx.env.night;
    for (const e of NEON) e.m.emissiveIntensity = e.day + (e.night - e.day) * n;
  });
}
