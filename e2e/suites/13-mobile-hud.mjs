// Interface épurée au téléphone : rien ne recouvre le joystick, les boutons ni le ☰ ; menus inutiles masqués ;
// menu ☰ qui défile ; panneau de décoration et journal utilisables au doigt, en paysage comme en portrait.
import {
  KnownDevices,
  RUN,
  interact,
  join,
  newPage,
  send,
  shot,
  sleep,
  teleport,
  waitFor,
} from '../lib.mjs';

/**
 * Éléments d'interface visibles qui se chevauchent : `panels` (ce qui informe) contre `controls` (ce qui se touche).
 * Renvoie la liste des paires fautives.
 */
const overlaps = (page) =>
  page.evaluate(() => {
    const vis = (e) => {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      return (
        s.display !== 'none' &&
        s.visibility !== 'hidden' &&
        Number(s.opacity) > 0.05 &&
        r.width > 1 &&
        r.height > 1
      );
    };
    const all = (sel) => [...document.querySelectorAll(sel)].filter(vis);
    const name = (e) =>
      `${e.className?.toString().split(' ')[0] || e.tagName}${e.textContent ? `« ${e.textContent.trim().slice(0, 18)} »` : ''}`;
    const panels = [
      ...all('.hud .status'),
      ...all('.hud .side > *'),
      ...all('.hud .minimap'),
      ...all('.hud .rv-chat-btn'),
      ...all('.hud .rv-decor'),
      ...all('.hud .rv-chat-line:not(.old)'),
    ];
    const controls = [
      ...all('.joy-base'),
      ...all('.touch-pad .tbtn'),
      ...all('.menu-btn'),
      ...all('.action-bar'),
      ...all('.hud .prompt.visible'),
    ];
    const hit = (a, b) => {
      const r = a.getBoundingClientRect();
      const q = b.getBoundingClientRect();
      return (
        r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1
      );
    };
    const bad = [];
    for (const p of panels)
      for (const c of controls) if (hit(p, c)) bad.push(`${name(p)} × ${name(c)}`);
    // et les panneaux entre eux (hors décoration : elle masque les objectifs)
    for (let i = 0; i < panels.length; i++)
      for (let j = i + 1; j < panels.length; j++)
        if (
          !panels[i].contains(panels[j]) &&
          !panels[j].contains(panels[i]) &&
          hit(panels[i], panels[j])
        )
          bad.push(`${name(panels[i])} × ${name(panels[j])}`);
    return bad;
  });

const menuLabels = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('.touch-menu .menu-item')]
      .filter((e) => !e.hidden)
      .map((e) => e.textContent.trim()),
  );

const closeMenu = (p) =>
  p.evaluate(() => document.querySelector('.touch-menu')?.classList.add('hidden'));

/** Glisse un doigt entre deux points (touchStart / touchMove / touchEnd), comme sur un vrai écran. */
async function swipe(p, from, to, steps = 8) {
  await p.touchscreen.touchStart(from.x, from.y);
  for (let i = 1; i <= steps; i++) {
    await p.touchscreen.touchMove(
      from.x + ((to.x - from.x) * i) / steps,
      from.y + ((to.y - from.y) * i) / steps,
    );
    await sleep(30);
  }
  await p.touchscreen.touchEnd();
}

async function quests(p) {
  await p.evaluate(() => {
    const q = window.__village.ctx.quests;
    for (const n of ['Jean-Pierre', 'Dr Pasteur', 'Mme Monet']) q.onTalk(n);
  });
  await send(p, { t: 'chat', text: 'Bonjour le village !' });
  await sleep(1200);
}

