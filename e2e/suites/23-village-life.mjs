// La vie du village : chaque habitant a l'apparence de son sexe (« Mme X » est une femme), les PNJ regardent du bon
// côté (chef de gare vers son guichet, forain vers les visiteurs, étals de la place vers la place), deux skateurs roulent
// sur les planches du skatepark, visiter un lieu est gratuit, et le coin promo du supermarché n'a plus de chariots.
// Version téléphone : visite gratuite au doigt.
import { interact, newPage, openOffline, sleep, teleport, waitFor } from '../lib.mjs';

const TITLES_F = ['Mme', 'Madame', 'Mlle', 'Mamie', 'Sœur'];
const TITLES_M = ['M.', 'Monsieur', 'Papi', 'Père', 'Brigadier', 'Capitaine', 'Coach'];
/** prénoms qui avaient la mauvaise apparence */
const KNOWN = {
  Pépin: 'm',
  Yannick: 'm',
  Karim: 'm',
  Bruno: 'm',
  Sofia: 'f',
  Amélie: 'f',
  Praline: 'f',
  Fernand: 'm',
};

const npcs = (page) =>
  page.evaluate(() =>
    window.__village.npcs.list.map((n) => ({
      name: n.name,
      role: n.role,
      x: n.pos.x,
      y: n.pos.y,
      z: n.pos.z,
      yaw: n.yaw,
      model: n.root.userData.model ?? '',
    })),
  );

/** Écart d'angle ramené dans [0, π]. */
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Visites gratuites : libellés sans prix, et la visite compte même sans une seule pièce. */
async function freeVisits(page, t, label) {
  await page.evaluate(() => {
    const g = window.__village.ctx.game;
    g.spendCoins(g.coins);
  });
  const res = await page.evaluate(() => {
    const ctx = window.__village.ctx;
    const want = [
      "Visiter l'exposition",
      'Faire les courses',
      'Faire le plein',
      'Faire une partie',
    ];
    const out = [];
    for (const it of ctx.interactables) {
      let l = '';
      try {
        l = it.label() ?? '';
      } catch {
        continue;
      }
      if (want.some((w) => l.startsWith(w))) out.push(l);
    }
    return out;
  });
  t.check(
    `${label} : visites sans prix (exposition, courses, plein, bowling)`,
    res.length >= 4 && res.every((l) => !l.includes('🪙')),
    res.join(' | '),
  );
  // le musée, sans un sou
  const door = await page.evaluate(() => {
    const ctx = window.__village.ctx;
    const it = ctx.interactables.find((i) => {
      try {
        return i.label()?.startsWith("Visiter l'exposition");
      } catch {
        return false;
      }
    });
    return it ? { x: it.pos.x, z: it.pos.z } : null;
  });
  await teleport(page, door.x, door.z + 1);
  await interact(page, "Visiter l'exposition");
  t.check(
    `${label} : on visite le musée sans aucune pièce`,
    await waitFor(page, () =>
      window.__village.ctx.game.exportVisited().some((v) => v.id === 'museum'),
    ),
  );
}

