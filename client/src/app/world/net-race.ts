import * as T from 'three';
import {
  RACE_CHECKPOINTS,
  RACE_FINISH_CP,
  RACE_MAX_RACERS,
  type ClientMessage,
  type RaceStateMessage,
  type RaceView,
} from '@rivecourt/shared';
import { Circuit, fmtTime } from './circuit';
import type { Ctx } from './context';
import type { Player } from './player';
import type { Race } from './race';

const EVENT_TEXT: Partial<Record<NonNullable<RaceStateMessage['event']>, string>> = {
  far: '📍 Les inscriptions se font à la tour de contrôle du circuit.',
  full: `🏁 La grille est complète (${RACE_MAX_RACERS} pilotes).`,
  busy: '⏳ Une course est déjà en cours : attendez la suivante.',
};

/**
 * Course entre joueurs sur le circuit : le serveur gère les inscriptions, le départ, la progression (points de
 * contrôle) et le podium ; ici, on place sa voiture sur la grille, on affiche les feux, le classement en direct et
 * une balise sur le prochain point de contrôle.
 */
export class NetRace {
  private view: RaceView | null = null;
  private selfId = 0;
  /** fin de la phase en cours (horloge locale) */
  private phaseEnd = 0;
  private goAt = 0;
  private placed = false;
  private lastBeep = -1;
  private beacon: T.Mesh;
  private lightMats: T.MeshStandardMaterial[];

