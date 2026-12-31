import * as T from 'three';
import { Rng, clamp, headingY, rand } from '../core/rng';
import { Ctx, DynamicObstacle, Interactable, MinimapDot } from './context';
import { ARMS, L, armPoint } from './layout';
import { Npcs } from './npcs';

/**
 * Événements aléatoires : toutes les deux à trois minutes environ, quelque chose se passe dans le village
 * (étoiles filantes, ballons, voleur en fuite, arc-en-ciel et son trésor, incendie, pluie de pièces, soucoupe volante).
 * Un bandeau violet l'annonce ; `?event=thief` dans l'URL (ou la quête adéquate) en déclenche un à la demande.
 */

interface Running {
  /** appelé à chaque image ; renvoie false quand l'événement est terminé */
  update(dt: number, t: number): boolean;
  /** nettoyage (objets de la scène…) */
  end(): void;
}

export interface EventDef {
  id: string;
  icon: string;
  title: string;
  sub: string;
  weight: number;
  can: (ctx: Ctx) => boolean;
  start: (ctx: Ctx, env: Helpers) => Running;
}

interface Helpers {
  npcs: Npcs;
  /** points visibles sur la minimap tant que l'événement dure */
  dots: Array<() => MinimapDot[]>;
}

const PLAZA = new T.Vector3(62, 0, -52);
/**
 * Hasard des événements. En ligne, le serveur donne une graine commune : tous les joueurs voient le même événement au
 * même endroit (voleur, arc-en-ciel, feu…), ancré sur la place plutôt que sur chacun (`SHARED`).
 */
let ER: Rng = rand;
let SHARED = false;
const rnd = (a: number, b: number) => ER.range(a, b);
/** point de référence : le joueur en solo, la place du village en ligne (le même pour tous) */
const anchor = (ctx: Ctx) => (SHARED ? PLAZA : ctx.player.pos);

/** Point sur un trottoir d'avenue, à `s` mètres du rond-point (positif = côté droit). */
const sidewalkPoint = (arm: number, s: number, side: number) => {
  const p = armPoint(ARMS[arm], s, side * 6.75);
  return new T.Vector3(p.x, 0.14, p.z);
};

/**
 * Circuit du voleur, sur les trottoirs autour du rond-point : il remonte chaque avenue jusqu'à 58 m, traverse, redescend
 * l'autre trottoir puis passe par l'angle de la place (comme les piétons). Avant, il allait en ligne droite d'une avenue
 * à l'autre et traversait les maisons des angles.
 */
export function thiefLoop(): T.Vector3[] {
  const loop: T.Vector3[] = [];
  ARMS.forEach((_a, i) => {
    loop.push(sidewalkPoint(i, L.crossS, 1), sidewalkPoint(i, 58, 1), sidewalkPoint(i, 58, -1), sidewalkPoint(i, L.crossS, -1));
    const ka = armPoint(ARMS[i], L.crossS), kb = armPoint(ARMS[(i + 1) % 4], L.crossS);
    loop.push(new T.Vector3(ka.x + kb.x, 0.14, ka.z + kb.z));
  });
  return loop;
}

const coinGeo = (() => {
  const g = new T.CylinderGeometry(0.36, 0.36, 0.07, 18);
  g.rotateX(Math.PI / 2);
  return g;
})();
const coinMat = new T.MeshStandardMaterial({ color: 0xffc72c, metalness: 0.85, roughness: 0.25, emissive: 0xb07a00, emissiveIntensity: 0.55 });

const emoji = (icon: string, size: number) => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(icon, 64, 72);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthTest: false, fog: false }));
  s.scale.setScalar(size);
  s.renderOrder = 9;
  return s;
};

