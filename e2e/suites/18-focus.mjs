// Souris du jeu : ouvrir puis refermer un panneau (Tab, K, N, M, L, discussion, boutique…) redonne la main au jeu,
// sans « Cliquez pour jouer ». Au doigt, rien ne casse.
import { RUN, holdKey, join, newPage, sleep, waitFor } from '../lib.mjs';

const state = (p) =>
  p.evaluate(() => ({
    locked: document.pointerLockElement === document.getElementById('app'),
    ptr: window.__pointer.debug(),
    start: !!document.getElementById('start'),
  }));

export default async function (browser, t) {
  const A = `Foc${RUN}`;
  const a = await newPage(browser, t, A);
  await join(a, A);
  // entrer dans le village (pseudo validé) prend la souris tout de suite : pas de « Cliquez pour jouer »
  const entered = await waitFor(
    a,
    () => document.pointerLockElement === document.getElementById('app'),
    null,
    6000,
  );
  t.check(
    'connexion : la souris est prise sans clic',
    entered && (await state(a)).start === false,
    JSON.stringify(await state(a)),
  );
  if (!entered) await a.mouse.click(500, 300);
  t.check(
    'la souris est dans le jeu après un clic',
    await waitFor(
      a,
      () => document.pointerLockElement === document.getElementById('app'),
      null,
      8000,
    ),
  );

  /** ouvre avec `open`, vérifie la libération, referme avec `close`, vérifie que le jeu reprend la souris */
  async function roundTrip(label, id, open, close) {
    await open();
    // certaines touches passent par la boucle du jeu (1 à 2 images/s en rendu logiciel) : on attend le panneau
    await waitFor(a, (id) => window.__pointer.debug().holds.includes(id), id, 12000);
    await sleep(300);
    const s1 = await state(a);
    t.check(
      `${label} : la souris est libérée pendant que le panneau est ouvert`,
      !s1.locked && s1.ptr.holds.includes(id),
      JSON.stringify(s1.ptr),
    );
    t.check(`${label} : pas de « Cliquez pour jouer » devant le panneau`, !s1.start);
    await close();
    await waitFor(a, () => window.__pointer.debug().holds.length === 0, null, 12000);
    const back = await waitFor(
      a,
      () => document.pointerLockElement === document.getElementById('app'),
      null,
      6000,
    );
    const s2 = await state(a);
    t.check(
      `${label} : refermé, on est de nouveau dans le jeu sans recliquer`,
      back && !s2.start && s2.ptr.holds.length === 0,
      JSON.stringify(s2),
    );
  }

  await roundTrip(
    'Tab (joueurs)',
    'players',
    () => holdKey(a, 'Tab', 250),
    () => holdKey(a, 'Tab', 250),
  );
  await roundTrip(
    'K (poches)',
    'pockets',
    () => holdKey(a, 'KeyK', 250),
    () => holdKey(a, 'KeyK', 250),
  );
  await roundTrip(
    'N (carte)',
    'bigmap',
    () => holdKey(a, 'KeyN', 250),
    () => holdKey(a, 'KeyN', 250),
  );
  await roundTrip(
    'M (son)',
    'sound',
    () => holdKey(a, 'KeyM', 250),
    () => holdKey(a, 'KeyM', 250),
  );
  await roundTrip(
    'L (amis)',
    'friends',
    () => holdKey(a, 'KeyL', 250),
    () => holdKey(a, 'KeyL', 250),
  );
  await roundTrip(
    'Entrée (discussion)',
    'chat',
    () => holdKey(a, 'Enter', 250),
    async () => {
      await a.keyboard.type('Bonjour');
      await holdKey(a, 'Enter', 250);
    },
  );
  await roundTrip(
    'menu d’une boutique (✕)',
    'menu',
    () => a.evaluate(() => window.__village.ctx.game.openShop('pets', 'Noé')),
    () => a.evaluate(() => document.querySelector('.rv-menu .rv-players-close').click()),
  );

  // deux panneaux ouverts : la souris n'est reprise qu'à la fermeture du dernier
  await holdKey(a, 'Tab', 250);
  await holdKey(a, 'KeyK', 250);
  await sleep(500);
  let s = await state(a);
  t.check(
    'deux panneaux : tous deux retiennent la souris',
    s.ptr.holds.length === 2 && !s.locked,
    JSON.stringify(s.ptr),
  );
  await holdKey(a, 'Tab', 250);
  await sleep(600);
  s = await state(a);
  t.check('…refermer l’un ne rend pas la souris', !s.locked && s.ptr.holds.length === 1);
  await holdKey(a, 'KeyK', 250);
  t.check(
    '…refermer le dernier la rend',
    await waitFor(
      a,
      () => document.pointerLockElement === document.getElementById('app'),
      null,
      6000,
    ),
  );

  // un clic dans le jeu reprend la main même si un panneau est resté ouvert, sans rien casser ensuite
  await holdKey(a, 'Tab', 250);
  await sleep(500);
  await a.mouse.click(940, 560);
  t.check(
    'un clic dans le jeu reprend la souris',
    await waitFor(
      a,
      () => document.pointerLockElement === document.getElementById('app'),
      null,
      6000,
    ),
  );
  await holdKey(a, 'Tab', 250);
  await sleep(500);
  s = await state(a);
  t.check(
    'fermer ensuite le panneau ne perturbe rien',
    s.locked && s.ptr.holds.length === 0,
    JSON.stringify(s),
  );

  // souris perdue (Échap, autre fenêtre) : le menu pause s'ouvre (pas « Cliquez pour jouer »), « Reprendre » rend la
  // souris au jeu
  await a.evaluate(() => document.exitPointerLock());
  t.check(
    'souris perdue : le menu pause s’ouvre',
    await waitFor(a, () => window.__village.pause.isOpen, null, 5000),
  );
  await sleep(1000);
  s = await state(a);
  t.check(
    '…sans « Cliquez pour jouer » devant lui, la souris retenue par le menu',
    !s.start && s.ptr.holds.includes('pause'),
    JSON.stringify(s),
  );
  await a.click('.pause-resume');
  const relocked = await waitFor(
    a,
    () => document.pointerLockElement === document.getElementById('app'),
    null,
    6000,
  );
  s = await state(a);
  t.check(
    '…« Reprendre » referme le menu et reprend la souris',
    relocked && !s.start && s.ptr.holds.length === 0,
    JSON.stringify(s),
  );
  // le bug signalé : Échap ouvre la pause, Échap la referme… et elle ne se rouvre pas toute seule
  await a.evaluate(() => window.__village.pause.open());
  await waitFor(a, () => window.__village.pause.isOpen, null, 5000);
  await sleep(700);
  await a.keyboard.press('Escape');
  t.check(
    'Échap referme le menu pause',
    await waitFor(a, () => !window.__village.pause.isOpen, null, 5000),
  );
  // ce qui le rouvrait : la souris reprise puis aussitôt perdue
  await a.evaluate(() => document.getElementById('app').requestPointerLock());
  await sleep(150);
  await a.evaluate(() => document.exitPointerLock());
  await sleep(2500);
  s = await state(a);
  t.check(
    '…et il ne se rouvre pas tout seul',
    await a.evaluate(() => !window.__village.pause.isOpen),
    JSON.stringify(s),
  );
  // souris pas verrouillée, sans panneau : pas de pancarte, pas de curseur, la souris tourne quand même la caméra
  const soft = await a.evaluate(() => ({
    soft: window.__pointer.debug().soft,
    cls: document.body.classList.contains('soft-look'),
    start: !!document.getElementById('start'),
  }));
  t.check(
    'souris non verrouillée : regard sans verrouillage, curseur masqué, aucune pancarte',
    (s.locked || (soft.soft && soft.cls)) && !soft.start,
    JSON.stringify(soft),
  );
  if (!s.locked) {
    const y0 = await a.evaluate(() => window.__village.player.yaw);
    for (let i = 0; i < 6; i++) {
      await a.evaluate(() =>
        document.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, bubbles: true })),
      );
      await sleep(250);
    }
    await sleep(1500);
    const y1 = await a.evaluate(() => window.__village.player.yaw);
    t.check(
      '…la souris tourne la caméra sans clic',
      Math.abs(y1 - y0) > 0.05,
      `${y0.toFixed(2)} → ${y1.toFixed(2)}`,
    );
    // une touche du jeu reprend la souris, sans rien afficher
    await holdKey(a, 'KeyW', 200);
    t.check(
      '…et une touche du jeu la verrouille',
      await waitFor(
        a,
        () => document.pointerLockElement === document.getElementById('app'),
        null,
        6000,
      ),
    );
  }
  // fermer la pause par sa croix à la souris : le jeu reprend la souris, sans pancarte
  await roundTrip(
    'menu pause (croix)',
    'pause',
    () => a.evaluate(() => window.__village.pause.open()),
    () => a.click('.pause-close'),
  );

  // regard à la souris : un mouvement parasite énorme (défaut de Chrome à la prise de la souris) est ignoré,
  // un mouvement normal fait tourner la vue, et on peut toujours regarder sous ses pieds
  await sleep(500);
  const look = await a.evaluate(async () => {
    const pl = window.__village.player;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const fire = (dx, dy) =>
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: dx, movementY: dy }));
    const y0 = pl.yaw;
    const p0 = pl.pitch;
    fire(1900, -1400);
    await wait(1500);
    const spike = { dyaw: Math.abs(pl.yaw - y0), dpitch: Math.abs(pl.pitch - p0) };
    for (let i = 0; i < 6; i++) {
      fire(30, 0);
      await wait(250);
    }
    await wait(800);
    const turned = Math.abs(pl.yaw - y0);
    for (let i = 0; i < 40; i++) {
      fire(0, 60);
      await wait(60);
    }
    await wait(1200);
    return { spike, turned, pitch: pl.pitch };
  });
  t.check(
    'souris : un saut parasite (demi-tour) est ignoré',
    look.spike.dyaw < 0.05 && look.spike.dpitch < 0.05,
    JSON.stringify(look),
  );
  t.check('souris : un mouvement normal tourne la vue', look.turned > 0.2, JSON.stringify(look));
  t.check('souris : on regarde jusque sous ses pieds', look.pitch < -1.3, JSON.stringify(look));

  // la souris se prend en demande classique (le mouvement brut faisait confiner le curseur par Windows, parfois
  // encore après la fermeture du jeu) et se rend dès que la page se ferme ou passe en arrière-plan
  const leave = await a.evaluate(() => {
    const canvas = document.getElementById('app');
    const args = [];
    const req = canvas.requestPointerLock;
    canvas.requestPointerLock = (...x) => {
      args.push(x);
      return Promise.resolve();
    };
    // souris libre au moment de la demande
    Object.defineProperty(document, 'pointerLockElement', { get: () => null, configurable: true });
    window.__pointer.request();
    canvas.requestPointerLock = req;
    let exited = 0;
    const exit = document.exitPointerLock;
    document.exitPointerLock = () => void exited++;
    Object.defineProperty(document, 'pointerLockElement', {
      get: () => canvas,
      configurable: true,
    });
    window.dispatchEvent(new Event('pagehide'));
    delete document.pointerLockElement;
    document.exitPointerLock = exit;
    return { args: JSON.stringify(args), exited };
  });
  t.check(
    'souris : demande classique, rendue à la fermeture de la page',
    leave.args === '[[]]' && leave.exited === 1,
    JSON.stringify(leave),
  );
  await a.close();

  // ---------- téléphone : pas de souris à rendre, les panneaux s'ouvrent et se ferment sans erreur ----------
  const M = `Fom${RUN}`;
  const m = await newPage(browser, t, M, 'iPhone 13 landscape');
  await join(m, M, { tap: true });
  const startShown = () => m.evaluate(() => !!document.getElementById('start'));
  t.check('mobile : jamais de « Touchez l’écran pour jouer » à l’arrivée', !(await startShown()));
  await m.tap('.rv-q-players');
  await sleep(600);
  const open = await m.evaluate(() => ({
    panel: !!document.querySelector('.rv-players:not([hidden])'),
    holds: window.__pointer.debug().holds,
  }));
  t.check(
    'mobile : le bouton 👥 ouvre la liste',
    open.panel && open.holds.includes('players'),
    JSON.stringify(open),
  );
  await m.tap('.rv-players .rv-players-close');
  await sleep(600);
  const closed = await m.evaluate(() => ({
    panel: !!document.querySelector('.rv-players:not([hidden])'),
    ptr: window.__pointer.debug(),
  }));
  t.check(
    'mobile : la croix la referme, rien ne reste retenu',
    !closed.panel && closed.ptr.holds.length === 0,
    JSON.stringify(closed),
  );
  await sleep(1200);
  t.check('mobile : ni après la fermeture d’un panneau', !(await startShown()));
  // poches, carte, menu d'une boutique : ouvrir et fermer ne fait jamais apparaître la pancarte
  await m.tap('.rv-q-pockets');
  await sleep(600);
  await m.tap('.rv-q-pockets');
  await sleep(600);
  await m.tap('#minimap');
  await sleep(800);
  await m.tap('.bigmap-tools button[title="Fermer"]');
  await m.evaluate(() => window.__village.ctx.game.openShop('florist', 'Test'));
  await sleep(600);
  await m.evaluate(() => document.querySelector('.rv-menu .rv-players-close')?.click());
  await sleep(1500);
  const after = await m.evaluate(() => ({
    start: !!document.getElementById('start'),
    ptr: window.__pointer.debug(),
  }));
  t.check(
    'mobile : poches, carte, boutique ouvertes puis fermées, toujours pas de pancarte',
    !after.start && after.ptr.holds.length === 0,
    JSON.stringify(after),
  );
  // le jeu répond au doigt : glisser fait tourner la vue
  const yaw0 = await m.evaluate(() => window.__village.player.yaw);
  const cdp = await m.createCDPSession();
  const touch = (type, x) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: 200 }],
    });
  await touch('touchStart', 600);
  for (let x = 600; x >= 420; x -= 30) {
    await touch('touchMove', x);
    await sleep(120);
  }
  await touch('touchEnd', 420);
  await sleep(1500);
  const yaw1 = await m.evaluate(() => window.__village.player.yaw);
  t.check(
    'mobile : le regard au doigt fonctionne',
    Math.abs(yaw1 - yaw0) > 0.05,
    `${yaw0} → ${yaw1}`,
  );
}
