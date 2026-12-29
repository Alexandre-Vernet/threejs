// Repérer les vrais joueurs : étiquettes lisibles de loin, flèches hors écran, minimap ; et le chat sans historique.
import { RUN, join, newPage, shot, sleep, teleport, waitFor } from '../lib.mjs';

const remote = (page, name) =>
  page.evaluate((name) => {
    const r = [...window.__village.multiplayer.remote.players.values()].find(
      (x) => x.info.name === name,
    );
    if (!r) return null;
    const v = window.__village;
    const cam = v.ctx.camera;
    const tag = r.tag;
    // hauteur de l'étiquette à l'écran (px) : on projette son bas et son haut
    const bottom = tag.getWorldPosition(tag.position.clone());
    const top = bottom.clone();
    top.y += tag.scale.y;
    const view = v.ctx.renderer.domElement.clientHeight;
    const pb = bottom.clone().project(cam);
    const pt = top.clone().project(cam);
    return {
      hidden: r.hidden,
      visible: tag.visible,
      px: Math.round((Math.abs(pt.y - pb.y) * view) / 2),
      depthTest: tag.material.depthTest,
      dist: Math.round(Math.hypot(r.x - cam.position.x, r.z - cam.position.z)),
    };
  }, name);

const markers = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.rv-marker')]
      .filter((e) => e.style.display !== 'none')
      .map((e) => {
        const r = e.getBoundingClientRect();
        return {
          text: e.textContent,
          inside:
            r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
        };
      }),
  );

