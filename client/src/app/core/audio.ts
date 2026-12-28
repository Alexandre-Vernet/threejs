import * as T from 'three';

/**
 * Sons du village : klaxon (mp3 du projet, enfin utilisé) + effets synthétisés avec WebAudio
 * (aucun fichier supplémentaire). Le volume dépend de la distance à l'écouteur.
 */
const SOUND_KEY = 'rivecourt.sound';

/** Les quatre curseurs du menu son (0 → 1). */
export interface Volumes {
  /** tout le son */
  master: number;
  /** klaxon, pas, animaux, cloches, sirènes… */
  effects: number;
  /** pluie et vent */
  ambience: number;
  /** musique d'ambiance et radio de la voiture */
  music: number;
}

/**
 * Valeurs par défaut. La pluie était trop forte : son niveau de base a été divisé par trois (voir `setRain`), et
 * le curseur « Pluie et vent » démarre à mi-course, pour qu'on puisse la baisser… ou la remonter un peu.
 */
export const DEFAULT_VOLUMES: Readonly<Volumes> = { master: 1, effects: 1, ambience: 0.5, music: 1 };

/** Niveau maximal de la pluie et du vent (curseur « Pluie et vent » à fond) */
const RAIN_MAX = 0.12;
const WIND_MAX = 0.1;
const MASTER_BASE = 0.8;

