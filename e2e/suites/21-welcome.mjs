// Écran d'accueil : aperçu du personnage choisi et galerie des 12 villageois (rendus par le moteur du jeu), sur PC
// et au téléphone (paysage et portrait : tout tient, le bouton d'entrée reste accessible).
import { RUN, gotoGame, newPage, shot, sleep, waitFor } from '../lib.mjs';

/** Nombre de pixels d'une image qui ne sont pas du fond (#e8f0f6) : un personnage est bien dessiné. */
const drawn = (p, sel) =>
  p.evaluate((s) => {
    const img = document.querySelector(s);
    if (!img?.complete || !img.naturalWidth) return 0;
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4)
      if (Math.abs(d[i] - 0xe8) + Math.abs(d[i + 1] - 0xf0) + Math.abs(d[i + 2] - 0xf6) > 40) n++;
    return n;
  }, sel);

async function welcome(p, t, label, tap) {
  await gotoGame(p, '?debug');
  await p.waitForSelector('.rv-join-name', { timeout: 240000 });
  const thumbs = await waitFor(
    p,
    () =>
      [...document.querySelectorAll('.rv-join-face img')].filter((i) => i.src.startsWith('data:'))
        .length === 12,
    null,
    60000,
  );
  t.check(`${label} : galerie des 12 villageois`, thumbs);
  const hero = await drawn(p, '.rv-join-hero');
  t.check(`${label} : aperçu du personnage choisi`, hero > 2000, String(hero));
  const face = await drawn(p, '.rv-join-face:nth-child(8) img');
  t.check(`${label} : vignette dessinée`, face > 1000, String(face));

  // toucher une vignette choisit ce personnage (étiquette, grand aperçu, vignette entourée) ; on part du premier,
  // le personnage de départ est tiré au hasard
  if (tap) await p.tap('.rv-join-face:nth-child(1)');
  else await p.click('.rv-join-face:nth-child(1)');
  await sleep(300);
  const before = await p.evaluate(() => document.querySelector('.rv-join-hero').src);
  if (tap) await p.tap('.rv-join-face:nth-child(9)');
  else await p.click('.rv-join-face:nth-child(9)');
  await sleep(300);
  const pick = await p.evaluate(() => ({
    label: document.querySelector('.rv-join-avatar span').textContent,
    on: [...document.querySelectorAll('.rv-join-face')].findIndex((b) =>
      b.classList.contains('on'),
    ),
    hero: document.querySelector('.rv-join-hero').src,
  }));
  t.check(
    `${label} : une vignette choisit le personnage`,
    pick.label.startsWith('Villageoise C') && pick.on === 8 && pick.hero !== before,
    JSON.stringify({ ...pick, hero: pick.hero.length }),
  );
  if (tap) await p.tap('.rv-join-avatar button:last-child');
  else await p.click('.rv-join-avatar button:last-child');
  await sleep(300);
  const arrow = await p.evaluate(() => ({
    label: document.querySelector('.rv-join-avatar span').textContent,
    on: [...document.querySelectorAll('.rv-join-face')].findIndex((b) =>
      b.classList.contains('on'),
    ),
  }));
  t.check(
    `${label} : ▶ passe au suivant`,
    arrow.label.startsWith('Villageoise D') && arrow.on === 9,
    JSON.stringify(arrow),
  );

  // tout est atteignable : la carte tient en largeur, le bouton d'entrée apparaît après défilement éventuel
  const fit = await p.evaluate(() => {
    const card = document.querySelector('.rv-join-card').getBoundingClientRect();
    const go = document.querySelector('.rv-join-go');
    go.scrollIntoView({ block: 'nearest' });
    const r = go.getBoundingClientRect();
    return {
      w: innerWidth,
      h: innerHeight,
      cardL: Math.round(card.left),
      cardR: Math.round(card.right),
      goTop: Math.round(r.top),
      goBottom: Math.round(r.bottom),
    };
  });
  t.check(
    `${label} : carte dans l'écran, bouton d'entrée visible`,
    fit.cardL >= 0 && fit.cardR <= fit.w && fit.goTop >= 0 && fit.goBottom <= fit.h,
    JSON.stringify(fit),
  );
}

export default async function (browser, t) {
  // ---------- PC ----------
  const p = await newPage(browser, t, `Acc${RUN}`);
  await welcome(p, t, 'PC', false);
  await shot(p, 'welcome.png');
  // le personnage choisi est celui du joueur
  const name = `Acc${RUN}`;
  await p.type('.rv-join-name', name);
  await p.click('.rv-join-go');
  const joined = await waitFor(p, () => window.__village?.multiplayer?.selfId > 0, null, 90000);
  const avatar = await p.evaluate(() => window.__village.multiplayer.profile.avatar);
  t.check('le personnage choisi est le mien en jeu', joined && avatar === 9, String(avatar));
  await p.close();

  // ---------- téléphone ----------
  for (const device of ['iPhone 13 landscape', 'iPhone 13']) {
    const m = await newPage(browser, t, `AccM${RUN}`, device);
    await welcome(m, t, device, true);
    await shot(m, `welcome-${device.replace(/ /g, '-')}.png`);
    await m.close();
  }
}