export default async function (browser, t) {
  // ---------- 1. paysage, en ligne ----------
  const A = `Hud${RUN}`;
  const p = await newPage(browser, t, A, 'iPhone 13 landscape');
  p.on('dialog', (d) => d.accept());
  await join(p, A, { tap: true });
  await p.tap('canvas#app').catch(() => undefined); // premier toucher : la partie démarre
  await quests(p);

  const text = (sel) => p.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
  const shown = (sel) =>
    p.evaluate((s) => {
      const e = document.querySelector(s);
      return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
    }, sel);
  t.check(
    'horloge et pièces visibles',
    (await shown('.hud .status')) && (await text('#coins')).includes('🪙'),
  );
  t.check('« trouvées 0/32 » masqué', !(await shown('#coins .found')));
  t.check('nombre de joueurs masqué (bouton 👥)', !(await shown('.hud .rv-online')));
  t.check('badges des lieux masqués', !(await shown('.hud .badges')));
  const chips = await p.evaluate(() =>
    [...document.querySelectorAll('.hud .side > *')]
      .filter((e) => getComputedStyle(e).display !== 'none')
      .map((e) => ({ cls: e.className, h: Math.round(e.getBoundingClientRect().height) })),
  );
  t.check(
    'guide, quête (et fête en cours) : une ligne chacun',
    ['guide', 'quests'].every((c) => chips.some((x) => x.cls.startsWith(c))) &&
      chips.every((c) => c.h <= 30),
    JSON.stringify(chips),
  );
  t.check('la quête garde son objectif', (await text('.hud .quests .qs')).includes('Colette'));
  const tracker = await text('.hud .quests');
  t.check(
    'quête du musée : aucun horaire (les lieux sont ouverts jour et nuit)',
    tracker.includes('musée') && !/\d\s?h(?![a-zé])/.test(tracker),
    tracker,
  );
  t.check('un seul résumé de quête, avec « +2 »', (await text('.hud .quests .qmore')) === '+2');
  t.check(
    'le guide donne la prochaine étape',
    (await text('.hud .guide .guide-next')).includes('pas'),
  );
  t.check(
    'aucun chevauchement (paysage)',
    (await overlaps(p)).length === 0,
    (await overlaps(p)).join(' | '),
  );
  await shot(p, 'hud-mobile-paysage.png');

  // menu ☰ : plus d'entrées inutiles en ligne
  await p.tap('.menu-btn');
  await sleep(500);
  const online = await menuLabels(p);
  for (const bad of ['Météo', 'Vitesse du temps', '+3 heures', 'Klaxon', 'Radio'])
    t.check(
      `menu ☰ en ligne : pas de « ${bad} »`,
      !online.some((l) => l.includes(bad)),
      online.join(' · '),
    );
  for (const good of ['Journal de quêtes', 'Photo', 'Carte', 'Aide', 'Plein écran'])
    t.check(
      `menu ☰ en ligne : « ${good} »`,
      online.some((l) => l.includes(good)),
    );
  await shot(p, 'hud-mobile-menu.png');

  // journal : défile et se ferme par sa croix
  await p.evaluate(() => {
    for (const e of document.querySelectorAll('.touch-menu .menu-item'))
      if (e.textContent.includes('Journal'))
        for (const type of ['touchstart', 'touchend'])
          e.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true }));
  });
  await sleep(600);
  t.check('journal ouvert', await p.evaluate(() => window.__village.ctx.hud.journalOpen));
  const j = await p.evaluate(() => {
    const e = document.querySelector('.hud .journal');
    const r = e.getBoundingClientRect();
    return {
      inside: r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1,
      touch: getComputedStyle(e).pointerEvents,
      x:
        !!e.querySelector('.jclose') &&
        getComputedStyle(e.querySelector('.jclose')).display !== 'none',
    };
  });
  t.check(
    'journal : tient dans l’écran et reçoit les touchers',
    j.inside && j.touch === 'auto',
    JSON.stringify(j),
  );
  t.check('journal : croix de fermeture', j.x);
  await shot(p, 'hud-mobile-journal.png');
  await p.tap('.hud .journal .jclose');
  t.check(
    'la croix ferme le journal',
    await waitFor(p, () => !window.__village.ctx.hud.journalOpen, null, 5000),
  );

  // ---------- 2. décoration : une bande en haut, ni joystick ni boutons recouverts ----------
  const spot = await p.evaluate((plot) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === plot);
    const right = { x: d.out.z, z: -d.out.x };
    return {
      spot: {
        x: d.pos.x + right.x * 2.1 + d.out.x * 1.2,
        z: d.pos.z + right.z * 2.1 + d.out.z * 1.2,
      },
      door: { x: d.pos.x + d.out.x * 0.6, z: d.pos.z + d.out.z * 0.6 },
    };
  }, 49);
  await teleport(p, spot.spot.x, spot.spot.z);
  await interact(p, 'Emménager');
  await waitFor(p, (pl) => window.__village.multiplayer.homes.myPlot === pl, 49);
  let inside = false;
  for (let k = 0; k < 3 && !inside; k++) {
    await teleport(p, spot.door.x, spot.door.z);
    await interact(p, 'Rentrer chez soi');
    inside = await waitFor(p, () => window.__village.multiplayer.homes.atOwnHome, null, 15000);
  }
  t.check('chez soi', inside);
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })));
  t.check(
    'mode décoration',
    await waitFor(p, () => window.__village.multiplayer.homes.decorating, null, 5000),
  );
  await sleep(1200);
  const decor = await p.evaluate(() => {
    const e = document.querySelector('.hud .rv-decor');
    const items = e?.querySelector('.rv-decor-items');
    const r = e?.getBoundingClientRect();
    const side = document.querySelector('.hud .side');
    return {
      top: Math.round(r?.top ?? -1),
      bottom: Math.round(r?.bottom ?? -1),
      vh: innerHeight,
      scrollX: !!items && getComputedStyle(items).overflowX === 'auto',
      btns: items?.querySelectorAll('button').length ?? 0,
      sideHidden: !!side && getComputedStyle(side).display === 'none',
    };
  });
  t.check(
    'décoration : panneau en haut, hors du joystick',
    decor.top < 100 && decor.bottom < decor.vh * 0.55,
    JSON.stringify(decor),
  );
  t.check(
    'décoration : articles sur une rangée défilante',
    decor.scrollX && decor.btns >= 3,
    JSON.stringify(decor),
  );
  t.check('décoration : les objectifs s’effacent', decor.sideHidden);
  t.check(
    'aucun chevauchement en décoration',
    (await overlaps(p)).length === 0,
    (await overlaps(p)).join(' | '),
  );
  await shot(p, 'hud-mobile-decor.png');
  await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })));
  await sleep(500);

  // ---------- 3. portrait ----------
  await p.emulate(KnownDevices['iPhone 13']);
  await sleep(1500);
  await p.evaluate(() => document.querySelector('.rotate-hint button')?.click());
  await sleep(1000);
  await quests(p);
  const portrait = await overlaps(p);
  t.check('aucun chevauchement (portrait)', portrait.length === 0, portrait.join(' | '));
  await shot(p, 'hud-mobile-portrait.png');
  await p.emulate(KnownDevices['iPhone 13 landscape']);
  await sleep(1000);

  // ---------- 4. petit écran, solo : le menu ☰ déborde et défile ----------
  const S = await newPage(browser, t, 'small', 'iPhone SE landscape');
  S.on('dialog', (d) => d.accept());
  const { openOffline } = await import('../lib.mjs');
  await openOffline(S);
  await S.tap('canvas#app').catch(() => undefined);
  await S.tap('.menu-btn');
  await sleep(600);
  const solo = await menuLabels(S);
  for (const good of ['Météo', 'Vitesse du temps', '+3 heures'])
    t.check(
      `menu ☰ en solo : « ${good} »`,
      solo.some((l) => l.includes(good)),
      solo.join(' · '),
    );
  const geo = () =>
    S.evaluate(() => {
      const m = document.querySelector('.touch-menu');
      const sc = document.querySelector('.menu-scroller');
      const r = m.getBoundingClientRect();
      const last = [...m.querySelectorAll('.menu-item')]
        .filter((e) => !e.hidden)
        .at(-1)
        .getBoundingClientRect();
      return {
        over: m.scrollHeight - m.clientHeight,
        top: m.scrollTop,
        menuBottom: Math.round(r.bottom),
        vh: innerHeight,
        lastBottom: Math.round(last.bottom),
        scroller: getComputedStyle(sc).display !== 'none' && sc.getBoundingClientRect().height > 0,
        cx: Math.round(r.left + 60),
        cy: Math.round(r.top + r.height / 2),
        open: !m.classList.contains('hidden'),
      };
    });
  let g = await geo();
  t.check('petit écran : le menu déborde', g.over > 20, JSON.stringify(g));
  t.check(
    'petit écran : le menu reste dans l’écran visible',
    g.menuBottom <= g.vh,
    JSON.stringify(g),
  );
  t.check('une barre de défilement est visible', g.scroller);
  await shot(S, 'hud-mobile-menu-petit-ecran.png');
  await swipe(S, { x: g.cx, y: g.cy + 60 }, { x: g.cx, y: g.cy - 90 });
  await sleep(500);
  g = await geo();
  t.check('un glissement fait défiler le menu', g.top > 20, JSON.stringify(g));
  t.check('…sans choisir d’entrée', g.open);
  await swipe(S, { x: g.cx, y: g.cy + 80 }, { x: g.cx, y: g.cy - 300 }, 12);
  await sleep(400);
  g = await geo();
  t.check(
    'le dernier bouton est atteignable',
    g.lastBottom <= g.vh && g.top >= g.over - 2,
    JSON.stringify(g),
  );
  await shot(S, 'hud-mobile-menu-bas.png');
  // un simple toucher sur « Aide » agit (et referme le menu)
  await S.evaluate(() => document.querySelector('#help')?.classList.add('hidden'));
  const aide = await S.evaluate(() => {
    const e = [...document.querySelectorAll('.touch-menu .menu-item')].find(
      (x) => !x.hidden && x.textContent.includes('Aide'),
    );
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await S.touchscreen.tap(aide.x, aide.y);
  await sleep(600);
  t.check(
    'un toucher choisit l’entrée (aide affichée, menu refermé)',
    await S.evaluate(
      () =>
        !document.querySelector('#help').classList.contains('hidden') &&
        document.querySelector('.touch-menu').classList.contains('hidden'),
    ),
  );
  await closeMenu(S);
}
