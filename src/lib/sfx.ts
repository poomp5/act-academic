// Synthesized sound effects (Web Audio) + background music control.
// Everything is generated in code, so only music.mp3 needs to be shipped.

type Riser = {
  noise: AudioBufferSourceNode;
  osc: OscillatorNode;
  filter: BiquadFilterNode;
  noiseGain: GainNode;
  oscGain: GainNode;
};

class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private noiseBuf!: AudioBuffer;
  private riser: Riser | null = null;
  private music: HTMLAudioElement | null = null;
  private musicFade: number | null = null;

  /** Must be called from a user gesture (click / key press). */
  unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;

      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);

      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this.makeImpulse(3.2, 2.5);
      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = 0.55;
      this.reverbSend.connect(this.reverb).connect(this.master);

      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();

    if (!this.music) {
      this.music = new Audio("/music.mp3");
      this.music.preload = "auto";
      this.music.loop = true;
      this.music.load();
    }
  }

  private makeImpulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  private out(node: AudioNode, wet = 0.4) {
    node.connect(this.master);
    if (wet > 0) {
      const g = this.ctx!.createGain();
      g.gain.value = wet;
      node.connect(g).connect(this.reverbSend);
    }
  }

  private noise(loop = false) {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = loop;
    return src;
  }

  /** Small "click" when the hand grabs the slider. */
  tick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(1400, t);
    o.frequency.exponentialRampToValueAtTime(700, t + 0.08);
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g);
    this.out(g, 0.3);
    o.start(t);
    o.stop(t + 0.15);
  }

  private tone(freq: number, at: number, dur: number, vol: number, type: OscillatorType = "sine", wet = 0.3) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    this.out(g, wet);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  /** Short computer blip used while scanning. */
  blip(freq = 1800) {
    if (!this.ctx) return;
    this.tone(freq, this.ctx.currentTime, 0.05, 0.06, "square", 0.1);
  }

  /** Target acquired. */
  lockOn() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(880, t, 0.09, 0.15, "square", 0.2);
    this.tone(1320, t + 0.1, 0.16, 0.15, "square", 0.2);
  }

  /** Target lost. */
  lost() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(500, t, 0.12, 0.1, "square", 0.1);
    this.tone(330, t + 0.12, 0.18, 0.1, "square", 0.1);
  }

  /** Access granted: bright rising chord. */
  granted() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, t + i * 0.09, 1.4, 0.16, "triangle", 0.8);
      this.tone(f * 2, t + i * 0.09, 0.8, 0.05, "sine", 0.8);
    });
    this.whoosh(0.8);
  }

  /** Tension riser that follows slider progress (0..1). */
  setRiser(p: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (!this.riser) {
      const noise = this.noise(true);
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 6;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(filter).connect(noiseGain);
      this.out(noiseGain, 0.5);

      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1200;
      const oscGain = ctx.createGain();
      oscGain.gain.value = 0;
      osc.connect(lp).connect(oscGain);
      this.out(oscGain, 0.5);

      noise.start();
      osc.start();
      this.riser = { noise, osc, filter, noiseGain, oscGain };
    }
    const r = this.riser;
    const e = p * p;
    r.filter.frequency.setTargetAtTime(300 + e * 7000, t, 0.05);
    r.noiseGain.gain.setTargetAtTime(0.05 + p * 0.35, t, 0.05);
    r.osc.frequency.setTargetAtTime(55 + e * 440, t, 0.05);
    r.oscGain.gain.setTargetAtTime(p * 0.12, t, 0.05);
  }

  stopRiser(fast = false) {
    const ctx = this.ctx;
    const r = this.riser;
    if (!ctx || !r) return;
    const t = ctx.currentTime;
    const tc = fast ? 0.02 : 0.15;
    r.noiseGain.gain.setTargetAtTime(0, t, tc);
    r.oscGain.gain.setTargetAtTime(0, t, tc);
    r.noise.stop(t + tc * 8);
    r.osc.stop(t + tc * 8);
    this.riser = null;
  }

  /** Huge cinematic boom: sub drop + noise blast + metallic hit. */
  impact(scale = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;

    // Sub drop
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(150, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 1.8);
    subG.gain.setValueAtTime(1.1 * scale, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
    sub.connect(subG);
    this.out(subG, 0.2);
    sub.start(t);
    sub.stop(t + 2.5);

    // Noise blast
    const n = this.noise();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(9000, t);
    lp.frequency.exponentialRampToValueAtTime(200, t + 1.6);
    const nG = ctx.createGain();
    nG.gain.setValueAtTime(0.9 * scale, t);
    nG.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
    n.connect(lp).connect(nG);
    this.out(nG, 0.8);
    n.start(t);
    n.stop(t + 2);

    // Metallic clang
    [220, 331, 467, 612].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = i % 2 ? "square" : "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.07 * scale, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      o.connect(g);
      this.out(g, 1);
      o.start(t);
      o.stop(t + 1.3);
    });
  }

  /** Air whoosh (curtain opening / logo flying in). */
  whoosh(duration = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = this.noise(true);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(3000, t + duration * 0.4);
    bp.frequency.exponentialRampToValueAtTime(300, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + duration * 0.35);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    n.connect(bp).connect(g);
    this.out(g, 0.5);
    n.start(t);
    n.stop(t + duration + 0.05);
  }

  /** Magical bell shimmer arpeggio. */
  shimmer() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093, 2637];
    notes.forEach((f, i) => {
      const t = t0 + i * 0.07;
      [1, 2.76, 5.4].forEach((partial, k) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = f * partial;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.09 / (k + 1), t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 / (k + 1));
        o.connect(g);
        this.out(g, 1.2);
        o.start(t);
        o.stop(t + 1.7);
      });
    });
  }

  /** Firework: rising whistle then crackle pop. */
  firework(volume = 0.5) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.master);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    pan.connect(send).connect(this.reverbSend);

    const boom = this.noise();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1800;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(volume, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    boom.connect(lp).connect(bg).connect(pan);
    boom.start(t);
    boom.stop(t + 0.7);

    // crackles
    for (let i = 0; i < 14; i++) {
      const ct = t + 0.15 + Math.random() * 0.9;
      const c = this.noise();
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 3000;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(volume * 0.5 * Math.random(), ct);
      cg.gain.exponentialRampToValueAtTime(0.001, ct + 0.04);
      c.connect(hp).connect(cg).connect(pan);
      c.start(ct, Math.random());
      c.stop(ct + 0.05);
    }
  }

  playMusic(fadeMs = 2000) {
    const m = this.music;
    if (!m) return;
    m.currentTime = 0;
    m.volume = 0;
    void m.play().catch(() => {});
    this.fadeMusic(1, fadeMs);
  }

  stopMusic(fadeMs = 800) {
    this.fadeMusic(0, fadeMs, () => this.music?.pause());
  }

  toggleMusic() {
    const m = this.music;
    if (!m) return;
    if (m.paused) {
      void m.play().catch(() => {});
      this.fadeMusic(1, 600);
    } else this.stopMusic(600);
  }

  private fadeMusic(target: number, ms: number, done?: () => void) {
    const m = this.music;
    if (!m) return;
    if (this.musicFade) cancelAnimationFrame(this.musicFade);
    const from = m.volume;
    const start = performance.now();
    const step = (now: number) => {
      // rAF timestamps can be slightly earlier than `start`, so clamp both ends
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      m.volume = Math.min(1, Math.max(0, from + (target - from) * k));
      if (k < 1) this.musicFade = requestAnimationFrame(step);
      else {
        this.musicFade = null;
        done?.();
      }
    };
    this.musicFade = requestAnimationFrame(step);
  }
}

export const sfx = new Sfx();
