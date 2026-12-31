// Le voleur s'attrape : en ligne (où l'événement part de la place du village pour tout le monde), s'approcher de lui
// affiche « Attraper le voleur » et E l'attrape (il rend le sac : +4 pièces). Au téléphone, le bouton de l'invite fait
// la même chose. Le journal de quêtes (J) rend la souris et fige la caméra.
import { RUN, holdKey, join, newPage, sleep, waitFor } from '../lib.mjs';

/** Position et cap du voleur (son interaction « Attraper le voleur »), ou null. */
const thief = (page) =>
  page.evaluate(() => {
    const it = window.__village.ctx.interactables.find((i) => {
      try {
        return (i.label() ?? '').includes('Attraper le voleur');
      } catch {
        return false;
      }
    });
    return it ? { x: it.pos.x, z: it.pos.z } : null;
  });

/** Lance le voleur, s'en approche par derrière et l'attrape avec `grab` ; renvoie ce qui s'est passé. */
async function chase(page, t, label, grab) {
  await page.evaluate(() => {
    // toute invite affichée pendant la poursuite (la boucle du jeu est lente en rendu logiciel)
    window.__prompts = [];
    const el = document.getElementById('prompt');
    new MutationObserver(() => window.__prompts.push(el.textContent)).observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    window.__caught = 0;
    window.__village.ctx.game.on('thief:caught', () => window.__caught++);
  });
  const coins0 = await page.evaluate(() => window.__village.ctx.game.coins);
  await page.evaluate(() => window.__village.ctx.randomEvents.trigger('thief'));
  t.check(
    `${label} : le voleur apparaît`,
    await waitFor(page, () => window.__village.ctx.randomEvents.name === 'thief', null, 15000),
  );
  for (let i = 0; i < 12 && !(await page.evaluate(() => window.__caught)); i++) {
    const a = await thief(page);
    if (!a) break;
    await sleep(150);
    const b = (await thief(page)) ?? a;
    // derrière lui, à 3 m, dans le sens de sa course (assez près pour E, trop loin pour le contact)
    const dx = b.x - a.x,
      dz = b.z - a.z,
      n = Math.hypot(dx, dz) || 1;
    await page.evaluate(
      ([x, z]) => {
        const v = window.__village;
        v.teleport(x, z, 0);
        v.multiplayer.sendPosition?.(true);
      },
      [b.x - (dx / n) * 3, b.z - (dz / n) * 3],
    );
    await sleep(60);
    await grab();
    await sleep(500);
  }
  const prompts = await page.evaluate(() => window.__prompts);
  t.check(
    `${label} : tout près, l’invite propose « Attraper le voleur »`,
    prompts.some((p) => p.includes('Attraper le voleur')),
    JSON.stringify(prompts.slice(-5)),
  );
  t.check(
    `${label} : le voleur est attrapé`,
    await waitFor(page, () => window.__caught > 0, null, 5000),
  );
  t.check(
    `${label} : il rend le sac (+4 pièces)`,
    await waitFor(page, (c) => window.__village.ctx.game.coins >= c + 4, coins0, 8000),
  );
}

export default async function (browser, t) {
  // ---------- PC, en ligne ----------
  const A = `Vol${RUN}`;
  const a = await newPage(browser, t, A);
  await join(a, A);
  await chase(a, t, 'PC', () => holdKey(a, 'KeyE', 250));

  // journal de quêtes : souris rendue, caméra figée, Échap le referme sans ouvrir la pause
  await holdKey(a, 'KeyJ', 250);
  t.check(
    'J : le journal s’ouvre et retient la souris',
    await waitFor(
      a,
      () =>
        window.__village.ctx.hud.journalOpen && window.__pointer.debug().holds.includes('journal'),
      null,
      8000,
    ),
  );
  const look = await a.evaluate(async () => {
    const pl = window.__village.player;
    const y0 = pl.yaw;
    for (let i = 0; i < 6; i++) {
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, bubbles: true }));
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 1200));
    return {
      y0,
      y1: pl.yaw,
      locked: document.pointerLockElement === document.getElementById('app'),
    };
  });
  t.check(
    '…la souris est libre et ne tourne plus la caméra',
    !look.locked && Math.abs(look.y1 - look.y0) < 0.01,
    JSON.stringify(look),
  );
  // la molette fait défiler le journal (il reçoit la souris, le jeu ne la prend pas)
  const box = await a.evaluate(() => {
    const el = document.querySelector('.hud .journal');
    // assez de contenu pour défiler, même sur un grand écran
    for (let i = 0; i < 30; i++)
      el.append(Object.assign(document.createElement('p'), { textContent: '…' }));
    el.scrollTop = 0;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2,
      y = r.top + r.height / 2;
    return { x, y, hit: el.contains(document.elementFromPoint(x, y)) };
  });
  t.check('le journal reçoit la souris (pas le jeu dessous)', box.hit, JSON.stringify(box));
  await a.mouse.move(box.x, box.y);
  await a.mouse.wheel({ deltaY: 300 });
  await sleep(600);
  const down = await a.evaluate(() => document.querySelector('.hud .journal').scrollTop);
  await a.mouse.wheel({ deltaY: -300 });
  await sleep(600);
  const up = await a.evaluate(() => document.querySelector('.hud .journal').scrollTop);
  t.check(
    'molette : le journal défile vers le bas puis vers le haut',
    down > 0 && up < down,
    `${down} → ${up}`,
  );
  await a.keyboard.press('Escape');
  t.check(
    'Échap referme le journal, sans menu pause',
    await waitFor(
      a,
      () =>
        !window.__village.ctx.hud.journalOpen &&
        !window.__village.pause.isOpen &&
        window.__pointer.debug().holds.length === 0,
      null,
      5000,
    ),
  );
  t.checkNoErrors();
  await a.close();

  // ---------- téléphone : le bouton de l'invite attrape le voleur ----------
  const M = `Volm${RUN}`;
  const m = await newPage(browser, t, M, 'iPhone 13 landscape');
  await join(m, M, { tap: true });
  await chase(m, t, 'mobile', async () => {
    const ok = await m.evaluate(() => {
      const el = document.querySelector('.prompt');
      return !!el && el.textContent.includes('Attraper') && getComputedStyle(el).opacity !== '0';
    });
    if (ok) await m.tap('.prompt').catch(() => undefined);
  });
  t.checkNoErrors();
  await m.close();
}
