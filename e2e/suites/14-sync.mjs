// Reprise de la partie d'un appareil à l'autre : premiers pas, quêtes en cours et terminées, lieux visités
// sont conservés par le serveur (même profil = même code de récupération), pas seulement dans le navigateur.
import { RUN, gotoGame, join, newPage, sleep, waitFor } from '../lib.mjs';

/** Rejoint le village avec un profil existant (même jeton) : comme saisir son code de récupération sur un autre appareil. */
async function joinWithProfile(page, profile, tap = false) {
  await gotoGame(page, '?debug');
  await page.evaluate((p) => localStorage.setItem('rivecourt.profile', JSON.stringify(p)), profile);
  await gotoGame(page, '?debug');
  await page.waitForSelector('.rv-join-go', { timeout: 240000 });
  if (tap) await page.tap('.rv-join-go');
  else await page.click('.rv-join-go');
  await page.waitForFunction(() => window.__village?.multiplayer?.selfId > 0, { timeout: 90000 });
  await sleep(2000);
}

const state = (page) =>
  page.evaluate(() => {
    const v = window.__village.ctx;
    return {
      guide: v.progress.collect().guide,
      quests: v.quests.export().map((q) => q.id),
      done: v.quests.debug().done,
      visited: v.game.exportVisited().map((p) => p.id),
      badges: document.querySelectorAll('#badges span').length,
      guideShown: !!document.querySelector('.guide'),
    };
  });

/** Laisse partir la sauvegarde (envoi différé de quelques secondes) puis la fait relire par le serveur. */
const settle = () => sleep(5500);

export default async function (browser, t) {
  const N = `Syn${RUN}`;

  // ---------- 1. sur PC : quelques pas, une quête, un lieu ----------
  const pc = await newPage(browser, t, N);
  await join(pc, N);
  const profile = await pc.evaluate(() => JSON.parse(localStorage.getItem('rivecourt.profile')));
  await pc.evaluate(() => {
    const g = window.__village.ctx.game;
    g.emit('talk');
    g.emit('coin');
    g.visit('cinema', '🎬', 'Le cinéma');
    window.__village.ctx.quests.onTalk('Jean-Pierre'); // accepte « Croissants chauds »
    window.__village.ctx.quests.onTalk('Mamie Odette'); // « Où est Minou ? »
  });
  await settle();
  const a = await state(pc);
  t.check(
    'PC : premiers pas enregistrés',
    a.guide.done.includes('talk') && a.guide.done.includes('coin'),
    JSON.stringify(a.guide),
  );
  t.check('PC : deux quêtes en cours', a.quests.length === 2, a.quests.join(','));
  await pc.close();

  // ---------- 2. sur téléphone, même profil : on reprend là où on s'était arrêté ----------
  const phone = await newPage(browser, t, N, 'iPhone 13 landscape');
  await joinWithProfile(phone, profile, true);
  const b = await state(phone);
  t.check(
    'téléphone : mêmes objectifs cochés',
    b.guide.done.includes('talk') && b.guide.done.includes('coin'),
    JSON.stringify(b.guide),
  );
  t.check('téléphone : le guide est toujours là, pas redémarré', b.guideShown && !b.guide.closed);
  t.check(
    'téléphone : les quêtes en cours sont reprises',
    b.quests.includes('croissants') && b.quests.includes('minou'),
    b.quests.join(','),
  );
  t.check(
    'téléphone : le lieu visité est repris, avec son badge',
    b.visited.includes('cinema') && b.badges >= 1,
    `${b.visited} / ${b.badges} badges`,
  );
  t.check(
    'téléphone : le suivi des quêtes affiche la quête reprise',
    (await phone.evaluate(() => document.querySelector('.hud .quests')?.textContent ?? '')).length >
      5,
  );

  // sur téléphone : une quête terminée, le guide fermé
  await phone.evaluate(() => {
    const q = window.__village.ctx.quests;
    q.onTalk('Colette');
    q.onTalk('Jean-Pierre');
    document.querySelector('.guide-skip')?.click();
  });
  await waitFor(
    phone,
    () => window.__village.ctx.quests.debug().done.includes('croissants'),
    null,
    5000,
  );
  await settle();
  const c = await state(phone);
  t.check(
    'téléphone : quête terminée',
    c.done.includes('croissants') && !c.quests.includes('croissants'),
    JSON.stringify(c),
  );
  t.check('téléphone : guide fermé', c.guide.closed && !c.guideShown);
  await phone.close();

  // ---------- 3. retour sur PC : rien ne revient ----------
  const pc2 = await newPage(browser, t, N);
  await joinWithProfile(pc2, profile);
  const d = await state(pc2);
  t.check(
    'PC : la quête terminée ne revient pas',
    d.done.includes('croissants') && !d.quests.includes('croissants'),
    JSON.stringify(d),
  );
  t.check(
    'PC : l’autre quête est toujours en cours',
    d.quests.includes('minou'),
    d.quests.join(','),
  );
  t.check('PC : le guide ne revient pas', d.guide.closed && !d.guideShown, JSON.stringify(d.guide));
  t.check('PC : le lieu visité est conservé', d.visited.includes('cinema'));
  // et un navigateur vierge (rien en mémoire locale) retrouve tout aussi bien sa partie
  await pc2.close();
  const pc3 = await newPage(browser, t, N);
  await joinWithProfile(pc3, profile);
  const e = await state(pc3);
  t.check(
    'navigateur vierge : tout vient du serveur',
    e.guide.closed &&
      !e.guideShown &&
      e.quests.includes('minou') &&
      e.done.includes('croissants') &&
      e.visited.includes('cinema'),
    JSON.stringify(e),
  );
}
