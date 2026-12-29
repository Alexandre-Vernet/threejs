import type { Progress } from '@rivecourt/shared';
import type { Guide } from '../ui/guide';
import type { Ctx } from './context';

/** délai minimal entre deux envois : le serveur n'accepte que quelques sauvegardes par minute */
const MIN_GAP_MS = 2500;

/**
 * Synchronise avec le serveur ce qui n'est pas de l'argent ni des objets : « premiers pas », quêtes en cours,
 * lieux visités. Le serveur garde l'état reçu ; en se connectant (téléphone, PC, autre navigateur), on retrouve donc
 * sa partie là où on l'avait laissée. Tout ne fait que progresser (objectifs cochés, lieux découverts, quêtes de plus en
 * plus avancées jusqu'à leur fin) : à l'accueil, l'état du serveur et l'état local sont donc simplement réunis, et ce
 * qui manque au serveur lui est envoyé. Rien n'est perdu après une coupure ni sur un navigateur vierge.
 */
export class ProgressSync {
  /** envoie la progression ; `false` : la connexion est coupée, rien n'est parti */
  private send: ((p: Progress) => boolean) | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private lastSent = 0;

  constructor(
    private ctx: Ctx,
    private guide: Guide,
  ) {}

  collect(): Progress {
    return {
      guide: this.guide.export(),
      quests: this.ctx.quests?.export() ?? [],
      visited: this.ctx.game.exportVisited(),
    };
  }

  /** Un des trois états vient de changer (le client y est déjà à jour) : envoi différé. */
  changed() {
    this.schedule();
  }

  /** Accueil du serveur : on y ajoute sa progression, puis on lui envoie la nôtre si elle en sait plus. */
  onWelcome(server: Progress | null, send: (p: Progress) => boolean) {
    this.send = send;
    if (server) {
      this.ctx.game.restoreVisited(server.visited);
      this.guide.restore(server.guide);
      this.ctx.quests?.mergeActive(server.quests);
    }
    if (!server || JSON.stringify(this.collect()) !== JSON.stringify(server)) this.flush();
  }

  onLeave() {
    this.send = null;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private schedule() {
    if (!this.send || this.timer) return;
    const wait = Math.max(800, this.lastSent + MIN_GAP_MS - performance.now());
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.flush();
    }, wait);
  }

  private flush() {
    if (!this.send) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.send(this.collect())) this.lastSent = performance.now();
  }
}
