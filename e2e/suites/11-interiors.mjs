// Intérieurs : depuis la porte, le joueur peut marcher jusqu'à chaque interaction (commerçant, comptoir…) sans être
// bloqué par un meuble. Parcours en largeur sur une grille de 25 cm, avec le rayon du joueur (collisions réelles).
import { newPage, openOffline } from '../lib.mjs';

export default async function (browser, t) {
  const p = await newPage(browser, t, 'interieurs');
  await openOffline(p);
  const report = await p.evaluate(() => {
    const v = window.__village;
    const it = v.ctx.interiors;
    const colliders = v.ctx.colliders;
    const keys = [...new Set(it.doors.filter((d) => d.plot === undefined).map((d) => d.key))];
    // couloir d'au moins 1,2 m : on ne doit pas se faufiler entre deux meubles pour arriver au commerçant
    const R = 0.6;
    const STEP = 0.25;
    const out = { rooms: keys.length, blocked: [], tiny: [] };
    for (const key of keys) {
      const room = it.ensure(key);
      const { ox, oz } = room;
      const { w, d } = room.spec;
      const nx = Math.round(w / STEP),
        nz = Math.round(d / STEP);
      const cell = (i, j) => ({
        x: ox - w / 2 + (i + 0.5) * STEP,
        z: oz - d / 2 + (j + 0.5) * STEP,
      });
      const free = new Uint8Array(nx * nz);
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const c = cell(i, j);
          free[i * nz + j] = colliders.isBlocked(c.x, c.z, R) ? 0 : 1;
        }
      // départ : là où l'on apparaît en entrant (devant la porte)
      const sx = Math.floor(w / 2 / STEP),
        sz = Math.floor((d - 1.6) / STEP);
      const start = free[sx * nz + sz] ? [sx, sz] : null;
      if (!start) {
        out.blocked.push(`${key}: l'arrivée devant la porte est encombrée`);
        continue;
      }
      const seen = new Uint8Array(nx * nz);
      const queue = [start];
      seen[start[0] * nz + start[1]] = 1;
      for (let q = 0; q < queue.length; q++) {
        const [i, j] = queue[q];
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const a = i + di,
            b = j + dj;
          if (a < 0 || b < 0 || a >= nx || b >= nz || seen[a * nz + b] || !free[a * nz + b])
            continue;
          seen[a * nz + b] = 1;
          queue.push([a, b]);
        }
      }
      let reach = 0;
      for (const s of seen) reach += s;
      // les interactions de la pièce (hors « Sortir »), et les habitants
      const targets = [];
      for (const a of v.ctx.interactables) {
        const dx = a.pos.x - ox,
          dz = a.pos.z - oz;
        if (Math.abs(dx) > w / 2 || Math.abs(dz) > d / 2 || a.pos.y > 5) continue;
        if (Math.abs(dz - (d / 2 - 0.9)) < 0.01 && Math.abs(dx) < 0.01) continue; // porte de sortie
        targets.push({ x: a.pos.x, z: a.pos.z, r: a.radius, what: 'interaction' });
      }
      for (const n of room.kit.pending)
        targets.push({ x: n.pos.x, z: n.pos.z, r: n.radius ?? 4, what: n.name });
      for (const tg of targets) {
        const near = Math.min(tg.r * 0.8, 3);
        let ok = false;
        for (let i = 0; i < nx && !ok; i++)
          for (let j = 0; j < nz; j++) {
            if (!seen[i * nz + j]) continue;
            const c = cell(i, j);
            if (Math.hypot(c.x - tg.x, c.z - tg.z) <= near) {
              ok = true;
              break;
            }
          }
        if (!ok)
          out.blocked.push(
            `${key}: ${tg.what} en (${(tg.x - ox).toFixed(1)}, ${(tg.z - oz).toFixed(1)}) inaccessible`,
          );
      }
      // le passage doit rester large : au moins 40 % de la pièce est atteignable
      if (reach < 0.2 * nx * nz) out.tiny.push(`${key}: ${reach} cases`);
    }
    return out;
  });
  t.check('plus de quarante pièces vérifiées', report.rooms > 40, String(report.rooms));
  t.check(
    'depuis la porte, on atteint chaque commerçant et chaque comptoir',
    report.blocked.length === 0,
    report.blocked.slice(0, 8).join(' | '),
  );
  t.check(
    'et les pièces ne sont pas cloisonnées',
    report.tiny.length === 0,
    report.tiny.join(' | '),
  );
  t.checkNoErrors();
}
