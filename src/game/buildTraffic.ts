import * as THREE from 'three';
import { TexturePack } from './textures';

export type TrafficKind =
  | 'sedan'
  | 'suv'
  | 'pickup'
  | 'van'
  | 'truck'
  | 'bus'
  | 'rickshaw'
  | 'cd70'
  | 'cg125'
  | 'delivery';

export interface BuiltTrafficVehicle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  halfW: number;
  halfL: number;
  headMat: THREE.MeshStandardMaterial;
  tailMat: THREE.MeshStandardMaterial;
  wheelRadius: number;
}

/**
 * Helper to extrude a side-profile silhouette (drawn with -X = front, +X = rear, +Y = up)
 * centered symmetrically on the X axis with smooth automotive bevels.
 */
function extrudeSideProfile(
  shape: THREE.Shape,
  width: number,
  bevelSize = 0.055,
  bevelThickness = 0.07,
  curveSegments = 14,
  bevelSegments = 3
): THREE.ExtrudeGeometry {
  const innerDepth = Math.max(0.05, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelSize,
    bevelThickness,
    bevelSegments,
    curveSegments,
    steps: 1,
  });
  geo.translate(0, 0, -innerDepth / 2);
  // Rotate so shape +X -> world +Z (rear), shape -X -> world -Z (front), depth Z -> world X (width)
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Create a rounded lower body shell shape with genuine circular wheel-arch cutouts */
function addWheelArches(
  s: THREE.Shape,
  frontZ: number,
  rearZ: number,
  sillY: number,
  archR: number
): void {
  // Assumes pen is already at front-lower corner (-halfL, sillY)
  s.lineTo(frontZ - archR, sillY);
  s.absarc(frontZ, sillY + 0.03, archR, Math.PI, 0, true);
  s.lineTo(rearZ - archR, sillY);
  s.absarc(rearZ, sillY + 0.03, archR, Math.PI, 0, true);
}

/** Build a high-detail rounded rubber tyre + multi-spoke alloy rim + brake rotor */
function makeCarWheel(
  radius: number,
  width: number,
  spokes: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  darkMat: THREE.Material,
  discMat: THREE.Material,
  cache: Map<string, THREE.BufferGeometry>
): THREE.Group {
  const wg = new THREE.Group();
  const key = `wh_${radius.toFixed(3)}_${width.toFixed(3)}_${spokes}`;
  let tireGeo = cache.get(key + '_t');
  if (!tireGeo) {
    // Lathed rounded tire profile (sidewall bulge + flat tread face!)
    const rimR = radius * 0.65;
    const hw = width * 0.5;
    const pts = [
      new THREE.Vector2(rimR, -hw * 0.86),
      new THREE.Vector2(rimR + (radius - rimR) * 0.42, -hw),
      new THREE.Vector2(radius * 0.96, -hw * 0.92),
      new THREE.Vector2(radius, -hw * 0.72),
      new THREE.Vector2(radius, hw * 0.72),
      new THREE.Vector2(radius * 0.96, hw * 0.92),
      new THREE.Vector2(rimR + (radius - rimR) * 0.42, hw),
      new THREE.Vector2(rimR, hw * 0.86),
    ];
    tireGeo = new THREE.LatheGeometry(pts, 24);
    tireGeo.rotateZ(Math.PI / 2);
    cache.set(key + '_t', tireGeo);
  }
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = false;
  tire.receiveShadow = true;
  wg.add(tire);

  const rimR = radius * 0.65;
  let barrelGeo = cache.get(key + '_b');
  if (!barrelGeo) {
    barrelGeo = new THREE.CylinderGeometry(rimR, rimR, width * 0.82, 20);
    barrelGeo.rotateZ(Math.PI / 2);
    cache.set(key + '_b', barrelGeo);
  }
  wg.add(new THREE.Mesh(barrelGeo, darkMat));

  let lipGeo = cache.get(key + '_l');
  if (!lipGeo) {
    lipGeo = new THREE.TorusGeometry(rimR * 0.98, radius * 0.048, 8, 20);
    lipGeo.rotateY(Math.PI / 2);
    cache.set(key + '_l', lipGeo);
  }
  for (const s of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, rimMat);
    lip.position.x = s * (width * 0.36);
    wg.add(lip);
  }

  // Brake rotor disc visible behind spokes
  let discGeo = cache.get(key + '_d');
  if (!discGeo) {
    discGeo = new THREE.CylinderGeometry(rimR * 0.70, rimR * 0.70, 0.025, 16);
    discGeo.rotateZ(Math.PI / 2);
    cache.set(key + '_d', discGeo);
  }
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.x = 0.02;
  wg.add(disc);

  // Center hub + sculpted alloy spokes
  let hubGeo = cache.get(key + '_h');
  if (!hubGeo) {
    hubGeo = new THREE.CylinderGeometry(rimR * 0.25, rimR * 0.28, width * 0.88, 12);
    hubGeo.rotateZ(Math.PI / 2);
    cache.set(key + '_h', hubGeo);
  }
  wg.add(new THREE.Mesh(hubGeo, rimMat));

  let spkGeo = cache.get(key + '_s');
  if (!spkGeo) {
    spkGeo = new THREE.BoxGeometry(width * 0.14, rimR * 0.86, radius * 0.12);
    cache.set(key + '_s', spkGeo);
  }
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    for (const s of [-1, 1]) {
      const sp = new THREE.Mesh(spkGeo, rimMat);
      sp.position.set(s * (width * 0.33), Math.cos(a) * rimR * 0.48, Math.sin(a) * rimR * 0.48);
      sp.rotation.x = a;
      wg.add(sp);
    }
  }
  return wg;
}

/** Build a sculpted motorcycle wheel with rubber tyre, rim lip, hub & real spokes */
function makeBikeWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  chromeMat: THREE.Material,
  hubMat: THREE.Material,
  cache: Map<string, THREE.BufferGeometry>
): THREE.Group {
  const wg = new THREE.Group();
  const key = `bw_${radius.toFixed(3)}_${width.toFixed(3)}`;
  let tireGeo = cache.get(key + '_t');
  if (!tireGeo) {
    tireGeo = new THREE.TorusGeometry(radius - width * 0.46, width * 0.48, 10, 22);
    tireGeo.rotateY(Math.PI / 2);
    cache.set(key + '_t', tireGeo);
  }
  wg.add(new THREE.Mesh(tireGeo, tireMat));

  let rimGeo = cache.get(key + '_r');
  if (!rimGeo) {
    rimGeo = new THREE.TorusGeometry(radius - width * 0.92, width * 0.18, 8, 22);
    rimGeo.rotateY(Math.PI / 2);
    cache.set(key + '_r', rimGeo);
  }
  wg.add(new THREE.Mesh(rimGeo, chromeMat));

  let hubGeo = cache.get(key + '_h');
  if (!hubGeo) {
    hubGeo = new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width * 0.85, 12);
    hubGeo.rotateZ(Math.PI / 2);
    cache.set(key + '_h', hubGeo);
  }
  wg.add(new THREE.Mesh(hubGeo, hubMat));

  let spkGeo = cache.get(key + '_s');
  if (!spkGeo) {
    spkGeo = new THREE.CylinderGeometry(0.004, 0.004, (radius - width * 0.92) * 1.92, 4);
    cache.set(key + '_s', spkGeo);
  }
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(spkGeo, chromeMat);
    sp.rotation.x = (i / 6) * Math.PI;
    wg.add(sp);
  }
  return wg;
}

