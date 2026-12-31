// Conduite et son : regard libre à la souris en voiture, drapeaux du circuit hors de la piste, appel de la voiture (U),
// menu des volumes (M) — sur PC puis au téléphone.
import { KnownDevices, RUN, join, newPage, shot, sleep, teleport, waitFor } from '../lib.mjs';

/** Fait avancer la simulation sans attendre le rendu logiciel (très lent) : `n` pas de `dt` secondes. */
const step = (p, n, dt = 0.1) =>
  p.evaluate(
    ([n, dt]) => {
      for (let i = 0; i < n; i++) window.__village.update(dt);
    },
    [n, dt],
  );

/** Angle (rad) de la caméra autour de la voiture, 0 = pile derrière elle, et distance à la voiture. */
const camAngle = (p) =>
  p.evaluate(() => {
    const v = window.__village;
    const c = v.player.car;
    const cam = v.camera.position;
    const back = Math.atan2(-Math.sin(c.heading), -Math.cos(c.heading));
    let d = Math.atan2(cam.x - c.pos.x, cam.z - c.pos.z) - back;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return { angle: d, dist: Math.hypot(cam.x - c.pos.x, cam.z - c.pos.z), y: cam.y };
  });

const carInfo = (p) =>
  p.evaluate(() => {
    const v = window.__village;
    const c = v.player.car;
    return {
      x: c.pos.x,
      z: c.pos.z,
      h: c.heading,
      px: v.player.pos.x,
      pz: v.player.pos.z,
      inCar: v.player.inCar,
    };
  });

