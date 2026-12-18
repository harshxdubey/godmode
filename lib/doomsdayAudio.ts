"use client";

// Doomsday Protocol sound: original, fully procedural (Web Audio API). No recordings, no samples,
// no licensed music. A dark drone score that tightens as the worlds close in, dimensional lightning,
// countdown ticks, and cues for pulses, gravity, the field, fragments, collision and the seal.
// Respects the player's mute/volume settings. Created on a user gesture (browser autoplay rules).

type Ctx = AudioContext;

export class DoomsdayAudio {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private drone: { oscs: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode; lfo: OscillatorNode } | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.7;
  private muted = false;
  private tension = 0;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    // gentle limiter so stacked cues never clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (seed / 0x7fffffff) * 2 - 1;
    }
  }

  setVolume(v: number, muted: boolean) {
    this.volume = v;
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : v, this.ctx.currentTime, 0.05);
  }

  setPaused(p: boolean) {
    if (!this.ctx) return;
    if (p) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /** The score: two detuned low voices and a fifth, through a slowly breathing filter. */
  startDrone() {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out || this.drone) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.22, ctx.currentTime, 2.5);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 220;
    filter.Q.value = 4;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain).connect(filter.frequency);
    const oscs = [43.65, 43.9, 65.4, 87.3].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i < 2 ? "sawtooth" : "triangle";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i < 2 ? 0.5 : 0.25;
      o.connect(g).connect(filter);
      o.start();
      return o;
    });
    lfo.start();
    filter.connect(gain).connect(out);
    this.drone = { oscs, filter, gain, lfo };
  }

  /** 0 calm … 1 about to collide: the filter opens and the voices sharpen. */
  setTension(t: number) {
    const ctx = this.ctx;
    if (!ctx || !this.drone) return;
    const k = Math.max(0, Math.min(1, t));
    if (Math.abs(k - this.tension) < 0.01) return;
    this.tension = k;
    this.drone.filter.frequency.setTargetAtTime(220 + 900 * k * k, ctx.currentTime, 0.6);
    this.drone.oscs[1].detune.setTargetAtTime(12 + 40 * k, ctx.currentTime, 0.6);
    this.drone.gain.gain.setTargetAtTime(0.22 + 0.12 * k, ctx.currentTime, 0.6);
  }

  stopDrone(fade = 1.5) {
    const ctx = this.ctx, d = this.drone;
    if (!ctx || !d) return;
    this.drone = null;
    d.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    const at = ctx.currentTime + fade + 0.5;
    d.oscs.forEach((o) => o.stop(at));
    d.lfo.stop(at);
  }

  private noiseBurst(dur: number, type: BiquadFilterType, freq: number, q: number, level: number, attack = 0.005) {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, (t * 7.31) % 1.5);
    src.stop(t + dur + 0.05);
  }

  private tone(freq: number, dur: number, level: number, type: OscillatorType = "sine", toFreq?: number, delay = 0) {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  lightning(amount = 1) {
    this.noiseBurst(0.18 + 0.2 * amount, "highpass", 1800, 0.7, 0.18 * amount, 0.002);
    this.noiseBurst(0.9, "lowpass", 160, 0.8, 0.2 * amount, 0.01);
  }
  tick(urgent = false) {
    this.tone(urgent ? 1320 : 880, 0.09, urgent ? 0.16 : 0.09, "sine");
  }
  /** Rising swell under the cinematic reveal. */
  swell(seconds = 6) {
    this.tone(55, seconds, 0.18, "sawtooth", 110);
    this.noiseBurst(seconds, "bandpass", 400, 0.6, 0.08, seconds * 0.8);
  }
  riftOpen() {
    this.tone(220, 2.5, 0.12, "sawtooth", 38);
    this.noiseBurst(2.2, "lowpass", 900, 1.2, 0.22, 0.05);
  }
  pulse() {
    this.tone(660, 0.6, 0.16, "sine", 120);
    this.tone(990, 0.35, 0.06, "triangle", 330);
    this.noiseBurst(0.5, "bandpass", 1200, 2, 0.1);
  }
  gravity() {
    this.tone(90, 1.1, 0.35, "sine", 32);
    this.noiseBurst(0.9, "lowpass", 220, 1, 0.18, 0.02);
  }
  stabilize() {
    [392, 523.3, 784].forEach((f, i) => this.tone(f, 2.2, 0.05, "triangle", undefined, i * 0.06));
  }
  shatter() {
    this.noiseBurst(0.45, "highpass", 3500, 1, 0.2, 0.002);
    this.tone(1760, 0.3, 0.05, "triangle", 880);
  }
  impact() {
    this.tone(70, 1.2, 0.3, "sine", 30);
    this.noiseBurst(1.1, "lowpass", 400, 0.7, 0.25);
  }
  deny() {
    this.tone(180, 0.12, 0.08, "square", 140);
  }
  collision() {
    this.stopDrone(0.4);
    this.tone(48, 5, 0.6, "sine", 22);
    this.noiseBurst(6, "lowpass", 600, 0.5, 0.55, 0.02);
    this.noiseBurst(2.5, "highpass", 1500, 0.5, 0.2, 0.01);
  }
  seal() {
    this.stopDrone(1.2);
    this.noiseBurst(1.4, "bandpass", 800, 1, 0.15, 0.01);
    [261.6, 329.6, 392, 523.3].forEach((f, i) => this.tone(f, 4.5, 0.06, "triangle", undefined, 0.4 + i * 0.12));
  }

  dispose() {
    this.stopDrone(0.1);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close();
  }
}
