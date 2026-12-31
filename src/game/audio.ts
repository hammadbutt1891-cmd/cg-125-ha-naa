import type { ExhaustVariant } from './types';
import type { SoundProfile } from './bikes';

// Layered Web Audio API synthesizer tailored to Pakistani single-cylinder 4-stroke motorcycles.
// Supports 6 distinct bike engine signatures + 5 exhaust profiles + wind/road/rain/traffic pass-by.

const PROFILE_META: Record<
  SoundProfile,
  { pitch: number; chug: number; cutoff: number; peakHz: number; peakGain: number; vol: number; valve: number }
> = {
  cg125:  { pitch: 1.00, chug: 1.25, cutoff: 0,    peakHz: 192, peakGain: 8.5, vol: 1.05, valve: 1.0 },
  cd70:   { pitch: 1.26, chug: 0.90, cutoff: -140, peakHz: 255, peakGain: 5.5, vol: 0.72, valve: 0.75 },
  ybr125: { pitch: 1.08, chug: 0.52, cutoff: 260,  peakHz: 235, peakGain: 5.8, vol: 0.82, valve: 0.85 },
  gs150:  { pitch: 0.86, chug: 1.02, cutoff: -80,  peakHz: 145, peakGain: 9.8, vol: 1.04, valve: 0.95 },
  gd110:  { pitch: 1.12, chug: 0.45, cutoff: -120, peakHz: 215, peakGain: 4.8, vol: 0.68, valve: 0.65 },
  cg150:  { pitch: 0.88, chug: 1.08, cutoff: 120,  peakHz: 158, peakGain: 9.2, vol: 1.02, valve: 0.92 },
};

export class CG125Audio {
  private ctx: AudioContext | null = null;
  private engineBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private valveGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private roadGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private brakeGain: GainNode | null = null;
  private trafficGain: GainNode | null = null;
  private oscList: Array<{ osc: OscillatorNode; ratio: number }> = [];
  private chugLfo: OscillatorNode | null = null;
  private chugDepth: GainNode | null = null;
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private lastDecelPop = 0;
  private lastTrafficWhoosh = 0;

  private engineVol = 0.82;
  private effectsVol = 0.85;
  private ambientVol = 0.65;
  private exhaustStyle: ExhaustVariant = 'stock';
  private soundProfile: SoundProfile = 'cg125';
  private paused = false;
  private started = false;

  public setVolumes(engine: number, effects: number, ambient: number): void {
    this.engineVol = Math.max(0, Math.min(1, engine));
    this.effectsVol = Math.max(0, Math.min(1, effects));
    this.ambientVol = Math.max(0, Math.min(1, ambient));
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const mul = this.paused ? 0 : 1;
    this.engineBus?.gain.setTargetAtTime(this.engineVol * mul, t, 0.04);
    this.effectsBus?.gain.setTargetAtTime(this.effectsVol * mul, t, 0.04);
    this.ambientBus?.gain.setTargetAtTime(this.ambientVol * mul, t, 0.04);
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    this.setVolumes(this.engineVol, this.effectsVol, this.ambientVol);
  }

  public setExhaustStyle(style: ExhaustVariant): void {
    this.exhaustStyle = style;
  }

  public setSoundProfile(profile: SoundProfile): void {
    this.soundProfile = profile;
  }

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.started = true;
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;

      const engineBus = ctx.createGain();
      engineBus.gain.value = this.engineVol;
      engineBus.connect(ctx.destination);
      this.engineBus = engineBus;

      const effectsBus = ctx.createGain();
      effectsBus.gain.value = this.effectsVol;
      effectsBus.connect(ctx.destination);
      this.effectsBus = effectsBus;

      const ambientBus = ctx.createGain();
      ambientBus.gain.value = this.ambientVol;
      ambientBus.connect(ctx.destination);
      this.ambientBus = ambientBus;

      const len = Math.floor(ctx.sampleRate * 1.5);
      const nb = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = nb.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = nb;

      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 360;
      engFilter.Q.value = 2.8;
      this.engineFilter = engFilter;

      const exhPeak = ctx.createBiquadFilter();
      exhPeak.type = 'peaking';
      exhPeak.frequency.value = 185;
      exhPeak.Q.value = 2.0;
      exhPeak.gain.value = 7.5;
      this.exhaustFilter = exhPeak;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;
      this.engineGain = engGain;
      engFilter.connect(exhPeak).connect(engGain).connect(engineBus);

      // Rich asymmetric single-cylinder combustion wave
      const real = new Float32Array(24);
      const imag = new Float32Array(24);
      for (let i = 1; i < 24; i++) {
        imag[i] = 1 / Math.pow(i, 0.68);
        if (i === 1 || i === 2) imag[i] *= 1.45;
      }
      const wave = ctx.createPeriodicWave(real, imag);

      const ratios: Array<[number, number]> = [
        [0.5, 0.62],
        [1.0, 0.85],
        [1.5, 0.28],
        [2.02, 0.38],
        [3.01, 0.19],
      ];

      for (const [ratio, gainVal] of ratios) {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.setPeriodicWave(wave);
        og.gain.value = gainVal;
        osc.connect(og).connect(engFilter);
        osc.start();
        this.oscList.push({ osc, ratio });
      }

