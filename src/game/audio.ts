import type { ExhaustVariant } from './types';
import type { SoundProfile } from './bikes';

// Authentic offline Web Audio API synthesizer modeled on real Honda CG125 OHV acoustics:
// - Real 4-stroke single-cylinder idle: 1,200–1,400 RPM => 10.0–11.7 Hz firing pulses ("dug-dug-dug")
// - Distinct OHV pushrod/rocker/tappet tick undercurrent on cg125/cg150
// - Helmholtz silencer chamber resonance + soft metallic waveshaper saturation
// - Throttle-opened intake carb roar + deceleration exhaust pops & burble
// - Distinct mechanical clutch lever/cable actuation, kick-start ratchet, electric starter,
//   authentic Pakistani dual-tone bike/rickshaw/truck passing horns & distant street ambience.

const PROFILE_META: Record<
  SoundProfile,
  {
    pitch: number;
    pulseDepth: number;
    cutoff: number;
    peakHz: number;
    peakGain: number;
    vol: number;
    tappet: number;
    intake: number;
    subGain: number;
    drive: number;
    thumpQ: number;
  }
> = {
  cg125: {
    pitch: 1.0,
    pulseDepth: 1.45,
    cutoff: 40,
    peakHz: 178,
    peakGain: 10.5,
    vol: 1.12,
    tappet: 1.35, // signature CG125 OHV pushrod/tappet tick
    intake: 1.05,
    subGain: 0.78,
    drive: 2.35,
    thumpQ: 2.5,
  },
  cd70: {
    pitch: 1.28,
    pulseDepth: 0.92,
    cutoff: -160,
    peakHz: 248,
    peakGain: 6.2,
    vol: 0.76,
    tappet: 0.72,
    intake: 0.65,
    subGain: 0.42,
    drive: 1.45,
    thumpQ: 1.8,
  },
  ybr125: {
    pitch: 1.08,
    pulseDepth: 0.54,
    cutoff: 290,
    peakHz: 232,
    peakGain: 6.0,
    vol: 0.86,
    tappet: 0.58, // smoother counter-balanced SOHC
    intake: 0.95,
    subGain: 0.5,
    drive: 1.65,
    thumpQ: 1.9,
  },
  gs150: {
    pitch: 0.84,
    pulseDepth: 1.18,
    cutoff: -90,
    peakHz: 138,
    peakGain: 11.0,
    vol: 1.1,
    tappet: 0.88,
    intake: 1.0,
    subGain: 0.9,
    drive: 2.15,
    thumpQ: 2.7,
  },
  gd110: {
    pitch: 1.14,
    pulseDepth: 0.46,
    cutoff: -140,
    peakHz: 212,
    peakGain: 5.2,
    vol: 0.72,
    tappet: 0.48,
    intake: 0.6,
    subGain: 0.44,
    drive: 1.35,
    thumpQ: 1.7,
  },
  cg150: {
    pitch: 0.86,
    pulseDepth: 1.22,
    cutoff: 140,
    peakHz: 152,
    peakGain: 10.2,
    vol: 1.08,
    tappet: 1.1,
    intake: 1.1,
    subGain: 0.86,
    drive: 2.25,
    thumpQ: 2.4,
  },
};

function makeSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = Math.max(0.5, amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Slight asymmetry reproduces 4-stroke exhaust pressure-wave bark
    const biased = x + 0.08 * x * x;
    curve[i] = ((1 + k) * biased) / (1 + k * Math.abs(biased));
  }
  return curve;
}

export class CG125Audio {
  private ctx: AudioContext | null = null;
  private engineBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private engineFilter: BiquadFilterNode | null = null;
  private exhaustResonator: BiquadFilterNode | null = null;
  private exhaustChamber: BiquadFilterNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private engineGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private subGain: GainNode | null = null;

  private pulseOsc: OscillatorNode | null = null;
  private pulseGain: GainNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;
  private tappetFilter: BiquadFilterNode | null = null;
  private tappetGain: GainNode | null = null;
  private tappetLfo: OscillatorNode | null = null;
  private tappetDepth: GainNode | null = null;
  private puffGain: GainNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private brakeGain: GainNode | null = null;
  private trafficGain: GainNode | null = null;
  private streetBedGain: GainNode | null = null;

