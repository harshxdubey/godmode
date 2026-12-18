"use client";

// Doomsday: Reclaim sound: original and fully procedural (Web Audio API). There are no recordings, samples or licensed
// music. It has wind and a low drone on Aether Prime, a pulse that tightens in combat, and cues for the blaster, hits,
// robots, the Warden and liberation. It is created on a user gesture, and repeated cues are throttled so a firefight
// never turns into noise.

export class ReclaimAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private amb: { nodes: AudioScheduledSourceNode[]; wind: BiquadFilterNode; combat: GainNode } | null = null;
  private last = new Map<string, number>();
  private volume = 0.7;
  private muted = false;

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
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.8;
    this.sfx.connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let seed = 4242;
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

  /** Desert wind + a low alien drone. `combat` (0…1) fades in a pulsing tension layer. */
  startAmbience() {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out || !this.noise || this.amb) return;
    const nodes: AudioScheduledSourceNode[] = [];
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const wind = ctx.createBiquadFilter();
    wind.type = "bandpass";
    wind.frequency.value = 380;
    wind.Q.value = 0.7;
    const wg = ctx.createGain();
    wg.gain.value = 0.11;
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 0.09;
    lg.gain.value = 220;
    lfo.connect(lg).connect(wind.frequency);
    src.connect(wind).connect(wg).connect(out);
    src.start();
    lfo.start();
    nodes.push(src, lfo);
    const drone = ctx.createGain();
    drone.gain.value = 0.06;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 300;
    [55, 55.4, 82.4].forEach((f) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.connect(lp);
      o.start();
      nodes.push(o);
    });
    lp.connect(drone).connect(out);
    // combat layer: a throbbing low pulse
    const combat = ctx.createGain();
    combat.gain.value = 0;
    const co = ctx.createOscillator();
    co.type = "square";
    co.frequency.value = 41.2;
    const cf = ctx.createBiquadFilter();
    cf.type = "lowpass";
    cf.frequency.value = 160;
    const trem = ctx.createGain();
    const tl = ctx.createOscillator();
    tl.frequency.value = 2.2;
    const tlg = ctx.createGain();
    tlg.gain.value = 0.5;
    trem.gain.value = 0.5;
    tl.connect(tlg).connect(trem.gain);
    co.connect(cf).connect(trem).connect(combat).connect(out);
    co.start();
    tl.start();
    nodes.push(co, tl);
    this.amb = { nodes, wind, combat };
  }
  setCombat(k: number) {
    if (!this.ctx || !this.amb) return;
    this.amb.combat.gain.setTargetAtTime(0.09 * Math.max(0, Math.min(1, k)), this.ctx.currentTime, 0.8);
  }
  stopAmbience(fade = 1.2) {
    const ctx = this.ctx, a = this.amb;
    if (!ctx || !a) return;
    this.amb = null;
    a.combat.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    const at = ctx.currentTime + fade;
    a.nodes.forEach((n) => n.stop(at));
  }

  private ok(key: string, gapMs: number) {
    const ctx = this.ctx;
    if (!ctx) return false;
    const now = ctx.currentTime * 1000;
    if (now - (this.last.get(key) ?? -1e9) < gapMs) return false;
    this.last.set(key, now);
    return true;
  }
  private burst(dur: number, type: BiquadFilterType, freq: number, q: number, level: number, attack = 0.004) {
    const ctx = this.ctx, out = this.sfx;
    if (!ctx || !out || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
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
    src.start(t, (t * 3.7) % 1.5);
    src.stop(t + dur + 0.05);
  }
  private tone(freq: number, dur: number, level: number, type: OscillatorType = "sine", to?: number, delay = 0) {
    const ctx = this.ctx, out = this.sfx;
    if (!ctx || !out) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  blaster() {
    if (!this.ok("blaster", 45)) return;
    this.tone(1400, 0.11, 0.07, "sawtooth", 320);
    this.burst(0.06, "highpass", 4000, 0.8, 0.05);
  }
  enemyShot(heavy = false) {
    if (!this.ok(heavy ? "eshotH" : "eshot", 70)) return;
    this.tone(heavy ? 300 : 700, heavy ? 0.3 : 0.16, 0.06, "square", heavy ? 90 : 220);
  }
  hit() {
    if (!this.ok("hit", 40)) return;
    this.burst(0.08, "bandpass", 2600, 3, 0.09);
  }
  playerHit(shield: boolean) {
    if (!this.ok("phit", 90)) return;
    if (shield) this.tone(520, 0.18, 0.08, "triangle", 260);
    else { this.burst(0.2, "lowpass", 700, 1, 0.2); this.tone(120, 0.2, 0.12, "sine", 60); }
  }
  shieldBreak() {
    this.tone(880, 0.5, 0.1, "triangle", 110);
    this.burst(0.35, "highpass", 2500, 1, 0.12);
  }
  explosion(big = false) {
    if (!this.ok("boom", 60)) return;
    this.burst(big ? 1.6 : 0.7, "lowpass", big ? 400 : 900, 0.8, big ? 0.45 : 0.25, 0.003);
    this.tone(big ? 60 : 90, big ? 1.2 : 0.5, big ? 0.35 : 0.2, "sine", 30);
  }
  nova() {
    this.tone(180, 0.9, 0.25, "sine", 40);
    this.tone(1200, 0.5, 0.07, "triangle", 300);
    this.burst(0.8, "bandpass", 600, 0.7, 0.18, 0.01);
  }
  dodge() {
    this.burst(0.22, "bandpass", 1400, 1.5, 0.1, 0.02);
  }
  jump() {
    this.burst(0.12, "highpass", 1800, 0.8, 0.04, 0.01);
  }
  land() {
    if (!this.ok("land", 120)) return;
    this.burst(0.18, "lowpass", 300, 1, 0.15);
  }
  overheat() {
    this.tone(220, 0.5, 0.08, "sawtooth", 110);
    this.burst(0.6, "highpass", 3000, 0.7, 0.07, 0.05);
  }
  telegraph(heavy: boolean) {
    if (!this.ok(heavy ? "telH" : "tel", heavy ? 300 : 150)) return;
    this.tone(heavy ? 160 : 480, heavy ? 0.8 : 0.4, heavy ? 0.12 : 0.04, "sawtooth", heavy ? 320 : 900);
  }
  slam() {
    this.burst(1.0, "lowpass", 220, 1, 0.45, 0.004);
    this.tone(48, 0.9, 0.4, "sine", 28);
  }
  conduit(lit: boolean) {
    if (lit) [523, 784].forEach((f, i) => this.tone(f, 0.6, 0.07, "triangle", undefined, i * 0.08));
    else this.tone(330, 0.4, 0.06, "triangle", 160);
  }
  barrierDown() {
    this.tone(880, 1.4, 0.12, "sawtooth", 60);
    this.burst(1.2, "bandpass", 900, 0.8, 0.18, 0.02);
  }
  objective() {
    [659, 880].forEach((f, i) => this.tone(f, 0.5, 0.06, "sine", undefined, i * 0.12));
  }
  dropship() {
    this.burst(4.5, "lowpass", 260, 0.7, 0.25, 1.2);
    this.tone(70, 4, 0.12, "sawtooth", 50);
  }
  liberation() {
    [261.6, 329.6, 392, 523.3, 659.3].forEach((f, i) => this.tone(f, 3.2, 0.06, "triangle", undefined, i * 0.15));
    this.tone(65.4, 3.5, 0.18, "sine");
  }
  defeat() {
    [220, 207.7, 174.6].forEach((f, i) => this.tone(f, 1.6, 0.08, "sawtooth", undefined, i * 0.35));
  }

  dispose() {
    this.stopAmbience(0.1);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close();
  }
}
