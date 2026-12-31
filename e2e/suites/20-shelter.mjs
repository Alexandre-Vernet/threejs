// Bâtiments où l'on entre à pied (hôtel, cathédrale, cinéma, caserne, gare, garage, stands du circuit, auvents…) : pas
// d'herbe qui traverse un sol, ni pluie ni neige sous un toit ni dans les intérieurs. Et le voleur de sacs court sur les trottoirs, jamais à travers les murs.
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

  // ---------- herbe qui traverse un sol construit (dalle du garage, terrasses, quais…) ----------
  // rayon vers le bas au-dessus de chaque touffe : rien de construit ne doit se trouver entre 0 et 40 cm
  const scan = await p.evaluate(() => {
    const T = window.__three,
      ctx = window.__village.ctx;
    ctx.scene.updateMatrixWorld(true);
    const solids = [],
      tufts = [];
    ctx.scene.traverse((o) => {
      if (o.isInstancedMesh) {
        const g = o.geometry;
        if (g.type === 'ConeGeometry' && g.parameters.radius === 0.09) {
          const a = o.instanceMatrix.array;
          for (let i = 0; i < o.count; i++) tufts.push([a[i * 16 + 12], a[i * 16 + 14]]);
        }
        return;
      }
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.every((m) => m.transparent && m.opacity < 0.9)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (b.max.x > 1500 || b.min.x < -1500) return; // intérieurs (loin du village)
      if ((b.max.x - b.min.x) * (b.max.z - b.min.z) > 60000) return; // terrain, ciel
      solids.push(o);
    });
    const rc = new T.Raycaster();
    const down = new T.Vector3(0, -1, 0),
      up = new T.Vector3(0, 1, 0),
      from = new T.Vector3();
    const floors = [];
    for (const [x, z] of tufts) {
      rc.set(from.set(x, 0.5, z), down);
      rc.far = 0.49;
      const h = rc.intersectObjects(solids, false)[0];
      if (h && h.point.y > 0.005 && h.point.y < 0.4 && floors.length < 8)
        floors.push([+x.toFixed(1), +z.toFixed(1)]);
    }
    // toits sous lesquels on marche (rayon vers le haut, et aussi 1,5 m autour : pas un simple débord de toiture)
    // sans abri déclaré : la pluie y tomberait. Feuillages (sphères, cônes) et manège exclus.
    const hit = (x, z) => {
      rc.set(from.set(x, 1.8, z), up);
      rc.near = 0.4;
      rc.far = 12;
      const h = rc.intersectObjects(solids, false)[0];
      return (
        h &&
        !['SphereGeometry', 'ConeGeometry', 'CylinderGeometry'].includes(h.object.geometry.type)
      );
    };
    const inR = (x, z, r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
    const open = new Map();
    for (let x = -420; x <= 420; x += 2.5)
      for (let z = -420; z <= 420; z += 2.5) {
        if (ctx.colliders.isBlocked(x, z, 0.3) || ctx.roofs.some((r) => inR(x, z, r))) continue;
        if (
          !hit(x, z) ||
          !hit(x + 1.5, z) ||
          !hit(x - 1.5, z) ||
          !hit(x, z + 1.5) ||
          !hit(x, z - 1.5)
        )
          continue;
        const k = `${Math.round(x / 10) * 10},${Math.round(z / 10) * 10}`;
        open.set(k, (open.get(k) ?? 0) + 1);
      }
    return { tufts: tufts.length, floors, open: [...open].filter(([, n]) => n >= 3) };
  });
  t.check(
    'aucune touffe d’herbe ne traverse un sol construit (garage, terrasses…)',
    scan.tufts > 1000 && scan.floors.length === 0,
    JSON.stringify(scan.floors),
  );
  t.check(
    'tout toit sous lequel on marche est un abri déclaré (ni pluie ni neige dessous)',
    scan.open.length === 0,
    JSON.stringify(scan.open),
  );

  // ---------- intérieurs : ni neige ni pluie, ni herbe ----------
  const rooms = await p.evaluate(() =>
    [...new Set(window.__village.ctx.interiors.doors.map((d) => d.key))].filter(
      (k) => k.startsWith('civic:') || k.startsWith('shop:'),
    ),
  );
  const wet = [];
  for (const key of rooms.slice(0, 12)) {
    await p.evaluate((key) => {
      const v = window.__village,
        d = v.ctx.interiors.doors.find((x) => x.key === key);
      v.teleport(d.pos.x + d.out.x * 1.5, d.pos.z + d.out.z * 1.5, 0);
    }, key);
    await sleep(500);
    await p.evaluate(() => {
      const it = window.__village.ctx.interactables.find((i) => {
        try {
          return (
            i.label()?.startsWith('Entrer') &&
            Math.hypot(
              i.pos.x - window.__village.player.pos.x,
              i.pos.z - window.__village.player.pos.z,
            ) < 4
          );
        } catch {
          return false;
        }
      });
      it?.action();
    });
    const inside = await waitFor(
      p,
      (k) => window.__village.ctx.interiors.inside?.room.spec.key === k,
      key,
      15000,
    );
    if (!inside) continue;
    const ok = await waitFor(p, () => !window.__village.ctx.env.snow.visible, null, 10000);
    if (!ok) wet.push(key);
    await p.evaluate(() => window.__village.ctx.interiors.exit());
    await waitFor(p, () => !window.__village.ctx.interiors.inside, null, 8000);
  }
  t.check(
    'dans les intérieurs : pas de neige',
    wet.length === 0,
    `${rooms.length} pièces, ${JSON.stringify(wet)}`,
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