  private oscList: Array<{ osc: OscillatorNode; ratio: number }> = [];
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private lastDecelPop = 0;
  private lastTrafficWhoosh = 0;
  private lastDistantHorn = 0;
  private lastExhaustDrive = -1;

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

      // 2.0s white noise buffer for intake, valves, exhaust pops, wind & street air
      const len = Math.floor(ctx.sampleRate * 2.0);
      const nb = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = nb.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = nb;

      // Exhaust harmonic chain: osc bank -> waveshaper (metallic bark) -> LPF -> Helmholtz peaking -> muffler chamber -> gain
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeSaturationCurve(2.35);
      shaper.oversample = '2x';
      this.shaper = shaper;
      this.lastExhaustDrive = 2.35;

      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 390;
      engFilter.Q.value = 2.6;
      this.engineFilter = engFilter;

      const exhRes = ctx.createBiquadFilter();
      exhRes.type = 'peaking';
      exhRes.frequency.value = 178;
      exhRes.Q.value = 2.3;
      exhRes.gain.value = 10.5;
      this.exhaustResonator = exhRes;

      // Secondary upper baffle resonance gives Honda CG125 its unmistakable hollow tin-steel "snap"
      const exhChamber = ctx.createBiquadFilter();
      exhChamber.type = 'peaking';
      exhChamber.frequency.value = 690;
      exhChamber.Q.value = 1.9;
      exhChamber.gain.value = 4.2;
      this.exhaustChamber = exhChamber;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;
      this.engineGain = engGain;

      shaper.connect(engFilter).connect(exhRes).connect(exhChamber).connect(engGain).connect(engineBus);

      // Rich asymmetric single-cylinder combustion wave (strong 1st/2nd/4th/6th pulse energy)
      const real = new Float32Array(28);
      const imag = new Float32Array(28);
      for (let i = 1; i < 28; i++) {
        const rolloff = 1 / Math.pow(i, 0.62);
        imag[i] = rolloff * (i === 1 ? 1.55 : i === 2 ? 1.38 : i === 3 ? 0.92 : i === 4 ? 0.78 : 1.0);
        if (i % 2 === 1) real[i] = rolloff * 0.28;
      }
      const wave = ctx.createPeriodicWave(real, imag);

      const ratios: Array<[number, number]> = [
        [0.5, 0.56],
        [1.0, 0.92],
        [1.5, 0.26],
        [2.01, 0.44],
        [3.02, 0.24],
        [4.03, 0.12],
      ];
      for (const [ratio, gainVal] of ratios) {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.setPeriodicWave(wave);
        og.gain.value = gainVal;
        osc.connect(og).connect(shaper);
        osc.start();
        this.oscList.push({ osc, ratio });
      }

      // Dedicated long-stroke chest thump sub-oscillator
      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.value = 54;
      const subGain = ctx.createGain();
      subGain.gain.value = 0;
      subOsc.connect(subGain).connect(engGain);
      subOsc.start();
      this.subOsc = subOsc;
      this.subGain = subGain;

      // Sharp firing-pulse envelope wave ("dug-dug-dug" separation at low idle RPM!)
      const pReal = new Float32Array(8);
      const pImag = new Float32Array(8);
      pImag[1] = 0.85;
      pImag[2] = 0.52;
      pImag[3] = 0.26;
      const pulseWave = ctx.createPeriodicWave(pReal, pImag);
      const pulseOsc = ctx.createOscillator();
      pulseOsc.setPeriodicWave(pulseWave);
      pulseOsc.frequency.value = 11.2;
      const pulseGain = ctx.createGain();
      pulseGain.gain.value = 0.04;
      pulseOsc.connect(pulseGain).connect(engGain.gain);
      pulseOsc.start();
      this.pulseOsc = pulseOsc;
      this.pulseGain = pulseGain;