  constructor(
    private ctx: Ctx,
    private player: Player,
    private circuit: Circuit,
    private solo: Race,
    private deps: { send: (m: ClientMessage) => void; online: () => boolean },
  ) {
    this.lightMats = circuit.lights.map((l) => l.material as T.MeshStandardMaterial);
    // la course solo n'est pas proposée pendant une course entre joueurs (et inversement)
    solo.blocked = () => this.isRacer;
    ctx.interactables.push({
      pos: circuit.towerPos.clone().add(new T.Vector3(-3, 0, 2)),
      radius: 10,
      label: () => this.label(),
      action: () => this.act(),
    });
    // balise du prochain point de contrôle (grande colonne lumineuse)
    this.beacon = new T.Mesh(
      new T.CylinderGeometry(2.2, 2.2, 26, 20, 1, true),
      new T.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.28, depthWrite: false, side: T.DoubleSide }),
    );
    this.beacon.userData['dynamic'] = true;
    this.beacon.visible = false;
    ctx.scene.add(this.beacon);
    ctx.updaters.push((dt) => this.update(dt));
  }

  private get me() {
    return this.view?.racers.find((r) => r.id === this.selfId && !r.out);
  }

  /** vrai si je suis inscrit à la course en cours */
  get isRacer() {
    return !!this.me;
  }

  private label(): string | null {
    if (!this.deps.online() || this.solo.state !== 'idle') return null;
    const v = this.view;
    if (!v) return 'Course entre joueurs (3 tours) : ouvrir les inscriptions';
    const n = v.racers.length;
    if (v.phase === 'lobby') {
      const left = Math.max(0, Math.ceil((this.phaseEnd - performance.now()) / 1000));
      return this.isRacer ? `Se désinscrire (${n} pilote${n > 1 ? 's' : ''}, départ dans ${left} s)` : `S'inscrire à la course (${n}/${RACE_MAX_RACERS}, départ dans ${left} s)`;
    }
    if (this.isRacer && (v.phase === 'countdown' || v.phase === 'racing') && this.me?.time === undefined) return 'Abandonner la course';
    return null;
  }

  private act() {
    const v = this.view;
    if (this.isRacer) return this.deps.send({ t: 'race', op: 'leave' });
    if (!v || v.phase === 'lobby') {
      if (this.player.isRiding) return this.ctx.hud.toast('🚗 Descendez de la voiture où vous êtes passager.', 2500);
      this.deps.send({ t: 'race', op: 'join' });
    }
  }

  onWelcome(selfId: number) {
    this.selfId = selfId;
    this.setView(null);
  }

  onLeave() {
    this.setView(null);
  }

  onMessage(m: RaceStateMessage) {
    const hud = this.ctx.hud;
    const text = m.event ? EVENT_TEXT[m.event] : undefined;
    if (text) hud.toast(text, 3000);
    const wasRacer = this.isRacer;
    this.setView(m.state);
    if (m.event === 'start' && this.isRacer) hud.banner('🏁 Course entre joueurs', 'Rejoignez la grille : départ dans 5 secondes !', 3000);
    if (m.event === 'finished' && (wasRacer || this.view?.racers.some((r) => r.id === this.selfId))) this.showResults();
  }

  private setView(view: RaceView | null) {
    const before = this.view?.phase;
    this.view = view;
    const now = performance.now();
    if (view) this.phaseEnd = now + view.left;
    if (view?.phase === 'racing' && before !== 'racing') this.goAt = now;
    if (!view || !this.isRacer) {
      if (this.placed) this.release();
      return;
    }
    // départ : la voiture est placée sur la grille, freinée jusqu'au feu vert
    if (view.phase === 'countdown' && !this.placed) this.toGrid();
    if (view.phase === 'racing' && this.player.car) this.player.car.frozen = false;
  }

  private toGrid() {
    const car = this.player.car;
    if (!car) return;
    const slot = this.me?.slot ?? 0;
    const p = this.circuit.track.atStart(-(7 + slot * 7.5), slot % 2 ? 2.6 : -2.6);
    if (!this.player.inCar) this.player.enterCar();
    car.place(p.x, p.z, p.h);
    car.speed = 0;
    car.frozen = true;
    this.placed = true;
    this.lastBeep = -1;
    this.ctx.hud.hideHelp();
    this.ctx.game.visit('circuit', '🏁', 'Le circuit');
  }

  /** Fin de course (ou abandon) : on rend la main. */
  private release() {
    this.placed = false;
    if (this.player.car) this.player.car.frozen = false;
    this.ctx.hud.setRace(null);
    this.ctx.hud.setCountdown(null);
    this.setLights(0, false);
    this.beacon.visible = false;
  }

  private setLights(on: number, green: boolean) {
    this.lightMats.forEach((m, i) => {
      m.emissive.set(green ? 0x20ff40 : 0xff1010);
      m.emissiveIntensity = i < on ? 3 : 0;
    });
  }

  private showResults() {
    const v = this.view;
    if (!v) return;
    const medals = ['🥇', '🥈', '🥉'];
    const arrived = v.racers.filter((r) => r.time !== undefined);
    const table = arrived.map((r, i) => `${medals[i] ?? `${i + 1}.`} ${r.name} ${fmtTime(r.time! / 1000)}${r.prize ? ` (+${r.prize} 🪙)` : ''}`).join('  ·  ');
    this.ctx.hud.say('Classement de la course', table || 'Personne n’a franchi la ligne.', 9000);
    const rank = arrived.findIndex((r) => r.id === this.selfId);
    if (rank >= 0) {
      this.ctx.hud.setCountdown(rank < 3 ? `${medals[rank]} P${rank + 1}` : `P${rank + 1}`, rank === 0 ? '#ffd23f' : '#ffffff');
      if (rank < 3) {
        const l = this.circuit.track.atStart(0);
        this.ctx.effects.fireworkShow(new T.Vector3(l.x, 0, l.z - 10), 10);
        this.ctx.sfx.melody([523, 659, 784, 1047, 1319], 0.14);
      }
      if (rank === 0) this.ctx.game.visit('champion', '🏆', 'Vainqueur du Grand Prix');
      setTimeout(() => this.ctx.hud.setCountdown(null), 5000);
    }
  }

  private update(dt: number) {
    void dt;
    const v = this.view;
    const me = this.me;
    if (!v || !me) return;
    const hud = this.ctx.hud;
    const now = performance.now();
    if (v.phase === 'countdown') {
      const left = (this.phaseEnd - now) / 1000;
      const lit = Math.min(5, Math.max(1, 5 - Math.floor(left)));
      this.setLights(lit, false);
      const n = Math.max(1, Math.ceil(left));
      hud.setCountdown(String(n), '#ff5252');
      if (n !== this.lastBeep) {
        this.lastBeep = n;
        this.ctx.sfx.beep(520, 0.18);
      }
      return;
    }
    if (v.phase !== 'racing') return;
    const since = (now - this.goAt) / 1000;
    if (since < 1.2) {
      this.setLights(5, true);
      hud.setCountdown('GO !', '#4cff6a');
      if (this.lastBeep !== 0) {
        this.lastBeep = 0;
        this.ctx.sfx.beep(1040, 0.5);
      }
    } else if (me.time === undefined) {
      hud.setCountdown(null);
      if (since > 3) this.setLights(0, false);
    }
    // balise sur le prochain point de contrôle
    const n = RACE_CHECKPOINTS.length;
    const [bx, bz] = RACE_CHECKPOINTS[(RACE_FINISH_CP + 1 + me.progress) % n]!;
    this.beacon.position.set(bx, 13, bz);
    this.beacon.visible = me.time === undefined;
    const pos = v.racers.indexOf(me) + 1;
    const lines = [
      `Position  ${pos}/${v.racers.filter((r) => !r.out).length}`,
      `Tour      ${me.lap}/${v.laps}`,
      `Contrôle  ${(me.progress % n) + 1}/${n}`,
      `Temps     ${fmtTime(me.time !== undefined ? me.time / 1000 : since)}`,
    ];
    if (me.time !== undefined) lines.push('🏁 Arrivé ! Attente des autres pilotes…');
    else if (!this.player.inCar) lines.push('⚠ Remontez en voiture !');
    else if (this.player.car?.offTrack) lines.push('⚠ Hors piste !');
    hud.setRace(lines.join('\n'));
  }
}
