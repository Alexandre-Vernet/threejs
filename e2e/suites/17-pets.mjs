// Animaux de compagnie : adoption à l'animalerie (il faut une maison), aperçu des articles avant l'achat, animaux
// qui se promènent chez leur maître sans jamais sortir ni traverser un meuble, caresses, persistance, visiteurs.
import {
  RUN,
  gotoGame,
  interact,
  join,
  newPage,
  send,
  shot,
  sleep,
  teleport,
  waitFor,
} from '../lib.mjs';

/** une parcelle du quartier des Tilleuls encore libre (les autres suites ont pu en prendre), la plus grande d'abord */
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

const coins = (p) => p.evaluate(() => window.__village.ctx.game.coins);
const petStates = (p, plot) =>
  p.evaluate((plot) => window.__village.multiplayer.homes.petStates(plot), plot);
const shopState = (p) =>
  p.evaluate(() => {
    const menu = document.querySelector('.rv-menu');
    const img = menu?.querySelector('.rv-preview img');
    const r = menu?.getBoundingClientRect();
    const buy = menu?.querySelector('.rv-buy');
    const br = buy?.getBoundingClientRect();
    return {
      open: !!menu && !menu.hidden,
      tabs: [...(menu?.querySelectorAll('.rv-tabs button') ?? [])].map((b) => b.textContent),
      rows: menu?.querySelectorAll('.rv-menu-row').length ?? 0,
      selected: menu?.querySelector('.rv-menu-row.on')?.textContent ?? '',
      src: img?.getAttribute('src') ?? '',
      title: menu?.querySelector('.rv-detail-title')?.textContent ?? '',
      buy: buy?.textContent ?? '',
      buyEnabled: !!buy && !buy.disabled,
      note: menu?.querySelector('.rv-detail-note')?.textContent ?? '',
      fits:
        !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1,
      buyInside: !!br && br.top >= 0 && br.bottom <= innerHeight + 1,
    };
  });

/** choisit un article dans la liste (par un morceau de son libellé) */
const pick = (p, text) =>
  p.evaluate((text) => {
    const row = [...document.querySelectorAll('.rv-menu .rv-menu-row')].find((x) =>
      x.textContent.includes(text),
    );
    row?.click();
    return !!row;
  }, text);
const buyClick = (p) =>
  p.evaluate(() => (document.querySelector('.rv-menu .rv-buy')?.click(), true));

/** fait avancer le monde de `sec` secondes de jeu d'un coup (le rendu logiciel est trop lent pour attendre) */
const simulate = (p, sec) =>
  p.evaluate((sec) => {
    for (let i = 0; i < sec * 10; i++) window.__village.update(0.1);
  }, sec);

