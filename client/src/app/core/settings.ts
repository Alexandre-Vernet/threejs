/**
 * Réglages du joueur (menu pause → Réglages), gardés dans le navigateur (`rivecourt.settings`). Le son a ses propres
 * réglages (`Sfx`, menu du son).
 */
export interface GameSettings {
  /** sensibilité de la souris / du regard au doigt (1 = normale) */
  sensitivity: number;
  /** regard vertical inversé (avion) */
  invertY: boolean;
  /** minimap affichée */
  minimap: boolean;
  /** économie d'énergie : résolution plafonnée (moins de chauffe, batterie qui dure plus) */
  eco: boolean;
}

const KEY = 'rivecourt.settings';
const DEFAULTS: GameSettings = { sensitivity: 1, invertY: false, minimap: true, eco: false };

class SettingsStore {
  private value: GameSettings = { ...DEFAULTS };
  private listeners: ((s: GameSettings) => void)[] = [];

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<GameSettings> | null;
      if (raw && typeof raw === 'object') {
        if (typeof raw.sensitivity === 'number' && raw.sensitivity >= 0.25 && raw.sensitivity <= 3) this.value.sensitivity = raw.sensitivity;
        if (typeof raw.invertY === 'boolean') this.value.invertY = raw.invertY;
        if (typeof raw.minimap === 'boolean') this.value.minimap = raw.minimap;
        if (typeof raw.eco === 'boolean') this.value.eco = raw.eco;
      }
    } catch {
      /* réglages illisibles : valeurs par défaut */
    }
  }

  get(): Readonly<GameSettings> {
    return this.value;
  }

  set(patch: Partial<GameSettings>) {
    this.value = { ...this.value, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.value));
    } catch {
      /* stockage indisponible : le réglage vaut pour la partie en cours */
    }
    for (const fn of this.listeners) fn(this.value);
  }

  reset() {
    this.set({ ...DEFAULTS });
  }

  /** Appelé tout de suite, puis à chaque changement. */
  watch(fn: (s: GameSettings) => void) {
    this.listeners.push(fn);
    fn(this.value);
  }
}

export const Settings = new SettingsStore();
