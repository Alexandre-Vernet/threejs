import * as T from 'three';
import { RIDE_BOARD_DIST, RIDE_SEAT_OFFSETS, type ClientMessage, type RideError, type RideView } from '@rivecourt/shared';
import { isTyping } from '../core/input';
import type { MenuRow } from '../ui/online';
import type { Ctx } from './context';
import type { Player } from './player';
import type { RemotePlayers } from './remote-players';

const RIDE_TEXT: Record<RideError, string> = {
  unknown: 'Cette voiture n’est plus là.',
  far: '📍 Approchez-vous de la voiture pour y monter.',
  full: '🚗 La voiture est pleine.',
  self: 'C’est votre voiture : prenez le volant !',
  busy: '⏳ Impossible pour le moment (vous conduisez, courez ou avez déjà des passagers).',
  ejected: '🚪 Le conducteur vous a fait descendre.',
  'driver-left': '🚪 Le conducteur a quitté le village : vous descendez.',
};

/**
 * Voiture partagée : monter dans la voiture d'un autre joueur (touche E près d'elle), suivre ses trajets comme
 * passager (regard libre), en descendre ; le conducteur voit ses passagers et peut les faire descendre (touche X).
 */
export class RideSystem {
  private view: RideView | null = null;
  private selfId = 0;
  /** place du passager : suit la voiture du conducteur */
  private seat = new T.Object3D();
  private carTarget = new T.Vector3(1e6, 0, 1e6);
  private targetId = 0;
  private targetName = '';
  private lastRiders = new Set<number>();

  constructor(
    private ctx: Ctx,
    private player: Player,
    private deps: {
      send: (m: ClientMessage) => void;
      online: () => boolean;
      remote: RemotePlayers;
      menu: (build: () => { title: string; hint?: string; rows: MenuRow[] }) => void;
    },
  ) {
    // monter : la voiture d'un autre joueur la plus proche
    ctx.interactables.push({
      pos: this.carTarget,
      radius: RIDE_BOARD_DIST - 1,
      label: () =>
        this.deps.online() && !this.riding && !player.inCar && this.targetId
          ? `Monter dans la voiture de ${this.targetName}`
          : null,
      action: () => deps.send({ t: 'ride', op: 'board', id: this.targetId }),
    });
    // descendre : l'interaction suit la place du passager
    ctx.interactables.push({
      pos: this.seat.position,
      radius: 3,
      label: () => (this.riding ? `Descendre de la voiture de ${this.view!.driver}` : null),
      action: () => deps.send({ t: 'ride', op: 'leave' }),
    });
    ctx.updaters.push(() => this.update());
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyX' || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.driving) {
        e.preventDefault();
        this.openPassengers();
      }
    });
  }

  /** vrai si je suis passager d'une voiture */
  get riding(): boolean {
    return !!this.view && this.view.car !== this.selfId;
  }

  /** vrai si j'ai des passagers */
  get driving(): boolean {
    return !!this.view && this.view.car === this.selfId && this.view.riders.length > 0;
  }

  onWelcome(selfId: number) {
    this.selfId = selfId;
    this.setView(null);
  }

  onLeave() {
    this.setView(null);
  }

  onState(view: RideView | null, event?: RideError) {
    if (event) this.ctx.hud.toast(RIDE_TEXT[event], 3000);
    this.setView(view);
  }

  private setView(view: RideView | null) {
    const was = this.riding;
    this.view = view;
    const hud = this.ctx.hud;
    if (this.riding && !was) {
      this.placeSeat();
      // caméra à la 3e personne autour de la voiture du conducteur (à l'intérieur, on ne verrait que l'habitacle)
      const driverId = view!.car;
      this.player.ride(this.seat, new T.Vector3(0, -0.35, 0), () => this.deps.remote.carPose(driverId)?.h ?? 0);
      hud.toast(`🚗 Vous êtes passager de ${view!.driver} · souris : tourner autour · E pour descendre`, 3500);
    } else if (!this.riding && was) this.player.ride(null);
    // conducteur : annonce des passagers qui montent
    const riders = new Set(view && view.car === this.selfId ? view.riders.map((r) => r.id) : []);
    for (const r of view?.riders ?? [])
      if (view!.car === this.selfId && !this.lastRiders.has(r.id))
        hud.toast(`🚗 ${r.name} est à bord · X : gérer les passagers`, 3000);
    this.lastRiders = riders;
  }

  /** Place du passager, d'après la position de la voiture du conducteur (et le cap). */
  private placeSeat() {
    const v = this.view;
    if (!v) return;
    const pose = this.deps.remote.carPose(v.car);
    if (!pose) return;
    const me = v.riders.find((r) => r.id === this.selfId);
    const off = RIDE_SEAT_OFFSETS[me?.seat ?? 0]!;
    // avant = (sin h, cos h) ; droite = (−cos h, sin h)
    const fx = Math.sin(pose.h), fz = Math.cos(pose.h);
    const rx = -Math.cos(pose.h), rz = Math.sin(pose.h);
    this.seat.position.set(pose.x + rx * off.x + fx * off.z, 0, pose.z + rz * off.x + fz * off.z);
  }

  private update() {
    if (this.riding) {
      this.placeSeat();
      // le joueur a repris le volant de sa propre voiture : il n'est plus passager
      if (this.player.inCar) this.deps.send({ t: 'ride', op: 'leave' });
      this.carTarget.set(1e6, 0, 1e6);
      return;
    }
    // voiture la plus proche (pour l'invite « Monter »)
    this.targetId = 0;
    this.carTarget.set(1e6, 0, 1e6);
    if (!this.deps.online() || this.player.inCar) return;
    let best = RIDE_BOARD_DIST;
    for (const c of this.deps.remote.cars()) {
      const d = Math.hypot(c.pose.x - this.player.pos.x, c.pose.z - this.player.pos.z);
      if (d < best) {
        best = d;
        this.targetId = c.id;
        this.targetName = c.name;
        this.carTarget.set(c.pose.x, this.player.pos.y, c.pose.z);
      }
    }
  }

  /** État envoyé aux autres joueurs : passager (avatar caché dans la voiture). */
  get state(): 'ride' | null {
    return this.riding ? 'ride' : null;
  }

  private openPassengers() {
    this.deps.menu(() => ({
      title: '🚗 Mes passagers',
      hint: 'Choisissez un passager pour le faire descendre. Échap pour fermer.',
      rows: (this.view?.riders ?? []).map((r) => ({
        label: `🚪 Faire descendre ${r.name}`,
        enabled: true,
        onPick: () => this.deps.send({ t: 'ride', op: 'eject', id: r.id }),
      })),
    }));
  }
}
