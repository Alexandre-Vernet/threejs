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

  // son : M ouvre le menu des volumes (le détail est dans la suite 09-drive-sound) ; Maj+M coupe tout
  await a.mouse.click(500, 300);
  await sleep(500);
  await holdKey(a, 'KeyM', 900);
  t.check(
    'M ouvre le menu du son',
    await waitFor(a, () => window.__village.soundPanel.isOpen, undefined, 8000),
  );
  await holdKey(a, 'KeyM', 900);
  t.check(
    'M le referme',
    await waitFor(a, () => !window.__village.soundPanel.isOpen, undefined, 8000),
  );
  await a.keyboard.down('ShiftLeft');
  await holdKey(a, 'KeyM', 900);
  await a.keyboard.up('ShiftLeft');
  t.check(
    'Maj+M coupe le son (réglage enregistré)',
    await waitFor(
      a,
      () => JSON.parse(localStorage.getItem('rivecourt.sound') ?? '{}').muted === true,
      undefined,
      8000,
    ),
  );
  await a.evaluate(() => window.__village.ctx.sfx.setMuted(false));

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
