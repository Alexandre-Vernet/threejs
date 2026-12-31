// Décoration : déplacer un meuble déjà posé (sans passer par les poches) et faire défiler les meubles à la molette.
import { RUN, interact, join, newPage, send, sleep, teleport, waitFor } from '../lib.mjs';

const freePlot = (page) =>
  page.evaluate(() => {
    const taken = new Set([...window.__village.multiplayer.homes.summaries.keys()]);
    for (let p = 53; p >= 32; p--) if (!taken.has(p)) return p;
    return null;
  });

const spotOf = (page, plot) =>
  page.evaluate((plot) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === plot);
    const right = { x: d.out.z, z: -d.out.x };
    return {
      spot: {
        x: d.pos.x + right.x * 2.1 + d.out.x * 1.2,
        z: d.pos.z + right.z * 2.1 + d.out.z * 1.2,
      },
      door: { x: d.pos.x + d.out.x * 0.6, z: d.pos.z + d.out.z * 0.6 },
    };
  }, plot);

async function claimAndEnter(page, plot) {
  const s = await spotOf(page, plot);
  await teleport(page, s.spot.x, s.spot.z);
  await interact(page, 'Emménager');
  await waitFor(page, (p) => window.__village.multiplayer.homes.myPlot === p, plot);
  for (let k = 0; k < 3; k++) {
    await teleport(page, s.door.x, s.door.z);
    await interact(page, 'Rentrer chez soi');
    const ok = await waitFor(
      page,
      (p) =>
        window.__village.multiplayer.homes.atOwnHome &&
        window.__village.multiplayer.homes.currentPlot === p,
      plot,
      15000,
    );
    if (ok) return true;
  }
  return false;
}

const homes = (page, fn, arg) =>
  page.evaluate(
    ({ fn, arg }) =>
      new Function('h', 'arg', `return (${fn})(h, arg)`)(window.__village.multiplayer.homes, arg),
    { fn: fn.toString(), arg },
  );
const piece = (page, plot, id) =>
  homes(page, (h, [plot, id]) => h.views.get(plot).furniture.find((f) => f.id === id) ?? null, [
    plot,
    id,
  ]);

