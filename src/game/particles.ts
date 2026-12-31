import * as THREE from 'three';
import { TexturePack } from './textures';
import { ExhaustVariant } from './types';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  rotSpeed: number;
  scale0: number;
  scale1: number;
  drag: number;
  buoyancy: number;
  turbAmp: number;
  turbFreq: number;
  turbPhase: number;
  fadeInFrac: number;
  baseOpacity: number;
  colorStart: THREE.Color;
  colorEnd: THREE.Color;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface SkidSlot {
  active: boolean;
  age: number;
  maxAge: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface PopSlot {
  active: boolean;
  life: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  scale0: number;
  scale1: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

const _camQuat = new THREE.Quaternion();
const _spinQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);

const EXHAUST_FLOW: Record<ExhaustVariant, { rateMult: number; velMult: number; sootMult: number; backfireChance: number }> = {
  stock: { rateMult: 0.90, velMult: 0.88, sootMult: 0.72, backfireChance: 0.0 },
  short: { rateMult: 1.12, velMult: 1.16, sootMult: 0.95, backfireChance: 0.25 },
  bass: { rateMult: 1.18, velMult: 0.98, sootMult: 1.02, backfireChance: 0.16 },
  racing: { rateMult: 1.26, velMult: 1.32, sootMult: 1.08, backfireChance: 0.45 },
  open_pipe: { rateMult: 1.38, velMult: 1.42, sootMult: 1.25, backfireChance: 0.68 },
};

function makePopGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0.0, 'rgba(255, 248, 220, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 168, 56, 0.88)');
  g.addColorStop(0.62, 'rgba(235, 76, 18, 0.34)');
  g.addColorStop(1.0, 'rgba(180, 30, 8, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Zero-GC dynamic particle & road decal pool:
 * - RPM- & throttle-reactive exhaust smoke plume (true 3D nozzle direction, pulse cadence,
 *   color/temperature transition, buoyancy, turbulence, cold-start vapor & decel backfire pop)
 * - Dirt shoulder dust plumes
 * - Rain spray mist trailing tyres
 * - Brake dust & wheelie touchdown puffs
 * - Persistent fading rubber tire skid-mark streaks
 */
export class ParticleSystem {
  public readonly group = new THREE.Group();
  private smokeSlots: ParticleSlot[] = [];
  private dustSlots: ParticleSlot[] = [];
  private popSlots: PopSlot[] = [];
  private skidSlots: SkidSlot[] = [];
  private smokeCursor = 0;
  private dustCursor = 0;
  private popCursor = 0;
  private skidCursor = 0;
  private sharedQuad: THREE.PlaneGeometry;
  private sharedSkidQuad: THREE.PlaneGeometry;
  private popTex: THREE.CanvasTexture;
  private smokeAccum = 0;
  private dustAccum = 0;
  private skidAccum = 0;
  private qualityScale = 1.0;

  // Dynamic thermal & combustion pulse state
  private engineWarmth = 0; // 0 = cold start, 1 = operating temp
  private pulsePhase = 0;
  private decelPopCooldown = 0;
  private prevRpmRatio = 0;

  public setQuality(scale: number): void {
    this.qualityScale = Math.max(0.25, Math.min(1.4, scale));
  }

  constructor(tex: TexturePack) {
    this.sharedQuad = new THREE.PlaneGeometry(1, 1);
    this.sharedSkidQuad = new THREE.PlaneGeometry(0.18, 0.72);
    this.sharedSkidQuad.rotateX(-Math.PI / 2);
    this.popTex = makePopGlowTexture();

    const makePool = (count: number, defaultColor: number): ParticleSlot[] => {
      const arr: ParticleSlot[] = [];
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
          map: tex.smokeSprite,
          color: defaultColor,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(this.sharedQuad, mat);
        mesh.visible = false;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        arr.push({
          active: false,
          life: 0,
          maxLife: 1,
          px: 0,
          py: 0,
          pz: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          rot: 0,
          rotSpeed: 0,
          scale0: 0.12,
          scale1: 0.75,
          drag: 1.8,
          buoyancy: 0.3,
          turbAmp: 0.12,
          turbFreq: 3.0,
          turbPhase: 0,
          fadeInFrac: 0.1,
          baseOpacity: 0.25,
          colorStart: new THREE.Color(defaultColor),
          colorEnd: new THREE.Color(defaultColor),
          mesh,
          mat,
        });
      }
      return arr;
    };

    this.smokeSlots = makePool(120, 0xe8eaef);
    this.dustSlots = makePool(110, 0xb89d72);

    // Subtle additive glow pool for open-pipe / racing decel & high-RPM shift pops
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.popTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedQuad, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.popSlots.push({
        active: false,
        life: 0,
        maxLife: 0.09,
        px: 0,
        py: 0,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale0: 0.08,
        scale1: 0.28,
        mesh,
        mat,
      });
    }

    for (let i = 0; i < 140; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex.skidTex,
        color: 0x0d0e11,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.sharedSkidQuad, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.skidSlots.push({ active: false, age: 0, maxAge: 14, mesh, mat });
    }
  }

  private spawn(
    slots: ParticleSlot[],
    cursorRef: 'smoke' | 'dust',
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale0: number,
    scale1: number,
    maxLife: number,
    colorStartHex: number,
    colorEndHex: number,
    opacity: number,
    drag = 1.8,
    buoyancy = 0.28,
    turbAmp = 0.14,
    fadeInFrac = 0.09
  ): void {
    const idx = cursorRef === 'smoke' ? this.smokeCursor++ % slots.length : this.dustCursor++ % slots.length;
    const s = slots[idx];
    s.active = true;
    s.life = 0;
    s.maxLife = maxLife;
    s.px = x;
    s.py = y;
    s.pz = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.rot = Math.random() * Math.PI * 2;
    s.rotSpeed = (Math.random() - 0.5) * 2.4;
    s.scale0 = scale0;
    s.scale1 = scale1;
    s.drag = drag;
    s.buoyancy = buoyancy;
    s.turbAmp = turbAmp;
    s.turbFreq = 2.6 + Math.random() * 2.8;
    s.turbPhase = Math.random() * Math.PI * 2;
    s.fadeInFrac = fadeInFrac;
    s.baseOpacity = opacity;
    s.colorStart.setHex(colorStartHex);
    s.colorEnd.setHex(colorEndHex);
    s.mat.color.copy(s.colorStart);
    s.mat.opacity = 0;
    s.mesh.position.set(x, y, z);
    s.mesh.scale.setScalar(scale0);
    s.mesh.visible = true;
  }

  private spawnPopFlash(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    intensity: number
  ): void {
    const p = this.popSlots[this.popCursor++ % this.popSlots.length];
    p.active = true;
    p.life = 0;
    p.maxLife = 0.065 + Math.random() * 0.04;
    p.px = x + dx * 0.04;
    p.py = y + dy * 0.04;
    p.pz = z + dz * 0.04;
    const spd = 1.6 + intensity * 1.9;
    p.vx = dx * spd;
    p.vy = dy * spd;
    p.vz = dz * spd;
    p.scale0 = 0.09 + intensity * 0.06;
    p.scale1 = 0.22 + intensity * 0.14;
    p.mat.opacity = Math.min(0.95, 0.52 + intensity * 0.42);
    p.mat.color.setHex(Math.random() < 0.35 ? 0xffd394 : 0xffa652);
    p.mesh.position.set(p.px, p.py, p.pz);
    p.mesh.scale.setScalar(p.scale0);
    p.mesh.visible = true;
  }

  public emitKickSmoke(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    isCold = true
  ): void {
    const count = isCold ? 9 : 6;
    for (let i = 0; i < count; i++) {
      const spd = 1.1 + Math.random() * 2.1;
      const spread = 0.42;
      this.spawn(
        this.smokeSlots,
        'smoke',
        x + (Math.random() - 0.5) * 0.035,
        y + (Math.random() - 0.5) * 0.035,
        z + (Math.random() - 0.5) * 0.035,
        dirX * spd + (Math.random() - 0.5) * spread,
        dirY * spd + 0.25 + Math.random() * 0.4,
        dirZ * spd + (Math.random() - 0.5) * spread,
        0.08 + Math.random() * 0.04,
        0.58 + Math.random() * 0.36,
        0.85 + Math.random() * 0.55,
        isCold ? 0xd8dfe8 : 0xc8cdd4,
        0xf0f4f8,
        isCold ? 0.48 : 0.38,
        2.3,
        0.48,
        0.22,
        0.07
      );
    }
  }

  public emitShiftPop(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    intensity: number,
    exhaustStyle: ExhaustVariant = 'stock'
  ): void {
    const flow = EXHAUST_FLOW[exhaustStyle];
    const puffCount = Math.max(2, Math.round((2 + intensity * 3) * this.qualityScale));
    for (let i = 0; i < puffCount; i++) {
      const spd = (2.2 + intensity * 3.4 + Math.random() * 1.4) * flow.velMult;
      this.spawn(
        this.smokeSlots,
        'smoke',
        x,
        y,
        z,
        dirX * spd + (Math.random() - 0.5) * 0.42,
        dirY * spd + 0.14 + (Math.random() - 0.5) * 0.26,
        dirZ * spd + (Math.random() - 0.5) * 0.42,
        0.09,
        0.56 + intensity * 0.28,
        0.42 + Math.random() * 0.26,
        0x7e838c,
        0xcfd4dc,
        Math.min(0.46, 0.24 + intensity * 0.20),
        2.8,
        0.34,
        0.25,
        0.05
      );
    }
    if (flow.backfireChance > 0 && Math.random() < flow.backfireChance * Math.min(1, intensity + 0.2)) {
      this.spawnPopFlash(x, y, z, dirX, dirY, dirZ, intensity);
    }
  }

  public emitLandingDust(x: number, y: number, z: number, intensity: number): void {
    const n = Math.min(8, Math.max(3, Math.round(intensity * 7)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      this.spawn(
        this.dustSlots,
        'dust',
        x + Math.cos(a) * 0.14,
        y + 0.06,
        z + Math.sin(a) * 0.14,
        Math.cos(a) * (0.9 + Math.random() * 0.8),
        0.35 + Math.random() * 0.55,
        Math.sin(a) * (0.9 + Math.random() * 0.8),
        0.16,
        0.78,
        0.55 + Math.random() * 0.35,
        0xb3a58c,
        0xcec4b0,
        0.34 * Math.min(1, intensity),
        1.9,
        0.18,
        0.12,
        0.08
      );
    }
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    opts: {
      exhaustPos: THREE.Vector3;
      exhDirX?: number;
      exhDirY?: number;
      exhDirZ?: number;
      rearTireX: number;
      rearTireY: number;
      rearTireZ: number;
      frontTireX: number;
      frontTireY: number;
      frontTireZ: number;
      yaw: number;
      fx: number;
      fz: number;
      speedMs: number;
      throttle: number;
      rpmRatio: number;
      engineOn: boolean;
      exhaustStyle?: ExhaustVariant;
      richnessMult?: number;
      decel?: boolean;
      coolAir?: boolean;
      onRoad: boolean;
      rain: boolean;
      brakingHard: boolean;
      brakeRear: boolean;
    }
  ): void {
    _camQuat.copy(camera.quaternion);
    const absSpd = Math.abs(opts.speedMs);
    const exStyle: ExhaustVariant = opts.exhaustStyle ?? 'stock';
    const flow = EXHAUST_FLOW[exStyle];
    const rich = opts.richnessMult ?? 1.0;

    // True muffler exit axis (fallback to horizontal rearward if not provided)
    const edx = opts.exhDirX ?? -opts.fx;
    const edy = opts.exhDirY ?? 0.14;
    const edz = opts.exhDirZ ?? -opts.fz;

    // Update engine thermal warmth (cold engine emits denser white vapor!)
    if (opts.engineOn) {
      const heatRate = 0.032 + opts.throttle * 0.05 + opts.rpmRatio * 0.04;
      this.engineWarmth = Math.min(1, this.engineWarmth + dt * heatRate);
    } else {
      this.engineWarmth = Math.max(0, this.engineWarmth - dt * 0.018);
    }
    this.decelPopCooldown = Math.max(0, this.decelPopCooldown - dt);

    // 1. Dynamic Throttle- & RPM-Reactive Exhaust Smoke Plume
    if (opts.engineOn) {
      const thr = THREE.MathUtils.clamp(opts.throttle, 0, 1);
      const rpmR = THREE.MathUtils.clamp(opts.rpmRatio, 0, 1);
      const coldFactor = 1 - this.engineWarmth;
      const coolAirBoost = opts.coolAir ? 1.32 : opts.rain ? 1.25 : 1.0;

      // Single-cylinder exhaust pulse oscillation (distinct puff rhythm at idle, continuous jet at high RPM)
      const pulseHz = 4.5 + rpmR * 22.0;
      this.pulsePhase += dt * pulseHz * Math.PI * 2;
      const pulseMod = 0.65 + 0.35 * Math.sin(this.pulsePhase);

      // Continuous emission rate scaling smoothly across idle → light cruise → heavy throttle → redline
      const baseIdleRate = 4.2 + coldFactor * 5.2;
      const loadRate = Math.pow(thr, 1.12) * 19.0;
      const rpmRate = Math.pow(rpmR, 1.45) * (10.5 + thr * 14.0);
      const emitRate =
        (baseIdleRate + loadRate + rpmRate) *
        flow.rateMult *
        Math.min(1.4, rich) *
        coolAirBoost *
        this.qualityScale *
        (thr < 0.15 ? 0.65 + pulseMod * 0.65 : 1.0);

      this.smokeAccum += dt * emitRate;
      while (this.smokeAccum >= 1) {
        this.smokeAccum -= 1;

        // Soot intensity rises smoothly with throttle load, high RPM, and rich carb/tune
        const loadIntensity = THREE.MathUtils.clamp(
          (thr * 0.68 + Math.pow(rpmR, 1.6) * 0.45) * flow.sootMult * rich,
          0,
          1
        );

        // Jet velocity along exact muffler exit direction scales dynamically with RPM & throttle
        const ejectSpd =
          (0.65 + rpmR * 3.1 + thr * 2.2) *
          flow.velMult *
          (0.88 + Math.random() * 0.24);
        const coneSpread = THREE.MathUtils.lerp(0.28, 0.56, Math.max(thr, rpmR * 0.8));

        // Carry a gentle fraction of forward bike speed so smoke trails realistically past the tyre
        const inheritBike = Math.min(0.45, 0.16 + absSpd * 0.012);
        const vx = edx * ejectSpd + opts.fx * opts.speedMs * inheritBike + (Math.random() - 0.5) * coneSpread;
        const vy = edy * ejectSpd + (0.08 + Math.random() * 0.16) * (0.6 + coldFactor * 0.7);
        const vz = edz * ejectSpd + opts.fz * opts.speedMs * inheritBike + (Math.random() - 0.5) * coneSpread;

        // Color & opacity shift: cool crisp vapor on cold idle -> rich warm grey-charcoal on hard throttle/redline
        let cStart = 0xeaf0f6;
        let cEnd = 0xf4f7fa;
        if (loadIntensity > 0.28) {
          // Interpolate smoothly toward richer warm-soot core at high throttle/RPM
          const darkT = THREE.MathUtils.smoothstep(loadIntensity, 0.25, 0.95);
          cStart = new THREE.Color(0xe3e7ec).lerp(new THREE.Color(0x6b7079), darkT).getHex();
          cEnd = new THREE.Color(0xedf0f4).lerp(new THREE.Color(0xb8bec7), darkT * 0.75).getHex();
        } else if (coldFactor > 0.35 || opts.coolAir) {
          cStart = 0xdce6f2;
          cEnd = 0xf2f6fa;
        }

        const scale0 = THREE.MathUtils.lerp(0.065, 0.125, Math.max(thr * 0.8, rpmR * 0.7));
        const scale1 = THREE.MathUtils.lerp(0.32, 0.78, Math.max(thr * 0.75, rpmR * 0.65, coldFactor * 0.45)) * (1 + Math.random() * 0.22);
        const life = THREE.MathUtils.lerp(0.95, 0.46, Math.min(1, rpmR * 0.7 + absSpd / 45));
        const baseOp = THREE.MathUtils.clamp(
          (0.11 + coldFactor * 0.14 + loadIntensity * 0.24) * (opts.coolAir ? 1.18 : 1.0) * (0.85 + Math.random() * 0.3),
          0.08,
          0.42
        );
        const drag = THREE.MathUtils.lerp(1.5, 3.0, Math.max(rpmR, absSpd / 35));
        const buoyancy = THREE.MathUtils.lerp(0.56, 0.22, Math.min(1, absSpd / 28));
        const turbAmp = THREE.MathUtils.lerp(0.10, 0.34, Math.max(thr, rpmR * 0.8));

        this.spawn(
          this.smokeSlots,
          'smoke',
          opts.exhaustPos.x + (Math.random() - 0.5) * 0.024,
          opts.exhaustPos.y + (Math.random() - 0.5) * 0.024,
          opts.exhaustPos.z + (Math.random() - 0.5) * 0.024,
          vx,
          vy,
          vz,
          scale0,
          scale1,
          life,
          cStart,
          cEnd,
          baseOp,
          drag,
          buoyancy,
          turbAmp,
          0.08
        );
      }

      // Authentic deceleration crackle puff & rare subtle backfire flash when snapping off high RPM
      if (
        (opts.decel || (this.prevRpmRatio > 0.72 && rpmR < this.prevRpmRatio - 0.04 && thr < 0.14)) &&
        rpmR > 0.52 &&
        this.decelPopCooldown <= 0
      ) {
        this.decelPopCooldown = 0.26 + Math.random() * 0.25;
        this.emitShiftPop(
          opts.exhaustPos.x,
          opts.exhaustPos.y,
          opts.exhaustPos.z,
          edx,
          edy,
          edz,
          THREE.MathUtils.clamp((rpmR - 0.45) * 1.4, 0.25, 1.0),
          exStyle
        );
      }
      this.prevRpmRatio = rpmR;
    } else {
      this.prevRpmRatio = 0;
    }

    // 2. Dirt shoulder dust OR rain spray mist trailing tyres
    if ((!opts.onRoad && absSpd > 2.2) || (opts.rain && absSpd > 4.5) || (opts.brakingHard && absSpd > 5.0)) {
      const rate = (opts.rain ? 28 : !opts.onRoad ? 24 : 14) * this.qualityScale;
      this.dustAccum += dt * rate;
      while (this.dustAccum >= 1) {
        this.dustAccum -= 1;
        const col = opts.rain ? 0xd4e4f2 : !opts.onRoad ? 0xb59568 : 0x6b6f75;
        const colEnd = opts.rain ? 0xeaf2fa : !opts.onRoad ? 0xd4be9a : 0x9aa0a8;
        const op = opts.rain ? 0.24 : !opts.onRoad ? Math.min(0.42, 0.16 + absSpd * 0.014) : 0.20;
        const spread = opts.rain ? 0.38 : 0.58;
        this.spawn(
          this.dustSlots,
          'dust',
          opts.rearTireX + (Math.random() - 0.5) * 0.16,
          opts.rearTireY + 0.06,
          opts.rearTireZ + (Math.random() - 0.5) * 0.16,
          -opts.fx * (0.8 + absSpd * 0.1) + (Math.random() - 0.5) * spread,
          opts.rain ? 0.45 + Math.random() * 0.65 : 0.28 + Math.random() * 0.42,
          -opts.fz * (0.8 + absSpd * 0.1) + (Math.random() - 0.5) * spread,
          opts.rain ? 0.16 : 0.22,
          opts.rain ? 0.92 : 1.15,
          opts.rain ? 0.48 : 0.85,
          col,
          colEnd,
          op,
          1.7,
          opts.rain ? 0.3 : 0.12,
          0.16,
          0.07
        );
      }
    }

    // 3. Persistent fading tire skid marks under hard braking
    if ((opts.brakingHard || opts.brakeRear) && absSpd > 4.2 && opts.onRoad) {
      this.skidAccum += dt * Math.min(36, absSpd * 1.9) * Math.max(0.4, this.qualityScale);
      while (this.skidAccum >= 1) {
        this.skidAccum -= 1;
        const sk = this.skidSlots[this.skidCursor++ % this.skidSlots.length];
        sk.active = true;
        sk.age = 0;
        sk.maxAge = 16;
        sk.mesh.position.set(opts.rearTireX, opts.rearTireY + 0.024, opts.rearTireZ);
        sk.mesh.rotation.set(0, opts.yaw, 0);
        sk.mat.opacity = opts.brakingHard ? 0.62 : 0.36;
        sk.mesh.visible = true;
      }
    }

    // Advance billboard particle pools (smooth fade-in, color cooling, heat buoyancy, swirl & spin)
    const stepPool = (slots: ParticleSlot[]) => {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (!s.active) continue;
        s.life += dt;
        if (s.life >= s.maxLife) {
          s.active = false;
          s.mesh.visible = false;
          continue;
        }
        const t = s.life / s.maxLife;
        const damp = Math.max(0, 1 - dt * s.drag);
        s.vx *= damp;
        s.vz *= damp;
        s.vy += s.buoyancy * dt;

        // Subtle organic swirl turbulence
        const swirl = Math.sin(s.life * s.turbFreq + s.turbPhase) * s.turbAmp;
        const swirlZ = Math.cos(s.life * (s.turbFreq * 0.85) + s.turbPhase) * s.turbAmp;
        s.px += (s.vx + swirl) * dt;
        s.py += s.vy * dt;
        s.pz += (s.vz + swirlZ) * dt;

        s.rot += s.rotSpeed * dt;
        s.mesh.position.set(s.px, s.py, s.pz);
        _spinQuat.setFromAxisAngle(_zAxis, s.rot);
        s.mesh.quaternion.copy(_camQuat).multiply(_spinQuat);

        // Rapid initial jet expansion, then gentle ambient dispersion
        const growT = 1 - Math.pow(1 - t, 1.55);
        const sc = s.scale0 + (s.scale1 - s.scale0) * growT;
        s.mesh.scale.setScalar(sc);

        // Smooth color evolution from core tone -> light wispy dissipation tone
        s.mat.color.copy(s.colorStart).lerp(s.colorEnd, t);

        // Smooth fade-in then squared fade-out so puffs never pop in harshly
        const fadeIn = t < s.fadeInFrac ? t / Math.max(0.001, s.fadeInFrac) : 1;
        const fadeOut = (1 - t) * (1 - t);
        s.mat.opacity = s.baseOpacity * fadeIn * fadeOut;
      }
    };
    stepPool(this.smokeSlots);
    stepPool(this.dustSlots);

    // Advance quick additive backfire pop flashes
    for (let i = 0; i < this.popSlots.length; i++) {
      const p = this.popSlots[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      p.mesh.position.set(p.px, p.py, p.pz);
      p.mesh.quaternion.copy(_camQuat);
      p.mesh.scale.setScalar(p.scale0 + (p.scale1 - p.scale0) * t);
      p.mat.opacity = (1 - t) * (1 - t) * 0.92;
    }

    for (let i = 0; i < this.skidSlots.length; i++) {
      const sk = this.skidSlots[i];
      if (!sk.active) continue;
      sk.age += dt;
      if (sk.age >= sk.maxAge) {
        sk.active = false;
        sk.mesh.visible = false;
        continue;
      }
      if (sk.age > sk.maxAge * 0.65) {
        const f = 1 - (sk.age - sk.maxAge * 0.65) / (sk.maxAge * 0.35);
        sk.mat.opacity = Math.min(sk.mat.opacity, 0.55 * f);
      }
    }
  }

  public reset(): void {
    this.smokeSlots.forEach((s) => {
      s.active = false;
      s.mesh.visible = false;
    });
    this.dustSlots.forEach((s) => {
      s.active = false;
      s.mesh.visible = false;
    });
    this.popSlots.forEach((p) => {
      p.active = false;
      p.mesh.visible = false;
    });
    this.skidSlots.forEach((sk) => {
      sk.active = false;
      sk.mesh.visible = false;
    });
    this.prevRpmRatio = 0;
  }

  public dispose(): void {
    this.sharedQuad.dispose();
    this.sharedSkidQuad.dispose();
    this.popTex.dispose();
    this.smokeSlots.forEach((s) => s.mat.dispose());
    this.dustSlots.forEach((s) => s.mat.dispose());
    this.popSlots.forEach((p) => p.mat.dispose());
    this.skidSlots.forEach((sk) => sk.mat.dispose());
  }
}