export function createTrafficVehicleFactory(tex: TexturePack, isSoftwareGl: boolean) {
  const geoCache = new Map<string, THREE.BufferGeometry>();
  const matPool: THREE.Material[] = [];
  const regMat = <T extends THREE.Material>(m: T): T => {
    matPool.push(m);
    return m;
  };

  // Shared realistic PBR material library with crisp roughness/metalness contrast
  const tireMat = regMat(new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.90, metalness: 0.0 }));
  const rimMat = regMat(new THREE.MeshStandardMaterial({ color: 0xd5dce4, metalness: 0.94, roughness: 0.18 }));
  const chromeMat = regMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 1.0, roughness: 0.06 }));
  const discMat = regMat(new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.88, roughness: 0.30 }));
  const darkTrimMat = regMat(new THREE.MeshStandardMaterial({ color: 0x191c22, roughness: 0.62, metalness: 0.18 }));
  const grilleDarkMat = regMat(new THREE.MeshStandardMaterial({ color: 0x0e1013, roughness: 0.55, metalness: 0.3 }));
  const interiorMat = regMat(new THREE.MeshStandardMaterial({ color: 0x1c1e23, roughness: 0.92, metalness: 0.0 }));
  const seatFabricMat = regMat(new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.95, metalness: 0.0 }));
  const glassMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x142434,
      metalness: 0.12,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.52,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const opaqueGlassMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x111d2a,
      metalness: 0.82,
      roughness: 0.05,
      clearcoat: 1.0,
    })
  );
  const plateMat = regMat(new THREE.MeshStandardMaterial({ map: tex.carPlateTex, roughness: 0.42, metalness: 0.08 }));
  const amberMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffa818,
      emissive: new THREE.Color(0xff8c00),
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
  );
  const shadowMat = regMat(
    new THREE.MeshBasicMaterial({ map: tex.contactShadow, transparent: true, depthWrite: false, opacity: 0.62 })
  );
  const riderJacketMat = regMat(new THREE.MeshStandardMaterial({ color: 0x223042, roughness: 0.9, metalness: 0.02 }));
  const riderJeansMat = regMat(new THREE.MeshStandardMaterial({ color: 0x181e28, roughness: 0.94, metalness: 0.0 }));
  const helmetMat = regMat(
    new THREE.MeshPhysicalMaterial({ color: 0x181b22, roughness: 0.18, metalness: 0.22, clearcoat: 1.0 })
  );
  const truckCabRedMat = regMat(
    new THREE.MeshPhysicalMaterial({ color: 0x9b1f26, metalness: 0.42, roughness: 0.26, clearcoat: 0.85 })
  );
  const truckCargoMat = regMat(new THREE.MeshStandardMaterial({ color: 0x276240, roughness: 0.66, metalness: 0.12 }));
  const truckGoldMat = regMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.34, metalness: 0.45 }));
  const rickshawGreenMat = regMat(
    new THREE.MeshPhysicalMaterial({ color: 0x12663a, metalness: 0.35, roughness: 0.28, clearcoat: 0.78 })
  );
  const rickshawYellowMat = regMat(new THREE.MeshStandardMaterial({ color: 0xe5b822, roughness: 0.56, metalness: 0.08 }));
  const bedLinerMat = regMat(new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.92, metalness: 0.04 }));
  const deliveryBoxMat = regMat(
    new THREE.MeshPhysicalMaterial({ color: 0xea580c, roughness: 0.36, metalness: 0.08, clearcoat: 0.5 })
  );

  const getCached = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
    let g = geoCache.get(key);
    if (!g) {
      g = make();
      geoCache.set(key, g);
    }
    return g;
  };

  function buildVehicle(kind: TrafficKind, colorHex: number): BuiltTrafficVehicle {
    const g = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const cast = !isSoftwareGl;

    const headMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff8e2,
        emissive: new THREE.Color(0xffe8a6),
        emissiveIntensity: 1.3,
        roughness: 0.12,
      })
    );
    const tailMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xd91c1c,
        emissive: new THREE.Color(0xff1e1e),
        emissiveIntensity: 0.9,
        roughness: 0.18,
      })
    );
    const paintMat = regMat(
      new THREE.MeshPhysicalMaterial({
        color: colorHex,
        metalness: 0.56,
        roughness: 0.20,
        clearcoat: 1.0,
        clearcoatRoughness: 0.07,
      })
    );

    const add = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x = 0,
      y = 0,
      z = 0,
      rx = 0,
      ry = 0,
      rz = 0,
      shadow = cast
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = shadow;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    const addShadow = (w: number, l: number) => {
      const s = new THREE.Mesh(
        getCached(`sh_${w.toFixed(2)}_${l.toFixed(2)}`, () => new THREE.PlaneGeometry(w, l)),
        shadowMat
      );
      s.rotation.x = -Math.PI / 2;
      s.position.y = 0.032;
      g.add(s);
    };

    const addMirrorPair = (halfW: number, y: number, z: number) => {
      const stalkGeo = getCached('mir_stalk', () => new THREE.BoxGeometry(0.14, 0.038, 0.045));
      const capGeo = getCached('mir_cap', () => {
        const sh = new THREE.Shape();
        sh.absellipse(0, 0, 0.095, 0.062, 0, Math.PI * 2, false, 0);
        return new THREE.ExtrudeGeometry(sh, { depth: 0.065, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.018, bevelSegments: 2 });
      });
      for (const s of [-1, 1]) {
        add(stalkGeo, darkTrimMat, s * (halfW + 0.05), y - 0.01, z, 0, s * -0.18, s * 0.25, false);
        add(capGeo, paintMat, s * (halfW + 0.14), y + 0.01, z + 0.015, 0, s * 0.18, 0, false);
      }
    };

    const addHandles = (halfW: number, y: number, zs: number[]) => {
      const hg = getCached('door_handle', () => new THREE.BoxGeometry(0.035, 0.034, 0.15));
      for (const s of [-1, 1]) {
        for (const z of zs) add(hg, chromeMat, s * (halfW + 0.018), y, z, 0, 0, 0, false);
      }
    };

    const addDoorSeams = (halfW: number, y: number, h: number, zs: number[]) => {
      const sg = getCached(`seam_${h.toFixed(2)}`, () => new THREE.BoxGeometry(0.01, h, 0.016));
      for (const s of [-1, 1]) {
        for (const z of zs) add(sg, darkTrimMat, s * (halfW + 0.008), y, z, 0, 0, 0, false);
      }
    };

    const addSlattedGrille = (w: number, h: number, z: number, y: number, slats = 3) => {
      add(getCached(`gr_bg_${w.toFixed(2)}_${h.toFixed(2)}`, () => new THREE.BoxGeometry(w, h, 0.06)), grilleDarkMat, 0, y, z, 0, 0, 0, false);
      const sg = getCached(`gr_sl_${w.toFixed(2)}`, () => new THREE.BoxGeometry(w * 0.94, 0.022, 0.075));
      for (let i = 0; i < slats; i++) {
        const sy = y - h * 0.34 + (i / Math.max(1, slats - 1)) * h * 0.68;
        add(sg, chromeMat, 0, sy, z - 0.006, 0, 0, 0, false);
      }
    };

    const addInterior = (cabinW: number, floorY: number, frontZ: number, rearZ: number, rows = 2) => {
      // Dark floor tub & dash
      add(getCached(`int_fl_${cabinW.toFixed(2)}_${(rearZ - frontZ).toFixed(2)}`, () => new THREE.BoxGeometry(cabinW * 0.9, 0.08, rearZ - frontZ)), interiorMat, 0, floorY, (frontZ + rearZ) * 0.5, 0, 0, 0, false);
      add(getCached(`int_da_${cabinW.toFixed(2)}`, () => new THREE.BoxGeometry(cabinW * 0.92, 0.28, 0.34)), interiorMat, 0, floorY + 0.26, frontZ + 0.18, -0.14, 0, 0, false);
      // Steering wheel (right-hand drive for Pakistan!)
      const sw = new THREE.Mesh(getCached('steer_wh', () => new THREE.TorusGeometry(0.14, 0.022, 6, 14)), darkTrimMat);
      sw.position.set(cabinW * 0.25, floorY + 0.42, frontZ + 0.42);
      sw.rotation.x = 0.55;
      g.add(sw);
      // Front seats + headrests
      const seatGeo = getCached('car_seat', () => new THREE.BoxGeometry(0.42, 0.44, 0.14));
      const headGeo = getCached('car_head', () => new THREE.BoxGeometry(0.22, 0.14, 0.10));
      for (const sx of [-cabinW * 0.24, cabinW * 0.24]) {
        add(seatGeo, seatFabricMat, sx, floorY + 0.34, frontZ + 0.72, 0.18, 0, 0, false);
        add(headGeo, seatFabricMat, sx, floorY + 0.62, frontZ + 0.78, 0.12, 0, 0, false);
      }
      if (rows >= 2) {
        add(
          getCached(`rear_b_${cabinW.toFixed(2)}`, () => new THREE.BoxGeometry(cabinW * 0.84, 0.42, 0.18)),
          seatFabricMat,
          0,
          floorY + 0.34,
          rearZ - 0.28,
          0.16,
          0,
          0,
          false
        );
      }
    };

    const addPlate = (y: number, z: number, front: boolean) => {
      const p = add(getCached('pk_plate', () => new THREE.PlaneGeometry(0.46, 0.13)), plateMat, 0, y, z, 0, front ? Math.PI : 0, 0, false);
      p.position.z = z + (front ? -0.01 : 0.01);
    };

    // ==================== 1. SCULPTED SEDAN (Corolla / Civic Silhouette) ====================
    if (kind === 'sedan') {
      const r = 0.32;
      addShadow(2.26, 4.6);
      const bodyGeo = getCached('sedan_body', () => {
        const s = new THREE.Shape();
        s.moveTo(-2.06, 0.28);
        addWheelArches(s, -1.28, 1.24, 0.28, 0.37);
        s.lineTo(2.04, 0.30);
        s.quadraticCurveTo(2.14, 0.36, 2.12, 0.62);
        s.quadraticCurveTo(2.10, 0.88, 1.92, 0.94); // trunk lid
        s.lineTo(1.26, 0.96);
        s.lineTo(0.86, 0.96);
        // Low-beltline side shoulder leading to tapered hood
        s.lineTo(-1.02, 0.92);
        s.quadraticCurveTo(-1.68, 0.88, -2.02, 0.72); // sculpted hood slope
        s.quadraticCurveTo(-2.14, 0.60, -2.10, 0.38);
        s.closePath();
        return extrudeSideProfile(s, 1.78, 0.045, 0.075, 16, 3);
      });
      add(bodyGeo, paintMat, 0, 0, 0);

      // Sculpted roof dome & A/B/C pillars
      const roofGeo = getCached('sedan_roof', () => {
        const s = new THREE.Shape();
        s.moveTo(-0.56, 1.38);
        s.quadraticCurveTo(0.18, 1.48, 0.82, 1.38);
        s.lineTo(0.76, 1.31);
        s.quadraticCurveTo(0.18, 1.40, -0.52, 1.31);
        s.closePath();
        return extrudeSideProfile(s, 1.46, 0.03, 0.055, 12, 2);
      });
      add(roofGeo, paintMat, 0, 0, 0);

      // Pillars (sloped A, vertical B, fastback C)
      const aPillar = getCached('sedan_apillar', () => new THREE.BoxGeometry(0.07, 0.62, 0.075));
      const bPillar = getCached('sedan_bpillar', () => new THREE.BoxGeometry(0.06, 0.44, 0.08));
      const cPillar = getCached('sedan_cpillar', () => new THREE.BoxGeometry(0.085, 0.60, 0.14));
      for (const sx of [-0.69, 0.69]) {
        add(aPillar, paintMat, sx, 1.15, -0.78, 0.68, 0, sx > 0 ? 0.1 : -0.1);
        add(bPillar, darkTrimMat, sx * 1.03, 1.15, 0.10, 0, 0, sx > 0 ? 0.12 : -0.12);
        add(cPillar, paintMat, sx, 1.15, 0.98, -0.72, 0, sx > 0 ? 0.12 : -0.12);
      }

      // Visible interior cabin behind clear tinted physical glass
      addInterior(1.44, 0.64, -0.82, 1.02, 2);
      add(getCached('sedan_ws_f', () => new THREE.PlaneGeometry(1.38, 0.66)), glassMat, 0, 1.14, -0.79, -0.86, Math.PI, 0, false);
      add(getCached('sedan_ws_r', () => new THREE.PlaneGeometry(1.34, 0.60)), glassMat, 0, 1.14, 1.00, -0.84, 0, 0, false);
      const sideGlassGeo = getCached('sedan_sg', () => {
        const s = new THREE.Shape();
        s.moveTo(-0.94, 0.94);
        s.lineTo(-0.52, 1.32);
        s.lineTo(0.76, 1.32);
        s.lineTo(1.22, 0.96);
        s.closePath();
        const gg = new THREE.ShapeGeometry(s);
        gg.rotateY(-Math.PI / 2);
        return gg;
      });
      for (const sx of [-0.735, 0.735]) add(sideGlassGeo, glassMat, sx, 0, 0, 0, 0, 0, false);

      // Bumpers, chrome grille, door seams/handles, wing mirrors, plates
      add(getCached('sedan_bmp_f', () => new THREE.BoxGeometry(1.80, 0.18, 0.20)), darkTrimMat, 0, 0.34, -2.08);
      add(getCached('sedan_bmp_r', () => new THREE.BoxGeometry(1.80, 0.20, 0.20)), darkTrimMat, 0, 0.38, 2.08);
      addSlattedGrille(0.96, 0.18, -2.14, 0.62, 3);
      addDoorSeams(0.89, 0.64, 0.56, [-0.62, 0.12, 0.90]);
      addHandles(0.89, 0.80, [-0.08, 0.72]);
      addMirrorPair(0.78, 0.96, -0.68);
      addPlate(0.36, -2.19, true);
      addPlate(0.56, 2.15, false);

      // Separate projector headlights, amber corners, multi-element taillights & tailpipe
      const hlGeo = getCached('sedan_hl', () => new THREE.BoxGeometry(0.32, 0.13, 0.08));
      const tlGeo = getCached('sedan_tl', () => new THREE.BoxGeometry(0.40, 0.14, 0.08));
      for (const sx of [-0.66, 0.66]) {
        add(hlGeo, headMat, sx, 0.68, -2.09, -0.1, sx > 0 ? 0.12 : -0.12, 0, false);
        add(getCached('amb_dot', () => new THREE.BoxGeometry(0.08, 0.10, 0.07)), amberMat, sx * 1.18, 0.68, -2.04, 0, 0, 0, false);
        add(tlGeo, tailMat, sx * 0.94, 0.78, 2.11, 0, 0, 0, false);
      }
      add(getCached('car_pipe', () => new THREE.CylinderGeometry(0.038, 0.038, 0.28, 10)), chromeMat, 0.52, 0.26, 2.14, Math.PI / 2, 0, 0, false);

      for (const sx of [-0.84, 0.84]) {
        for (const sz of [-1.28, 1.24]) {
          const wh = makeCarWheel(r, 0.22, 5, tireMat, rimMat, darkTrimMat, discMat, geoCache);
          wh.position.set(sx, r, sz);
          g.add(wh);
          wheels.push(wh);
        }
      }
      return { group: g, wheels, halfW: 0.94, halfL: 2.16, headMat, tailMat, wheelRadius: r };
    }

    // ==================== 2. SCULPTED SUV (Fortuner / Prado Silhouette) ====================
    if (kind === 'suv') {
      const r = 0.40;
      addShadow(2.46, 5.1);
      const bodyGeo = getCached('suv_body', () => {
        const s = new THREE.Shape();
        s.moveTo(-2.22, 0.36);
        addWheelArches(s, -1.42, 1.40, 0.36, 0.45);
        s.lineTo(2.22, 0.38);
        s.quadraticCurveTo(2.30, 0.52, 2.26, 1.06);
        s.lineTo(2.06, 1.08);
        s.lineTo(-1.12, 1.08);
        s.quadraticCurveTo(-1.82, 1.06, -2.18, 0.94); // muscular high hood
        s.quadraticCurveTo(-2.30, 0.80, -2.26, 0.46);
        s.closePath();
        return extrudeSideProfile(s, 1.96, 0.05, 0.08, 16, 3);
      });
      add(bodyGeo, paintMat, 0, 0, 0);

      // Tall sculpted SUV roof dome + pillars
      const roofGeo = getCached('suv_roof', () => {
        const s = new THREE.Shape();
        s.moveTo(-0.76, 1.66);
        s.quadraticCurveTo(0.65, 1.76, 1.92, 1.66);
        s.lineTo(1.88, 1.56);
        s.quadraticCurveTo(0.65, 1.64, -0.70, 1.56);
        s.closePath();
        return extrudeSideProfile(s, 1.72, 0.035, 0.06, 12, 2);
      });
      add(roofGeo, paintMat, 0, 0, 0);

      for (const sx of [-0.82, 0.82]) {
        add(getCached('suv_a', () => new THREE.BoxGeometry(0.08, 0.68, 0.085)), paintMat, sx, 1.36, -0.96, 0.56, 0, sx > 0 ? 0.08 : -0.08);
        add(getCached('suv_b', () => new THREE.BoxGeometry(0.07, 0.58, 0.085)), darkTrimMat, sx * 1.02, 1.34, 0.08);
        add(getCached('suv_c', () => new THREE.BoxGeometry(0.09, 0.60, 0.14)), paintMat, sx, 1.35, 1.04);
        add(getCached('suv_d', () => new THREE.BoxGeometry(0.09, 0.64, 0.16)), paintMat, sx, 1.35, 1.94, -0.22);
        // Side step running board & roof rail
        add(getCached('suv_step', () => new THREE.BoxGeometry(0.20, 0.06, 2.02)), darkTrimMat, sx * 1.18, 0.34, 0.0);
        add(getCached('suv_rail', () => new THREE.BoxGeometry(0.06, 0.07, 2.18)), darkTrimMat, sx * 0.86, 1.76, 0.58);
      }

      addInterior(1.66, 0.78, -0.98, 1.72, 2);
      add(getCached('suv_ws_f', () => new THREE.PlaneGeometry(1.60, 0.68)), glassMat, 0, 1.36, -0.96, -0.64, Math.PI, 0, false);
      add(getCached('suv_ws_r', () => new THREE.PlaneGeometry(1.56, 0.58)), glassMat, 0, 1.35, 1.98, -0.24, 0, 0, false);
      for (const sx of [-0.85, 0.85]) {
        add(getCached('suv_sg', () => new THREE.PlaneGeometry(2.74, 0.54)), glassMat, sx, 1.35, 0.56, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, false);
      }

      add(getCached('suv_bmp_f', () => new THREE.BoxGeometry(1.98, 0.24, 0.24)), darkTrimMat, 0, 0.42, -2.26);
      add(getCached('suv_bmp_r', () => new THREE.BoxGeometry(1.98, 0.22, 0.22)), darkTrimMat, 0, 0.44, 2.26);
      addSlattedGrille(1.16, 0.30, -2.30, 0.80, 4);
      addDoorSeams(0.98, 0.74, 0.68, [-0.84, 0.06, 0.96]);
      addHandles(0.98, 0.94, [-0.14, 0.78]);
      addMirrorPair(0.88, 1.14, -0.82);
      addPlate(0.42, -2.39, true);
      addPlate(0.76, 2.30, false);

      for (const sx of [-0.74, 0.74]) {
        add(getCached('suv_hl', () => new THREE.BoxGeometry(0.38, 0.16, 0.09)), headMat, sx, 0.86, -2.26, 0, sx > 0 ? 0.1 : -0.1, 0, false);
        add(getCached('suv_tl', () => new THREE.BoxGeometry(0.36, 0.22, 0.08)), tailMat, sx, 0.94, 2.27, 0, 0, 0, false);
      }

      for (const sx of [-0.96, 0.96]) {
        for (const sz of [-1.42, 1.40]) {
          const wh = makeCarWheel(r, 0.27, 6, tireMat, rimMat, darkTrimMat, discMat, geoCache);
          wh.position.set(sx, r, sz);
          g.add(wh);
          wheels.push(wh);
        }
      }
      return { group: g, wheels, halfW: 1.06, halfL: 2.36, headMat, tailMat, wheelRadius: r };
    }

    // ==================== 3. SCULPTED PICKUP (Hilux Revo Double-Cab) ====================
    if (kind === 'pickup') {
      const r = 0.38;
      addShadow(2.4, 5.1);
      const bodyGeo = getCached('pickup_body', () => {
        const s = new THREE.Shape();
        s.moveTo(-2.34, 0.34);
        addWheelArches(s, -1.52, 1.42, 0.34, 0.43);
        s.lineTo(2.34, 0.38);
        s.lineTo(2.36, 1.04); // tailgate
        s.lineTo(0.46, 1.04); // cargo bed lip
        s.lineTo(0.46, 1.06);
        s.lineTo(-1.14, 1.04);
        s.quadraticCurveTo(-1.90, 1.02, -2.28, 0.86);
        s.quadraticCurveTo(-2.40, 0.72, -2.36, 0.44);
        s.closePath();
        return extrudeSideProfile(s, 1.90, 0.05, 0.075, 14, 3);
      });
      add(bodyGeo, paintMat, 0, 0, 0);

      // Cab roof + pillars + tubular roll bar
      const cabRoof = getCached('pk_roof', () => {
        const s = new THREE.Shape();
        s.moveTo(-0.78, 1.62);
        s.quadraticCurveTo(-0.16, 1.70, 0.42, 1.62);
        s.lineTo(0.40, 1.54);
        s.quadraticCurveTo(-0.16, 1.60, -0.74, 1.54);
        s.closePath();
        return extrudeSideProfile(s, 1.64, 0.03, 0.055, 10, 2);
      });
      add(cabRoof, paintMat, 0, 0, 0);
      for (const sx of [-0.79, 0.79]) {
        add(getCached('pk_a', () => new THREE.BoxGeometry(0.08, 0.64, 0.08)), paintMat, sx, 1.32, -0.96, 0.54, 0, sx > 0 ? 0.08 : -0.08);
        add(getCached('pk_b', () => new THREE.BoxGeometry(0.07, 0.54, 0.08)), darkTrimMat, sx * 1.02, 1.31, -0.18);
        add(getCached('pk_c', () => new THREE.BoxGeometry(0.10, 0.58, 0.14)), paintMat, sx, 1.31, 0.36);
        add(getCached('pk_bar', () => new THREE.CylinderGeometry(0.035, 0.035, 0.56, 8)), chromeMat, sx * 0.94, 1.36, 0.78, -0.42);
      }
      add(getCached('pk_bar_top', () => new THREE.CylinderGeometry(0.035, 0.035, 1.52, 8)), chromeMat, 0, 1.60, 0.65, 0, 0, Math.PI / 2);

      // Lined cargo bed floor + side wall caps
      add(getCached('pk_bed', () => new THREE.BoxGeometry(1.66, 0.14, 1.78)), bedLinerMat, 0, 0.98, 1.36, 0, 0, 0, false);
      addInterior(1.60, 0.74, -0.98, 0.32, 2);
      add(getCached('pk_ws_f', () => new THREE.PlaneGeometry(1.54, 0.62)), glassMat, 0, 1.32, -0.97, -0.62, Math.PI, 0, false);
      add(getCached('pk_ws_r', () => new THREE.PlaneGeometry(1.50, 0.50)), glassMat, 0, 1.31, 0.42, 0, 0, 0, false);
      for (const sx of [-0.82, 0.82]) {
        add(getCached('pk_sg', () => new THREE.PlaneGeometry(1.18, 0.48)), glassMat, sx, 1.31, -0.26, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, false);
      }

      add(getCached('pk_bmp_f', () => new THREE.BoxGeometry(1.92, 0.24, 0.22)), darkTrimMat, 0, 0.42, -2.38);
      add(getCached('pk_bmp_r', () => new THREE.BoxGeometry(1.92, 0.20, 0.22)), chromeMat, 0, 0.42, 2.38);
      addSlattedGrille(1.18, 0.28, -2.41, 0.76, 3);
      addDoorSeams(0.95, 0.70, 0.62, [-0.84, -0.18, 0.40]);
      addHandles(0.95, 0.90, [-0.36, 0.22]);
      addMirrorPair(0.84, 1.12, -0.82);
      addPlate(0.42, -2.50, true);
      addPlate(0.68, 2.40, false);

      for (const sx of [-0.72, 0.72]) {
        add(getCached('pk_hl', () => new THREE.BoxGeometry(0.34, 0.16, 0.08)), headMat, sx, 0.82, -2.38, 0, 0, 0, false);
        add(getCached('pk_tl', () => new THREE.BoxGeometry(0.24, 0.28, 0.08)), tailMat, sx * 1.14, 0.84, 2.38, 0, 0, 0, false);
      }

      for (const sx of [-0.94, 0.94]) {
        for (const sz of [-1.52, 1.42]) {
          const wh = makeCarWheel(r, 0.26, 6, tireMat, rimMat, darkTrimMat, discMat, geoCache);
          wh.position.set(sx, r, sz);
          g.add(wh);
          wheels.push(wh);
        }
      }
      return { group: g, wheels, halfW: 1.04, halfL: 2.44, headMat, tailMat, wheelRadius: r };
    }

    // ==================== 4. SCULPTED HIACE VAN ====================
    if (kind === 'van') {
      const r = 0.34;
      addShadow(2.26, 4.9);
      const bodyGeo = getCached('van_body', () => {
        const s = new THREE.Shape();
        s.moveTo(-2.14, 0.30);
        addWheelArches(s, -1.40, 1.38, 0.30, 0.40);
        s.lineTo(2.14, 0.32);
        s.quadraticCurveTo(2.26, 0.42, 2.24, 1.06);
        s.lineTo(2.18, 1.72);
        s.quadraticCurveTo(2.14, 1.88, 1.94, 1.88);
        s.lineTo(-1.38, 1.88);
        s.quadraticCurveTo(-1.72, 1.86, -1.96, 1.54);
        s.quadraticCurveTo(-2.18, 1.16, -2.26, 0.78);
        s.lineTo(-2.22, 0.38);
        s.closePath();
        return extrudeSideProfile(s, 1.88, 0.05, 0.075, 16, 3);
      });
      add(bodyGeo, paintMat, 0, 0, 0);

      // Recessed panoramic tinted windows + visible pillars & passenger interior
      add(getCached('van_ws_f', () => new THREE.PlaneGeometry(1.66, 0.64)), opaqueGlassMat, 0, 1.42, -1.98, -0.52, Math.PI, 0, false);
      add(getCached('van_ws_r', () => new THREE.PlaneGeometry(1.60, 0.56)), opaqueGlassMat, 0, 1.44, 2.24, -0.06, 0, 0, false);
      for (const sx of [-0.955, 0.955]) {
        add(getCached('van_sg', () => new THREE.PlaneGeometry(3.48, 0.58)), opaqueGlassMat, sx, 1.42, 0.14, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, false);
        for (const pz of [-0.62, 0.28, 1.16]) {
          add(getCached('van_pil', () => new THREE.BoxGeometry(0.05, 0.60, 0.09)), darkTrimMat, sx * 1.005, 1.42, pz, 0, 0, 0, false);
        }
      }
      add(getCached('van_rack', () => new THREE.BoxGeometry(1.42, 0.06, 2.5)), darkTrimMat, 0, 1.97, 0.22, 0, 0, 0, false);
      add(getCached('van_bmp_f', () => new THREE.BoxGeometry(1.90, 0.20, 0.18)), darkTrimMat, 0, 0.36, -2.26);
      add(getCached('van_bmp_r', () => new THREE.BoxGeometry(1.90, 0.20, 0.18)), darkTrimMat, 0, 0.38, 2.26);
      addSlattedGrille(1.06, 0.24, -2.28, 0.64, 3);
      addHandles(0.94, 0.96, [-0.94, 0.42]);
      addMirrorPair(0.88, 1.24, -1.78);
      addPlate(0.36, -2.36, true);
      addPlate(0.58, 2.28, false);
      for (const sx of [-0.70, 0.70]) {
        add(getCached('van_hl', () => new THREE.BoxGeometry(0.32, 0.16, 0.08)), headMat, sx, 0.72, -2.26, 0, 0, 0, false);
        add(getCached('van_tl', () => new THREE.BoxGeometry(0.24, 0.34, 0.08)), tailMat, sx * 1.12, 0.86, 2.26, 0, 0, 0, false);
      }

      for (const sx of [-0.90, 0.90]) {
        for (const sz of [-1.40, 1.38]) {
          const wh = makeCarWheel(r, 0.23, 5, tireMat, rimMat, darkTrimMat, discMat, geoCache);
          wh.position.set(sx, r, sz);
          g.add(wh);
          wheels.push(wh);
        }
      }
      return { group: g, wheels, halfW: 0.99, halfL: 2.34, headMat, tailMat, wheelRadius: r };
    }

    // ==================== 5. SCULPTED PAKISTANI COACH BUS ====================
    if (kind === 'bus') {
      const r = 0.48;
      addShadow(3.0, 10.9);
      const bodyGeo = getCached('bus_body', () => {
        const s = new THREE.Shape();
        s.moveTo(-5.05, 0.46);
        addWheelArches(s, -3.45, 3.05, 0.46, 0.56);
        s.lineTo(5.02, 0.48);
        s.quadraticCurveTo(5.16, 0.68, 5.14, 2.86);
        s.quadraticCurveTo(5.08, 3.12, 4.78, 3.12);
        s.lineTo(-4.48, 3.12);
        s.quadraticCurveTo(-4.98, 3.08, -5.12, 2.66);
        s.quadraticCurveTo(-5.22, 1.72, -5.16, 0.64);
        s.closePath();
        return extrudeSideProfile(s, 2.50, 0.06, 0.08, 16, 3);
      });
      add(bodyGeo, paintMat, 0, 0, 0);

      // Panoramic curved glass, side window bays, livery band, luggage hatches & roof AC pods
      add(getCached('bus_ws_f', () => new THREE.PlaneGeometry(2.36, 1.18)), opaqueGlassMat, 0, 2.16, -5.18, -0.06, Math.PI, 0, false);
      add(getCached('bus_band', () => new THREE.BoxGeometry(2.55, 0.24, 10.15)), truckGoldMat, 0, 1.32, 0, 0, 0, 0, false);
      add(getCached('bus_ac', () => new THREE.BoxGeometry(1.62, 0.30, 3.3)), chromeMat, 0, 3.24, -0.4);
      for (const sx of [-1.265, 1.265]) {
        add(getCached('bus_sg', () => new THREE.PlaneGeometry(8.95, 0.88)), opaqueGlassMat, sx, 2.26, -0.08, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, false);
        for (let bz = -3.8; bz <= 3.8; bz += 1.52) {
          add(getCached('bus_pil', () => new THREE.BoxGeometry(0.05, 0.92, 0.09)), darkTrimMat, sx * 1.004, 2.26, bz, 0, 0, 0, false);
        }
        // Luggage bay handles
        for (const lz of [-1.6, 0.4]) {
          add(getCached('bus_h', () => new THREE.BoxGeometry(0.04, 0.08, 0.16)), chromeMat, sx * 1.01, 0.82, lz, 0, 0, 0, false);
        }
      }
      add(getCached('bus_bmp_f', () => new THREE.BoxGeometry(2.52, 0.26, 0.20)), darkTrimMat, 0, 0.56, -5.22);
      addSlattedGrille(1.42, 0.36, -5.20, 0.96, 4);
      addMirrorPair(1.16, 2.18, -4.96);
      addPlate(0.56, -5.33, true);
      addPlate(0.62, 5.20, false);
      for (const sx of [-0.88, 0.88]) {
        add(getCached('bus_hl', () => new THREE.BoxGeometry(0.42, 0.20, 0.08)), headMat, sx, 0.88, -5.19, 0, 0, 0, false);
        add(getCached('bus_tl', () => new THREE.BoxGeometry(0.40, 0.32, 0.08)), tailMat, sx, 1.02, 5.18, 0, 0, 0, false);
      }
      for (const sx of [-1.18, 1.18]) {
        for (const sz of [-3.45, 3.05]) {
          const wh = makeCarWheel(r, 0.30, 6, tireMat, rimMat, darkTrimMat, discMat, geoCache);
          wh.position.set(sx, r, sz);
          g.add(wh);
          wheels.push(wh);
        }
      }
      return { group: g, wheels, halfW: 1.32, halfL: 5.28, headMat, tailMat, wheelRadius: r };
    }

    // ==================== 6. SCULPTED PAKISTANI BEDFORD/HINO TRUCK ====================
    if (kind === 'truck') {
      const r = 0.46;
      addShadow(2.85, 7.9);
      // Heavy steel ladder chassis
      add(getCached('trk_frame', () => new THREE.BoxGeometry(1.96, 0.28, 7.25)), darkTrimMat, 0, 0.58, 0);
      // Sculpted rounded cab
      const cabGeo = getCached('trk_cab', () => {
        const s = new THREE.Shape();
        s.moveTo(-3.45, 0.48);
        s.lineTo(-2.42 - 0.54, 0.48);
        s.absarc(-2.42, 0.51, 0.54, Math.PI, 0, true);
        s.lineTo(-1.25, 0.48);
        s.lineTo(-1.25, 2.26);
        s.quadraticCurveTo(-1.35, 2.48, -1.75, 2.48);
        s.lineTo(-2.98, 2.46);
        s.quadraticCurveTo(-3.45, 2.42, -3.52, 1.88);
        s.quadraticCurveTo(-3.62, 1.32, -3.58, 0.56);
        s.closePath();
        return extrudeSideProfile(s, 2.22, 0.055, 0.075, 14, 3);
      });
      add(cabGeo, truckCabRedMat, 0, 0, 0);

      // Iconic arched Pakistani truck crown visor ("taj")
      const crownGeo = getCached('trk_crown', () => {
        const s = new THREE.Shape();
        s.moveTo(-1.12, 0);
        s.quadraticCurveTo(0, 0.58, 1.12, 0);
        s.lineTo(1.12, -0.20);
        s.quadraticCurveTo(0, 0.24, -1.12, -0.20);
        s.closePath();
        return new THREE.ExtrudeGeometry(s, { depth: 0.46, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 2 });
      });
      add(crownGeo, truckGoldMat, 0, 2.46, -3.12);

      // Ribbed cargo box + decorative painted bands + roof frame
      add(getCached('trk_cargo', () => new THREE.BoxGeometry(2.44, 2.38, 4.96)), truckCargoMat, 0, 1.92, 1.24);
      add(getCached('trk_band1', () => new THREE.BoxGeometry(2.49, 0.24, 5.02)), truckGoldMat, 0, 1.28, 1.24, 0, 0, 0, false);
      add(getCached('trk_band2', () => new THREE.BoxGeometry(2.49, 0.18, 5.02)), truckCabRedMat, 0, 2.74, 1.24, 0, 0, 0, false);
      for (const sx of [-1.24, 1.24]) {
        for (let rz = -0.9; rz <= 3.3; rz += 0.84) {
          add(getCached('trk_rib', () => new THREE.BoxGeometry(0.06, 2.32, 0.08)), darkTrimMat, sx, 1.92, rz, 0, 0, 0, false);
        }
      }
      add(getCached('trk_ws', () => new THREE.PlaneGeometry(2.04, 0.68)), opaqueGlassMat, 0, 1.88, -3.56, -0.10, Math.PI, 0, false);
      add(getCached('trk_bmp', () => new THREE.BoxGeometry(2.30, 0.26, 0.22)), chromeMat, 0, 0.56, -3.62);
      addSlattedGrille(1.42, 0.44, -3.61, 1.04, 4);
      addMirrorPair(1.06, 1.80, -3.22);
      addPlate(0.56, -3.74, true);
      addPlate(0.66, 3.74, false);
      for (const sx of [-0.78, 0.78]) {
        add(getCached('trk_hl', () => new THREE.BoxGeometry(0.36, 0.20, 0.08)), headMat, sx, 0.90, -3.60, 0, 0, 0, false);
        add(getCached('trk_tl', () => new THREE.BoxGeometry(0.36, 0.20, 0.08)), tailMat, sx, 0.82, 3.74, 0, 0, 0, false);
      }
      for (const sx of [-1.14, 1.14]) {
        for (const sz of [-2.42, 1.56, 2.78]) {
          const wh = makeCarWheel(r, 0.28, 6, tireMat, rimMat, darkTrimMat, discMat, geoCache);
          wh.position.set(sx, r, sz);
          g.add(wh);
          wheels.push(wh);
        }
      }
      return { group: g, wheels, halfW: 1.28, halfL: 3.78, headMat, tailMat, wheelRadius: r };
    }

    // ==================== 7. SCULPTED PAKISTANI AUTO RICKSHAW ====================
    if (kind === 'rickshaw') {
      const r = 0.24;
      addShadow(1.66, 2.8);
      // Lower curved chassis tub
      const bodyGeo = getCached('rick_body', () => {
        const s = new THREE.Shape();
        s.moveTo(-1.12, 0.28);
        s.lineTo(1.12, 0.30);
        s.quadraticCurveTo(1.22, 0.60, 1.08, 0.90);
        s.lineTo(-0.36, 0.90);
        s.lineTo(-0.62, 0.96);
        s.quadraticCurveTo(-1.10, 0.96, -1.18, 0.56);
        s.closePath();
        return extrudeSideProfile(s, 1.22, 0.04, 0.06, 12, 2);
      });
      add(bodyGeo, rickshawGreenMat, 0, 0, 0);

      // Arched yellow canopy + rear curtain
      const roofGeo = getCached('rick_roof', () => {
        const s = new THREE.Shape();
        s.moveTo(-0.66, 1.56);
        s.quadraticCurveTo(0.26, 1.72, 1.08, 1.52);
        s.lineTo(1.06, 0.90);
        s.lineTo(0.76, 0.90);
        s.lineTo(0.76, 1.44);
        s.quadraticCurveTo(0.20, 1.58, -0.62, 1.46);
        s.closePath();
        return extrudeSideProfile(s, 1.20, 0.03, 0.05, 12, 2);
      });
      add(roofGeo, rickshawYellowMat, 0, 0, 0);
      add(getCached('rick_ws', () => new THREE.PlaneGeometry(0.98, 0.52)), glassMat, 0, 1.22, -0.62, -0.24, Math.PI, 0, false);
      add(getCached('rick_bench', () => new THREE.BoxGeometry(1.02, 0.22, 0.44)), seatFabricMat, 0, 0.66, 0.48, 0, 0, 0, false);
      for (const sx of [-0.55, 0.55]) {
        add(getCached('rick_post', () => new THREE.CylinderGeometry(0.018, 0.018, 0.66, 6)), chromeMat, sx, 1.22, -0.58, 0.16, 0, 0, false);
      }
      add(getCached('rick_bmp', () => new THREE.BoxGeometry(1.18, 0.11, 0.10)), chromeMat, 0, 0.34, -1.20, 0, 0, 0, false);
      add(getCached('rick_hl', () => new THREE.CylinderGeometry(0.095, 0.095, 0.08, 14)), headMat, 0, 0.68, -1.19, Math.PI / 2, 0, 0, false);
      for (const sx of [-0.44, 0.44]) {
        add(getCached('rick_tl', () => new THREE.BoxGeometry(0.16, 0.11, 0.06)), tailMat, sx, 0.64, 1.15, 0, 0, 0, false);
      }
      addPlate(0.42, 1.18, false);
      addMirrorPair(0.56, 1.06, -0.66);

      const wf = makeBikeWheel(r, 0.11, tireMat, chromeMat, discMat, geoCache);
      wf.position.set(0, r, -0.84);
      g.add(wf);
      wheels.push(wf);
      for (const sx of [-0.56, 0.56]) {
        const wr = makeBikeWheel(r, 0.12, tireMat, chromeMat, discMat, geoCache);
        wr.position.set(sx, r, 0.68);
        g.add(wr);
        wheels.push(wr);
      }
      return { group: g, wheels, halfW: 0.74, halfL: 1.26, headMat, tailMat, wheelRadius: r };
    }

    // ==================== 8. SCULPTED TRAFFIC MOTORCYCLES (CD70 / CG125 / Delivery) ====================
    const wr = kind === 'cd70' ? 0.28 : 0.31;
    addShadow(0.96, 2.2);
    const bikePaint = regMat(
      new THREE.MeshPhysicalMaterial({
        color: kind === 'cd70' ? 0xb5181e : kind === 'delivery' ? 0x1d4ed8 : colorHex,
        metalness: 0.48,
        roughness: 0.18,
        clearcoat: 1.0,
      })
    );

    const wf = makeBikeWheel(wr, 0.075, tireMat, chromeMat, discMat, geoCache);
    wf.position.set(0, wr, -0.64);
    g.add(wf);
    wheels.push(wf);
    const wre = makeBikeWheel(wr, 0.085, tireMat, chromeMat, discMat, geoCache);
    wre.position.set(0, wr, 0.64);
    g.add(wre);
    wheels.push(wre);

    // Forks, chrome fenders, sculpted tank, seat, finned engine, chrome exhaust, bars & rider
    for (const sx of [-0.075, 0.075]) {
      add(getCached('tb_fork', () => new THREE.CylinderGeometry(0.017, 0.020, 0.64, 8)), chromeMat, sx, wr + 0.26, -0.54, 0.36);
    }
    const fenderGeo = getCached(`tb_fend_${wr.toFixed(2)}`, () => new THREE.TorusGeometry(wr + 0.025, 0.036, 6, 16, Math.PI * 0.72));
    const fFend = add(fenderGeo, chromeMat, 0, wr, -0.64, 0, Math.PI / 2, Math.PI * 0.16, false);
    fFend.rotation.x = 0;
    add(fenderGeo, chromeMat, 0, wr, 0.64, 0, Math.PI / 2, Math.PI * 0.18, false);

    // Sculpted extruded fuel tank
    const tankGeo = getCached('tb_tank', () => {
      const s = new THREE.Shape();
      s.moveTo(-0.34, 0.0);
      s.quadraticCurveTo(-0.28, 0.19, 0.04, 0.20);
      s.quadraticCurveTo(0.28, 0.16, 0.34, 0.02);
      s.lineTo(-0.34, 0.0);
      return extrudeSideProfile(s, 0.25, 0.035, 0.055, 10, 2);
    });
    add(tankGeo, bikePaint, 0, 0.66, -0.14);

    // Sculpted seat, engine fins & muffler
    const seatGeo = getCached('tb_seat', () => {
      const s = new THREE.Shape();
      s.moveTo(-0.28, 0.0);
      s.lineTo(0.38, 0.02);
      s.quadraticCurveTo(0.46, 0.11, 0.36, 0.14);
      s.lineTo(-0.24, 0.10);
      s.closePath();
      return extrudeSideProfile(s, 0.22, 0.025, 0.045, 8, 2);
    });
    add(seatGeo, tireMat, 0, 0.68, 0.32);
    add(getCached('tb_eng', () => new THREE.CylinderGeometry(0.11, 0.12, 0.22, 10)), discMat, 0, 0.44, -0.02, 0, 0, Math.PI / 2);
    add(getCached('tb_cyl', () => new THREE.BoxGeometry(0.16, 0.20, 0.16)), discMat, 0, 0.54, -0.12, -0.25);
    add(getCached('tb_exh', () => new THREE.CylinderGeometry(0.032, 0.044, 0.86, 10)), chromeMat, 0.17, 0.36, 0.36, Math.PI / 2 - 0.08);
    add(getCached('tb_bar', () => new THREE.CylinderGeometry(0.013, 0.013, 0.66, 8)), chromeMat, 0, 0.94, -0.44, 0, 0, Math.PI / 2);
    add(getCached('tb_hl', () => new THREE.CylinderGeometry(0.08, 0.08, 0.08, 12)), headMat, 0, 0.78, -0.60, Math.PI / 2, 0, 0, false);
    add(getCached('tb_tl', () => new THREE.BoxGeometry(0.12, 0.08, 0.05)), tailMat, 0, 0.72, 0.82, 0, 0, 0, false);

    // Sculpted leaning rider silhouette
    for (const sx of [-0.17, 0.17]) {
      add(getCached('tb_leg', () => new THREE.CapsuleGeometry(0.068, 0.34, 4, 8)), riderJeansMat, sx, 0.64, 0.04, 0.45);
      add(getCached('tb_arm', () => new THREE.CapsuleGeometry(0.045, 0.34, 4, 8)), riderJacketMat, sx * 1.15, 1.06, -0.18, 1.05, 0, sx * -0.18);
    }
    add(getCached('tb_torso', () => new THREE.CapsuleGeometry(0.135, 0.28, 6, 10)), riderJacketMat, 0, 1.06, 0.12, -0.34);
    add(getCached('tb_head', () => new THREE.SphereGeometry(0.135, 14, 12)), helmetMat, 0, 1.40, -0.02);

    if (kind === 'delivery') {
      add(getCached('tb_dbox', () => new THREE.BoxGeometry(0.52, 0.46, 0.50)), deliveryBoxMat, 0, 1.04, 0.66);
      add(getCached('tb_dlid', () => new THREE.BoxGeometry(0.54, 0.06, 0.52)), plateMat, 0, 1.29, 0.66, 0, 0, 0, false);
    }

    return { group: g, wheels, halfW: 0.42, halfL: 1.04, headMat, tailMat, wheelRadius: wr };
  }

  return {
    buildVehicle,
    dispose: () => {
      geoCache.forEach((g) => g.dispose());
      geoCache.clear();
      matPool.forEach((m) => m.dispose());
      matPool.length = 0;
    },
  };
}