export class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  /** effets ponctuels, ambiance (pluie, vent), musique et radio : chacun a son curseur */
  private fxBus?: GainNode;
  private ambienceBus?: GainNode;
  private musicBus?: GainNode;
  private radioBus?: GainNode;
  private honkBuffer?: AudioBuffer;
  private rainGain?: GainNode;
  private windGain?: GainNode;
  private noiseBuffer?: AudioBuffer;
  listener = new T.Vector3();
  muted = false;
  /** musique d'ambiance (douce, générée) ; réglage gardé dans le navigateur avec le silence */
  music = true;
  volumes: Volumes = { ...DEFAULT_VOLUMES };
  /** 0 = jour, 1 = nuit : la musique ralentit et descend d'une octave */
  night = 0;
  private musicGain?: GainNode;
  private musicTimer?: ReturnType<typeof setInterval>;
  private musicStep = 0;

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(SOUND_KEY) ?? 'null') as
        | { muted?: boolean; music?: boolean; volumes?: Partial<Volumes> }
        | null;
      if (raw) {
        this.muted = !!raw.muted;
        this.music = raw.music !== false;
        for (const k of Object.keys(DEFAULT_VOLUMES) as (keyof Volumes)[]) {
          const v = raw.volumes?.[k];
          if (typeof v === 'number' && Number.isFinite(v)) this.volumes[k] = Math.min(1, Math.max(0, v));
        }
      }
    } catch {
      /* réglage illisible : valeurs par défaut */
    }
  }

  private save() {
    try {
      localStorage.setItem(SOUND_KEY, JSON.stringify({ muted: this.muted, music: this.music, volumes: this.volumes }));
    } catch {
      /* stockage indisponible (navigation privée) : le réglage vaut pour la session */
    }
  }

  /** Règle un curseur du menu son (0 → 1) et le mémorise. */
  setVolume(key: keyof Volumes, value: number) {
    this.volumes[key] = Math.min(1, Math.max(0, value));
    this.save();
    this.applySettings();
  }

  /** Coupe ou rétablit tout le son. */
  setMuted(muted: boolean) {
    this.muted = muted;
    this.save();
    this.applySettings();
  }

  /** Allume ou éteint la musique d'ambiance (la radio de la voiture se règle avec B). */
  setMusic(on: boolean) {
    this.music = on;
    this.save();
    this.applySettings();
  }

  /** Petit son d'essai d'un curseur du menu son : on entend tout de suite ce que le réglage change. */
  preview(key: keyof Volumes) {
    if (!this.ctx || this.muted) return;
    if (key === 'ambience') this.noise(1.4, RAIN_MAX * 0.7, 3500, 'highpass', undefined, 0, this.ambienceBus);
    else if (key === 'music') [523, 659, 784].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.12, { delay: i * 0.18, attack: 0.03, out: this.musicGain }));
    else this.ding();
  }

  /** Remet tous les curseurs à leur valeur par défaut. */
  resetVolumes() {
    this.volumes = { ...DEFAULT_VOLUMES };
    this.save();
    this.applySettings();
  }

  private applySettings() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const v = this.volumes;
    this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_BASE * v.master, now, 0.05);
    this.fxBus?.gain.setTargetAtTime(v.effects, now, 0.05);
    this.ambienceBus?.gain.setTargetAtTime(v.ambience, now, 0.05);
    this.musicBus?.gain.setTargetAtTime(v.music, now, 0.05);
    const playing = this.music && !this.muted;
    if (playing && !this.musicTimer) this.musicTimer = setInterval(() => this.musicTick(), 500);
    if (!playing && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = undefined;
    }
  }

  /** À appeler depuis un geste utilisateur (politique d'autoplay des navigateurs). */
  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = MASTER_BASE;
    this.master.connect(this.ctx.destination);
    const bus = (out: GainNode, gain = 1) => {
      const g = this.ctx!.createGain();
      g.gain.value = gain;
      g.connect(out);
      return g;
    };
    this.fxBus = bus(this.master);
    this.ambienceBus = bus(this.master);
    this.musicBus = bus(this.master);
    this.radioBus = bus(this.musicBus);
    this.musicGain = bus(this.musicBus, 0.55);
    this.noiseBuffer = this.makeNoise(2);
    this.startAmbience();
    this.applySettings();
    try {
      const res = await fetch('audio/tut-tut.mp3');
      this.honkBuffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      /* le klaxon reste muet si le fichier est introuvable */
    }
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private startAmbience() {
    const ctx = this.ctx!;
    const mk = (freq: number, q: number, type: BiquadFilterType) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer!;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.ambienceBus!);
      src.start();
      return g;
    };
    this.rainGain = mk(3500, 0.4, 'highpass');
    this.windGain = mk(500, 0.7, 'lowpass');
  }

  /** Pluie : `level` (0 → 1) est l'intensité de la météo ; le volume final dépend du curseur « Pluie et vent ». */
  setRain(level: number) {
    if (this.rainGain && this.ctx) this.rainGain.gain.setTargetAtTime(level * RAIN_MAX, this.ctx.currentTime, 0.5);
  }

  setWind(level: number) {
    if (this.windGain && this.ctx) this.windGain.gain.setTargetAtTime(level * WIND_MAX, this.ctx.currentTime, 0.8);
  }

  private vol(pos?: T.Vector3, range = 90) {
    if (!pos) return 1;
    const d = pos.distanceTo(this.listener);
    return Math.pow(Math.max(0, 1 - d / range), 2);
  }

  private tone(
    freq: number, dur: number, type: OscillatorType, gain: number,
    opts: { slideTo?: number; delay?: number; pos?: T.Vector3; attack?: number; out?: GainNode } = {},
  ) {
    if (!this.ctx || this.muted) return;
    const v = this.vol(opts.pos) * gain;
    if (v < 0.002) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (opts.attack ?? 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(opts.out ?? this.fxBus!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noise(dur: number, gain: number, freq: number, type: BiquadFilterType = 'lowpass', pos?: T.Vector3, delay = 0, out?: GainNode) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const v = this.vol(pos, 160) * gain;
    if (v < 0.002) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(v, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(out ?? this.fxBus!);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  honk(pos?: T.Vector3) {
    if (!this.ctx || this.muted) return;
    const v = this.vol(pos, 120);
    if (v < 0.01) return;
    if (this.honkBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.honkBuffer;
      const g = this.ctx.createGain();
      g.gain.value = v;
      src.connect(g).connect(this.fxBus!);
      src.start();
    } else {
      this.tone(420, 0.25, 'square', 0.15 * v);
      this.tone(520, 0.25, 'square', 0.15 * v, { delay: 0.3 });
    }
  }

  ding() {
    this.tone(988, 0.12, 'triangle', 0.25);
    this.tone(1319, 0.4, 'triangle', 0.25, { delay: 0.09 });
  }

  bell(pos?: T.Vector3) {
    [0, 0.9, 1.8].forEach((d) => {
      this.tone(220, 1.6, 'sine', 0.5, { delay: d, pos, attack: 0.005 });
      this.tone(440, 1.2, 'sine', 0.25, { delay: d, pos, attack: 0.005 });
      this.tone(661, 0.8, 'sine', 0.12, { delay: d, pos, attack: 0.005 });
    });
  }

  splash(pos?: T.Vector3) {
    this.noise(0.5, 0.35, 1800, 'lowpass', pos);
    this.tone(500, 0.15, 'sine', 0.12, { slideTo: 180, pos });
  }

  quack(pos?: T.Vector3) {
    this.tone(520, 0.14, 'sawtooth', 0.15, { slideTo: 330, pos });
    this.tone(480, 0.12, 'sawtooth', 0.12, { slideTo: 300, delay: 0.16, pos });
  }

  moo(pos?: T.Vector3) {
    this.tone(110, 1.1, 'sawtooth', 0.22, { slideTo: 80, pos, attack: 0.15 });
    this.tone(220, 1.0, 'triangle', 0.1, { slideTo: 150, pos, attack: 0.15 });
  }

  baa(pos?: T.Vector3) {
    this.tone(320, 0.7, 'sawtooth', 0.14, { slideTo: 260, pos, attack: 0.05 });
    this.tone(330, 0.7, 'square', 0.04, { slideTo: 250, pos, attack: 0.05 });
  }

  cluck(pos?: T.Vector3) {
    for (let i = 0; i < 3; i++) this.tone(700 + i * 90, 0.07, 'square', 0.07, { slideTo: 500, delay: i * 0.1, pos });
  }

  chirp(pos?: T.Vector3) {
    const base = 2200 + Math.random() * 1400;
    for (let i = 0; i < 3; i++) this.tone(base, 0.08, 'sine', 0.06, { slideTo: base * 1.4, delay: i * 0.11, pos });
  }

  boom(pos?: T.Vector3) {
    this.noise(1.2, 0.6, 400, 'lowpass', pos);
    this.tone(90, 0.6, 'sine', 0.4, { slideTo: 30, pos });
  }

  crackle(pos?: T.Vector3) {
    for (let i = 0; i < 12; i++) this.noise(0.05, 0.12, 5000, 'highpass', pos, 0.1 + i * 0.05 + Math.random() * 0.05);
  }

  pop() {
    this.tone(300, 0.08, 'sine', 0.25, { slideTo: 600 });
  }

  voice(pitch = 1) {
    // petit « blabla » façon Animal Crossing
    const n = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      this.tone((220 + Math.random() * 160) * pitch, 0.07, 'triangle', 0.1, { delay: i * 0.08 });
    }
  }

  /** petite mélodie (fréquences en Hz) */
  melody(notes: number[], step = 0.25, pos?: T.Vector3) {
    notes.forEach((f, i) => {
      this.tone(f, step * 1.6, 'triangle', 0.18, { delay: i * step, pos });
      this.tone(f * 2, step, 'sine', 0.05, { delay: i * step, pos });
    });
  }

  hoot(pos?: T.Vector3) {
    this.tone(380, 0.35, 'sine', 0.18, { slideTo: 330, pos, attack: 0.05 });
    this.tone(340, 0.6, 'sine', 0.18, { slideTo: 290, delay: 0.5, pos, attack: 0.05 });
  }

  /** sirène deux tons (pompiers) */
  siren(pos?: T.Vector3, seconds = 4) {
    for (let i = 0; i < seconds * 1.6; i++) this.tone(i % 2 ? 960 : 720, 0.6, 'sawtooth', 0.12, { delay: i * 0.62, pos });
  }

  /** cloche de passage à niveau */
  crossingBell(pos?: T.Vector3) {
    this.tone(1350, 0.35, 'sine', 0.3, { pos, attack: 0.003 });
  }

  trainHorn(pos?: T.Vector3) {
    this.tone(196, 1.6, 'sawtooth', 0.22, { pos, attack: 0.08 });
    this.tone(247, 1.6, 'sawtooth', 0.2, { pos, attack: 0.08 });
  }

  /** orgue : accords tenus, timbre en dents de scie */
  organ(notes: number[], step = 0.5, pos?: T.Vector3) {
    notes.forEach((f, i) => {
      this.tone(f, step * 2.2, 'sawtooth', 0.09, { delay: i * step, pos, attack: 0.05 });
      this.tone(f / 2, step * 2.2, 'square', 0.07, { delay: i * step, pos, attack: 0.05 });
      this.tone(f * 1.5, step * 2, 'triangle', 0.05, { delay: i * step, pos, attack: 0.05 });
    });
  }

  /**
   * Musique d'ambiance générée : nappes sur une suite d'accords (do, la mineur, fa, sol) et quelques notes de
   * pentatonique semées au hasard. Elle se tait quand la radio de la voiture joue.
   */
  private musicTick() {
    if (!this.ctx || this.muted || this.radioStation || this.ctx.state !== 'running') return;
    const i = this.musicStep++;
    const out = this.musicGain;
    const octave = this.night > 0.5 ? 0.5 : 1;
    const chords = [
      [262, 330, 392],
      [220, 262, 330],
      [175, 220, 262],
      [196, 247, 294],
    ];
    if (i % 16 === 0) {
      const chord = chords[(i / 16) % chords.length]!;
      for (const f of chord) this.tone(f * octave, 8.5, 'sine', 0.035, { attack: 2.5, out });
      this.tone(chord[0]! * octave * 0.5, 8.5, 'triangle', 0.03, { attack: 2, out });
    }
    // la nuit, moins de notes : le village dort
    if (Math.random() < (this.night > 0.5 ? 0.12 : 0.3)) {
      const scale = [523, 587, 659, 784, 880, 1047];
      const f = scale[Math.floor(Math.random() * scale.length)]! * octave;
      this.tone(f, 1.6, 'triangle', 0.045, { attack: 0.04, out });
      this.tone(f * 2, 0.8, 'sine', 0.012, { attack: 0.02, out });
    }
  }

  beep(freq: number, dur = 0.2) {
    this.tone(freq, dur, 'square', 0.12);
  }

  private radioTimer?: ReturnType<typeof setInterval>;
  private radioStep = 0;
  radioStation = 0;
  static readonly STATIONS = ['Radio éteinte', '🎷 Jazz FM', '🪩 Disco 78', '🎻 Radio Classique'];

  /** Radio de voiture synthétique : 0 = éteinte, 1 = jazz, 2 = disco, 3 = classique. */
  setRadio(station: number) {
    this.radioStation = station;
    clearInterval(this.radioTimer);
    this.radioStep = 0;
    if (!station || !this.ctx) return;
    const jazz = [262, 330, 392, 466, 440, 392, 330, 294];
    const bass = [65, 65, 87, 98];
    const classic = [392, 494, 587, 784, 587, 494, 392, 330, 349, 440, 523, 698, 523, 440, 349, 294];
    const beat = station === 2 ? 0.23 : station === 1 ? 0.3 : 0.26;
    // la radio suit le curseur « Musique et radio », pas celui des effets
    const out = this.radioBus;
    const tone = (f: number, d: number, type: OscillatorType, g: number, o: { slideTo?: number } = {}) => this.tone(f, d, type, g, { ...o, out });
    const hiss = (d: number, g: number, f: number) => this.noise(d, g, f, 'highpass', undefined, 0, out);
    this.radioTimer = setInterval(() => {
      const i = this.radioStep++;
      if (station === 1) {
        tone(jazz[i % 8] * (Math.floor(i / 8) % 2 ? 1.25 : 1), 0.28, 'triangle', 0.1);
        if (i % 2 === 0) tone(bass[(i / 2) % 4 | 0] * 2, 0.5, 'sine', 0.16);
        if (i % 4 === 3) hiss(0.06, 0.05, 6000);
      } else if (station === 2) {
        if (i % 2 === 0) tone(110, 0.18, 'sine', 0.28, { slideTo: 45 });
        tone(bass[(i >> 2) % 4] * 2 * (i % 2 ? 2 : 1), 0.2, 'sawtooth', 0.07);
        if (i % 4 === 2) hiss(0.08, 0.08, 7000);
        if (i % 8 === 0) tone(523 * (1 + ((i >> 3) % 3) * 0.25), 0.6, 'square', 0.05);
      } else {
        tone(classic[i % 16], 0.35, 'sine', 0.1);
        tone(classic[i % 16] / 2, 0.6, 'triangle', 0.06);
      }
    }, beat * 1000);
  }

  thud() {
    this.tone(120, 0.15, 'sine', 0.3, { slideTo: 50 });
  }

  whoosh() {
    this.noise(0.25, 0.15, 1500, 'bandpass');
  }

  engine(pos: T.Vector3, speedRatio: number) {
    // utilisé pour le feedback de conduite
    this.tone(55 + speedRatio * 70, 0.12, 'sawtooth', 0.03, { pos });
  }
}
