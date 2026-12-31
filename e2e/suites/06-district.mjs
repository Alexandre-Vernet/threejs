// Quartier des Tilleuls : 22 logements (maisons, appartements, lofts, villas, château) gratuits, un seul par joueur.
import { RUN, interact, join, newPage, send, shot, sleep, teleport, waitFor } from '../lib.mjs';

const FIRST = 32; // parcelles 32 à 53 : le quartier (voir DISTRICT_PLOTS)
const CHATEAU = 53;
const FLAT = 38;
const VILLA = 49;

const spotOf = (page, plot) =>
  page.evaluate((plot) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === plot);
    if (!d) return null;
    const right = { x: d.out.z, z: -d.out.x };
    return {
      x: d.pos.x + right.x * 2.1 + d.out.x * 1.2,
      z: d.pos.z + right.z * 2.1 + d.out.z * 1.2,
    };
  }, plot);

const doorOf = (page, plot) =>
  page.evaluate((plot) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === plot);
    return { x: d.pos.x + d.out.x * 0.6, z: d.pos.z + d.out.z * 0.6 };
  }, plot);

const count = (page, id) =>
  page.evaluate(
    (id) =>
      window.__village.multiplayer.inventory
        .filter((s) => s.id === id)
        .reduce((n, s) => n + s.qty, 0),
    id,
  );

/** Entre par la porte d'une parcelle (plusieurs essais : le rendu logiciel est lent). */
async function enter(page, plot, prefix) {
  const door = await doorOf(page, plot);
  for (let k = 0; k < 3; k++) {
    await teleport(page, door.x, door.z);
    await interact(page, prefix);
    if (
      await waitFor(page, (p) => window.__village.multiplayer.homes.currentPlot === p, plot, 15000)
    )
      return true;
  }
  return false;
}

const roomSpec = (page) =>
  page.evaluate(() => {
    const s = window.__village.ctx.interiors.inside?.room.spec;
    return s ? { w: s.w, d: s.d, title: s.title } : null;
  });

