import * as THREE from 'three';
import { TexturePack } from './textures';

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
  scale0: number;
  scale1: number;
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

const _camQuat = new THREE.Quaternion();

/**
 * Zero-GC dynamic particle & road decal pool:
 * - Exhaust smoke puffs (cold/kick start & revving)
 * - Dirt shoulder dust plumes
 * - Rain spray mist trailing both tyres
 * - Brake dust & wheelie touchdown puffs
 * - Persistent fading rubber tire skid-mark streaks
 */
export class ParticleSystem {
  public readonly group = new THREE.Group();
  private smokeSlots: ParticleSlot[] = [];
  private dustSlots: ParticleSlot[] = [];
  private skidSlots: SkidSlot[] = [];
  private smokeCursor = 0;
  private dustCursor = 0;
  private skidCursor = 0;
  private sharedQuad: THREE.PlaneGeometry;
  private sharedSkidQuad: THREE.PlaneGeometry;
  private smokeAccum = 0;
  private dustAccum = 0;
  private skidAccum = 0;

  constructor(tex: TexturePack) {
    this.sharedQuad = new THREE.PlaneGeometry(1, 1);
    this.sharedSkidQuad = new THREE.PlaneGeometry(0.18, 0.72);
    this.sharedSkidQuad.rotateX(-Math.PI / 2);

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
          scale0: 0.15,
          scale1: 0.8,
          mesh,
          mat,
        });
      }
      return arr;
    };

    this.smokeSlots = makePool(72, 0xe8eaef);
    this.dustSlots = makePool(110, 0xb89d72);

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
    colorHex: number,
    opacity: number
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
    s.scale0 = scale0;
    s.scale1 = scale1;
    s.mat.color.setHex(colorHex);
    s.mat.opacity = opacity;
    s.mat.userData.baseOpacity = opacity;
    s.mesh.position.set(x, y, z);
    s.mesh.scale.setScalar(scale0);
    s.mesh.visible = true;
  }

  public emitKickSmoke(x: number, y: number, z: number, fx: number, fz: number): void {
    for (let i = 0; i < 6; i++) {
      this.spawn(
        this.smokeSlots,
        'smoke',
        x + (Math.random() - 0.5) * 0.04,
        y + (Math.random() - 0.5) * 0.04,
        z + (Math.random() - 0.5) * 0.04,
        -fx * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.5,
        0.35 + Math.random() * 0.45,
        -fz * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.5,
        0.10,
        0.62 + Math.random() * 0.25,
        0.75 + Math.random() * 0.55,
        0xf0f3f7,
        0.52
      );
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
        0.34 * Math.min(1, intensity)
      );
    }
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    opts: {
      exhaustPos: THREE.Vector3;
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
      onRoad: boolean;
      rain: boolean;
      brakingHard: boolean;
      brakeRear: boolean;
    }
  ): void {
    _camQuat.copy(camera.quaternion);
    const absSpd = Math.abs(opts.speedMs);

    // 1. Exhaust smoke puffs (richer on cold idle & heavy throttle revving)
    if (opts.engineOn) {
      const rate = opts.throttle > 0.35 ? 18 + opts.rpmRatio * 14 : 5.5;
      this.smokeAccum += dt * rate;
      while (this.smokeAccum >= 1) {
        this.smokeAccum -= 1;
        const revving = opts.throttle > 0.4;
        const pushBack = revving ? 2.6 + absSpd * 0.14 : 0.75 + absSpd * 0.08;
        this.spawn(
          this.smokeSlots,
          'smoke',
          opts.exhaustPos.x,
          opts.exhaustPos.y,
          opts.exhaustPos.z,
          -opts.fx * pushBack + (Math.random() - 0.5) * 0.32,
          0.26 + Math.random() * 0.25 + (revving ? 0.18 : 0),
          -opts.fz * pushBack + (Math.random() - 0.5) * 0.32,
          revving ? 0.11 : 0.08,
          revving ? 0.58 : 0.38,
          revving ? 0.65 : 0.85,
          revving ? 0xd2d6dc : 0xeef1f5,
          revving ? 0.26 : 0.16
        );
      }
    }

    // 2. Dirt shoulder dust OR rain spray mist trailing tyres
    if ((!opts.onRoad && absSpd > 2.2) || (opts.rain && absSpd > 4.5) || (opts.brakingHard && absSpd > 5.0)) {
      const rate = opts.rain ? 28 : !opts.onRoad ? 24 : 14;
      this.dustAccum += dt * rate;
      while (this.dustAccum >= 1) {
        this.dustAccum -= 1;
        const col = opts.rain ? 0xd4e4f2 : !opts.onRoad ? 0xb59568 : 0x6b6f75;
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
          op
        );
      }
    }

    // 3. Persistent fading tire skid marks under hard braking
    if ((opts.brakingHard || opts.brakeRear) && absSpd > 4.2 && opts.onRoad) {
      this.skidAccum += dt * Math.min(36, absSpd * 1.9);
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

    // Advance particles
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
        s.px += s.vx * dt;
        s.py += s.vy * dt;
        s.pz += s.vz * dt;
        s.vx *= 1 - dt * 1.6;
        s.vz *= 1 - dt * 1.6;
        s.mesh.position.set(s.px, s.py, s.pz);
        s.mesh.quaternion.copy(_camQuat);
        const sc = s.scale0 + (s.scale1 - s.scale0) * t;
        s.mesh.scale.setScalar(sc);
        const base = (s.mat.userData.baseOpacity as number) || 0.3;
        s.mat.opacity = base * (1 - t) * (1 - t);
      }
    };
    stepPool(this.smokeSlots);
    stepPool(this.dustSlots);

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
    this.skidSlots.forEach((sk) => {
      sk.active = false;
      sk.mesh.visible = false;
    });
  }

  public dispose(): void {
    this.sharedQuad.dispose();
    this.sharedSkidQuad.dispose();
    this.smokeSlots.forEach((s) => s.mat.dispose());
    this.dustSlots.forEach((s) => s.mat.dispose());
    this.skidSlots.forEach((sk) => sk.mat.dispose());
  }
}
