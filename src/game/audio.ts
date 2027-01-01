/**
 * Procedural Web Audio synthesizer for engine harmonics, tire screech,
 * nitro whoosh, collisions, rain ambience, and optional chill synth backing loop.
 * Zero external audio assets needed.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private unlocked = false;

  private engineVol = 0.45;
  private sfxVol = 0.65;
  private musicVol = 0.25;

  public unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.75;
      this.masterGain.connect(this.ctx.destination);

      // Engine synth (sawtooth + triangle filtered)
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 260;
      this.engineFilter.Q.value = 2.2;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 55;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 110;

      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = 0.4;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(osc2Gain);
      osc2Gain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Shared white noise buffer
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Tire screech loop
      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1450;
      this.screechFilter.Q.value = 6.5;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      // Nitro whoosh loop
      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = this.ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 520;
      nitroFilter.Q.value = 1.4;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      nitroSrc.start();

      // Rain ambience loop
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.value = 1200;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      // Music bus (subtle ambient driving groove)
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol * 0.22;
      this.musicGain.connect(this.masterGain);
      this.startMusicLoop();

      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  public setVolumes(engine: number, sfx: number, music: number) {
    this.engineVol = engine;
    this.sfxVol = sfx;
    this.musicVol = music;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(music * 0.22, this.ctx.currentTime, 0.08);
    }
  }

  public update(params: {
    active: boolean;
    rpm: number;
    throttle: number;
    pitchMult: number;
    driftIntensity: number;
    nitroActive: boolean;
    rainIntensity: number;
  }) {
    if (!this.unlocked || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const now = this.ctx.currentTime;

    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.08);
      this.rainGain?.gain.setTargetAtTime(params.rainIntensity * 0.06 * this.sfxVol, now, 0.25);
      return;
    }

    const baseFreq = (42 + params.rpm * 145 + (params.nitroActive ? 28 : 0)) * params.pitchMult;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(220 + params.rpm * 950 + params.throttle * 400, now, 0.05);

    const engLevel = (0.06 + params.throttle * 0.08 + params.rpm * 0.07) * this.engineVol;
    this.engineGain.gain.setTargetAtTime(engLevel, now, 0.06);

    if (this.screechGain && this.screechFilter) {
      const s = Math.min(1, Math.max(0, params.driftIntensity));
      this.screechGain.gain.setTargetAtTime(s * 0.13 * this.sfxVol, now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(1250 + s * 420, now, 0.08);
    }

    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(params.nitroActive ? 0.18 * this.sfxVol : 0, now, 0.07);
    }

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(params.rainIntensity * 0.14 * this.sfxVol, now, 0.3);
    }
  }

  public playCollision(intensity: number) {
    if (!this.unlocked || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(1, Math.max(0.15, intensity)) * 0.35 * this.sfxVol;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120 + intensity * 40, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playGearShift() {
    if (!this.unlocked || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.06);
    g.gain.setValueAtTime(0.04 * this.engineVol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playCheckpoint() {
    if (!this.unlocked || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      g.gain.setValueAtTime(0.14 * this.sfxVol, now + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.25);
    });
  }

  public playMissionComplete() {
    if (!this.unlocked || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16 * this.sfxVol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playCash() {
    if (!this.unlocked || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.06);
    g.gain.setValueAtTime(0.11 * this.sfxVol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private startMusicLoop() {
    const bassNotes = [55.0, 55.0, 65.41, 65.41, 73.42, 73.42, 61.74, 65.41]; // Am - C - D - B/C chill drive
    const padNotes = [220, 261.63, 293.66, 246.94];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.musicVol <= 0.01) return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 8;

      // Soft warm bass pulse
      const bass = this.ctx.createOscillator();
      const bf = this.ctx.createBiquadFilter();
      const bg = this.ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(bassNotes[step], now);
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(240, now);
      bg.gain.setValueAtTime(0.28, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      bass.connect(bf);
      bf.connect(bg);
      bg.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 0.44);

      // Airy chord arpeggio every 2 steps
      if (step % 2 === 0) {
        const arp = this.ctx.createOscillator();
        const ag = this.ctx.createGain();
        arp.type = 'sine';
        arp.frequency.setValueAtTime(padNotes[(step / 2) % padNotes.length] * (step === 4 ? 1.5 : 1), now);
        ag.gain.setValueAtTime(0.11, now);
        ag.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
        arp.connect(ag);
        ag.connect(this.musicGain);
        arp.start(now);
        arp.stop(now + 0.95);
      }

      this.musicStep++;
    }, 520);
  }

  public dispose() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