export default async function (browser, t) {
  const A = `Pet${RUN}`;
  const a = await newPage(browser, t, A);
  await join(a, A);
  for (let i = 0; i < 90; i++) await send(a, { t: 'collect', coin: i });
  await waitFor(a, () => window.__village.ctx.game.coins >= 80, null, 40000);
  const rich = await coins(a);
  const PLOT = await freePlot(a);
  t.check('une parcelle libre pour le test', PLOT !== null, String(PLOT));

  // ---------- 1. l'animalerie : liste, fiche et aperçu ----------
  await a.evaluate(() => window.__village.ctx.game.openShop('pets', 'Noé'));
  await sleep(800);
  let st = await shopState(a);
  t.check(
    'menu de l’animalerie ouvert, avec les onglets Animaux et Déco',
    st.open && st.tabs.some((x) => x.includes('Animaux')) && st.tabs.length >= 2,
    st.tabs.join(', '),
  );
  t.check('au moins sept animaux (chat, chien, lapin, poissons…)', st.rows >= 7, String(st.rows));
  t.check('une fiche s’affiche avec le bouton « Adopter »', st.buy.startsWith('Adopter'), st.buy);
  t.check(
    'aperçu en image avant l’achat',
    st.src.startsWith('data:image/png') && st.src.length > 3000,
    `${st.src.length} octets`,
  );
  const first = st.src;
  await pick(a, 'Chat');
  st = await shopState(a);
  t.check(
    'choisir un article met à jour la fiche (chat)',
    st.title.includes('Chat') && st.selected.includes('Chat'),
    st.title,
  );
  t.check('…et son aperçu change', st.src.startsWith('data:image/png') && st.src !== first);
  await shot(a, 'pets-shop.png');

  // ---------- 2. sans maison : on l'explique, rien n'est débité ----------
  t.check('sans maison : la fiche prévient', /maison/.test(st.note), st.note);
  await buyClick(a);
  await sleep(1500);
  const banner = await a.evaluate(() => document.getElementById('banner')?.textContent ?? '');
  t.check('sans maison : message clair à l’achat', /maison/i.test(banner), banner);
  t.check('…et aucune pièce n’est prise', (await coins(a)) === rich, `${rich} → ${await coins(a)}`);

  // ---------- 3. avec une maison : adoption ----------
  await a.keyboard.press('Escape');
  const inside = await claimAndEnter(a, PLOT);
  t.check('chez soi', inside);
  await a.evaluate(() => window.__village.ctx.game.openShop('pets', 'Noé'));
  await sleep(500);
  await pick(a, 'Chat');
  st = await shopState(a);
  t.check('avec une maison : plus d’avertissement', !/Il vous faut une maison/.test(st.note));
  const before = await coins(a);
  await buyClick(a);
  t.check(
    'le chat est adopté (26 🪙)',
    await waitFor(a, (n) => window.__village.ctx.game.coins === n, before - 26, 10000),
    `${before} → ${await coins(a)}`,
  );
  await a.keyboard.press('Escape');
  t.check(
    'le chat apparaît dans la maison',
    await waitFor(
      a,
      (plot) => window.__village.multiplayer.homes.petStates(plot).some((p) => p.kind === 'chat'),
      PLOT,
      15000,
    ),
    JSON.stringify(await petStates(a, PLOT)),
  );
  // un chien et des poissons : un animal qui se promène, un bocal
  await a.evaluate(() => window.__village.ctx.game.openShop('pets', 'Noé'));
  await pick(a, 'Chien');
  await buyClick(a);
  await sleep(1200);
  await pick(a, 'Poissons');
  await buyClick(a);
  await sleep(1200);
  await a.keyboard.press('Escape');
  await waitFor(
    a,
    (plot) => window.__village.multiplayer.homes.petStates(plot).length === 3,
    PLOT,
    15000,
  );
  const pets = await petStates(a, PLOT);
  t.check(
    'chat, chien et bocal de poissons chez soi',
    pets.length === 3 && pets.some((p) => p.kind === 'poissons' && !p.roams),
    JSON.stringify(pets),
  );

  // ---------- 4. ils se promènent librement, sans sortir ni traverser un meuble ----------
  const room = await a.evaluate(() => {
    const s = window.__village.ctx.interiors.inside.room.spec;
    return { w: s.w, d: s.d };
  });
  const moved = new Map();
  let bad = 0;
  for (let i = 0; i < 12; i++) {
    await simulate(a, 5);
    for (const p of await petStates(a, PLOT)) {
      const prev = moved.get(p.name);
      moved.set(p.name, {
        x: p.x,
        z: p.z,
        dist: (prev?.dist ?? 0) + (prev ? Math.hypot(p.x - prev.x, p.z - prev.z) : 0),
      });
      if (p.blocked || p.x < 0 || p.z < 0 || p.x > room.w || p.z > room.d) bad++;
    }
  }
  const roamed = [...moved.entries()].filter(
    ([name]) => !pets.find((p) => p.name === name && !p.roams),
  );
  t.check(
    '1 minute de promenade : jamais dans un meuble ni hors de la pièce',
    bad === 0,
    `${bad} positions interdites`,
  );
  t.check(
    'chat et chien se déplacent (plusieurs mètres)',
    roamed.length === 2 && roamed.every(([, m]) => m.dist > 3),
    JSON.stringify(roamed),
  );

  // ---------- 5. interaction ----------
  const events = await a.evaluate(() => {
    window.__petEvents = [];
    window.__village.ctx.game.on('pet', (k) => window.__petEvents.push(k));
    return true;
  });
  t.check('écoute des caresses', events);
  const label1 = await interact(a, 'Caresser');
  await sleep(500);
  t.check(
    '« Caresser <prénom> » : réaction de l’animal',
    !!label1 && (await petStates(a, PLOT)).some((p) => p.state === 'happy'),
    String(label1),
  );
  const toast = await a.evaluate(() => document.getElementById('toast')?.textContent ?? '');
  t.check('un message raconte sa réaction', toast.length > 6, toast);
  const label2 = await interact(a, 'Jouer avec');
  t.check('juste après : on peut jouer avec lui', !!label2, String(label2));
  t.check('l’événement est émis', (await a.evaluate(() => window.__petEvents.length)) >= 2);
  const feed = await interact(a, 'Nourrir');
  t.check('les poissons se nourrissent', !!feed, String(feed));
  await shot(a, 'pets-home.png');

  // ---------- 6. limites : quatre animaux au plus ----------
  await a.evaluate(() => window.__village.ctx.game.openShop('pets', 'Noé'));
  await pick(a, 'Hamster');
  await buyClick(a);
  await sleep(1200);
  await buyClick(a); // le cinquième
  await sleep(1500);
  const full = await a.evaluate(() => document.getElementById('toast')?.textContent ?? '');
  t.check('au plus quatre animaux', /quatre/.test(full), full);
  t.check('…et le cinquième n’est pas débité', (await petStates(a, PLOT)).length === 4);
  await a.keyboard.press('Escape');

  // ---------- 7. un visiteur les voit ; le propriétaire les retrouve après reconnexion ----------
  const B = `Vis${RUN}`;
  const b = await newPage(browser, t, B);
  await join(b, B);
  const s = await spotOf(b, PLOT);
  await teleport(b, s.door.x, s.door.z);
  await interact(b, 'Entrer chez');
  t.check(
    'le visiteur entre',
    await waitFor(b, (p) => window.__village.multiplayer.homes.currentPlot === p, PLOT, 15000),
  );
  t.check(
    'le visiteur voit les animaux du propriétaire',
    await waitFor(
      b,
      (plot) => window.__village.multiplayer.homes.petStates(plot).length === 4,
      PLOT,
      15000,
    ),
    JSON.stringify(await petStates(b, PLOT)),
  );
  await b.close();
  const profile = await a.evaluate(() => JSON.parse(localStorage.getItem('rivecourt.profile')));
  await a.close();
  const a2 = await newPage(browser, t, A);
  await gotoGame(a2, '?debug');
  await a2.evaluate((p) => localStorage.setItem('rivecourt.profile', JSON.stringify(p)), profile);
  await gotoGame(a2, '?debug');
  await a2.waitForSelector('.rv-join-go', { timeout: 240000 });
  await a2.click('.rv-join-go');
  await a2.waitForFunction(() => window.__village?.multiplayer?.selfId > 0, { timeout: 90000 });
  await sleep(2000);
  const s2 = await spotOf(a2, PLOT);
  let back = false;
  for (let k = 0; k < 3 && !back; k++) {
    await teleport(a2, s2.door.x, s2.door.z);
    await interact(a2, 'Rentrer chez soi');
    back = await waitFor(a2, () => window.__village.multiplayer.homes.atOwnHome, null, 15000);
  }
  t.check('reconnecté : on retrouve sa maison', back);
  t.check(
    'reconnecté : les quatre animaux sont toujours là',
    await waitFor(
      a2,
      (plot) => window.__village.multiplayer.homes.petStates(plot).length === 4,
      PLOT,
      15000,
    ),
    JSON.stringify(await petStates(a2, PLOT)),
  );
  await a2.close();

  // ---------- 8. téléphone : fiche et achat au doigt ----------
  const M = `Mpe${RUN}`;
  const m = await newPage(browser, t, M, 'iPhone 13 landscape');
  m.on('dialog', (d) => d.accept());
  await join(m, M, { tap: true });
  for (let i = 100; i < 140; i++) await send(m, { t: 'collect', coin: i });
  await waitFor(m, () => window.__village.ctx.game.coins >= 30, null, 40000);
  await m.evaluate(() => window.__village.ctx.game.openShop('pets', 'Noé'));
  await sleep(800);
  let ms = await shopState(m);
  t.check(
    'mobile : le menu de l’animalerie tient dans l’écran',
    ms.open && ms.fits,
    JSON.stringify(ms),
  );
  t.check(
    'mobile : aperçu et bouton d’achat visibles',
    ms.src.startsWith('data:image/png') && ms.buyInside,
    JSON.stringify({ src: ms.src.length, inside: ms.buyInside }),
  );
  t.check(
    'mobile : joystick et boutons masqués pendant le menu',
    await m.evaluate(
      () =>
        getComputedStyle(document.querySelector('.touch-pad')).display === 'none' &&
        getComputedStyle(document.querySelector('.joy-base')).display === 'none',
    ),
  );
  await shot(m, 'pets-shop-mobile.png');
  await m.evaluate(() => {
    const r = [...document.querySelectorAll('.rv-menu .rv-menu-row')].find((x) =>
      x.textContent.includes('Lapin'),
    );
    r?.scrollIntoView({ block: 'center' });
  });
  const tapRow = await m.evaluate(() => {
    const r = [...document.querySelectorAll('.rv-menu .rv-menu-row')]
      .find((x) => x.textContent.includes('Lapin'))
      .getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await m.touchscreen.tap(tapRow.x, tapRow.y);
  await sleep(500);
  ms = await shopState(m);
  t.check('mobile : toucher un animal affiche sa fiche', ms.title.includes('Lapin'), ms.title);
  t.check('mobile : sans maison la fiche prévient', /maison/.test(ms.note), ms.note);
  const bt = await m.evaluate(() => {
    const r = document.querySelector('.rv-menu .rv-buy').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const moneyM = await coins(m);
  await m.touchscreen.tap(bt.x, bt.y);
  await sleep(1500);
  t.check(
    'mobile : sans maison, rien n’est débité et on est prévenu',
    (await coins(m)) === moneyM &&
      /maison/i.test(await m.evaluate(() => document.getElementById('banner')?.textContent ?? '')),
  );

  // ---------- 8 bis. téléphone : un achat se voit (bandeau « acheté » dans la fiche, quantité, pièces) ----------
  await m.evaluate(() => document.querySelector('.rv-menu .rv-players-close')?.click());
  await m.evaluate(() => window.__village.ctx.game.openShop('florist', 'Test'));
  await sleep(800);
  const fb = await m.evaluate(() => {
    const b = document.querySelector('.rv-menu .rv-buy');
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, enabled: !b.disabled };
  });
  const beforeBuy = await coins(m);
  await m.touchscreen.tap(fb.x, fb.y);
  const seen = await waitFor(
    m,
    () => /Acheté/.test(document.querySelector('.rv-menu .rv-menu-flash')?.textContent ?? ''),
    null,
    10000,
  );
  const flash = await m.evaluate(() => {
    const f = document.querySelector('.rv-menu .rv-menu-flash');
    const r = f?.getBoundingClientRect();
    return {
      text: f?.textContent ?? '',
      inside: !!r && r.top >= 0 && r.bottom <= innerHeight + 1 && r.height > 10,
      lines: [...document.querySelectorAll('.rv-menu .rv-detail-line')].map((x) => x.textContent),
    };
  });
  t.check(
    'mobile : acheter au doigt affiche « acheté » dans la fiche, à l’écran',
    fb.enabled && seen && flash.inside,
    JSON.stringify({ fb, flash }),
  );
  t.check(
    '…les pièces sont débitées et la fiche compte l’article',
    (await coins(m)) < beforeBuy && flash.lines.some((l) => /Vous en avez 1/.test(l)),
    JSON.stringify(flash.lines),
  );
  await shot(m, 'shop-bought-mobile.png');
  t.check(
    '…et « Touchez l’écran pour jouer » ne s’affiche jamais',
    await m.evaluate(() => document.getElementById('start').classList.contains('hidden')),
  );
  await m.evaluate(() => document.querySelector('.rv-menu .rv-players-close')?.click());
  await sleep(1500);
  t.check(
    '…même après la fermeture du menu',
    await m.evaluate(() => document.getElementById('start').classList.contains('hidden')),
  );

  // ---------- 9. portrait ----------
  await m.emulate((await import('../lib.mjs')).KnownDevices['iPhone 13']);
  await sleep(1500);
  await m.evaluate(() => document.querySelector('.rotate-hint button')?.click());
  await m.evaluate(() => window.__village.ctx.game.openShop('pets', 'Noé'));
  await sleep(800);
  ms = await shopState(m);
  t.check(
    'portrait : le menu tient dans l’écran, bouton d’achat visible',
    ms.fits && ms.buyInside,
    JSON.stringify(ms),
  );
  await shot(m, 'pets-shop-portrait.png');
}
