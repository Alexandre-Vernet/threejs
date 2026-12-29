// Souris du jeu : ouvrir puis refermer un panneau (Tab, K, N, M, L, discussion, boutique…) redonne la main au jeu,
// sans « Cliquez pour jouer ». Au doigt, rien ne casse.
import { RUN, holdKey, join, newPage, sleep, waitFor } from '../lib.mjs';

const state = (p) =>
  p.evaluate(() => ({
    locked: document.pointerLockElement === document.getElementById('app'),
    ptr: window.__pointer.debug(),
    start: !document.getElementById('start').classList.contains('hidden'),
  }));

export default async function (browser, t) {
  const A = `Foc${RUN}`;
  const a = await newPage(browser, t, A);
  await join(a, A);
  await a.mouse.click(500, 300);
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
  await a.close();

  // ---------- téléphone : pas de souris à rendre, les panneaux s'ouvrent et se ferment sans erreur ----------
  const M = `Fom${RUN}`;
  const m = await newPage(browser, t, M, 'iPhone 13 landscape');
  await join(m, M, { tap: true });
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
}
