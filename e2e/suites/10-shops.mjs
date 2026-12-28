// Boutiques et lieux publics : ouverts jour et nuit, devantures avec une vraie porte ; au téléphone, on entre en touchant l'invite.
import { gotoGame, interact, newPage, shot, sleep, waitFor } from '../lib.mjs';

/** Devant la porte d'une pièce (clé de la pièce), face à elle. */
const standAt = (page, key, dist = 6) =>
  page.evaluate(
    ([key, dist]) => {
      const v = window.__village;
      const d = v.ctx.interiors.doors.find((x) => x.key === key);
      if (!d) return null;
      const yaw = (Math.atan2(d.out.x, d.out.z) * 180) / Math.PI;
      v.teleport(d.pos.x + d.out.x * dist, d.pos.z + d.out.z * dist, yaw, -2);
      return { x: d.pos.x, z: d.pos.z };
    },
    [key, dist],
  );

const insideKey = (page) =>
  page.evaluate(() => window.__village.ctx.interiors.inside?.room.spec.key ?? null);

const openNight = async (browser, t, device) => {
  const p = await newPage(browser, t, device ? 'nuit-mobile' : 'nuit', device);
  await gotoGame(p, '?offline&debug&hour=23&freeze=1');
  await p.waitForFunction(() => window.__village?.ctx?.interiors?.doors?.length > 0, {
    timeout: 240000,
  });
  await sleep(1500);
  return p;
};

export default async function (browser, t) {
  const p = await openNight(browser, t);
  const hour = await p.evaluate(() => window.__village.ctx.env.hour);
  t.check('il est 23 h (heure figée)', Math.abs(hour - 23) < 0.1, String(hour));

  // aucune porte n'affiche « fermé » la nuit
  const labels = await p.evaluate(() => {
    const out = [];
    for (const it of window.__village.ctx.interactables) {
      try {
        const l = it.label();
        if (l && /^(Entrer|Rentrer|Emménager|Régler)|fermé/.test(l)) out.push(l);
      } catch {
        /* libellé dépendant du contexte */
      }
    }
    return out;
  });
  t.check(
    'plus de quarante portes à pousser, aucune « fermée »',
    labels.filter((l) => l.startsWith('Entrer')).length > 40 &&
      !labels.some((l) => /fermé/.test(l)),
    `${labels.length} libellés, ex. ${labels.slice(0, 2).join(' | ')}`,
  );

  // chaque lieu qui avait des horaires s'ouvre la nuit, et on n'en est pas chassé
  const places = [
    ['civic:supermarket', 'Supermarché'],
    ['civic:museum', 'Musée'],
    ['civic:school', 'Salle de classe'],
    ['civic:library', 'Médiathèque'],
    ['civic:gym', 'Salle de sport'],
  ];
  for (const [key, title] of places) {
    const at = await standAt(p, key, 2);
    if (!at) {
      t.check(`${title} : porte trouvée`, false);
      continue;
    }
    await sleep(600);
    const label = await interact(p, `Entrer : ${title}`);
    t.check(`${title} : « ${label} » à 23 h`, label === `Entrer : ${title}`);
    t.check(
      `${title} : on entre`,
      await waitFor(
        p,
        (k) => window.__village.ctx.interiors.inside?.room.spec.key === k,
        key,
        15000,
      ),
    );
    await sleep(4000); // avant : « ferme : à demain ! » et on était reconduit dehors
    t.check(`${title} : on y reste`, (await insideKey(p)) === key);
    await p.evaluate(() => window.__village.ctx.interiors.exit());
    await waitFor(p, () => !window.__village.ctx.interiors.inside, null, 8000);
  }

  // une boutique ordinaire (rue commerçante) aussi
  const shopKey = await p.evaluate(() =>
    window.__village.ctx.interiors.doors.map((d) => d.key).find((k) => k.startsWith('shop')),
  );
  if (shopKey) {
    await standAt(p, shopKey, 2);
    await sleep(600);
    await interact(p, 'Entrer');
    t.check(
      'une boutique s’ouvre la nuit',
      await waitFor(
        p,
        (k) => window.__village.ctx.interiors.inside?.room.spec.key === k,
        shopKey,
        15000,
      ),
      shopKey,
    );
    await sleep(3000);
    t.check('et on n’en est pas chassé', (await insideKey(p)) === shopKey);
    await p.evaluate(() => window.__village.ctx.interiors.exit());
    await waitFor(p, () => !window.__village.ctx.interiors.inside, null, 8000);
  } else t.check('une boutique ordinaire existe', false);

  // devantures : une porte dessinée (captures à regarder dans e2e/out)
  for (const [key] of places.filter(([k]) =>
    ['civic:supermarket', 'civic:gym', 'civic:library', 'civic:museum'].includes(k),
  )) {
    await standAt(p, key, 9);
    await p.evaluate(() => (window.__village.ctx.env.hour = 12));
    await sleep(2500);
    await shot(p, `devanture-${key.slice(6)}.png`);
  }
  t.check('devantures photographiées', true);
  t.checkNoErrors();
  await p.close();

  // ---------- téléphone : on entre en touchant l'invite, de nuit ----------
  const m = await openNight(browser, t, 'iPhone 13 landscape');
  await standAt(m, 'civic:supermarket', 2);
  await m.evaluate(() => {
    document.getElementById('start')?.classList.add('hidden');
  });
  t.check(
    'mobile : l’invite propose d’entrer au supermarché',
    await waitFor(
      m,
      () =>
        /Supermarché/.test(document.getElementById('prompt').textContent) &&
        window.__village.hud.promptVisible,
      null,
      15000,
    ),
    await m.evaluate(() => document.getElementById('prompt').textContent),
  );
  await m.tap('#prompt');
  t.check(
    'mobile : un toucher sur l’invite fait entrer (de nuit)',
    await waitFor(
      m,
      () => window.__village.ctx.interiors.inside?.room.spec.key === 'civic:supermarket',
      null,
      15000,
    ),
  );
  await shot(m, 'mobile-supermarche-nuit.png');
  t.checkNoErrors();
}