export const EVENTS: EventDef[] = [
  // ------------------------------------------------------------------------------------------------ étoiles filantes
  {
    id: 'stars', icon: '🌠', title: 'Pluie d\'étoiles filantes !', sub: 'Regardez le ciel et faites un vœu (≈ 30 s).', weight: 3,
    can: (ctx) => ctx.env.night > 0.7 && ctx.env.weather === 'clear',
    start: (ctx) => {
      const group = new T.Group();
      ctx.scene.add(group);
      type Streak = { line: T.Line; head: T.Vector3; vel: T.Vector3; life: number };
      const streaks: Streak[] = [];
      let spawn = 0, elapsed = 0, watched = 0;
      const dir = new T.Vector3();
      const makeStreak = () => {
        const az = rnd(0, Math.PI * 2), el = rnd(0.5, 1.2);
        const cam = ctx.camera.position;
        const head = new T.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(700).add(cam);
        const way = rnd(0, Math.PI * 2);
        const vel = new T.Vector3(Math.cos(way) * 380, -rnd(80, 190), Math.sin(way) * 380);
        const geo = new T.BufferGeometry().setFromPoints([head.clone(), head.clone()]);
        const line = new T.Line(geo, new T.LineBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 1, fog: false, blending: T.AdditiveBlending, depthWrite: false }));
        line.frustumCulled = false;
        group.add(line);
        streaks.push({ line, head, vel, life: rnd(0.7, 1.3) });
      };
      return {
        update: (dt) => {
          elapsed += dt;
          spawn -= dt;
          if (spawn <= 0 && elapsed < 32) {
            spawn = rnd(0.25, 0.9);
            makeStreak();
          }
          // le vœu : il faut lever les yeux un moment
          ctx.camera.getWorldDirection(dir);
          if (dir.y > 0.3 && !ctx.interiors?.inside) watched += dt;
          for (let i = streaks.length - 1; i >= 0; i--) {
            const s = streaks[i];
            s.life -= dt;
            s.head.addScaledVector(s.vel, dt);
            const pos = s.line.geometry.attributes['position'] as T.BufferAttribute;
            pos.setXYZ(0, s.head.x - s.vel.x * 0.09, s.head.y - s.vel.y * 0.09, s.head.z - s.vel.z * 0.09);
            pos.setXYZ(1, s.head.x, s.head.y, s.head.z);
            pos.needsUpdate = true;
            (s.line.material as T.LineBasicMaterial).opacity = clamp(s.life * 2, 0, 1);
            if (s.life <= 0) {
              s.line.removeFromParent();
              s.line.geometry.dispose();
              streaks.splice(i, 1);
            }
          }
          return elapsed < 36;
        },
        end: () => {
          group.removeFromParent();
          if (watched > 4) {
            ctx.game.giveCoins(2, 'event:random');
            ctx.hud.toast('🌠 Vous avez fait un vœu… et deux pièces tombent du ciel ! +2 🪙', 3500);
            ctx.game.emit('stars');
          } else ctx.hud.toast('🌠 La pluie d\'étoiles est terminée. Il fallait lever les yeux !', 3000);
        },
      };
    },
  },

  // ------------------------------------------------------------------------------------------------ ballons
  {
    id: 'balloons', icon: '🎈', title: 'Lâcher de ballons sur la place !', sub: 'Éclatez-en six avec des boules de neige (clic) : une pièce à la clé.', weight: 3,
    can: (ctx) => ctx.env.night < 0.3 && ctx.env.weather === 'clear',
    start: (ctx) => {
      const colors = [0xe63946, 0x4361ee, 0xffbe0b, 0x06d6a0, 0xff70a6, 0x9b5de5, 0xff8a3c];
      const geo = new T.SphereGeometry(0.5, 12, 10);
      geo.scale(0.85, 1.1, 0.85);
      const list: { mesh: T.Mesh; vy: number; sway: number; ph: number }[] = [];
      for (let i = 0; i < 16; i++) {
        const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.25, metalness: 0.1 }));
        mesh.position.set(PLAZA.x + rnd(-7, 7), rnd(1.5, 5), PLAZA.z + rnd(-7, 7));
        mesh.castShadow = true;
        const tail = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 1.2, 4), new T.MeshBasicMaterial({ color: 0xdddddd }));
        tail.position.y = -1.1;
        mesh.add(tail);
        ctx.scene.add(mesh);
        list.push({ mesh, vy: rnd(0.5, 1.1), sway: rnd(0.5, 1.5), ph: rnd(0, 6) });
      }
      let popped = 0, elapsed = 0, rewarded = false;
      const tester = (p: T.Vector3) => {
        for (let i = list.length - 1; i >= 0; i--) {
          const b = list[i];
          if (b.mesh.position.distanceToSquared(p) > 0.75 * 0.75) continue;
          ctx.effects.sparkleBurst(b.mesh.position, (b.mesh.material as T.MeshStandardMaterial).color.getHex(), 24);
          ctx.sfx.pop();
          b.mesh.removeFromParent();
          list.splice(i, 1);
          popped++;
          ctx.game.emit('balloon');
          if (popped >= 6 && !rewarded) {
            rewarded = true;
            ctx.game.giveCoins(2, 'event:random');
            ctx.hud.toast('🎈 Six ballons éclatés ! +2 🪙', 3000);
          } else if (!rewarded) ctx.hud.toast(`🎈 ${popped}/6`, 1200);
          return true;
        }
        return false;
      };
      ctx.effects.hitTesters.push(tester);
      return {
        update: (dt, t) => {
          elapsed += dt;
          for (const b of list) {
            b.mesh.position.y += b.vy * dt;
            b.mesh.position.x += Math.sin(t * 0.7 + b.ph) * b.sway * dt * 0.6 + dt * 0.4;
            b.mesh.position.z += Math.cos(t * 0.5 + b.ph) * b.sway * dt * 0.5;
          }
          return elapsed < 80 && list.length > 0;
        },
        end: () => {
          const i = ctx.effects.hitTesters.indexOf(tester);
          if (i >= 0) ctx.effects.hitTesters.splice(i, 1);
          for (const b of list) b.mesh.removeFromParent();
          if (!rewarded) ctx.hud.toast('🎈 Les ballons se sont envolés…', 2500);
        },
      };
    },
  },

  // ------------------------------------------------------------------------------------------------ voleur
  {
    id: 'thief', icon: '🦹', title: 'Au voleur !', sub: 'Un voleur de sacs s\'enfuit : rattrapez-le (Maj pour courir) !', weight: 3,
    can: () => true,
    start: (ctx, env) => {
      const path = 'models/characters/character-male-d.glb';
      const model = ctx.assets.clone(path);
      const h = new T.Box3().setFromObject(ctx.assets.clone('models/characters/character-male-a.glb')).getSize(new T.Vector3()).y;
      model.scale.setScalar(1.75 / h);
      const root = new T.Group();
      root.add(model);
      const mixer = new T.AnimationMixer(model);
      const clips = ctx.assets.animations(path);
      const play = (name: string) => {
        const c = clips.find((x) => x.name === name);
        if (c) mixer.clipAction(c).reset().play();
      };
      play('sprint');
      model.traverse((o) => ((o as T.Mesh).isMesh ? (o.castShadow = true) : 0));
      const mark = emoji('🦹', 1.1);
      mark.position.y = 2.5;
      root.add(mark);
      ctx.scene.add(root);
      const loop = thiefLoop();
      // départ : le point du circuit le plus proche du joueur… mais à au moins 25 m de lui (en ligne : de la place)
      const pl = anchor(ctx);
      let start = 0, best = Infinity;
      loop.forEach((p, i) => {
        const d = Math.hypot(p.x - pl.x, p.z - pl.z);
        if (d > 25 && d < best) { best = d; start = i; }
      });
      let target = (start + 1) % loop.length;
      root.position.copy(loop[start]);
      let yaw = 0, elapsed = 0, caught = 0;
      const obstacle: DynamicObstacle = { x: root.position.x, z: root.position.z, radius: 0.7 };
      ctx.obstacles.push(obstacle);
      const dot = () => [{ x: root.position.x, z: root.position.z, color: '#ff3b3b', size: 4.5 }];
      env.dots.push(dot);
      ctx.sfx.whoosh();
      // attrapé : il rend le sac (au contact, ou avec E quand on est tout près)
      const me = ctx.player.pos;
      const catchIt = () => {
        if (caught > 0) return;
        caught = 2.2;
        mixer.stopAllAction();
        const c = clips.find((x) => x.name === 'emote-no');
        if (c) mixer.clipAction(c).reset().play();
        mark.visible = false;
        ctx.game.giveCoins(4, 'event:random');
        ctx.hud.toast('🦹 Voleur attrapé ! Il rend le sac : +4 🪙', 3800);
        ctx.sfx.melody([523, 659, 784, 1047], 0.1);
        ctx.effects.sparkleBurst(root.position.clone().setY(1.4), 0xffd23f, 40);
        ctx.game.emit('thief:caught');
      };
      const grab: Interactable = {
        pos: root.position,
        radius: 3.5,
        label: () => (caught > 0 || ctx.player.inCar ? null : '🦹 Attraper le voleur'),
        action: catchIt,
      };
      ctx.interactables.push(grab);
      return {
        update: (dt) => {
          elapsed += dt;
          mixer.update(dt);
          if (caught > 0) {
            caught -= dt;
            return caught > 0;
          }
          const to = loop[target];
          const dx = to.x - root.position.x, dz = to.z - root.position.z;
          const dist = Math.hypot(dx, dz);
          // distance au joueur (et non au point de départ : en ligne, celui-ci est la place du village)
          const near = Math.hypot(me.x - root.position.x, me.z - root.position.z);
          // il accélère quand on s'approche, et fuit vers le point de son circuit le plus loin de nous
          const speed = near < 9 ? 7.4 : 6.0;
          if (dist < 1.2) target = (target + (near < 20 && Math.random() < 0.35 ? loop.length - 1 : 1)) % loop.length;
          else {
            root.position.x += (dx / dist) * speed * dt;
            root.position.z += (dz / dist) * speed * dt;
            const want = headingY(dx, dz);
            let d = (want - yaw) % (Math.PI * 2);
            if (d > Math.PI) d -= Math.PI * 2;
            if (d < -Math.PI) d += Math.PI * 2;
            yaw += clamp(d, -dt * 9, dt * 9);
            root.rotation.y = yaw;
          }
          obstacle.x = root.position.x;
          obstacle.z = root.position.z;
          if (near < 1.9 && Math.abs(me.y - root.position.y) < 2 && !ctx.player.inCar) {
            catchIt();
            return true;
          }
          return elapsed < 90;
        },
        end: () => {
          if (caught <= 0 && elapsed >= 90) ctx.hud.toast('🦹 Le voleur a disparu dans la nature…', 3000);
          root.removeFromParent();
          const k = ctx.interactables.indexOf(grab);
          if (k >= 0) ctx.interactables.splice(k, 1);
          const i = ctx.obstacles.indexOf(obstacle);
          if (i >= 0) ctx.obstacles.splice(i, 1);
          const d = env.dots.indexOf(dot);
          if (d >= 0) env.dots.splice(d, 1);
        },
      };
    },
  },

  // ------------------------------------------------------------------------------------------------ arc-en-ciel
  {
    id: 'rainbow', icon: '🌈', title: 'Un arc-en-ciel !', sub: 'On dit qu\'un trésor dort au pied de l\'arc… (point doré sur la minimap)', weight: 2,
    can: (ctx) => ctx.env.night < 0.2 && ctx.env.weather === 'clear',
    start: (ctx, env) => {
      const group = new T.Group();
      const colors = [0xff3b30, 0xff9500, 0xffd60a, 0x34c759, 0x32ade6, 0x5856d6, 0xaf52de];
      const mats: T.MeshBasicMaterial[] = [];
      const R = 105;
      colors.forEach((c, i) => {
        const m = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, fog: false, depthWrite: false, side: T.DoubleSide });
        mats.push(m);
        group.add(new T.Mesh(new T.TorusGeometry(R - i * 3.4, 1.8, 6, 72, Math.PI), m));
      });
      // l'arc se dresse devant le joueur (dans la direction de son regard, à ±25°)
      const pl = anchor(ctx);
      const look = SHARED ? (() => {
        const a = rnd(0, Math.PI * 2);
        return new T.Vector3(Math.cos(a), 0, Math.sin(a));
      })() : ctx.player.forward();
      const toCenter = look.applyAxisAngle(new T.Vector3(0, 1, 0), rnd(-0.45, 0.45));
      toCenter.y = 0;
      toCenter.normalize();
      const center = new T.Vector3(pl.x + toCenter.x * 150, 0, pl.z + toCenter.z * 150);
      const perp = new T.Vector3(-toCenter.z, 0, toCenter.x);
      group.position.copy(center);
      group.rotation.y = headingY(toCenter.x, toCenter.z); // le plan de l'arc est perpendiculaire à la direction du regard
      ctx.scene.add(group);
      // trésor au pied de l'arc (côté pris au hasard), ramené dans les limites de la carte
      const side = ER.next() < 0.5 ? 1 : -1;
      const foot = new T.Vector3(center.x + perp.x * R * side, 0, center.z + perp.z * R * side);
      foot.x = clamp(foot.x, -390, 390);
      foot.z = clamp(foot.z, -390, 390);
      const p = { x: foot.x, z: foot.z };
      ctx.colliders.resolve(p, 1.2, 0);
      foot.set(p.x, 0, p.z);
      const chest = emoji('💰', 2.2);
      chest.position.set(foot.x, 1.4, foot.z);
      ctx.scene.add(chest);
      const dot = () => [{ x: foot.x, z: foot.z, color: '#ffd23f', size: 5 }];
      env.dots.push(dot);
      let elapsed = 0, taken = false;
      return {
        update: (dt, t) => {
          elapsed += dt;
          const fade = Math.min(elapsed / 4, 1) * clamp((150 - elapsed) / 8, 0, 1);
          for (const m of mats) m.opacity = 0.5 * fade;
          if (!taken) {
            chest.position.y = 1.4 + Math.sin(t * 2.5) * 0.18;
            if (elapsed % 0.4 < dt) ctx.effects.sparkleBurst(chest.position.clone().add(new T.Vector3(rnd(-1, 1), rnd(-0.6, 0.6), rnd(-1, 1))), 0xffe066, 3);
            if (Math.hypot(ctx.player.pos.x - foot.x, ctx.player.pos.z - foot.z) < 3) {
              taken = true;
              chest.visible = false;
              ctx.game.giveCoins(6, 'event:random');
              ctx.hud.toast('🌈 Le trésor de l\'arc-en-ciel ! +6 🪙', 4000);
              ctx.sfx.melody([523, 659, 784, 1047, 1319], 0.12);
              ctx.effects.sparkleBurst(chest.position, 0xffd23f, 80);
              ctx.game.emit('rainbow');
            }
          }
          return elapsed < 150 && ctx.env.weather === 'clear';
        },
        end: () => {
          group.removeFromParent();
          chest.removeFromParent();
          const d = env.dots.indexOf(dot);
          if (d >= 0) env.dots.splice(d, 1);
        },
      };
    },
  },

  // ------------------------------------------------------------------------------------------------ incendie
  {
    id: 'fire', icon: '🔥', title: 'Départ de feu !', sub: 'Éteignez les flammes à coups de boules de neige (clic) — point rouge sur la minimap.', weight: 2,
    can: (ctx) => ctx.env.weather !== 'rain',
    start: (ctx, env) => {
      const pl = SHARED ? new T.Vector3(PLAZA.x + rnd(-60, 60), 0, PLAZA.z + rnd(-60, 60)) : ctx.player.pos;
      // un trottoir à bonne distance du joueur (en ligne : d'un point tiré au sort, le même pour tous)
      let spot = sidewalkPoint(0, 70, 1);
      let best = Infinity;
      for (let a = 0; a < 4; a++) for (const side of [1, -1]) for (const s of [50, 80, 110]) {
        const p = sidewalkPoint(a, s, side);
        const d = Math.hypot(p.x - pl.x, p.z - pl.z);
        const score = Math.abs(d - 60);
        if (score < best) { best = score; spot = p; }
      }
      const g = new T.Group();
      g.position.copy(spot);
      g.add(new T.Mesh(new T.CylinderGeometry(0.4, 0.45, 0.9, 10), new T.MeshStandardMaterial({ color: 0x3b3f46, metalness: 0.6, roughness: 0.5 })));
      g.children[0].position.y = 0.45;
      ctx.scene.add(g);
      const solid = ctx.colliders.addCircle(spot.x, spot.z, 0.5, 1);
      let hp = 5, elapsed = 0, out = false;
      const tester = (p: T.Vector3) => {
        if (out || p.y > 3.2 || Math.hypot(p.x - spot.x, p.z - spot.z) > 1.1) return false;
        hp--;
        ctx.effects.splash(p, 0.5);
        ctx.sfx.splash(p);
        if (hp <= 0) {
          out = true;
          ctx.hud.toast('🔥 Le feu est éteint ! Bravo ! +4 🪙', 3500);
          ctx.game.giveCoins(4, 'event:random');
          ctx.sfx.melody([523, 659, 784], 0.12);
          ctx.game.emit('fire:out');
        } else ctx.hud.toast(`🔥 Touché ! Encore ${hp} boule${hp > 1 ? 's' : ''}…`, 1200);
        return true;
      };
      ctx.effects.hitTesters.push(tester);
      ctx.sfx.siren(spot, 4);
      const dot = () => (out ? [] : [{ x: spot.x, z: spot.z, color: '#ff3b3b', size: 5 }]);
      env.dots.push(dot);
      return {
        update: (dt) => {
          elapsed += dt;
          if (!out) {
            for (let i = 0; i < 3; i++) ctx.effects.flame(spot.x + rnd(-0.3, 0.3), spot.y + 0.9, spot.z + rnd(-0.3, 0.3));
            if (Math.random() < dt * 10) ctx.effects.smoke(spot.x, spot.y + 1.6, spot.z, 1);
          }
          return !out && elapsed < 110;
        },
        end: () => {
          if (!out) ctx.hud.toast('🔥 Les pompiers sont arrivés : le feu est maîtrisé.', 3000);
          g.removeFromParent();
          solid.enabled = false;
          const i = ctx.effects.hitTesters.indexOf(tester);
          if (i >= 0) ctx.effects.hitTesters.splice(i, 1);
          const d = env.dots.indexOf(dot);
          if (d >= 0) env.dots.splice(d, 1);
        },
      };
    },
  },

  // ------------------------------------------------------------------------------------------------ pluie de pièces
  {
    id: 'coins', icon: '🪙', title: 'Pluie de pièces sur la place !', sub: 'Dépêchez-vous de les ramasser avant qu\'elles ne disparaissent.', weight: 2,
    can: () => true,
    start: (ctx, env) => {
      const list: { mesh: T.Mesh; y: number; vy: number; taken: boolean }[] = [];
      for (let i = 0; i < 10; i++) {
        const mesh = new T.Mesh(coinGeo, coinMat);
        const p = { x: PLAZA.x + rnd(-11, 11), z: PLAZA.z + rnd(-9, 9) };
        ctx.colliders.resolve(p, 0.8, 0);
        mesh.position.set(p.x, rnd(12, 30), p.z);
        ctx.scene.add(mesh);
        list.push({ mesh, y: 1.0, vy: 0, taken: false });
      }
      const dot = () => list.filter((c) => !c.taken).map((c) => ({ x: c.mesh.position.x, z: c.mesh.position.z, color: '#ffd23f', size: 3 }));
      env.dots.push(dot);
      let elapsed = 0, got = 0;
      return {
        update: (dt, t) => {
          elapsed += dt;
          const pl = ctx.player.pos;
          for (const c of list) {
            if (c.taken) continue;
            c.vy += 9 * dt;
            c.mesh.position.y = Math.max(c.y, c.mesh.position.y - c.vy * dt);
            if (c.mesh.position.y <= c.y) c.vy = 0;
            c.mesh.rotation.y = t * 3;
            const dx = c.mesh.position.x - pl.x, dz = c.mesh.position.z - pl.z;
            if (dx * dx + dz * dz < 2 * 2 && Math.abs(pl.y + 1 - c.mesh.position.y) < 3.5) {
              c.taken = true;
              c.mesh.visible = false;
              got++;
              ctx.game.giveCoins(1, 'event:random');
              ctx.effects.sparkleBurst(c.mesh.position, 0xffd23f, 18);
            }
          }
          return elapsed < 100 && got < list.length;
        },
        end: () => {
          for (const c of list) c.mesh.removeFromParent();
          const d = env.dots.indexOf(dot);
          if (d >= 0) env.dots.splice(d, 1);
          ctx.hud.toast(got ? `🪙 ${got} pièce${got > 1 ? 's' : ''} ramassée${got > 1 ? 's' : ''} !` : '🪙 Personne n\'a ramassé les pièces… elles ont roulé dans les caniveaux.', 3000);
        },
      };
    },
  },

  // ------------------------------------------------------------------------------------------------ soucoupe volante
  {
    id: 'ufo', icon: '🛸', title: 'Une lumière dans le ciel…', sub: 'Regardez le ciel : quelque chose passe au-dessus du village !', weight: 1,
    can: (ctx) => ctx.env.night > 0.8 && ctx.env.weather === 'clear',
    start: (ctx) => {
      const g = new T.Group();
      const hull = new T.Mesh(new T.SphereGeometry(7, 20, 10), new T.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.8, roughness: 0.3 }));
      hull.scale.set(1, 0.22, 1);
      const dome = new T.Mesh(new T.SphereGeometry(3.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: 0x8be9fd, emissive: 0x3aa8c8, emissiveIntensity: 0.8, transparent: true, opacity: 0.8 }));
      dome.position.y = 0.6;
      g.add(hull, dome);
      const lights: T.Mesh[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const l = new T.Mesh(new T.SphereGeometry(0.4, 6, 5), new T.MeshBasicMaterial({ color: 0xffffff }));
        l.position.set(Math.cos(a) * 6.3, -0.2, Math.sin(a) * 6.3);
        g.add(l);
        lights.push(l);
      }
      const beam = new T.Mesh(
        new T.ConeGeometry(9, 60, 20, 1, true),
        new T.MeshBasicMaterial({ color: 0xb8ffd9, transparent: true, opacity: 0.16, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }),
      );
      beam.position.y = -30;
      g.add(beam);
      ctx.scene.add(g);
      const pl = anchor(ctx);
      const ang = rnd(0, Math.PI * 2);
      const a0 = new T.Vector3(pl.x + Math.cos(ang) * 420, 85, pl.z + Math.sin(ang) * 420);
      const a1 = new T.Vector3(pl.x + rnd(-40, 40), 70, pl.z + rnd(-40, 40));
      const a2 = new T.Vector3(pl.x - Math.cos(ang) * 420, 95, pl.z - Math.sin(ang) * 420);
      const dir = new T.Vector3(), toUfo = new T.Vector3();
      let elapsed = 0, seen = 0, hum = 0;
      return {
        update: (dt) => {
          elapsed += dt;
          const k = elapsed / 38;
          // trajectoire courbe passant près du joueur
          const p = k < 0.5 ? a0.clone().lerp(a1, k * 2) : a1.clone().lerp(a2, (k - 0.5) * 2);
          g.position.copy(p);
          g.rotation.y += dt * 2.2;
          lights.forEach((l, i) => ((l.material as T.MeshBasicMaterial).color.setHSL(((elapsed * 1.5 + i / 10) % 1), 1, 0.6)));
          hum -= dt;
          if (hum <= 0) {
            hum = 1.6;
            ctx.sfx.melody([330, 392, 330, 494, 392], 0.09, p);
          }
          ctx.camera.getWorldDirection(dir);
          toUfo.copy(p).sub(ctx.camera.position).normalize();
          if (dir.dot(toUfo) > 0.93 && !ctx.interiors?.inside) seen += dt;
          return k < 1;
        },
        end: () => {
          g.removeFromParent();
          if (seen > 2) {
            ctx.game.giveCoins(2, 'event:random');
            ctx.hud.toast('👽 Vous avez vu la soucoupe ! Personne ne vous croira… +2 🪙', 4000);
            ctx.game.emit('ufo');
          } else ctx.hud.toast('🛸 La lumière s\'est évanouie dans la nuit.', 2500);
        },
      };
    },
  },
];

