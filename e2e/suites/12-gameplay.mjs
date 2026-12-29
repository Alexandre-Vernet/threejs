// Actions du clic (au-delà des boules de neige), repères « ma maison » et « ma voiture » sur les cartes, navigation aux
// flèches dans la décoration ; sur téléphone : le bouton « Lancer » prend l'icône de l'action.
import {
  RUN,
  holdKey,
  interact,
  join,
  newPage,
  openOffline,
  shot,
  sleep,
  teleport,
  waitFor,
} from '../lib.mjs';

const pins = (page) =>
  page.evaluate(() =>
    window.__village.ctx.minimapSources
      .flatMap((s) => s())
      .filter((d) => d.icon)
      .map((d) => ({ icon: d.icon, x: d.x, z: d.z })),
  );

export default async function (browser, t) {
  // ---------- 1. actions du clic (hors ligne : rapide) ----------
  const off = await newPage(browser, t, 'Actions');
  await openOffline(off);
  const slots = await off.evaluate(() =>
    [...document.querySelectorAll('.action-bar button')].map((b) => b.title),
  );
  t.check('la barre des actions propose sept cases', slots.length === 7, slots.join(' | '));
  t.check(
    'la boule de neige est choisie au départ',
    await off.evaluate(() => window.__village.actions.current.id === 'snow'),
  );
  await off.keyboard.down('Digit3');
  await sleep(900);
  await off.keyboard.up('Digit3');
  t.check(
    'la touche 3 choisit les confettis',
    await waitFor(off, () => window.__village.actions.current.id === 'confetti', null, 8000),
  );
  await off.evaluate(() => window.__village.actions.cycle(-1));
  t.check(
    'la molette (cycle) revient à l’action précédente',
    await off.evaluate(() => window.__village.actions.current.id === 'bubbles'),
  );
  await off.evaluate(() => window.__village.actions.select(0));
  t.check(
    'on boucle après la dernière action',
    await off.evaluate(() => {
      const a = window.__village.actions;
      a.select(6);
      a.cycle(1);
      return a.current.id === 'snow';
    }),
  );

  const result = await off.evaluate(() => {
    const v = window.__village;
    const a = v.actions;
    const out = {};
    const use = (id) => {
      a.select(
        ['snow', 'bubbles', 'confetti', 'rocket', 'lantern', 'balloon', 'flowers'].indexOf(id),
      );
      a.ready = 0;
      a.use();
    };
    use('snow');
    out.balls = v.ctx.effects.balls.length;
    use('bubbles');
    out.bubbles = a.bubbles.length;
    use('rocket');
    out.rockets = v.ctx.effects.scheduled.length;
    use('lantern');
    use('balloon');
    out.floaters = a.floaters.length;
    use('flowers');
    out.flowers = a.flowers.length;
    use('confetti');
    return out;
  });
  t.check('boule de neige', result.balls >= 1, JSON.stringify(result));
  t.check('bulles de savon', result.bubbles >= 5);
  t.check('fusée de feu d’artifice', result.rockets >= 1);
  t.check('lanterne et ballon montent', result.floaters === 2);
  t.check('fleurs semées', result.flowers >= 5);
  // les objets lâchés montent, les fleurs poussent
  const y0 = await off.evaluate(() => window.__village.actions.floaters[0].group.position.y);
  await off.evaluate(() => {
    for (let i = 0; i < 20; i++) window.__village.update(0.1);
  });
  const after = await off.evaluate(() => ({
    y: window.__village.actions.floaters[0].group.position.y,
    scale: window.__village.actions.flowers[0].group.scale.x,
  }));
  t.check(
    'la lanterne monte vers le ciel',
    after.y > y0 + 1.5,
    `${y0.toFixed(1)} → ${after.y.toFixed(1)}`,
  );
  t.check('les fleurs ont poussé', after.scale > 0.9, String(after.scale));
  // plafonds : jamais plus de 12 objets lâchés, 70 fleurs, 60 bulles (le jeu reste fluide)
  const caps = await off.evaluate(() => {
    const a = window.__village.actions;
    for (let i = 0; i < 30; i++) {
      a.select(4 + (i % 2));
      a.ready = 0;
      a.use();
    }
    for (let i = 0; i < 20; i++) {
      a.select(1);
      a.ready = 0;
      a.use();
      a.select(6);
      a.ready = 0;
      a.use();
    }
    return { floaters: a.floaters.length, bubbles: a.bubbles.length, flowers: a.flowers.length };
  });
  t.check(
    'les quantités restent plafonnées',
    caps.floaters <= 12 && caps.bubbles <= 60 && caps.flowers <= 70,
    JSON.stringify(caps),
  );
  // dans un bâtiment : pas de fusée, de lanterne ni de ballon
  const refused = await off.evaluate(() => {
    // tout dans la même image : aucun module ne voit le faux intérieur
    const v = window.__village;
    const a = v.actions;
    const before = a.floaters.length;
    v.ctx.interiors.inside = { room: { spec: { key: 'x' } }, door: {} };
    a.select(5);
    a.ready = 0;
    a.use();
    v.ctx.interiors.inside = null;
    return {
      same: a.floaters.length === before,
      toast: document.getElementById('toast').textContent,
    };
  });
  t.check(
    'à l’intérieur, le ballon est refusé avec un message',
    refused.same && /seulement dehors/.test(refused.toast),
    JSON.stringify(refused),
  );
  // ma voiture sur la minimap, même hors ligne
  const offPins = await pins(off);
  t.check(
    'ma voiture est repérée sur la minimap (hors ligne aussi)',
    offPins.some((p) => p.icon === '🚗'),
    JSON.stringify(offPins),
  );
  await off.evaluate(() => window.__village.bigmap.open());
  await sleep(1500);
  t.check(
    'la grande carte s’ouvre avec les repères',
    await off.evaluate(() => window.__village.bigmap.isOpen),
  );
  await shot(off, 'carte-reperes.png');
  t.checkNoErrors();
  await off.close();

  // ---------- 2. en ligne : ma maison sur la minimap, navigation aux flèches dans la décoration ----------
  const A = `Fle${RUN}`;
  const a = await newPage(browser, t, A);
  await join(a, A);
  t.check('pas de maison : pas de repère 🏠', !(await pins(a)).some((p) => p.icon === '🏠'));
  let plot = await a.evaluate(() => {
    const v = window.__village;
    return v.ctx.interiors.doors
      .filter((d) => d.plot !== undefined && d.plot < 32)
      .map((d) => d.plot)[0];
  });
  const spot = await a.evaluate((plot) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === plot);
    const right = { x: d.out.z, z: -d.out.x };
    return {
      x: d.pos.x + right.x * 2.1 + d.out.x * 1.2,
      z: d.pos.z + right.z * 2.1 + d.out.z * 1.2,
    };
  }, plot);
  await teleport(a, spot.x, spot.z);
  await interact(a, 'Emménager ici');
  t.check(
    'on emménage',
    await waitFor(a, () => window.__village.multiplayer.homes.myPlot !== null, null, 15000),
  );
  // la maison prise est celle dont la pancarte était la plus proche : on lit sa parcelle réelle
  plot = await a.evaluate(() => window.__village.multiplayer.homes.myPlot);
  const home = await a.evaluate((plot) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === plot);
    return { x: d.pos.x, z: d.pos.z };
  }, plot);
  const pin = (await pins(a)).find((p) => p.icon === '🏠');
  t.check(
    'ma maison est repérée sur la minimap',
    !!pin && Math.hypot(pin.x - home.x, pin.z - home.z) < 0.5,
    JSON.stringify(pin),
  );
  // loin de la maison, le repère reste dans la liste (la minimap le colle au bord du disque)
  await teleport(a, 0, 60);
  t.check(
    'même loin',
    (await pins(a)).some((p) => p.icon === '🏠'),
  );
  await sleep(1500);
  await shot(a, 'minimap-maison.png');

  // dans la maison : les flèches parcourent la liste des objets sans déplacer le joueur
  await teleport(a, home.x + 0.5, home.z + 0.6);
  await interact(a, 'Rentrer chez soi');
  await waitFor(
    a,
    (p) =>
      window.__village.multiplayer.homes.currentPlot === p &&
      window.__village.multiplayer.homes.atOwnHome,
    plot,
    15000,
  );
  await sleep(1500);
  await a.evaluate(() => window.__village.multiplayer.homes.toggleDecor());
  t.check(
    'mode décoration',
    await waitFor(a, () => window.__village.multiplayer.homes.decorating, null, 5000),
  );
  t.check(
    'les flèches ne déplacent plus le joueur',
    await a.evaluate(() => window.__village.input.arrowsFree === true),
  );
  const sel0 = await a.evaluate(() => window.__village.multiplayer.homes.selected);
  const pos0 = await a.evaluate(() => window.__village.player.pos.toArray());
  await holdKey(a, 'ArrowRight', 900);
  const sel1 = await waitFor(
    a,
    (s) => window.__village.multiplayer.homes.selected !== s,
    sel0,
    8000,
  );
  t.check('→ passe à l’objet suivant', sel1, String(sel0));
  const sel1v = await a.evaluate(() => window.__village.multiplayer.homes.selected);
  await holdKey(a, 'ArrowLeft', 900);
  t.check(
    '← revient à l’objet précédent',
    await waitFor(a, (s) => window.__village.multiplayer.homes.selected === s, sel0, 8000),
    `${sel0} → ${sel1v}`,
  );
  const group0 = await a.evaluate(() => window.__village.multiplayer.homes.decorGroup);
  await holdKey(a, 'ArrowDown', 900);
  t.check(
    '↓ passe au rayon suivant',
    await waitFor(a, (g) => window.__village.multiplayer.homes.decorGroup !== g, group0, 8000),
    group0,
  );
  const selected = await a.evaluate(
    () => !!document.querySelector('.rv-decor-items > button.on:not(.rv-decor-done)'),
  );
  t.check('l’objet choisi est mis en évidence dans la liste', selected);
  const pos1 = await a.evaluate(() => window.__village.player.pos.toArray());
  t.check(
    'le joueur n’a pas bougé',
    Math.hypot(pos1[0] - pos0[0], pos1[2] - pos0[2]) < 0.5,
    JSON.stringify([pos0, pos1]),
  );
  await a.evaluate(() => window.__village.multiplayer.homes.toggleDecor());
  t.check(
    'hors décoration, les flèches déplacent de nouveau',
    await a.evaluate(() => window.__village.input.arrowsFree === false),
  );
  t.checkNoErrors();
  await a.close();

  // ---------- 3. téléphone : le bouton « Lancer » prend l'icône de l'action ----------
  const m = await newPage(browser, t, 'mobile', 'iPhone 13 landscape');
  await openOffline(m);
  await m.evaluate(() => document.getElementById('start')?.classList.add('hidden'));
  const bar = await m.evaluate(() => {
    const r = document.querySelector('.action-bar').getBoundingClientRect();
    return {
      inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.top >= 0,
      w: Math.round(r.width),
    };
  });
  t.check('mobile : la barre des actions tient à l’écran', bar.inside, JSON.stringify(bar));
  await m.evaluate(() => document.querySelectorAll('.action-bar button')[5].click());
  await sleep(1500);
  t.check(
    'mobile : choisir 🎈 change le gros bouton',
    await waitFor(
      m,
      () => document.querySelector('.b-throw .ico')?.textContent === '🎈',
      null,
      8000,
    ),
    await m.evaluate(() => document.querySelector('.b-throw')?.textContent),
  );
  await m.tap('.action-bar button:nth-child(2)');
  t.check(
    'mobile : un toucher sur 🫧 la choisit',
    await waitFor(m, () => window.__village.actions.current.id === 'bubbles', null, 8000),
  );
  await m.evaluate(() => (window.__village.actions.bubbles.length = 0));
  await m.tap('.b-throw');
  t.check(
    'mobile : le gros bouton souffle des bulles',
    await waitFor(m, () => window.__village.actions.bubbles.length >= 5, null, 8000),
  );
  await shot(m, 'mobile-actions.png');
  t.checkNoErrors();
}
