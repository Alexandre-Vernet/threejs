import * as T from 'three';
import { Ctx } from './context';
import { box, cyl, mat, signTexture } from './kit';
import { POIS, SITES } from './layout';
import { addBench } from './props';
import { pavementMaterial, slab } from './terrain';

/** Observatoire : dôme rotatif, terrasse et télescope (zoom x7 sur le ciel, planète visible la nuit). */
export function buildObservatory(ctx: Ctx) {
  const { x, z } = SITES.observatory;
  const g = new T.Group();
  const stone = mat(0xdfe3ea), dark = mat(0x2b3140, { metalness: 0.5 });
  g.add(cyl(6.2, 6.8, 8, stone, 0, 4, 0, 24));
  g.add(cyl(6.6, 6.6, 0.5, dark, 0, 8.2, 0, 24));
  // porte et fenêtres
  g.add(box(2.2, 3.4, 0.4, mat(0x4b3626), 0, 1.7, 6.6));
  for (const a of [-0.8, 0.8]) {
    const win = new T.Mesh(new T.PlaneGeometry(1.0, 1.6), new T.MeshStandardMaterial({ color: 0x9cc9f2, emissive: 0xffd58a, emissiveIntensity: 0 }));
    win.position.set(Math.sin(a) * 6.45 * 1.0, 5, Math.cos(a) * 6.45);
    win.rotation.y = a;
    g.add(win);
  }
  // dôme : demi-sphère, fente sombre, tube du télescope
  const dome = new T.Group();
  const shell = new T.Mesh(new T.SphereGeometry(6.4, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: 0xf2f4f8, metalness: 0.4, roughness: 0.35 }));
  shell.castShadow = true;
  dome.add(shell);
  const slit = box(1.6, 7.2, 0.8, mat(0x0c0f18), 0, 3.2, 5.6, false);
  slit.rotation.x = -0.55;
  dome.add(slit);
  const tube = cyl(0.55, 0.7, 5, mat(0xc9ced6, { metalness: 0.7, roughness: 0.3 }), 0, 4.8, 5.4, 12);
  tube.rotation.x = -0.9;
  dome.add(tube);
  dome.position.y = 8.45;
  g.add(dome);
  const plaque = new T.Mesh(new T.PlaneGeometry(4.4, 1.0), new T.MeshStandardMaterial({ map: signTexture('OBSERVATOIRE', '#1b2340', '#cfe8ff', 512, 110) }));
  plaque.position.set(0, 4.6, 6.62);
  g.add(plaque);
  g.position.set(x, 0, z);
  ctx.scene.add(g);
  ctx.colliders.addCircle(x, z, 6.9, 20);

  // terrasse dallée + télescope extérieur + bancs
  ctx.scene.add(slab([[x - 22, z + 8], [x + 22, z + 8], [x + 22, z + 30], [x - 22, z + 30]], 0.12, pavementMaterial()));
  ctx.pavedAreas.push({ minX: x - 24, maxX: x + 24, minZ: z - 8, maxZ: z + 32 });
  ctx.noTree.push({ minX: x - 28, maxX: x + 28, minZ: z - 12, maxZ: z + 34 });
  const sc = new T.Group();
  sc.add(cyl(0.05, 0.05, 1.4, dark, 0.35, 0.7, 0.25, 6), cyl(0.05, 0.05, 1.4, dark, -0.35, 0.7, 0.25, 6), cyl(0.05, 0.05, 1.4, dark, 0, 0.7, -0.4, 6));
  const stube = cyl(0.14, 0.2, 1.7, mat(0xd4af37, { metalness: 0.8, roughness: 0.3 }), 0, 1.7, 0, 12);
  stube.rotation.x = -1.05;
  sc.add(stube);
  const sx = x + 8, sz = z + 17;
  sc.position.set(sx, 0.12, sz);
  // masqué quand on regarde dedans (sinon le tube traverse l'écran) : doit rester un objet à part de la fusion statique
  sc.userData['dynamic'] = true;
  ctx.scene.add(sc);
  ctx.colliders.addCircle(sx, sz, 0.8, 2);
  addBench(ctx, x - 8, z + 22, Math.PI);
  addBench(ctx, x + 14, z + 22, Math.PI);
  ctx.lamps.add(x - 14, z + 12, 0);
  ctx.lamps.add(x + 14, z + 12, Math.PI);
  ctx.npcSpawns.push({
    pos: new T.Vector3(x - 4, 0.12, z + 14), yaw: Math.PI / 2 + 0.6, name: 'Pr Lumen', role: 'Astronome', radius: 5,
    lines: ['Venez la nuit : la planète aux anneaux est magnifique au télescope !', 'Le ciel est si pur ici : pas une lumière à 100 km à la ronde. Enfin, sauf le circuit.', 'Saturne ? Non, celle-ci n\'a pas de nom. Je l\'appelle Gertrude.'], anim: 'idle',
  });

  // Regard dans l'oculaire : le joueur est posé derrière le télescope (immobile, regard libre), le tube est masqué,
  // le champ de vision se resserre et un viseur circulaire s'affiche. E ou une touche de déplacement pour quitter.
  // (Avant : la caméra restait collée au tube et le prompt « Quitter » disparaissait dès qu'on regardait le ciel : impossible de sortir.)
  const scopePos = new T.Vector3(sx, 0, sz);
  const eyePos = new T.Vector3(sx, 0.12, sz + 1.5);
  const planet = ctx.env.planetDir;
  const night = () => ctx.env.night > 0.5;
  // de nuit on vise la planète, de jour la grande roue au loin
  const ferris = new T.Vector3(SITES.ferris.x - sx, 12 - 1.8, SITES.ferris.z - sz).normalize();
  const aim = (d: T.Vector3) => ({ yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(d.y) });
  ctx.interactables.push({
    pos: scopePos, radius: 3.6,
    label: () => (ctx.player.inScope ? null : 'Regarder dans le télescope'),
    action: () => {
      if (ctx.player.inScope) return;
      const a = aim(night() ? planet : ferris);
      ctx.player.enterScope(eyePos, a.yaw, a.pitch);
      ctx.hud.toast(night() ? '🔭 Cherchez la planète aux anneaux dans le ciel !' : '🔭 Revenez la nuit pour voir la planète… (E pour quitter)', 4000);
      ctx.game.visit('observatory', '🔭', 'L\'observatoire');
      ctx.game.emit('scope');
    },
  });
  let wasScope = false, hintTimer = 0, planetFound = false;
  ctx.updaters.push((dt, t) => {
    dome.rotation.y = Math.sin(t * 0.1) * 0.9 + 0.2;
    const inScope = ctx.player.inScope;
    if (inScope !== wasScope) {
      wasScope = inScope;
      sc.visible = !inScope;
      ctx.hud.setScope(inScope);
      planetFound = false;
    }
    const target = inScope ? 9 : 70;
    const cam = ctx.camera;
    if (Math.abs(cam.fov - target) > 0.05) {
      cam.fov += (target - cam.fov) * Math.min(1, dt * 6);
      if (Math.abs(cam.fov - target) <= 0.05) cam.fov = target;
      cam.updateProjectionMatrix();
    }
    if (!inScope) return;
    // aide à la visée : écart angulaire entre le centre de l'image et la planète
    hintTimer -= dt;
    if (hintTimer > 0) return;
    hintTimer = 0.15;
    if (!night()) {
      ctx.hud.setScopeText('🎡 En journée on observe les paysages : revenez la nuit pour la planète');
      return;
    }
    const a = aim(planet);
    let dyaw = (a.yaw - ctx.player.yaw) % (Math.PI * 2);
    if (dyaw > Math.PI) dyaw -= Math.PI * 2;
    if (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const dx = (dyaw * 180) / Math.PI, dy = ((a.pitch - ctx.player.pitch) * 180) / Math.PI;
    if (Math.abs(dx) < 0.9 && Math.abs(dy) < 0.9) {
      ctx.hud.setScopeText('🪐 La planète aux anneaux : « Gertrude » !');
      if (!planetFound) {
        planetFound = true;
        ctx.game.emit('planet');
      }
    } else {
      ctx.hud.setScopeText(`🪐 Planète : ${dx > 0 ? '◀ à gauche' : 'à droite ▶'} ${Math.abs(dx).toFixed(0)}° · ${dy > 0 ? '▲ plus haut' : '▼ plus bas'} ${Math.abs(dy).toFixed(0)}°`);
    }
  });
  POIS.push({ x, z, icon: '🔭', name: 'Observatoire' });
  ctx.landmarks.set('planet', { x: sx, z: sz });
  ctx.minimapStatics.push((c) => {
    c.fillStyle = '#dfe3ea';
    c.beginPath();
    c.arc(x, z, 6.5, 0, Math.PI * 2);
    c.fill();
    c.fillRect(x - 22, z + 8, 44, 22);
  });
}