export default async function (browser, t) {
  const A = `Cha${RUN}`;
  const B = `Voi${RUN}`;
  const a = await newPage(browser, t, A);
  const b = await newPage(browser, t, B);
  a.on('dialog', (d) => d.accept());
  await join(a, A);
  await join(b, B);

  const plots = await a.evaluate(
    (first) =>
      window.__village.ctx.interiors.doors
        .filter((d) => d.plot >= first)
        .map((d) => d.plot)
        .sort((x, y) => x - y),
    FIRST,
  );
  t.check(
    '22 logements dans le quartier (parcelles 32 à 53)',
    plots.length === 22 && plots[0] === FIRST && plots[21] === CHATEAU,
    plots.join(','),
  );

  // le château : gratuit, grande pièce
  const coins = await a.evaluate(() => window.__village.ctx.game.coins);
  const s1 = await spotOf(a, CHATEAU);
  await teleport(a, s1.x, s1.z);
  const lbl = await interact(a, 'Emménager ici');
  t.check('château : « Emménager ici (gratuit) »', lbl === 'Emménager ici (gratuit)', String(lbl));
  t.check(
    'Cha habite le château',
    await waitFor(a, (p) => window.__village.multiplayer.homes.myPlot === p, CHATEAU),
  );
  await sleep(1000);
  t.check(
    'gratuit : pas une pièce dépensée',
    (await a.evaluate(() => window.__village.ctx.game.coins)) === coins,
  );
  t.check('entrer dans le château', await enter(a, CHATEAU, 'Rentrer chez soi'));
  const spec = await roomSpec(a);
  t.check(
    'pièce du château : 30 × 20 m',
    spec?.w === 30 && spec?.d === 20 && spec?.title === 'Château',
    JSON.stringify(spec),
  );
  await send(a, { t: 'place', item: 'chair', x: 24, z: 15, rot: 0 });
  t.check(
    'meuble posé au fond du château (hors des limites d’une maison)',
    await waitFor(a, () =>
      window.__village.multiplayer.inventory.some((s) => s.id === 'chair' && s.qty === 1),
    ),
  );
  await a.evaluate(() =>
    window.__village.teleport(window.__village.player.pos.x, window.__village.player.pos.z, 0, -8),
  );
  await sleep(3000);
  await shot(a, 'district-chateau-inside.png');
  await a.evaluate(() => window.__village.ctx.interiors.exit());
  await sleep(2500);

  // visite : Vic entre chez Cha
  t.check(
    'Voi voit le château habité',
    await waitFor(b, (p) => window.__village.multiplayer.homes.summaries.has(p), CHATEAU),
  );
  t.check('Voi visite le château', await enter(b, CHATEAU, 'Entrer chez'));
  t.check('Voi est dans la même grande pièce', (await roomSpec(b))?.w === 30);
  await b.evaluate(() => window.__village.ctx.interiors.exit());
  await sleep(2500);

  // déménager dans un appartement : un seul logement, le meuble revient
  const s2 = await spotOf(a, FLAT);
  await teleport(a, s2.x, s2.z);
  t.check('appartement : « Déménager ici »', !!(await interact(a, 'Déménager ici')));
  t.check(
    'Cha habite l’appartement',
    await waitFor(a, (p) => window.__village.multiplayer.homes.myPlot === p, FLAT),
  );
  t.check('la chaise du château est revenue', (await count(a, 'chair')) === 2);
  t.check(
    'Voi voit le château libéré',
    await waitFor(
      b,
      ([o, n]) => {
        const s = window.__village.multiplayer.homes.summaries;
        return !s.has(o) && s.has(n);
      },
      [CHATEAU, FLAT],
    ),
  );
  t.check('entrer dans l’appartement', await enter(a, FLAT, 'Rentrer chez soi'));
  t.check('pièce de l’appartement : 12 × 9 m', (await roomSpec(a))?.w === 12);
  await a.evaluate(() => window.__village.ctx.interiors.exit());
  await sleep(2500);
  await send(a, { t: 'release' });
  await waitFor(a, () => window.__village.multiplayer.homes.myPlot === null);

  // vue d'ensemble et garde-fou de performance
  await a.evaluate(() => {
    const v = window.__village;
    v.player.canFly = () => true;
    v.player.flying = true;
    v.teleport(-60, 195, 125, -30, 70);
  });
  await sleep(8000);
  const perf = await a.evaluate(() => window.__village.perf?.stats);
  t.check(
    'vue du quartier : moins de 1500 dessins',
    perf && perf.calls < 1500,
    JSON.stringify(perf),
  );
  await shot(a, 'district-aerial.png');
  await a.evaluate(() => {
    window.__village.player.flying = false;
  });

  // ---------- téléphone : prendre une villa et la meubler au doigt ----------
  const p = await newPage(browser, t, 'tel', 'iPhone 13 landscape');
  p.on('dialog', (d) => d.accept());
  await join(p, `Vil${RUN}`, { tap: true });
  const sv = await spotOf(p, VILLA);
  await teleport(p, sv.x, sv.z);
  await waitFor(
    p,
    () => !document.querySelector('.b-interact').classList.contains('hidden'),
    null,
    8000,
  );
  await p.tap('.b-interact');
  t.check(
    'mobile : ✋ prend la villa',
    await waitFor(p, (pl) => window.__village.multiplayer.homes.myPlot === pl, VILLA),
  );
  const door = await doorOf(p, VILLA);
  let inside = false;
  for (let k = 0; k < 3 && !inside; k++) {
    await teleport(p, door.x, door.z);
    await waitFor(
      p,
      () => !document.querySelector('.b-interact').classList.contains('hidden'),
      null,
      8000,
    );
    await p.tap('.b-interact');
    inside = await waitFor(p, () => window.__village.multiplayer.homes.atOwnHome, null, 15000);
  }
  t.check('mobile : ✋ entre dans la villa', inside);
  t.check('pièce de la villa : 22 × 14 m', (await roomSpec(p))?.w === 22);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })));
  t.check(
    'mode décoration',
    await waitFor(p, () => window.__village.multiplayer.homes.decorating, null, 5000),
  );
  await sleep(800);
  const picked = await p.evaluate(() => {
    const btn = [...document.querySelectorAll('.rv-decor button')].find((e) =>
      e.textContent.includes('Table'),
    );
    btn?.click();
    return !!btn;
  });
  t.check('mobile : choisir la table', picked);
  // regard vers le sol, au milieu de la pièce
  await p.evaluate(() => {
    const v = window.__village;
    const r = v.ctx.interiors.inside.room;
    v.teleport(r.ox, r.oz + 3, 0, -35);
  });
  await sleep(3000);
  t.check(
    'bouton 🛋️ Poser',
    await p.evaluate(() => document.querySelector('.b-throw .lbl')?.textContent === 'Poser'),
  );
  let placed = false;
  for (let k = 0; k < 4 && !placed; k++) {
    await p.tap('.b-throw');
    placed = await waitFor(
      p,
      () => !window.__village.multiplayer.inventory.some((s) => s.id === 'table'),
      null,
      5000,
    );
  }
  t.check('mobile : la table est posée au doigt', placed);
  await shot(p, 'district-mobile-decor.png');
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })));
  await p.evaluate(() => window.__village.ctx.interiors.exit());
  await sleep(1500);
}
