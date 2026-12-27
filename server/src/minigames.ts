import {
  BALL_RADIUS,
  FOOT_WIN,
  KICK_RANGE,
  KICK_SPEED,
  PITCH,
  RACE_CHECKPOINTS,
  RACE_COUNTDOWN_MS,
  RACE_CP_RADIUS,
  RACE_DESK,
  RACE_FINISH_CP,
  RACE_GRACE_MS,
  RACE_LAPS,
  RACE_LOBBY_MS,
  RACE_MAX_RACERS,
  RACE_MIN_RACERS,
  RACE_PRIZES,
  RACE_TIMEOUT_MS,
  RACE_TOTAL_CP,
  RIDE_BOARD_DIST,
  RIDE_SEATS,
  type BallState,
  type CarPose,
  type GoalSide,
  type RacePhase,
  type RaceView,
  type RideError,
} from '@rivecourt/shared';

// =====================================================================================================
// voiture partagée
// =====================================================================================================

export interface Seat {
  /** propriétaire de la voiture */
  car: number;
  seat: number;
}

/**
 * Passagers des voitures des joueurs. Le propriétaire conduit sa voiture ; jusqu'à `RIDE_SEATS` autres joueurs
 * peuvent y monter (qu'elle roule ou soit garée) et suivent la voiture jusqu'à ce qu'ils descendent.
 */
export class Rides {
  private seats = new Map<number, Seat>();

  /** Place occupée par `id` (s'il est passager). */
  seatOf(id: number): Seat | undefined {
    return this.seats.get(id);
  }

  /** Passagers de la voiture de `car`, par place. */
  ridersOf(car: number): { id: number; seat: number }[] {
    const out: { id: number; seat: number }[] = [];
    for (const [id, s] of this.seats) if (s.car === car) out.push({ id, seat: s.seat });
    return out.sort((a, b) => a.seat - b.seat);
  }

  /**
   * Fait monter `rider` dans la voiture de `car`. `riderPos` : position du passager ; `carPose` : position de la
   * voiture ; `riderDriving` : le passager conduit sa propre voiture (il doit d'abord en descendre).
   */
  board(
    rider: number,
    car: number,
    riderPos: { x: number; z: number } | undefined,
    carPose: CarPose | undefined,
    riderDriving: boolean,
  ): { ok: true; seat: number } | { ok: false; error: RideError } {
    if (rider === car) return { ok: false, error: 'self' };
    if (!carPose || !riderPos) return { ok: false, error: 'unknown' };
    if (riderDriving || this.seats.has(rider)) return { ok: false, error: 'busy' };
    if (Math.hypot(riderPos.x - carPose.x, riderPos.z - carPose.z) > RIDE_BOARD_DIST)
      return { ok: false, error: 'far' };
    const taken = new Set(this.ridersOf(car).map((r) => r.seat));
    let seat = -1;
    for (let i = 0; i < RIDE_SEATS; i++)
      if (!taken.has(i)) {
        seat = i;
        break;
      }
    if (seat < 0) return { ok: false, error: 'full' };
    this.seats.set(rider, { car, seat });
    return { ok: true, seat };
  }

  /** Le passager descend ; renvoie la voiture qu'il quitte. */
  leave(rider: number): number | undefined {
    const s = this.seats.get(rider);
    if (!s) return undefined;
    this.seats.delete(rider);
    return s.car;
  }

  /** La voiture disparaît (son propriétaire quitte le village) : tous ses passagers descendent. */
  dropCar(car: number): number[] {
    const riders = this.ridersOf(car).map((r) => r.id);
    for (const id of riders) this.seats.delete(id);
    return riders;
  }
}

/** Où déposer un passager qui descend : à côté de la voiture (côté droit, selon le cap). */
export function besideCar(pose: CarPose, seat: number): { x: number; z: number } {
  // avant = (sin h, cos h) ; droite = (−cos h, sin h)
  const side = seat === 1 ? -1 : 1;
  const rx = -Math.cos(pose.h) * side,
    rz = Math.sin(pose.h) * side;
  return { x: pose.x + rx * 2.4, z: pose.z + rz * 2.4 };
}

// =====================================================================================================
// football
// =====================================================================================================

const GRAVITY = 18;
const HALF_W = PITCH.w / 2;
const HALF_D = PITCH.d / 2;
/** murs invisibles autour du terrain (le ballon ne s'échappe pas dans le parc) */
const WALL_X = HALF_W + 2.5;
const WALL_Z = HALF_D + 2;
const GOAL_PAUSE_MS = 2500;

export interface FootStep {
  /** le ballon a bougé (à diffuser) */
  moved: boolean;
  goal?: GoalSide;
  by?: string;
  win?: GoalSide;
}

/**
 * Ballon du terrain de foot, simulé par le serveur pour que tous les joueurs voient le même match.
 * Frappes validées (distance), rebonds, murs autour du terrain, buts et score (match en `FOOT_WIN` buts).
 */
export class Football {
  ball: BallState = Football.center();
  /** buts des Bleus (ils marquent dans la cage est) et des Rouges (cage ouest) */
  score: [number, number] = [0, 0];
  private lastKicker = '';
  private pausedUntil = 0;
  private resting = false;
  private resetScore = false;