export default async function (browser, t) {
  const p = await newPage(browser, t, 'Vie');
  await openOffline(p);
  const list = await npcs(p);
  t.check('des dizaines d’habitants', list.length > 60, String(list.length));

  // ---------- apparence et sexe ----------
  const wrong = [];
  for (const n of list) {
    const first = n.name.split(/\s+/)[0];
    const want = TITLES_F.includes(first)
      ? 'f'
      : TITLES_M.includes(first)
        ? 'm'
        : (KNOWN[first] ?? null);
    if (!want) continue;
    const isF = n.model.includes('female');
    if ((want === 'f') !== isF) wrong.push(`${n.name} (${n.role}) : ${n.model}`);
  }
  t.check(
    'chaque habitant a l’apparence de son sexe (Mme → femme, M. → homme)',
    wrong.length === 0,
    wrong.join(' | '),
  );

  // ---------- regards ----------
  const by = (name) => list.find((n) => n.name === name);
  const raymond = by('Raymond');
  t.check(
    'le chef de gare regarde son guichet (+z)',
    raymond && angle(raymond.yaw, 0) < 0.2,
    JSON.stringify(raymond),
  );
  t.check('il n’est pas enfoncé dans le sol', raymond && raymond.y >= 0.15, String(raymond?.y));
  const fernand = by('Fernand');
  t.check(
    'le forain de la grande roue regarde les visiteurs (+z)',
    fernand && angle(fernand.yaw, 0) < 0.2,
    JSON.stringify(fernand),
  );
  // étals côté église : tournés vers le sapin (centre de la place en z = -50)
  const stalls = ['Gilles', 'Odile'].map(by);
  t.check(
    'les deux étals près de l’église regardent la grande place',
    stalls.every((n) => n && Math.cos(n.yaw) * (-50 - n.z) > 0),
    JSON.stringify(stalls.map((n) => n && [n.z.toFixed(1), n.yaw.toFixed(2)])),
  );

  // ---------- skateurs sur leurs planches ----------
  await teleport(p, -28, -340);
  await sleep(1500);
  const ride0 = (await npcs(p)).filter((n) => ['Lucas', 'Clara'].includes(n.name));
  await sleep(2500);
  const ride1 = (await npcs(p)).filter((n) => ['Lucas', 'Clara'].includes(n.name));
  const boards = await p.evaluate(() => {
    const out = [];
    window.__village.ctx.scene.traverse((o) => {
      const g = o.geometry?.parameters;
      if (o.isMesh && g && Math.abs(g.width - 0.25) < 1e-6 && Math.abs(g.depth - 0.9) < 1e-6) {
        const w = o.getWorldPosition(o.position.clone());
        out.push({ x: w.x, y: w.y, z: w.z });
      }
    });
    return out;
  });
  const onBoard = ride1.every((n) =>
    boards.some((b) => Math.hypot(b.x - n.x, b.z - n.z) < 0.3 && n.y >= b.y),
  );
  const moving = ride1.every((n, i) => Math.hypot(n.x - ride0[i].x, n.z - ride0[i].z) > 0.5);
  t.check(
    'deux skateurs, chacun debout sur une planche',
    ride1.length === 2 && boards.length === 2 && onBoard,
    JSON.stringify({ ride1, boards }),
  );
  t.check(
    'ils roulent avec elle',
    moving,
    JSON.stringify(ride0.map((n, i) => [n.x.toFixed(1), ride1[i].x.toFixed(1)])),
  );

  // ---------- coin promo du supermarché : plus de chariots ----------
  const promo = await p.evaluate(async () => {
    const ctx = window.__village.ctx;
    ctx.interiors['enter'](ctx.interiors.doors.find((d) => d.key === 'civic:supermarket'));
    await new Promise((r) => setTimeout(r, 2500));
    const room = ctx.interiors.inside?.room;
    if (!room) return null;
    // la pièce est fusionnée en quelques maillages : on reconnaît le présentoir (1,6 m) à sa collision, à la place
    // de celle des chariots (1 m), dans le coin à gauche de l'entrée (x = -10,25 ; z = +5,8)
    const x = room.ox - 10.25,
      z = room.oz + 5.8;
    const here = ctx.colliders.boxes.filter(
      (b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ,
    );
    const display = here.some((b) => Math.abs(b.top - 1.6) < 0.05);
    const carts = here.some((b) => Math.abs(b.top - 1) < 0.05);
    ctx.interiors.exit();
    return { display, carts, tops: here.map((b) => b.top) };
  });
  t.check(
    'supermarché : présentoir de promotions au lieu des chariots',
    promo && promo.display && !promo.carts,
    JSON.stringify(promo),
  );
  await waitFor(p, () => !window.__village.ctx.interiors.inside, null, 8000);

  await freeVisits(p, t, 'PC');
  t.checkNoErrors();
  await p.close();

  // ---------- téléphone ----------
  const m = await newPage(browser, t, 'VieM', 'iPhone 13 landscape');
  await openOffline(m);
  await freeVisits(m, t, 'mobile');
  // l'invite de visite s'affiche au doigt, sans prix
  const prompt = await m.evaluate(() => document.querySelector('.prompt')?.textContent ?? '');
  t.check('mobile : invite de visite sans prix', !prompt.includes('🪙'), prompt);
  t.checkNoErrors();
  await m.close();
}