      // Exhaust puff air burst modulated by firing pulses
      const puffSrc = ctx.createBufferSource();
      puffSrc.buffer = nb;
      puffSrc.loop = true;
      const puffFilter = ctx.createBiquadFilter();
      puffFilter.type = 'bandpass';
      puffFilter.frequency.value = 340;
      puffFilter.Q.value = 1.1;
      const puffGain = ctx.createGain();
      puffGain.gain.value = 0;
      puffSrc.connect(puffFilter).connect(puffGain).connect(engGain);
      puffSrc.start();
      this.puffGain = puffGain;

      // Throttle-opened carb / airbox intake roar
      const inSrc = ctx.createBufferSource();
      inSrc.buffer = nb;
      inSrc.loop = true;
      const inFilter = ctx.createBiquadFilter();
      inFilter.type = 'bandpass';
      inFilter.frequency.value = 540;
      inFilter.Q.value = 1.05;
      const inGain = ctx.createGain();
      inGain.gain.value = 0;
      inSrc.connect(inFilter).connect(inGain).connect(engineBus);
      inSrc.start();
      this.intakeFilter = inFilter;
      this.intakeGain = inGain;

      // Signature OHV pushrod / rocker / tappet tick
      const tapSrc = ctx.createBufferSource();
      tapSrc.buffer = nb;
      tapSrc.loop = true;
      const tapFilter = ctx.createBiquadFilter();
      tapFilter.type = 'bandpass';
      tapFilter.frequency.value = 3450;
      tapFilter.Q.value = 2.8;
      const tapGain = ctx.createGain();
      tapGain.gain.value = 0;
      tapSrc.connect(tapFilter).connect(tapGain).connect(engineBus);
      tapSrc.start();
      const tapLfo = ctx.createOscillator();
      tapLfo.type = 'square';
      tapLfo.frequency.value = 11.2;
      const tapDepth = ctx.createGain();
      tapDepth.gain.value = 0.008;
      tapLfo.connect(tapDepth).connect(tapGain.gain);
      tapLfo.start();
      this.tappetFilter = tapFilter;
      this.tappetGain = tapGain;
      this.tappetLfo = tapLfo;
      this.tappetDepth = tapDepth;

      // Environmental layers
      const wCh = this.makeNoiseChannel('lowpass', 620, 0.78, ambientBus);
      this.windGain = wCh.gain;
      this.windFilter = wCh.filter;
      this.roadGain = this.makeNoiseChannel('lowpass', 210, 0.85, ambientBus).gain;
      this.trafficGain = this.makeNoiseChannel('bandpass', 320, 0.9, ambientBus).gain;
      this.rainGain = this.makeNoiseChannel('highpass', 1450, 0.6, ambientBus).gain;
      this.streetBedGain = this.makeNoiseChannel('bandpass', 620, 0.55, ambientBus).gain;
      this.brakeGain = this.makeNoiseChannel('bandpass', 2650, 3.0, effectsBus).gain;

      // Authentic dual-tone Pakistani commuter horn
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
      hf.frequency.value = 1180;
      hf.Q.value = 1.35;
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