  constructor(private readonly now: () => number) {}

  static center(): BallState {
    return { x: PITCH.cx, y: BALL_RADIUS, z: PITCH.cz, vx: 0, vy: 0, vz: 0 };
  }

  get moving(): boolean {
    return !this.resting;
  }

  /** Frappe : le joueur doit être tout près du ballon. Renvoie `false` si elle est refusée. */
  kick(name: string, pos: { x: number; y: number; z: number }, dx: number, dz: number, p: number) {
    if (this.now() < this.pausedUntil) return false;
    const b = this.ball;
    if (Math.hypot(pos.x - b.x, pos.z - b.z) > KICK_RANGE || Math.abs(pos.y - b.y) > 3)
      return false;
    const len = Math.hypot(dx, dz) || 1;
    const power = Math.min(1, Math.max(0, p));
    const speed = 4 + (KICK_SPEED - 4) * power;
    b.vx = (dx / len) * speed;
    b.vz = (dz / len) * speed;
    b.vy = Math.max(b.vy, 1.2 + 4.3 * power);
    this.lastKicker = name;
    this.resting = false;
    return true;
  }

  step(dt: number): FootStep {
    const now = this.now();
    if (this.pausedUntil) {
      if (now < this.pausedUntil) return { moved: false };
      this.pausedUntil = 0;
      this.ball = Football.center();
      if (this.resetScore) {
        this.score = [0, 0];
        this.resetScore = false;
      }
      this.resting = true;
      return { moved: true };
    }
    if (this.resting) return { moved: false };
    const b = this.ball;
    const prevX = b.x;
    b.vy -= GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.y < BALL_RADIUS) {
      b.y = BALL_RADIUS;
      b.vy = Math.abs(b.vy) > 2 ? -b.vy * 0.55 : 0;
      const f = Math.exp(-1.1 * dt);
      b.vx *= f;
      b.vz *= f;
    }

    // but : le ballon franchit la ligne de but entre les poteaux, sous la barre
    for (const side of ['w', 'e'] as const) {
      const lineX = PITCH.cx + (side === 'w' ? -HALF_W : HALF_W);
      const crossed = side === 'w' ? prevX >= lineX && b.x < lineX : prevX <= lineX && b.x > lineX;
      if (crossed && Math.abs(b.z - PITCH.cz) < PITCH.goalHalf && b.y < PITCH.goalHeight) {
        // cage ouest : point pour les Rouges, cage est : point pour les Bleus
        const team = side === 'w' ? 1 : 0;
        this.score[team]!++;
        this.pausedUntil = now + GOAL_PAUSE_MS;
        b.vx *= 0.2;
        b.vz *= 0.2;
        const step: FootStep = { moved: true, goal: side, by: this.lastKicker };
        if (this.score[team]! >= FOOT_WIN) {
          step.win = team === 0 ? 'w' : 'e';
          this.resetScore = true;
        }
        return step;
      }
    }

    // murs invisibles : rebond amorti
    const minX = PITCH.cx - WALL_X,
      maxX = PITCH.cx + WALL_X;
    const minZ = PITCH.cz - WALL_Z,
      maxZ = PITCH.cz + WALL_Z;
    if (b.x < minX || b.x > maxX) {
      b.x = Math.min(maxX, Math.max(minX, b.x));
      b.vx = -b.vx * 0.6;
    }
    if (b.z < minZ || b.z > maxZ) {
      b.z = Math.min(maxZ, Math.max(minZ, b.z));
      b.vz = -b.vz * 0.6;
    }
    if (b.y <= BALL_RADIUS && b.vy === 0 && Math.hypot(b.vx, b.vz) < 0.08) {
      b.vx = b.vz = 0;
      this.resting = true;
    }
    return { moved: true };
  }
}

// =====================================================================================================
// course entre joueurs
// =====================================================================================================

interface Racer {
  id: number;
  name: string;
  hash: string;
  slot: number;
  /** prochain point de contrôle à franchir */
  next: number;
  progress: number;
  time?: number;
  out?: boolean;
  prize?: number;
}

export type RaceEvent = 'start' | 'go' | 'cancelled' | 'finished' | 'closed';

export interface RaceJoiner {
  id: number;
  name: string;
  hash: string;
  pos?: { x: number; z: number };
}

/**
 * Course entre joueurs sur le circuit : inscriptions à la tour de contrôle, grille, compte à rebours,
 * progression suivie par points de contrôle (à partir des positions envoyées par les voitures), classement
 * et récompenses du podium.
 */
export class Races {
  phase: RacePhase | null = null;
  private racers: Racer[] = [];
  private phaseEnd = 0;
  private startedAt = 0;
  private startCount = 0;

  constructor(private readonly now: () => number) {}

  isRacer(id: number): boolean {
    return this.racers.some((r) => r.id === id && !r.out);
  }

  racerIds(): number[] {
    return this.racers.filter((r) => !r.out).map((r) => r.id);
  }

