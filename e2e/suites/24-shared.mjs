// Tout est commun : ce qu'un joueur voit, les autres le voient aussi. Une fusée tirée par Ana apparaît chez Ben, le
// meilleur tour du circuit entre au classement de tout le monde, et un événement (voleur…) se déroule chez les deux au
// même endroit. Ben joue sur téléphone.
import { RUN, join, newPage, sleep, teleport, waitFor } from '../lib.mjs';

export default async function (browser, t) {
  const A = `Ana${RUN}`;
  const B = `Ben${RUN}`;
  const a = await newPage(browser, t, A);
  const b = await newPage(browser, t, B, 'iPhone 13 landscape');
  await join(a, A);
  await join(b, B, { tap: true });
  await teleport(a, 60, -40, 0);
  await teleport(b, 66, -40, 0);

  // ---------- effets du clic ----------
  await b.evaluate(() => {
    window.__fx = [];
    window.__village.ctx.game.on('fx:remote', (m) => window.__fx.push(m.kind));
  });
  await a.evaluate(() => {
    const act = window.__village.actions;
    act.select(3); // fusée
    act.ready = 0;
    act.use();
  });
  t.check(
    'la fusée d’Ana est tirée chez Ben aussi',
    await waitFor(b, () => window.__fx.includes('rocket'), null, 10000),
    await b.evaluate(() => JSON.stringify(window.__fx)),
  );
  await a.evaluate(() => {
    const act = window.__village.actions;
    act.select(2); // confettis
    act.ready = 0;
    act.use();
  });
  t.check(
    'et ses confettis',
    await waitFor(b, () => window.__fx.includes('confetti'), null, 10000),
  );

  // ---------- classement commun du circuit ----------
  await a.evaluate(() => window.__village.ctx.game.emit('lap', 12.5));
  t.check(
    'le tour record d’Ana (12,5 s) est en tête du classement chez Ben',
    await waitFor(b, (n) => window.__village.race['leaderboard']()[0]?.name === n, A, 10000),
    await b.evaluate(() => JSON.stringify(window.__village.race['leaderboard']().slice(0, 3))),
  );
  // un nouveau venu le reçoit dès son arrivée
  const c = await newPage(browser, t, `Cal${RUN}`);
  await join(c, `Cal${RUN}`);
  t.check(
    'un nouveau venu voit le même classement',
    await waitFor(c, (n) => window.__village.race['leaderboard']()[0]?.name === n, A, 10000),
  );
  await c.close();

  // ---------- événements communs ----------
  for (const pg of [a, b])
    await pg.evaluate(() => {
      window.__ev = [];
      window.__village.ctx.game.on('event:shared', (m) => window.__ev.push(m.id));
    });
  await a.evaluate(() => window.__village.ctx.randomEvents.trigger('rainbow'));
  t.check(
    'un événement lancé chez Ana se déroule aussi chez Ben',
    await waitFor(b, () => window.__village.ctx.randomEvents.name === 'rainbow', null, 10000),
    await b.evaluate(
      () => `${window.__village.ctx.randomEvents.name} ${JSON.stringify(window.__ev)}`,
    ),
  );
  t.check(
    'et chez Ana',
    await waitFor(a, () => window.__village.ctx.randomEvents.name === 'rainbow', null, 5000),
  );
  await sleep(500);
  t.checkNoErrors();
  await a.close();
  await b.close();
}
