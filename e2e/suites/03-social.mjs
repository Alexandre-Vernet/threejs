// Vie sociale : saison, voiture partagée (passager), football synchronisé, course entre joueurs.
import { RUN, interact, join, newPage, send, shot, sleep, teleport, waitFor } from '../lib.mjs';

const remote = (name) =>
  [...window.__village.multiplayer.remote.players.values()].find((x) => x.info.name === name);

export default async function (browser, t) {
  const NA = `Pil${RUN}`;
  const NB = `Cop${RUN}`;
  const a = await newPage(browser, t, NA);
  const b = await newPage(browser, t, NB);
  await join(a, NA);
  await join(b, NB);
  for (const p of [a, b])
    await p.evaluate(
      ([na, nb, fn]) => Object.assign(window, { NA_: na, NB_: nb, remote: eval(fn) }),
      [NA, NB, `(${remote})`],
    );

  const season = await a.evaluate(() => {
    const v = window.__village;
    return { season: v.multiplayer.season, foliage: v.ctx.seasonal?.foliage.length ?? 0 };
  });
  t.check(
    'saison du calendrier appliquée au feuillage',
    !!season.season && season.foliage > 0,
    JSON.stringify(season),
  );

  // ---------- voiture partagée ----------
  await a.evaluate(() => {
    const v = window.__village;
    const c = v.player.car;
    v.teleport(c.pos.x + 3, c.pos.z, 90);
  });
  await sleep(1500);
  const carA = await a.evaluate(() => ({
    x: window.__village.player.car.pos.x,
    z: window.__village.player.car.pos.z,
  }));
  await teleport(b, carA.x - 2.5, carA.z + 1, 90);
  t.check(
    'Cop voit la voiture de Pil',
    await waitFor(b, () =>
      window.__village.multiplayer.remote.cars().some((c) => c.name === window.NA_),
    ),
  );
  await sleep(1500);
  await b.evaluate(() => {
    const r = window.__village.multiplayer.rides;
    const o = r.onState.bind(r);
    window.__rideEvents = [];
    r.onState = (v, e) => {
      window.__rideEvents.push(e ?? (v ? 'ok' : 'none'));
      o(v, e);
    };
  });
  const label = await interact(b, 'Monter dans la voiture');
  t.check(
    'invite « Monter dans la voiture de … »',
    label === 'Monter dans la voiture de ' + NA,
    String(label),
  );
  t.check(
    'Cop est passager',
    await waitFor(
      b,
      () => window.__village.multiplayer.rides.riding && window.__village.player.isRiding,
    ),
    JSON.stringify(await b.evaluate(() => window.__rideEvents)),
  );
  // caméra à la 3e personne : on voit la voiture de l'extérieur (et non l'habitacle), et le regard tourne autour
  const camInfo = () =>
    b.evaluate(() => {
      const v = window.__village;
      const r = window.remote(window.NA_);
      const cam = v.ctx.camera;
      if (!r?.pose) return null;
      const dx = r.pose.x - cam.position.x,
        dz = r.pose.z - cam.position.z;
      const look = cam.getWorldDirection(cam.position.clone());
      const d = Math.hypot(dx, dz);
      return {
        d: +d.toFixed(1),
        y: +cam.position.y.toFixed(1),
        facing: +((look.x * dx + look.z * dz) / d).toFixed(2),
        x: +cam.position.x.toFixed(1),
        z: +cam.position.z.toFixed(1),
      };
    });
  await sleep(2500);
  const cam1 = await camInfo();
  t.check(
    'passager : caméra à la 3e personne, derrière la voiture et tournée vers elle',
    !!cam1 && cam1.d > 5 && cam1.d < 9.5 && cam1.y > 1 && cam1.facing > 0.9,
    JSON.stringify(cam1),
  );
  await b.evaluate(() => (window.__village.player.yaw += Math.PI / 2)); // regard libre : un quart de tour
  await sleep(2500);
  const cam2 = await camInfo();
  t.check(
    'le regard libre fait tourner la caméra autour de la voiture',
    !!cam2 &&
      !!cam1 &&
      Math.hypot(cam2.x - cam1.x, cam2.z - cam1.z) > 5 &&
      cam2.d > 5 &&
      cam2.d < 9.5 &&
      cam2.facing > 0.9,
    JSON.stringify(cam2),
  );
  t.check(
    'Pil voit Cop dans ses passagers',
    await waitFor(a, () =>
      window.__village.multiplayer.rides.view?.riders.some((r) => r.name === window.NB_),
    ),
  );
  await a.evaluate(() => {
    const v = window.__village;
    v.player.enterCar();
    v.player.car.place(-20, 30, 1.2);
  });
  t.check(
    'le passager suit la voiture',
    await waitFor(
      b,
      () => {
        const r = window.remote(window.NA_);
        const p = window.__village.player.pos;
        return (
          r?.pose &&
          Math.hypot(r.pose.x + 46, r.pose.z - 52) > 15 &&
          Math.hypot(p.x - r.pose.x, p.z - r.pose.z) < 1.5
        );
      },
      null,
      30000,
    ),
  );
  t.check(
    'chez Pil, l’avatar de Cop est caché (état ride)',
    await waitFor(
      a,
      () => {
        const r = window.remote(window.NB_);
        return r && r.state === 'ride' && !r.model.visible;
      },
      null,
      15000,
    ),
  );
  const out = await interact(b, 'Descendre de la voiture');
  t.check(
    'le passager descend',
    !!out &&
      (await waitFor(
        b,
        () => !window.__village.multiplayer.rides.riding && !window.__village.player.isRiding,
      )),
  );
  await a.evaluate(() => window.__village.player.exitCar());

  // ---------- football ----------
  await teleport(a, -55, -90.8, 0);
  await teleport(b, -55, -86, 180);
  await sleep(2000);
  t.check('Pil tire dans le ballon', !!(await interact(a, 'Tirer dans le ballon')));
  await sleep(16000); // le ballon roule puis s'arrête
  const ballPos = () => {
    let pos = null;
    window.__village.ctx.scene.traverse((o) => {
      if (
        o.isMesh &&
        o.geometry?.type === 'SphereGeometry' &&
        o.geometry.parameters?.radius === 0.24
      )
        pos = { x: +o.position.x.toFixed(1), z: +o.position.z.toFixed(1) };
    });
    return pos;
  };
  const balls = await Promise.all([a, b].map((p) => p.evaluate(ballPos)));
  t.check(
    'le ballon a bougé et les deux joueurs le voient au même endroit',
    balls[0] &&
      balls[1] &&
      Math.abs(balls[0].z + 92) > 2 &&
      Math.hypot(balls[0].x - balls[1].x, balls[0].z - balls[1].z) < 1.5,
    JSON.stringify(balls),
  );

  // ---------- course entre joueurs ----------
  for (const p of [a, b]) await teleport(p, 214, -66, 0);
  await sleep(2000);
  t.check('à la tour : ouvrir les inscriptions', !!(await interact(a, 'Course entre joueurs')));
  t.check(
    'Cop voit les inscriptions',
    await waitFor(b, () => window.__village.multiplayer.netRace.view?.phase === 'lobby'),
  );
  t.check('Cop s’inscrit', !!(await interact(b, "S'inscrire à la course")));
  t.check(
    'compte à rebours : voitures sur la grille',
    await waitFor(
      a,
      () => {
        const v = window.__village;
        return (
          v.multiplayer.netRace.view?.phase === 'countdown' && v.player.inCar && v.player.car.frozen
        );
      },
      null,
      60000,
    ),
  );
  t.check(
    'départ : feu vert',
    await waitFor(
      a,
      () =>
        window.__village.multiplayer.netRace.view?.phase === 'racing' &&
        !window.__village.player.car.frozen,
      null,
      30000,
    ),
  );
  const before = await a.evaluate(() => window.__village.ctx.game.coins);
  // le rendu logiciel est trop lent pour conduire : positions envoyées directement, points de contrôle dans l'ordre
  const cps = [
    [135, -88],
    [155, -87],
    [180, -86],
    [205, -86],
    [222, -98],
    [226, -118],
    [210, -136],
    [190, -142],
    [196, -162],
    [220, -182],
    [208, -210],
    [170, -218],
    [142, -202],
    [150, -176],
    [132, -152],
    [126, -118],
  ];
  for (let k = 0; k < 3 * 16; k++) {
    const [x, z] = cps[(3 + k) % 16];
    await send(a, { t: 'move', x, y: 0, z, yaw: 0, st: 'car' });
    await sleep(80);
  }
  t.check(
    'Pil a bouclé 3 tours',
    await waitFor(
      a,
      () =>
        window.__village.multiplayer.netRace.view?.racers.find((r) => r.name === window.NA_)
          ?.time !== undefined,
      null,
      15000,
    ),
  );
  await interact(b, 'Abandonner');
  t.check(
    'fin de course',
    await waitFor(
      a,
      () =>
        window.__village.multiplayer.netRace.view === null ||
        window.__village.multiplayer.netRace.view?.phase === 'done',
      null,
      30000,
    ),
  );
  await sleep(2000);
  const after = await a.evaluate(() => window.__village.ctx.game.coins);
  t.check('prime du vainqueur versée (12 🪙)', after - before === 12, `${before} → ${after}`);
  await a.evaluate(() => window.__village.player.exitCar());
  await shot(a, 'social.png');
}
