// Le maire : un feu d'artifice coûte un prix fixe (5 pièces), annoncé puis confirmé, jamais toute la bourse.
import { RUN, interact, join, newPage, send, sleep, teleport, waitFor } from '../lib.mjs';

const coins = (p) => p.evaluate(() => window.__village.ctx.game.coins);
const dialog = (p) => p.evaluate(() => document.getElementById('dialog-text')?.textContent ?? '');

async function talk(p) {
  const label = await interact(p, 'Parler à Monsieur le Maire');
  await sleep(6000); // le texte s'écrit lettre à lettre
  return { label, text: await dialog(p) };
}

export default async function (browser, t) {
  const N = `May${RUN}`;
  const p = await newPage(browser, t, N);
  await join(p, N);
  await p.evaluate(() => {
    window.__shows = 0;
    window.__village.ctx.game.on('fireworks', () => window.__shows++);
  });
  const pos = await p.evaluate(() => {
    const m = window.__village.npcs.find('Monsieur le Maire')[0];
    return { x: m.pos.x, z: m.pos.z };
  });
  await teleport(p, pos.x, pos.z + 1.8);

  // trop peu de pièces : rien n'est pris, le maire dit combien il en manque. Le cadeau d'accueil est d'abord dépensé
  // en baguettes (1 pièce chacune), pour repartir de zéro.
  const start = await coins(p);
  for (let i = 0; i < start; i++) {
    await send(p, { t: 'buy', shop: 'bakery', item: 'baguette', rid: 9000 + i });
    await sleep(200); // sans rafale (limite de messages du serveur)
  }
  t.check(
    'cadeau d’accueil dépensé',
    await waitFor(p, () => window.__village.ctx.game.coins === 0, null, 20000),
    `${start} → ${await coins(p)}`,
  );
  for (let i = 100; i < 103; i++) await send(p, { t: 'collect', coin: i });
  await waitFor(p, () => window.__village.ctx.game.coins >= 3, null, 20000);
  const poor = await coins(p);
  const r0 = await talk(p);
  t.check('le maire est trouvé', !!r0.label, String(r0.label));
  t.check(
    'avec 3 pièces : rien n’est pris',
    (await coins(p)) === poor,
    `${poor} → ${await coins(p)}`,
  );
  t.check('…et il dit combien il en manque', /manque 2/.test(r0.text), r0.text);

  // 40 pièces : il annonce le prix sans rien prendre
  for (let i = 103; i < 143; i++) await send(p, { t: 'collect', coin: i });
  await waitFor(p, () => window.__village.ctx.game.coins >= 30, null, 30000);
  const rich = await coins(p);
  const r1 = await talk(p);
  t.check(
    'il annonce le prix (5 pièces)',
    /5 pièces/.test(r1.text) && /confirmer/.test(r1.text),
    r1.text,
  );
  t.check('rien n’est pris à l’annonce', (await coins(p)) === rich, `${rich} → ${await coins(p)}`);
  t.check(
    'pas de feu d’artifice avant confirmation',
    (await p.evaluate(() => window.__shows)) === 0,
  );

  // confirmation : exactement 5 pièces, quel que soit le portefeuille
  await sleep(500);
  const r2 = await talk(p);
  t.check(
    'confirmé : exactement 5 pièces prises',
    (await coins(p)) === rich - 5,
    `${rich} → ${await coins(p)}`,
  );
  t.check('le feu d’artifice part', await waitFor(p, () => window.__shows === 1, null, 5000));
  t.check('le maire le dit sans demander plus', /pas une de plus/.test(r2.text), r2.text);
  // le serveur est d'accord : le solde reçu après la dépense est le même
  await sleep(1500);
  t.check(
    'solde du serveur identique',
    await waitFor(p, (n) => window.__village.ctx.game.coins === n, rich - 5, 8000),
  );

  // pendant le spectacle : aucune seconde facture
  const r3 = await talk(p);
  t.check('pendant le spectacle : rien de plus', (await coins(p)) === rich - 5, r3.text);
  t.check('…et il le précise', /spectacle/.test(r3.text), r3.text);
}
