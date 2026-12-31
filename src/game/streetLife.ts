import * as THREE from 'three';

const STREET_PHRASES = [
  'Oye ustaad!',
  'Side de bhai!',
  'Chai garam hai!',
  'Horn do bhai!',
  'Aaram se chalo!',
  'Gali aagay khuli hai',
  'Sardar ji, ek cup!',
  'Aagay traffic hai!',
  'Assalam-o-Alaikum!',
  'Kya weather hai!',
];

const WHEELIE_PHRASES = [
  'Wah ustad wheelie!',
  'MashaAllah kya shot!',
  'Pindi boy!',
  'Oye hoye 125!',
  'Bas kar gir jaye ga!',
  'Kamaal balance hai!',
];

const SPEED_PHRASES = [
  'Kya awaaz hai silencer ki!',
  'Rocket aa gaya!',
  'Bhaag 125 bhaag!',
  'Heavy rider!',
];

const FUEL_PHRASES = [
  'Tank full kar do!',
  'Petrol taaza hai!',
  'Chalo highway pe!',
];

interface BubbleSlot {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mat: THREE.SpriteMaterial;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

export class StreetLifeSystem {
  private readonly group = new THREE.Group();
  private readonly slots: BubbleSlot[] = [];
  private cooldown = 2.8;
  private wheelieCooldown = 0;
  private speedCooldown = 0;
  private lastPhrase = '';

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    // Pool 4 reusable 3D speech-bubble billboard sprites (zero per-spawn allocations!)
    for (let i = 0; i < 4; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.scale.set(4.6, 1.15, 1);
      this.group.add(sprite);
      this.slots.push({
        sprite,
        canvas,
        ctx,
        tex,
        mat,
        life: 0,
        maxLife: 3.4,
        vx: 0,
        vy: 0.45,
        vz: 0,
      });
    }
  }

  private pickPhrase(list: string[]): string {
    if (list.length <= 1) return list[0] ?? 'Oye ustaad!';
    let choice = list[Math.floor(Math.random() * list.length)];
    for (let i = 0; i < 4 && choice === this.lastPhrase; i++) {
      choice = list[Math.floor(Math.random() * list.length)];
    }
    this.lastPhrase = choice;
    return choice;
  }