export default async function (browser, t) {
  const A = `Dmv${RUN}`;
  const a = await newPage(browser, t, A);
  await join(a, A);
  const PLOT = await freePlot(a);
  t.check('une parcelle libre', PLOT !== null, String(PLOT));
  t.check('chez soi', await claimAndEnter(a, PLOT));
  // un meuble posé à la main (le kit de bienvenue donne lit, table, chaises, lampe)
  await send(a, { t: 'place', item: 'table', x: 3, z: 3, rot: 0 });
  await waitFor(
    a,
    (plot) => window.__village.multiplayer.homes.views.get(plot).furniture.length === 1,
    PLOT,
    10000,
  );
  await a.keyboard.press('KeyF');
  t.check(
    'mode décoration',
    await waitFor(a, () => window.__village.multiplayer.homes.decorating, null, 8000),
  );
  // pendant la décoration, la souris reste libre : on vise avec le curseur, sans « Cliquez pour jouer »
  const free = await a.evaluate(() => ({
    locked: document.pointerLockElement === document.getElementById('app'),
    free: window.__village.input.freeCursor,
    start: !document.getElementById('start').classList.contains('hidden'),
  }));
  t.check(
    'décoration : curseur libre, pas de pancarte',
    !free.locked && free.free && !free.start,
    JSON.stringify(free),
  );

  // ---------- molette : on fait défiler les meubles à poser ----------
  const wheel = (deltaY, shiftKey = false) =>
    a.evaluate(
      ([deltaY, shiftKey]) =>
        document
          .getElementById('app')
          .dispatchEvent(
            new WheelEvent('wheel', { deltaY, shiftKey, bubbles: true, cancelable: true }),
          ),
      [deltaY, shiftKey],
    );
  const selected = () => homes(a, (h) => h.selected);
  const first = await selected();
  await wheel(100);
  const second = await selected();
  t.check(
    'molette vers le bas : meuble suivant',
    !!second && second !== first,
    `${first} → ${second}`,
  );
  await sleep(500);
  await wheel(-100);
  t.check('molette vers le haut : meuble précédent', (await selected()) === first);
  await sleep(500);
  await wheel(-100);
  const last = await selected();
  t.check('la molette boucle sur la liste', !!last && last !== first, `${first} … ${last}`);
  await sleep(500);
  const groupBefore = await homes(a, (h) => h.decorGroup);
  await wheel(100, true);
  t.check('Maj + molette : rayon suivant', (await homes(a, (h) => h.decorGroup)) !== groupBefore);
  await homes(a, (h) => ((h.decorGroup = 'all'), h.refreshDecorPanel()));
  await sleep(300);
  const panelText = await a.evaluate(
    () => document.querySelector('.rv-decor-hint')?.textContent ?? '',
  );
  t.check(
    'l’aide du panneau cite la molette et le clic droit',
    /molette/.test(panelText) && /clic droit/.test(panelText),
    panelText,
  );

  // ---------- mode déplacer ----------
  const moveBtn = () =>
    a.evaluate(() => {
      const b = [...document.querySelectorAll('.rv-decor-items button')].find((x) =>
        x.textContent.includes('Déplacer'),
      );
      return b ? { on: b.classList.contains('on') } : null;
    });
  t.check('bouton « Déplacer un meuble » dans le panneau', !!(await moveBtn()));
  await a.evaluate(() =>
    [...document.querySelectorAll('.rv-decor-items button')]
      .find((x) => x.textContent.includes('Déplacer'))
      .click(),
  );
  t.check(
    'le mode déplacer s’active',
    (await homes(a, (h) => h.moveMode)) && (await moveBtn())?.on,
  );
  t.check(
    '…et l’aide dit de saisir un meuble',
    /saisir/.test(
      await a.evaluate(() => document.querySelector('.rv-decor-hint')?.textContent ?? ''),
    ),
  );

  // ---------- saisir le meuble : l'original disparaît, on peut renoncer ----------
  const table = await piece(a, PLOT, 'table');
  t.check('la table est posée', !!table && table.x === 3 && table.z === 3, JSON.stringify(table));
  const hidden = () =>
    homes(
      a,
      (h, uid) =>
        h.roots
          .get(h.currentPlot)
          .children.filter((g) => g.userData.uid === uid)
          .every((g) => !g.visible),
      table.uid,
    );
  await homes(a, (h, uid) => h.grab(h.views.get(h.currentPlot), uid), table.uid);
  t.check(
    'en main : le meuble d’origine est masqué',
    (await hidden()) && (await homes(a, (h) => !!h.holding)),
  );
  t.check(
    '…et l’aide le dit',
    /en main/.test(
      await a.evaluate(() => document.querySelector('.rv-decor-hint')?.textContent ?? ''),
    ),
  );
  await homes(a, (h) => h.cancelHold());
  t.check(
    'renoncer : il reste à sa place, de nouveau visible',
    !(await hidden()) && (await piece(a, PLOT, 'table')).x === 3,
  );

  // ---------- le déplacer pour de bon : le fantôme suit le regard, un clic le repose ----------
  const poches = await a.evaluate(() => JSON.stringify(window.__village.multiplayer.inventory));
  await homes(a, (h, uid) => h.grab(h.views.get(h.currentPlot), uid), table.uid);
  // on regarde le sol au milieu de la pièce, loin du meuble
  const room = await homes(a, (h) => ({
    ox: h.kits.get(h.currentPlot).ox,
    oz: h.kits.get(h.currentPlot).oz,
    w: h.kits.get(h.currentPlot).w,
    d: h.kits.get(h.currentPlot).d,
  }));
  await a.evaluate(([x, z]) => window.__village.teleport(x, z, 0, -40), [room.ox + 2, room.oz + 2]);
  // le curseur au milieu du jeu : c'est lui qui vise (plus le centre de l'écran)
  const mid = await a.evaluate(() => {
    const r = document.getElementById('app').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await a.mouse.move(mid.x - 5, mid.y - 5);
  await a.mouse.move(mid.x, mid.y);
  const ghost = await (async () => {
    for (let i = 0; i < 12; i++) {
      await sleep(1500);
      const g = await homes(a, (h) => ({
        visible: h.ghost.visible,
        x: h.ghost.position.x,
        z: h.ghost.position.z,
        ok: h.footprintPlane.material.color.getHex() === 0x4cd964,
      }));
      if (g.visible && g.ok) return g;
    }
    return null;
  })();
  t.check('un fantôme vert montre où le meuble ira', !!ghost, JSON.stringify(ghost));
  if (ghost) {
    // case visée : le fantôme est centré sur l'emprise de la table (1 × 1 ou plus selon le modèle)
    const fp = await homes(a, (h) => ({ w: 2, d: 1, rot: h.rot }));
    const expectX = Math.round(ghost.x - room.ox + room.w / 2 - (fp.rot % 2 ? fp.d : fp.w) / 2);
    const expectZ = Math.round(ghost.z - room.oz + room.d / 2 - (fp.rot % 2 ? fp.w : fp.d) / 2);
    await a.mouse.click(mid.x, mid.y);
    t.check(
      'un clic repose la table à la nouvelle place',
      await waitFor(
        a,
        ([plot, x, z]) => {
          const f = window.__village.multiplayer.homes.views
            .get(plot)
            .furniture.find((p) => p.id === 'table');
          return f.x === x && f.z === z;
        },
        [PLOT, expectX, expectZ],
        20000,
      ),
      JSON.stringify({ attendu: [expectX, expectZ], table: await piece(a, PLOT, 'table') }),
    );
  }
  t.check(
    'plus rien en main',
    await waitFor(a, () => !window.__village.multiplayer.homes.holding, null, 8000),
  );
  t.check(
    'les poches n’ont pas bougé',
    (await a.evaluate(() => JSON.stringify(window.__village.multiplayer.inventory))) === poches,
  );
  t.check(
    'toujours un seul meuble posé (rien de dupliqué)',
    (await homes(a, (h) => h.views.get(h.currentPlot).furniture.length)) === 1,
  );

  t.check(
    'le clic ne reprend pas la souris (on reste en curseur libre)',
    await a.evaluate(() => document.pointerLockElement !== document.getElementById('app')),
  );

  // le pointeur ailleurs sur l'écran : le fantôme le suit
  const ghostAt = () => homes(a, (h) => [h.ghost.position.x, h.ghost.position.z]);
  await homes(a, (h, uid) => h.grab(h.views.get(h.currentPlot), uid), table.uid);
  await sleep(2500);
  const g1 = await ghostAt();
  // un point du jeu dégagé (pas sous un panneau de l'interface)
  const spot = await a.evaluate(
    ([x, y]) => {
      const app = document.getElementById('app');
      for (const [dx, dy] of [
        [-160, 40],
        [160, 40],
        [-120, -60],
        [120, -60],
        [-200, 0],
        [0, 80],
      ])
        if (document.elementFromPoint(x + dx, y + dy) === app) return { x: x + dx, y: y + dy };
      return { x, y };
    },
    [mid.x, mid.y],
  );
  await a.mouse.move(spot.x, spot.y);
  await sleep(3000);
  const g2 = await ghostAt();
  t.check(
    'le fantôme suit le curseur',
    Math.hypot(g2[0] - g1[0], g2[1] - g1[1]) > 0.8,
    JSON.stringify([g1, g2]),
  );

  // clic droit maintenu et glissé : la vue tourne, le meuble reste en main
  const yaw0 = await a.evaluate(() => window.__village.player.yaw);
  await a.mouse.down({ button: 'right' });
  for (let i = 1; i <= 6; i++) {
    await a.mouse.move(spot.x + (spot.x < mid.x ? i : -i) * 25, spot.y);
    await sleep(300);
  }
  await sleep(1500);
  await a.mouse.up({ button: 'right' });
  await sleep(800);
  const yaw1 = await a.evaluate(() => window.__village.player.yaw);
  t.check(
    'clic droit glissé : la vue tourne',
    Math.abs(yaw1 - yaw0) > 0.05,
    `${yaw0.toFixed(2)} → ${yaw1.toFixed(2)}`,
  );
  t.check('…sans lâcher le meuble en main', await homes(a, (h) => !!h.holding));

  // Échap : lâche le meuble en main ; encore Échap : fin de la décoration (jamais le menu pause)
  await a.keyboard.press('Escape');
  t.check(
    'Échap : abandonne le meuble en main',
    await waitFor(a, () => !window.__village.multiplayer.homes.holding, null, 8000),
  );
  t.check(
    '…toujours en décoration, sans menu pause',
    await a.evaluate(
      () => window.__village.multiplayer.homes.decorating && !window.__village.pause.isOpen,
    ),
  );
  // clic droit bref avec un meuble en main : il est abandonné aussi
  await homes(a, (h, uid) => h.grab(h.views.get(h.currentPlot), uid), table.uid);
  await a.mouse.click(spot.x, spot.y, { button: 'right' });
  t.check(
    'clic droit : abandonne le meuble en main',
    await waitFor(a, () => !window.__village.multiplayer.homes.holding, null, 8000),
  );
  await a.keyboard.press('Escape');
  t.check(
    'Échap : sort d’abord du mode « Déplacer »',
    await waitFor(
      a,
      () =>
        !window.__village.multiplayer.homes.moveMode &&
        window.__village.multiplayer.homes.decorating,
      null,
      8000,
    ),
  );
  await a.keyboard.press('Escape');
  t.check(
    'Échap : fin de la décoration, sans ouvrir le menu pause',
    await waitFor(
      a,
      () => !window.__village.multiplayer.homes.decorating && !window.__village.pause.isOpen,
      null,
      8000,
    ),
  );
  t.check(
    '…et le curseur libre est rendu',
    await a.evaluate(() => !window.__village.input.freeCursor),
  );
  await a.close();

  // ---------- téléphone ----------
  const M = `Dmm${RUN}`;
  const m = await newPage(browser, t, M, 'iPhone 13 landscape');
  m.on('dialog', (d) => d.accept());
  await join(m, M, { tap: true });
  const plotM = await freePlot(m);
  t.check('mobile : chez soi', await claimAndEnter(m, plotM));
  await send(m, { t: 'place', item: 'table', x: 3, z: 3, rot: 0 });
  await waitFor(
    m,
    (plot) => window.__village.multiplayer.homes.views.get(plot).furniture.length === 1,
    plotM,
    10000,
  );
  await m.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })));
  t.check(
    'mobile : mode décoration',
    await waitFor(m, () => window.__village.multiplayer.homes.decorating, null, 8000),
  );
  await sleep(1200);
  const btn = await m.evaluate(() => {
    const b = [...document.querySelectorAll('.rv-decor-items button')].find((x) =>
      x.textContent.includes('Déplacer'),
    );
    const r = b?.getBoundingClientRect();
    return r
      ? {
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
        }
      : null;
  });
  t.check(
    'mobile : « Déplacer un meuble » est dans la bande, visible',
    !!btn && btn.inside,
    JSON.stringify(btn),
  );
  if (btn) {
    await m.touchscreen.tap(btn.x, btn.y);
    t.check(
      'mobile : un toucher active le mode déplacer',
      await waitFor(m, () => window.__village.multiplayer.homes.moveMode, null, 6000),
    );
    t.check(
      'mobile : l’aide parle du bouton Poser',
      /🛋️/.test(
        await m.evaluate(() => document.querySelector('.rv-decor-hint')?.textContent ?? ''),
      ),
    );
  }
}
