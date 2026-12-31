import * as T from 'three';
import { clamp, rand } from '../core/rng';
import { CAR_MODELS } from '../core/assets';
import { Circuit, fmtTime } from './circuit';
import { Ctx } from './context';
import { CarModel, makeCar } from './vehicle';

const LAPS = 5;
const STORE = 'village.circuit.v1';
/** Records fictifs, en vitesse moyenne (m/s) : calculés avec la longueur réelle de la piste. */
const SEED_SPEEDS: [string, number][] = [['Pilote Fantôme', 33], ['Léa « Turbo »', 30], ['Gaston', 26.5], ['Mamie Odette', 19]];
const AI_NAMES = ['Foudre', 'Soleil', 'Aurore', 'Mistral', 'Tempête'];

interface Racer {
  name: string;
  isPlayer: boolean;
  model?: CarModel;
  s: number; // progression (m) depuis la ligne ; négative sur la grille
  v: number;
  lateral: number;
  targetLat: number;
  cap: number;
  finished: number | null; // temps d'arrivée
  slot: number;
}

type State = 'idle' | 'countdown' | 'racing' | 'finished';

/**
 * Logique de course et de chrono : grille de départ, compte à rebours à 5 feux, 5 adversaires IA qui suivent
 * la piste, comptage des tours, classement, meilleurs temps (stockés dans le navigateur).
 */
export class Race {
  state: State = 'idle';
  mode: 'race' | 'trial' = 'race';
  /** vrai pendant une course entre joueurs : la course solo n'est pas proposée */
  blocked: () => boolean = () => false;
  private racers: Racer[] = [];
  private player!: Racer;
  private lapStart = 0;
  private clock = 0;
  private timer = 0;
  private pIdx = -1;
  private lastLap = 0;
  private bestLap = Infinity;
  private lap = 0;
  private maxLap = 0;
  private records: { name: string; t: number }[] = [];
  /** classement commun (en ligne) ; `null` en solo : le classement du navigateur */
  private shared: { name: string; t: number }[] | null = null;
  private seed: { name: string; t: number }[];
  private lightMats: T.MeshStandardMaterial[];

  constructor(private ctx: Ctx, private circuit: Circuit) {
    this.lightMats = circuit.lights.map((l) => l.material as T.MeshStandardMaterial);
    this.seed = SEED_SPEEDS.map(([name, v]) => ({ name, t: circuit.track.length / v }));
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      this.records = saved?.records ?? [];
      this.bestLap = saved?.best ?? Infinity;
    } catch {
      this.records = [];
    }
    this.refreshBoard();
    ctx.updaters.push((dt, t) => this.update(dt, t));
    // en ligne : classement commun à tout le village (le serveur le garde et le diffuse)
    ctx.game.on('laps:shared', (records) => {
      this.shared = records as { name: string; t: number }[];
      this.refreshBoard();
    });

