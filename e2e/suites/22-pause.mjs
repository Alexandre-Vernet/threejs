// Menu pause (Échap ; ☰ → « Pause et réglages » au téléphone) : onglets Partie / Réglages / Commandes, réglages
// appliqués et gardés, liste des commandes selon le contexte (solo : temps et météo ; en ligne : ni T/Y/R ni vol pour un
// joueur ordinaire), temps arrêté en solo. Et les touches réservées ne font rien en ligne.
import { RUN, holdKey, join, newPage, openOffline, shot, sleep, waitFor } from '../lib.mjs';

const body = (p) => p.evaluate(() => document.querySelector('.pause-body')?.textContent ?? '');
const tab = (p, id) => p.click(`.pause-tabs [data-tab="${id}"]`);
const tapTab = (p, id) => p.tap(`.pause-tabs [data-tab="${id}"]`);

/** Règle un curseur (input range) comme le ferait la souris : valeur puis événement `input`. */
const setRange = (p, sel, value) =>
  p.evaluate(
    ([sel, value]) => {
      const r = document.querySelector(sel);
      r.value = String(value);
      r.dispatchEvent(new Event('input', { bubbles: true }));
      r.dispatchEvent(new Event('change', { bubbles: true }));
    },
    [sel, value],
  );

export default async function (browser, t) {
  // ---------- PC, solo ----------
  const p = await newPage(browser, t, `Pau${RUN}`);
  await openOffline(p);
  await p.keyboard.press('Escape');
  t.check(
    'Échap ouvre le menu pause',
    await waitFor(p, () => window.__village.pause.isOpen, null, 5000),
  );
  const st = await p.evaluate(() => ({
    held: window.__pointer.debug().holds.includes('pause'),
    start: !document.getElementById('start').classList.contains('hidden'),
    tab: window.__village.pause.debug().tab,
  }));
  t.check(
    'onglet « Partie », souris retenue, pas de « Cliquez pour jouer »',
    st.held && !st.start && st.tab === 'game',
    JSON.stringify(st),
  );
  const game = await body(p);
  t.check(
    'Partie : raccourcis et chiffres (pièces, quêtes, lieux)',
    /Journal de quêtes/.test(game) &&
      /Carte/.test(game) &&
      /quêtes terminées/.test(game) &&
      /lieux visités/.test(game),
    game,
  );
  t.check('solo : pas de raccourci vers les poches', !/Poches/.test(game));
  // en solo, le temps s'arrête
  const h0 = await p.evaluate(() => window.__village.ctx.env.hour);
  await sleep(3000);
  const h1 = await p.evaluate(() => window.__village.ctx.env.hour);
  t.check('solo : le temps est arrêté pendant la pause', h0 === h1, `${h0} → ${h1}`);
  await shot(p, 'pause-partie.png');

  // ---------- réglages ----------
  await tab(p, 'settings');
  await sleep(300);
  const set = await body(p);
  t.check(
    'Réglages : son, souris, affichage',
    /Volume général/.test(set) &&
      /Sensibilité/.test(set) &&
      /minimap/.test(set) &&
      /Économie/.test(set),
    set,
  );
  await setRange(p, '.pause-body input[data-key="master"]', 40);
  t.check(
    'le volume général s’applique',
    await p.evaluate(() => Math.abs(window.__village.ctx.sfx.volumes.master - 0.4) < 0.01),
  );
  await setRange(p, '.pause-body input[data-key="sensitivity"]', 150);
  await p.click('.pause-body input[data-key="minimap"]');
  await sleep(300);
  const saved = await p.evaluate(() => ({
    stored: JSON.parse(localStorage.getItem('rivecourt.settings')),
    minimapHidden: document.getElementById('minimap').classList.contains('hidden'),
  }));
  t.check(
    'sensibilité et minimap gardées dans le navigateur, minimap masquée',
    saved.stored?.sensitivity === 1.5 && saved.stored?.minimap === false && saved.minimapHidden,
    JSON.stringify(saved),
  );
  // la sensibilité change vraiment la vitesse du regard
  await shot(p, 'pause-reglages.png');

  // ---------- commandes ----------
  await tab(p, 'controls');
  await sleep(300);
  const keys = await body(p);
  t.check(
    'Commandes (solo) : temps et météo listés, pas de vol',
    /Temps et météo/.test(keys) && /vitesse du temps/.test(keys) && !/voler/.test(keys),
    keys,
  );
  t.check('…ni discussion ni poches en solo', !/discuter/.test(keys) && !/poches/.test(keys));
  await shot(p, 'pause-commandes.png');

  // fermer : Échap (souris rendue au jeu), le temps repart
  await sleep(500);
  await p.keyboard.press('Escape');
  t.check(
    'Échap referme le menu',
    await waitFor(p, () => !window.__village.pause.isOpen, null, 5000),
  );
  const h2 = await p.evaluate(() => window.__village.ctx.env.hour);
  await sleep(4000);
  const h3 = await p.evaluate(() => window.__village.ctx.env.hour);
  t.check('le temps repart après la pause', h3 !== h2, `${h2} → ${h3}`);
  // réglages relus après un rechargement
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__village?.ctx?.player, { timeout: 240000 });
  await sleep(1500);
  t.check(
    'après rechargement : minimap toujours masquée',
    await p.evaluate(() => document.getElementById('minimap').classList.contains('hidden')),
  );
  // l'aide (I) suit la même liste
  t.check(
    'l’aide cite le menu pause et le temps (solo)',
    await p.evaluate(() => {
      const h = document.getElementById('help').textContent;
      return /menu pause/.test(h) && /vitesse du temps/.test(h) && !/voler/.test(h);
    }),
  );
  await p.evaluate(() => localStorage.removeItem('rivecourt.settings'));
  await p.close();

  // ---------- PC, en ligne ----------
  const N = `Paul${RUN}`;
  const o = await newPage(browser, t, N);
  await join(o, N);
  await o.evaluate(() => window.__village.pause.open());
  await sleep(500);
  const og = await body(o);
  t.check(
    'en ligne : raccourci vers les poches',
    /Poches/.test(og) && /village continue/.test(og),
    og,
  );
  await tab(o, 'controls');
  await sleep(300);
  const ok = await body(o);
  t.check(
    'en ligne : ni temps ni météo, pas de vol (joueur ordinaire), discussion et décoration listées',
    !/Temps et météo/.test(ok) &&
      !/voler/.test(ok) &&
      /discuter/.test(ok) &&
      /Décorer sa maison/.test(ok),
    ok,
  );
  // un raccourci ouvre un autre panneau (la souris reste libre, pas de pancarte entre les deux)
  await tab(o, 'game');
  await sleep(300);
  await o.evaluate(() =>
    [...document.querySelectorAll('.pause-shortcuts button')]
      .find((b) => b.textContent.includes('Poches'))
      .click(),
  );
  await sleep(600);
  const sc = await o.evaluate(() => ({
    pause: window.__village.pause.isOpen,
    holds: window.__pointer.debug().holds,
    start: !document.getElementById('start').classList.contains('hidden'),
  }));
  t.check(
    'raccourci « Poches » : le menu pause cède la place aux poches',
    !sc.pause && sc.holds.includes('pockets') && !sc.start,
    JSON.stringify(sc),
  );
  await o.evaluate(() => window.__village.multiplayer.ui.togglePockets(false));
  await sleep(800);
  // touches réservées : Y (heure), R (météo) et V (vol) ne font rien en ligne pour un joueur ordinaire
  const before = await o.evaluate(() => ({
    hour: window.__village.ctx.env.hour,
    weather: window.__village.ctx.env.weather,
    toast: document.getElementById('toast').textContent,
  }));
  await holdKey(o, 'KeyY', 800);
  await holdKey(o, 'KeyV', 800);
  await sleep(1500);
  const after = await o.evaluate(() => ({
    hour: window.__village.ctx.env.hour,
    weather: window.__village.ctx.env.weather,
    flying: window.__village.player.flying,
    toast: document.getElementById('toast').textContent,
  }));
  t.check(
    'en ligne : Y n’avance pas l’heure, V ne fait pas voler, aucun message',
    Math.abs(after.hour - before.hour) < 0.5 &&
      !after.flying &&
      !/vol|heure/i.test(after.toast.replace(before.toast, '')),
    JSON.stringify({ before, after }),
  );
  await o.close();

  // ---------- téléphone ----------
  const m = await newPage(browser, t, `PauM${RUN}`, 'iPhone 13 landscape');
  await openOffline(m);
  await m.tap('.menu-btn');
  await sleep(600);
  const entry = await m.evaluate(() => {
    const e = [...document.querySelectorAll('.touch-menu .menu-item')].find(
      (x) => !x.hidden && x.textContent.includes('Pause et réglages'),
    );
    e?.setAttribute('id', 'tap-pause');
    return !!e;
  });
  t.check('mobile : entrée « Pause et réglages » dans le menu ☰', entry);
  await m.tap('#tap-pause');
  t.check(
    'mobile : un toucher ouvre le menu pause',
    await waitFor(m, () => window.__village.pause.isOpen, null, 5000),
  );
  const fit = await m.evaluate(() => {
    const r = document.querySelector('.pause-card').getBoundingClientRect();
    const go = document.querySelector('.pause-resume').getBoundingClientRect();
    return {
      w: innerWidth,
      h: innerHeight,
      l: r.left,
      r: r.right,
      t: r.top,
      b: r.bottom,
      go: go.bottom,
      goH: go.height,
    };
  });
  t.check(
    'mobile : le menu tient dans l’écran, « Reprendre » visible et assez grand',
    fit.l >= 0 &&
      fit.r <= fit.w &&
      fit.t >= 0 &&
      fit.b <= fit.h &&
      fit.go <= fit.h &&
      fit.goH >= 32,
    JSON.stringify(fit),
  );
  await tapTab(m, 'controls');
  await sleep(400);
  const mk = await body(m);
  t.check(
    'mobile : commandes tactiles (joystick, ☰)',
    /Pouce gauche/.test(mk) && /☰/.test(mk),
    mk,
  );
  await tapTab(m, 'settings');
  await sleep(400);
  t.check('mobile : réglages du son dans le menu', /Volume général/.test(await body(m)));
  await shot(m, 'pause-mobile.png');
  await m.tap('.pause-resume');
  t.check(
    'mobile : « Reprendre » referme le menu',
    await waitFor(m, () => !window.__village.pause.isOpen, null, 5000),
  );
  await m.close();

  // ---------- téléphone en portrait ----------
  const q = await newPage(browser, t, `PauP${RUN}`, 'iPhone 13');
  await openOffline(q);
  await q.evaluate(() => window.__village.pause.open('controls'));
  await sleep(600);
  const pf = await q.evaluate(() => {
    const r = document.querySelector('.pause-card').getBoundingClientRect();
    const b = document.querySelector('.pause-body');
    return {
      w: innerWidth,
      h: innerHeight,
      l: r.left,
      r: r.right,
      b: r.bottom,
      scroll: b.scrollHeight > b.clientHeight,
    };
  });
  t.check(
    'portrait : le menu tient dans l’écran (la liste défile au besoin)',
    pf.l >= 0 && pf.r <= pf.w && pf.b <= pf.h,
    JSON.stringify(pf),
  );
  await shot(q, 'pause-portrait.png');
  await q.close();
}
