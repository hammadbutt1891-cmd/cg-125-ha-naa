import * as THREE from 'three';
import { PaintVariant } from './types';

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: {
    srgb?: boolean;
    repeat?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
  } = {}
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  if (opts.repeat || opts.repeatX || opts.repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.needsUpdate = true;
  return tex;
}

export interface TexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  groundMap: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  tireMap: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  seatMap: THREE.CanvasTexture;
  seatBump: THREE.CanvasTexture;
  seatRearLogo: THREE.CanvasTexture;
  tankSticker: THREE.CanvasTexture;
  forkBadge: THREE.CanvasTexture;
  plateTex: THREE.CanvasTexture;
  headlightGlass: THREE.CanvasTexture;
  gripBump: THREE.CanvasTexture;
  shopWalls: THREE.CanvasTexture[];
  houseWalls: THREE.CanvasTexture[];
  barrierMap: THREE.CanvasTexture;
  skyMorning: THREE.CanvasTexture;
  skyGolden: THREE.CanvasTexture;
  skyDay: THREE.CanvasTexture;
  skyOvercast: THREE.CanvasTexture;
  skyNight: THREE.CanvasTexture;
  foliageTex: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  distanceSigns: THREE.CanvasTexture[];
  signTextures: THREE.CanvasTexture[];
  petrolFascia: THREE.CanvasTexture;
  switchLeftTex: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  billboards: THREE.CanvasTexture[];
  drainTex: THREE.CanvasTexture;
  mudFlapTex: THREE.CanvasTexture;
  lampPoolTex: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  skidTex: THREE.CanvasTexture;
  carPlateTex: THREE.CanvasTexture;
  plateFor: (province: 'punjab' | 'islamabad' | 'sindh', bikeBadge: string) => THREE.CanvasTexture;
  bikeTankDecal: (paint: PaintVariant, brand: string, accentA: string, accentB: string, sticker: 'factory' | 'racing' | 'retro' | 'clean', side: -1 | 1) => THREE.CanvasTexture;
  bikeSideDecal: (paint: PaintVariant, badge: string, accentA: string, accentB: string, sticker: 'factory' | 'racing' | 'retro' | 'clean', side: -1 | 1) => THREE.CanvasTexture;
  tankDecal: (paint: PaintVariant, side?: -1 | 1) => THREE.CanvasTexture;
  sideDecal: (paint: PaintVariant, side?: -1 | 1) => THREE.CanvasTexture;
  dispose: () => void;
}