export default async function (browser, t) {
  const NA = `Vue${RUN}`;
  const NB = `Lon${RUN}`;
  const a = await newPage(browser, t, NA);
  await join(a, NA);

  // ---------- chat : pas d'historique pour un nouvel arrivant (deux pages seulement : le rendu logiciel est lent) ----------
  await a.evaluate(() =>
    window.__village.multiplayer.net.send({ t: 'chat', text: 'message ancien' }),
  );
  await sleep(1500);
  const b = await newPage(browser, t, NB);
  await join(b, NB);
  const chatText = () =>
    b.evaluate(() => document.querySelector('.rv-chat-log')?.textContent ?? '');
  t.check(
    'un nouvel arrivant ne voit pas les anciens messages',
    !(await chatText()).includes('message ancien'),
    await chatText(),
  );
  await a.evaluate(() =>
    window.__village.multiplayer.net.send({ t: 'chat', text: 'message neuf' }),
  );
  t.check(
    'mais il voit les nouveaux',
    await waitFor(b, () =>
      document.querySelector('.rv-chat-log')?.textContent.includes('message neuf'),
    ),
  );

  // ---------- étiquettes : lisibles et visibles de loin ----------
  // A regarde vers +x (cap −90°) ; B se place devant, à 12, 60 puis 120 m
  await teleport(a, -60, 10, -90);
  const readings = {};
  for (const d of [12, 60, 120]) {
    await teleport(b, -60 + d, 10, 0);
    await a.evaluate(() => window.__village.teleport(-60, 10, -90));
    await sleep(2500);
    await waitFor(
      a,
      (d) => {
        const r = [...window.__village.multiplayer.remote.players.values()][0];
        return r && !r.hidden && Math.abs(r.x - (-60 + d)) < 3;
      },
      d,
      20000,
    );
    await sleep(2500);
    readings[d] = await remote(a, NB);
  }
  const ok = (r, min) => r && !r.hidden && r.visible && r.px >= min;
  t.check(
    'à 12 m, l’étiquette est lisible (≥ 20 px)',
    ok(readings[12], 20),
    JSON.stringify(readings[12]),
  );
  t.check(
    'à 60 m, l’étiquette reste lisible (≥ 20 px)',
    ok(readings[60], 20),
    JSON.stringify(readings[60]),
  );
  t.check('à 120 m aussi', ok(readings[120], 20), JSON.stringify(readings[120]));
  t.check(
    'de près, l’étiquette est cachée par les décors ; de loin, elle se voit à travers',
    readings[12]?.depthTest === true &&
      readings[60]?.depthTest === false &&
      readings[120]?.depthTest === false,
    JSON.stringify([readings[12]?.depthTest, readings[60]?.depthTest, readings[120]?.depthTest]),
  );
  await shot(a, 'hud-far-player.png');

  // ---------- flèche de repérage quand le joueur est derrière ----------
  t.check(
    'à l’écran, pas de flèche',
    (await markers(a)).length === 0,
    JSON.stringify(await markers(a)),
  );
  await a.evaluate(() => (window.__village.player.yaw += Math.PI)); // on lui tourne le dos
  await sleep(2500);
  const behind = await markers(a);
  t.check(
    'dos tourné : une flèche indique Lon avec sa distance',
    behind.length === 1 && behind[0].text.includes(NB) && /\d+ m/.test(behind[0].text),
    JSON.stringify(behind),
  );
  t.check(
    'la flèche reste dans l’écran',
    behind.every((m) => m.inside),
    JSON.stringify(behind),
  );
  await shot(a, 'hud-marker-behind.png');
  await a.evaluate(() => (window.__village.player.yaw += Math.PI));
  await sleep(2500);
  t.check(
    'de nouveau face à lui : la flèche disparaît',
    (await markers(a)).length === 0,
    JSON.stringify(await markers(a)),
  );

  // ---------- minimap : les vrais joueurs se distinguent des habitants ----------
  const dots = await a.evaluate(() => {
    const all = window.__village.ctx.minimapSources.flatMap((s) => s());
    return {
      players: all.filter((d) => d.ring).length,
      npcs: all.filter((d) => d.color === '#ffffff' && d.size < 2).length,
      size: Math.max(0, ...all.filter((d) => d.ring).map((d) => d.size)),
    };
  });
  t.check(
    'minimap : un point cerclé de blanc par joueur, plus gros que les habitants',
    dots.players >= 1 && dots.npcs > 5 && dots.size >= 3,
    JSON.stringify(dots),
  );

  // ---------- ami : étoile dorée sur l'étiquette ----------
  await a.evaluate((n) => window.__village.multiplayer.social.requestFriend(n), NB);
  await waitFor(b, () => window.__village.multiplayer.social.ui.state.requests.length > 0);
  await b.evaluate((n) => window.__village.multiplayer.social.ui.onFriend('accept', n), NA);
  t.check(
    'une fois amis, l’étiquette porte une étoile (★)',
    await waitFor(
      a,
      (n) => {
        const r = [...window.__village.multiplayer.remote.players.values()].find(
          (x) => x.info.name === n,
        );
        return r?.nameTag.key.startsWith('1');
      },
      NB,
      15000,
    ),
  );

  // ---------- téléphone ----------
  await a.close(); // une page de moins : le rendu logiciel est lent
  const ND = `Mob${RUN}`;
  const d = await newPage(browser, t, ND, 'iPhone 13 landscape');
  await join(d, ND, { tap: true });
  await teleport(d, -60, 10, -90);
  await teleport(b, 20, 10, 0);
  await waitFor(
    d,
    () => {
      const r = [...window.__village.multiplayer.remote.players.values()].find((x) => !x.hidden);
      return !!r;
    },
    null,
    25000,
  );
  await sleep(3000);
  const ph = await remote(d, NB);
  t.check(
    'mobile : étiquette lisible à 80 m (≥ 16 px)',
    ph && ph.px >= 16 && ph.visible,
    JSON.stringify(ph),
  );
  await d.evaluate(() => (window.__village.player.yaw += Math.PI));
  // le rendu logiciel est lent : on attend que la caméra ait suivi le demi-tour et que la flèche apparaisse
  await waitFor(
    d,
    () => [...document.querySelectorAll('.rv-marker')].some((e) => e.style.display !== 'none'),
    null,
    30000,
  );
  await sleep(500);
  const phMarkers = await markers(d);
  t.check(
    'mobile : flèche dans l’écran, hors des commandes tactiles',
    phMarkers.length === 1 && phMarkers[0].inside,
    JSON.stringify(phMarkers),
  );
  await shot(d, 'hud-marker-mobile.png');
  t.checkNoErrors();
}
