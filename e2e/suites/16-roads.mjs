// La route reste libre : aucun obstacle (plot, borne, mobilier…) sur la chaussée des avenues ni sur l'anneau du
// rond-point. Et l'hôtel s'ouvre sur la rue : on traverse la porte tambour sans toucher de collision.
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
    const road = (x, z) => {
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
  t.check('aucune collision sur la route (avenues et anneau)', bad.length === 0, bad.join(' | '));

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