  private drawBubble(slot: BubbleSlot, text: string, accent: string): void {
    const g = slot.ctx;
    const w = slot.canvas.width;
    const h = slot.canvas.height;
    g.clearRect(0, 0, w, h);

    // Measure text to size rounded speech pill tightly
    g.font = 'bold 34px "Plus Jakarta Sans", system-ui, sans-serif';
    const tw = Math.min(w - 56, Math.max(180, g.measureText(text).width));
    const bw = tw + 48;
    const bh = 68;
    const bx = (w - bw) * 0.5;
    const by = 18;
    const r = 22;

    // Subtle dark glass speech bubble with colored edge
    g.fillStyle = 'rgba(12, 16, 22, 0.88)';
    g.strokeStyle = accent;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(bx + r, by);
    g.lineTo(bx + bw - r, by);
    g.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
    g.lineTo(bx + bw, by + bh - r);
    g.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
    g.lineTo(w * 0.5 + 14, by + bh);
    g.lineTo(w * 0.5, by + bh + 20);
    g.lineTo(w * 0.5 - 14, by + bh);
    g.lineTo(bx + r, by + bh);
    g.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
    g.lineTo(bx, by + r);
    g.quadraticCurveTo(bx, by, bx + r, by);
    g.closePath();
    g.fill();
    g.stroke();

    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w * 0.5, by + bh * 0.5 + 1, tw + 8);
    slot.tex.needsUpdate = true;
  }

  public spawn(
    text: string,
    x: number,
    y: number,
    z: number,
    accent = '#f59e0b',
    maxLife = 3.2
  ): void {
    const slot = this.slots.find((s) => s.life <= 0) ?? this.slots[0];
    this.drawBubble(slot, text, accent);
    slot.sprite.position.set(x, y, z);
    slot.sprite.visible = true;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.vx = (Math.random() - 0.5) * 0.25;
    slot.vy = 0.52;
    slot.vz = (Math.random() - 0.5) * 0.25;
    slot.mat.opacity = 0;
  }

  public update(params: {
    dt: number;
    active: boolean;
    px: number;
    pz: number;
    yaw: number;
    speedKmh: number;
    wheelieActive: boolean;
    nearTraffic: number;
    nearPetrol: boolean;
    nearChaiHotel: boolean;
    onHornCue: (kind: 'rickshaw' | 'car' | 'truck') => void;
  }): void {
    const { dt } = params;

    // Animate active floating 3D bubbles
    for (const s of this.slots) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.sprite.visible = false;
        s.mat.opacity = 0;
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      const fadeIn = Math.min(1, p / 0.14);
      const fadeOut = Math.min(1, (1 - p) / 0.28);
      s.mat.opacity = fadeIn * fadeOut * 0.94;
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
    }

    if (!params.active) return;

    this.cooldown -= dt;
    this.wheelieCooldown = Math.max(0, this.wheelieCooldown - dt);
    this.speedCooldown = Math.max(0, this.speedCooldown - dt);

    const fwdX = -Math.sin(params.yaw);
    const fwdZ = -Math.cos(params.yaw);
    const rightX = Math.cos(params.yaw);
    const rightZ = -Math.sin(params.yaw);
    const side = Math.random() < 0.5 ? -1 : 1;

    // 1. Roadside / Chai Hotel / Bazaar callouts
    if (params.wheelieActive && this.wheelieCooldown <= 0) {
      this.wheelieCooldown = 7.5;
      this.cooldown = Math.max(this.cooldown, 3.5);
      const bx = params.px + fwdX * 11 + rightX * side * 6.5;
      const bz = params.pz + fwdZ * 11 + rightZ * side * 6.5;
      this.spawn(this.pickPhrase(WHEELIE_PHRASES), bx, 3.4, bz, '#f59e0b', 3.4);
      params.onHornCue('rickshaw');
      return;
    }

    if (params.speedKmh > 92 && this.speedCooldown <= 0) {
      this.speedCooldown = 11.0;
      this.cooldown = Math.max(this.cooldown, 4.0);
      const bx = params.px + fwdX * 16 + rightX * side * 7.5;
      const bz = params.pz + fwdZ * 16 + rightZ * side * 7.5;
      this.spawn(this.pickPhrase(SPEED_PHRASES), bx, 3.6, bz, '#38bdf8', 3.0);
      return;
    }

    if (this.cooldown <= 0) {
      if (params.nearPetrol) {
        this.spawn(this.pickPhrase(FUEL_PHRASES), 315, 4.4, -318, '#22c55e', 3.6);
        this.cooldown = 10;
      } else if (params.nearChaiHotel) {
        this.spawn('Chai garam, paratha tayyar!', 18, 4.5, 365, '#f59e0b', 3.8);
        this.cooldown = 11;
      } else {
        const bx = params.px + fwdX * (10 + Math.random() * 12) + rightX * side * (6 + Math.random() * 3.5);
        const bz = params.pz + fwdZ * (10 + Math.random() * 12) + rightZ * side * (6 + Math.random() * 3.5);
        this.spawn(this.pickPhrase(STREET_PHRASES), bx, 3.3, bz, '#e2e8f0', 3.4);
        this.cooldown = 5.5 + Math.random() * 5.0;
        if (params.nearTraffic > 0.25 || Math.random() < 0.55) {
          const r = Math.random();
          params.onHornCue(r < 0.45 ? 'rickshaw' : r < 0.78 ? 'car' : 'truck');
        }
      }
    }
  }

  public dispose(): void {
    for (const s of this.slots) {
      s.tex.dispose();
      s.mat.dispose();
    }
    this.group.parent?.remove(this.group);
  }
}