      const chugLfo = ctx.createOscillator();
      chugLfo.type = 'sine';
      chugLfo.frequency.value = 12;
      const chugDepth = ctx.createGain();
      chugDepth.gain.value = 0.045;
      chugLfo.connect(chugDepth).connect(engGain.gain);
      chugLfo.start();
      this.chugLfo = chugLfo;
      this.chugDepth = chugDepth;

      this.valveGain = this.makeNoiseChannel('bandpass', 2500, 1.5, engineBus);
      this.windGain = this.makeNoiseChannel('lowpass', 620, 0.75, ambientBus);
      this.roadGain = this.makeNoiseChannel('lowpass', 210, 0.85, ambientBus);
      this.trafficGain = this.makeNoiseChannel('bandpass', 320, 0.9, ambientBus);
      this.rainGain = this.makeNoiseChannel('highpass', 1400, 0.6, ambientBus);
      this.brakeGain = this.makeNoiseChannel('bandpass', 2700, 3.2, effectsBus);

      // Authentic dual-tone commuter horn
      const hg = ctx.createGain();
      hg.gain.value = 0;
      hg.connect(effectsBus);
      const oa = ctx.createOscillator();
      const ob = ctx.createOscillator();
      oa.type = 'sawtooth';
      ob.type = 'square';
      oa.frequency.value = 415;
      ob.frequency.value = 515;
      const hf = ctx.createBiquadFilter();
      hf.type = 'bandpass';
      hf.frequency.value = 1150;
      hf.Q.value = 1.4;
      oa.connect(hf);
      ob.connect(hf);
      hf.connect(hg);
      oa.start();
      ob.start();
      this.hornOscA = oa;
      this.hornOscB = ob;
      this.hornGain = hg;