export class RandomEvents {
  private time = 0;
  private nextAt = 70 + rnd(0, 40);
  private current: { def: EventDef; run: Running } | null = null;
  private readonly helpers: Helpers;

  constructor(private ctx: Ctx, npcs: Npcs) {
    this.helpers = { npcs, dots: [] };
    ctx.updaters.push((dt, t) => this.update(dt, t));
    ctx.minimapSources.push(() => this.helpers.dots.flatMap((fn) => fn()));
  }

  /** nom de l'événement en cours (ou null) */
  get name() {
    return this.current?.def.id ?? null;
  }

  /** circuit du voleur (tests : il ne doit traverser aucun mur) */
  get thiefPath() {
    return thiefLoop().map((p) => ({ x: p.x, z: p.z }));
  }

  running(id: string) {
    return this.current?.def.id === id;
  }

  /** vrai en ligne : le serveur lance les événements pour tout le village (branché par le village) */
  shared: () => boolean = () => false;
  /** demande au serveur de lancer un événement pour tous (branché par le village) */
  request: (id: string) => void = () => undefined;
  private requested = 0;

  /**
   * Déclenche un événement (quêtes, débogage) ; remplace celui en cours. En ligne, il est demandé au serveur pour que
   * tout le village le voie ; sans réponse rapide (événement trop récent), il est lancé pour soi seul.
   */
  trigger(id: string) {
    const def = EVENTS.find((e) => e.id === id);
    if (!def) return false;
    if (this.shared()) {
      this.request(id);
      const asked = ++this.requested;
      setTimeout(() => {
        if (asked === this.requested && this.current?.def.id !== id) this.startLocal(def);
      }, 2500);
      return true;
    }
    this.startLocal(def);
    return true;
  }

