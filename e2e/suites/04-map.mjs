// Grande carte et redimensionnements (le canvas ne doit jamais être effacé hors du rendu : sinon l'écran clignote).
import { RUN, holdKey, join, newPage, shot, sleep } from '../lib.mjs';

export default async function (browser, t) {
  const p = await newPage(browser, t, 'carte');
  // espion : chaque affectation de la largeur du canvas du jeu est notée, avec le moment (dans une image ou non)
  await p.evaluateOnNewDocument(() => {
    window.__inFrame = false;
    window.__widthSets = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) =>
      raf((time) => {
        window.__inFrame = true;
        try {
          fn(time);
        } finally {
          window.__inFrame = false;
        }
      });
    const desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
    Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
      get: desc.get,
      set(v) {
        if (this.id === 'app') window.__widthSets.push(window.__inFrame);
        desc.set.call(this, v);
      },
      configurable: true,
    });
  });
  await join(p, `Map${RUN}`);
  await p.evaluate(() => {
    window.__widthSets = [];
    for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('resize'));
  });
  await sleep(2000);
  const same = await p.evaluate(() => window.__widthSets.slice());
  t.check(
    '« resize » sans changement de taille : canvas intact',
    same.length === 0,
    JSON.stringify(same),
  );
  await p.setViewport({ width: 900, height: 600 });
  await sleep(3000);
  const real = await p.evaluate(() => window.__widthSets.slice());
  t.check(
    'vrai redimensionnement : appliqué dans une image',
    real.length > 0 && real.every(Boolean),
    JSON.stringify(real),
  );
  await p.evaluate(() => {
    const v = window.__village;
    v.pr = v.pr > 0.7 ? 0.6 : 0.9;
    v.resizePending = true;
    window.__widthSets = [];
  });
  await sleep(3000);
  const pr = await p.evaluate(() => window.__widthSets.slice());
  t.check(
    'changement de résolution : appliqué dans une image',
    pr.length > 0 && pr.every(Boolean),
    JSON.stringify(pr),
  );

  // grande carte
  await holdKey(p, 'KeyN', 900);
  t.check('N ouvre la grande carte', await p.evaluate(() => window.__village.bigmap.isOpen));
  await sleep(800);
  const px = await p.evaluate(() => {
    const c = document.querySelector('.bigmap canvas');
    return [c.width, ...c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data];
  });
  t.check('carte dessinée', px[0] > 500 && px[4] === 255, JSON.stringify(px));
  // pas de voitures de passage sur les cartes (points jaunes qui défilaient)
  t.check(
    'aucune voiture de passage sur la carte',
    await p.evaluate(
      () =>
        !window.__village.ctx.minimapSources
          .flatMap((f) => f())
          .some((d) => d.color === '#ffd23f' && d.size === 3),
    ),
  );
  // boutiques : liste sur le côté (bouton 🛍️ si elle est repliée), toucher un nom centre la carte dessus
  if (await p.evaluate(() => document.querySelector('.bigmap-shops').hidden))
    await p.click('.bigmap-tools button[title="Boutiques"]');
  const list = await p.evaluate(() =>
    [...document.querySelectorAll('.bigmap-shops button')].map((b) => b.textContent),
  );
  t.check('liste des boutiques sur la carte', list.length >= 10, list.join(', '));
  const target = await p.evaluate(() => {
    const b = [...document.querySelectorAll('.bigmap-shops button')].find((x) =>
      /Fleur/.test(x.textContent),
    );
    b.click();
    const m = window.__village.bigmap;
    const pl = m.places().find((q) => b.textContent.includes(q.title));
    return { cx: m.cx, cz: m.cz, x: pl.x, z: pl.z, rel: m.zoom / m.fitZoom() };
  });
  t.check(
    'toucher une boutique de la liste centre et zoome la carte dessus',
    Math.hypot(target.cx - target.x, target.cz - target.z) < 30 && target.rel >= 3,
    JSON.stringify(target),
  );
  await sleep(1200);
  await shot(p, 'map-shop-focus.png');
  await p.mouse.move(450, 320);
  for (let i = 0; i < 6; i++) {
    await p.mouse.wheel({ deltaY: -300 });
    await sleep(60);
  }
  const z = await p.evaluate(
    () => window.__village.bigmap.zoom / window.__village.bigmap.fitZoom(),
  );
  t.check('molette : zoom', z > 2.5, z.toFixed(2));
  await sleep(500);
  await shot(p, 'map.png');
  await p.keyboard.press('Escape');
  t.check('Échap ferme la carte', await p.evaluate(() => !window.__village.bigmap.isOpen));
  // fermer la carte rend la souris au jeu ; pour cliquer sur la minimap, le joueur la libère d'abord (Échap)
  await p.evaluate(() => document.exitPointerLock());
  await sleep(800);
  await p.click('#minimap');
  t.check(
    'clic sur la minimap : ouvre la carte',
    await p.evaluate(() => window.__village.bigmap.isOpen),
  );
  await p.click('.bigmap-tools button[title="Fermer"]');
  // rendu logiciel lent : on réessaie tant que la minimap est visible
  for (let k = 0; k < 3; k++) {
    if (await p.evaluate(() => document.getElementById('minimap').classList.contains('hidden')))
      break;
    await p.keyboard.down('ShiftLeft');
    await sleep(1200);
    await holdKey(p, 'KeyN', 1500);
    await p.keyboard.up('ShiftLeft');
    await sleep(1500);
    if (await p.evaluate(() => window.__village.bigmap.isOpen)) await p.keyboard.press('Escape');
  }
  t.check(
    'Maj+N masque la minimap',
    await p.evaluate(
      () =>
        document.getElementById('minimap').classList.contains('hidden') &&
        !window.__village.bigmap.isOpen,
    ),
  );
}
