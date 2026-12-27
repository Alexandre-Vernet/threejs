import { Rng, angleDiff, clamp } from './core/rng';
import { Colliders } from './core/colliders';
import { ARMS, L, armPoint } from './world/layout';
import { buildCarPath } from './world/traffic';
import { Track } from './world/track';
import { fmtTime } from './world/circuit';
import { archYaw } from './world/district';
import { FENCE_GAPS } from './world/layout';
import { QUESTS } from './world/quests';
import { EVENTS } from './world/events';

describe('Rng', () => {
  it('est déterministe pour une même graine', () => {
    const a = new Rng(42), b = new Rng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });

  it('int() inclut les deux bornes', () => {
    const r = new Rng(1);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(r.int(0, 5));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('angleDiff renvoie le plus court chemin', () => {
    expect(angleDiff(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(0.2, 5);
    expect(clamp(5, 0, 1)).toBe(1);
  });
});

describe('Colliders', () => {
  it('repousse un cercle hors d’une boîte', () => {
    const c = new Colliders();
    c.addBox(0, 10, 0, 10, 5);
    const p = { x: 5, z: -0.2 };
    expect(c.resolve(p, 0.5)).toBeTrue();
    expect(p.z).toBeCloseTo(-0.5, 5);
  });

  it('ignore un obstacle quand les pieds sont au-dessus', () => {
    const c = new Colliders();
    c.addBox(0, 10, 0, 10, 1);
    const p = { x: 5, z: 5 };
    expect(c.resolve(p, 0.5, 2)).toBeFalse();
  });
});

describe('Trajectoires des voitures', () => {
  it('démarrent et finissent aux extrémités des bonnes voies (circulation à droite)', () => {
    for (const inArm of ARMS) {
      for (const q of [1, 2, 3]) {
        const outArm = ARMS[(ARMS.indexOf(inArm) + q) % 4];
        const p = buildCarPath(inArm, outArm, q);
        const s = armPoint(inArm, L.armEnd, -2.5);
        const e = armPoint(outArm, L.armEnd, 2.5);
        expect(p.xs[0]).toBeCloseTo(s.x, 1);
        expect(p.zs[0]).toBeCloseTo(s.z, 1);
        // le dernier échantillon est au plus à 1 m de l'extrémité (pas d'échantillonnage de 1 m)
        expect(Math.hypot(p.xs[p.n - 1] - e.x, p.zs[p.n - 1] - e.z)).toBeLessThan(1.5);
      }
    }
  });

  it('ne comportent aucun saut de cap brutal (trajectoire lisse)', () => {
    const p = buildCarPath(ARMS[0], ARMS[2], 2);
    for (let i = 1; i < p.n; i++) {
      let d = Math.abs(p.hs[i] - p.hs[i - 1]);
      if (d > Math.PI) d = Math.PI * 2 - d;
      expect(d).toBeLessThan(0.45);
    }
  });
});

describe('Circuit', () => {
  const track = new Track();

  it('est une boucle fermée de longueur raisonnable', () => {
    expect(track.length).toBeGreaterThan(300);
    expect(track.length).toBeLessThan(2000);
    const a = track.at(0), b = track.at(track.length - 0.01);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1.5);
  });

  it('place la ligne de départ sur la ligne droite des stands', () => {
    const p = track.atStart(0);
    expect(p.x).toBeGreaterThan(170);
    expect(p.x).toBeLessThan(190);
    // on roule vers l'est : avant = (sin h, cos h)
    expect(Math.sin(p.h)).toBeGreaterThan(0.9);
  });

  it('ne présente aucun saut de cap brutal', () => {
    for (let i = 0; i < track.n; i++) {
      let d = Math.abs(track.hs[(i + 1) % track.n] - track.hs[i]);
      if (d > Math.PI) d = Math.PI * 2 - d;
      expect(d).toBeLessThan(0.3);
    }
  });

  it('retrouve le point le plus proche et formate les temps', () => {
    const p = track.atStart(120, 3);
    const n = track.nearest(p.x, p.z);
    expect(n.dist).toBeLessThan(3.5);
    expect(fmtTime(83.456)).toBe('1:23.456');
  });
});

describe('Arches de quartier', () => {
  it('enjambent l\'avenue : leurs piliers sont de part et d\'autre de la chaussée, pas dans son axe', () => {
    for (const arm of ARMS) {
      const yaw = archYaw(arm);
      // repère local de l'arche : x = piliers, z = enseignes ; rotation Y : x → (cos, -sin), z → (sin, cos)
      const px = { x: Math.cos(yaw), z: -Math.sin(yaw) };
      const pz = { x: Math.sin(yaw), z: Math.cos(yaw) };
      // les piliers s'alignent sur la normale de l'avenue…
      expect(Math.abs(px.x * arm.n.x + px.z * arm.n.z)).toBeCloseTo(1, 5);
      // …et la poutre est perpendiculaire à la route (les enseignes regardent les voitures)
      expect(Math.abs(pz.x * arm.d.x + pz.z * arm.d.z)).toBeCloseTo(1, 5);
      const left = armPoint(arm, 200, 7.4), right = armPoint(arm, 200, -7.4);
      expect(Math.abs((left.x - right.x) * arm.d.x + (left.z - right.z) * arm.d.z)).toBeLessThan(1e-6);
    }
  });
});

describe('Ouvertures de clôture', () => {
  it('décrivent des tronçons valides le long des avenues', () => {
    for (const g of FENCE_GAPS) {
      expect(g.s1).toBeGreaterThan(g.s0);
      expect(g.s1 - g.s0).toBeGreaterThanOrEqual(4); // une voiture passe
      expect(['E', 'N', 'W', 'S']).toContain(g.arm);
    }
  });
});

describe('Quêtes', () => {
  it('ont des identifiants uniques et des étapes cohérentes', () => {
    const ids = QUESTS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const q of QUESTS) {
      expect(q.steps.length).toBeGreaterThan(0);
      expect(q.coins).toBeGreaterThan(0);
      expect(q.offer.length).toBeGreaterThan(10);
      if (q.after) expect(ids).toContain(q.after);
      for (const s of q.steps) {
        expect(s.text.length).toBeGreaterThan(3);
        if (s.kind === 'items') expect(s.spots.length).toBeGreaterThan(0);
      }
    }
  });

  it('ne donnent jamais deux quêtes disponibles au même habitant dans une chaîne circulaire', () => {
    for (const q of QUESTS) {
      const seen = new Set<string>([q.id]);
      let cur = q;
      while (cur.after) {
        expect(seen.has(cur.after)).toBeFalse();
        seen.add(cur.after);
        cur = QUESTS.find((x) => x.id === cur.after)!;
      }
    }
  });
});

describe('Événements aléatoires', () => {
  it('ont des identifiants uniques et un poids positif', () => {
    const ids = EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of EVENTS) {
      expect(e.weight).toBeGreaterThan(0);
      expect(e.title.length).toBeGreaterThan(3);
    }
  });

  it('couvrent ce qu\'attendent les quêtes (événements déclenchés à l\'acceptation)', () => {
    const ids = new Set(EVENTS.map((e) => e.id));
    expect(ids.has('thief')).toBeTrue();
    expect(ids.has('fire')).toBeTrue();
  });
});
