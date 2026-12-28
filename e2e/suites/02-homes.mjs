// Maisons : emménager, décorer, recevoir une visite, déménager (meubles rendus), quitter, reprendre une maison.
import { RUN, interact, join, newPage, send, shot, sleep, teleport, waitFor } from '../lib.mjs';

/** Emplacement (pancarte « à louer » / boîte aux lettres) devant la porte d'une parcelle. */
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

const count = (page, id) =>
  page.evaluate(
    (id) =>
      window.__village.multiplayer.inventory
        .filter((s) => s.id === id)
        .reduce((n, s) => n + s.qty, 0),
    id,
  );

export default async function (browser, t) {
  const A = `Hel${RUN}`;
  const B = `Vic${RUN}`;
  const a = await newPage(browser, t, A);
  const b = await newPage(browser, t, B);
  a.on('dialog', (d) => d.accept()); // confirmations (déménager, quitter)
  await join(a, A);
  await join(b, B);
  const plots = await a.evaluate(() => {
    const v = window.__village;
    const taken = new Set([...(v.multiplayer.homes.summaries?.keys() ?? [])]);
    return v.ctx.interiors.doors
      .filter((d) => d.plot !== undefined && !taken.has(d.plot))
      .map((d) => d.plot);
  });
  t.check('des maisons libres existent', plots.length >= 2, String(plots.length));
  const [p1, p2] = plots;

  // emménager
  const s1 = await spotOf(a, p1);
  await teleport(a, s1.x, s1.z);
  const lbl = await interact(a, 'Emménager ici');
  t.check('invite « Emménager ici (gratuit) »', !!lbl, String(lbl));
  t.check(
    'Hel habite la maison',
    await waitFor(a, (p) => window.__village.multiplayer.homes.myPlot === p, p1),
  );
  t.check(
    'kit de meubles reçu',
    await waitFor(a, () => window.__village.multiplayer.inventory.some((s) => s.id === 'bed')),
  );
  t.check(
    'Vic voit l’écriteau',
    await waitFor(b, (p) => window.__village.multiplayer.homes.summaries.has(p), p1),
  );

  // décorer (pose envoyée directement : viser au sol est trop lent en rendu logiciel)
  await send(a, { t: 'place', item: 'bed', x: 4, z: 2, rot: 0 });
  t.check(
    'lit posé (retiré des poches)',
    await waitFor(a, () => !window.__village.multiplayer.inventory.some((s) => s.id === 'bed')),
  );

  // entrer chez soi puis passer en mode décoration (touche F)
  const door = await a.evaluate((p) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === p);
    return { x: d.pos.x + d.out.x * 0.6, z: d.pos.z + d.out.z * 0.6 };
  }, p1);
  await teleport(a, door.x, door.z);
  const enter = await interact(a, 'Rentrer chez soi');
  t.check('invite « Rentrer chez soi »', !!enter, String(enter));
  t.check(
    'Hel est chez elle',
    await waitFor(
      a,
      (p) =>
        window.__village.multiplayer.homes.currentPlot === p &&
        window.__village.multiplayer.homes.atOwnHome,
      p1,
      15000,
    ),
  );
  await sleep(1500);
  await a.keyboard.press('KeyF');
  t.check(
    'mode décoration (F)',
    await waitFor(a, () => window.__village.multiplayer.homes.decorating, null, 5000),
  );
  await shot(a, 'home-decor.png');
  await a.keyboard.press('KeyF');
  await a.evaluate(() => window.__village.ctx.interiors.exit());
  await sleep(2500);

  // déménager : l'ancienne maison est libérée et le lit revient dans les poches
  const s2 = await spotOf(a, p2);
  await teleport(a, s2.x, s2.z);
  const mv = await interact(a, 'Déménager ici');
  t.check('invite « Déménager ici »', !!mv, String(mv));
  t.check(
    'déménagement : nouvelle maison',
    await waitFor(a, (p) => window.__village.multiplayer.homes.myPlot === p, p2),
  );
  t.check(
    'le lit est revenu dans les poches',
    (await count(a, 'bed')) === 1,
    String(await count(a, 'bed')),
  );
  t.check(
    'pas de second kit de bienvenue',
    (await count(a, 'chair')) === 2,
    String(await count(a, 'chair')),
  );
  t.check(
    'Vic voit l’ancienne maison libre et la nouvelle habitée',
    await waitFor(
      b,
      ([o, n]) => {
        const s = window.__village.multiplayer.homes.summaries;
        return !s.has(o) && s.has(n);
      },
      [p1, p2],
    ),
  );

  // quitter, puis reprendre l'ancienne
  await send(a, { t: 'release' });
  t.check(
    'quitter : plus de maison',
    await waitFor(a, () => window.__village.multiplayer.homes.myPlot === null),
  );
  await teleport(a, s1.x, s1.z);
  t.check(
    'reprendre une maison après l’avoir quittée',
    !!(await interact(a, 'Emménager ici')) &&
      (await waitFor(a, (p) => window.__village.multiplayer.homes.myPlot === p, p1)),
  );
}