  private startLocal(def: EventDef) {
    ER = rand;
    SHARED = false;
    this.stop();
    this.begin(def);
  }

  /** Événement lancé par le serveur pour tous : même graine, même événement, au même endroit. */
  onShared(id: string | null, seed: number) {
    ER = new Rng(seed);
    SHARED = true;
    this.requested++;
    const options = EVENTS.filter((e) => (id ? e.id === id : e.can(this.ctx)));
    if (!options.length) return;
    this.stop();
    if (id) this.begin(options[0]!);
    else this.pick(options);
  }

  private begin(def: EventDef) {
    const ctx = this.ctx;
    ctx.hud.banner(`${def.icon} ${def.title}`, def.sub, 6500);
    ctx.sfx.melody([784, 988, 1175, 988], 0.1);
    this.current = { def, run: def.start(ctx, this.helpers) };
    ctx.game.emit('event', def.id);
  }

  private stop() {
    if (!this.current) return;
    this.current.run.end();
    this.current = null;
  }

  private update(dt: number, t: number) {
    this.time += dt;
    if (this.current) {
      if (!this.current.run.update(dt, t)) {
        this.stop();
        this.nextAt = this.time + rnd(110, 200);
      }
      return;
    }
    if (this.time < this.nextAt) return;
    // en ligne, c'est le serveur qui décide (pour tout le monde)
    if (this.shared()) {
      this.nextAt = this.time + 30;
      return;
    }
    ER = rand;
    SHARED = false;
    const ctx = this.ctx;
    // pas d'événement quand le joueur est dans un intérieur, en voiture ou au télescope : on reporte
    if (ctx.interiors?.inside || ctx.player.inCar || ctx.player.inScope || ctx.hud.journalOpen) {
      this.nextAt = this.time + 10;
      return;
    }
    const options = EVENTS.filter((e) => e.can(ctx));
    if (!options.length) {
      this.nextAt = this.time + 20;
      return;
    }
    this.pick(options);
  }

  /** Tire un événement parmi ceux possibles (pondérés), avec le hasard courant (`ER`). */
  private pick(options: EventDef[]) {
    let r = ER.next() * options.reduce((s, e) => s + e.weight, 0);
    for (const e of options) {
      r -= e.weight;
      if (r <= 0) {
        this.begin(e);
        return;
      }
    }
    this.begin(options[0]);
  }
}
