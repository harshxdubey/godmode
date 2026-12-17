// Procedural sound for the Destruction Sandbox — 100% original, synthesised live with the Web Audio
// API (oscillators + generated noise). No sound files, no third-party assets.
//
// Mobile rules: the AudioContext is created only inside a user gesture (unlock(), see its iPhone notes). Loops (laser,
// black hole, meltdown) are tracked and stopped by stopAll() on reset; pause suspends the context.

import type { FxEvent } from "@/components/scene/effects/EffectsEngine";

type Loop = { stop: () => void };

/** Regional traffic character for ground-level city sounds. */
export type CityStyle = "horns" | "us" | "eu" | "generic";

/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
function isAppleTouch(): boolean {
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/** A short silent 16-bit mono WAV, generated in memory (no audio files shipped). */
function silentWav(seconds: number): Blob {
  const rate = 8000;
  const n = Math.round(rate * seconds);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  return new Blob([buf], { type: "audio/wav" });
}

export class SandboxAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private loops = new Map<string, Loop>();
  private ambience: Loop | null = null;
  private volume = 0.7;
  private muted = false;
  private paused = false;
  private primed = false;
  private keepAlive: HTMLAudioElement | null = null;

  get ready() {
    return !!this.ctx && this.ctx.state !== "closed";
  }
  get state() {
    return this.ctx?.state ?? "not-started";
  }
  get activeLoops() {
    return [...this.loops.keys()];
  }

  /**
   * Call from a user gesture (touchend / click / keydown — iOS does NOT accept pointerdown).
   * Safe to call repeatedly. Handles three iPhone traps:
   *  1. the ring/silent switch mutes Web Audio unless the page asks for "playback" audio;
   *  2. a sound must actually start inside the first gesture (older iOS);
   *  3. a home-screen web app returning from the background leaves the context "interrupted".
   */
  unlock() {
    if (typeof window === "undefined") return;
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== "playback") {
      try {
        nav.audioSession.type = "playback"; // Safari 16.4+: play even with the silent switch on
      } catch {
        /* unsupported value */
      }
    }
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.applyGain();
      this.noise = this.makeNoise(2);
      this.startAmbience();
    }
    if ((this.ctx.state as string) !== "running" && !this.paused) this.ctx.resume().catch(() => {});
    if (!this.primed) {
      // start one silent sample inside the gesture: this is what actually unlocks output on older iOS
      const src = this.ctx.createBufferSource();
      src.buffer = this.ctx.createBuffer(1, 1, 22050);
      src.connect(this.ctx.destination);
      src.start(0);
      this.primed = true;
    }
    if (!nav.audioSession && !this.keepAlive && isAppleTouch()) this.startKeepAlive();
  }

  /** Back from the background (home-screen app): resume an existing context; never creates one. */
  wake() {
    if (this.ctx && (this.ctx.state as string) !== "running" && !this.paused) this.ctx.resume().catch(() => {});
  }

  /**
   * iOS before 16.4 has no audioSession API. A looping, silent HTML <audio> element switches the page
   * to the "playback" category, so Web Audio is heard even with the silent switch on.
   */
  private startKeepAlive() {
    try {
      const el = document.createElement("audio");
      el.setAttribute("playsinline", "");
      el.loop = true;
      el.src = URL.createObjectURL(silentWav(0.5));
      void el.play().catch(() => {});
      this.keepAlive = el;
    } catch {
      /* best effort */
    }
  }

  setVolume(v: number, muted: boolean) {
    this.volume = v;
    this.muted = muted;
    this.applyGain();
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (!this.ctx) return;
    if (p) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }

  /** Stop every effect loop (reset). Ambience keeps playing. */
  stopAll() {
    for (const l of this.loops.values()) l.stop();
    this.loops.clear();
  }

  dispose() {
    this.stopAll();
    this.ambience?.stop();
    this.keepAlive?.pause();
    this.keepAlive = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  ui(kind: "select" | "deny" | "toggle") {
    const c = this.ctx;
    if (!c || !this.master) return;
    const t = c.currentTime;
    if (kind === "deny") this.tone("square", 200, 150, t, 0.12, 0.05);
    else if (kind === "toggle") this.tone("sine", 520, 520, t, 0.06, 0.06);
    else {
      this.tone("sine", 660, 990, t, 0.07, 0.07);
      this.tone("triangle", 1320, 1320, t + 0.03, 0.06, 0.03);
    }
  }

  cue(e: FxEvent) {
    const c = this.ctx;
    if (!c || !this.master) return;
    const t = c.currentTime;
    switch (e) {
      case "launch":
        this.noiseSweep(t, 1.25, 250, 1600, 0.22, "bandpass", 1.2);
        break;
      case "impact":
        this.boom(t, 1, 1.4);
        break;
      case "impact_small":
        this.boom(t, 0.35, 0.7, 1.8);
        break;
      case "steam":
        this.noiseSweep(t, 1.1, 2600, 4000, 0.12, "highpass", 0.6);
        break;
      case "laser_start":
        this.startLoop("laser", () => this.laserLoop());
        break;
      case "laser_stop":
        this.stopLoop("laser");
        break;
      case "laser_overheat":
        this.stopLoop("laser");
        this.tone("sawtooth", 900, 160, t, 0.5, 0.06);
        break;
      case "freeze":
        for (let i = 0; i < 6; i++) this.tone("sine", 1800 + Math.random() * 1600, 1700 + Math.random() * 1400, t + i * 0.07, 0.5, 0.035);
        this.noiseSweep(t, 1.6, 5000, 2500, 0.08, "highpass", 0.4);
        break;
      case "blackhole_start":
        this.startLoop("blackhole", () => this.blackHoleLoop());
        break;
      case "blackhole_end":
        this.stopLoop("blackhole");
        this.noiseSweep(t, 0.6, 1800, 120, 0.25, "lowpass", 1);
        break;
      case "meltdown_start":
        this.startLoop("meltdown", () => this.meltdownLoop());
        break;
      case "meltdown_end":
        this.stopLoop("meltdown");
        break;
      case "destruction_start":
        this.stopAll();
        this.tone("sawtooth", 28, 90, t, 2.6, 0.16, 400);
        this.noiseSweep(t, 2.6, 80, 900, 0.3, "lowpass", 0.8, true);
        break;
      case "destruction_climax":
        this.boom(t, 2.2, 3.5);
        this.boom(t + 0.12, 1.4, 4.5, 0.6);
        break;
    }
  }

  // ---------------- building blocks ----------------

  private cityUntil = 0;
  private newsAt = -1e9;
  /** How many havoc / news cues actually played (dev checks). */
  played = { havoc: 0, fireTrucks: 0, news: 0 };

  /**
   * Cinematic environmental sound after a strike on a built-up place (all synthesised; no voices, speech or
   * human sounds of any kind): collapsing-structure rumble and falling debris, the region's street traffic
   * (dense car horns / US sirens / European hi-lo), fire-brigade trucks with air horns, car alarms.
   * `amount` 0–1 scales with how much was hit.
   */
  city(style: CityStyle, amount: number) {
    const c = this.ctx;
    if (!c || !this.master || this.paused) return;
    const a = Math.max(0.2, Math.min(1, amount));
    const t = c.currentTime + 0.05;
    const fresh = t > this.cityUntil;
    if (fresh) {
      this.noiseSweep(t, 3.4, 140, 45, 0.11 * a, "lowpass", 0.7, true); // structures settling: deep rumble
      for (let k = 0; k < 7; k++) {
        // falling debris and glass: short bright noise bursts scattered over two seconds
        this.noiseSweep(t + 0.15 + Math.random() * 2, 0.08 + Math.random() * 0.12, 3200, 1800, 0.025 * a, "highpass", 0.7);
      }
      this.cityUntil = t + 3;
    }
    const horns = style === "horns" ? (fresh ? 8 : 3) : fresh ? 3 : 1;
    for (let i = 0; i < horns; i++) {
      const at = t + 0.2 + Math.random() * 2.4;
      const f = 360 + Math.random() * 160;
      const len = Math.random() < 0.5 ? 0.12 : 0.25 + Math.random() * 0.5;
      const beeps = Math.random() < 0.4 ? 2 + Math.floor(Math.random() * 2) : 1;
      for (let b = 0; b < beeps; b++) {
        const tb = at + b * (len + 0.08);
        this.tone("square", f, f, tb, len, 0.028 * a, 1700);
        this.tone("square", f * 1.26, f * 1.26, tb, len, 0.022 * a, 1700); // dual-note car horn
      }
    }
    if (!fresh) return;
    this.played.havoc++;
    this.played.fireTrucks++;
    this.fireTruck(t + 0.5 + Math.random() * 0.6, a);
    if (style === "us") this.siren(t + 0.2, "wail", a * 0.8);
    else this.siren(t + 0.3, "hilo", a * (style === "horns" ? 0.6 : 0.8));
    if (amount > 0.3) this.carAlarm(t + 0.3 + Math.random(), a * 0.7);
  }

  /** Fire brigade: a slow mechanical siren that winds up and down, plus deep air-horn blasts. */
  private fireTruck(t: number, a: number) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(880, t + 1.6);
    o.frequency.exponentialRampToValueAtTime(520, t + 2.8);
    o.frequency.exponentialRampToValueAtTime(900, t + 4.2);
    o.frequency.exponentialRampToValueAtTime(300, t + 5.5);
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 1500;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035 * a, t + 0.8);
    g.gain.linearRampToValueAtTime(0.03 * a, t + 4.5);
    g.gain.linearRampToValueAtTime(0, t + 5.5);
    o.connect(f).connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 5.6);
    for (const [dt, len] of [[1.2, 0.45], [1.75, 0.45], [2.3, 0.9]]) {
      this.tone("sawtooth", 155, 150, t + dt, len, 0.04 * a, 900); // air horn chord
      this.tone("sawtooth", 196, 190, t + dt, len, 0.03 * a, 900);
      this.tone("sawtooth", 233, 228, t + dt, len, 0.025 * a, 900);
    }
  }

  /** A car alarm whooping up and down. */
  private carAlarm(t: number, a: number) {
    for (let k = 0; k < 6; k++) this.tone("square", 900, 1700, t + k * 0.36, 0.3, 0.016 * a, 2400);
    for (let k = 0; k < 8; k++) this.tone("square", 1300, 1300, t + 2.2 + k * 0.16, 0.08, 0.016 * a, 2400);
  }

  /**
   * "Breaking news" sting for a major disaster (no speech): a riser, brass-like chord stabs over a timpani roll,
   * then a teletype ticker. Plays at most every 25 s.
   */
  news() {
    const c = this.ctx;
    if (!c || !this.master || this.paused) return;
    const t = c.currentTime + 0.4;
    if (t - this.newsAt < 25) return;
    this.newsAt = t;
    this.played.news++;
    this.noiseSweep(t, 0.9, 300, 4000, 0.05, "bandpass", 1.5, true); // whoosh riser
    const stab = (at: number, notes: number[], len: number, peak: number) => {
      for (const n of notes) {
        this.tone("sawtooth", n, n, at, len, peak, 2600);
        this.tone("sawtooth", n * 1.004, n * 1.004, at, len, peak * 0.7, 2600); // slight detune = brass section
      }
    };
    stab(t + 0.9, [196, 247, 294, 392], 0.22, 0.03); // G
    stab(t + 1.15, [196, 247, 294, 392], 0.22, 0.03);
    stab(t + 1.45, [220, 277, 330, 440], 0.3, 0.032); // A
    stab(t + 1.9, [233, 294, 349, 466], 1.4, 0.034); // B♭ held — the "headline" chord
    for (let k = 0; k < 10; k++) this.tone("sine", 90, 60, t + 0.9 + k * 0.1, 0.18, 0.05 * (0.5 + k / 20), 400); // timpani roll
    this.boom(t + 1.9, 0.6, 1.2, 1.4);
    for (let k = 0; k < 22; k++) {
      const at = t + 3.1 + k * 0.085 + (k % 4 === 3 ? 0.06 : 0); // teletype ticker
      this.noiseSweep(at, 0.03, 3000, 3200, 0.03, "bandpass", 3);
    }
  }

  private siren(t: number, kind: "wail" | "hilo", a: number) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = kind === "wail" ? "sawtooth" : "square";
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 1800;
    const g = c.createGain();
    const dur = 2.6;
    if (kind === "wail") {
      o.frequency.setValueAtTime(620, t);
      o.frequency.linearRampToValueAtTime(1350, t + 1.1);
      o.frequency.linearRampToValueAtTime(700, t + 2.2);
      o.frequency.linearRampToValueAtTime(1100, t + dur);
    } else {
      for (let k = 0; k < 5; k++) o.frequency.setValueAtTime(k % 2 ? 622 : 466, t + k * 0.52);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.03 * a, t + 0.3);
    g.gain.linearRampToValueAtTime(0.03 * a, t + dur - 0.6);
    g.gain.linearRampToValueAtTime(0, t + dur); // fades as if passing into the distance
    o.connect(f).connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private applyGain() {
    if (!this.master || !this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * 0.9, this.ctx.currentTime, 0.05);
  }

  private makeNoise(seconds: number) {
    const c = this.ctx!;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private noiseSource(loop = false) {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    s.loop = loop;
    return s;
  }

  private env(g: GainNode, t: number, peak: number, attack: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  private tone(type: OscillatorType, f0: number, f1: number, t: number, dur: number, peak: number, lowpass?: number) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    this.env(g, t, peak, Math.min(0.02, dur * 0.2), dur);
    let node: AudioNode = o;
    if (lowpass) {
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = lowpass;
      o.connect(f);
      node = f;
    }
    node.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseSweep(t: number, dur: number, f0: number, f1: number, peak: number, type: BiquadFilterType, q: number, swell = false) {
    const c = this.ctx!;
    const s = this.noiseSource(true);
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    if (swell) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + dur);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
    } else this.env(g, t, peak, dur * 0.35, dur);
    s.connect(f).connect(g).connect(this.master!);
    s.start(t);
    s.stop(t + dur + 0.2);
  }

  /** Explosion: pitch-dropping sub thump + rumbling filtered noise. */
  private boom(t: number, size: number, dur: number, pitch = 1) {
    this.tone("sine", 110 * pitch, 32 * pitch, t, Math.min(dur, 0.9 * size + 0.3), 0.55 * Math.min(1, size));
    this.noiseSweep(t, dur, 1400 * pitch, 90, 0.5 * Math.min(1.2, size), "lowpass", 0.7);
  }

  private startLoop(name: string, make: () => Loop) {
    this.stopLoop(name);
    this.loops.set(name, make());
  }

  private stopLoop(name: string) {
    this.loops.get(name)?.stop();
    this.loops.delete(name);
  }

  /** Generic sustained sound: sources → filter → gain, with fade in/out. */
  private sustain(build: (out: AudioNode) => AudioScheduledSourceNode[], level: number, fadeIn = 0.08): Loop {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(level, c.currentTime + fadeIn);
    g.connect(this.master!);
    const sources = build(g);
    sources.forEach((s) => s.start());
    return {
      stop: () => {
        const now = c.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0.0001, now, 0.06);
        sources.forEach((s) => {
          try {
            s.stop(now + 0.4);
          } catch {
            /* already stopped */
          }
        });
      },
    };
  }

  private laserLoop(): Loop {
    const c = this.ctx!;
    return this.sustain((out) => {
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1400;
      f.Q.value = 1.5;
      const trem = c.createGain();
      trem.gain.value = 0.7;
      f.connect(trem).connect(out);
      const a = c.createOscillator();
      a.type = "sawtooth";
      a.frequency.value = 220;
      const b = c.createOscillator();
      b.type = "square";
      b.frequency.value = 331;
      const lfo = c.createOscillator();
      lfo.frequency.value = 28;
      const lfoGain = c.createGain();
      lfoGain.gain.value = 0.3;
      lfo.connect(lfoGain).connect(trem.gain);
      const hum = c.createOscillator();
      hum.type = "sine";
      hum.frequency.value = 880;
      a.connect(f);
      b.connect(f);
      hum.connect(f);
      return [a, b, lfo, hum];
    }, 0.12);
  }

  private blackHoleLoop(): Loop {
    const c = this.ctx!;
    return this.sustain((out) => {
      const a = c.createOscillator();
      a.frequency.value = 38;
      const b = c.createOscillator();
      b.frequency.value = 41.5; // slow beating
      const n = this.noiseSource(true);
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 260;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.35;
      const lg = c.createGain();
      lg.gain.value = 180;
      lfo.connect(lg).connect(f.frequency);
      const ng = c.createGain();
      ng.gain.value = 0.6;
      n.connect(f).connect(ng).connect(out);
      a.connect(out);
      b.connect(out);
      return [a, b, n, lfo];
    }, 0.35, 0.8);
  }

  private meltdownLoop(): Loop {
    const c = this.ctx!;
    return this.sustain((out) => {
      const n = this.noiseSource(true);
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 340;
      n.connect(f).connect(out);
      const crackle = this.noiseSource(true);
      const hp = c.createBiquadFilter();
      hp.type = "bandpass";
      hp.frequency.value = 2400;
      hp.Q.value = 3;
      const cg = c.createGain();
      cg.gain.value = 0;
      const lfo = c.createOscillator();
      lfo.type = "square";
      lfo.frequency.value = 7.3;
      const lg = c.createGain();
      lg.gain.value = 0.35;
      lfo.connect(lg).connect(cg.gain);
      crackle.connect(hp).connect(cg).connect(out);
      const growl = c.createOscillator();
      growl.type = "sawtooth";
      growl.frequency.value = 46;
      const gg = c.createGain();
      gg.gain.value = 0.15;
      growl.connect(gg).connect(out);
      return [n, crackle, lfo, growl];
    }, 0.4, 1.2);
  }

  /** Quiet deep-space bed: two detuned low tones and breathing filtered noise. */
  private startAmbience() {
    const c = this.ctx!;
    this.ambience = this.sustain((out) => {
      const a = c.createOscillator();
      a.frequency.value = 55;
      const b = c.createOscillator();
      b.frequency.value = 82.7;
      const ag = c.createGain();
      ag.gain.value = 0.35;
      a.connect(ag).connect(out);
      b.connect(ag);
      const n = this.noiseSource(true);
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 500;
      f.Q.value = 0.8;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.07;
      const lg = c.createGain();
      lg.gain.value = 260;
      lfo.connect(lg).connect(f.frequency);
      const ng = c.createGain();
      ng.gain.value = 0.25;
      n.connect(f).connect(ng).connect(out);
      return [a, b, n, lfo];
    }, 0.05, 3);
  }
}
