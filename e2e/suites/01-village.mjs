// Deux joueurs dans le village : arrivée, se voir, discuter, guide des premiers pas, son, compteur de performance.
import { RUN, holdKey, join, newPage, shot, sleep, teleport, waitFor } from '../lib.mjs';

export default async function (browser, t) {
  const A = `Ana${RUN}`;
  const B = `Ben${RUN}`;
  const a = await newPage(browser, t, A);
  const b = await newPage(browser, t, B);
  await join(a, A);
  t.check(
    'guide « Premiers pas » affiché à la première visite',
    await a.evaluate(() => !!document.querySelector('.guide')),
  );
  await join(b, B);
  await teleport(a, 60, -50, 90);
  await teleport(b, 64, -50, 270);
  t.check(
    'Ben voit Ana (avatar distant)',
    await waitFor(
      b,
      (n) => window.__village.multiplayer.remote.positions().some((p) => p.name === n),
      A,
    ),
  );
  await a.evaluate(() => window.__village.multiplayer.ui.onSend('Bonjour Ben !'));
  t.check(
    'le message de chat arrive',
    await waitFor(b, () =>
      [...document.querySelectorAll('.rv-chat *')].some((e) =>
        e.textContent?.includes('Bonjour Ben !'),
      ),
    ),
  );
  t.check(
    'l’étape « dire bonjour » du guide est cochée',
    await a.evaluate(() =>
      [...document.querySelectorAll('.guide-step.done')].some((e) =>
        e.textContent.includes('bonjour'),
      ),
    ),
  );

  // son : M fait défiler musique → son seul → silence → tout
  await a.mouse.click(500, 300);
  await sleep(500);
  const labels = [];
  for (let i = 0; i < 3; i++) {
    const before = await a.evaluate(() => localStorage.getItem('rivecourt.sound') ?? '');
    await holdKey(a, 'KeyM', 900);
    // le rendu logiciel est lent : attendre que le réglage enregistré change avant de lire le message
    await waitFor(a, (b) => (localStorage.getItem('rivecourt.sound') ?? '') !== b, before, 8000);
    await sleep(300);
    labels.push(await a.evaluate(() => document.getElementById('toast').textContent));
  }
  t.check(
    'M : son et musique',
    labels[0]?.includes('sans musique') &&
      labels[1]?.includes('coupé') &&
      labels[2]?.includes('musique'),
    labels.join(' | '),
  );

  // compteur de performance (?debug)
  await sleep(1500);
  const perf = await a.evaluate(() => window.__village.perf?.stats);
  t.check(
    'compteur de performance : images, dessins, triangles',
    perf && perf.fps > 0 && perf.calls > 0 && perf.triangles > 0,
    JSON.stringify(perf),
  );
  // garde-fou : la scène ne doit pas exploser (le village fusionne sa géométrie statique)
  t.check(
    'scène raisonnable (moins de 1500 dessins par image)',
    perf && perf.calls < 1500,
    String(perf?.calls),
  );
  t.check(
    'le bouton « Admin +20 » est masqué en ligne',
    await a.evaluate(() => getComputedStyle(document.getElementById('admin')).display === 'none'),
  );
  await shot(a, 'village.png');
}