export default async function (browser, t) {
  const A = `Ari${RUN}`;
  const B = `Bob${RUN}`;
  const a = await newPage(browser, t, A);
  const b = await newPage(browser, t, B);
  await join(a, A);
  await join(b, B);

  // ---------- drapeaux du circuit ----------
  const flags = await a.evaluate(() => {
    const v = window.__village;
    const track = v.circuit.track;
    // les poteaux des drapeaux : cercles de 0,2 m de rayon sur le circuit
    return v.ctx.colliders.circles
      .filter(
        (c) => c.r === 0.2 && c.top === 4 && c.x > 112 && c.x < 236 && c.z < -40 && c.z > -232,
      )
      .map((c) => ({ x: c.x, z: c.z, dist: track.nearest(c.x, c.z).dist, half: track.width / 2 }));
  });
  t.check('8 drapeaux le long de la ligne droite', flags.length === 8, String(flags.length));
  t.check(
    'aucun drapeau sur la piste ni sur les vibreurs',
    flags.length > 0 && flags.every((f) => f.dist > f.half + 1.1 + 2),
    flags.map((f) => f.dist.toFixed(1)).join(' '),
  );
  t.check(
    'et aucun dans la tribune',
    flags.every((f) => f.z > -99),
    flags.map((f) => f.z.toFixed(1)).join(' '),
  );
  // vue du départ : les drapeaux bordent la piste (capture pour contrôle visuel)
  await a.evaluate(() => {
    const v = window.__village;
    const p = v.circuit.track.atStart(-14, 0);
    v.player.canFly = () => true;
    v.player.flying = true;
    v.teleport(p.x, p.z, (p.h * 180) / Math.PI + 180, -8, 3);
  });
  await sleep(4000);
  await shot(a, 'circuit-drapeaux.png');
  await a.evaluate(() => (window.__village.player.flying = false));

  // ---------- regard libre en voiture ----------
  await a.evaluate(() => {
    const v = window.__village;
    v.player.car.place(60, -40, 0.4);
    v.teleport(58, -36, 0);
    v.player.enterCar();
    v.input.locked = true; // comme après un clic dans le jeu
  });
  await step(a, 40);
  const rest = await camAngle(a);
  t.check(
    'caméra derrière la voiture au départ',
    Math.abs(rest.angle) < 0.15,
    rest.angle.toFixed(2),
  );
  await a.evaluate(() => window.__village.input.lookBy(500, 0)); // souris vers la droite
  await step(a, 1, 0.016);
  await step(a, 12);
  const right = await camAngle(a);
  t.check(
    'souris à droite : la caméra tourne autour de la voiture',
    Math.abs(right.angle) > 0.5 && Math.abs(right.dist - rest.dist) < 1.5,
    `${right.angle.toFixed(2)} rad, ${right.dist.toFixed(1)} m`,
  );
  await a.evaluate(() => window.__village.input.lookBy(-500, 400)); // retour, puis souris vers le bas
  await step(a, 1, 0.016);
  await step(a, 12);
  const down = await camAngle(a);
  t.check(
    'souris vers le bas : la caméra monte',
    down.y > rest.y + 0.5 && Math.abs(down.angle) < 0.3,
    `y ${rest.y.toFixed(1)} → ${down.y.toFixed(1)}`,
  );
  await a.evaluate(() => window.__village.input.lookBy(1400, 0)); // plus d'un demi-tour : on regarde derrière soi
  await step(a, 1, 0.016);
  await step(a, 15);
  const behind = await camAngle(a);
  t.check(
    'on peut regarder la voiture de face',
    Math.abs(behind.angle) > 2.2 && behind.y > 0.5,
    behind.angle.toFixed(2),
  );
  await step(a, 60); // 6 s sans bouger la souris : retour derrière la voiture
  const back = await camAngle(a);
  t.check(
    'sans souris, la caméra revient derrière la voiture',
    Math.abs(back.angle) < 0.2,
    back.angle.toFixed(2),
  );

  // la conduite n'est pas gênée par le regard libre
  await a.evaluate(() => {
    const v = window.__village;
    v.input.lookBy(600, 0);
    v.input.holdVirtual('forward', true);
  });
  await step(a, 20);
  const moved = await carInfo(a);
  await a.evaluate(() => window.__village.input.holdVirtual('forward', false));
  t.check(
    'la voiture avance pendant qu’on regarde autour',
    Math.hypot(moved.x - 60, moved.z + 40) > 3,
  );
  await a.evaluate(() => {
    const v = window.__village;
    v.input.locked = false;
    v.player.exitCar();
  });

  // ---------- appeler sa voiture (U) ----------
  await a.evaluate(() => window.__village.player.car.place(-17.5, 9.5, -1.57)); // loin : au parking
  await teleport(a, 60, -60, 90);
  const far = await carInfo(a);
  t.check('la voiture est loin du joueur', Math.hypot(far.x - far.px, far.z - far.pz) > 50);
  await a.evaluate(() => window.__village.input.tapVirtual('callCar'));
  t.check(
    'U : la voiture arrive près du joueur',
    await waitFor(
      a,
      () => {
        const c = window.__village.player.car,
          p = window.__village.player.pos;
        return Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 14;
      },
      undefined,
      12000,
    ),
  );
  const near = await carInfo(a);
  const dist = Math.hypot(near.x - near.px, near.z - near.pz);
  t.check('à quelques mètres, pas sur le joueur', dist > 3 && dist < 14, `${dist.toFixed(1)} m`);
  t.check('le joueur n’est pas monté dedans', !near.inCar);
  t.check(
    'un message l’annonce',
    await waitFor(
      a,
      () => /voiture est là/.test(document.getElementById('toast').textContent),
      undefined,
      8000,
    ),
  );
  t.check(
    'les autres joueurs la voient garée là',
    await waitFor(
      b,
      ([x, z, name]) =>
        window.__village.multiplayer.remote
          .cars()
          .some((c) => c.name === name && Math.hypot(c.pose.x - x, c.pose.z - z) < 1),
      [near.x, near.z, A],
      15000,
    ),
  );
  await shot(a, 'voiture-appelee.png');
  // la voiture appelée est bien utilisable
  t.check(
    'on peut la conduire (invite E)',
    await a.evaluate(() => {
      const v = window.__village;
      return v.ctx.interactables.some(
        (i) =>
          i.label()?.startsWith('Conduire ma voiture') &&
          Math.hypot(i.pos.x - v.player.pos.x, i.pos.z - v.player.pos.z) < i.radius,
      );
    }),
  );
  // refus : au volant, ou pendant une course solo
  await a.evaluate(() => {
    const v = window.__village;
    v.player.enterCar();
    v.input.tapVirtual('callCar');
  });
  await step(a, 2);
  t.check(
    'au volant : message « déjà au volant »',
    await a.evaluate(() => /déjà au volant/.test(document.getElementById('toast').textContent)),
  );
  await a.evaluate(() => window.__village.player.exitCar());

  // pas de place : un bloc plein autour du joueur. Tout se passe dans la même image : au prochain pas de simulation,
  // le moteur de collisions éjecterait le joueur du bloc.
  await sleep(2200); // délai anti-répétition de l'appel
  const walled = await a.evaluate(() => {
    const v = window.__village;
    const p = v.player.pos;
    const wall = v.ctx.colliders.addBox(p.x - 16, p.x + 16, p.z - 16, p.z + 16, 50);
    const c = v.player.car;
    c.place(-17.5, 9.5, -1.57);
    const r = v.player.summonCar();
    wall.enabled = false;
    return { r, moved: Math.hypot(c.pos.x + 17.5, c.pos.z - 9.5) };
  });
  t.check(
    'sans place libre : la voiture ne bouge pas et un message l’explique',
    !walled.r.done && walled.moved < 0.01 && /pas assez de place/i.test(walled.r.message ?? ''),
    JSON.stringify(walled),
  );

  // ---------- menu du son ----------
  await a.evaluate(() => localStorage.removeItem('rivecourt.sound'));
  await a.evaluate(() => window.__village.ctx.sfx.resetVolumes());
  await a.evaluate(() => window.__village.input.tapVirtual('sound'));
  t.check(
    'M ouvre le menu du son',
    await waitFor(
      a,
      () => window.__village.soundPanel.isOpen && !document.querySelector('.sound-panel').hidden,
      undefined,
      8000,
    ),
  );
  const defaults = await a.evaluate(() => ({
    v: window.__village.ctx.sfx.volumes,
    sliders: [...document.querySelectorAll('.sound-panel input[type=range]')].map(
      (i) => `${i.dataset.key}=${i.value}`,
    ),
  }));
  t.check('quatre curseurs', defaults.sliders.length === 4, defaults.sliders.join(' '));
  t.check(
    'la pluie démarre à mi-course (moins forte qu’avant)',
    defaults.v.ambience === 0.5 && defaults.v.master === 1 && defaults.v.effects === 1,
    JSON.stringify(defaults.v),
  );
  // le curseur « pluie et vent » baisse le niveau, enregistré dans le navigateur
  await a.evaluate(() => {
    const el = document.querySelector('.sound-panel input[data-key=ambience]');
    el.value = '20';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    const fx = document.querySelector('.sound-panel input[data-key=effects]');
    fx.value = '35';
    fx.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const saved = await a.evaluate(() => JSON.parse(localStorage.getItem('rivecourt.sound')));
  t.check(
    'réglages enregistrés',
    saved.volumes.ambience === 0.2 && saved.volumes.effects === 0.35,
    JSON.stringify(saved),
  );
  t.check(
    'la valeur est affichée',
    await a.evaluate(
      () =>
        document
          .querySelector('.sound-panel input[data-key=ambience]')
          .parentElement.querySelector('output').textContent === '20 %',
    ),
  );
  // le graphe audio suit (après un geste, le contexte audio existe)
  await a.mouse.click(500, 300);
  await sleep(500);
  await a.evaluate(() => window.__village.ctx.sfx.init());
  await a.evaluate(() => {
    const el = document.querySelector('.sound-panel input[data-key=ambience]');
    el.value = '30';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  t.check(
    'le volume de la pluie suit le curseur (bus audio)',
    await waitFor(
      a,
      () => Math.abs(window.__village.ctx.sfx.ambienceBus?.gain.value - 0.3) < 0.02,
      undefined,
      8000,
    ),
  );
  // pluie : niveau de base abaissé (0,18 → 0,12 au maximum du curseur)
  await a.evaluate(() => {
    const v = window.__village;
    v.ctx.env.setWeather('rain');
    for (let i = 0; i < 80; i++) v.update(0.5);
  });
  const rain = await a.evaluate(() => ({
    rain: window.__village.ctx.sfx.rainGain?.gain.value ?? -1,
    bus: window.__village.ctx.sfx.ambienceBus?.gain.value ?? -1,
  }));
  t.check(
    'sous la pluie : gain de la pluie ≤ 0,12 (avant : 0,18) avec le curseur en plus',
    await waitFor(
      a,
      () => {
        const s = window.__village.ctx.sfx;
        return s.rainGain.gain.value > 0.02 && s.rainGain.gain.value <= 0.1201;
      },
      undefined,
      10000,
    ),
    JSON.stringify(rain),
  );
  // couper : les curseurs se grisent
  await a.evaluate(() => {
    const box = document.querySelector('.sound-panel input[data-key=muted]');
    box.click();
  });
  t.check(
    'couper tout grise les curseurs',
    await a.evaluate(
      () =>
        window.__village.ctx.sfx.muted &&
        [...document.querySelectorAll('.sound-panel input[type=range]')].every((i) => i.disabled),
    ),
  );
  await a.evaluate(() => document.querySelector('.sound-panel input[data-key=muted]').click());
  // valeurs par défaut
  await a.evaluate(() => document.querySelector('.sound-reset').click());
  t.check(
    '« Valeurs par défaut » remet les curseurs',
    await a.evaluate(() => {
      const s = window.__village.ctx.sfx.volumes;
      return s.ambience === 0.5 && s.effects === 1 && s.master === 1 && s.music === 1;
    }),
  );
  // le réglage survit à un rechargement
  await a.evaluate(() => {
    const el = document.querySelector('.sound-panel input[data-key=ambience]');
    el.value = '10';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await shot(a, 'menu-son.png');
  await a.keyboard.press('Escape');
  t.check(
    'Échap ferme le menu',
    await waitFor(a, () => !window.__village.soundPanel.isOpen, undefined, 8000),
  );
  // M ferme aussi le menu quand un curseur a le focus
  await a.evaluate(() => window.__village.soundPanel.open());
  await a.focus('.sound-panel input[data-key=effects]');
  await a.keyboard.down('KeyM');
  await sleep(900);
  await a.keyboard.up('KeyM');
  t.check(
    'M ferme le menu même avec un curseur sélectionné',
    await waitFor(a, () => !window.__village.soundPanel.isOpen, undefined, 8000),
  );
  await a.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await a.waitForFunction(() => window.__village?.ctx?.sfx, { timeout: 240000 });
  t.check(
    'les volumes sont conservés après rechargement',
    await a.evaluate(() => window.__village.ctx.sfx.volumes.ambience === 0.1),
  );
  // ancien format enregistré (avant les curseurs) : musique coupée gardée, volumes par défaut, sans erreur
  await a.evaluate(() =>
    localStorage.setItem('rivecourt.sound', JSON.stringify({ muted: false, music: false })),
  );
  await a.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await a.waitForFunction(() => window.__village?.ctx?.sfx, { timeout: 240000 });
  const legacy = await a.evaluate(() => ({
    music: window.__village.ctx.sfx.music,
    ambience: window.__village.ctx.sfx.volumes.ambience,
  }));
  t.check(
    'ancien réglage (sans curseurs) lu sans erreur',
    legacy.music === false && legacy.ambience === 0.5,
    JSON.stringify(legacy),
  );

  // ---------- téléphone ----------
  // trois pages WebGL logicielles en parallèle étouffent la machine : on libère les deux pages PC
  await a.close();
  await b.close();
  const m = await newPage(browser, t, 'mobile', 'iPhone 13 landscape');
  await join(m, `Son${RUN}`, { tap: true });
  await m.evaluate(() => window.__village.player.car.place(-17.5, 9.5, -1.57));
  await teleport(m, 70, -60, 90);
  await m.tap('.menu-btn');
  await sleep(600);
  const labels = await m.evaluate(() =>
    [...document.querySelectorAll('.touch-menu .menu-item')]
      .filter((e) => !e.hidden)
      .map((e) => e.textContent.trim()),
  );
  t.check(
    'menu ☰ : « Appeler ma voiture » et « Réglages du son »',
    labels.some((l) => l.includes('Appeler ma voiture')) &&
      labels.some((l) => l.includes('Réglages du son')),
    labels.join(' · '),
  );
  const tapItem = (label) =>
    m.evaluate((label) => {
      const el = [...document.querySelectorAll('.touch-menu .menu-item')].find(
        (e) => !e.hidden && e.textContent.includes(label),
      );
      for (const type of ['touchstart', 'touchend'])
        el?.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true }));
      return !!el;
    }, label);
  await tapItem('Appeler ma voiture');
  t.check(
    'au doigt : la voiture arrive',
    await waitFor(
      m,
      () => {
        const c = window.__village.player.car,
          p = window.__village.player.pos;
        return Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 14;
      },
      undefined,
      12000,
    ),
  );
  // en voiture : plus d'entrée « Appeler ma voiture »
  await m.evaluate(() => window.__village.player.enterCar());
  await m.tap('.menu-btn');
  await sleep(600);
  t.check(
    'au volant : l’entrée « Appeler ma voiture » disparaît',
    await m.evaluate(
      () =>
        ![...document.querySelectorAll('.touch-menu .menu-item')].some(
          (e) => !e.hidden && e.textContent.includes('Appeler ma voiture'),
        ),
    ),
  );
  // regard au doigt en voiture : glisser à droite fait tourner la caméra
  await m.evaluate(() => {
    document.querySelector('.touch-menu')?.classList.add('hidden');
    const v = window.__village;
    v.input.locked = true; // un toucher sur l'écran de jeu l'active ; ici on n'a touché que des boutons
    for (let i = 0; i < 40; i++) v.update(0.1);
    v.input.lookBy(400, 0);
    v.update(0.016);
    for (let i = 0; i < 12; i++) v.update(0.1);
  });
  const touchLook = await camAngle(m);
  t.check(
    'au doigt : la caméra tourne autour de la voiture',
    Math.abs(touchLook.angle) > 0.4,
    touchLook.angle.toFixed(2),
  );
  await m.evaluate(() => window.__village.player.exitCar());
  await m.tap('.menu-btn');
  await sleep(600);
  await tapItem('Réglages du son');
  t.check(
    'au doigt : le menu du son s’ouvre',
    await waitFor(m, () => window.__village.soundPanel.isOpen, undefined, 8000),
  );
  const fit = await m.evaluate(() => {
    const r = document.querySelector('.sound-card').getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      w: innerWidth,
      h: innerHeight,
    };
  });
  t.check(
    'il tient dans l’écran du téléphone en paysage',
    fit.top >= 0 && fit.bottom <= fit.h && fit.left >= 0 && fit.right <= fit.w,
    JSON.stringify(fit),
  );
  await shot(m, 'mobile-menu-son.png');
  await m.tap('.sound-close');
  t.check(
    '✕ le ferme',
    await waitFor(m, () => !window.__village.soundPanel.isOpen, undefined, 8000),
  );
  // portrait
  await m.emulate(KnownDevices['iPhone 13']);
  await m.evaluate(() => window.__village.soundPanel.open());
  await sleep(500);
  const fitP = await m.evaluate(() => {
    const r = document.querySelector('.sound-card').getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      w: innerWidth,
      h: innerHeight,
    };
  });
  t.check(
    'et en portrait',
    fitP.top >= 0 && fitP.bottom <= fitP.h && fitP.left >= 0 && fitP.right <= fitP.w,
    JSON.stringify(fitP),
  );
  t.checkNoErrors();
}
