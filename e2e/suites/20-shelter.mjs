// Bâtiments où l'on entre à pied (hôtel, cathédrale, cinéma, caserne, gare) : pas d'herbe qui traverse le sol, ni
// pluie ni neige sous le toit. Et le voleur de sacs court sur les trottoirs, jamais à travers les murs.
import { RUN, gotoGame, newPage, shot, sleep, teleport, waitFor } from '../lib.mjs';

/** Ouvre le jeu hors ligne, sous la neige. */
async function openSnowy(p) {
  await gotoGame(p, '?offline&debug&weather=snow&hour=12');
  await p.waitForFunction(() => window.__village?.ctx?.player, { timeout: 240000 });
  await sleep(1500);
}

/** La neige est-elle affichée ? (attend que l'état se stabilise : rendu logiciel lent) */
const snowShown = (p) =>
  p.evaluate(() => {
    const env = window.__village.ctx.env;
    return { snow: env.snow.visible, sheltered: env.sheltered, precip: env.precip };
  });

/** Teste la neige dehors puis sous le toit de chaque bâtiment. */
async function weatherChecks(p, t, label) {
  await waitFor(p, () => window.__village.ctx.env.precip > 0.3, null, 60000);
  await teleport(p, 160, 60);
  await waitFor(p, () => window.__village.ctx.env.snow.visible, null, 15000);
  const out = await snowShown(p);
  t.check(`${label} : il neige dehors`, out.snow && !out.sheltered, JSON.stringify(out));
  const roofs = await p.evaluate(() =>
    window.__village.ctx.roofs.map((r) => ({
      x: (r.minX + r.maxX) / 2,
      z: (r.minZ + r.maxZ) / 2,
    })),
  );
  t.check(`${label} : bâtiments couverts déclarés`, roofs.length >= 6, String(roofs.length));
  const bad = [];
  for (const r of roofs) {
    await teleport(p, r.x, r.z);
    const ok = await waitFor(
      p,
      () => !window.__village.ctx.env.snow.visible && window.__village.ctx.env.sheltered,
      null,
      15000,
    );
    if (!ok) bad.push({ ...r, ...(await snowShown(p)) });
  }
  t.check(`${label} : pas de neige sous les toits`, bad.length === 0, JSON.stringify(bad));
}

export default async function (browser, t) {
  const p = await newPage(browser, t, `Abri${RUN}`);
  await openSnowy(p);

  // ---------- herbe : aucune touffe ni fleur sous un toit ----------
  const grass = await p.evaluate(() => {
    const ctx = window.__village.ctx;
    const inside = (x, z) =>
      ctx.roofs.find((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
    let total = 0;
    const hits = [];
    ctx.scene.traverse((o) => {
      if (!o.isInstancedMesh) return;
      const g = o.geometry;
      const tuft = g.type === 'ConeGeometry' && g.parameters.radius === 0.09;
      const petal = g.type === 'SphereGeometry' && g.parameters.radius === 0.09;
      if (!tuft && !petal) return;
      o.updateMatrixWorld(true);
      const a = o.instanceMatrix.array;
      const e = o.matrixWorld.elements;
      for (let i = 0; i < o.count; i++) {
        const [tx, ty, tz] = [a[i * 16 + 12], a[i * 16 + 13], a[i * 16 + 14]];
        const x = e[0] * tx + e[4] * ty + e[8] * tz + e[12];
        const z = e[2] * tx + e[6] * ty + e[10] * tz + e[14];
        total++;
        if (inside(x, z) && hits.length < 5) hits.push([+x.toFixed(1), +z.toFixed(1)]);
      }
    });
    return { total, hits };
  });
  t.check(
    'aucune touffe d’herbe sous un toit (hôtel, cathédrale…)',
    grass.total > 1000 && grass.hits.length === 0,
    JSON.stringify(grass),
  );

  // ---------- météo ----------
  await weatherChecks(p, t, 'PC');
  // nef de la cathédrale, sous la neige
  const nave = await p.evaluate(() => {
    const r = window.__village.ctx.roofs.find((q) => q.top >= 18);
    return r ? { x: (r.minX + r.maxX) / 2, z: r.maxZ - 6 } : null;
  });
  if (nave) {
    await teleport(p, nave.x, nave.z, 180);
    await sleep(2500);
    await shot(p, 'shelter-cathedral.png');
  }
  await teleport(p, 186, 26, 0);
  await sleep(2500);
  await shot(p, 'shelter-hotel.png');

  // ---------- voleur : il ne traverse aucun mur ----------
  // tout le circuit, mètre par mètre (le rendu logiciel est trop lent pour le voir courir partout)
  const path = await p.evaluate(() => {
    const ctx = window.__village.ctx;
    const loop = ctx.randomEvents.thiefPath;
    const bad = [];
    let length = 0;
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      length += d;
      for (let k = 0; k <= d; k += 0.5) {
        const x = a.x + ((b.x - a.x) * k) / d,
          z = a.z + ((b.z - a.z) * k) / d;
        if (ctx.colliders.isBlocked(x, z, 0.3) && bad.length < 6)
          bad.push([+x.toFixed(1), +z.toFixed(1)]);
      }
    });
    return { points: loop.length, length: Math.round(length), bad };
  });
  t.check(
    'circuit du voleur : aucun mur sur son chemin',
    path.points === 20 && path.bad.length === 0,
    JSON.stringify(path),
  );
  // et en vrai : il court, jamais dans un mur
  await teleport(p, 0, 40);
  await p.evaluate(() => window.__village.ctx.randomEvents.trigger('thief'));
  const run = await p.evaluate(async () => {
    const ctx = window.__village.ctx;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const seen = [];
    const bad = [];
    for (let i = 0; i < 60; i++) {
      const d = ctx.minimapSources
        .flatMap((f) => f())
        .find((x) => x.color === '#ff3b3b' && x.size === 4.5);
      if (d) {
        seen.push([d.x, d.z]);
        if (ctx.colliders.isBlocked(d.x, d.z, 0.3) && bad.length < 5)
          bad.push([+d.x.toFixed(1), +d.z.toFixed(1)]);
      }
      await wait(250);
    }
    let dist = 0;
    for (let i = 1; i < seen.length; i++)
      dist += Math.hypot(seen[i][0] - seen[i - 1][0], seen[i][1] - seen[i - 1][1]);
    return { samples: seen.length, dist: Math.round(dist), bad };
  });
  t.check(
    'le voleur court sans entrer dans un mur',
    run.samples > 30 && run.dist > 5 && run.bad.length === 0,
    JSON.stringify(run),
  );
  await p.close();

  // ---------- téléphone ----------
  const m = await newPage(browser, t, `AbriM${RUN}`, 'iPhone 13 landscape');
  await openSnowy(m);
  await weatherChecks(m, t, 'mobile');
  await m.close();
}