    const place = circuit.track.atStart(0);
    const startPos = new T.Vector3(place.x, 0, place.z);
    ctx.interactables.push({
      pos: circuit.towerPos.clone(), radius: 9,
      label: () => (!this.blocked() && (this.state === 'idle' || this.state === 'finished') ? 'Lancer une course (5 tours, 5 adversaires)' : null),
      action: () => this.start('race'),
    });
    ctx.interactables.push({
      pos: startPos.clone().add(new T.Vector3(0, 0, 6)), radius: 11,
      label: () => (!this.blocked() && (this.state === 'idle' || this.state === 'finished') ? 'Contre-la-montre (tours illimités)' : null),
      action: () => this.start('trial'),
    });
    ctx.interactables.push({
      pos: circuit.towerPos.clone().add(new T.Vector3(3, 0, 0)), radius: 9,
      label: () => 'Consulter les meilleurs temps',
      action: () => {
        const rows = this.leaderboard();
        ctx.hud.say('Tour de contrôle', rows.slice(0, 5).map((r, i) => `${i + 1}. ${r.name} ${fmtTime(r.t)}`).join('  ·  '), 7000);
        ctx.game.visit('tower', '📋', 'La tour de contrôle');
      },
    });
  }

  private leaderboard() {
    if (this.shared) return [...this.seed, ...this.shared].sort((a, b) => a.t - b.t);
    return [...this.seed, ...this.records].sort((a, b) => a.t - b.t);
  }

  private refreshBoard() {
    this.circuit.drawBoard(this.leaderboard());
  }

  private save() {
    localStorage.setItem(STORE, JSON.stringify({ records: this.records.slice(-30), best: this.bestLap }));
  }

  private cleanup() {
    for (const r of this.racers) if (r.model) this.ctx.scene.remove(r.model.holder);
    this.racers = [];
  }

  start(mode: 'race' | 'trial') {
    const { ctx, circuit } = this;
    const car = ctx.player.car;
    if (!car || this.blocked()) return;
    this.cleanup();
    this.mode = mode;
    const track = circuit.track;
    // le joueur est mis au volant, sur la grille
    if (!ctx.player.inCar) ctx.player.enterCar();
    const slotsAhead = mode === 'race' ? 3 : 0;
    const playerSlot = slotsAhead;
    const slotPos = (k: number) => ({ s: -(7 + k * 7.5), lat: k % 2 ? 2.6 : -2.6 });
    this.player = { name: 'Vous', isPlayer: true, s: slotPos(playerSlot).s, v: 0, lateral: slotPos(playerSlot).lat, targetLat: 0, cap: 0, finished: null, slot: playerSlot };
    this.racers = [this.player];
    const sp = track.atStart(this.player.s, this.player.lateral);
    car.place(sp.x, sp.z, sp.h);
    car.frozen = true;
    if (mode === 'race') {
      const models = [CAR_MODELS[0], CAR_MODELS[1], CAR_MODELS[4], CAR_MODELS[2], CAR_MODELS[0]];
      let slot = 0;
      for (let k = 0; k < 5; k++) {
        if (slot === playerSlot) slot++;
        const model = makeCar(ctx, rand, models[k]);
        ctx.scene.add(model.holder);
        const pos = slotPos(slot);
        this.racers.push({
          name: AI_NAMES[k], isPlayer: false, model, s: pos.s, v: 0, lateral: pos.lat, targetLat: pos.lat, cap: rand.range(0.8, 0.94), finished: null, slot,
        });
        slot++;
      }
      this.updateAI(0);
    }
    this.pIdx = sp.i;
    this.lap = 0;
    this.maxLap = 0;
    this.lastLap = 0;
    this.state = 'countdown';
    this.timer = 0;
    this.clock = 0;
    ctx.hud.hideHelp();
    ctx.hud.toast(mode === 'race' ? '🏁 Course : 5 tours — bonne chance !' : '⏱️ Contre-la-montre : battez le record !', 2500);
    ctx.game.visit('circuit', '🏁', 'Le circuit');
  }

  private abort(msg: string) {
    this.finishCleanup();
    this.ctx.hud.toast(msg, 2500);
  }

  private finishCleanup() {
    this.state = 'idle';
    this.cleanup();
    const car = this.ctx.player.car;
    if (car) car.frozen = false;
    this.ctx.hud.setRace(null);
    this.ctx.hud.setCountdown(null);
    this.setLights(0, false);
  }

  private setLights(on: number, green: boolean) {
    this.lightMats.forEach((m, i) => {
      const lit = i < on;
      m.emissive.set(green ? 0x20ff40 : 0xff1010);
      m.emissiveIntensity = lit ? 3 : 0;
    });
  }

  private rank(): Racer[] {
    return [...this.racers].sort((a, b) => (b.finished !== null ? 1e6 - b.finished : b.s) - (a.finished !== null ? 1e6 - a.finished : a.s));
  }

  private updateAI(dt: number) {
    const track = this.circuit.track;
    const player = this.player;
    const racing = this.state === 'racing' || this.state === 'finished';
    for (const r of this.racers) {
      if (r.isPlayer || !r.model) continue;
      if (racing) {
        // allure cible : limite de courbe un peu avant la position, bridée par un facteur propre au pilote
        let vt = Infinity;
        for (let k = 0; k <= 4; k++) vt = Math.min(vt, track.vlimAt(r.s + this.sOffset() + k * 9 + r.v * 0.4));
        let cap = r.cap;
        const gap = r.s - player.s;
        if (gap > 70) cap *= 0.9; // le leader se calme un peu
        else if (gap < -40) cap *= 1.07; // le retardataire se motive
        vt = Math.min(vt * cap, 31 * cap);
        // ralentit derrière une voiture plus lente dans le même couloir
        for (const o of this.racers) {
          if (o === r) continue;
          const ahead = o.s - r.s;
          if (ahead > 0 && ahead < 9 && Math.abs(o.lateral - r.lateral) < 2.4) {
            vt = Math.min(vt, Math.max(o.v * 0.97, 6));
            r.targetLat = o.lateral > 0 ? -3 : 3; // tente un dépassement
          }
        }
        if (r.finished !== null) vt = 12;
        r.v += clamp(vt - r.v, -14 * dt, (r.v < 8 ? 9 : 6) * dt);
        r.s += r.v * dt;
        r.lateral += clamp(r.targetLat - r.lateral, -1.6 * dt, 1.6 * dt);
        if (Math.abs(r.targetLat - r.lateral) < 0.05 && rand.chance(dt * 0.15)) r.targetLat = rand.range(-3, 3);
        if (r.finished === null && r.s >= LAPS * track.length) r.finished = this.clock;
        if (r.finished !== null && r.s > LAPS * track.length + 400) r.v = 0;
      }
      const p = track.atStart(r.s, r.lateral);
      r.model.holder.position.set(p.x, 0, p.z);
      r.model.holder.rotation.y = p.h + Math.PI;
      r.model.setLights(this.ctx.env.night, false);
    }
  }

  private sOffset() {
    return this.circuit.track.startIdx * this.circuit.track.ds;
  }

  private update(dt: number, t: number) {
    const { ctx, circuit } = this;
    const track = circuit.track;
    const car = ctx.player.car;
    // surface : hors piste → ralenti
    if (car) {
      const inZone = car.pos.x > 112 && car.pos.x < 236 && car.pos.z < -40 && car.pos.z > -232;
      if (ctx.player.inCar && inZone) {
        const near = track.nearest(car.pos.x, car.pos.z);
        car.offTrack = near.dist > track.width / 2 + 1.3;
      } else car.offTrack = false;
    }
    circuit.animateCrowd(t, this.state === 'racing' || this.state === 'countdown');

    if (this.state === 'idle') return;
    if (!ctx.player.inCar || !car) {
      this.abort('Course abandonnée');
      return;
    }

    if (this.state === 'countdown') {
      this.timer += dt;
      const lit = Math.min(5, Math.floor(this.timer / 0.8) + 1);
      this.setLights(lit, false);
      if (this.timer < 3.2) {
        ctx.hud.setCountdown(String(Math.max(1, Math.ceil(3.2 - this.timer))), '#ff5252');
        if (Math.floor(this.timer / 0.8) !== Math.floor((this.timer - dt) / 0.8)) ctx.sfx.beep(520, 0.18);
      } else {
        this.setLights(5, true);
        ctx.hud.setCountdown('GO !', '#4cff6a');
        ctx.sfx.beep(1040, 0.5);
        this.state = 'racing';
        this.timer = 0;
        this.clock = 0;
        this.lapStart = 0;
        car.frozen = false;
      }
      this.updateAI(dt);
      return;
    }

    this.clock += dt;
    this.timer += dt;
    if (this.timer > 1.2 && this.state === 'racing') {
      ctx.hud.setCountdown(null);
      if (this.timer > 3) this.setLights(0, false);
    }

    // progression du joueur : recherche locale pour éviter les raccourcis
    const near = track.nearest(car.pos.x, car.pos.z, this.pIdx, 28);
    let di = near.i - this.pIdx;
    if (di > track.n / 2) di -= track.n;
    if (di < -track.n / 2) di += track.n;
    if (near.dist < 40) {
      this.pIdx = near.i;
      this.player.s += di * track.ds;
    }
    const prevLap = this.lap;
    this.lap = Math.floor(this.player.s / track.length);
    if (prevLap < 0 && this.lap >= 0) this.lapStart = this.clock; // franchissement de la ligne : le 1er tour commence
    this.updateAI(dt);

    if (this.state === 'racing' && this.lap > this.maxLap && this.lap > prevLap) {
      this.maxLap = this.lap;
      const lapTime = this.clock - this.lapStart;
      this.lapStart = this.clock;
      this.lastLap = lapTime;
      const best = lapTime < this.bestLap;
      if (best) this.bestLap = lapTime;
      this.records.push({ name: 'Vous', t: lapTime });
      ctx.game.emit('lap', lapTime);
      this.save();
      this.refreshBoard();
      ctx.hud.toast(`${best ? '⭐ Meilleur tour ! ' : '⏱️ '}Tour ${this.lap} : ${fmtTime(lapTime)}`, 3000);
      ctx.sfx.ding();
      if (this.mode === 'race' && this.lap >= LAPS) this.finishRace();
    }

    // panneau d'information
    const order = this.rank();
    const pos = order.indexOf(this.player) + 1;
    const lines = [
      this.mode === 'race' ? `Position  ${pos}/${this.racers.length}` : 'Contre-la-montre',
      `Tour      ${Math.max(1, this.mode === 'race' ? Math.min(this.lap + 1, LAPS) : this.lap + 1)}${this.mode === 'race' ? '/' + LAPS : ''}`,
      `Temps     ${fmtTime(this.clock - this.lapStart)}`,
      `Dernier   ${this.lastLap ? fmtTime(this.lastLap) : '—'}`,
      `Record    ${isFinite(this.bestLap) ? fmtTime(this.bestLap) : '—'}`,
    ];
    if (car.offTrack) lines.push('⚠ Hors piste !');
    ctx.hud.setRace(lines.join('\n'));
  }

  private finishRace() {
    const { ctx } = this;
    this.state = 'finished';
    const order = this.rank();
    const pos = order.indexOf(this.player) + 1;
    this.player.finished = this.clock;
    const medals = ['🥇', '🥈', '🥉'];
    const reward = pos === 1 ? 5 : pos === 2 ? 3 : pos === 3 ? 2 : 0;
    const table = order.map((r, i) => `${i + 1}. ${r.name}`).join('  ·  ');
    ctx.hud.setCountdown(pos <= 3 ? `${medals[pos - 1]} P${pos}` : `P${pos}`, pos === 1 ? '#ffd23f' : '#ffffff');
    ctx.hud.say('Classement', `${table}${reward ? `  —  +${reward} 🪙` : ''}`, 9000);
    if (reward) ctx.game.giveCoins(reward, 'race:result');
    if (pos <= 3) {
      const l = this.circuit.track.atStart(0);
      ctx.effects.fireworkShow(new T.Vector3(l.x, 0, l.z - 10), 10);
      ctx.sfx.melody([523, 659, 784, 1047, 1319], 0.14);
    }
    if (pos === 1) ctx.game.visit('champion', '🏆', 'Vainqueur du Grand Prix');
    // fin de séance : la voiture roule encore un peu, puis on rend la main
    setTimeout(() => {
      if (this.state === 'finished') this.finishCleanup();
    }, 9000);
  }
}
