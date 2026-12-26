import * as T from 'three';

/**
 * Sons du village : klaxon (mp3 du projet, enfin utilisé) + effets synthétisés avec WebAudio
 * (aucun fichier supplémentaire). Le volume dépend de la distance à l'écouteur.
 */
export class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private honkBuffer?: AudioBuffer;
  private rainGain?: GainNode;
  private windGain?: GainNode;
  private noiseBuffer?: AudioBuffer;
  listener = new T.Vector3();
  muted = false;

  /** À appeler depuis un geste utilisateur (politique d'autoplay des navigateurs). */
  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as any)['webkitAudioContext'];
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(this.ctx.destination);
    this.noiseBuffer = this.makeNoise(2);
    this.startAmbience();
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
      src.connect(f).connect(g).connect(this.master!);
      src.start();
      return g;
    };
    this.rainGain = mk(3500, 0.4, 'highpass');
    this.windGain = mk(500, 0.7, 'lowpass');
  }

  setRain(level: number) {
    if (this.rainGain && this.ctx) this.rainGain.gain.setTargetAtTime(level * 0.18, this.ctx.currentTime, 0.5);
  }

  setWind(level: number) {
    if (this.windGain && this.ctx) this.windGain.gain.setTargetAtTime(level * 0.12, this.ctx.currentTime, 0.8);
  }

  private vol(pos?: T.Vector3, range = 90) {
    if (!pos) return 1;
    const d = pos.distanceTo(this.listener);
    return Math.pow(Math.max(0, 1 - d / range), 2);
  }

  private tone(
    freq: number, dur: number, type: OscillatorType, gain: number,
    opts: { slideTo?: number; delay?: number; pos?: T.Vector3; attack?: number } = {},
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
    osc.connect(g).connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noise(dur: number, gain: number, freq: number, type: BiquadFilterType = 'lowpass', pos?: T.Vector3, delay = 0) {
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
    src.connect(f).connect(g).connect(this.master!);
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
      src.connect(g).connect(this.master!);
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