  private makeNoiseChannel(
    type: BiquadFilterType,
    freq: number,
    q: number,
    dest: AudioNode
  ): { gain: GainNode; filter: BiquadFilterNode } {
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
    return { gain: g, filter };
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
    nearTraffic?: number;
    clutchSlip?: number;
  }): void {
    if (!this.ctx || !this.started || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const runningGain = params.engineOn && !this.paused ? (params.active ? 1 : 0.16) : 0;
    const pm = PROFILE_META[this.soundProfile] ?? PROFILE_META.cg125;

    let exhPeakFreq = pm.peakHz;
    let exhChamberFreq = 690;
    let exhChamberGain = 4.2;
    let exhCutoffAdd = pm.cutoff;
    let exhVolMul = pm.vol;
    let exhPeakGain = pm.peakGain;
    let pulseMul = pm.pulseDepth;
    let popChance = 0.08;
    let pitchScale = pm.pitch;
    let driveAmt = pm.drive;

    switch (this.exhaustStyle) {
      case 'short':
        exhPeakFreq += 118;
        exhChamberFreq = 980;
        exhChamberGain = 6.2;
        exhCutoffAdd += 540;
        exhVolMul *= 1.24;
        exhPeakGain += 2.6;
        pulseMul *= 1.28;
        popChance = 0.22;
        pitchScale *= 1.05;
        driveAmt += 1.4;
        break;
      case 'bass':
        exhPeakFreq = Math.max(82, exhPeakFreq - 68);
        exhChamberFreq = 420;
        exhChamberGain = 3.5;
        exhCutoffAdd -= 120;
        exhVolMul *= 1.2;
        exhPeakGain += 4.5;
        pulseMul *= 1.48;
        popChance = 0.13;
        pitchScale *= 0.89;
        driveAmt += 0.9;
        break;
      case 'racing':
        exhPeakFreq += 58;
        exhChamberFreq = 1120;
        exhChamberGain = 6.8;
        exhCutoffAdd += 790;
        exhVolMul *= 1.3;
        exhPeakGain += 3.2;
        pulseMul *= 1.2;
        popChance = 0.28;
        pitchScale *= 1.1;
        driveAmt += 1.8;
        break;
      case 'open_pipe':
        exhPeakFreq += 96;
        exhChamberFreq = 1280;
        exhChamberGain = 7.8;
        exhCutoffAdd += 1260;
        exhVolMul *= 1.42;
        exhPeakGain += 4.8;
        pulseMul *= 1.56;
        popChance = 0.48;
        pitchScale *= 1.02;
        driveAmt += 2.6;
        break;
      default:
        break;
    }

    if (this.shaper && Math.abs(driveAmt - this.lastExhaustDrive) > 0.08) {
      this.shaper.curve = makeSaturationCurve(driveAmt);
      this.lastExhaustDrive = driveAmt;
    }

    const rpm = Math.max(920, params.rpm);
    // True 4-stroke single-cylinder combustion firing frequency: RPM / 120
    // (At 1,300 RPM idle => ~10.8 Hz distinct dug-dug-dug!)
    const fireHz = Math.max(9.2, (rpm / 120) * pitchScale);
    for (const item of this.oscList) {
      item.osc.frequency.setTargetAtTime(fireHz * item.ratio, t, 0.022);
    }

    if (this.subOsc && this.subGain) {
      this.subOsc.frequency.setTargetAtTime(Math.max(36, fireHz * 2.1), t, 0.028);
      const lowThump = (1 - Math.min(1, (rpm - 1200) / 8800)) * 0.55 + 0.45;
      this.subGain.gain.setTargetAtTime(
        (0.24 + params.throttle * 0.36) * pm.subGain * lowThump,
        t,
        0.04
      );
    }

    if (this.pulseOsc && this.pulseGain) {
      this.pulseOsc.frequency.setTargetAtTime(fireHz, t, 0.024);
      // Very prominent at idle/low RPM, blends smoothly into metallic bark near redline
      const pulseCurve = Math.max(0.014, (1 - Math.min(1, (rpm - 1150) / 6000)) * 0.095) * pulseMul;
      this.pulseGain.gain.setTargetAtTime(pulseCurve * runningGain, t, 0.04);
    }

    if (this.engineFilter && this.exhaustResonator && this.exhaustChamber && this.engineGain) {
      const cutoff = Math.max(185, 290 + exhCutoffAdd + params.throttle * 2250 + rpm * 0.16);
      this.engineFilter.frequency.setTargetAtTime(cutoff, t, 0.035);
      this.exhaustResonator.frequency.setTargetAtTime(exhPeakFreq + rpm * 0.024, t, 0.045);
      this.exhaustResonator.Q.setTargetAtTime(pm.thumpQ, t, 0.08);
      this.exhaustResonator.gain.setTargetAtTime(exhPeakGain, t, 0.05);
      this.exhaustChamber.frequency.setTargetAtTime(exhChamberFreq + params.throttle * 190, t, 0.06);
      this.exhaustChamber.gain.setTargetAtTime(exhChamberGain + params.throttle * 2.4, t, 0.06);

      const loadVol = 0.066 + params.throttle * 0.132 + (rpm / 11000) * 0.072;
      this.engineGain.gain.setTargetAtTime(loadVol * runningGain * exhVolMul, t, 0.035);
    }

    if (this.puffGain) {
      const puffAmt = (0.045 + params.throttle * 0.11 + (rpm / 10000) * 0.06) * (this.exhaustStyle === 'open_pipe' ? 1.55 : 1.0);
      this.puffGain.gain.setTargetAtTime(puffAmt, t, 0.04);
    }

    if (this.intakeGain && this.intakeFilter) {
      const thrOpen = Math.pow(params.throttle, 1.35);
      this.intakeFilter.frequency.setTargetAtTime(420 + thrOpen * 1050 + rpm * 0.06, t, 0.05);
      this.intakeGain.gain.setTargetAtTime(thrOpen * 0.075 * pm.intake * runningGain, t, 0.045);
    }

    if (this.tappetGain && this.tappetLfo && this.tappetDepth && this.tappetFilter) {
      this.tappetLfo.frequency.setTargetAtTime(fireHz, t, 0.03);
      this.tappetFilter.frequency.setTargetAtTime(3100 + rpm * 0.09, t, 0.06);
      const baseTap = (0.008 + (rpm / 11000) * 0.024) * runningGain * pm.tappet;
      this.tappetGain.gain.setTargetAtTime(baseTap, t, 0.045);
      this.tappetDepth.gain.setTargetAtTime(baseTap * 0.65, t, 0.045);
    }

    const v = params.speedMs;
    if (this.windGain && this.windFilter) {
      this.windFilter.frequency.setTargetAtTime(340 + Math.min(1800, v * 48), t, 0.08);
      this.windGain.gain.setTargetAtTime(
        params.active && !this.paused ? Math.min(0.42, (v * v) / 2100) : 0,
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
        params.active && !this.paused ? nearT * 0.16 + 0.016 : 0,
        t,
        0.08
      );
    }
    if (this.streetBedGain) {
      // Soft distant Pakistani street/bazaar air bed when cruising slower
      const slowCity = Math.max(0.25, 1 - Math.min(1, v / 26));
      this.streetBedGain.gain.setTargetAtTime(
        params.active && !this.paused ? 0.018 * slowCity : 0,
        t,
        0.25
      );
    }
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(params.rain && !this.paused ? 0.068 : 0, t, 0.2);
    }
    if (this.brakeGain) {
      this.brakeGain.gain.setTargetAtTime(
        params.active && !this.paused && params.braking && v > 4 ? 0.068 : 0,
        t,
        0.04
      );
    }
    if (this.hornGain && this.hornOscA && this.hornOscB) {
      const hFreq = this.soundProfile === 'cd70' ? 465 : this.soundProfile === 'gs150' ? 372 : 418;
      this.hornOscA.frequency.setTargetAtTime(hFreq, t, 0.02);
      this.hornOscB.frequency.setTargetAtTime(hFreq * 1.245, t, 0.02);
      this.hornGain.gain.setTargetAtTime(params.horn && !this.paused ? 0.16 : 0, t, 0.015);
    }

    // Passing traffic Doppler whoosh
    if (params.active && !this.paused && nearT > 0.72 && v > 10 && t - this.lastTrafficWhoosh > 0.85) {
      this.lastTrafficWhoosh = t;
      this.burst(0.095 * nearT, 680, 0.28);
    }

    // Crisp exhaust deceleration pops & crackles
    if (
      params.engineOn &&
      params.active &&
      !this.paused &&
      params.decel &&
      rpm > 4000 &&
      t - this.lastDecelPop > 0.11 &&
      Math.random() < popChance
    ) {
      this.lastDecelPop = t;
      const popFreq =
        this.exhaustStyle === 'bass'
          ? 340 + Math.random() * 180
          : this.exhaustStyle === 'open_pipe'
          ? 860 + Math.random() * 720
          : this.exhaustStyle === 'short'
          ? 940 + Math.random() * 540
          : 720 + Math.random() * 440;
      const popVol =
        this.exhaustStyle === 'stock'
          ? 0.16
          : this.exhaustStyle === 'open_pipe'
          ? 0.42
          : 0.28;
      this.burst(popVol, popFreq, 0.11);
      if (this.exhaustStyle === 'open_pipe' || this.exhaustStyle === 'racing') {
        window.setTimeout(() => this.burst(popVol * 0.55, popFreq * 0.82, 0.09), 75);
      }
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

  public clutchClick(pressed: boolean): void {
    if (!this.ctx || !this.effectsBus || this.ctx.state !== 'running' || this.paused) return;
    // Mechanical spring cable pull (higher metallic zip) vs plate engage clunk (lower thud)
    if (pressed) {
      this.burst(0.11, 2200, 0.055);
    } else {
      this.burst(0.15, 780, 0.08);
    }
  }

  public distantHorn(kind: 'rickshaw' | 'car' | 'truck' = 'rickshaw'): void {
    if (!this.ctx || !this.ambientBus || this.ctx.state !== 'running' || this.paused) return;
    const now = this.ctx.currentTime;
    if (now - this.lastDistantHorn < 2.2) return;
    this.lastDistantHorn = now;

    const baseF = kind === 'rickshaw' ? 520 : kind === 'truck' ? 235 : 395;
    const ratio = kind === 'rickshaw' ? 1.18 : kind === 'truck' ? 1.25 : 1.24;
    const dur = kind === 'truck' ? 0.42 : 0.16;
    const beep = (offset: number, vol: number) => {
      if (!this.ctx || !this.ambientBus) return;
      const t = this.ctx.currentTime + offset;
      const oa = this.ctx.createOscillator();
      const ob = this.ctx.createOscillator();
      oa.type = 'sawtooth';
      ob.type = 'square';
      oa.frequency.value = baseF;
      ob.frequency.value = baseF * ratio;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = baseF * 2.1;
      f.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.02);
      g.gain.setValueAtTime(vol, t + dur - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      oa.connect(f);
      ob.connect(f);
      f.connect(g).connect(this.ambientBus);
      oa.start(t);
      ob.start(t);
      oa.stop(t + dur + 0.03);
      ob.stop(t + dur + 0.03);
    };
    beep(0, kind === 'truck' ? 0.055 : 0.042);
    if (kind === 'rickshaw' || kind === 'car') {
      beep(0.24, 0.034);
    }
  }

  public refuelChime(): void {
    if (!this.ctx || !this.effectsBus || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.effectsBus) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + i * 0.09);
      g.gain.linearRampToValueAtTime(0.11, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.28);
      osc.connect(g).connect(this.effectsBus);
      osc.start(t + i * 0.09);
      osc.stop(t + i * 0.09 + 0.3);
    });
  }

  public kickStartSound(success: boolean): void {
    this.unlock();
    if (!this.ctx || !this.effectsBus) return;
    // Ratchet spring zip -> piston compression thud -> double exhaust catch puff
    this.burst(0.26, 2100, 0.07);
    window.setTimeout(() => this.burst(0.32, 1300, 0.06), 45);
    window.setTimeout(() => this.burst(success ? 0.62 : 0.38, 220, success ? 0.26 : 0.16), 95);
    if (success) {
      window.setTimeout(() => this.burst(0.42, 340, 0.18), 195);
      window.setTimeout(() => this.burst(0.34, 460, 0.22), 295);
    }
  }

  public electricStartSound(): void {
    this.unlock();
    if (!this.ctx || !this.effectsBus || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(155, t);
    osc.frequency.linearRampToValueAtTime(248, t + 0.34);
    osc.frequency.linearRampToValueAtTime(195, t + 0.56);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 640;
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    osc.connect(f).connect(g).connect(this.effectsBus);
    osc.start(t);
    osc.stop(t + 0.64);
    window.setTimeout(() => this.burst(0.38, 360, 0.22), 450);
  }

  public shiftClick(): void {
    this.burst(0.28, 1520, 0.09);
  }

  public indicatorTick(): void {
    this.burst(0.085, 2900, 0.025);
  }

  public potholeThud(strength = 0.6): void {
    this.burst(Math.min(0.8, 0.28 + strength * 0.5), 195, 0.22);
  }

  public crashSound(severity = 0.8): void {
    const s = Math.max(0.25, Math.min(1, severity));
    this.burst(0.48 + s * 0.5, 480 + s * 320, 0.28 + s * 0.18);
  }

  public dispose(): void {
    try {
      this.ctx?.close();
    } catch {}
    this.ctx = null;
  }
}
