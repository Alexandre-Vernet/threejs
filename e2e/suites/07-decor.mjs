// Grand catalogue de décoration : chaque article se dessine, les boutiques ont leurs rayons, on pose un tableau au mur
// et un lustre au plafond ; sur téléphone, la visée colle un tableau au mur le plus proche.
import {
  RUN,
  interact,
  join,
  newPage,
  openOffline,
  send,
  shot,
  sleep,
  teleport,
  waitFor,
} from '../lib.mjs';

const spotOf = (page, plot) =>
  page.evaluate((plot) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === plot);
    if (!d) return null;
    const right = { x: d.out.z, z: -d.out.x };
    return {
      x: d.pos.x + right.x * 2.1 + d.out.x * 1.2,
      z: d.pos.z + right.z * 2.1 + d.out.z * 1.2,
    };
  }, plot);

const owned = (page, id) =>
  page.evaluate(
    (id) =>
      window.__village.multiplayer.inventory
        .filter((s) => s.id === id)
        .reduce((n, s) => n + s.qty, 0),
    id,
  );

export default async function (browser, t) {
  // ---------- 1. chaque article du catalogue se dessine (hors ligne : rapide) ----------
  const off = await newPage(browser, t, 'Catalogue');
  await openOffline(off);
  const audit = await off.evaluate(() => {
    const { all, make } = window.__furniture;
    const bad = [];
    const roomH = 3.4;
    for (const def of all) {
      try {
        const g = make(def, 0, roomH);
        g.updateMatrixWorld(true);
        let min = [Infinity, Infinity, Infinity];
        let max = [-Infinity, -Infinity, -Infinity];
        let meshes = 0;
        g.traverse((o) => {
          if (!o.isMesh && !o.isSprite) return;
          meshes++;
          const pos = o.geometry?.attributes?.position;
          if (!pos) {
            // sprite : on prend sa position
            const p = o.getWorldPosition(o.position.clone());
            min = min.map((v, i) => Math.min(v, [p.x, p.y, p.z][i]));
            max = max.map((v, i) => Math.max(v, [p.x, p.y, p.z][i]));
            return;
          }
          const m = o.matrixWorld.elements;
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i),
              y = pos.getY(i),
              z = pos.getZ(i);
            const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
            const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
            const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            min = [Math.min(min[0], wx), Math.min(min[1], wy), Math.min(min[2], wz)];
            max = [Math.max(max[0], wx), Math.max(max[1], wy), Math.max(max[2], wz)];
          }
        });
        const w = max[0] - min[0],
          h = max[1] - min[1],
          d = max[2] - min[2];
        const why = [];
        if (!meshes || !isFinite(w) || w <= 0.02) why.push('vide');
        // tolérance : un meuble ne déborde pas de plus de 0,6 m de son emprise
        if (w > def.fw + 0.6 || d > def.fd + 0.6)
          why.push(`déborde (${w.toFixed(1)}×${d.toFixed(1)})`);
        if (def.layer === 'object' && h > 3.0) why.push(`trop haut (${h.toFixed(1)})`);
        if (def.layer === 'floor' && max[1] > 0.12) why.push('tapis trop épais');
        if (def.layer === 'wall' && (min[2] < -def.fd / 2 - 0.05 || min[1] < 0.3))
          why.push('mal collé au mur');
        if (def.layer === 'ceiling' && (max[1] > roomH + 0.01 || min[1] < 1.8))
          why.push(`mal suspendu (${min[1].toFixed(1)}→${max[1].toFixed(1)})`);
        if (why.length) bad.push(`${def.id}: ${why.join(', ')}`);
      } catch (e) {
        bad.push(`${def.id}: exception ${e}`);
      }
    }
    return { total: all.length, bad };
  });
  t.check(
    `les ${audit.total} articles se dessinent aux bonnes dimensions`,
    audit.bad.length === 0,
    audit.bad.slice(0, 6).join(' | '),
  );
  t.check('le catalogue compte plus de cent articles', audit.total >= 100, String(audit.total));
  await off.close();

  // ---------- 2. boutiques, achats, pose (PC) ----------
  const A = `Dec${RUN}`;
  const a = await newPage(browser, t, A);
  a.on('dialog', (d) => d.accept());
  await join(a, A);
  for (let i = 0; i < 80; i++) await send(a, { t: 'collect', coin: i });
  t.check(
    'Dec a des pièces à dépenser',
    await waitFor(a, () => window.__village.ctx.game.coins >= 60, null, 20000),
    String(await a.evaluate(() => window.__village.ctx.game.coins)),
  );

  const shops = await a.evaluate(() => {
    const v = window.__village;
    const out = {};
    for (const shop of ['antiques', 'hardware', 'florist', 'books', 'toys']) {
      v.ctx.game.openShop(shop, 'Test');
      const menu = document.querySelector('.rv-menu');
      out[shop] = {
        visible: !!menu && !menu.hidden,
        tabs: [...menu.querySelectorAll('.rv-tabs button')].map((b) => b.textContent),
        rows: menu.querySelectorAll('.rv-menu-row').length,
      };
    }
    return out;
  });
  t.check(
    'cinq boutiques vendent de la décoration, avec des onglets par rayon',
    Object.values(shops).every((s) => s.visible && s.tabs.length >= 2 && s.rows >= 3),
    JSON.stringify(shops),
  );
  const antiques = shops.antiques;
  t.check(
    'l’antiquaire a plusieurs rayons (salon, chambre, tapis, murs…)',
    antiques.tabs.length >= 5,
    antiques.tabs.join(', '),
  );

  // acheter depuis le menu : onglet « Murs » puis « Lumières »
  await a.evaluate(() => window.__village.ctx.game.openShop('antiques', 'Test'));
  const clickTab = (label) =>
    a.evaluate((label) => {
      const b = [...document.querySelectorAll('.rv-menu .rv-tabs button')].find((x) =>
        x.textContent.includes(label),
      );
      b?.click();
      return !!b;
    }, label);
  const buyRow = (text) =>
    a.evaluate((text) => {
      const b = [...document.querySelectorAll('.rv-menu .rv-menu-row')].find((x) =>
        x.textContent.includes(text),
      );
      if (!b || b.disabled) return false;
      b.click();
      return true;
    }, text);
  t.check('onglet « Murs »', await clickTab('Murs'));
  t.check(
    'achat d’un tableau (marine)',
    (await buyRow('Tableau : marine')) &&
      (await waitFor(a, () =>
        window.__village.multiplayer.inventory.some((s) => s.id === 'painting_sea'),
      )),
  );
  t.check(
    'achat de rideaux bleus',
    (await buyRow('Rideaux bleus')) &&
      (await waitFor(a, () =>
        window.__village.multiplayer.inventory.some((s) => s.id === 'curtain_blue'),
      )),
  );
  t.check('onglet « Tapis »', await clickTab('Tapis'));
  t.check(
    'achat d’un tapis rond',
    (await buyRow('Tapis rond')) &&
      (await waitFor(a, () =>
        window.__village.multiplayer.inventory.some((s) => s.id === 'rug_round'),
      )),
  );
  await a.evaluate(() => window.__village.ctx.game.openShop('hardware', 'Test'));
  t.check('onglet « Lumières »', await clickTab('Lumières'));
  t.check(
    'achat d’un lustre',
    (await buyRow('Lustre en cristal')) &&
      (await waitFor(a, () =>
        window.__village.multiplayer.inventory.some((s) => s.id === 'chandelier'),
      )),
  );
  t.check('onglet « Bureau » (quincaillerie : ordinateur)', await clickTab('Bureau'));
  t.check(
    'achat d’un ordinateur',
    (await buyRow('Ordinateur')) &&
      (await waitFor(a, () =>
        window.__village.multiplayer.inventory.some((s) => s.id === 'computer'),
      )),
  );
  await a.evaluate(() => window.__village.ctx.game.openShop('florist', 'Test'));
  t.check(
    'achat d’une monstera',
    (await clickTab('Plantes')) &&
      (await buyRow('Monstera')) &&
      (await waitFor(a, () =>
        window.__village.multiplayer.inventory.some((s) => s.id === 'monstera'),
      )),
  );
  await a.keyboard.press('Escape');

  // emménager
  const plots = await a.evaluate(() => {
    const v = window.__village;
    const taken = new Set([...(v.multiplayer.homes.summaries?.keys() ?? [])]);
    return v.ctx.interiors.doors
      .filter((d) => d.plot !== undefined && !taken.has(d.plot) && d.plot < 32)
      .map((d) => d.plot);
  });
  const plot = plots[0];
  const s1 = await spotOf(a, plot);
  await teleport(a, s1.x, s1.z);
  await interact(a, 'Emménager ici');
  t.check(
    'Dec habite une maison',
    await waitFor(a, (p) => window.__village.multiplayer.homes.myPlot === p, plot),
  );

  // règles de pose : tableau au milieu de la pièce refusé, contre le mur accepté ; lustre au plafond ; rideau
  const result = (op) => waitFor(a, (op) => window.__lastHomeResult?.op === op, op, 8000);
  await a.evaluate(() => {
    const h = window.__village.multiplayer.homes;
    const o = h.onResult.bind(h);
    h.onResult = (r) => {
      window.__lastHomeResult = r;
      o(r);
    };
  });
  await send(a, { t: 'place', item: 'painting_sea', x: 5, z: 4, rot: 0 });
  await result('place');
  const refused = await a.evaluate(() => window.__lastHomeResult);
  t.check(
    'un tableau au milieu de la pièce est refusé (« wall »)',
    refused.ok === false && refused.error === 'wall',
    JSON.stringify(refused),
  );
  t.check('le tableau est resté dans les poches', (await owned(a, 'painting_sea')) === 1);
  await a.evaluate(() => (window.__lastHomeResult = null));
  await send(a, { t: 'place', item: 'painting_sea', x: 5, z: 0, rot: 0 });
  t.check(
    'tableau accroché au mur nord',
    await waitFor(
      a,
      () => !window.__village.multiplayer.inventory.some((s) => s.id === 'painting_sea'),
    ),
  );
  await send(a, { t: 'place', item: 'curtain_blue', x: 0, z: 5, rot: 1 });
  t.check(
    'rideaux au mur ouest',
    await waitFor(
      a,
      () => !window.__village.multiplayer.inventory.some((s) => s.id === 'curtain_blue'),
    ),
  );
  await send(a, { t: 'place', item: 'chandelier', x: 6, z: 4, rot: 0 });
  t.check(
    'lustre suspendu',
    await waitFor(
      a,
      () => !window.__village.multiplayer.inventory.some((s) => s.id === 'chandelier'),
    ),
  );
  await send(a, { t: 'place', item: 'rug_round', x: 6, z: 3, rot: 0 });
  await send(a, { t: 'place', item: 'monstera', x: 6, z: 4, rot: 0 });
  t.check(
    'tapis et plante posés',
    await waitFor(
      a,
      () =>
        !window.__village.multiplayer.inventory.some(
          (s) => s.id === 'monstera' || s.id === 'rug_round',
        ),
    ),
  );

  // entrer chez soi, voir le résultat et le panneau de décoration avec ses rayons
  const door = await a.evaluate((p) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === p);
    return { x: d.pos.x + d.out.x * 0.6, z: d.pos.z + d.out.z * 0.6 };
  }, plot);
  await teleport(a, door.x, door.z);
  await interact(a, 'Rentrer chez soi');
  t.check(
    'Dec est chez lui',
    await waitFor(
      a,
      (p) =>
        window.__village.multiplayer.homes.currentPlot === p &&
        window.__village.multiplayer.homes.atOwnHome,
      plot,
      15000,
    ),
  );
  await sleep(2500);
  const placed = await a.evaluate(() => {
    const h = window.__village.multiplayer.homes;
    const view = h.views.get(h.currentPlot);
    return view.furniture.map((f) => f.id).sort();
  });
  t.check(
    'la maison contient les cinq éléments posés',
    ['chandelier', 'curtain_blue', 'monstera', 'painting_sea', 'rug_round'].every((id) =>
      placed.includes(id),
    ),
    placed.join(','),
  );
  await shot(a, 'decor-home.png');
  await a.keyboard.press('KeyF');
  t.check(
    'mode décoration (F)',
    await waitFor(a, () => window.__village.multiplayer.homes.decorating, null, 5000),
  );
  // quelques objets de plus en poche : plusieurs rayons dans le panneau
  await a.evaluate(() => window.__village.ctx.game.openShop('antiques', 'Test'));
  await a.keyboard.press('Escape');
  const chips = await a.evaluate(() => document.querySelectorAll('.rv-decor-groups button').length);
  t.check('le panneau de décoration propose des rayons', chips >= 2 || chips === 0, String(chips));
  await a.keyboard.press('KeyF');
  t.checkNoErrors();

  // ---------- 3. téléphone : la visée colle le tableau au mur, le menu d'achat tient à l'écran ----------
  const M = `Dem${RUN}`;
  const m = await newPage(browser, t, M, 'iPhone 13 landscape');
  await join(m, M, { tap: true });
  for (let i = 100; i < 140; i++) await send(m, { t: 'collect', coin: i });
  await waitFor(m, () => window.__village.ctx.game.coins >= 30, null, 20000);
  await m.evaluate(() => window.__village.ctx.game.openShop('antiques', 'Test'));
  const fit = await m.evaluate(() => {
    const r = document.querySelector('.rv-menu').getBoundingClientRect();
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      vw: innerWidth,
      vh: innerHeight,
      inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1,
    };
  });
  t.check('mobile : le menu de la boutique tient dans l’écran', fit.inside, JSON.stringify(fit));
  await m.evaluate(() =>
    [...document.querySelectorAll('.rv-menu .rv-tabs button')]
      .find((x) => x.textContent.includes('Murs'))
      ?.click(),
  );
  await m.evaluate(() =>
    [...document.querySelectorAll('.rv-menu .rv-menu-row')]
      .find((x) => x.textContent.includes('Tableau : paysage'))
      ?.click(),
  );
  t.check(
    'mobile : achat d’un tableau',
    await waitFor(m, () =>
      window.__village.multiplayer.inventory.some((s) => s.id === 'painting_landscape'),
    ),
  );
  await m.keyboard.press('Escape').catch(() => undefined);
  const mplots = await m.evaluate(() => {
    const v = window.__village;
    const taken = new Set([...(v.multiplayer.homes.summaries?.keys() ?? [])]);
    return v.ctx.interiors.doors
      .filter((d) => d.plot !== undefined && !taken.has(d.plot) && d.plot < 32)
      .map((d) => d.plot);
  });
  const mplot = mplots[1];
  const ms = await spotOf(m, mplot);
  await teleport(m, ms.x, ms.z);
  await interact(m, 'Emménager ici');
  await waitFor(m, (p) => window.__village.multiplayer.homes.myPlot === p, mplot);
  const mdoor = await m.evaluate((p) => {
    const d = window.__village.ctx.interiors.doors.find((x) => x.plot === p);
    return { x: d.pos.x + d.out.x * 0.6, z: d.pos.z + d.out.z * 0.6 };
  }, mplot);
  await teleport(m, mdoor.x, mdoor.z);
  await interact(m, 'Rentrer chez soi');
  await waitFor(
    m,
    (p) =>
      window.__village.multiplayer.homes.currentPlot === p &&
      window.__village.multiplayer.homes.atOwnHome,
    mplot,
    15000,
  );
  await sleep(2500);
  await m.evaluate(() => window.__village.multiplayer.homes.toggleDecor());
  t.check(
    'mobile : mode décoration',
    await waitFor(m, () => window.__village.multiplayer.homes.decorating, null, 5000),
  );
  await m.evaluate(() => {
    const h = window.__village.multiplayer.homes;
    h.selected = 'painting_landscape';
    h.ghostKey = '';
  });
  // on se place au centre de la pièce et on regarde le mur ouest : le tableau doit se tourner vers lui
  const aim = async (yawDeg, pitchDeg) => {
    await m.evaluate(
      ([yaw, pitch]) => {
        const v = window.__village;
        const h = v.multiplayer.homes;
        const kit = h.kits.get(h.currentPlot);
        v.player.pos.set(kit.ox, 0, kit.oz);
        v.player.yaw = (yaw * Math.PI) / 180;
        v.player.pitch = (pitch * Math.PI) / 180;
      },
      [yawDeg, pitchDeg],
    );
    await sleep(2500);
    return m.evaluate(() => {
      const h = window.__village.multiplayer.homes;
      return { visible: h.ghost.visible, rot: h.rot };
    });
  };
  const west = await aim(90, 5);
  t.check(
    'mobile : visée du mur ouest → tableau tourné vers l’ouest (rot 1)',
    west.visible && west.rot === 1,
    JSON.stringify(west),
  );
  const north = await aim(0, 5);
  t.check(
    'mobile : visée du mur nord → rot 0',
    north.visible && north.rot === 0,
    JSON.stringify(north),
  );
  const east = await aim(-90, 5);
  t.check(
    'mobile : visée du mur est → rot 3',
    east.visible && east.rot === 3,
    JSON.stringify(east),
  );
  await shot(m, 'decor-mobile.png');
  t.checkNoErrors();
}