      this.started = true;
    } catch {
      // Ignore Web Audio failures gracefully
    }
  }

  private makeNoiseChannel(type: BiquadFilterType, freq: number, q: number, dest: AudioNode): GainNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer!;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(filter).connect(g).connect(dest);
    src.start();
    return g;
  }

  public update(params: {
    rpm: number;
    throttle: number;
    speedMs: number;
    onRoad: boolean;
    surfaceRough: number;
    braking: boolean;
    engineOn: boolean;
    active: boolean;
    decel: boolean;
    rain: boolean;
    horn: boolean;
    nearTraffic?: number; // 0..1 proximity of closest moving vehicle
  }): void {
    if (!this.ctx || !this.started || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const runningGain = params.engineOn && !this.paused ? (params.active ? 1 : 0.14) : 0;
    const pm = PROFILE_META[this.soundProfile] ?? PROFILE_META.cg125;

    let exhPeakFreq = pm.peakHz;
    let exhCutoffAdd = pm.cutoff;
    let exhVolMul = pm.vol;
    let exhPeakGain = pm.peakGain;
    let chugMul = pm.chug;
    let popChance = 0.06;
    let pitchScale = pm.pitch;

    switch (this.exhaustStyle) {
      case 'short':
        exhPeakFreq += 125;
        exhCutoffAdd += 520;
        exhVolMul *= 1.28;
        exhPeakGain += 3.0;
        chugMul *= 1.28;
        popChance = 0.18;
        pitchScale *= 1.06;
        break;
      case 'bass':
        exhPeakFreq = Math.max(85, exhPeakFreq - 78);
        exhCutoffAdd -= 115;
        exhVolMul *= 1.22;
        exhPeakGain += 4.2;
        chugMul *= 1.42;
        popChance = 0.10;
        pitchScale *= 0.90;
        break;
      case 'racing':
        exhPeakFreq += 65;
        exhCutoffAdd += 760;
        exhVolMul *= 1.32;
        exhPeakGain += 3.4;
        chugMul *= 1.16;
        popChance = 0.25;
        pitchScale *= 1.11;
        break;
      case 'open_pipe':
        exhPeakFreq += 105;
        exhCutoffAdd += 1180;
        exhVolMul *= 1.48;
        exhPeakGain += 5.0;
        chugMul *= 1.55;
        popChance = 0.42;
        pitchScale *= 1.03;
        break;
      default:
        break;
    }

    const rpm = Math.max(950, params.rpm);
    const fireHz = Math.max(10, (rpm / 120) * pitchScale);
    for (const item of this.oscList) {
      item.osc.frequency.setTargetAtTime(fireHz * item.ratio, t, 0.025);
    }

    if (this.chugLfo && this.chugDepth) {
      this.chugLfo.frequency.setTargetAtTime(fireHz, t, 0.03);
      const chugAmt =
        Math.max(0.008, (1 - Math.min(1, (rpm - 1350) / 6200)) * 0.052 * runningGain) * chugMul;
      this.chugDepth.gain.setTargetAtTime(chugAmt, t, 0.05);
    }

    if (this.engineFilter && this.exhaustFilter && this.engineGain) {
      const cutoff = Math.max(150, 260 + exhCutoffAdd + params.throttle * 1900 + rpm * 0.13);
      this.engineFilter.frequency.setTargetAtTime(cutoff, t, 0.04);
      this.exhaustFilter.frequency.setTargetAtTime(exhPeakFreq + rpm * 0.022, t, 0.05);
      this.exhaustFilter.gain.setTargetAtTime(exhPeakGain, t, 0.06);
      const vol = (0.068 + params.throttle * 0.132 + (rpm / 11000) * 0.072) * runningGain * exhVolMul;
      this.engineGain.gain.setTargetAtTime(vol, t, 0.04);
    }

    if (this.valveGain) {
      this.valveGain.gain.setTargetAtTime(
        (0.005 + (rpm / 11000) * 0.022) * runningGain * pm.valve * (this.exhaustStyle === 'racing' || this.exhaustStyle === 'open_pipe' ? 1.45 : 1.0),
        t,
        0.05
      );
    }

    const v = params.speedMs;
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(
        params.active && !this.paused ? Math.min(0.42, (v * v) / 2150) : 0,
        t,
        0.06
      );
    }
    if (this.roadGain) {
      const mult = params.onRoad ? (params.surfaceRough > 0.5 ? 2.4 : 1.2) : 3.0;
      this.roadGain.gain.setTargetAtTime(
        params.active && !this.paused ? Math.min(0.32, (v / 48) * mult) : 0,
        t,
        0.06
      );
    }
    const nearT = params.nearTraffic ?? 0;
    if (this.trafficGain) {
      this.trafficGain.gain.setTargetAtTime(
        params.active && !this.paused ? nearT * 0.14 + 0.015 : 0,
        t,
        0.08
      );
    }
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(params.rain && !this.paused ? 0.065 : 0, t, 0.2);
    }
    if (this.brakeGain) {
      this.brakeGain.gain.setTargetAtTime(
        params.active && !this.paused && params.braking && v > 4 ? 0.06 : 0,
        t,
        0.04
      );
    }
    if (this.hornGain && this.hornOscA && this.hornOscB) {
      const hFreq = this.soundProfile === 'cd70' ? 460 : this.soundProfile === 'gs150' ? 380 : 415;
      this.hornOscA.frequency.setTargetAtTime(hFreq, t, 0.02);
      this.hornOscB.frequency.setTargetAtTime(hFreq * 1.24, t, 0.02);
      this.hornGain.gain.setTargetAtTime(params.horn && !this.paused ? 0.16 : 0, t, 0.015);
    }

    if (
      params.active &&
      !this.paused &&
      nearT > 0.78 &&
      v > 12 &&
      t - this.lastTrafficWhoosh > 0.9
    ) {
      this.lastTrafficWhoosh = t;
      this.burst(0.09 * nearT, 640, 0.26);
    }

    if (
      params.engineOn &&
      params.active &&
      !this.paused &&
      params.decel &&
      rpm > 4400 &&
      t - this.lastDecelPop > 0.13 &&
      Math.random() < popChance
    ) {
      this.lastDecelPop = t;
      const popFreq =
        this.exhaustStyle === 'bass'
          ? 360 + Math.random() * 190
          : this.exhaustStyle === 'open_pipe'
          ? 820 + Math.random() * 680
          : this.exhaustStyle === 'short'
          ? 920 + Math.random() * 520
          : 740 + Math.random() * 480;
      this.burst(this.exhaustStyle === 'stock' ? 0.13 : this.exhaustStyle === 'open_pipe' ? 0.36 : 0.26, popFreq, 0.12);
    }
  }

  public burst(vol: number, freq: number, dur = 0.16): void {
    if (!this.ctx || !this.noiseBuffer || !this.effectsBus || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.effectsBus);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  public kickStartSound(success: boolean): void {
    this.unlock();
    if (!this.ctx || !this.effectsBus) return;
    this.burst(0.28, 1200, 0.09);
    window.setTimeout(() => this.burst(success ? 0.58 : 0.35, 240, success ? 0.28 : 0.16), 90);
    if (success) {
      window.setTimeout(() => this.burst(0.36, 420, 0.22), 200);
    }
  }

  public electricStartSound(): void {
    this.unlock();
    if (!this.ctx || !this.effectsBus || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.linearRampToValueAtTime(240, t + 0.38);
    osc.frequency.linearRampToValueAtTime(190, t + 0.58);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 620;
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    osc.connect(f).connect(g).connect(this.effectsBus);
    osc.start(t);
    osc.stop(t + 0.64);
    window.setTimeout(() => this.burst(0.36, 380, 0.22), 460);
  }

  public shiftClick(): void {
    this.burst(0.26, 1650, 0.09);
  }

  public indicatorTick(): void {
    this.burst(0.08, 2800, 0.025);
  }

  public potholeThud(strength = 0.6): void {
    this.burst(Math.min(0.78, 0.26 + strength * 0.5), 210, 0.22);
  }

  public crashSound(severity = 0.8): void {
    const s = Math.max(0.25, Math.min(1, severity));
    this.burst(0.45 + s * 0.5, 480 + s * 320, 0.28 + s * 0.18);
  }

  public dispose(): void {
    try {
      this.ctx?.close();
    } catch {}
    this.ctx = null;
  }
}
