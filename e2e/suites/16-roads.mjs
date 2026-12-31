// La route reste libre : aucun obstacle (plot, borne, mobilier…) sur la chaussée des avenues, de l'anneau du
// rond-point, du boulevard périphérique ni de l'allée des Tilleuls ; et toutes les routes se rejoignent (pas de
// cul-de-sac au bout d'une avenue). Et l'hôtel s'ouvre sur la rue : on traverse la porte tambour sans toucher de collision.
import { RUN, newPage, openOffline } from '../lib.mjs';

export default async function (browser, t) {
  const p = await newPage(browser, t, `Rte${RUN}`);
  await openOffline(p);

  // ---------- chaussée libre ----------
  const bad = await p.evaluate(() => {
    const c = window.__village.ctx.colliders;
    const HALF = 5; // L.roadHalf
    const RING_IN = 8; // L.ringInner
    const RING_OUT = 15; // L.ringOuter
    const END = 420;
    const PERI = 414.5; // PERIMETER.c
    const PHALF = 4.5; // PERIMETER.half
    const road = (x, z) => {
      const ax = Math.abs(x),
        az = Math.abs(z);
      if (Math.max(ax, az) > PERI - PHALF && Math.max(ax, az) < PERI + PHALF) return 'périphérique';
      if (z > 227 && z < 234 && x > -PERI && x < -8.5) return 'allée des Tilleuls';
      const r = Math.hypot(x, z);
      if (r >= RING_IN && r <= RING_OUT) return 'anneau';
      if (r < RING_OUT) return null;
      if (Math.abs(x) < HALF && Math.abs(z) < END) return 'avenue nord-sud';
      if (Math.abs(z) < HALF && Math.abs(x) < END) return 'avenue est-ouest';
      return null;
    };
    const out = [];
    const step = (a, b) => Math.max(0.25, (b - a) / 40 || 1);
    for (const b of c.boxes) {
      if (b.dynamic || b.enabled === false || b.top < 0.2) continue;
      let hit = null;
      for (let x = b.minX; x <= b.maxX + 0.01 && !hit; x += step(b.minX, b.maxX))
        for (let z = b.minZ; z <= b.maxZ + 0.01 && !hit; z += step(b.minZ, b.maxZ))
          hit = road(x, z);
      if (hit)
        out.push(
          `${hit} : boîte x ${b.minX.toFixed(1)}…${b.maxX.toFixed(1)}, z ${b.minZ.toFixed(1)}…${b.maxZ.toFixed(1)}`,
        );
    }
    for (const k of c.circles) {
      if (k.enabled === false || k.top < 0.2) continue;
      const hit = [
        [0, 0],
        [k.r, 0],
        [-k.r, 0],
        [0, k.r],
        [0, -k.r],
      ]
        .map(([dx, dz]) => road(k.x + dx, k.z + dz))
        .find(Boolean);
      if (hit) out.push(`${hit} : cercle (${k.x.toFixed(1)}, ${k.z.toFixed(1)}) r ${k.r}`);
    }
    return out;
  });
  t.check(
    'aucune collision sur la route (avenues, anneau, périphérique, allée)',
    bad.length === 0,
    bad.join(' | '),
  );

  // ---------- les routes se rejoignent ----------
  // chaque bout d'avenue débouche sur le périphérique, l'allée des Tilleuls aussi ; et on fait le tour en voiture
  // sans rencontrer d'obstacle (échantillons tous les mètres sur l'axe du périphérique)
  const links = await p.evaluate(() => {
    const ctx = window.__village.ctx;
    const paved = (x, z) =>
      ctx.pavedAreas.some((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ);
    const ends = [
      [0, -412],
      [0, 412],
      [412, 0],
      [-412, 0],
      [-407, 230.5],
    ].filter(([x, z]) => !paved(x, z) || !paved(x + Math.sign(x) * 6, z + Math.sign(z) * 6));
    const blocked = [];
    for (let s = -414; s <= 414; s += 1)
      for (const [x, z] of [
        [s, -414.5],
        [s, 414.5],
        [-414.5, s],
        [414.5, s],
      ])
        if (ctx.colliders.isBlocked(x, z, 1) && blocked.length < 5) blocked.push(`${x},${z}`);
    return { ends, blocked };
  });
  t.check(
    'aucun cul-de-sac : avenues et allée débouchent sur le périphérique',
    links.ends.length === 0,
    JSON.stringify(links.ends),
  );
  t.check(
    'on fait le tour du périphérique sans obstacle',
    links.blocked.length === 0,
    JSON.stringify(links.blocked),
  );

  // cour d'honneur du château (centre (-150, 340), rayon 13) : un large anneau libre autour de la fontaine pour en faire
  // le tour en voiture ; les quatre bancs sont sur les côtés, au bord de la cour
  const court = await p.evaluate(() => {
    const c = window.__village.ctx.colliders;
    const C = { x: -150, z: 340 };
    const gap = (b) => {
      // distance du centre de la cour à l'obstacle (le plus proche de ses points)
      if ('minX' in b) {
        const dx = Math.max(b.minX - C.x, 0, C.x - b.maxX),
          dz = Math.max(b.minZ - C.z, 0, C.z - b.maxZ);
        return Math.hypot(dx, dz);
      }
      return Math.max(0, Math.hypot(b.x - C.x, b.z - C.z) - b.r);
    };
    const all = [
      ...c.boxes.filter((b) => !b.dynamic && b.enabled !== false && b.top > 0.2),
      ...c.circles.filter((k) => k.enabled !== false && k.top > 0.2),
    ];
    const near = all.map((b) => ({ b, g: gap(b) })).filter((o) => o.g < 13);
    const fountain = near.filter((o) => 'r' in o.b && Math.hypot(o.b.x - C.x, o.b.z - C.z) < 0.5);
    const rest = near.filter((o) => !fountain.includes(o));
    const centers = rest.map((o) =>
      'minX' in o.b ? [(o.b.minX + o.b.maxX) / 2, (o.b.minZ + o.b.maxZ) / 2] : [o.b.x, o.b.z],
    );
    let minApart = Infinity;
    for (let i = 0; i < centers.length; i++)
      for (let j = i + 1; j < centers.length; j++)
        minApart = Math.min(
          minApart,
          Math.hypot(centers[i][0] - centers[j][0], centers[i][1] - centers[j][1]),
        );
    return {
      fountainR: fountain.length ? fountain[0].b.r : null,
      others: rest.length,
      nearest: rest.length ? Math.min(...rest.map((o) => o.g)) : null,
      minApart,
    };
  });
  t.check(
    'fontaine du château : bassin resserré (≤ 3 m)',
    court.fountainR !== null && court.fountainR <= 3.0,
    JSON.stringify(court),
  );
  t.check(
    'cour du château : rien entre 3 m et 9,5 m de la fontaine (une voiture en fait le tour)',
    court.nearest === null || court.nearest >= 9.5,
    JSON.stringify(court),
  );
  t.check(
    'quatre bancs, espacés d’au moins 8 m',
    court.others === 4 && court.minApart >= 8,
    JSON.stringify(court),
  );

  // abri à chariots du supermarché : le toit repose sur quatre poteaux
  const posts = await p.evaluate(
    () =>
      window.__village.ctx.colliders.boxes.filter(
        (b) =>
          !b.dynamic &&
          Math.abs(b.maxX - b.minX - 0.16) < 0.01 &&
          Math.abs(b.maxZ - b.minZ - 0.16) < 0.01 &&
          Math.abs(b.top - 2.4) < 0.01,
      ).length,
  );
  t.check('abri des chariots : quatre poteaux sous le toit', posts === 4, String(posts));

  // la lance à incendie de la caserne est sur le trottoir, face à la route, et reste utilisable
  const hose = await p.evaluate(() => {
    const v = window.__village;
    const it = v.ctx.interactables.find((i) => i.label?.() === 'Utiliser la lance à incendie');
    return it ? { x: it.pos.x, z: it.pos.z } : null;
  });
  t.check('lance à incendie présente', !!hose);
  t.check('…hors de la chaussée', !!hose && Math.abs(hose.x) > 6, JSON.stringify(hose));

  // ---------- hôtel : porte tambour ----------
  const door = await p.evaluate(() => {
    const c = window.__village.ctx.colliders;
    const isBlocked = (x, z, feet) => {
      const q = { x, z };
      return c.resolve(q, 0.4, feet);
    };
    // on marche de la rue (z = 4) jusqu'au fond du hall (z = 24) par la porte (x = 186), pas à pas
    const walk = { x: 186, z: 4 };
    let blockedAt = null;
    for (let z = 4; z <= 24 && blockedAt === null; z += 0.25) {
      const q = { x: 186, z };
      if (c.resolve(q, 0.4, 0) || Math.abs(q.x - 186) > 0.01 || Math.abs(q.z - z) > 0.01)
        blockedAt = z;
      walk.z = z;
    }
    return {
      blockedAt,
      // sur le toit-terrasse, en revanche, le garde-corps de la façade retient toujours (pieds à 25 m)
      railOnRoof: isBlocked(186, 13.15, 25.15),
      railFromGround: isBlocked(186, 13.15, 0),
    };
  });
  t.check(
    'hôtel : on traverse la porte tambour sans collision',
    door.blockedAt === null,
    `bloqué à z = ${door.blockedAt}`,
  );
  t.check('hôtel : le garde-corps du toit-terrasse retient toujours sur le toit', door.railOnRoof);
  t.check('hôtel : …mais pas depuis la rue', !door.railFromGround);
}