function buildSkyTexture(
  stops: Array<[number, string]>,
  sunY: number,
  sunCol: string,
  cloudAlpha: number,
  isNight = false
): THREE.CanvasTexture {
  return makeCanvasTexture(
    1024,
    512,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      for (const [pos, col] of stops) grad.addColorStop(pos, col);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle starfield on night sky dome
      if (isNight) {
        const srng = seededRng(7331);
        for (let i = 0; i < 280; i++) {
          const sx = srng() * w;
          const sy = srng() * h * 0.44;
          const r = 0.5 + srng() * 1.4;
          const alpha = 0.25 + srng() * 0.7;
          ctx.fillStyle = `rgba(235,244,255,${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Warm atmospheric horizon scattering band & sun halo
      const band = ctx.createLinearGradient(0, h * (sunY - 0.14), 0, h * (sunY + 0.12));
      band.addColorStop(0, 'rgba(255,220,175,0)');
      band.addColorStop(0.55, isNight ? 'rgba(90,110,145,0.16)' : 'rgba(255,212,160,0.22)');
      band.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, h * (sunY - 0.14), w, h * 0.26);

      const hg = ctx.createRadialGradient(w * 0.5, h * sunY, 6, w * 0.5, h * sunY, w * 0.34);
      hg.addColorStop(0, sunCol);
      hg.addColorStop(0.28, sunCol.replace('1)', '0.32)').replace('0.95)', '0.26)'));
      hg.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, w, h);

      // Rich layered cumulus + wispy high-altitude clouds with warm undersides
      if (cloudAlpha > 0) {
        const rng = seededRng(109);
        for (let i = 0; i < 64; i++) {
          const cx = rng() * w;
          const cy = h * (0.18 + rng() * 0.30);
          const rx = 44 + rng() * 140;
          const ry = 8 + rng() * 24;
          const a = cloudAlpha * (0.35 + rng() * 0.55);

          // Soft shadowed base
          if (!isNight) {
            const bg = ctx.createRadialGradient(cx, cy + ry * 0.35, 3, cx, cy + ry * 0.35, rx * 0.92);
            bg.addColorStop(0, `rgba(115,124,142,${(a * 0.32).toFixed(3)})`);
            bg.addColorStop(1, 'rgba(115,124,142,0)');
            ctx.fillStyle = bg;
            ctx.save();
            ctx.translate(cx, cy + ry * 0.35);
            ctx.scale(1, (ry * 0.8) / rx);
            ctx.beginPath();
            ctx.arc(0, 0, rx * 0.92, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Sunlit crown
          const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
          cg.addColorStop(0, isNight ? `rgba(165,180,210,${(a * 0.45).toFixed(3)})` : `rgba(255,244,228,${a.toFixed(3)})`);
          cg.addColorStop(0.55, isNight ? `rgba(110,126,155,${(a * 0.18).toFixed(3)})` : `rgba(252,232,208,${(a * 0.38).toFixed(3)})`);
          cg.addColorStop(1, 'rgba(255,245,232,0)');
          ctx.fillStyle = cg;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(1, ry / rx);
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    },
    { srgb: true, anisotropy: 1 }
  );
}

export function createTexturePack(maxAniso: number): TexturePack {
  const allTex: THREE.Texture[] = [];
  const reg = <T extends THREE.Texture>(t: T): T => {
    allTex.push(t);
    return t;
  };

  // High-detail 1024x1024 asphalt highway texture with aggregate, wheel tracks, oil drips & patches
  const asphaltMap = reg(
    makeCanvasTexture(
      1024,
      1024,
      (ctx, w, h) => {
        const rng = seededRng(17);
        ctx.fillStyle = '#1f2227';
        ctx.fillRect(0, 0, w, h);

        // Dusty edge transition along road shoulders
        const shoulder = ctx.createLinearGradient(0, 0, w, 0);
        shoulder.addColorStop(0, 'rgba(116,102,78,0.28)');
        shoulder.addColorStop(0.08, 'rgba(116,102,78,0)');
        shoulder.addColorStop(0.92, 'rgba(116,102,78,0)');
        shoulder.addColorStop(1, 'rgba(116,102,78,0.28)');
        ctx.fillStyle = shoulder;
        ctx.fillRect(0, 0, w, h);

        // Strong longitudinal tire-polish sheen bands (critical for speed optical flow!)
        for (const band of [0.19, 0.35, 0.65, 0.81]) {
          const g = ctx.createLinearGradient((band - 0.085) * w, 0, (band + 0.085) * w, 0);
          g.addColorStop(0, 'rgba(10,11,14,0)');
          g.addColorStop(0.5, 'rgba(7,8,10,0.48)');
          g.addColorStop(1, 'rgba(10,11,14,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        }

        // Subtle centerline oil/soot drip streaks
        for (const cx of [0.27, 0.73]) {
          const og = ctx.createLinearGradient((cx - 0.04) * w, 0, (cx + 0.04) * w, 0);
          og.addColorStop(0, 'rgba(6,6,8,0)');
          og.addColorStop(0.5, 'rgba(5,5,7,0.32)');
          og.addColorStop(1, 'rgba(6,6,8,0)');
          ctx.fillStyle = og;
          ctx.fillRect(0, 0, w, h);
        }

        // High-contrast coarse & fine mineral aggregate
        for (let i = 0; i < 68000; i++) {
          const v = 22 + Math.floor(rng() * 76);
          const warm = rng() > 0.7 ? 3 : 0;
          ctx.fillStyle = `rgba(${v + warm},${v},${v + 2},${0.26 + rng() * 0.44})`;
          const sz = rng() > 0.9 ? 3.0 : rng() > 0.6 ? 1.8 : 1.1;
          ctx.fillRect(rng() * w, rng() * h, sz, sz);
        }

        // Transverse expansion seams & weathered repair patches
        ctx.fillStyle = 'rgba(10,11,14,0.42)';
        ctx.fillRect(0, 256, w, 4);
        ctx.fillRect(0, 768, w, 3.5);
        for (let i = 0; i < 7; i++) {
          ctx.fillStyle = `rgba(12,13,17,${0.26 + rng() * 0.22})`;
          const px = rng() * w * 0.78;
          const py = rng() * h * 0.78;
          const pw = 64 + rng() * 160;
          const ph = 40 + rng() * 110;
          ctx.fillRect(px, py, pw, ph);
          ctx.strokeStyle = 'rgba(6,7,9,0.58)';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(px, py, pw, ph);
        }

        // Oil spots
        for (let i = 0; i < 12; i++) {
          const ox = rng() * w;
          const oy = rng() * h;
          const r = 6 + rng() * 18;
          const sp = ctx.createRadialGradient(ox, oy, 1, ox, oy, r);
          sp.addColorStop(0, 'rgba(6,7,9,0.46)');
          sp.addColorStop(1, 'rgba(6,7,9,0)');
          ctx.fillStyle = sp;
          ctx.beginPath();
          ctx.ellipse(ox, oy, r, r * (1.8 + rng() * 1.6), 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp branching tar-sealed cracks
        ctx.strokeStyle = 'rgba(5,6,8,0.84)';
        for (let i = 0; i < 18; i++) {
          ctx.lineWidth = 1.4 + rng() * 2.1;
          let cx = rng() * w;
          let cy = rng() * h;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let j = 0; j < 11; j++) {
            cx += (rng() - 0.5) * 56;
            cy += (rng() - 0.3) * 58;
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        }
      },
      { srgb: true, repeat: true, anisotropy: maxAniso }
    )
  );

  const asphaltBump = reg(
    makeCanvasTexture(
      1024,
      1024,
      (ctx, w, h) => {
        const rng = seededRng(17);
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 58000; i++) {
          const v = 64 + Math.floor(rng() * 130);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          const sz = rng() > 0.85 ? 2.4 : 1.5;
          ctx.fillRect(rng() * w, rng() * h, sz, sz);
        }
        ctx.fillStyle = '#383838';
        ctx.fillRect(0, 256, w, 4);
        ctx.fillRect(0, 768, w, 3);
        ctx.strokeStyle = '#222222';
        ctx.lineWidth = 2.6;
        for (let i = 0; i < 15; i++) {
          let cx = rng() * w;
          let cy = rng() * h;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let j = 0; j < 10; j++) {
            cx += (rng() - 0.5) * 54;
            cy += (rng() - 0.3) * 54;
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        }
      },
      { srgb: false, repeat: true, anisotropy: maxAniso }
    )
  );

  const asphaltRough = reg(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rng = seededRng(41);
        ctx.fillStyle = '#c8c8c8';
        ctx.fillRect(0, 0, w, h);
        // Glossier polished wheel tracks so sun/headlights glint realistically
        for (const band of [0.19, 0.35, 0.65, 0.81]) {
          const g = ctx.createLinearGradient((band - 0.08) * w, 0, (band + 0.08) * w, 0);
          g.addColorStop(0, 'rgba(115,115,115,0)');
          g.addColorStop(0.5, 'rgba(96,96,96,0.52)');
          g.addColorStop(1, 'rgba(115,115,115,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        }
        for (let i = 0; i < 14000; i++) {
          const v = 135 + Math.floor(rng() * 98);
          ctx.fillStyle = `rgba(${v},${v},${v},0.38)`;
          ctx.fillRect(rng() * w, rng() * h, 2, 2);
        }
      },
      { srgb: false, repeat: true, anisotropy: maxAniso }
    )
  );

  // Pakistani concrete / worn gali street texture matching the user's bike photos
  const concreteMap = reg(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rng = seededRng(77);
        ctx.fillStyle = '#aca191';
        ctx.fillRect(0, 0, w, h);
        // Dusty brown edge streaks
        const eg = ctx.createLinearGradient(0, 0, w, 0);
        eg.addColorStop(0, 'rgba(112,92,68,0.42)');
        eg.addColorStop(0.18, 'rgba(112,92,68,0)');
        eg.addColorStop(0.82, 'rgba(112,92,68,0)');
        eg.addColorStop(1, 'rgba(112,92,68,0.42)');
        ctx.fillStyle = eg;
        ctx.fillRect(0, 0, w, h);
        // Aggregate & dust patches
        for (let i = 0; i < 18000; i++) {
          const v = 120 + Math.floor(rng() * 80);
          ctx.fillStyle = `rgba(${v},${v - 8},${v - 18},0.25)`;
          ctx.fillRect(rng() * w, rng() * h, 2, 2);
        }
        // Subtle damp tire/water streaks
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = `rgba(72,62,50,${0.08 + rng() * 0.08})`;
          ctx.beginPath();
          ctx.ellipse(rng() * w, rng() * h, 18 + rng() * 44, 48 + rng() * 90, rng() * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Expansion joints & cracks
        ctx.strokeStyle = 'rgba(42,36,28,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, h * 0.5);
        ctx.lineTo(w, h * 0.5);
        ctx.stroke();
        for (let i = 0; i < 12; i++) {
          ctx.lineWidth = 1 + rng() * 1.3;
          let cx = rng() * w;
          let cy = rng() * h;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let j = 0; j < 7; j++) {
            cx += (rng() - 0.5) * 40;
            cy += (rng() - 0.5) * 40;
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        }
      },
      { srgb: true, repeat: true, anisotropy: maxAniso }
    )
  );

  const concreteBump = reg(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const rng = seededRng(78);
        ctx.fillStyle = '#848484';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 12000; i++) {
          const v = 90 + Math.floor(rng() * 85);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(rng() * w, rng() * h, 2, 2);
        }
      },
      { srgb: false, repeat: true, anisotropy: maxAniso }
    )
  );

  // High-detail earth/sandy loam/dry grass shoulder texture (organic Punjab/desert ground)
  const groundMap = reg(
    makeCanvasTexture(
      1024,
      1024,
      (ctx, w, h) => {
        const rng = seededRng(203);
        ctx.fillStyle = '#9c8660';
        ctx.fillRect(0, 0, w, h);

        // Wind-blown sand & silt drift streaks
        for (let i = 0; i < 42; i++) {
          const y = rng() * h;
          const bandH = 26 + rng() * 90;
          const g = ctx.createLinearGradient(0, y, 0, y + bandH);
          const col = rng() > 0.5 ? '176,149,104' : '116,96,65';
          g.addColorStop(0, `rgba(${col},0)`);
          g.addColorStop(0.5, `rgba(${col},${0.10 + rng() * 0.14})`);
          g.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(0, y, w, bandH);
        }

        // Layered natural soil, dry grass & dusty clay patches
        for (let i = 0; i < 340; i++) {
          const rx = 18 + rng() * 82;
          const ry = 12 + rng() * 54;
          const cx = rng() * w;
          const cy = rng() * h;
          const pick = rng();
          const col =
            pick > 0.62
              ? `rgba(134,116,78,${0.12 + rng() * 0.16})`
              : pick > 0.28
              ? `rgba(88,104,54,${0.11 + rng() * 0.15})`
              : `rgba(178,154,114,${0.10 + rng() * 0.14})`;
          const pg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
          pg.addColorStop(0, col);
          pg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = pg;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rng() * Math.PI);
          ctx.scale(1, ry / rx);
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Fine dry grass blades / weed tufts
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 950; i++) {
          const gx = rng() * w;
          const gy = rng() * h;
          ctx.strokeStyle =
            rng() > 0.45 ? 'rgba(92,102,48,0.42)' : 'rgba(132,118,68,0.38)';
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + (rng() - 0.5) * 9, gy - 5 - rng() * 8);
          ctx.stroke();
        }

        // Sand grain, pebbles & gravel aggregate
        for (let i = 0; i < 48000; i++) {
          const v = 72 + Math.floor(rng() * 124);
          const sz = rng() > 0.94 ? 3.2 : rng() > 0.72 ? 2.0 : 1.2;
          ctx.fillStyle = `rgba(${v},${Math.floor(v * 0.87)},${Math.floor(v * 0.62)},${0.20 + rng() * 0.34})`;
          ctx.fillRect(rng() * w, rng() * h, sz, sz);
        }
      },
      { srgb: true, repeat: true, repeatX: 190, repeatY: 190, anisotropy: maxAniso }
    )
  );

  const groundBump = reg(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rng = seededRng(204);
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 120; i++) {
          const cx = rng() * w;
          const cy = rng() * h;
          const r = 12 + rng() * 34;
          const v = rng() > 0.5 ? 168 : 88;
          const bg = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
          bg.addColorStop(0, `rgba(${v},${v},${v},0.35)`);
          bg.addColorStop(1, 'rgba(128,128,128,0)');
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 24000; i++) {
          const v = 60 + Math.floor(rng() * 140);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(rng() * w, rng() * h, rng() > 0.86 ? 2.6 : 1.6, rng() > 0.86 ? 2.6 : 1.6);
        }
      },
      { srgb: false, repeat: true, repeatX: 190, repeatY: 190, anisotropy: maxAniso }
    )
  );

  // CG125 Tire tread albedo & bump
  const tireMap = reg(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#18181a';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 4;
        // Ribbed center grooves
        for (const x of [w * 0.3, w * 0.5, w * 0.7]) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        // Angled block lugs on shoulders
        for (let y = 0; y < h; y += 24) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w * 0.28, y + 10);
          ctx.moveTo(w, y + 12);
          ctx.lineTo(w * 0.72, y + 22);
          ctx.stroke();
        }
      },
      { srgb: true, repeat: true, repeatX: 1, repeatY: 14, anisotropy: maxAniso }
    )
  );

  const tireBump = reg(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#c8c8c8';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#1e1e1e';
        ctx.lineWidth = 6;
        for (const x of [w * 0.3, w * 0.5, w * 0.7]) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = 0; y < h; y += 24) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w * 0.28, y + 10);
          ctx.moveTo(w, y + 12);
          ctx.lineTo(w * 0.72, y + 22);
          ctx.stroke();
        }
      },
      { srgb: false, repeat: true, repeatX: 1, repeatY: 14, anisotropy: maxAniso }
    )
  );

  // Diamond-quilted black vinyl seat matching user photos
  const seatMap = reg(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const rng = seededRng(55);
        ctx.fillStyle = '#1c1d20';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 6000; i++) {
          const v = 22 + Math.floor(rng() * 16);
          ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
          ctx.fillRect(rng() * w, rng() * h, 1.5, 1.5);
        }
        ctx.strokeStyle = '#0c0c0e';
        ctx.lineWidth = 3;
        const step = 32;
        for (let i = -h; i < w + h; i += step) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + h, h);
          ctx.moveTo(i + h, 0);
          ctx.lineTo(i, h);
          ctx.stroke();
        }
        // Subtle stitched highlights
        ctx.strokeStyle = 'rgba(72,74,80,0.45)';
        ctx.lineWidth = 1;
        for (let i = -h; i < w + h; i += step) {
          ctx.beginPath();
          ctx.moveTo(i + 2, 0);
          ctx.lineTo(i + h + 2, h);
          ctx.stroke();
        }
      },
      { srgb: true, repeat: true, repeatX: 2, repeatY: 3, anisotropy: maxAniso }
    )
  );

  const seatBump = reg(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#d4d4d4';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#181818';
        ctx.lineWidth = 5;
        const step = 32;
        for (let i = -h; i < w + h; i += step) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + h, h);
          ctx.moveTo(i + h, 0);
          ctx.lineTo(i, h);
          ctx.stroke();
        }
      },
      { srgb: false, repeat: true, repeatX: 2, repeatY: 3, anisotropy: maxAniso }
    )
  );

  // Rear seat white "HONDA" lettering matching photo 4
  const seatRearLogo = reg(
    makeCanvasTexture(
      256,
      96,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#f2f3f5';
        ctx.font = 'bold 44px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('HONDA', w / 2, h / 2);
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Red-bordered bilingual tank warning sticker visible in dashboard photo 3
  const tankSticker = reg(
    makeCanvasTexture(
      256,
      140,
      (ctx, w, h) => {
        ctx.fillStyle = '#d91e26';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f5f5f5';
        ctx.lineWidth = 6;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.fillStyle = '#f8f8f8';
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('WARNING · احتیاط', w / 2, 34);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(22, 46);
        ctx.lineTo(w - 22, 46);
        ctx.stroke();
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText('ALWAYS WEAR HELMET', w / 2, 70);
        ctx.font = '14px sans-serif';
        ctx.fillText('READ OWNER MANUAL', w / 2, 92);
        ctx.fillStyle = '#ffe588';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText('ہیلمٹ ضرور پہنیں', w / 2, 118);
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Front chrome fork garnish emblem "HONDA"
  const forkBadge = reg(
    makeCanvasTexture(
      256,
      72,
      (ctx, w, h) => {
        ctx.fillStyle = '#d8dce0';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#151618';
        ctx.font = 'bold 42px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('HONDA', w / 2, h / 2 + 2);
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Pakistani license plate (Punjab style)
  const plateTex = reg(
    makeCanvasTexture(
      256,
      140,
      (ctx, w, h) => {
        ctx.fillStyle = '#f2f3f5';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#166e3d';
        ctx.fillRect(0, 0, w, 34);
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, w - 6, h - 6);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('PUNJAB', w / 2, 24);
        ctx.fillStyle = '#111';
        ctx.font = 'bold 48px "IBM Plex Mono", monospace';
        ctx.fillText('LEA 125', w / 2, 92);
        ctx.font = 'bold 16px sans-serif';
        ctx.fillStyle = '#166e3d';
        ctx.fillText('CG-125', w / 2, 122);
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Fluted glass headlight lens texture
  const headlightGlass = reg(
    makeCanvasTexture(
      256,
      192,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w * 0.58);
        g.addColorStop(0, '#fffdf5');
        g.addColorStop(0.45, '#e8edf2');
        g.addColorStop(1, '#9ca6b0');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 3;
        for (let x = 10; x < w; x += 14) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(80,92,108,0.28)';
        ctx.lineWidth = 2;
        for (let y = 18; y < h; y += 22) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Ribbed handlebar grip bump map
  const gripBump = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#404040';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 12) {
          ctx.fillStyle = '#c8c8c8';
          ctx.fillRect(0, y, w, 6);
        }
      },
      { srgb: false, repeat: true, repeatX: 2, repeatY: 3, anisotropy: maxAniso }
    )
  );

  // Left switch housing label texture ("LIGHTS", yellow horn dot)
  const switchLeftTex = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#181a1d';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#eaeaea';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText('LIGHTS', 18, 36);
        ctx.fillRect(22, 46, 26, 6);
        ctx.fillRect(22, 58, 16, 6);
        ctx.fillStyle = '#ffd23a';
        ctx.beginPath();
        ctx.arc(82, 92, 13, 0, Math.PI * 2);
        ctx.fill();
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Authentic Honda CG125 Tank Decal (Red/Black/Blue variants, side-aware so wing faces front on both sides!)
  const tankDecal = (paint: PaintVariant, side: -1 | 1 = -1) => {
    const isDark = paint === 'black';
    const isBlue = paint === 'blue';
    const s1 = isBlue ? '#ffcb2f' : '#ff9c1a';
    const s2 = isDark ? '#e62229' : '#14bce8';
    const s3 = isBlue ? '#1ec4f0' : '#ffe13a';
    const mx = (x: number, w: number) => (side === 1 ? w - x : x);
    return makeCanvasTexture(
      512,
      256,
      (ctx, w) => {
        ctx.clearRect(0, 0, w, 256);
        const stripe = (color: string, pts: Array<[number, number]>) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(mx(pts[0][0], w), pts[0][1]);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(mx(pts[i][0], w), pts[i][1]);
          ctx.closePath();
          ctx.fill();
        };
        stripe('#f4f4f4', [[26, 200], [488, 42], [496, 64], [110, 206]]);
        stripe(s2, [[42, 198], [484, 52], [472, 90], [160, 192]]);
        stripe(s1, [[95, 190], [470, 88], [435, 128], [210, 184]]);
        stripe(s3, [[160, 212], [462, 118], [448, 138], [212, 218]]);
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(mx(50, w), 195);
        ctx.lineTo(mx(482, w), 54);
        ctx.stroke();

        // Stylized Honda Wing badge (always pointing toward front of bike!)
        const wingX = side === 1 ? w - 148 : 148;
        ctx.save();
        ctx.translate(wingX, 98);
        if (side === 1) ctx.scale(-1, 1);
        ctx.fillStyle = '#e5e7eb';
        ctx.strokeStyle = '#1d1e22';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-64, -18);
        ctx.lineTo(62, -26);
        ctx.lineTo(38, -2);
        ctx.lineTo(-42, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-58, -10);
        ctx.lineTo(52, -16);
        ctx.moveTo(-50, 0);
        ctx.lineTo(44, -8);
        ctx.stroke();
        ctx.restore();

        // Upright readable HONDA lettering on both sides
        ctx.fillStyle = '#f8f9fb';
        ctx.strokeStyle = '#1a1b1f';
        ctx.lineWidth = 4;
        ctx.font = 'bold italic 38px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.strokeText('HONDA', wingX, 134);
        ctx.fillText('HONDA', wingX, 134);
      },
      { srgb: true, anisotropy: maxAniso }
    );
  };

  // Authentic Honda CG125 Side Cover Decal
  const sideDecal = (paint: PaintVariant, side: -1 | 1 = -1) => {
    const isDark = paint === 'black';
    const s2 = isDark ? '#e62229' : '#14bce8';
    const mx = (x: number, w: number) => (side === 1 ? w - x : x);
    return makeCanvasTexture(
      384,
      256,
      (ctx, w) => {
        ctx.clearRect(0, 0, w, 256);
        const stripe = (color: string, pts: Array<[number, number]>) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(mx(pts[0][0], w), pts[0][1]);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(mx(pts[i][0], w), pts[i][1]);
          ctx.closePath();
          ctx.fill();
        };
        stripe('#f4f4f4', [[14, 170], [366, 48], [372, 74], [48, 190]]);
        stripe(s2, [[22, 172], [362, 54], [352, 86], [82, 186]]);
        stripe('#ff9c1a', [[86, 176], [348, 92], [324, 126], [138, 188]]);

        ctx.font = 'bold italic 82px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#111216';
        ctx.lineWidth = 9;
        ctx.strokeText('CG', 152, 128);
        ctx.fillStyle = '#ffd53e';
        ctx.fillText('CG', 152, 128);

        ctx.font = 'bold italic 58px "Barlow Condensed", sans-serif';
        ctx.strokeStyle = '#111216';
        ctx.lineWidth = 7;
        ctx.strokeText('125', 246, 182);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('125', 246, 182);
      },
      { srgb: true, anisotropy: maxAniso }
    );
  };

  // Pakistani shopfront walls with brick/tile, shutter doors & Urdu signs
  const shopConfigs = [
    { wall: '#8f5d42', signBg: '#114d2c', signText: 'کریانہ سٹور', sub: 'AL-REHMAN MART', brick: true },
    { wall: '#c7aa82', signBg: '#1b3d6d', signText: 'چائے ہوٹل', sub: 'QUETTA CHAI', brick: false },
    { wall: '#78848c', signBg: '#8c191e', signText: 'موٹر ورکشاپ', sub: 'USTAD CG125', brick: true },
    { wall: '#d6cfc2', signBg: '#273a2b', signText: 'میڈیکل سٹور', sub: 'SHIFA PHARMACY', brick: false },
  ];

  const shopWalls = shopConfigs.map((cfg, idx) =>
    reg(
      makeCanvasTexture(
        512,
        384,
        (ctx, w, h) => {
          const rng = seededRng(300 + idx * 17);
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(0, 0, w, h);

          // Decorative brick / tile cladding matching user's street photo 5 & 6!
          if (cfg.brick) {
            const tileCols = ['#c2a17f', '#8e4f34', '#5c4132', '#b07b55', '#6e6963'];
            for (let y = 0; y < h; y += 16) {
              for (let x = 0; x < w; x += 38) {
                ctx.fillStyle = tileCols[Math.floor(rng() * tileCols.length)];
                ctx.fillRect(x + (y % 32 ? 19 : 0), y, 35, 13);
              }
            }
          } else {
            // Subtle plaster aging & damp base
            const damp = ctx.createLinearGradient(0, h * 0.72, 0, h);
            damp.addColorStop(0, 'rgba(60,52,44,0)');
            damp.addColorStop(1, 'rgba(60,52,44,0.34)');
            ctx.fillStyle = damp;
            ctx.fillRect(0, h * 0.72, w, h * 0.28);
          }

          // Upper apartment windows with steel grills
          for (const wx of [54, 294]) {
            ctx.fillStyle = '#ebe8e2';
            ctx.fillRect(wx, 34, 152, 92);
            ctx.fillStyle = '#2b3947';
            ctx.fillRect(wx + 8, 42, 136, 76);
            ctx.strokeStyle = '#9aa1a8';
            ctx.lineWidth = 3;
            for (let gx = wx + 28; gx < wx + 138; gx += 26) {
              ctx.beginPath();
              ctx.moveTo(gx, 42);
              ctx.lineTo(gx, 118);
              ctx.stroke();
            }
          }

          // Roll-up steel shutter door on ground floor
          ctx.fillStyle = '#3a3430';
          ctx.fillRect(36, 206, 210, 178);
          ctx.fillStyle = '#62686e';
          ctx.fillRect(46, 218, 190, 166);
          ctx.fillStyle = '#3b4045';
          for (let sy = 228; sy < 384; sy += 14) {
            ctx.fillRect(46, sy, 190, 4);
          }

          // Secondary shop opening
          ctx.fillStyle = '#1f2328';
          ctx.fillRect(280, 224, 194, 160);
          ctx.fillStyle = 'rgba(255,214,140,0.22)';
          ctx.fillRect(288, 232, 178, 144);

          // Bold painted signboard banner
          ctx.fillStyle = cfg.signBg;
          ctx.fillRect(24, 146, 464, 62);
          ctx.strokeStyle = '#f2efe6';
          ctx.lineWidth = 3;
          ctx.strokeRect(28, 150, 456, 54);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 30px serif';
          ctx.textAlign = 'right';
          ctx.fillText(cfg.signText, 466, 188);
          ctx.textAlign = 'left';
          ctx.font = 'bold 20px sans-serif';
          ctx.fillStyle = '#ffdf88';
          ctx.fillText(cfg.sub, 44, 185);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    )
  );

  // Residential Pakistani house facades (cream, terracotta, sage, sandstone)
  const houseWalls = ['#dcd4c6', '#c59d7a', '#bac4bc', '#d4bc9c'].map((col, idx) =>
    reg(
      makeCanvasTexture(
        384,
        384,
        (ctx, w, h) => {
          const rng = seededRng(500 + idx * 13);
          ctx.fillStyle = col;
          ctx.fillRect(0, 0, w, h);
          // Plaster mottling
          for (let i = 0; i < 60; i++) {
            ctx.fillStyle = `rgba(80,70,58,${rng() * 0.06})`;
            ctx.beginPath();
            ctx.arc(rng() * w, rng() * h, 18 + rng() * 34, 0, Math.PI * 2);
            ctx.fill();
          }
          // Boundary gate (steel horizontal slats like user's photo 5!)
          ctx.fillStyle = idx % 2 === 0 ? '#5c3022' : '#4f5a61';
          ctx.fillRect(36, 212, 168, 172);
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          for (let gy = 222; gy < 384; gy += 16) ctx.fillRect(42, gy, 156, 4);
          // Upper balcony rail & windows
          ctx.fillStyle = '#2e3c4a';
          ctx.fillRect(228, 72, 118, 86);
          ctx.strokeStyle = '#efeae1';
          ctx.lineWidth = 6;
          ctx.strokeRect(228, 72, 118, 86);
          ctx.fillStyle = '#e5dfd3';
          ctx.fillRect(0, 186, w, 16);
          // Base damp stain
          const damp = ctx.createLinearGradient(0, h - 70, 0, h);
          damp.addColorStop(0, 'rgba(65,58,48,0)');
          damp.addColorStop(1, 'rgba(65,58,48,0.3)');
          ctx.fillStyle = damp;
          ctx.fillRect(0, h - 70, w, 70);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    )
  );

  // Concrete highway jersey barrier texture
  const barrierMap = reg(
    makeCanvasTexture(
      512,
      128,
      (ctx, w, h) => {
        const rng = seededRng(88);
        ctx.fillStyle = '#9f9b93';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 6000; i++) {
          const v = 120 + Math.floor(rng() * 65);
          ctx.fillStyle = `rgba(${v},${v},${v - 4},0.28)`;
          ctx.fillRect(rng() * w, rng() * h, 2, 2);
        }
        // Subtle hazard striping on every segment end
        ctx.fillStyle = 'rgba(220,175,40,0.65)';
        ctx.fillRect(0, 18, 22, 24);
        ctx.fillStyle = 'rgba(28,28,30,0.65)';
        ctx.fillRect(22, 18, 16, 24);
        // Grime near road base
        const g = ctx.createLinearGradient(0, h * 0.55, 0, h);
        g.addColorStop(0, 'rgba(40,38,34,0)');
        g.addColorStop(1, 'rgba(40,38,34,0.45)');
        ctx.fillStyle = g;
        ctx.fillRect(0, h * 0.55, w, h * 0.45);
      },
      { srgb: true, repeat: true, repeatX: 6, repeatY: 1, anisotropy: maxAniso }
    )
  );

  // Crisp early-morning Pakistani sky with cool cerulean zenith & soft peach horizon
  const skyMorning = reg(
    buildSkyTexture(
      [
        [0.0, '#1d3c66'],
        [0.24, '#4e80b2'],
        [0.42, '#9bc0d9'],
        [0.50, '#f4d6bc'],
        [0.55, '#ffd09f'],
        [0.62, '#b99fa0'],
        [1.0, '#5a504b'],
      ],
      0.50,
      'rgba(255,236,196,0.96)',
      0.26
    )
  );

  // Skies matching realistic reference screenshot (golden hour default!)
  const skyGolden = reg(
    buildSkyTexture(
      [
        [0.0, '#1e4268'],
        [0.22, '#3a6c8e'],
        [0.40, '#8ba8b5'],
        [0.49, '#e7c396'],
        [0.54, '#f3b778'],
        [0.60, '#b99a84'],
        [1.0, '#4f443c'],
      ],
      0.51,
      'rgba(255,222,162,1)',
      0.32
    )
  );

  const skyDay = reg(
    buildSkyTexture(
      [
        [0.0, '#2a6bb8'],
        [0.28, '#5f9bd6'],
        [0.48, '#b9d8f0'],
        [0.54, '#e7e4da'],
        [1.0, '#8e806e'],
      ],
      0.40,
      'rgba(255,250,235,0.95)',
      0.45
    )
  );

  const skyOvercast = reg(
    buildSkyTexture(
      [
        [0.0, '#62707e'],
        [0.32, '#8795a3'],
        [0.52, '#b8c1c9'],
        [0.64, '#9fa6ab'],
        [1.0, '#5a5b5a'],
      ],
      0.38,
      'rgba(225,232,238,0.55)',
      0.78
    )
  );

  const skyNight = reg(
    buildSkyTexture(
      [
        [0.0, '#060a13'],
        [0.32, '#0e192e'],
        [0.48, '#26344d'],
        [0.54, '#4c4648'],
        [1.0, '#181515'],
      ],
      0.52,
      'rgba(255,176,104,0.35)',
      0.16,
      true
    )
  );

  // Leafy branching canopy alpha texture (replaces cartoon sphere trees!)
  const foliageTex = reg(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const rng = seededRng(503);
        // Subtle inner twigs
        ctx.strokeStyle = 'rgba(58,42,26,0.85)';
        ctx.lineWidth = 4;
        for (let b = 0; b < 5; b++) {
          ctx.beginPath();
          ctx.moveTo(w * 0.5, h * 0.85);
          ctx.lineTo(w * (0.2 + b * 0.15), h * (0.22 + rng() * 0.25));
          ctx.stroke();
        }
        // Dense overlapping neem/sheesham leaf clusters
        const shades = ['#2f4d20', '#3d6128', '#4b7330', '#5a8237', '#263e1b'];
        for (let i = 0; i < 220; i++) {
          const ang = rng() * Math.PI * 2;
          const dist = Math.pow(rng(), 0.65) * 94;
          const lx = w * 0.5 + Math.cos(ang) * dist;
          const ly = h * 0.5 + Math.sin(ang) * dist * 0.86;
          const rx = 10 + rng() * 16;
          const ry = 5 + rng() * 8;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(rng() * Math.PI);
          ctx.fillStyle = shades[Math.floor(rng() * shades.length)];
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Subtle woven fabric bump map for rider jacket sleeves
  const fabricBump = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 4) {
          ctx.fillStyle = y % 8 === 0 ? '#969696' : '#6c6c6c';
          ctx.fillRect(0, y, w, 2);
        }
        for (let x = 0; x < w; x += 4) {
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(x, 0, 1, h);
        }
      },
      { srgb: false, repeat: true, repeatX: 4, repeatY: 6, anisotropy: 2 }
    )
  );

  // Test Track / Expressway distance markers (0m to 600m) for true speed verification!
  const distanceSigns = [0, 100, 200, 300, 400, 500, 600].map((m) =>
    reg(
      makeCanvasTexture(
        192,
        128,
        (ctx, w, h) => {
          ctx.fillStyle = '#f3f4f6';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#0e6638';
          ctx.fillRect(0, 0, w, 34);
          ctx.strokeStyle = '#1f2937';
          ctx.lineWidth = 6;
          ctx.strokeRect(3, 3, w - 6, h - 6);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 20px "Barlow Condensed", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('TEST TRACK', w / 2, 24);
          ctx.fillStyle = '#111827';
          ctx.font = 'bold 54px "IBM Plex Mono", monospace';
          ctx.fillText(`${m}m`, w / 2, 96);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    )
  );

  // Green Pakistani highway overhead/roadside direction signs
  const signTexts = [
    ['ISLAMABAD  14 km', 'GT ROAD  →'],
    ['LAHORE  6 km', 'RING ROAD  ↑'],
    ['BAZAAR  →', 'SPEED 60'],
  ];
  const signTextures = signTexts.map(([l1, l2]) =>
    reg(
      makeCanvasTexture(
        384,
        160,
        (ctx, w, h) => {
          ctx.fillStyle = '#0e6638';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 8;
          ctx.strokeRect(8, 8, w - 16, h - 16);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 34px "Barlow Condensed", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(l1, w / 2, 66);
          ctx.fillStyle = '#ffe15d';
          ctx.font = 'bold 30px "Barlow Condensed", sans-serif';
          ctx.fillText(l2, w / 2, 118);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    )
  );

  // Petrol station canopy fascia
  const petrolFascia = reg(
    makeCanvasTexture(
      512,
      96,
      (ctx, w, h) => {
        ctx.fillStyle = '#0f6c3a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f5c518';
        ctx.fillRect(0, h - 14, w, 14);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 46px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PAK PETROL  ·  PSO STYLE', w / 2, h / 2 - 4);
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Soft radial contact shadow directly beneath bike/cars
  const contactShadow = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(0,0,0,0.68)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      },
      { srgb: false, anisotropy: 1 }
    )
  );

  // Realistic Pakistani highway billboards
  const billboardData = [
    { bg: '#0e4c32', accent: '#f5c518', title: 'PAKISTAN OIL', sub: 'HIGH OCTANE · CLEAN ENGINE' },
    { bg: '#8a1b22', accent: '#ffffff', title: 'ATLAS STYLE', sub: 'LEGENDARY 125 POWER' },
    { bg: '#163561', accent: '#38bdf8', title: 'MOTORWAY M-2', sub: 'DRIVE SAFE · WEAR HELMET' },
    { bg: '#262b33', accent: '#fb923c', title: 'LAHORE CHAI', sub: 'NEXT EXIT · 2 KM' },
  ];
  const billboards = billboardData.map((bd) =>
    reg(
      makeCanvasTexture(
        512,
        220,
        (ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, bd.bg);
          g.addColorStop(1, '#10141a');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = bd.accent;
          ctx.fillRect(0, h - 18, w, 18);
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 6;
          ctx.strokeRect(8, 8, w - 16, h - 34);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 58px "Barlow Condensed", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(bd.title, w / 2, 102);
          ctx.fillStyle = bd.accent;
          ctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(bd.sub, w / 2, 152);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    )
  );

  // Roadside drainage iron grate texture
  const drainTex = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#2d3136';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#111316';
        for (let y = 14; y < h - 10; y += 16) {
          ctx.fillRect(14, y, w - 28, 9);
        }
        ctx.strokeStyle = '#4e545c';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, w - 8, h - 8);
      },
      { srgb: true, anisotropy: 2 }
    )
  );

  // Mud-splattered rear mud flap matching photo 1!
  const mudFlapTex = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        const rng = seededRng(701);
        ctx.fillStyle = '#15171a';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 420; i++) {
          const x = rng() * w;
          const y = h * (0.28 + rng() * 0.72);
          const r = 1.5 + rng() * 5.5;
          ctx.fillStyle = `rgba(128,118,98,${0.18 + rng() * 0.36})`;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      { srgb: true, anisotropy: 2 }
    )
  );

  // Soft warm streetlight ground pool decal for zero-cost night road glow
  const lampPoolTex = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(255,214,142,0.52)');
        g.addColorStop(0.38, 'rgba(255,188,96,0.24)');
        g.addColorStop(0.75, 'rgba(255,160,64,0.06)');
        g.addColorStop(1, 'rgba(255,150,50,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      },
      { srgb: true, anisotropy: 1 }
    )
  );

  const plateCache = new Map<string, THREE.CanvasTexture>();
  const plateFor = (province: 'punjab' | 'islamabad' | 'sindh', bikeBadge: string) => {
    const key = `${province}|${bikeBadge}`;
    const hit = plateCache.get(key);
    if (hit) return hit;
    const header = province === 'punjab' ? 'PUNJAB' : province === 'islamabad' ? 'ISLAMABAD' : 'SINDH';
    const band = province === 'punjab' ? '#166e3d' : province === 'islamabad' ? '#1d4ed8' : '#b45309';
    const code = province === 'punjab' ? 'LEA' : province === 'islamabad' ? 'ICT' : 'KHI';
    const num = bikeBadge.includes('70') ? '70' : bikeBadge.includes('150') ? '150' : bikeBadge.includes('110') ? '110' : '125';
    const t = reg(
      makeCanvasTexture(
        256,
        140,
        (ctx, w, h) => {
          ctx.fillStyle = '#f2f3f5';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = band;
          ctx.fillRect(0, 0, w, 34);
          ctx.strokeStyle = '#111';
          ctx.lineWidth = 6;
          ctx.strokeRect(3, 3, w - 6, h - 6);
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 19px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(header, w / 2, 24);
          ctx.fillStyle = '#111';
          ctx.font = 'bold 46px "IBM Plex Mono", monospace';
          ctx.fillText(`${code} ${num}`, w / 2, 92);
          ctx.font = 'bold 16px sans-serif';
          ctx.fillStyle = band;
          ctx.fillText(bikeBadge, w / 2, 122);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    );
    plateCache.set(key, t);
    return t;
  };

  const tankDecalCache = new Map<string, THREE.CanvasTexture>();
  const bikeTankDecal = (
    paint: PaintVariant,
    brand: string,
    accentA: string,
    accentB: string,
    sticker: 'factory' | 'racing' | 'retro' | 'clean',
    side: -1 | 1
  ) => {
    const key = `${paint}|${brand}|${accentA}|${accentB}|${sticker}|${side}`;
    const hit = tankDecalCache.get(key);
    if (hit) return hit;
    const mx = (x: number, w: number) => (side === 1 ? w - x : x);
    const t = reg(
      makeCanvasTexture(
        512,
        256,
        (ctx, w) => {
          ctx.clearRect(0, 0, w, 256);
          if (sticker !== 'clean') {
            const stripe = (color: string, pts: Array<[number, number]>) => {
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.moveTo(mx(pts[0][0], w), pts[0][1]);
              for (let i = 1; i < pts.length; i++) ctx.lineTo(mx(pts[i][0], w), pts[i][1]);
              ctx.closePath();
              ctx.fill();
            };
            if (sticker === 'racing') {
              stripe('#f8fafc', [[18, 210], [496, 36], [500, 68], [92, 220]]);
              stripe('#e11d24', [[40, 198], [488, 60], [472, 108], [140, 206]]);
              stripe('#facc15', [[110, 208], [462, 114], [446, 138], [186, 220]]);
            } else if (sticker === 'retro') {
              stripe('#f5e6c4', [[30, 134], [482, 134], [482, 156], [30, 156]]);
              stripe(accentB, [[30, 118], [482, 118], [482, 130], [30, 130]]);
            } else {
              // Authentic factory sweeping graphics
              const isDark = paint === 'black';
              const s2 = isDark ? '#e62229' : accentA;
              stripe('#f4f4f4', [[26, 200], [488, 42], [496, 64], [110, 206]]);
              stripe(s2, [[42, 198], [484, 52], [472, 90], [160, 192]]);
              stripe(accentB, [[95, 190], [470, 88], [435, 128], [210, 184]]);
              stripe('#ffe13a', [[160, 212], [462, 118], [448, 138], [212, 218]]);
            }
          }

          const badgeX = side === 1 ? w - 154 : 154;
          ctx.save();
          ctx.translate(badgeX, 98);
          if (side === 1) ctx.scale(-1, 1);
          if (brand === 'Honda') {
            ctx.fillStyle = '#e5e7eb';
            ctx.strokeStyle = '#1d1e22';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(-64, -18);
            ctx.lineTo(62, -26);
            ctx.lineTo(38, -2);
            ctx.lineTo(-42, 10);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-58, -10);
            ctx.lineTo(52, -16);
            ctx.moveTo(-50, 0);
            ctx.lineTo(44, -8);
            ctx.stroke();
          } else {
            ctx.fillStyle = '#e5e7eb';
            ctx.strokeStyle = '#111317';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, -14, 24, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();

          ctx.fillStyle = '#f8f9fb';
          ctx.strokeStyle = '#1a1b1f';
          ctx.lineWidth = 4;
          ctx.font = 'bold italic 36px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.strokeText(brand.toUpperCase(), badgeX, 138);
          ctx.fillText(brand.toUpperCase(), badgeX, 138);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    );
    tankDecalCache.set(key, t);
    return t;
  };

  const sideDecalCache = new Map<string, THREE.CanvasTexture>();
  const bikeSideDecal = (
    paint: PaintVariant,
    badge: string,
    accentA: string,
    accentB: string,
    sticker: 'factory' | 'racing' | 'retro' | 'clean',
    side: -1 | 1
  ) => {
    const key = `${paint}|${badge}|${accentA}|${accentB}|${sticker}|${side}`;
    const hit = sideDecalCache.get(key);
    if (hit) return hit;
    const mx = (x: number, w: number) => (side === 1 ? w - x : x);
    const t = reg(
      makeCanvasTexture(
        384,
        256,
        (ctx, w) => {
          ctx.clearRect(0, 0, w, 256);
          if (sticker !== 'clean') {
            const stripe = (color: string, pts: Array<[number, number]>) => {
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.moveTo(mx(pts[0][0], w), pts[0][1]);
              for (let i = 1; i < pts.length; i++) ctx.lineTo(mx(pts[i][0], w), pts[i][1]);
              ctx.closePath();
              ctx.fill();
            };
            stripe('#f4f4f4', [[14, 170], [366, 48], [372, 74], [48, 190]]);
            stripe(paint === 'black' ? '#e62229' : accentA, [[22, 172], [362, 54], [352, 86], [82, 186]]);
            stripe(accentB, [[86, 176], [348, 92], [324, 126], [138, 188]]);
          }

          ctx.font = 'bold italic 68px "Barlow Condensed", sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#111216';
          ctx.lineWidth = 9;
          ctx.strokeText(badge, w / 2, 152);
          ctx.fillStyle = sticker === 'retro' ? '#fef3c7' : '#ffd53e';
          ctx.fillText(badge, w / 2, 152);
        },
        { srgb: true, anisotropy: maxAniso }
      )
    );
    sideDecalCache.set(key, t);
    return t;
  };

  // Soft radial smoke/dust/spray sprite for exhaust, shoulder dust, and rain mist
  const smokeSprite = reg(
    makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
        g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
        g.addColorStop(0.32, 'rgba(244,244,246,0.58)');
        g.addColorStop(0.68, 'rgba(220,222,226,0.18)');
        g.addColorStop(1.0, 'rgba(220,222,226,0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        // Subtle organic puff lobes
        const srng = seededRng(404);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + srng() * 0.5;
          const ox = cx + Math.cos(a) * (14 + srng() * 14);
          const oy = cy + Math.sin(a) * (14 + srng() * 14);
          const r = 22 + srng() * 16;
          const sg = ctx.createRadialGradient(ox, oy, 2, ox, oy, r);
          sg.addColorStop(0, 'rgba(255,255,255,0.34)');
          sg.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = sg;
          ctx.fillRect(0, 0, w, h);
        }
      },
      { srgb: true, anisotropy: 1 }
    )
  );

  // Tapered tire skid-mark decal strip with longitudinal tread streaks
  const skidTex = reg(
    makeCanvasTexture(
      64,
      128,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const vg = ctx.createLinearGradient(0, 0, 0, h);
        vg.addColorStop(0, 'rgba(10,10,12,0)');
        vg.addColorStop(0.18, 'rgba(10,10,12,0.88)');
        vg.addColorStop(0.82, 'rgba(10,10,12,0.88)');
        vg.addColorStop(1, 'rgba(10,10,12,0)');
        ctx.fillStyle = vg;
        ctx.fillRect(10, 0, w - 20, h);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(14, 0, 8, h);
        ctx.fillRect(w - 22, 0, 8, h);
        ctx.clearRect(w / 2 - 2, 0, 4, h);
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  // Pakistani car registration plate texture (white/green stripe)
  const carPlateTex = reg(
    makeCanvasTexture(
      256,
      76,
      (ctx, w, h) => {
        ctx.fillStyle = '#f1f3f5';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(0, 0, 38, h);
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('PK', 19, 43);
        ctx.fillStyle = '#111827';
        ctx.font = 'bold 34px "IBM Plex Mono", monospace';
        ctx.fillText('LEA 4812', 146, 49);
      },
      { srgb: true, anisotropy: maxAniso }
    )
  );

  return {
    asphaltMap,
    asphaltBump,
    asphaltRough,
    concreteMap,
    concreteBump,
    groundMap,
    groundBump,
    tireMap,
    tireBump,
    seatMap,
    seatBump,
    seatRearLogo,
    tankSticker,
    forkBadge,
    plateTex,
    headlightGlass,
    gripBump,
    shopWalls,
    houseWalls,
    barrierMap,
    skyMorning,
    skyGolden,
    skyDay,
    skyOvercast,
    skyNight,
    foliageTex,
    fabricBump,
    distanceSigns,
    signTextures,
    petrolFascia,
    switchLeftTex,
    contactShadow,
    billboards,
    drainTex,
    mudFlapTex,
    lampPoolTex,
    smokeSprite,
    skidTex,
    carPlateTex,
    plateFor,
    bikeTankDecal,
    bikeSideDecal,
    tankDecal,
    sideDecal,
    dispose: () => {
      allTex.forEach((t) => t.dispose());
    },
  };
}
