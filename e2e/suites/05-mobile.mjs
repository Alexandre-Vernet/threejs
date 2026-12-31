// Téléphone (iPhone émulé, tactile) : tout ce qui se fait au clavier doit être accessible au doigt.
import { RUN, interact, join, newPage, shot, sleep, teleport, waitFor } from '../lib.mjs';

const menuItems = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('.touch-menu .menu-item')]
      .filter((e) => !e.hidden)
      .map((e) => e.textContent.trim()),
  );

async function openMenu(p) {
  await p.tap('.menu-btn');
  await sleep(600);
  return menuItems(p);
}

async function closeMenu(p) {
  await p.evaluate(() => document.querySelector('.touch-menu')?.classList.add('hidden'));
}

async function tapMenu(p, label) {
  await openMenu(p);
  const ok = await p.evaluate((label) => {
    const el = [...document.querySelectorAll('.touch-menu .menu-item')].find(
      (e) => !e.hidden && e.textContent.includes(label),
    );
    if (!el) return false;
    for (const type of ['touchstart', 'touchend'])
      el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true }));
    return true;
  }, label);
  await sleep(600);
  return ok;
}

export default async function (browser, t) {
  const p = await newPage(browser, t, 'mobile', 'iPhone 13 landscape');
  p.on('dialog', (d) => d.accept());
  await join(p, `Tel${RUN}`, { tap: true });
  t.check(
    'commandes tactiles actives',
    await p.evaluate(
      () => document.body.classList.contains('touch') && !!document.querySelector('.touch-ui'),
    ),
  );
  for (const [sel, what] of [
    ['.rv-chat-btn:not(.rv-q-pockets):not(.rv-q-players)', 'chat 💬'],
    ['.rv-q-pockets', 'poches 🎒'],
    ['.rv-q-players', 'joueurs 👥'],
  ])
    t.check(
      `bouton ${what} visible`,
      await p.evaluate((s) => {
        const e = document.querySelector(s);
        return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
      }, sel),
    );
  await p.tap('.rv-q-pockets');
  t.check(
    '🎒 ouvre les poches',
    await waitFor(p, () => window.__village.multiplayer.ui.pocketsOpen, null, 5000),
  );
  await shot(p, 'mobile-pockets.png');
  await p.evaluate(() => window.__village.multiplayer.ui.togglePockets(false));
  await p.tap('.rv-q-players');
  t.check(
    '👥 ouvre la liste des joueurs',
    await waitFor(p, () => !document.querySelector('.rv-players').hidden, null, 5000),
  );
  t.check(
    'le code de récupération y est accessible',
    await p.evaluate(() => /récupération/i.test(document.querySelector('.rv-players').textContent)),
  );
  await p.evaluate(() => window.__village.multiplayer.ui.togglePanel(false));

  let items = await openMenu(p);
  t.check(
    'menu ☰ : émotes et amis en ligne',
    items.some((i) => i.includes('Émotes')) && items.some((i) => i.includes('Amis')),
    items.join(' · '),
  );
  t.check('menu ☰ : pas de « Admin +20 » en ligne', !items.some((i) => i.includes('Admin')));
  t.check(
    'menu ☰ : pas de « Décorer » hors de chez soi',
    !items.some((i) => i.includes('Décorer')),
  );
  await closeMenu(p);
  t.check(
    '☰ Émotes ouvre la roue des émotes',
    (await tapMenu(p, 'Émotes')) &&
      (await waitFor(p, () => !document.querySelector('.rv-emotes').hidden, null, 5000)),
  );
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG' })));

  // chez soi : « Décorer ma maison » apparaît et fonctionne
  // une maison libre (les autres suites partagent le même serveur)
  const plot = await p.evaluate(() => {
    const v = window.__village;
    return v.ctx.interiors.doors.find(
      (d) => d.plot !== undefined && !v.multiplayer.homes.summaries.has(d.plot),
    ).plot;
  });
  await p.evaluate((plot) => window.__village.multiplayer.net.send({ t: 'claim', plot }), plot);
  await waitFor(p, (pl) => window.__village.multiplayer.homes.myPlot === pl, plot);
  const door = await p.evaluate((pl) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === pl);
    return { x: d.pos.x + d.out.x * 0.6, z: d.pos.z + d.out.z * 0.6 };
  }, plot);
  let home = false;
  for (let k = 0; k < 3 && !home; k++) {
    await teleport(p, door.x, door.z);
    await interact(p, 'Rentrer chez soi');
    home = await waitFor(p, () => window.__village.multiplayer.homes.atOwnHome, null, 15000);
  }
  t.check('entré chez soi', home);
  await sleep(1500);
  items = await openMenu(p);
  t.check(
    'menu ☰ chez soi : « Décorer ma maison »',
    items.some((i) => i.includes('Décorer')),
    items.join(' · '),
  );
  await closeMenu(p);
  t.check(
    '☰ Décorer active le mode décoration',
    (await tapMenu(p, 'Décorer')) &&
      (await waitFor(p, () => window.__village.multiplayer.homes.decorating, null, 5000)),
  );
  items = await openMenu(p);
  t.check(
    'en décoration : « Tourner le meuble » et « Terminer »',
    items.some((i) => i.includes('Tourner')) && items.some((i) => i.includes('Terminer')),
    items.join(' · '),
  );
  await closeMenu(p);
  t.check(
    '☰ Terminer la décoration',
    (await tapMenu(p, 'Terminer')) &&
      (await waitFor(p, () => !window.__village.multiplayer.homes.decorating, null, 5000)),
  );
  await p.evaluate(() => window.__village.ctx.interiors.exit());
  await sleep(2500);

  // carte : toucher la minimap
  await p.tap('#minimap');
  t.check(
    'toucher la minimap ouvre la carte',
    await waitFor(p, () => window.__village.bigmap.isOpen, null, 5000),
  );
  await shot(p, 'mobile-map.png');
  await p.tap('.bigmap-tools button[title="Quêtes, boutiques et lieux"]');
  await sleep(800);
  const heads = await p.evaluate(() =>
    [...document.querySelectorAll('.bigmap-shops:not([hidden]) b')].map((b) => b.textContent),
  );
  t.check(
    'carte au téléphone : liste des quêtes',
    heads.some((h) => h.includes('Quêtes')),
    heads.join(' · '),
  );
  await shot(p, 'mobile-map-quests.png');
  await p.tap('.bigmap-tools button[title="Fermer"]');
}