  join(p: RaceJoiner): 'far' | 'busy' | 'full' | undefined {
    if (this.phase !== null && this.phase !== 'lobby') return 'busy';
    if (this.racers.some((r) => r.id === p.id)) return undefined;
    if (!p.pos || Math.hypot(p.pos.x - RACE_DESK.x, p.pos.z - RACE_DESK.z) > RACE_DESK.radius + 4)
      return 'far';
    if (this.racers.length >= RACE_MAX_RACERS) return 'full';
    if (this.phase === null) {
      this.phase = 'lobby';
      this.phaseEnd = this.now() + RACE_LOBBY_MS;
    }
    const used = new Set(this.racers.map((r) => r.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    this.racers.push({
      id: p.id,
      name: p.name,
      hash: p.hash,
      slot,
      next: (RACE_FINISH_CP + 1) % RACE_CHECKPOINTS.length,
      progress: 0,
    });
    return undefined;
  }

  /** Le joueur abandonne (ou quitte le village). Renvoie `true` s'il participait. */
  leave(id: number): boolean {
    const r = this.racers.find((x) => x.id === id);
    if (!r) return false;
    if (this.phase === 'lobby') this.racers = this.racers.filter((x) => x !== r);
    else if (r.time === undefined) r.out = true;
    if (this.phase === 'lobby' && this.racers.length === 0) this.phase = null;
    return true;
  }

  /** Position d'une voiture : valide le prochain point de contrôle. Renvoie `true` si la progression a changé. */
  move(id: number, x: number, z: number, inCar: boolean): boolean {
    if (this.phase !== 'racing' || !inCar) return false;
    const r = this.racers.find((q) => q.id === id);
    if (!r || r.out || r.time !== undefined) return false;
    const [cx, cz] = RACE_CHECKPOINTS[r.next]!;
    if (Math.hypot(x - cx, z - cz) > RACE_CP_RADIUS) return false;
    r.progress++;
    r.next = (r.next + 1) % RACE_CHECKPOINTS.length;
    if (r.progress >= RACE_TOTAL_CP) r.time = this.now() - this.startedAt;
    return true;
  }

  /** À appeler régulièrement : passe d'une phase à l'autre. */
  update(): RaceEvent | undefined {
    if (this.phase === null) return undefined;
    const now = this.now();
    switch (this.phase) {
      case 'lobby':
        if (now < this.phaseEnd) return undefined;
        if (this.racers.length < RACE_MIN_RACERS) {
          this.reset();
          return 'cancelled';
        }
        this.phase = 'countdown';
        this.phaseEnd = now + RACE_COUNTDOWN_MS;
        this.startCount = this.racers.length;
        return 'start';
      case 'countdown':
        if (now < this.phaseEnd) return undefined;
        this.phase = 'racing';
        this.startedAt = now;
        this.phaseEnd = now + RACE_TIMEOUT_MS;
        return 'go';
      case 'racing': {
        const active = this.racers.filter((r) => !r.out);
        const finished = active.filter((r) => r.time !== undefined);
        if (finished.length === 1 && this.phaseEnd > now + RACE_GRACE_MS)
          this.phaseEnd = now + RACE_GRACE_MS; // le vainqueur est arrivé : une minute pour les autres
        if (active.length > 0 && finished.length < active.length && now < this.phaseEnd)
          return undefined;
        this.phase = 'done';
        this.phaseEnd = now + 10_000;
        // podium (seulement si la course a vraiment opposé plusieurs pilotes)
        if (this.startCount >= RACE_MIN_RACERS)
          this.ranked()
            .filter((r) => r.time !== undefined)
            .slice(0, RACE_PRIZES.length)
            .forEach((r, i) => (r.prize = RACE_PRIZES[i]));
        return 'finished';
      }
      case 'done':
        if (now < this.phaseEnd) return undefined;
        this.reset();
        return 'closed';
    }
  }

  /** Gagnants à récompenser (après l'événement `finished`). */
  prizes(): { id: number; hash: string; name: string; prize: number }[] {
    return this.ranked()
      .filter((r) => r.prize)
      .map((r) => ({ id: r.id, hash: r.hash, name: r.name, prize: r.prize! }));
  }

  private ranked(): Racer[] {
    return [...this.racers].sort((a, b) => {
      if (a.time !== undefined || b.time !== undefined)
        return (a.time ?? Infinity) - (b.time ?? Infinity);
      if (!!a.out !== !!b.out) return a.out ? 1 : -1;
      return b.progress - a.progress;
    });
  }

  view(): RaceView | null {
    if (this.phase === null) return null;
    return {
      phase: this.phase,
      left: Math.max(0, this.phaseEnd - this.now()),
      laps: RACE_LAPS,
      racers: this.ranked().map((r) => ({
        id: r.id,
        name: r.name,
        slot: r.slot,
        lap: Math.min(RACE_LAPS, Math.floor(r.progress / RACE_CHECKPOINTS.length) + 1),
        progress: r.progress,
        ...(r.time !== undefined ? { time: r.time } : {}),
        ...(r.out ? { out: true } : {}),
        ...(r.prize ? { prize: r.prize } : {}),
      })),
    };
  }

  private reset() {
    this.phase = null;
    this.racers = [];
    this.startCount = 0;
  }
}
