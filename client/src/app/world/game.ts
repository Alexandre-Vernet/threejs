import * as T from 'three';
import { rand } from '../core/rng';
import { PROGRESS_LIMITS, type PlaceVisit } from '@rivecourt/shared';
import { Ctx } from './context';

/** Pièces dorées à collectionner, feu d'artifice offert par le maire, sons d'ambiance (oiseaux le jour, hulotte la nuit). */
export function buildGame(ctx: Ctx) {
  const g = ctx.game;
  const extra: [number, number][] = [[12, 24], [-12, -24], [-24, 12], [24, -12], [0, 6.2]];
  for (const [x, z] of extra) g.coinSpots.push(new T.Vector3(x, 1.0, z));

  // Les pièces sont posées à l'endroit demandé (on les décale si elles tombent dans un obstacle)
  const coinGeo = new T.CylinderGeometry(0.36, 0.36, 0.07, 20);
  coinGeo.rotateX(Math.PI / 2);
  const coinMat = new T.MeshStandardMaterial({ color: 0xffc72c, metalness: 0.85, roughness: 0.25, emissive: 0xb07a00, emissiveIntensity: 0.55 });
  const coins: { mesh: T.Mesh; base: T.Vector3; taken: boolean; index: number }[] = [];
  for (const spot of g.coinSpots) {
    const p = { x: spot.x, z: spot.z };
    ctx.colliders.resolve(p, 0.6, 0);
    const mesh = new T.Mesh(coinGeo, coinMat);
    mesh.castShadow = true;
    mesh.position.set(p.x, spot.y, p.z);
    mesh.userData['dynamic'] = true;
    ctx.scene.add(mesh);
    coins.push({ mesh, base: mesh.position.clone(), taken: false, index: coins.length });
  }
  // récompenses données par les habitants / le puits comptent dans le total
  const bonusCoins = 5;
  g.coinsTotal = coins.length + bonusCoins;
  let found = 0;
  const refresh = () => {
    g.coinsFound = found;
    ctx.hud.setCoins(g.coins, found, g.coinsTotal);
  };

  // en ligne, le serveur ne mémorise que les pièces dorées du village : seules elles comptent dans « trouvées »
  let serverCounts = false;
  g.addCoin = (src) => {
    g.coins++;
    if (!(serverCounts && typeof src === 'string')) found++;
    ctx.sfx.ding();
    refresh();
    g.emit('coin');
    if (found === g.coinsTotal) ctx.hud.toast('🏆 Vous avez trouvé toutes les pièces du village !', 5000);
  };
  g.setCoins = (n) => {
    g.coins = n;
    refresh();
  };
  g.restoreCollected = (ids) => {
    serverCounts = true;
    g.coinsTotal = coins.length;
    for (const id of ids) {
      const c = coins[id];
      if (!c || c.taken) continue;
      c.taken = true;
      c.mesh.visible = false;
      found++;
    }
    refresh();
  };
  g.spendCoins = (n) => {
    if (g.coins < n) return false;
    g.coins -= n;
    refresh();
    return true;
  };
  const visited = g.visited;
  const places = new Map<string, PlaceVisit>();
  g.exportVisited = () => [...places.values()].slice(0, PROGRESS_LIMITS.visited);
  g.restoreVisited = (list) => {
    for (const p of list) {
      if (visited.has(p.id)) continue;
      visited.add(p.id);
      places.set(p.id, p);
      ctx.hud.addBadge(p.icon, p.label);
    }
  };
  g.visit = (id, icon, label) => {
    if (visited.has(id)) return;
    visited.add(id);
    places.set(id, { id, icon, label });
    ctx.progress?.changed();
    ctx.hud.addBadge(icon, label);
    ctx.hud.toast(`${icon} Nouveau lieu visité : ${label} (${visited.size})`, 3000);
    ctx.sfx.melody([784, 988, 1175], 0.1);
    g.emit('visit', id);
  };
  g.giveCoins = (n) => {
    g.coins += n;
    ctx.sfx.ding();
    refresh();
    g.emit('gift', n);
  };
  g.startFireworks = (rockets = 22) => {
    const c = new T.Vector3(62, 0, -52);
    ctx.effects.fireworkShow(c, rockets);
    ctx.hud.toast('🎆 Feu d\'artifice !', 4000);
    // les oiseaux s'enfuient
    ctx.flushBirds?.(c);
    g.emit('fireworks');
  };
  refresh();

  ctx.updaters.push((dt, t) => {
    const p = ctx.player.pos;
    for (const c of coins) {
      if (c.taken) continue;
      c.mesh.rotation.y = t * 2.4;
      c.mesh.position.y = c.base.y + Math.sin(t * 2 + c.base.x) * 0.12;
      const dx = c.base.x - p.x, dz = c.base.z - p.z;
      if (dx * dx + dz * dz < 1.8 * 1.8 && Math.abs(p.y + 1 - c.base.y) < 3.5) {
        c.taken = true;
        c.mesh.visible = false;
        ctx.effects.sparkleBurst(c.mesh.position, 0xffd23f, 26);
        g.addCoin(c.index);
        ctx.hud.toast(`🪙 Pièce trouvée ! (${found}/${g.coinsTotal})`, 1600);
      }
    }
    void dt;
  });
  ctx.minimapSources.push(() => coins.filter((c) => !c.taken).map((c) => ({ x: c.base.x, z: c.base.z, color: '#ffd23f', size: 2.6 })));

  // Ambiance sonore
  let next = 3;
  ctx.updaters.push((dt) => {
    next -= dt;
    if (next > 0) return;
    next = rand.range(3, 9);
    const pos = ctx.camera.position.clone().add(new T.Vector3(rand.range(-25, 25), rand.range(2, 12), rand.range(-25, 25)));
    if (ctx.env.night < 0.3 && ctx.env.weather === 'clear') ctx.sfx.chirp(pos);
    else if (ctx.env.night > 0.7) {
      if (rand.chance(0.4)) ctx.sfx.hoot(pos);
    }
  });
}
