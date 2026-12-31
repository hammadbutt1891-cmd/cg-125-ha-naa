import * as THREE from 'three';
import {
  BikeConfig,
  DamageState,
  PAINT_HEX,
  PoseMeta,
  PRISTINE_DAMAGE,
  SPROCKET_SPECS,
  SUSPENSION_SPECS,
} from './types';
import { BIKE_MODELS, BikeModelSpec, ExhaustStyle, TankStyle } from './bikes';
import { TexturePack } from './textures';

export interface RiderKinematicsInput {
  pose: PoseMeta;
  dt: number;
  speedRatio: number; // 0..1+ relative to active bike top speed
  accel: number; // m/s^2 (+accel, -brake)
  leanRoll: number; // rad (+left / -right lean)
  steerAngle: number; // rad
  wheelieAngle: number; // rad
  frontSusVel: number; // m/s from front wheel spring
  rearSusVel: number; // m/s from rear wheel spring
  frontOff: number; // m live front wheel vertical travel
  rearOff: number; // m live rear wheel vertical travel
  frontBrake: number; // 0..1
  rearBrake: number; // 0..1
  shiftTap: number; // 0..1
  headMovement: number; // settings multiplier (0..1.5)
  autoTuck: boolean;
  supermanActive: boolean;
  firstPerson: boolean;
}

export interface BikeRig {
  root: THREE.Group;
  leanGroup: THREE.Group;
  pitchGroup: THREE.Group;
  bodyGroup: THREE.Group;
  steerGroup: THREE.Group;
  headGroup: THREE.Group;
  riderGroup: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  frontFender: THREE.Group;
  headlightBeam: THREE.SpotLight;
  headlightTarget: THREE.Object3D;
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightLensMat: THREE.MeshStandardMaterial;
  turnLMat: THREE.MeshStandardMaterial;
  turnRMat: THREE.MeshStandardMaterial;
  clutchLeverPivot: THREE.Group;
  clutchArmPivot: THREE.Group;
  frontBrakePivot: THREE.Group;
  throttleGripPivot: THREE.Group;
  kickStartPivot: THREE.Group;
  leftFingerPivots: THREE.Group[];
  rightFingerPivots: THREE.Group[];
  exhaustTip: THREE.Object3D;
  tailGlowMat: THREE.MeshBasicMaterial;
  needles: [THREE.Group, THREE.Group];
  contactShadowMesh: THREE.Mesh;
  updateDials: (
    speedKmh: number,
    rpm: number,
    gear: number,
    odoKm: number,
    neutral: boolean,
    highBeam: boolean,
    turnSignal: -1 | 0 | 1,
    blinkOn: boolean,
    fuelPct?: number
  ) => void;
  updateForksAndShocks: (frontWheelY: number, rearWheelY: number) => void;
  updateRider: (input: RiderKinematicsInput) => number;
  resetRiderSprings: () => void;
  getTuckFactor: () => number;
  applyConfig: (cfg: BikeConfig) => void;
  applyDamage: (dmg: DamageState) => void;
  setHandlebarShake: (steerAngle: number, jitter: number) => void;
  dispose: () => void;
}

interface Spring1D {
  pos: number;
  vel: number;
}

function stepSpring(s: Spring1D, target: number, stiffness: number, damping: number, dt: number): number {
  const safeDt = Math.min(0.033, Math.max(0.0005, dt));
  const acc = (target - s.pos) * stiffness - s.vel * damping;
  s.vel += acc * safeDt;
  s.pos += s.vel * safeDt;
  return s.pos;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpD = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikOrtho = new THREE.Vector3();
const _ikHandLocal = new THREE.Vector3();
const _ikHandWorld = new THREE.Vector3();
const _ikShoulder = new THREE.Vector3();
const _ikElbow = new THREE.Vector3();
const _ikHip = new THREE.Vector3();
const _ikFoot = new THREE.Vector3();
const _ikKnee = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikFootWorld = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

// Closed-form analytic 2-bone IK solver (zero allocations)
function solveTwoBoneIK(
  rootPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  poleHint: THREE.Vector3,
  lenA: number,
  lenB: number,
  outMid: THREE.Vector3
): void {
  _ikDir.subVectors(targetPos, rootPos);
  const rawDist = _ikDir.length();
  if (rawDist < 0.001) {
    outMid.copy(rootPos).addScaledVector(poleHint, lenA);
    return;
  }
  _ikDir.divideScalar(rawDist);

  // Gracefully allow slight extension on extreme stunt poses without NaN/snapping
  let a = lenA;
  let b = lenB;
  const maxReach = a + b - 0.006;
  const minReach = Math.max(0.06, Math.abs(a - b) + 0.02);
  let d = rawDist;
  if (d > maxReach) {
    const scale = d / maxReach;
    a *= scale;
    b *= scale;
    d = a + b - 0.004;
  } else if (d < minReach) {
    d = minReach;
  }

  // Law of cosines for distance along root->target and perpendicular bend height
  const along = THREE.MathUtils.clamp((a * a - b * b + d * d) / (2 * d), 0, a);
  const bend = Math.sqrt(Math.max(0, a * a - along * along));

  // Project pole hint orthogonal to segment axis
  const proj = poleHint.dot(_ikDir);
  _ikOrtho.copy(poleHint).addScaledVector(_ikDir, -proj);
  const orthoLen = _ikOrtho.length();
  if (orthoLen > 0.0001) {
    _ikOrtho.divideScalar(orthoLen);
  } else {
    _ikOrtho.set(0, 0, 1);
  }

  outMid.copy(rootPos).addScaledVector(_ikDir, along).addScaledVector(_ikOrtho, bend);
}

function orientLimb(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  _tmpD.subVectors(b, a);
  const len = _tmpD.length();
  if (len < 0.0001) return;
  mesh.position.copy(a).addScaledVector(_tmpD, 0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(_up, _tmpD.divideScalar(len));
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  len: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  axis?: 'x' | 'y' | 'z',
  seg = 16
): THREE.Mesh {
  const m = addMesh(parent, new THREE.CylinderGeometry(rTop, rBot, len, seg), mat, x, y, z);
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  return m;
}

function addTube(
  parent: THREE.Object3D,
  pts: Array<[number, number, number]>,
  r: number,
  mat: THREE.Material,
  seg = 24,
  radSeg = 10
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return addMesh(parent, new THREE.TubeGeometry(curve, seg, r, radSeg, false), mat);
}

/** Smooth superellipse loft builder for sculpted fuel tanks, seats, covers & buckets */
function buildLoft(
  parent: THREE.Object3D,
  sections: Array<[number, number, number, number]>,
  mat: THREE.Material,
  exponent = 2.6,
  radialSeg = 26
): THREE.Mesh {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  sections.forEach(([z, y, w, h], i) => {
    const vCoord = i / (sections.length - 1);
    for (let j = 0; j <= radialSeg; j++) {
      const a = (j / radialSeg) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / exponent) * w;
      const py = y + Math.sign(sa) * Math.pow(Math.abs(sa), 2 / exponent) * h;
      pos.push(px, py, z);
      uv.push(vCoord * 2.2, (j / radialSeg) * 2.0);
    }
  });
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < radialSeg; j++) {
      const a = i * (radialSeg + 1) + j;
      const b = a + radialSeg + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return addMesh(parent, geo, mat);
}

function buildCurvedDecal(
  parent: THREE.Object3D,
  mat: THREE.Material,
  side: -1 | 1,
  w: number,
  h: number,
  curveDepth: number,
  x: number,
  y: number,
  z: number,
  rotX = 0,
  rotY = 0
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h, 8, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const nx = lx / (w * 0.5);
    const ny = ly / (h * 0.5);
    const bulge = (1 - nx * nx * 0.65) * (1 - ny * ny * 0.55) * curveDepth;
    pos.setZ(i, bulge);
  }
  geo.computeVertexNormals();
  const m = addMesh(parent, geo, mat, x, y, z, false);
  m.rotation.order = 'YXZ';
  m.rotation.y = side * (Math.PI / 2) + rotY;
  m.rotation.x = rotX;
  return m;
}

export function buildHondaCG125(tex: TexturePack, initialCfg: BikeConfig, isSoftwareGl: boolean): BikeRig {
  const root = new THREE.Group();
  const leanGroup = new THREE.Group();
  const pitchGroup = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const steerGroup = new THREE.Group();
  const riderGroup = new THREE.Group();
  const headGroup = new THREE.Group();

  root.add(leanGroup);
  leanGroup.add(pitchGroup);
  pitchGroup.position.set(0, 0, 0.63);
  pitchGroup.add(bodyGroup);
  bodyGroup.position.set(0, 0, -0.63);
  bodyGroup.add(steerGroup, riderGroup);
  steerGroup.position.set(0, 0, -0.50);

  const contactShadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 2.28),
    new THREE.MeshBasicMaterial({
      map: tex.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.set(0, 0.015, 0.04);
  root.add(contactShadowMesh);

  // ---- Shared PBR Materials ----
  const basePaintCol = new THREE.Color(PAINT_HEX[initialCfg.paint]);
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: basePaintCol.clone(),
    metalness: 0.48,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.024,
    reflectivity: 1.0,
    envMapIntensity: 1.95,
    side: THREE.DoubleSide,
  });

  const sideCoverMat = new THREE.MeshPhysicalMaterial({
    color: basePaintCol.clone(),
    metalness: 0.46,
    roughness: 0.13,
    clearcoat: 1.0,
    clearcoatRoughness: 0.028,
    reflectivity: 1.0,
    envMapIntensity: 1.85,
    side: THREE.DoubleSide,
  });

  const fenderMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6ebf0,
    metalness: 1.0,
    roughness: 0.04,
    clearcoat: 0.95,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.15,
  });

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xecf0f5,
    metalness: 1.0,
    roughness: 0.032,
    clearcoat: 1.0,
    clearcoatRoughness: 0.018,
    envMapIntensity: 2.35,
  });

  const aluMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8d0,
    metalness: 0.9,
    roughness: 0.22,
    envMapIntensity: 1.55,
  });

  const darkEngineMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    metalness: 0.66,
    roughness: 0.38,
    envMapIntensity: 1.05,
  });

  const darkFrameMat = new THREE.MeshStandardMaterial({
    color: 0x121418,
    metalness: 0.42,
    roughness: 0.36,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x18191c,
    metalness: 0.02,
    roughness: 0.88,
  });

  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x1a1b1e,
    metalness: 0.02,
    roughness: 0.86,
    bumpMap: tex.gripBump,
    bumpScale: 0.008,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1c1d20,
    map: tex.tireMap,
    bumpMap: tex.tireBump,
    bumpScale: 0.015,
    roughness: 0.86,
    metalness: 0.02,
  });

  const exhaustMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef1f5,
    metalness: 0.98,
    roughness: 0.075,
    clearcoat: 0.72,
    clearcoatRoughness: 0.025,
    envMapIntensity: 1.95,
  });

  const exhaustTipMat = new THREE.MeshStandardMaterial({
    color: 0x191a1d,
    metalness: 0.32,
    roughness: 0.68,
  });

  const tiMat = new THREE.MeshPhysicalMaterial({
    color: 0x9aa4b2,
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.4,
  });

  const blueCollarMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b6cb8,
    metalness: 0.94,
    roughness: 0.16,
  });

  const discMat = new THREE.MeshStandardMaterial({
    color: 0xbac2cc,
    metalness: 0.92,
    roughness: 0.26,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0x9a2026,
    metalness: 0.52,
    roughness: 0.35,
  });

  const shockSpringMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9dfe6,
    metalness: 0.94,
    roughness: 0.14,
    clearcoat: 0.55,
    envMapIntensity: 1.45,
  });

  const sprocketMat = new THREE.MeshStandardMaterial({
    color: 0xb6bec8,
    metalness: 0.88,
    roughness: 0.28,
  });

  const carbPodRedMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    metalness: 0.18,
    roughness: 0.62,
  });

  const carbGoldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9a93d,
    metalness: 0.95,
    roughness: 0.18,
    clearcoat: 0.4,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x191a1d,
    map: tex.seatMap,
    bumpMap: tex.seatBump,
    bumpScale: 0.013,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const mudFlapMat = new THREE.MeshStandardMaterial({
    map: tex.mudFlapTex,
    roughness: 0.94,
    metalness: 0.02,
  });

  const headlightLensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.headlightGlass,
    emissive: new THREE.Color(0xfff2d2),
    emissiveIntensity: 0.65,
    roughness: 0.08,
    metalness: 0.18,
  });

  const ledRingMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });

  const turnLMat = new THREE.MeshStandardMaterial({
    color: 0xff8c12,
    emissive: new THREE.Color(0x6e3100),
    emissiveIntensity: 0.4,
    roughness: 0.18,
    metalness: 0.08,
    transparent: true,
    opacity: 0.94,
  });
  const turnRMat = turnLMat.clone();

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x620c10,
    emissive: new THREE.Color(0xcc1116),
    emissiveIntensity: 0.5,
    roughness: 0.16,
    metalness: 0.1,
  });

  const tailGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff2222,
    transparent: true,
    opacity: 0.18,
  });

  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xff6f0a,
    emissive: new THREE.Color(0x5c2200),
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.1,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: tex.plateFor('punjab', 'CG125'),
    roughness: 0.35,
    metalness: 0.25,
  });

  const rimMat = new THREE.MeshPhysicalMaterial({
    color: 0xf0f2f5,
    metalness: 0.96,
    roughness: 0.10,
    clearcoat: 0.45,
    envMapIntensity: 1.5,
  });

  const tankDecalMatL = new THREE.MeshStandardMaterial({
    map: tex.tankDecal(initialCfg.paint, -1),
    transparent: true,
    roughness: 0.2,
    metalness: 0.26,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const tankDecalMatR = tankDecalMatL.clone();
  tankDecalMatR.map = tex.tankDecal(initialCfg.paint, 1);

  const sideDecalMatL = new THREE.MeshStandardMaterial({
    map: tex.sideDecal(initialCfg.paint, -1),
    transparent: true,
    roughness: 0.22,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sideDecalMatR = sideDecalMatL.clone();
  sideDecalMatR.map = tex.sideDecal(initialCfg.paint, 1);

  const dustMat = new THREE.MeshStandardMaterial({
    color: 0x8b7b63,
    roughness: 0.98,
    metalness: 0.0,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });

  // ---- 1. Fuel Tanks (6 Distinct Silhouettes across 9 Pakistani Motorcycles!) ----
  const tankRoot = new THREE.Group();
  bodyGroup.add(tankRoot);

  const tankGroups: Record<TankStyle, THREE.Group> = {
    cg_classic: new THREE.Group(),
    cd_slim: new THREE.Group(),
    sport_shroud: new THREE.Group(),
    retro_round: new THREE.Group(),
    gd_commuter: new THREE.Group(),
    gs_muscular: new THREE.Group(),
  };
  Object.values(tankGroups).forEach((g) => tankRoot.add(g));

  // Classic CG125 Sculpted Chiseled Teardrop Tank (multi-station faceted shoulder & knee-indent match to reference photos!)
  {
    const stations: Array<{
      z: number;
      yTop: number;
      yBot: number;
      wTop: number;
      wShoulder: number;
      yShoulder: number;
      wKnee: number;
      yKnee: number;
      wBot: number;
    }> = [
      { z: -0.435, yTop: 0.805, yBot: 0.755, wTop: 0.008, wShoulder: 0.015, yShoulder: 0.790, wKnee: 0.014, yKnee: 0.770, wBot: 0.008 },
      { z: -0.405, yTop: 0.858, yBot: 0.735, wTop: 0.042, wShoulder: 0.088, yShoulder: 0.832, wKnee: 0.072, yKnee: 0.768, wBot: 0.044 },
      { z: -0.340, yTop: 0.908, yBot: 0.720, wTop: 0.068, wShoulder: 0.146, yShoulder: 0.870, wKnee: 0.128, yKnee: 0.774, wBot: 0.084 },
      { z: -0.245, yTop: 0.928, yBot: 0.716, wTop: 0.082, wShoulder: 0.168, yShoulder: 0.880, wKnee: 0.148, yKnee: 0.775, wBot: 0.104 },
      { z: -0.145, yTop: 0.916, yBot: 0.718, wTop: 0.080, wShoulder: 0.160, yShoulder: 0.868, wKnee: 0.130, yKnee: 0.772, wBot: 0.098 },
      { z: -0.045, yTop: 0.890, yBot: 0.722, wTop: 0.068, wShoulder: 0.136, yShoulder: 0.848, wKnee: 0.106, yKnee: 0.766, wBot: 0.084 },
      { z:  0.042, yTop: 0.854, yBot: 0.732, wTop: 0.052, wShoulder: 0.104, yShoulder: 0.822, wKnee: 0.084, yKnee: 0.762, wBot: 0.064 },
      { z:  0.092, yTop: 0.820, yBot: 0.742, wTop: 0.032, wShoulder: 0.058, yShoulder: 0.800, wKnee: 0.048, yKnee: 0.764, wBot: 0.034 },
      { z:  0.112, yTop: 0.790, yBot: 0.752, wTop: 0.008, wShoulder: 0.012, yShoulder: 0.780, wKnee: 0.010, yKnee: 0.765, wBot: 0.008 },
    ];
    // Ring order goes clockwise around Y-Z cross-section: top center -> right shoulder -> right crease -> right knee -> bottom -> left mirrored
    const ringPts = (st: typeof stations[number]): Array<[number, number]> => [
      [0, st.yTop],
      [st.wTop * 0.65, st.yTop - 0.002],
      [st.wTop, st.yTop - 0.009],
      [st.wShoulder * 0.96, st.yShoulder + 0.014],
      [st.wShoulder, st.yShoulder],
      [st.wShoulder * 0.97, st.yShoulder - 0.022],
      [st.wKnee, st.yKnee],
      [st.wBot * 1.06, st.yBot + 0.020],
      [st.wBot, st.yBot + 0.002],
      [0, st.yBot],
      [-st.wBot, st.yBot + 0.002],
      [-st.wBot * 1.06, st.yBot + 0.020],
      [-st.wKnee, st.yKnee],
      [-st.wShoulder * 0.97, st.yShoulder - 0.022],
      [-st.wShoulder, st.yShoulder],
      [-st.wShoulder * 0.96, st.yShoulder + 0.014],
      [-st.wTop, st.yTop - 0.009],
      [-st.wTop * 0.65, st.yTop - 0.002],
      [0, st.yTop],
    ];
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const rLen = ringPts(stations[0]).length;
    stations.forEach((st, i) => {
      const rp = ringPts(st);
      const u = i / (stations.length - 1);
      rp.forEach(([px, py], j) => {
        pos.push(px, py, st.z);
        uv.push(u, j / (rLen - 1));
      });
    });
    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < rLen - 1; j++) {
        const a = i * rLen + j;
        const b = a + rLen;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const tankGeo = new THREE.BufferGeometry();
    tankGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tankGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    tankGeo.setIndex(idx);
    tankGeo.computeVertexNormals();
    addMesh(tankGroups.cg_classic, tankGeo, paintMat);

    // Rolled bottom pinch-seam trim tube & dangling chrome ignition key (visible in side reference photo!)
    for (const s of [-1, 1]) {
      addTube(
        tankGroups.cg_classic,
        [
          [s * 0.055, 0.728, -0.39],
          [s * 0.104, 0.718, -0.24],
          [s * 0.095, 0.722, -0.05],
          [s * 0.064, 0.735, 0.055],
        ],
        0.0075,
        paintMat,
        16,
        8
      );
    }
    // Ignition switch body & dangling silver key right under steering neck (exact match to side reference!)
    const keyGroup = new THREE.Group();
    keyGroup.position.set(0.052, 0.695, -0.335);
    addCyl(keyGroup, 0.014, 0.014, 0.022, darkFrameMat, 0, 0.01, 0, 'z', 12);
    addMesh(keyGroup, new THREE.TorusGeometry(0.010, 0.0022, 6, 14), chromeMat, 0, -0.012, 0);
    addMesh(keyGroup, new THREE.BoxGeometry(0.006, 0.044, 0.0024), chromeMat, 0, -0.042, 0);
    addMesh(keyGroup, new THREE.BoxGeometry(0.016, 0.016, 0.004), darkFrameMat, 0, -0.062, 0);
    tankGroups.cg_classic.add(keyGroup);
  }
  const stickerMesh = addMesh(
    tankGroups.cg_classic,
    new THREE.PlaneGeometry(0.092, 0.052),
    new THREE.MeshStandardMaterial({
      map: tex.tankSticker,
      roughness: 0.25,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    0,
    0.928,
    -0.095,
    false
  );
  stickerMesh.rotation.x = -Math.PI / 2 + 0.14;

  // CD70 Slim Narrow Tank
  buildLoft(
    tankGroups.cd_slim,
    [
      [-0.36, 0.755, 0.006, 0.006],
      [-0.33, 0.768, 0.062, 0.048],
      [-0.22, 0.788, 0.104, 0.072],
      [-0.10, 0.782, 0.096, 0.068],
      [0.02, 0.758, 0.068, 0.046],
      [0.07, 0.748, 0.006, 0.006],
    ],
    paintMat,
    2.8,
    24
  );

  // Sport Tank with Angular Tank Shrouds (CB125F & YBR125)
  buildLoft(
    tankGroups.sport_shroud,
    [
      [-0.43, 0.80, 0.01, 0.01],
      [-0.38, 0.835, 0.118, 0.088],
      [-0.26, 0.858, 0.195, 0.128],
      [-0.13, 0.842, 0.184, 0.116],
      [0.01, 0.798, 0.122, 0.082],
      [0.09, 0.774, 0.008, 0.008],
    ],
    paintMat,
    3.1,
    28
  );
  for (const s of [-1, 1]) {
    // Sharp angular forward tank shrouds
    const shroud = addMesh(
      tankGroups.sport_shroud,
      new THREE.BoxGeometry(0.032, 0.165, 0.28),
      paintMat,
      s * 0.192,
      0.735,
      -0.31
    );
    shroud.rotation.set(0.32, s * -0.18, s * 0.14);
    const accentTrim = addMesh(
      tankGroups.sport_shroud,
      new THREE.BoxGeometry(0.022, 0.095, 0.22),
      darkFrameMat,
      s * 0.202,
      0.695,
      -0.33
    );
    accentTrim.rotation.set(0.36, s * -0.18, s * 0.16);
  }

  // Retro Round Tank (YB125Z)
  buildLoft(
    tankGroups.retro_round,
    [
      [-0.41, 0.79, 0.008, 0.008],
      [-0.36, 0.815, 0.118, 0.085],
      [-0.24, 0.835, 0.172, 0.112],
      [-0.10, 0.822, 0.158, 0.104],
      [0.04, 0.785, 0.094, 0.068],
      [0.09, 0.772, 0.008, 0.008],
    ],
    paintMat,
    2.1,
    28
  );

  // GD110S Vintage-Modern Tank
  buildLoft(
    tankGroups.gd_commuter,
    [
      [-0.39, 0.772, 0.008, 0.008],
      [-0.34, 0.796, 0.106, 0.072],
      [-0.22, 0.816, 0.150, 0.098],
      [-0.08, 0.806, 0.132, 0.088],
      [0.04, 0.778, 0.082, 0.058],
      [0.08, 0.768, 0.008, 0.008],
    ],
    paintMat,
    2.0,
    26
  );

  // GS150 / CG150 Muscular Broad Touring Tank
  buildLoft(
    tankGroups.gs_muscular,
    [
      [-0.44, 0.795, 0.01, 0.01],
      [-0.38, 0.825, 0.135, 0.092],
      [-0.25, 0.852, 0.198, 0.128],
      [-0.11, 0.838, 0.185, 0.118],
      [0.03, 0.792, 0.114, 0.078],
      [0.095, 0.774, 0.01, 0.01],
    ],
    paintMat,
    2.35,
    30
  );
  // Subtle rubber knee pads on muscular touring tank
  for (const s of [-1, 1]) {
    const pad = addMesh(tankGroups.gs_muscular, new THREE.BoxGeometry(0.018, 0.085, 0.165), rubberMat, s * 0.185, 0.785, -0.10);
    pad.rotation.y = s * -0.16;
  }

  // Fuel Cap (shared positioned cleanly above tank crest)
  const fuelCapGroup = new THREE.Group();
  bodyGroup.add(fuelCapGroup);
  addCyl(fuelCapGroup, 0.052, 0.054, 0.022, chromeMat, 0, 0.930, -0.205, 'y', 22);
  addCyl(fuelCapGroup, 0.028, 0.032, 0.014, chromeMat, 0, 0.946, -0.205, 'y', 16);
  addMesh(fuelCapGroup, new THREE.BoxGeometry(0.018, 0.006, 0.024), darkFrameMat, 0, 0.953, -0.205, false);

  // Tank side decals
  const tankDecalMeshes: Array<{ mesh: THREE.Mesh; side: -1 | 1 }> = [];
  for (const s of [-1, 1] as const) {
    const dm = buildCurvedDecal(
      tankRoot,
      s === -1 ? tankDecalMatL : tankDecalMatR,
      s,
      0.34,
      0.155,
      0.024,
      s * 0.152,
      0.822,
      -0.175,
      -0.02,
      0
    );
    tankDecalMeshes.push({ mesh: dm, side: s });
  }

  // ---- 2. Diamond-Quilted Seat + Rear White HONDA Logo ----
  const seatGroup = new THREE.Group();
  bodyGroup.add(seatGroup);
  buildLoft(
    seatGroup,
    [
      [0.03, 0.772, 0.008, 0.008],
      [0.06, 0.785, 0.092, 0.036],
      [0.16, 0.786, 0.125, 0.052],
      [0.34, 0.778, 0.122, 0.050],
      [0.56, 0.794, 0.128, 0.056],
      [0.71, 0.800, 0.114, 0.050],
      [0.74, 0.796, 0.092, 0.042],
      [0.755, 0.792, 0.008, 0.008],
    ],
    seatMat,
    3.6,
    26
  );
  const rearSeatLogo = addMesh(
    seatGroup,
    new THREE.PlaneGeometry(0.16, 0.055),
    new THREE.MeshBasicMaterial({ map: tex.seatRearLogo, transparent: true }),
    0,
    0.802,
    0.756,
    false
  );
  rearSeatLogo.rotation.x = -0.12;
  // Crisp white lower piping trim tube along both flanks of the seat (signature CG125 photo detail!)
  const whitePipingMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.42, metalness: 0.08 });
  for (const s of [-1, 1]) {
    addTube(
      seatGroup,
      [
        [s * 0.105, 0.748, 0.09],
        [s * 0.124, 0.744, 0.34],
        [s * 0.126, 0.752, 0.56],
        [s * 0.114, 0.758, 0.715],
      ],
      0.0048,
      whitePipingMat,
      18,
      8
    );
  }

  // Sport cafe cowl hump (shown on 'cafe' or 'sport' seat option!)
  const cafeHump = addMesh(
    seatGroup,
    new THREE.SphereGeometry(0.118, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    paintMat,
    0,
    0.815,
    0.66
  );
  cafeHump.scale.set(1.06, 0.72, 1.32);
  cafeHump.visible = false;

  // ---- 3. Side Covers with Model-Specific Decals ----
  const sideCoverGroup = new THREE.Group();
  bodyGroup.add(sideCoverGroup);
  const sideDecalMeshes: Array<{ mesh: THREE.Mesh; side: -1 | 1 }> = [];
  for (const s of [-1, 1] as const) {
    const cover = buildLoft(
      sideCoverGroup,
      [
        [0.02, 0.625, 0.005, 0.005],
        [0.055, 0.625, 0.034, 0.088],
        [0.19, 0.615, 0.042, 0.105],
        [0.34, 0.642, 0.034, 0.072],
        [0.44, 0.678, 0.005, 0.005],
      ],
      sideCoverMat,
      3.0,
      20
    );
    cover.position.x = s * 0.095;
    const sdm = buildCurvedDecal(
      sideCoverGroup,
      s === -1 ? sideDecalMatL : sideDecalMatR,
      s,
      0.28,
      0.155,
      0.015,
      s * 0.130,
      0.628,
      0.195,
      -0.05,
      0
    );
    sideDecalMeshes.push({ mesh: sdm, side: s });
  }

  // ---- 4. Tubular Cradle Frame, Swingarm, Chain Guard & Footpegs ----
  const frameDownTube = addTube(
    bodyGroup,
    [
      [0, 0.86, -0.44],
      [0, 0.63, -0.34],
      [0, 0.31, -0.19],
      [0, 0.22, 0.05],
      [0, 0.35, 0.26],
    ],
    0.022,
    darkFrameMat
  );
  addTube(
    bodyGroup,
    [
      [0, 0.86, -0.44],
      [0, 0.75, -0.20],
      [0, 0.725, 0.30],
      [0, 0.74, 0.72],
    ],
    0.024,
    darkFrameMat
  );

  // Footrest style groups
  const pegRubberGroup = new THREE.Group();
  const pegAlloyGroup = new THREE.Group();
  const pegRearsetGroup = new THREE.Group();
  bodyGroup.add(pegRubberGroup, pegAlloyGroup, pegRearsetGroup);

  for (const s of [-1, 1]) {
    addTube(bodyGroup, [[s * 0.092, 0.725, 0.09], [s * 0.105, 0.42, 0.22], [s * 0.088, 0.34, 0.14]], 0.017, darkFrameMat);
    addTube(bodyGroup, [[s * 0.085, 0.34, 0.16], [s * 0.108, 0.31, 0.63]], 0.021, aluMat);
    // Passenger pillion pegs
    addCyl(bodyGroup, 0.009, 0.009, 0.09, aluMat, s * 0.175, 0.35, 0.44, 'x');
    addCyl(bodyGroup, 0.016, 0.016, 0.075, rubberMat, s * 0.205, 0.35, 0.44, 'x');
    // Rear grab rail hoop
    addTube(bodyGroup, [[s * 0.112, 0.735, 0.65], [s * 0.118, 0.84, 0.73], [0, 0.855, 0.765]], 0.011, chromeMat);

    // Stock Rubber Footrests
    addCyl(pegRubberGroup, 0.011, 0.011, 0.14, darkFrameMat, s * 0.17, 0.285, 0.04, 'x');
    addMesh(pegRubberGroup, new THREE.BoxGeometry(0.11, 0.036, 0.056), rubberMat, s * 0.215, 0.288, 0.04);
    // Alloy knurled pegs
    addCyl(pegAlloyGroup, 0.014, 0.014, 0.15, aluMat, s * 0.19, 0.295, 0.04, 'x', 12);
    addCyl(pegAlloyGroup, 0.018, 0.018, 0.02, chromeMat, s * 0.26, 0.295, 0.04, 'x', 12);
    // Rearset sporty pegs
    addTube(pegRearsetGroup, [[s * 0.11, 0.31, 0.06], [s * 0.16, 0.34, 0.22]], 0.011, darkFrameMat, 8, 6);
    addCyl(pegRearsetGroup, 0.014, 0.014, 0.11, aluMat, s * 0.21, 0.345, 0.22, 'x', 10);
  }

  // Left kickstand folded back
  addTube(bodyGroup, [[-0.10, 0.24, 0.12], [-0.14, 0.20, 0.34], [-0.16, 0.19, 0.39]], 0.009, darkFrameMat);
  // Shifter & rear brake pedal
  addTube(bodyGroup, [[-0.125, 0.29, 0.01], [-0.16, 0.27, -0.09], [-0.19, 0.27, -0.09]], 0.007, chromeMat);
  addTube(bodyGroup, [[0.125, 0.27, 0.08], [0.165, 0.25, -0.08], [0.195, 0.26, -0.10]], 0.008, chromeMat);

  // Kick-start lever
  const kickStartPivot = new THREE.Group();
  kickStartPivot.position.set(0.145, 0.33, 0.07);
  bodyGroup.add(kickStartPivot);
  addTube(kickStartPivot, [[0, 0, 0], [0.035, 0.05, 0.09], [0.05, 0.17, 0.09], [0.095, 0.17, 0.09]], 0.009, chromeMat);
  addCyl(kickStartPivot, 0.014, 0.014, 0.06, rubberMat, 0.085, 0.17, 0.09, 'x');

  // Visible 3D crankcase clutch actuator arm (rotates proportionally when clutch is pulled!)
  const clutchArmPivot = new THREE.Group();
  clutchArmPivot.position.set(-0.135, 0.39, 0.02);
  bodyGroup.add(clutchArmPivot);
  addCyl(clutchArmPivot, 0.013, 0.013, 0.028, aluMat, 0, 0, 0, 'y', 12);
  addMesh(clutchArmPivot, new THREE.BoxGeometry(0.011, 0.012, 0.068), chromeMat, 0, 0.01, -0.028);
  addCyl(clutchArmPivot, 0.007, 0.007, 0.016, carbGoldMat, 0, 0.01, -0.058, 'y', 10);
  // Clutch return spring collar along crankcase top
  addCyl(bodyGroup, 0.009, 0.009, 0.048, chromeMat, -0.118, 0.40, -0.085, 'z', 10);

  // Crash guard bar
  const crashGuardGroup = new THREE.Group();
  bodyGroup.add(crashGuardGroup);
  for (const s of [-1, 1]) {
    addTube(
      crashGuardGroup,
      [
        [0, 0.52, -0.29],
        [s * 0.22, 0.51, -0.26],
        [s * 0.28, 0.38, -0.24],
        [s * 0.22, 0.28, -0.21],
        [0, 0.28, -0.19],
      ],
      0.014,
      chromeMat,
      18,
      10
    );
  }
  crashGuardGroup.visible = initialCfg.crashGuard;

  // Enclosed silver chain guard (CG125 / CD70 / GD110S) vs open sport chain guard
  const fullChainGuard = new THREE.Group();
  addMesh(fullChainGuard, new THREE.BoxGeometry(0.048, 0.125, 0.56), aluMat, -0.118, 0.322, 0.355);
  addCyl(fullChainGuard, 0.062, 0.062, 0.048, aluMat, -0.118, 0.322, 0.625, 'x', 18);
  addCyl(fullChainGuard, 0.022, 0.022, 0.054, rubberMat, -0.118, 0.322, 0.36, 'x', 10);
  bodyGroup.add(fullChainGuard);

  const openChainGuard = new THREE.Group();
  addMesh(openChainGuard, new THREE.BoxGeometry(0.028, 0.038, 0.48), darkFrameMat, -0.118, 0.385, 0.36);
  addMesh(openChainGuard, new THREE.BoxGeometry(0.018, 0.045, 0.54), exhaustTipMat, -0.114, 0.31, 0.36);
  bodyGroup.add(openChainGuard);

  // ---- 5. Engines (4 Distinct Pakistani Engine Families!) ----
  const engineGroups = {
    ohv_silver: new THREE.Group(),
    ohc_small: new THREE.Group(),
    sohc_black: new THREE.Group(),
    sohc_150: new THREE.Group(),
  };
  Object.values(engineGroups).forEach((g) => bodyGroup.add(g));

  // OHV 125cc silver finned engine (CG125 / CG125S)
  {
    const g = engineGroups.ohv_silver;
    addCyl(g, 0.132, 0.132, 0.225, aluMat, 0, 0.335, 0.01, 'x', 22);
    addCyl(g, 0.095, 0.102, 0.27, aluMat, 0, 0.33, 0.03, 'x', 22);
    addCyl(g, 0.062, 0.068, 0.285, chromeMat, 0, 0.33, -0.02, 'x', 18);
    addMesh(g, new THREE.BoxGeometry(0.175, 0.14, 0.29), aluMat, 0, 0.335, 0.07);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      addCyl(g, 0.008, 0.008, 0.02, chromeMat, 0.138, 0.33 + Math.sin(a) * 0.082, 0.03 + Math.cos(a) * 0.082, 'x', 8);
      addCyl(g, 0.008, 0.008, 0.02, chromeMat, -0.138, 0.33 + Math.sin(a) * 0.082, 0.03 + Math.cos(a) * 0.082, 'x', 8);
    }
    const barrel = new THREE.Group();
    barrel.position.set(0, 0.445, -0.085);
    barrel.rotation.x = -0.26;
    g.add(barrel);
    addCyl(barrel, 0.064, 0.068, 0.23, aluMat, 0, 0.10, 0, 'y', 18);
    for (let i = 0; i < 10; i++) {
      const w = 0.215 - i * 0.003;
      const d = 0.195 - i * 0.003;
      addMesh(barrel, new THREE.BoxGeometry(w, 0.008, d), aluMat, 0, 0.01 + i * 0.021, 0);
    }
    addMesh(barrel, new THREE.BoxGeometry(0.18, 0.055, 0.155), aluMat, 0, 0.235, 0);
    addCyl(barrel, 0.036, 0.036, 0.21, chromeMat, 0, 0.235, 0, 'x', 14);
    addCyl(g, 0.034, 0.034, 0.095, aluMat, 0, 0.505, 0.05, 'z', 14);
  }

  // OHC small horizontal cylinder (CD70 / GD110S)
  {
    const g = engineGroups.ohc_small;
    addCyl(g, 0.106, 0.106, 0.19, aluMat, 0, 0.305, 0.02, 'x', 20);
    addMesh(g, new THREE.BoxGeometry(0.15, 0.11, 0.24), aluMat, 0, 0.305, 0.06);
    const hBarrel = new THREE.Group();
    hBarrel.position.set(0, 0.33, -0.08);
    hBarrel.rotation.x = -1.32;
    g.add(hBarrel);
    addCyl(hBarrel, 0.052, 0.055, 0.19, aluMat, 0, 0.08, 0, 'y', 16);
    for (let i = 0; i < 7; i++) {
      addMesh(hBarrel, new THREE.BoxGeometry(0.155, 0.007, 0.14), aluMat, 0, 0.01 + i * 0.024, 0);
    }
    addMesh(hBarrel, new THREE.BoxGeometry(0.145, 0.04, 0.125), chromeMat, 0, 0.185, 0);
  }

  // SOHC matte-black finned engine (CB125F / YBR125 / YB125Z)
  {
    const g = engineGroups.sohc_black;
    addCyl(g, 0.132, 0.132, 0.24, darkEngineMat, 0, 0.335, 0.01, 'x', 22);
    addCyl(g, 0.096, 0.102, 0.275, darkEngineMat, 0, 0.33, 0.03, 'x', 22);
    addCyl(g, 0.052, 0.055, 0.282, aluMat, 0, 0.33, -0.02, 'x', 16);
    addMesh(g, new THREE.BoxGeometry(0.18, 0.145, 0.30), darkEngineMat, 0, 0.335, 0.07);
    const barrel = new THREE.Group();
    barrel.position.set(0, 0.445, -0.085);
    barrel.rotation.x = -0.22;
    g.add(barrel);
    addCyl(barrel, 0.068, 0.07, 0.24, darkEngineMat, 0, 0.10, 0, 'y', 18);
    for (let i = 0; i < 11; i++) {
      const m = i % 2 === 0 ? aluMat : darkEngineMat;
      addMesh(barrel, new THREE.BoxGeometry(0.225 - i * 0.002, 0.007, 0.205 - i * 0.002), m, 0, 0.01 + i * 0.02, 0);
    }
    addMesh(barrel, new THREE.BoxGeometry(0.19, 0.058, 0.16), darkEngineMat, 0, 0.24, 0);
  }

  // SOHC 150cc broad finned engine (GS150 / CG150)
  {
    const g = engineGroups.sohc_150;
    addCyl(g, 0.145, 0.145, 0.255, aluMat, 0, 0.34, 0.01, 'x', 22);
    addCyl(g, 0.104, 0.11, 0.295, aluMat, 0, 0.335, 0.03, 'x', 22);
    addCyl(g, 0.066, 0.07, 0.305, chromeMat, 0, 0.335, -0.02, 'x', 18);
    addMesh(g, new THREE.BoxGeometry(0.195, 0.155, 0.31), aluMat, 0, 0.34, 0.07);
    const barrel = new THREE.Group();
    barrel.position.set(0, 0.46, -0.09);
    barrel.rotation.x = -0.24;
    g.add(barrel);
    addCyl(barrel, 0.076, 0.08, 0.25, aluMat, 0, 0.11, 0, 'y', 18);
    for (let i = 0; i < 11; i++) {
      addMesh(barrel, new THREE.BoxGeometry(0.248 - i * 0.002, 0.009, 0.22 - i * 0.002), aluMat, 0, 0.01 + i * 0.022, 0);
    }
    addMesh(barrel, new THREE.BoxGeometry(0.21, 0.062, 0.175), chromeMat, 0, 0.255, 0);
  }

  // Aftermarket carburetor / intake pods (right-rear side of cylinder)
  const carbPodGroup = new THREE.Group();
  carbPodGroup.position.set(0.055, 0.495, 0.088);
  bodyGroup.add(carbPodGroup);

  const carbJetted = new THREE.Group();
  addCyl(carbJetted, 0.022, 0.022, 0.048, aluMat, 0, 0, -0.02, 'z', 14);
  addCyl(carbJetted, 0.028, 0.036, 0.062, carbPodRedMat, 0.028, 0, 0.02, 'z', 16);
  addCyl(carbJetted, 0.037, 0.037, 0.008, chromeMat, 0.028, 0, 0.052, 'z', 16);
  carbPodGroup.add(carbJetted);

  const carbFlatSlide = new THREE.Group();
  addMesh(carbFlatSlide, new THREE.BoxGeometry(0.056, 0.082, 0.064), aluMat, 0.015, 0.012, 0);
  addCyl(carbFlatSlide, 0.022, 0.022, 0.024, carbGoldMat, 0.015, 0.058, 0, 'y', 14);
  addTube(carbFlatSlide, [[0.035, 0.02, 0.01], [0.052, -0.04, 0.03], [0.048, -0.11, 0.05]], 0.005, rubberMat, 10, 6);
  carbPodGroup.add(carbFlatSlide);

  const carbRace = new THREE.Group();
  addMesh(carbRace, new THREE.BoxGeometry(0.060, 0.084, 0.066), aluMat, 0.016, 0.012, 0);
  addCyl(carbRace, 0.042, 0.024, 0.072, carbGoldMat, 0.032, 0.01, 0.038, 'z', 18);
  addCyl(carbRace, 0.044, 0.044, 0.010, chromeMat, 0.032, 0.01, 0.076, 'z', 18);
  carbPodGroup.add(carbRace);

  // Subtle dust/wear coating on lower chassis
  const dustOverlay = addMesh(bodyGroup, new THREE.BoxGeometry(0.26, 0.18, 0.42), dustMat, 0, 0.31, 0.18, false);
  dustOverlay.visible = false;

  // ---- 6. Exhaust Header + Model-Specific & Aftermarket Silencers ----
  const exhaustRoot = new THREE.Group();
  bodyGroup.add(exhaustRoot);
  const exhaustTip = new THREE.Object3D();
  exhaustTip.position.set(0.178, 0.377, 1.015);
  exhaustRoot.add(exhaustTip);
  addTube(
    exhaustRoot,
    [
      [0.05, 0.48, -0.18],
      [0.115, 0.36, -0.285],
      [0.145, 0.20, -0.18],
      [0.162, 0.215, 0.12],
      [0.175, 0.275, 0.30],
    ],
    0.023,
    exhaustMat,
    26,
    12
  );

  // Factory Stock Silencers mapped by model's exhaustStyle
  const stockExGroups: Record<ExhaustStyle, THREE.Group> = {
    cg_chrome: new THREE.Group(),
    cd_chrome: new THREE.Group(),
    cb_black_shield: new THREE.Group(),
    ybr_upswept: new THREE.Group(),
    gs_long_chrome: new THREE.Group(),
    cg150_split: new THREE.Group(),
  };
  Object.values(stockExGroups).forEach((g) => exhaustRoot.add(g));

  // CG125 photo-exact chrome heat-shielded silencer with curved stamped shield, 2 bolts, 3 angled slots & matte-black end cone
  {
    const g = stockExGroups.cg_chrome;
    g.position.set(0.178, 0.32, 0.61);
    g.rotation.x = -0.14;
    addCyl(g, 0.036, 0.058, 0.66, exhaustMat, 0, 0, 0, 'z', 28);
    // Curved stamped heat shield plate hugging outer exhaust arc
    const shieldGeo = new THREE.CylinderGeometry(0.064, 0.058, 0.36, 16, 1, true, Math.PI * 0.22, Math.PI * 0.56);
    shieldGeo.rotateX(Math.PI / 2);
    const shield = addMesh(g, shieldGeo, chromeMat, 0.005, 0.008, 0.03);
    shield.rotation.z = -0.05;
    for (const vz of [-0.08, 0.02, 0.12]) {
      const slot = addMesh(g, new THREE.BoxGeometry(0.012, 0.018, 0.052), darkFrameMat, 0.061, 0.014, vz);
      slot.rotation.x = 0.42;
    }
    for (const bz of [-0.125, 0.185]) {
      addCyl(g, 0.0065, 0.0065, 0.012, chromeMat, 0.063, 0.004, bz, 'x', 10);
    }
    addCyl(g, 0.058, 0.044, 0.115, exhaustTipMat, 0, 0, 0.37, 'z', 26);
    addCyl(g, 0.024, 0.024, 0.038, rubberMat, 0, 0, 0.415, 'z', 16);
    addCyl(g, 0.016, 0.016, 0.042, new THREE.MeshBasicMaterial({ color: 0x050608 }), 0, 0, 0.418, 'z', 14);
  }
  // CD70 slender chrome straight pipe
  {
    const g = stockExGroups.cd_chrome;
    g.position.set(0.155, 0.28, 0.56);
    g.rotation.x = -0.04;
    addCyl(g, 0.028, 0.040, 0.58, exhaustMat, 0, 0, 0, 'z', 20);
    addCyl(g, 0.041, 0.034, 0.06, chromeMat, 0, 0, 0.31, 'z', 18);
  }
  // CB125F matte black muffler with brushed chrome heat shield
  {
    const g = stockExGroups.cb_black_shield;
    g.position.set(0.184, 0.34, 0.59);
    g.rotation.x = -0.22;
    addCyl(g, 0.044, 0.064, 0.60, exhaustTipMat, 0, 0, 0, 'z', 22);
    addMesh(g, new THREE.BoxGeometry(0.014, 0.072, 0.36), aluMat, 0.058, 0.01, -0.02);
    addCyl(g, 0.054, 0.042, 0.09, darkFrameMat, 0, 0, 0.33, 'z', 20);
  }
  // YBR125 / YB125Z sporty upswept muffler
  {
    const g = stockExGroups.ybr_upswept;
    g.position.set(0.182, 0.355, 0.60);
    g.rotation.x = -0.24;
    addCyl(g, 0.036, 0.058, 0.58, exhaustTipMat, 0, 0, 0, 'z', 22);
    addMesh(g, new THREE.BoxGeometry(0.015, 0.062, 0.32), chromeMat, 0.056, 0.015, 0.02);
    addCyl(g, 0.058, 0.044, 0.09, chromeMat, 0, 0, 0.32, 'z', 20);
  }
  // GS150 / GD110S long classic chrome muffler
  {
    const g = stockExGroups.gs_long_chrome;
    g.position.set(0.182, 0.31, 0.65);
    g.rotation.x = -0.09;
    addCyl(g, 0.040, 0.058, 0.72, exhaustMat, 0, 0, 0, 'z', 24);
    addCyl(g, 0.060, 0.060, 0.035, chromeMat, 0, 0, 0.14, 'z', 22);
    addCyl(g, 0.048, 0.036, 0.08, chromeMat, 0, 0, 0.39, 'z', 20);
  }
  // CG150 split-shield retro muffler
  {
    const g = stockExGroups.cg150_split;
    g.position.set(0.185, 0.335, 0.62);
    g.rotation.x = -0.15;
    addCyl(g, 0.042, 0.060, 0.66, exhaustTipMat, 0, 0, 0, 'z', 24);
    addMesh(g, new THREE.BoxGeometry(0.016, 0.065, 0.24), chromeMat, 0.058, 0.012, -0.08);
    addMesh(g, new THREE.BoxGeometry(0.016, 0.062, 0.18), chromeMat, 0.058, 0.012, 0.16);
    addCyl(g, 0.054, 0.042, 0.08, chromeMat, 0, 0, 0.36, 'z', 20);
  }

  // Aftermarket Exhausts
  const shortSilencer = new THREE.Group();
  shortSilencer.position.set(0.178, 0.30, 0.47);
  shortSilencer.rotation.x = -0.16;
  exhaustRoot.add(shortSilencer);
  const shortMat = new THREE.MeshStandardMaterial({ color: 0x1d2026, metalness: 0.68, roughness: 0.34 });
  addCyl(shortSilencer, 0.030, 0.056, 0.34, shortMat, 0, 0, 0, 'z', 22);
  addCyl(shortSilencer, 0.058, 0.058, 0.04, chromeMat, 0, 0, -0.15, 'z', 22);
  addCyl(shortSilencer, 0.052, 0.048, 0.09, chromeMat, 0, 0, 0.19, 'z', 22).rotation.y = 0.08;
  addCyl(shortSilencer, 0.032, 0.032, 0.025, rubberMat, 0, 0, 0.23, 'z', 14);

  const bassSilencer = new THREE.Group();
  bassSilencer.position.set(0.184, 0.315, 0.62);
  bassSilencer.rotation.x = -0.11;
  exhaustRoot.add(bassSilencer);
  const bassMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.78, roughness: 0.28 });
  addCyl(bassSilencer, 0.068, 0.072, 0.62, bassMat, 0, 0, 0, 'z', 24).scale.set(0.86, 1.15, 1);
  addCyl(bassSilencer, 0.072, 0.072, 0.03, chromeMat, 0, 0, -0.29, 'z', 22).scale.set(0.86, 1.15, 1);
  addCyl(bassSilencer, 0.066, 0.058, 0.07, chromeMat, 0, 0, 0.33, 'z', 22).scale.set(0.86, 1.15, 1);
  addCyl(bassSilencer, 0.038, 0.038, 0.04, rubberMat, 0, 0, 0.36, 'z', 16);

  const racingSilencer = new THREE.Group();
  racingSilencer.position.set(0.182, 0.365, 0.61);
  racingSilencer.rotation.x = -0.28;
  exhaustRoot.add(racingSilencer);
  addCyl(racingSilencer, 0.032, 0.058, 0.56, tiMat, 0, 0, 0, 'z', 22);
  addCyl(racingSilencer, 0.044, 0.048, 0.06, blueCollarMat, 0, 0, -0.18, 'z', 22);
  addCyl(racingSilencer, 0.058, 0.046, 0.12, darkFrameMat, 0, 0, 0.32, 'z', 22);
  addCyl(racingSilencer, 0.034, 0.034, 0.03, blueCollarMat, 0, 0, 0.38, 'z', 16);

  // Open Straight Pipe (unbaffled street stunt pipe!)
  const openPipeSilencer = new THREE.Group();
  openPipeSilencer.position.set(0.178, 0.305, 0.49);
  openPipeSilencer.rotation.x = -0.14;
  exhaustRoot.add(openPipeSilencer);
  addCyl(openPipeSilencer, 0.025, 0.038, 0.42, chromeMat, 0, 0, 0, 'z', 20);
  addCyl(openPipeSilencer, 0.038, 0.044, 0.09, blueCollarMat, 0, 0, 0.22, 'z', 20);
  addCyl(openPipeSilencer, 0.032, 0.032, 0.025, rubberMat, 0, 0, 0.268, 'z', 14);

  // ---- 7. Twin Helical Rear Shocks ----
  const shocks: Array<{ group: THREE.Group; spring: THREE.Mesh; side: number }> = [];
  for (const s of [-0.126, 0.126]) {
    const sg = new THREE.Group();
    bodyGroup.add(sg);
    addCyl(sg, 0.017, 0.017, 1, chromeMat, 0, 0, 0, 'y', 12);
    const springPts: Array<[number, number, number]> = [];
    for (let i = 0; i <= 60; i++) {
      const a = i * 0.85;
      springPts.push([Math.cos(a) * 0.031, (i / 60) * 0.62 - 0.34, Math.sin(a) * 0.031]);
    }
    const spring = addTube(sg, springPts, 0.0068, shockSpringMat, 48, 6);
    shocks.push({ group: sg, spring, side: s });
  }

  // ---- 8. Dual Wheel Types (32 Crossed Wire Spokes vs 5-Spoke Cast Alloy) + Front Disc Brake ----
  interface WheelAssembly {
    group: THREE.Group;
    spokeGroup: THREE.Group;
    alloyGroup: THREE.Group;
    discGroup: THREE.Group;
    drumGroup: THREE.Group;
    tire: THREE.Mesh;
  }

  function buildWheel(parent: THREE.Object3D, y: number, z: number, front: boolean): WheelAssembly {
    const wg = new THREE.Group();
    wg.position.set(0, y, z);
    parent.add(wg);

    const tire = addMesh(wg, new THREE.TorusGeometry(0.264, front ? 0.041 : 0.046, 16, 44), tireMat);
    tire.rotation.y = Math.PI / 2;

    const rim = addMesh(wg, new THREE.TorusGeometry(0.223, 0.015, 10, 44), rimMat);
    rim.rotation.y = Math.PI / 2;

    // Axle center
    addCyl(wg, 0.042, 0.042, 0.135, aluMat, 0, 0, 0, 'x', 16);
    addCyl(wg, 0.016, 0.016, 0.19, chromeMat, 0, 0, 0, 'x', 10);

    // Drum brake hub (sculpted stepped aluminum boss matching CG125 reference!)
    const drumGroup = new THREE.Group();
    wg.add(drumGroup);
    addCyl(drumGroup, front ? 0.084 : 0.092, front ? 0.084 : 0.092, front ? 0.10 : 0.12, aluMat, 0, 0, 0, 'x', 28);
    addCyl(drumGroup, front ? 0.056 : 0.062, front ? 0.066 : 0.072, front ? 0.112 : 0.132, aluMat, 0, 0, 0, 'x', 24);
    addCyl(drumGroup, 0.032, 0.036, front ? 0.126 : 0.146, chromeMat, 0, 0, 0, 'x', 18);

    // 32 Crossed wire spokes
    const spokeGroup = new THREE.Group();
    wg.add(spokeGroup);
    const spokeCount = 32;
    const spokeGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 1, 6);
    const spokeInst = new THREE.InstancedMesh(spokeGeo, chromeMat, spokeCount);
    spokeInst.castShadow = !isSoftwareGl;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      const b = a + (i % 2 === 0 ? 0.68 : -0.68);
      const side = i % 2 === 0 ? 0.046 : -0.046;
      _tmpA.set(side, Math.cos(b) * 0.068, Math.sin(b) * 0.068);
      _tmpB.set(0, Math.cos(a) * 0.22, Math.sin(a) * 0.22);
      orientLimb(dummy, _tmpA, _tmpB);
      dummy.scale.set(1, _tmpA.distanceTo(_tmpB), 1);
      dummy.updateMatrix();
      spokeInst.setMatrixAt(i, dummy.matrix);
    }
    spokeInst.instanceMatrix.needsUpdate = true;
    spokeInst.computeBoundingSphere();
    spokeGroup.add(spokeInst);

    // 5-Spoke split cast alloy wheel
    const alloyGroup = new THREE.Group();
    wg.add(alloyGroup);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const s1 = addMesh(alloyGroup, new THREE.BoxGeometry(0.022, 0.21, 0.022), rimMat, 0, Math.cos(a) * 0.115, Math.sin(a) * 0.115);
      s1.rotation.x = -a + 0.14;
      const s2 = addMesh(alloyGroup, new THREE.BoxGeometry(0.022, 0.21, 0.018), rimMat, 0, Math.cos(a + 0.18) * 0.115, Math.sin(a + 0.18) * 0.115);
      s2.rotation.x = -(a + 0.18) - 0.14;
    }

    // Front hydraulic Disc Brake rotor + red caliper
    const discGroup = new THREE.Group();
    wg.add(discGroup);
    if (front) {
      const rotor = addCyl(discGroup, 0.128, 0.128, 0.008, discMat, 0.062, 0, 0, 'x', 28);
      void rotor;
      addCyl(discGroup, 0.068, 0.068, 0.012, darkFrameMat, 0.063, 0, 0, 'x', 18);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addCyl(discGroup, 0.009, 0.009, 0.016, chromeMat, 0.064, Math.cos(a) * 0.088, Math.sin(a) * 0.088, 'x', 8);
      }
      // Stationary brake caliper mounted visually on lower fork right side
      discGroup.visible = false;
    }

    return { group: wg, spokeGroup, alloyGroup, discGroup, drumGroup, tire };
  }

  const rearW = buildWheel(bodyGroup, 0.31, 0.63, false);
  const frontW = buildWheel(steerGroup, 0.31, -0.16, true);
  const rearWheel = rearW.group;
  const frontWheel = frontW.group;

  // Rear sprocket (visible inside open chain guard & scaled by sprocket ratio tuning)
  const rearSprocketGroup = new THREE.Group();
  rearSprocketGroup.position.set(-0.096, 0, 0);
  rearWheel.add(rearSprocketGroup);
  addCyl(rearSprocketGroup, 0.088, 0.088, 0.009, sprocketMat, 0, 0, 0, 'x', 24);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addCyl(rearSprocketGroup, 0.008, 0.008, 0.015, chromeMat, 0, Math.cos(a) * 0.052, Math.sin(a) * 0.052, 'x', 8);
  }

  // Front Disc Caliper mounted on non-rotating steerGroup
  const frontCaliper = addMesh(steerGroup, new THREE.BoxGeometry(0.044, 0.072, 0.056), caliperMat, 0.068, 0.36, -0.055);
  frontCaliper.visible = false;

  // ---- 9. Chrome / Painted / Short-Bob Fenders + Braces ----
  function addFenderArc(parent: THREE.Object3D, r: number, aStart: number, aLen: number, y: number, z: number, widthScale: number): THREE.Mesh {
    const f = addMesh(parent, new THREE.TorusGeometry(r, 0.022, 12, 32, aLen), fenderMat, 0, y, z);
    f.rotation.set(0, -Math.PI / 2, 0);
    f.rotateZ(aStart);
    f.scale.z = widthScale;
    return f;
  }

  const rearFenderMesh = addFenderArc(bodyGroup, 0.352, 0.34, 2.08, 0.31, 0.63, 3.25);

  const frontFender = new THREE.Group();
  frontFender.position.set(0, 0.31, -0.16);
  steerGroup.add(frontFender);
  const frontFenderFull = addFenderArc(frontFender, 0.338, 0.56, 1.92, 0, 0, 2.85);
  const frontFenderShort = addFenderArc(frontFender, 0.338, 1.05, 1.05, 0, 0, 2.75);
  frontFenderShort.visible = false;
  const fenderBraces = new THREE.Group();
  frontFender.add(fenderBraces);
  for (const s of [-1, 1]) {
    addTube(fenderBraces, [[s * 0.075, 0.01, 0], [s * 0.068, 0.16, 0.25], [0, 0.24, 0.24]], 0.005, chromeMat, 12, 6);
  }

  // ---- 10. Front Forks, Ear Shrouds, Gaiters, Reflectors & Chrome HONDA Plate ----
  const forkMeshes: Array<{ upper: THREE.Mesh; lower: THREE.Mesh; side: number }> = [];
  const gaiterMeshes: THREE.Mesh[] = [];
  const forkEarGroup = new THREE.Group();
  steerGroup.add(forkEarGroup);

  for (const s of [-0.082, 0.082]) {
    addTube(forkEarGroup, [[s, 0.63, -0.062], [s, 0.895, 0.036]], 0.027, paintMat, 10, 12);
    const refl = addMesh(forkEarGroup, new THREE.BoxGeometry(0.012, 0.056, 0.026), reflectorMat, s + Math.sign(s) * 0.028, 0.665, -0.05);
    refl.rotation.x = -0.35;

    const upper = addCyl(steerGroup, 0.019, 0.019, 1, chromeMat, 0, 0, 0, 'y', 14);
    const lower = addCyl(steerGroup, 0.030, 0.028, 1, aluMat, 0, 0, 0, 'y', 16);
    forkMeshes.push({ upper, lower, side: s });

    // Optional rubber fork gaiters (CG150)
    const gaiter = addCyl(steerGroup, 0.029, 0.033, 0.16, rubberMat, s, 0.56, -0.09, 'y', 14);
    gaiter.rotation.x = -0.22;
    gaiter.visible = false;
    gaiterMeshes.push(gaiter);
  }

  const frontBadge = addMesh(steerGroup, new THREE.BoxGeometry(0.165, 0.044, 0.014), chromeMat, 0, 0.665, -0.095);
  frontBadge.rotation.x = -0.32;
  const frontBadgeFace = addMesh(
    frontBadge,
    new THREE.PlaneGeometry(0.145, 0.036),
    new THREE.MeshBasicMaterial({ map: tex.forkBadge }),
    0,
    0,
    -0.008,
    false
  );
  frontBadgeFace.rotation.y = Math.PI;

  // ---- 11. Headlights (4 Distinct Assemblies!) + Turn Signals (3 Styles!) ----
  const headlightAssembly = new THREE.Group();
  steerGroup.add(headlightAssembly);

  const hlRect = new THREE.Group();
  const hlRoundHalogen = new THREE.Group();
  const hlRoundLed = new THREE.Group();
  const hlBikini = new THREE.Group();
  headlightAssembly.add(hlRect, hlRoundHalogen, hlRoundLed, hlBikini);

  // Rectangular chrome bezel CG125 / CD70 headlight
  buildLoft(
    hlRect,
    [
      [-0.188, 0.77, 0.006, 0.006],
      [-0.184, 0.77, 0.098, 0.070],
      [-0.118, 0.775, 0.102, 0.074],
      [-0.028, 0.78, 0.058, 0.050],
      [0.004, 0.78, 0.006, 0.006],
    ],
    darkFrameMat,
    4.2,
    22
  );
  addMesh(hlRect, new THREE.BoxGeometry(0.195, 0.132, 0.024), chromeMat, 0, 0.772, -0.185);
  addMesh(hlRect, new THREE.BoxGeometry(0.172, 0.11, 0.012), headlightLensMat, 0, 0.772, -0.197, false);

  // Classic Round Halogen (GS150 / YB125Z / GD110S)
  addMesh(hlRoundHalogen, new THREE.SphereGeometry(0.098, 22, 16), darkFrameMat, 0, 0.775, -0.105).scale.set(1, 1, 1.15);
  addMesh(hlRoundHalogen, new THREE.TorusGeometry(0.094, 0.012, 10, 26), chromeMat, 0, 0.775, -0.182);
  addCyl(hlRoundHalogen, 0.088, 0.088, 0.016, headlightLensMat, 0, 0.775, -0.188, 'z', 24);

  // Modern Round LED with glowing DRL ring (CG150)
  addMesh(hlRoundLed, new THREE.SphereGeometry(0.098, 22, 16), darkFrameMat, 0, 0.775, -0.105).scale.set(1, 1, 1.15);
  addMesh(hlRoundLed, new THREE.TorusGeometry(0.094, 0.012, 10, 26), darkFrameMat, 0, 0.775, -0.182);
  addCyl(hlRoundLed, 0.088, 0.088, 0.016, headlightLensMat, 0, 0.775, -0.188, 'z', 24);
  addMesh(hlRoundLed, new THREE.TorusGeometry(0.076, 0.007, 8, 26), ledRingMat, 0, 0.775, -0.198);

  // Sport Bikini Fairing + Visor (CB125F / YBR125)
  const cowlMain = addMesh(hlBikini, new THREE.BoxGeometry(0.24, 0.21, 0.16), paintMat, 0, 0.81, -0.155);
  cowlMain.rotation.x = -0.26;
  const visor = addMesh(
    hlBikini,
    new THREE.BoxGeometry(0.22, 0.19, 0.012),
    new THREE.MeshPhysicalMaterial({ color: 0x0f1318, metalness: 0.35, roughness: 0.08, transparent: true, opacity: 0.72 }),
    0,
    0.95,
    -0.12
  );
  visor.rotation.x = -0.58;
  const sportLens = addMesh(hlBikini, new THREE.BoxGeometry(0.165, 0.095, 0.022), headlightLensMat, 0, 0.772, -0.23, false);
  sportLens.rotation.x = -0.15;
  for (const s of [-1, 1]) {
    const cheek = addMesh(hlBikini, new THREE.BoxGeometry(0.032, 0.16, 0.18), paintMat, s * 0.132, 0.78, -0.115);
    cheek.rotation.set(-0.22, s * -0.22, 0);
  }

  const headlightBeam = new THREE.SpotLight(0xfff1d0, 0, 56, Math.PI / 5.0, 0.52, 1.25);
  headlightBeam.position.set(0, 0.77, -0.22);
  headlightBeam.castShadow = false;
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.08, -20);
  steerGroup.add(headlightBeam, headlightTarget);
  headlightBeam.target = headlightTarget;

  // Turn Signal Groups (Oval Amber / Round Chrome / Slim LED)
  const indFrontGroup = new THREE.Group();
  const indRearGroup = new THREE.Group();
  steerGroup.add(indFrontGroup);
  bodyGroup.add(indRearGroup);

  const indSets = {
    oval_amber: { f: new THREE.Group(), r: new THREE.Group() },
    round_chrome: { f: new THREE.Group(), r: new THREE.Group() },
    led_slim: { f: new THREE.Group(), r: new THREE.Group() },
  };
  Object.values(indSets).forEach(({ f, r }) => {
    indFrontGroup.add(f);
    indRearGroup.add(r);
  });

  for (const s of [-1, 1] as const) {
    const tMat = s < 0 ? turnLMat : turnRMat;
    // Oval amber
    addCyl(indSets.oval_amber.f, 0.010, 0.010, 0.135, chromeMat, s * 0.12, 0.79, -0.09, 'x', 10);
    addMesh(indSets.oval_amber.f, new THREE.SphereGeometry(0.042, 14, 10), tMat, s * 0.195, 0.79, -0.09, false).scale.set(0.9, 0.78, 1.25);
    addCyl(indSets.oval_amber.r, 0.010, 0.010, 0.135, chromeMat, s * 0.125, 0.675, 0.76, 'x', 10);
    addMesh(indSets.oval_amber.r, new THREE.SphereGeometry(0.040, 14, 10), tMat, s * 0.195, 0.675, 0.76, false).scale.set(0.9, 0.78, 1.25);

    // Round chrome bullet
    addCyl(indSets.round_chrome.f, 0.009, 0.009, 0.12, chromeMat, s * 0.12, 0.79, -0.09, 'x', 10);
    addCyl(indSets.round_chrome.f, 0.030, 0.022, 0.056, chromeMat, s * 0.185, 0.79, -0.075, 'z', 14);
    addCyl(indSets.round_chrome.f, 0.027, 0.027, 0.014, tMat, s * 0.185, 0.79, -0.105, 'z', 14);
    addCyl(indSets.round_chrome.r, 0.009, 0.009, 0.12, chromeMat, s * 0.125, 0.675, 0.76, 'x', 10);
    addCyl(indSets.round_chrome.r, 0.028, 0.022, 0.052, chromeMat, s * 0.185, 0.675, 0.76, 'z', 14);
    addCyl(indSets.round_chrome.r, 0.026, 0.026, 0.014, tMat, s * 0.185, 0.675, 0.788, 'z', 14);

    // Slim LED bars
    addMesh(indSets.led_slim.f, new THREE.BoxGeometry(0.088, 0.018, 0.022), darkFrameMat, s * 0.165, 0.79, -0.10);
    addMesh(indSets.led_slim.f, new THREE.BoxGeometry(0.068, 0.012, 0.014), tMat, s * 0.175, 0.79, -0.112, false);
    addMesh(indSets.led_slim.r, new THREE.BoxGeometry(0.084, 0.018, 0.022), darkFrameMat, s * 0.165, 0.675, 0.77);
    addMesh(indSets.led_slim.r, new THREE.BoxGeometry(0.066, 0.012, 0.014), tMat, s * 0.175, 0.675, 0.782, false);
  }

  // ---- 12. Sculpted Rounded Ruby Tail Light, License Plate & Mud-Splattered Mud Flap ----
  buildLoft(
    bodyGroup,
    [
      [0.77, 0.72, 0.028, 0.022],
      [0.80, 0.72, 0.068, 0.048],
      [0.86, 0.72, 0.072, 0.050],
      [0.88, 0.72, 0.066, 0.044],
    ],
    darkFrameMat,
    3.0,
    22
  );
  buildLoft(
    bodyGroup,
    [
      [0.865, 0.72, 0.064, 0.042],
      [0.895, 0.72, 0.060, 0.040],
      [0.918, 0.72, 0.042, 0.028],
    ],
    brakeLightMat,
    2.6,
    20
  );
  addMesh(bodyGroup, new THREE.PlaneGeometry(0.24, 0.16), tailGlowMat, 0, 0.72, 0.93, false);

  const plateMesh = addMesh(bodyGroup, new THREE.BoxGeometry(0.155, 0.088, 0.008), plateMat, 0, 0.615, 0.855);
  plateMesh.rotation.x = -0.22;

  const mudFlap = addMesh(bodyGroup, new THREE.BoxGeometry(0.15, 0.16, 0.01), mudFlapMat, 0, 0.49, 0.895);
  mudFlap.rotation.x = -0.28;
  mudFlap.visible = initialCfg.mudFlap;

  // Rear brackets
  const rearRackGroup = new THREE.Group();
  bodyGroup.add(rearRackGroup);
  addTube(rearRackGroup, [[-0.125, 0.75, 0.56], [-0.14, 0.765, 0.96], [0.14, 0.765, 0.96], [0.125, 0.75, 0.56]], 0.012, darkFrameMat);
  addTube(rearRackGroup, [[-0.132, 0.76, 0.80], [0.132, 0.76, 0.80]], 0.009, darkFrameMat);
  addTube(rearRackGroup, [[-0.132, 0.76, 0.89], [0.132, 0.76, 0.89]], 0.009, darkFrameMat);

  const rearChromeCarrier = new THREE.Group();
  bodyGroup.add(rearChromeCarrier);
  addTube(rearChromeCarrier, [[-0.13, 0.75, 0.54], [-0.155, 0.77, 1.02], [0.155, 0.77, 1.02], [0.13, 0.75, 0.54]], 0.013, chromeMat);
  for (const zc of [0.74, 0.83, 0.92]) {
    addTube(rearChromeCarrier, [[-0.145, 0.765, zc], [0.145, 0.765, zc]], 0.009, chromeMat);
  }
  addTube(rearChromeCarrier, [[-0.14, 0.77, 0.58], [-0.14, 0.89, 0.63], [0.14, 0.89, 0.63], [0.14, 0.77, 0.58]], 0.011, chromeMat);

  const rearStuntBar = new THREE.Group();
  bodyGroup.add(rearStuntBar);
  addTube(rearStuntBar, [[-0.125, 0.74, 0.58], [-0.135, 0.81, 1.04], [0.135, 0.81, 1.04], [0.125, 0.74, 0.58]], 0.015, chromeMat);
  addTube(rearStuntBar, [[-0.13, 0.81, 1.04], [-0.13, 0.88, 1.08], [0.13, 0.88, 1.08], [0.13, 0.81, 1.04]], 0.014, darkFrameMat);

  // ---- 13. Multi-Layer Sculpted Instrument Cluster (7-Layer Pod + Recessed Dual Bays + Glass + Ignition) ----
  const cluster = new THREE.Group();
  cluster.position.set(0, 0.968, -0.026);
  cluster.rotation.x = -0.80;
  steerGroup.add(cluster);

  const podMatteMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.62,
    metalness: 0.14,
  });
  const podInnerMat = new THREE.MeshStandardMaterial({
    color: 0x0f1114,
    roughness: 0.72,
    metalness: 0.08,
  });
  const dialWellBezelMat = new THREE.MeshStandardMaterial({
    color: 0x22262c,
    roughness: 0.44,
    metalness: 0.25,
  });

  // Layer 1: Sculpted matte-black trapezoidal outer pod shell with signature top central V-notch dip
  const clusterHousingRect = new THREE.Group();
  const podOuterShape = new THREE.Shape();
  podOuterShape.moveTo(-0.128, -0.078);
  podOuterShape.lineTo(0.128, -0.078);
  podOuterShape.quadraticCurveTo(0.144, -0.078, 0.147, -0.060);
  podOuterShape.lineTo(0.155, 0.062);
  podOuterShape.quadraticCurveTo(0.156, 0.084, 0.134, 0.085);
  podOuterShape.lineTo(0.022, 0.084);
  podOuterShape.lineTo(0.0, 0.066); // iconic CG125 top center dip
  podOuterShape.lineTo(-0.022, 0.084);
  podOuterShape.lineTo(-0.134, 0.085);
  podOuterShape.quadraticCurveTo(-0.156, 0.084, -0.155, 0.062);
  podOuterShape.lineTo(-0.147, -0.060);
  podOuterShape.quadraticCurveTo(-0.144, -0.078, -0.128, -0.078);
  const podOuterGeo = new THREE.ExtrudeGeometry(podOuterShape, {
    depth: 0.062,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 10,
  });
  podOuterGeo.translate(0, 0, -0.070);
  addMesh(clusterHousingRect, podOuterGeo, podMatteMat);
  // Rear tapered back-cover bulge for realistic 3D depth from front/side views
  const podRearGeo = new THREE.ExtrudeGeometry(podOuterShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 8,
  });
  podRearGeo.scale(0.84, 0.84, 1);
  podRearGeo.translate(0, -0.002, -0.084);
  addMesh(clusterHousingRect, podRearGeo, podInnerMat);
  cluster.add(clusterHousingRect);

  // Layer 2: Separate chamfered inner bezel frame with twin angled recessed bays & V-bridge divider
  const clusterBezelRect = new THREE.Group();
  const bezelFrameShape = new THREE.Shape();
  bezelFrameShape.moveTo(-0.126, -0.074);
  bezelFrameShape.lineTo(0.126, -0.074);
  bezelFrameShape.quadraticCurveTo(0.140, -0.074, 0.143, -0.058);
  bezelFrameShape.lineTo(0.150, 0.060);
  bezelFrameShape.quadraticCurveTo(0.151, 0.080, 0.132, 0.081);
  bezelFrameShape.lineTo(0.020, 0.080);
  bezelFrameShape.lineTo(0.0, 0.063);
  bezelFrameShape.lineTo(-0.020, 0.080);
  bezelFrameShape.lineTo(-0.132, 0.081);
  bezelFrameShape.quadraticCurveTo(-0.151, 0.080, -0.150, 0.060);
  bezelFrameShape.lineTo(-0.143, -0.058);
  bezelFrameShape.quadraticCurveTo(-0.140, -0.074, -0.126, -0.074);

  // Left angled trapezoid dial bay cutout
  const leftBayHole = new THREE.Path();
  leftBayHole.moveTo(-0.126, -0.060);
  leftBayHole.lineTo(-0.011, -0.060);
  leftBayHole.lineTo(-0.011, 0.008);
  leftBayHole.lineTo(-0.044, 0.066);
  leftBayHole.lineTo(-0.131, 0.066);
  leftBayHole.quadraticCurveTo(-0.138, 0.066, -0.137, 0.056);
  leftBayHole.lineTo(-0.132, -0.052);
  leftBayHole.quadraticCurveTo(-0.132, -0.060, -0.126, -0.060);
  bezelFrameShape.holes.push(leftBayHole);

  // Right mirrored angled trapezoid dial bay cutout
  const rightBayHole = new THREE.Path();
  rightBayHole.moveTo(0.126, -0.060);
  rightBayHole.lineTo(0.011, -0.060);
  rightBayHole.lineTo(0.011, 0.008);
  rightBayHole.lineTo(0.044, 0.066);
  rightBayHole.lineTo(0.131, 0.066);
  rightBayHole.quadraticCurveTo(0.138, 0.066, 0.137, 0.056);
  rightBayHole.lineTo(0.132, -0.052);
  rightBayHole.quadraticCurveTo(0.132, -0.060, 0.126, -0.060);
  bezelFrameShape.holes.push(rightBayHole);

  const bezelGeo = new THREE.ExtrudeGeometry(bezelFrameShape, {
    depth: 0.019,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.0025,
    bevelSegments: 2,
    curveSegments: 8,
  });
  bezelGeo.translate(0, 0, 0.001);
  addMesh(clusterBezelRect, bezelGeo, dialWellBezelMat);
  // Subtle recessed dark-chrome inner divider highlight
  addMesh(clusterBezelRect, new THREE.BoxGeometry(0.012, 0.068, 0.016), podInnerMat, 0, -0.025, 0.009);
  cluster.add(clusterBezelRect);

  // Alternate sport pod flat chrome surround (for sport_pod bikes other than classic CG125)
  const clusterHousingRound = addCyl(cluster, 0.097, 0.090, 0.070, chromeMat, 0, 0, -0.038, 'z', 26);
  const clusterBezelRound = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.006, 12, 32), chromeMat);
  clusterBezelRound.position.set(0, 0.002, 0.014);
  cluster.add(clusterBezelRound);

  const clusterHousingTwin = new THREE.Group();
  addCyl(clusterHousingTwin, 0.068, 0.062, 0.066, chromeMat, -0.072, 0, -0.036, 'z', 24);
  addCyl(clusterHousingTwin, 0.068, 0.062, 0.066, chromeMat, 0.072, 0, -0.036, 'z', 24);
  for (const sx of [-0.072, 0.072]) {
    const bz = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.005, 10, 28), chromeMat);
    bz.position.set(sx, 0.002, 0.014);
    clusterHousingTwin.add(bz);
  }
  cluster.add(clusterHousingTwin);

  // Layer 6: Sculpted lower central ignition switch barrel + chrome collar + recessed lock face
  const ignitionBarrel = new THREE.Group();
  ignitionBarrel.position.set(0, -0.086, -0.010);
  addCyl(ignitionBarrel, 0.023, 0.025, 0.032, podMatteMat, 0, 0, 0.002, 'z', 18);
  addCyl(ignitionBarrel, 0.0185, 0.0185, 0.010, chromeMat, 0, 0, 0.018, 'z', 18);
  addCyl(ignitionBarrel, 0.0125, 0.0125, 0.004, aluMat, 0, 0, 0.0225, 'z', 16);
  addMesh(ignitionBarrel, new THREE.BoxGeometry(0.0022, 0.012, 0.002), podInnerMat, 0, 0, 0.0245);
  cluster.add(ignitionBarrel);

  // Layer 3: Crisp High-DPI Dial Face (separate plane at z = 0.002 inside the recessed bays)
  const dialCanvas = document.createElement('canvas');
  dialCanvas.width = 1024;
  dialCanvas.height = 540;
  const dialCtx = dialCanvas.getContext('2d')!;
  const dialTex = new THREE.CanvasTexture(dialCanvas);
  dialTex.colorSpace = THREE.SRGBColorSpace;
  dialTex.anisotropy = 8;

  const dialFaceMesh = addMesh(cluster, new THREE.PlaneGeometry(0.278, 0.144), new THREE.MeshBasicMaterial({ map: dialTex }), 0, 0.003, 0.002, false);

  // Layer 5: Separate clear glossy lens glass pane (z = 0.020) for real parallax & reflections
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.13,
    roughness: 0.02,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    depthWrite: false,
  });
  const dialGlassMesh = addMesh(cluster, new THREE.PlaneGeometry(0.276, 0.138), glassMat, 0, 0.004, 0.0205, false);
  dialGlassMesh.renderOrder = 6;

  // Layer 4: Elevated sculpted 3D tapered needles (z = 0.0115) + matte-black hub + silver center pin
  const makeNeedleGeo = () => {
    const s = new THREE.Shape();
    s.moveTo(-0.0028, -0.012);
    s.lineTo(0.0028, -0.012);
    s.lineTo(0.0014, 0.044);
    s.lineTo(0.0, 0.049);
    s.lineTo(-0.0014, 0.044);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.0022, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0004, bevelSegments: 1 });
  };
  const needleGeoShared = makeNeedleGeo();
  const needleMatL = new THREE.MeshStandardMaterial({ color: 0xe8d04a, emissive: new THREE.Color(0x6b5c14), emissiveIntensity: 0.35, roughness: 0.32, metalness: 0.12 });
  const needleMatR = new THREE.MeshStandardMaterial({ color: 0xe8d04a, emissive: new THREE.Color(0x6b5c14), emissiveIntensity: 0.35, roughness: 0.32, metalness: 0.12 });

  const needleL = new THREE.Group();
  needleL.position.set(-0.072, -0.003, 0.0115);
  cluster.add(needleL);
  const nBladeL = addMesh(needleL, needleGeoShared, needleMatL, 0, 0, -0.001, false);
  nBladeL.renderOrder = 4;
  const nHubL = addCyl(needleL, 0.0092, 0.0098, 0.0055, podInnerMat, 0, 0, 0.0016, 'z', 16);
  nHubL.renderOrder = 5;
  const nPinL = addCyl(needleL, 0.0042, 0.0042, 0.0068, chromeMat, 0, 0, 0.0026, 'z', 12);
  nPinL.renderOrder = 5;

  const needleR = new THREE.Group();
  needleR.position.set(0.072, -0.003, 0.0115);
  cluster.add(needleR);
  const nBladeR = addMesh(needleR, needleGeoShared, needleMatR, 0, 0, -0.001, false);
  nBladeR.renderOrder = 4;
  const nHubR = addCyl(needleR, 0.0092, 0.0098, 0.0055, podInnerMat, 0, 0, 0.0016, 'z', 16);
  nHubR.renderOrder = 5;
  const nPinR = addCyl(needleR, 0.0042, 0.0042, 0.0068, chromeMat, 0, 0, 0.0026, 'z', 12);
  nPinR.renderOrder = 5;

  const needles: [THREE.Group, THREE.Group] = [needleL, needleR];

  let activeSpec: BikeModelSpec = BIKE_MODELS[initialCfg.modelId];
  let lastDialKey = '';

  function getThemeColors(theme: BikeModelSpec['cluster']['dialTheme']) {
    switch (theme) {
      case 'honda_gold':
        return { shell: '#14110b', face0: '#2b2210', face1: '#0e0b06', rim: '#f5b82e', tick: '#fff3c4', text: '#fef3c7', accent: '#f5b82e', needle: '#ff9c1a', lcdBg: '#0c1824', lcdFg: '#fde68a' };
      case 'honda_red':
        return { shell: '#160d0e', face0: '#281316', face1: '#0e0809', rim: '#ef4444', tick: '#f8fafc', text: '#ffffff', accent: '#f87171', needle: '#ff2b2b', lcdBg: '#1c0f12', lcdFg: '#ffedd5' };
      case 'retro_cream':
        return { shell: '#1a1815', face0: '#f5ecd8', face1: '#dfd1b3', rim: '#8b7355', tick: '#292218', text: '#211c14', accent: '#b45309', needle: '#dc2626', lcdBg: '#16201a', lcdFg: '#a7f3d0' };
      case 'sport_blue':
        return { shell: '#0b111c', face0: '#0f2544', face1: '#060c18', rim: '#38bdf8', tick: '#e0f2fe', text: '#f0f9ff', accent: '#38bdf8', needle: '#fb923c', lcdBg: '#071b2d', lcdFg: '#7dd3fc' };
      case 'orange_adventure':
        return { shell: '#151210', face0: '#261e16', face1: '#0e0c09', rim: '#f97316', tick: '#fff7ed', text: '#ffffff', accent: '#fb923c', needle: '#ff6b1a', lcdBg: '#141920', lcdFg: '#fdba74' };
      case 'silver_ring':
        return { shell: '#16191e', face0: '#1f252e', face1: '#0b0e13', rim: '#cbd5e1', tick: '#f1f5f9', text: '#ffffff', accent: '#94a3b8', needle: '#ff5222', lcdBg: '#0f1d28', lcdFg: '#e2e8f0' };
      case 'r15_lcd':
        return { shell: '#080b10', face0: '#0a1220', face1: '#05080f', rim: '#60a5fa', tick: '#dbeafe', text: '#ffffff', accent: '#38bdf8', needle: '#38bdf8', lcdBg: '#061324', lcdFg: '#e0f2fe' };
      case 'suzuki_classic':
        return { shell: '#101418', face0: '#111d29', face1: '#070c12', rim: '#94a3b8', tick: '#e2e8f0', text: '#f8fafc', accent: '#ef4444', needle: '#ff4b1f', lcdBg: '#0c1620', lcdFg: '#e2e8f0' };
      case 'honda_classic':
      default:
        // Authentic dusty slate-blue CG125 backlit dual dial palette with yellow-orange needles (Photo #5)
        return { shell: '#16191f', face0: '#6485a8', face1: '#3a4e63', rim: '#a5bdd4', tick: '#e6f0fa', text: '#f0f6fc', accent: '#ef5340', needle: '#ecd046', lcdBg: '#1f252d', lcdFg: '#e2e8f0' };
    }
  }

  function drawAnalogGauge(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    maxVal: number,
    majorStep: number,
    label: string,
    theme: ReturnType<typeof getThemeColors>,
    redFrom?: number
  ) {
    g.fillStyle = theme.face1;
    g.strokeStyle = theme.rim;
    g.lineWidth = 9;
    g.beginPath();
    g.arc(cx, cy, radius + 12, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    const rg = g.createRadialGradient(cx, cy - radius * 0.16, 16, cx, cy, radius);
    rg.addColorStop(0, theme.face0);
    rg.addColorStop(1, theme.face1);
    g.fillStyle = rg;
    g.beginPath();
    g.arc(cx, cy, radius, 0, Math.PI * 2);
    g.fill();

    if (redFrom !== undefined) {
      const a0 = -Math.PI / 2 - 2.25 + (redFrom / maxVal) * 4.5;
      const a1 = -Math.PI / 2 + 2.25;
      g.strokeStyle = '#ef4444';
      g.lineWidth = 18;
      g.beginPath();
      g.arc(cx, cy, radius - 18, a0, a1);
      g.stroke();
    }

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const subStep = majorStep >= 20 ? majorStep / 2 : majorStep / 2;
    for (let v = 0; v <= maxVal + 0.001; v += subStep) {
      const ang = -2.25 + (v / maxVal) * 4.5;
      const isMajor = Math.abs(Math.round(v / majorStep) * majorStep - v) < 0.01;
      const rIn = isMajor ? radius - 38 : radius - 22;
      const rOut = radius - 8;
      const inRed = redFrom !== undefined && v >= redFrom;
      g.strokeStyle = inRed ? '#ef4444' : theme.tick;
      g.lineWidth = isMajor ? 6 : 3;
      g.beginPath();
      g.moveTo(cx + Math.sin(ang) * rIn, cy - Math.cos(ang) * rIn);
      g.lineTo(cx + Math.sin(ang) * rOut, cy - Math.cos(ang) * rOut);
      g.stroke();
      if (isMajor) {
        g.fillStyle = inRed ? '#f87171' : theme.text;
        g.font = `bold ${radius > 195 ? 36 : 32}px "Barlow Condensed", sans-serif`;
        g.fillText(String(Math.round(v)), cx + Math.sin(ang) * (radius - 68), cy - Math.cos(ang) * (radius - 68));
      }
    }
    g.fillStyle = theme.text;
    g.globalAlpha = 0.85;
    g.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
    g.fillText(label, cx, cy + 84);
    g.globalAlpha = 1;
  }

  function drawFuelArc(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    fuelPct: number,
    theme: ReturnType<typeof getThemeColors>
  ) {
    g.fillStyle = theme.face1;
    g.strokeStyle = theme.rim;
    g.lineWidth = 7;
    g.beginPath();
    g.arc(cx, cy, radius, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Scale from E (left bottom) to F (right bottom) across top arc
    const startA = Math.PI * 1.15;
    const endA = Math.PI * 1.85;
    g.strokeStyle = '#ef4444';
    g.lineWidth = 14;
    g.beginPath();
    g.arc(cx, cy, radius - 22, startA, startA + (endA - startA) * 0.22);
    g.stroke();
    g.strokeStyle = theme.tick;
    g.lineWidth = 8;
    g.beginPath();
    g.arc(cx, cy, radius - 22, startA + (endA - startA) * 0.22, endA);
    g.stroke();

    const pct = Math.max(0, Math.min(1, fuelPct));
    const nAng = startA + (endA - startA) * pct;
    g.strokeStyle = pct < 0.2 ? '#ef4444' : theme.needle;
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(cx, cy + 16);
    g.lineTo(cx + Math.cos(nAng) * (radius - 26), cy + Math.sin(nAng) * (radius - 26));
    g.stroke();

    g.fillStyle = theme.text;
    g.font = 'bold 26px "Barlow Condensed", sans-serif';
    g.textAlign = 'center';
    g.fillText('E', cx - radius * 0.56, cy - 4);
    g.fillText('F', cx + radius * 0.56, cy - 4);
    g.fillStyle = pct < 0.2 ? '#f59e0b' : theme.accent;
    g.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
    g.fillText('FUEL', cx, cy + 46);
  }

  function drawDials(
    speedKmh: number,
    rpm: number,
    gear: number,
    odoKm: number,
    neutral: boolean,
    highBeam: boolean,
    turnSignal: -1 | 0 | 1,
    blinkOn: boolean,
    fuelPct: number
  ): void {
    const cc = activeSpec.cluster;
    const odoStr = String(Math.floor(odoKm)).padStart(5, '0');
    const fuelBucket = Math.round(fuelPct * 20);
    const rpmBucket = cc.isDigital ? Math.round(rpm / 350) : 0;
    const spdBucket = cc.isDigital ? Math.round(speedKmh) : 0;
    const key = `${activeSpec.id}|${gear}|${odoStr}|${neutral}|${highBeam}|${turnSignal}|${blinkOn}|${fuelBucket}|${rpmBucket}|${spdBucket}`;
    if (key === lastDialKey) return;
    lastDialKey = key;

    const g = dialCtx;
    const theme = getThemeColors(cc.dialTheme);
    g.fillStyle = theme.shell;
    g.fillRect(0, 0, 1024, 540);

    // ---- CASE 1: FULL NEGATIVE LCD DIGITAL CLUSTER (Yamaha R15 V4!) ----
    if (cc.isDigital) {
      g.strokeStyle = theme.rim;
      g.lineWidth = 10;
      g.strokeRect(26, 26, 972, 488);
      g.fillStyle = theme.lcdBg;
      g.fillRect(36, 36, 952, 468);

      // Segmented curved/stepped RPM bargraph across the top
      const segs = 26;
      const lit = Math.round((Math.min(cc.maxRpmDialK * 1000, rpm) / (cc.maxRpmDialK * 1000)) * segs);
      for (let i = 0; i < segs; i++) {
        const bx = 68 + i * 34;
        const rise = Math.max(0, 9 - i) * 7;
        const bh = 38 + Math.min(28, i * 1.4);
        const by = 82 + rise;
        const isRed = i >= segs - 5;
        g.fillStyle = i < lit ? (isRed ? '#ef4444' : '#38bdf8') : isRed ? '#331215' : '#12293e';
        g.fillRect(bx, by, 26, bh);
      }
      g.fillStyle = '#93c5fd';
      g.font = 'bold 20px "IBM Plex Mono", monospace';
      g.textAlign = 'left';
      g.fillText('VVA · RPM ×1000', 70, 66);

      // Flashing white/amber shift light at high RPM
      const shiftOn = Boolean(cc.hasShiftLight && rpm > activeSpec.redlineRpm * 0.89 && blinkOn);
      g.fillStyle = shiftOn ? '#fef08a' : '#1e293b';
      g.beginPath();
      g.arc(920, 62, 16, 0, Math.PI * 2);
      g.fill();

      // Giant digital speed
      g.textAlign = 'center';
      g.fillStyle = '#f0f9ff';
      g.font = 'bold 178px "Barlow Condensed", sans-serif';
      g.fillText(String(Math.round(Math.max(0, speedKmh))).padStart(3, '0'), 420, 310);
      g.fillStyle = '#7dd3fc';
      g.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
      g.fillText('KM/H', 420, 405);

      // Gear indicator box
      g.fillStyle = '#091f36';
      g.strokeStyle = '#38bdf8';
      g.lineWidth = 4;
      g.fillRect(680, 198, 175, 196);
      g.strokeRect(680, 198, 175, 196);
      g.fillStyle = '#7dd3fc';
      g.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
      g.fillText('GEAR', 767, 224);
      g.fillStyle = gear === -1 ? '#38bdf8' : neutral ? '#22c55e' : '#f8fafc';
      g.font = 'bold 124px "IBM Plex Mono", monospace';
      g.fillText(gear === -1 ? 'R' : neutral ? 'N' : String(gear), 767, 325);

      // Left vertical digital fuel bars
      const fBars = 6;
      const fLit = Math.ceil(fuelPct * fBars);
      g.fillStyle = fuelPct < 0.2 ? '#f59e0b' : '#7dd3fc';
      g.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
      g.fillText('FUEL', 125, 212);
      for (let i = 0; i < fBars; i++) {
        const y = 374 - i * 26;
        g.fillStyle = i < fLit ? (i === 0 && fuelPct < 0.2 ? '#ef4444' : '#38bdf8') : '#102840';
        g.fillRect(88, y, 74, 18);
      }

      // Bottom bar: ODO + lamps
      g.fillStyle = '#93c5fd';
      g.font = 'bold 32px "IBM Plex Mono", monospace';
      g.fillText(`ODO ${odoStr} KM`, 420, 466);
      g.fillStyle = turnSignal === -1 && blinkOn ? '#ffaa11' : '#1e293b';
      g.fillText('◀', 200, 466);
      g.fillStyle = turnSignal === 1 && blinkOn ? '#ffaa11' : '#1e293b';
      g.fillText('▶', 660, 466);
      g.fillStyle = highBeam ? '#38bdf8' : '#1e293b';
      g.fillText('HI', 775, 466);
      g.fillStyle = '#7dd3fc';
      g.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
      g.fillText(cc.label, 895, 466);

      dialTex.needsUpdate = true;
      return;
    }

    // ---- CASE 2: SINGLE ROUND SPEEDOMETER (CD70 / CG150 / GD110S) ----
    if (activeSpec.clusterStyle === 'round_single') {
      drawAnalogGauge(g, 512, 268, 214, cc.maxSpeedDial, 20, 'km/h', theme);

      g.fillStyle = theme.text;
      g.font = 'bold 26px Georgia, serif';
      g.textAlign = 'center';
      g.fillText(activeSpec.brand.toUpperCase(), 512, 146);

      // Odometer window
      g.fillStyle = '#07080a';
      g.fillRect(426, 392, 172, 44);
      g.strokeStyle = theme.rim;
      g.lineWidth = 3;
      g.strokeRect(426, 392, 172, 44);
      g.fillStyle = '#f8fafc';
      g.font = 'bold 30px "IBM Plex Mono", monospace';
      g.fillText(odoStr, 512, 416);

      // Small inset fuel bar ONLY if bike has a fuel gauge (CG150 / GD110S have it; CD70 does NOT!)
      if (cc.hasFuelGauge) {
        g.fillStyle = theme.lcdBg;
        g.fillRect(442, 314, 140, 28);
        g.strokeStyle = theme.rim;
        g.lineWidth = 2;
        g.strokeRect(442, 314, 140, 28);
        const segs = 6;
        const lit = Math.ceil(fuelPct * segs);
        for (let i = 0; i < segs; i++) {
          g.fillStyle = i < lit ? (i === 0 && fuelPct < 0.2 ? '#ef4444' : '#f59e0b') : '#292929';
          g.fillRect(452 + i * 20, 320, 16, 16);
        }
        g.fillStyle = theme.text;
        g.font = 'bold 14px sans-serif';
        g.fillText('E', 432, 329);
        g.fillText('F', 592, 329);
      }

      // Small gear indicator ONLY if bike has one (CG150 / GD110S)
      if (cc.hasGearIndicator) {
        g.fillStyle = '#0c1015';
        g.fillRect(486, 176, 52, 50);
        g.strokeStyle = theme.rim;
        g.lineWidth = 2;
        g.strokeRect(486, 176, 52, 50);
        g.fillStyle = gear === -1 ? '#38bdf8' : neutral ? '#22c55e' : '#f59e0b';
        g.font = 'bold 34px "IBM Plex Mono", monospace';
        g.fillText(gear === -1 ? 'R' : neutral ? 'N' : String(gear), 512, 203);
      } else {
        // Pure neutral jewel lamp (classic CD70!)
        g.fillStyle = neutral ? '#22c55e' : '#183321';
        g.beginPath();
        g.arc(512, 198, 17, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = neutral ? '#ffffff' : '#3d6e4c';
        g.font = 'bold 19px sans-serif';
        g.fillText('N', 512, 199);
      }

      // Turn + HI beam lamps flanking center
      g.fillStyle = turnSignal === -1 && blinkOn ? '#ffaa11' : '#3b2e16';
      g.font = 'bold 28px sans-serif';
      g.fillText('◀', 428, 198);
      g.fillStyle = turnSignal === 1 && blinkOn ? '#ffaa11' : '#3b2e16';
      g.fillText('▶', 596, 198);
      g.fillStyle = highBeam ? '#38bdf8' : '#162838';
      g.beginPath();
      g.arc(512, 260, 15, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = highBeam ? '#ffffff' : '#40607a';
      g.font = 'bold 14px sans-serif';
      g.fillText('HI', 512, 261);

      dialTex.needsUpdate = true;
      return;
    }

    // ---- CASE 2B: ICONIC CG125 DUSTY SLATE-BLUE DUAL TRAPEZOID COCKPIT (Photo #5 exact match!) ----
    if (cc.dialTheme === 'honda_classic' && activeSpec.clusterStyle === 'twin_rect') {
      // Recessed bay gradient backdrops
      const drawTrapezoidBay = (isRight: boolean) => {
        g.save();
        g.beginPath();
        if (!isRight) {
          g.moveTo(22, 46);
          g.lineTo(352, 46);
          g.lineTo(476, 260);
          g.lineTo(476, 514);
          g.lineTo(36, 514);
        } else {
          g.moveTo(1002, 46);
          g.lineTo(672, 46);
          g.lineTo(548, 260);
          g.lineTo(548, 514);
          g.lineTo(988, 514);
        }
        g.closePath();
        const cx = isRight ? 772 : 252;
        const grad = g.createRadialGradient(cx, 250, 26, cx, 290, 255);
        grad.addColorStop(0, '#7294b8');
        grad.addColorStop(0.55, '#526c88');
        grad.addColorStop(1, '#364454');
        g.fillStyle = grad;
        g.fill();
        g.strokeStyle = 'rgba(220,234,248,0.28)';
        g.lineWidth = 4;
        g.stroke();
        g.restore();
      };
      drawTrapezoidBay(false);
      drawTrapezoidBay(true);

      // Helper for CG125 open-arc radial scales with crisp pale ticks
      const drawCgArcScale = (cx: number, cy: number, r: number, maxVal: number, majorStep: number, label: string, redFrom?: number) => {
        g.strokeStyle = 'rgba(235,244,252,0.88)';
        g.lineWidth = 6;
        g.beginPath();
        g.arc(cx, cy, r, -Math.PI / 2 - 2.15, -Math.PI / 2 + 2.15);
        g.stroke();
        if (redFrom !== undefined) {
          g.strokeStyle = '#ef4444';
          g.lineWidth = 9;
          g.beginPath();
          g.arc(cx, cy, r - 6, -Math.PI / 2 - 2.15 + (redFrom / maxVal) * 4.3, -Math.PI / 2 + 2.15);
          g.stroke();
        }
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const subStep = majorStep / 2;
        for (let v = 0; v <= maxVal + 0.001; v += subStep) {
          const ang = -2.15 + (v / maxVal) * 4.3;
          const isMajor = Math.abs(Math.round(v / majorStep) * majorStep - v) < 0.01;
          const rIn = isMajor ? r - 30 : r - 18;
          g.strokeStyle = redFrom !== undefined && v >= redFrom ? '#f87171' : '#f0f7ff';
          g.lineWidth = isMajor ? 5 : 2.5;
          g.beginPath();
          g.moveTo(cx + Math.sin(ang) * rIn, cy - Math.cos(ang) * rIn);
          g.lineTo(cx + Math.sin(ang) * r, cy - Math.cos(ang) * r);
          g.stroke();
          if (isMajor) {
            g.fillStyle = redFrom !== undefined && v >= redFrom ? '#fecaca' : '#f5f9fd';
            g.font = 'italic bold 30px "Barlow Condensed", sans-serif';
            g.fillText(String(Math.round(v)), cx + Math.sin(ang) * (r - 52), cy - Math.cos(ang) * (r - 52));
          }
        }
        g.fillStyle = '#e8f1fa';
        g.font = 'italic bold 22px "Plus Jakarta Sans", sans-serif';
        g.fillText(label, cx, cy + 78);
      };

      // Left speedo center matches needleL (-0.072 / 0.278 -> ~247, -0.003 -> ~293)
      drawCgArcScale(247, 293, 174, cc.maxSpeedDial, 20, 'km/h');
      // Right tach center matches needleR (+0.072 -> ~777)
      if (cc.hasTach) {
        drawCgArcScale(777, 293, 174, cc.maxRpmDialK, 1, '×1000 r/min', cc.redlineRpmK);
      } else {
        drawFuelArc(g, 777, 293, 140, fuelPct, theme);
      }

      // Authentic drum roller odometer with dark cells (10168 style)
      const odoX = 166;
      const odoY = 198;
      g.fillStyle = '#1d2229';
      g.fillRect(odoX, odoY, 162, 36);
      g.strokeStyle = 'rgba(20,24,30,0.8)';
      g.lineWidth = 3;
      g.strokeRect(odoX, odoY, 162, 36);
      for (let d = 0; d < 5; d++) {
        const dx = odoX + d * 32.4;
        g.fillStyle = d === 4 ? '#374151' : '#181c22';
        g.fillRect(dx + 1, odoY + 2, 30, 32);
        g.fillStyle = d === 4 ? '#e5e7eb' : '#f8fafc';
        g.font = 'bold 26px "IBM Plex Mono", monospace';
        g.textAlign = 'center';
        g.fillText(odoStr[d] ?? '0', dx + 16, odoY + 20);
      }

      // Subtle red-orange CG125 badge & oil lamp below speedo arc
      g.fillStyle = '#d45a46';
      g.font = 'italic bold 25px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'left';
      g.fillText(cc.label, 84, 434);
      g.fillStyle = '#d8e3ee';
      g.font = 'bold 18px "Plus Jakarta Sans", sans-serif';
      g.fillText('OIL', 88, 474);

      // Turn arrows (bottom corners of central divider matching Photo #5!)
      g.textAlign = 'center';
      g.font = 'bold 42px sans-serif';
      g.fillStyle = turnSignal === -1 && blinkOn ? '#ffb82e' : 'rgba(220,235,248,0.58)';
      g.fillText('◁', 418, 468);
      g.fillStyle = turnSignal === 1 && blinkOn ? '#ffb82e' : 'rgba(220,235,248,0.58)';
      g.fillText('▷', 606, 468);

      // High beam subtle pill bar
      g.fillStyle = highBeam ? '#38bdf8' : 'rgba(220,235,248,0.22)';
      g.fillRect(216, 462, 146, 16);
      if (cc.hasFuelGauge) {
        const segs = 5;
        const lit = Math.ceil(fuelPct * segs);
        for (let i = 0; i < segs; i++) {
          g.fillStyle = i < lit ? (fuelPct < 0.2 ? '#ef4444' : '#f59e0b') : 'rgba(255,255,255,0.16)';
          g.fillRect(664 + i * 26, 462, 20, 16);
        }
      } else {
        g.fillStyle = 'rgba(220,235,248,0.22)';
        g.fillRect(664, 462, 146, 16);
      }

      // Large crisp N neutral indicator on bottom-right of tach bay (Photo #5!)
      g.fillStyle = neutral ? '#4ade80' : 'rgba(235,244,252,0.86)';
      g.font = 'bold 52px "Plus Jakarta Sans", sans-serif';
      g.fillText('N', 908, 464);

      // Optional subtle gear box ONLY if this classic model has one
      if (cc.hasGearIndicator) {
        g.fillStyle = 'rgba(18,24,32,0.75)';
        g.fillRect(884, 358, 52, 52);
        g.strokeStyle = 'rgba(220,235,248,0.55)';
        g.lineWidth = 2;
        g.strokeRect(884, 358, 52, 52);
        g.fillStyle = neutral ? '#4ade80' : '#fbbf24';
        g.font = 'bold 34px "IBM Plex Mono", monospace';
        g.fillText(gear === -1 ? 'R' : neutral ? 'N' : String(gear), 910, 386);
      }

      dialTex.needsUpdate = true;
      return;
    }

    // ---- CASE 3: TWIN POD / RECT / SPORT (Left Speedo + Right Tach OR Fuel Gauge!) ----
    drawAnalogGauge(g, 252, 268, 186, cc.maxSpeedDial, 20, 'km/h', theme);

    if (cc.hasTach) {
      drawAnalogGauge(g, 772, 268, 186, cc.maxRpmDialK, 2, '×1000 r/min', theme, cc.redlineRpmK);
    } else if (cc.hasFuelGauge) {
      // Bikes like CD70 Dream & Pridor: Right dial IS the analog fuel gauge!
      drawFuelArc(g, 772, 268, 148, fuelPct, theme);
    }

    // Brand & model label at top center
    g.fillStyle = theme.text;
    g.font = 'bold 26px Georgia, serif';
    g.textAlign = 'center';
    g.fillText(activeSpec.brand.toUpperCase(), 512, 62);
    g.fillStyle = theme.accent;
    g.font = 'bold 18px "IBM Plex Mono", monospace';
    g.fillText(cc.label, 512, 92);

    // Odometer on left gauge
    g.fillStyle = '#07080a';
    g.fillRect(166, 392, 172, 44);
    g.strokeStyle = theme.rim;
    g.lineWidth = 3;
    g.strokeRect(166, 392, 172, 44);
    g.fillStyle = '#f8f9fb';
    g.font = 'bold 30px "IBM Plex Mono", monospace';
    g.fillText(odoStr, 252, 416);

    // Fuel bar indicator ONLY on bikes that have both tach + fuel gauge
    if (cc.hasTach && cc.hasFuelGauge) {
      const fx = 468;
      const fy = 408;
      g.fillStyle = theme.lcdBg;
      g.fillRect(fx, fy, 88, 28);
      g.strokeStyle = theme.rim;
      g.lineWidth = 2;
      g.strokeRect(fx, fy, 88, 28);
      const segs = 5;
      const lit = Math.ceil(fuelPct * segs);
      for (let i = 0; i < segs; i++) {
        g.fillStyle = i < lit ? (i === 0 && fuelPct < 0.2 ? '#ef4444' : '#f59e0b') : '#292929';
        g.fillRect(fx + 6 + i * 16, fy + 6, 12, 16);
      }
      g.fillStyle = fuelPct < 0.2 ? '#f59e0b' : theme.text;
      g.font = 'bold 15px "Plus Jakarta Sans", sans-serif';
      g.fillText('FUEL', 512, 396);
    }

    // Center Turn / High-Beam / Shift lamps
    g.fillStyle = turnSignal === -1 && blinkOn ? '#ffaa11' : '#332914';
    g.font = 'bold 32px sans-serif';
    g.fillText('◀', 488, 144);
    g.fillStyle = turnSignal === 1 && blinkOn ? '#ffaa11' : '#332914';
    g.fillText('▶', 536, 144);

    g.fillStyle = highBeam ? '#38bdf8' : '#162838';
    g.beginPath();
    g.arc(512, 198, 19, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = highBeam ? '#ffffff' : '#3b5870';
    g.font = 'bold 17px sans-serif';
    g.fillText('HI', 512, 199);

    if (cc.hasShiftLight && rpm > activeSpec.redlineRpm * 0.89 && blinkOn) {
      g.fillStyle = '#fde047';
      g.beginPath();
      g.arc(512, 240, 12, 0, Math.PI * 2);
      g.fill();
    }

    // Gear Indicator (varies per bike: digit / LCD / vertical ladder / none!)
    if (cc.hasGearIndicator) {
      if (cc.gearStyle === 'vertical') {
        const gMax = activeSpec.gears;
        const topY = 248;
        const stepY = 24;
        for (let gi = 0; gi <= gMax; gi++) {
          const active = gi === 0 ? neutral : gear === gi;
          g.fillStyle = active ? (gi === 0 ? '#22c55e' : '#f59e0b') : '#1c2026';
          g.fillRect(496, topY + gi * stepY - 9, 32, 20);
          g.fillStyle = active ? '#000000' : '#64748b';
          g.font = 'bold 16px "IBM Plex Mono", monospace';
          g.fillText(gi === 0 ? 'N' : String(gi), 512, topY + gi * stepY + 2);
        }
      } else {
        g.fillStyle = cc.gearStyle === 'lcd' ? theme.lcdBg : '#101419';
        g.fillRect(482, 276, 60, 62);
        g.strokeStyle = cc.gearStyle === 'lcd' ? theme.accent : '#4b5563';
        g.lineWidth = 3;
        g.strokeRect(482, 276, 60, 62);
        g.fillStyle = gear === -1 ? '#38bdf8' : neutral ? '#22c55e' : '#f59e0b';
        g.font = 'bold 42px "IBM Plex Mono", monospace';
        g.fillText(gear === -1 ? 'R' : neutral ? 'N' : String(gear), 512, 309);
      }
    } else {
      // Classic Neutral lamp ONLY (CG125 Classic, GS150!)
      g.fillStyle = neutral ? '#22c55e' : '#183321';
      g.beginPath();
      g.arc(512, 302, 23, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = theme.rim;
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = neutral ? '#ffffff' : '#3d6e4c';
      g.font = 'bold 26px sans-serif';
      g.fillText('N', 512, 304);
    }

    dialTex.needsUpdate = true;
  }

  // ---- 14. Handlebars, Sculpted Cast-Alu Triple Clamp, Switches, Levers & 4 Mirror Styles ----
  // Layer 7: Smooth rounded cast-aluminum top triple clamp bridge matching Photo #5
  const clampShape = new THREE.Shape();
  clampShape.moveTo(-0.095, -0.022);
  clampShape.quadraticCurveTo(-0.120, -0.015, -0.118, 0.014);
  clampShape.quadraticCurveTo(-0.112, 0.036, -0.082, 0.036);
  clampShape.quadraticCurveTo(-0.045, 0.038, 0.0, 0.044);
  clampShape.quadraticCurveTo(0.045, 0.038, 0.082, 0.036);
  clampShape.quadraticCurveTo(0.112, 0.036, 0.118, 0.014);
  clampShape.quadraticCurveTo(0.120, -0.015, 0.095, -0.022);
  clampShape.quadraticCurveTo(0.055, -0.034, 0.0, -0.036);
  clampShape.quadraticCurveTo(-0.055, -0.034, -0.095, -0.022);
  const clampGeo = new THREE.ExtrudeGeometry(clampShape, {
    depth: 0.020,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 3,
    curveSegments: 14,
  });
  clampGeo.rotateX(Math.PI / 2);
  clampGeo.translate(0, 0.916, 0.046);
  addMesh(steerGroup, clampGeo, aluMat);

  // Domed steering stem nut + washer
  addCyl(steerGroup, 0.024, 0.025, 0.006, chromeMat, 0, 0.922, 0.046, 'y', 20);
  addCyl(steerGroup, 0.019, 0.021, 0.014, aluMat, 0, 0.929, 0.046, 'y', 20);
  // Twin machined fork leg top caps
  for (const s of [-0.095, 0.095]) {
    addCyl(steerGroup, 0.020, 0.022, 0.010, chromeMat, s, 0.922, 0.044, 'y', 18);
    addCyl(steerGroup, 0.016, 0.016, 0.006, aluMat, s, 0.928, 0.044, 'y', 16);
  }
  // Sculpted bolted handlebar riser clamps (matching Photo #5)
  for (const s of [-0.052, 0.052]) {
    addCyl(steerGroup, 0.0155, 0.017, 0.036, aluMat, s, 0.924, 0.048, 'y', 14);
    addMesh(steerGroup, new THREE.BoxGeometry(0.018, 0.032, 0.042), aluMat, s, 0.926, 0.048);
    addCyl(steerGroup, 0.0042, 0.0042, 0.008, chromeMat, s, 0.943, 0.035, 'y', 8);
    addCyl(steerGroup, 0.0042, 0.0042, 0.008, chromeMat, s, 0.943, 0.061, 'y', 8);
  }

  const barGroup = new THREE.Group();
  steerGroup.add(barGroup);
  const mirrorsGroup = new THREE.Group();
  barGroup.add(mirrorsGroup);

  const clutchLeverPivot = new THREE.Group();
  const frontBrakePivot = new THREE.Group();
  const throttleGripPivot = new THREE.Group();

  const swLMat = new THREE.MeshStandardMaterial({ map: tex.switchLeftTex, roughness: 0.45, metalness: 0.1 });
  const startBtnMat = new THREE.MeshStandardMaterial({ color: 0xe11d24, emissive: new THREE.Color(0x550808), emissiveIntensity: 0.4 });
  const mirGlassMat = new THREE.MeshPhysicalMaterial({ color: 0xbdd2e8, metalness: 0.96, roughness: 0.03 });

  const disposeGroupGeos = (parent: THREE.Object3D): void => {
    parent.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
  };

  let barParts: THREE.Object3D[] = [];
  let curBarRise = 0;
  let curBarSweep = 0;
  let curBarWidthHalf = activeSpec.barWidthHalf;

  function rebuildHandlebars(cfg: BikeConfig, spec: BikeModelSpec): void {
    barParts.forEach((o) => {
      disposeGroupGeos(o);
      barGroup.remove(o);
    });
    barParts = [];
    clutchLeverPivot.clear();
    frontBrakePivot.clear();
    throttleGripPivot.clear();
    disposeGroupGeos(mirrorsGroup);
    mirrorsGroup.clear();

    const styleRise = cfg.handlebars === 'tall' ? 0.08 : cfg.handlebars === 'clubman' ? -0.045 : cfg.handlebars === 'drag' ? -0.025 : 0;
    const rise = styleRise + spec.barRiseBase;
    const sweep = cfg.handlebars === 'clubman' ? 0.038 : cfg.handlebars === 'drag' ? -0.04 : 0;
    const wh = spec.barWidthHalf + (cfg.handlebars === 'drag' ? 0.035 : cfg.handlebars === 'clubman' ? -0.03 : 0);

    curBarRise = rise;
    curBarSweep = sweep;
    curBarWidthHalf = wh;

    const barTube = addTube(
      barGroup,
      [
        [-wh - 0.01, 0.985 + rise, 0.145 + sweep],
        [-wh * 0.64, 0.975 + rise * 0.75, 0.105 + sweep * 0.5],
        [-0.09, 0.922, 0.048],
        [0, 0.916, 0.044],
        [0.09, 0.922, 0.048],
        [wh * 0.64, 0.975 + rise * 0.75, 0.105 + sweep * 0.5],
        [wh + 0.01, 0.985 + rise, 0.145 + sweep],
      ],
      0.0132,
      chromeMat,
      32,
      12
    );
    barParts.push(barTube);

    // Iconic chrome handlebar crossbar brace (clearly visible on user CG125 reference photos)
    const isClassicBraceBar =
      (spec.id === 'cg125' ||
        spec.id === 'cg125s' ||
        spec.id === 'cd70' ||
        spec.id === 'cd70_dream' ||
        spec.id === 'pridor') &&
      (cfg.handlebars === 'stock' || cfg.handlebars === 'tall');
    if (isClassicBraceBar) {
      const braceX = wh * 0.56;
      const braceY = 0.968 + rise * 0.72;
      const braceZ = 0.098 + sweep * 0.44;
      const brace = addCyl(barGroup, 0.0068, 0.0068, braceX * 2, chromeMat, 0, braceY, braceZ, 'x', 12);
      barParts.push(brace);
      for (const s of [-1, 1]) {
        const collar = addCyl(barGroup, 0.0165, 0.0165, 0.020, chromeMat, s * braceX, braceY, braceZ, 'x', 12);
        barParts.push(collar);
      }
    }

    // Helper for contoured multi-ring ribbed rubber grip + inner flange + chamfered bar-end cap
    const buildRibbedGrip = (parent: THREE.Object3D, x: number, y: number, z: number, side: number) => {
      const gg = new THREE.Group();
      gg.position.set(x, y, z);
      parent.add(gg);
      addCyl(gg, 0.0205, 0.0205, 0.124, gripMat, 0, 0, 0, 'x', 18);
      for (let ri = -3; ri <= 3; ri++) {
        addCyl(gg, 0.0222, 0.0222, 0.008, gripMat, ri * 0.015, 0, 0, 'x', 16);
      }
      // Inner flange collar & chamfered aluminum bar-end cap
      addCyl(gg, 0.029, 0.027, 0.011, gripMat, -side * 0.062, 0, 0, 'x', 18);
      addCyl(gg, 0.019, 0.022, 0.016, chromeMat, side * 0.068, 0, 0, 'x', 16);
      return gg;
    };

    // Helper for chamfered extruded switchgear housing pod
    const makeSwitchPodGeo = (w: number, h: number, d: number) => {
      const s = new THREE.Shape();
      const hw = h * 0.5;
      const hd = d * 0.5;
      const r = 0.009;
      s.moveTo(-hd + r, -hw);
      s.lineTo(hd - r, -hw);
      s.quadraticCurveTo(hd, -hw, hd, -hw + r);
      s.lineTo(hd, hw - r);
      s.quadraticCurveTo(hd, hw, hd - r, hw);
      s.lineTo(-hd + r, hw);
      s.quadraticCurveTo(-hd, hw, -hd, hw - r);
      s.lineTo(-hd, -hw + r);
      s.quadraticCurveTo(-hd, -hw, -hd + r, -hw);
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: w,
        bevelEnabled: true,
        bevelSize: 0.004,
        bevelThickness: 0.005,
        bevelSegments: 2,
      });
      geo.center();
      geo.rotateY(Math.PI / 2);
      return geo;
    };

    const leftGrip = buildRibbedGrip(barGroup, -wh, 0.985 + rise, 0.145 + sweep, -1);
    barParts.push(leftGrip);

    // Sculpted Left Switchgear Pod (hi/lo beam, turn slider, horn button)
    const swL = addMesh(barGroup, makeSwitchPodGeo(0.044, 0.052, 0.052), swLMat, -(wh - 0.088), 0.984 + rise, 0.136 + sweep);
    barParts.push(swL);
    barParts.push(addMesh(barGroup, new THREE.BoxGeometry(0.015, 0.011, 0.016), darkFrameMat, -(wh - 0.088), 1.012 + rise, 0.130 + sweep)); // hi/lo rocker
    barParts.push(addMesh(barGroup, new THREE.BoxGeometry(0.014, 0.012, 0.012), rubberMat, -(wh - 0.088), 0.986 + rise, 0.165 + sweep)); // turn slider
    barParts.push(addCyl(barGroup, 0.0075, 0.0075, 0.012, chromeMat, -(wh - 0.088), 0.968 + rise, 0.164 + sweep, 'z', 10)); // horn button

    throttleGripPivot.position.set(wh, 0.985 + rise, 0.145 + sweep);
    barGroup.add(throttleGripPivot);
    buildRibbedGrip(throttleGripPivot, 0, 0, 0, 1);
    barParts.push(throttleGripPivot);

    // Sculpted Right Switchgear Pod + kill rocker + starter button + brake master cylinder
    const swR = addMesh(barGroup, makeSwitchPodGeo(0.040, 0.050, 0.050), darkFrameMat, wh - 0.088, 0.984 + rise, 0.136 + sweep);
    barParts.push(swR);
    barParts.push(addMesh(barGroup, new THREE.BoxGeometry(0.014, 0.010, 0.018), startBtnMat, wh - 0.088, 1.011 + rise, 0.132 + sweep)); // red kill rocker
    const startBtn = addCyl(barGroup, 0.0085, 0.0085, 0.014, startBtnMat, wh - 0.088, 0.968 + rise, 0.164 + sweep, 'z', 10);
    startBtn.visible = spec.hasSelfStart;
    barParts.push(startBtn);

    // Machined front brake master cylinder reservoir & fluid sight glass
    barParts.push(addMesh(barGroup, new THREE.BoxGeometry(0.036, 0.034, 0.046), aluMat, wh - 0.136, 1.008 + rise, 0.118 + sweep));
    barParts.push(addMesh(barGroup, new THREE.BoxGeometry(0.038, 0.007, 0.048), darkFrameMat, wh - 0.136, 1.028 + rise, 0.118 + sweep));
    barParts.push(addCyl(barGroup, 0.006, 0.006, 0.006, mirGlassMat, wh - 0.136, 1.006 + rise, 0.141 + sweep, 'z', 10));

    clutchLeverPivot.position.set(-(wh - 0.095), 0.978 + rise, 0.105 + sweep);
    barGroup.add(clutchLeverPivot);
    addTube(clutchLeverPivot, [[0, 0, 0], [-0.05, -0.004, -0.045], [-0.145, -0.008, -0.032]], 0.0072, darkFrameMat, 10, 8);
    addMesh(clutchLeverPivot, new THREE.SphereGeometry(0.011, 8, 8), darkFrameMat, -0.145, -0.008, -0.032);
    barParts.push(clutchLeverPivot);

    frontBrakePivot.position.set(wh - 0.095, 0.978 + rise, 0.105 + sweep);
    barGroup.add(frontBrakePivot);
    addTube(frontBrakePivot, [[0, 0, 0], [0.05, -0.004, -0.045], [0.145, -0.008, -0.032]], 0.0072, darkFrameMat, 10, 8);
    addMesh(frontBrakePivot, new THREE.SphereGeometry(0.011, 8, 8), darkFrameMat, 0.145, -0.008, -0.032);
    barParts.push(frontBrakePivot);

    // Control cables
    for (const s of [-1, 1]) {
      barParts.push(
        addTube(
          barGroup,
          [
            [s * (wh - 0.095), 0.97 + rise, 0.10 + sweep],
            [s * 0.13, 0.92, -0.07],
            [s * 0.04, 0.75, -0.085],
          ],
          0.0055,
          rubberMat,
          12,
          6
        )
      );

      // Mirrors (4 distinct styles!)
      const mMat = cfg.mirrorStyle === 'black_sport' || cfg.mirrorStyle === 'bar_end' ? darkFrameMat : chromeMat;
      if (cfg.mirrorStyle === 'bar_end') {
        addCyl(mirrorsGroup, 0.008, 0.008, 0.05, mMat, s * (wh + 0.07), 0.99 + rise, 0.145 + sweep, 'x', 8);
        addCyl(mirrorsGroup, 0.044, 0.044, 0.012, mMat, s * (wh + 0.095), 1.04 + rise, 0.145 + sweep, 'z', 18);
        addMesh(mirrorsGroup, new THREE.CircleGeometry(0.038, 18), mirGlassMat, s * (wh + 0.095), 1.04 + rise, 0.153 + sweep, false);
      } else {
        addTube(
          mirrorsGroup,
          [
            [s * (wh - 0.125), 0.992 + rise, 0.085 + sweep],
            [s * (wh - 0.045), 1.125 + rise, 0.045 + sweep],
            [s * (wh + 0.005), 1.175 + rise, 0.055 + sweep],
          ],
          0.0068,
          mMat,
          12,
          8
        );
        const isRound = cfg.mirrorStyle === 'chrome_round';
        const isSport = cfg.mirrorStyle === 'black_sport';
        const h = addCyl(mirrorsGroup, isRound ? 0.048 : 0.052, isRound ? 0.048 : 0.052, 0.015, mMat, s * (wh + 0.025), 1.182 + rise, 0.055 + sweep, 'z', 18);
        if (!isRound) h.scale.x = isSport ? 1.45 : 1.32;
        if (isSport) h.scale.y = 0.72;
        const gl = addMesh(mirrorsGroup, new THREE.CircleGeometry(isRound ? 0.042 : 0.046, 18), mirGlassMat, s * (wh + 0.025), 1.182 + rise, 0.064 + sweep, false);
        if (!isRound) gl.scale.x = isSport ? 1.4 : 1.28;
        if (isSport) gl.scale.y = 0.70;
      }
    }
  }

  // ---- 15. Articulated Rider with Exact Hand-to-Grip & Foot-to-Peg IK ----
  const shirtMat = new THREE.MeshStandardMaterial({
    color: initialCfg.jacketColor || '#202b38',
    roughness: 0.9,
    metalness: 0.03,
    bumpMap: tex.fabricBump,
    bumpScale: 0.008,
  });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.8 });
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x1f2630, roughness: 0.94, metalness: 0.02 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.65, metalness: 0.08 });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(PAINT_HEX[initialCfg.paint]),
    metalness: 0.35,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({ color: 0x11151d, metalness: 0.8, roughness: 0.08 });

  const makeSeg = (r: number, m: THREE.Material) => addMesh(riderGroup, new THREE.CylinderGeometry(r * 0.80, r, 1, 14), m);
  const jointGeo = new THREE.SphereGeometry(1, 12, 10);

  // Two-segment articulated spine (pelvis -> mid-spine arch -> chest) + neck
  const pelvisCap = addMesh(riderGroup, jointGeo, jeansMat);
  pelvisCap.scale.set(0.145, 0.105, 0.115);
  const midSpineCap = addMesh(riderGroup, jointGeo, shirtMat);
  midSpineCap.scale.set(0.132, 0.095, 0.108);
  const chestCap = addMesh(riderGroup, jointGeo, shirtMat);
  chestCap.scale.set(0.165, 0.092, 0.108);
  const torsoLower = makeSeg(0.132, shirtMat);
  const torsoUpper = makeSeg(0.148, shirtMat);
  const neckSeg = addMesh(riderGroup, new THREE.CylinderGeometry(0.052, 0.062, 1, 10), cuffMat);

  // Articulated realistic rider hands with 5 separate jointed fingers (thumb + index, middle, ring, pinky)
  const leftFingerPivots: THREE.Group[] = [];
  const rightFingerPivots: THREE.Group[] = [];
  const fingerJointGeo = new THREE.SphereGeometry(1, 8, 8);
  const nailMat = new THREE.MeshStandardMaterial({ color: 0xe6cbb4, roughness: 0.42, metalness: 0.04 });

  const arms = [0, 1].map((sideIdx) => {
    const isLeft = sideIdx === 0;
    const innerDir = isLeft ? 1 : -1; // toward centerline (clutch/brake levers)
    const hand = new THREE.Group();
    barGroup.add(hand);

    // Wrist cuff & sculpted rounded palm pad over top-rear of grip
    addMesh(hand, new THREE.CylinderGeometry(0.030, 0.035, 0.042, 12), cuffMat, 0, -0.001, 0.062).rotation.x = Math.PI / 2;
    const wristCollar = addMesh(hand, new THREE.CylinderGeometry(0.026, 0.029, 0.032, 12), gloveMat, 0, 0.004, 0.038);
    wristCollar.scale.set(1.25, 0.68, 1.0);
    wristCollar.rotation.x = Math.PI / 2;

    // Contoured palm back + slight arch so grip wraps naturally inside
    const palm = addMesh(hand, new THREE.BoxGeometry(0.080, 0.025, 0.058), gloveMat, 0, 0.015, 0.012);
    palm.rotation.x = 0.24;
    const palmPad = addMesh(hand, fingerJointGeo, gloveMat, 0, 0.014, 0.012);
    palmPad.scale.set(0.043, 0.017, 0.031);

    // Knuckle ridge (4 distinct anatomical MCP mounds)
    const fingerSpecs = [
      { xOff: innerDir * 0.029, r: 0.0076, len1: 0.033, len2: 0.025, len3: 0.018 }, // Index
      { xOff: innerDir * 0.010, r: 0.0080, len1: 0.036, len2: 0.027, len3: 0.019 }, // Middle
      { xOff: -innerDir * 0.010, r: 0.0074, len1: 0.033, len2: 0.025, len3: 0.018 }, // Ring
      { xOff: -innerDir * 0.028, r: 0.0064, len1: 0.027, len2: 0.020, len3: 0.015 }, // Pinky
    ];
    const targetList = isLeft ? leftFingerPivots : rightFingerPivots;

    fingerSpecs.forEach((fs) => {
      // Base pivot right at the MCP knuckle wrapping over the front of the handlebar grip
      const basePivot = new THREE.Group();
      basePivot.position.set(fs.xOff, 0.016, -0.014);
      hand.add(basePivot);

      const mcp = addMesh(basePivot, fingerJointGeo, gloveMat);
      mcp.scale.setScalar(fs.r * 1.15);

      // Proximal phalanx extending forward-down
      const p1 = addMesh(basePivot, new THREE.CylinderGeometry(fs.r * 0.90, fs.r * 1.0, fs.len1, 8), gloveMat);
      p1.rotation.x = Math.PI / 2 + 0.34;
      p1.position.set(0, -fs.len1 * 0.16, -fs.len1 * 0.48);

      // PIP middle joint + middle phalanx curling downward in front of grip
      const midPivot = new THREE.Group();
      midPivot.position.set(0, -fs.len1 * 0.33, -fs.len1 * 0.92);
      midPivot.rotation.x = 1.05;
      basePivot.add(midPivot);

      const pip = addMesh(midPivot, fingerJointGeo, gloveMat);
      pip.scale.setScalar(fs.r * 0.95);
      const p2 = addMesh(midPivot, new THREE.CylinderGeometry(fs.r * 0.80, fs.r * 0.90, fs.len2, 8), gloveMat);
      p2.rotation.x = Math.PI / 2;
      p2.position.set(0, 0, -fs.len2 * 0.5);

      // DIP joint + distal fingertip curling gently under the grip
      const tipPivot = new THREE.Group();
      tipPivot.position.set(0, 0, -fs.len2);
      tipPivot.rotation.x = 0.85;
      midPivot.add(tipPivot);

      const dip = addMesh(tipPivot, fingerJointGeo, gloveMat);
      dip.scale.setScalar(fs.r * 0.82);
      const p3 = addMesh(tipPivot, new THREE.CylinderGeometry(fs.r * 0.66, fs.r * 0.80, fs.len3, 8), gloveMat);
      p3.rotation.x = Math.PI / 2;
      p3.position.set(0, 0, -fs.len3 * 0.48);
      const tip = addMesh(tipPivot, fingerJointGeo, gloveMat, 0, 0, -fs.len3 * 0.95);
      tip.scale.setScalar(fs.r * 0.68);
      // Subtle nail detail visible only when bare-handed (non-gloved)
      const nail = addMesh(tipPivot, new THREE.BoxGeometry(fs.r * 0.85, fs.r * 0.25, fs.len3 * 0.42), nailMat, 0, fs.r * 0.65, -fs.len3 * 0.72, false);
      nail.name = 'fingerNail';

      targetList.push(basePivot);
    });

    // Opposable 2-segment thumb tucked under the inner flank of the grip
    const thumbBase = new THREE.Group();
    thumbBase.position.set(innerDir * 0.041, 0.008, 0.018);
    thumbBase.rotation.set(0.32, innerDir * 0.55, -innerDir * 0.55);
    hand.add(thumbBase);
    const tMcp = addMesh(thumbBase, fingerJointGeo, gloveMat);
    tMcp.scale.setScalar(0.011);
    const t1 = addMesh(thumbBase, new THREE.CylinderGeometry(0.0088, 0.010, 0.032, 8), gloveMat);
    t1.rotation.x = Math.PI / 2;
    t1.position.set(0, 0, -0.016);

    const thumbTip = new THREE.Group();
    thumbTip.position.set(0, 0, -0.031);
    thumbTip.rotation.set(0.55, -innerDir * 0.35, 0);
    thumbBase.add(thumbTip);
    const tIp = addMesh(thumbTip, fingerJointGeo, gloveMat);
    tIp.scale.setScalar(0.0086);
    const t2 = addMesh(thumbTip, new THREE.CylinderGeometry(0.0072, 0.0086, 0.025, 8), gloveMat);
    t2.rotation.x = Math.PI / 2;
    t2.position.set(0, 0, -0.012);
    const tEnd = addMesh(thumbTip, fingerJointGeo, gloveMat, 0, 0, -0.025);
    tEnd.scale.setScalar(0.0072);

    const shoulderJoint = addMesh(riderGroup, jointGeo, shirtMat);
    shoulderJoint.scale.setScalar(0.062);
    const elbowJoint = addMesh(riderGroup, jointGeo, cuffMat);
    elbowJoint.scale.setScalar(0.045);
    return {
      upper: makeSeg(0.052, shirtMat),
      fore: makeSeg(0.040, shirtMat),
      shoulderJoint,
      elbowJoint,
      hand,
    };
  });
  const legs = [0, 1].map(() => {
    const hipJoint = addMesh(riderGroup, jointGeo, jeansMat);
    hipJoint.scale.setScalar(0.082);
    const kneeJoint = addMesh(riderGroup, jointGeo, jeansMat);
    kneeJoint.scale.setScalar(0.064);
    return {
      thigh: makeSeg(0.078, jeansMat),
      shin: makeSeg(0.058, jeansMat),
      hipJoint,
      kneeJoint,
      boot: addMesh(riderGroup, new THREE.BoxGeometry(0.105, 0.078, 0.22), darkFrameMat),
    };
  });

  riderGroup.add(headGroup);
  addMesh(headGroup, new THREE.SphereGeometry(0.138, 20, 16), helmetMat);
  addMesh(headGroup, new THREE.BoxGeometry(0.195, 0.068, 0.055), visorMat, 0, 0.01, -0.118, false);

  // Constant bone lengths for crisp 2-bone IK (zero rubber-arm stretching)
  const UPPER_ARM_LEN = 0.33;
  const FORE_ARM_LEN = 0.31;
  const THIGH_LEN = 0.43;
  const SHIN_LEN = 0.41;

  // Rider kinematic state & second-order springs (zero allocations per frame)
  const curHip = V(0, 0.90, 0.30);
  const curMidSpine = V(0, 1.12, 0.22);
  const curChest = V(0, 1.32, 0.12);
  const curHead = V(0, 1.56, 0.04);
  const curFeet: [THREE.Vector3, THREE.Vector3] = [V(-0.215, 0.31, 0.04), V(0.215, 0.31, 0.04)];
  const _targetHip = V();
  const _targetChest = V();
  const _targetHead = V();
  const _targetFL = V();
  const _targetFR = V();
  let curRearsetOffset = 0;
  let curSeatHeightOff = 0;
  let tuckFactor = 0;
  let elbowFlare = 0;

  const hipYSpring: Spring1D = { pos: 0, vel: 0 };
  const torsoPitchSpring: Spring1D = { pos: 0, vel: 0 }; // + = lean forward toward tank
  const torsoRollSpring: Spring1D = { pos: 0, vel: 0 }; // + = left shoulder drop
  const shoulderDropSpring: Spring1D = { pos: 0, vel: 0 }; // + = dip under compression
  const headPitchSpring: Spring1D = { pos: 0, vel: 0 };

  function resetRiderSprings(): void {
    hipYSpring.pos = 0; hipYSpring.vel = 0;
    torsoPitchSpring.pos = 0; torsoPitchSpring.vel = 0;
    torsoRollSpring.pos = 0; torsoRollSpring.vel = 0;
    shoulderDropSpring.pos = 0; shoulderDropSpring.vel = 0;
    headPitchSpring.pos = 0; headPitchSpring.vel = 0;
    tuckFactor = 0;
    elbowFlare = 0;
  }

  function getTuckFactor(): number {
    return tuckFactor;
  }

  function updateForksAndShocks(frontWheelY: number, rearWheelY: number): void {
    forkMeshes.forEach(({ upper, lower, side }) => {
      _tmpA.set(side, frontWheelY, -0.16);
      _tmpB.set(side, 0.64, -0.062);
      orientLimb(upper, _tmpA, _tmpB);
      _tmpB.set(side, 0.49 + (frontWheelY - 0.31) * 0.5, -0.106);
      orientLimb(lower, _tmpA, _tmpB);
    });
    shocks.forEach(({ group, side }) => {
      _tmpA.set(side, rearWheelY, 0.63);
      _tmpB.set(side, 0.745, 0.49);
      _tmpD.subVectors(_tmpB, _tmpA);
      const len = _tmpD.length();
      group.position.copy(_tmpA).addScaledVector(_tmpD, 0.5);
      group.scale.set(1, len, 1);
      group.quaternion.setFromUnitVectors(_up, _tmpD.divideScalar(len));
    });
  }

  function updateRider(inp: RiderKinematicsInput): number {
    const dt = Math.min(0.05, Math.max(0.001, inp.dt));
    const lerpAlpha = 1 - Math.exp(-8.5 * dt);
    const { pose, supermanActive, firstPerson, shiftTap, rearBrake: brakeTap } = inp;
    const hm = Math.min(1.5, Math.max(0, inp.headMovement));

    // Only apply automatic speed tuck on natural riding poses (Seated / Feet Back)
    const canAutoTuck = inp.autoTuck && !supermanActive && (pose.id === 0 || pose.id === 1);
    const rawTuckTarget = canAutoTuck ? smoothstep(0.32, 0.90, inp.speedRatio) : 0;
    const tuckRate = rawTuckTarget > tuckFactor ? 2.6 : 3.4;
    tuckFactor += (rawTuckTarget - tuckFactor) * (1 - Math.exp(-tuckRate * dt));

    // ---- Second-order damped springs driven by suspension, G-force & corner lean ----
    // Positive frontSusVel / positive frontOff = front wheel pushed upward -> torso lags down relative to chassis
    const bumpImpulseF = THREE.MathUtils.clamp(inp.frontSusVel * 0.048 + inp.frontOff * 0.55, -0.085, 0.085);
    const bumpImpulseR = THREE.MathUtils.clamp(inp.rearSusVel * 0.045 + inp.rearOff * 0.50, -0.075, 0.075);
    const brakeSurge = THREE.MathUtils.clamp(-inp.accel * 0.011 + inp.frontBrake * 0.042 + inp.rearBrake * 0.018, -0.07, 0.095);
    const wheelieBrace = THREE.MathUtils.clamp(inp.wheelieAngle * 0.095, 0, 0.085);

    const hipTarget = THREE.MathUtils.clamp(-bumpImpulseR * 0.65 - Math.abs(inp.rearSusVel) * 0.008, -0.065, 0.055);
    const hipOff = stepSpring(hipYSpring, hipTarget, 150, 17, dt);

    const pitchTarget = THREE.MathUtils.clamp(brakeSurge - wheelieBrace * 0.45 + bumpImpulseF * 0.25, -0.09, 0.11);
    const pitchOff = stepSpring(torsoPitchSpring, pitchTarget, 95, 13.5, dt);

    // Subtle inside-shoulder drop when leaning into turns
    const rollTarget = THREE.MathUtils.clamp(inp.leanRoll * 0.26, -0.11, 0.11);
    const rollOff = stepSpring(torsoRollSpring, rollTarget, 110, 15, dt);

    // Shoulder/elbow vertical absorption on front fork compression hits
    const shTarget = THREE.MathUtils.clamp(bumpImpulseF * 0.72 + Math.max(0, brakeSurge) * 0.35, -0.055, 0.065);
    const shDrop = stepSpring(shoulderDropSpring, shTarget, 135, 16, dt);

    // Head stabilizes softly against chassis bumps & honors headMovement setting
    const headLagTarget = THREE.MathUtils.clamp((-bumpImpulseF * 0.45 + pitchOff * 0.32) * hm, -0.05, 0.05);
    const headLag = stepSpring(headPitchSpring, headLagTarget, 82, 12.5, dt);

    // Dynamic elbow flare on pothole compression & braking brace
    const targetFlare = THREE.MathUtils.clamp(
      Math.abs(inp.frontSusVel) * 0.032 + inp.frontBrake * 0.035 + Math.abs(inp.rearSusVel) * 0.015,
      0,
      0.085
    );
    elbowFlare += (targetFlare - elbowFlare) * (1 - Math.exp(-12 * dt));

    // ---- Per-bike clearance calculation (tank height, seat height, bar height) ----
    const seatDy = (activeSpec.seatHeight - 0.78) + curSeatHeightOff;
    const tankCrownY = 0.935 + (activeSpec.tankScale - 1) * 0.062;
    const tuckChestY = Math.max(tankCrownY + 0.115, 1.055 + seatDy * 0.35);
    const tuckChestZ = -0.065 + Math.min(0.05, Math.max(-0.04, curBarSweep * 0.45));
    const tuckHipY = Math.max(0.84, pose.hip[1] + seatDy - 0.038);
    const tuckHipZ = pose.hip[2] + (pose.id === 0 ? 0.145 : 0.06);

    // Base pose blended smoothly with speed-driven chest-on-tank aero tuck
    const baseHipY = THREE.MathUtils.lerp(pose.hip[1] + seatDy, tuckHipY, tuckFactor);
    const baseHipZ = THREE.MathUtils.lerp(pose.hip[2], tuckHipZ, tuckFactor);
    const baseChestY = THREE.MathUtils.lerp(pose.chest[1] + seatDy * 0.85, tuckChestY, tuckFactor);
    const baseChestZ = THREE.MathUtils.lerp(pose.chest[2], tuckChestZ, tuckFactor);

    _targetHip.set(
      pose.hip[0] - rollOff * 0.18,
      baseHipY + hipOff,
      baseHipZ + pitchOff * 0.18
    );
    _targetChest.set(
      pose.chest[0] - rollOff * 0.48,
      baseChestY + hipOff * 0.45 - shDrop * 0.88 - Math.abs(pitchOff) * 0.28,
      baseChestZ - pitchOff * 0.72
    );

    // Helmet tracks behind headlight/gauges when tucked, stays clear above tank
    const headDy = THREE.MathUtils.lerp(0.24, 0.155, tuckFactor);
    const headDz = THREE.MathUtils.lerp(-0.08, -0.155, tuckFactor);
    _targetHead.set(
      _targetChest.x - rollOff * 0.22,
      Math.max(tankCrownY + 0.22, _targetChest.y + headDy - headLag * 0.5),
      _targetChest.z + headDz - pitchOff * 0.25
    );

    curHip.lerp(_targetHip, lerpAlpha);
    curChest.lerp(_targetChest, lerpAlpha);
    curHead.lerp(_targetHead, lerpAlpha);

    // Curved two-segment spine (slightly arched upper back when tucked)
    curMidSpine.copy(curHip).lerp(curChest, 0.52);
    curMidSpine.y += 0.025 + tuckFactor * 0.055;
    curMidSpine.z += 0.015 + tuckFactor * 0.032;

    // Accurate foot-to-peg placement matching active motorcycle & rearsets
    const lockFeet = Boolean(pose.lockFeet) || pose.id === 0 || pose.id === 4;
    const pegY = activeSpec.footpegY + (curRearsetOffset > 0 ? 0.05 : 0);
    const pegZ = activeSpec.footpegZ + curRearsetOffset;
    if (lockFeet) {
      _targetFL.set(-0.215, pegY, pegZ);
      _targetFR.set(0.215, pegY, pegZ);
    } else {
      _targetFL.set(pose.footL[0], pose.footL[1], pose.footL[2]);
      _targetFR.set(pose.footR[0], pose.footR[1], pose.footR[2]);
    }
    curFeet[0].lerp(_targetFL, lerpAlpha);
    curFeet[1].lerp(_targetFR, lerpAlpha);

    // Position articulated spine & head
    pelvisCap.position.copy(curHip);
    midSpineCap.position.copy(curMidSpine);
    chestCap.position.copy(curChest);
    orientLimb(torsoLower, curHip, curMidSpine);
    orientLimb(torsoUpper, curMidSpine, curChest);
    orientLimb(neckSeg, curChest, curHead);

    headGroup.position.copy(curHead);
    // Rider looks into the corner apex and gently counters chassis pitch
    headGroup.rotation.set(
      THREE.MathUtils.clamp(tuckFactor * 0.16 - headLag * 1.4 - inp.wheelieAngle * 0.28, -0.35, 0.35),
      THREE.MathUtils.clamp(inp.steerAngle * 0.48 + inp.leanRoll * 0.18, -0.38, 0.38),
      -inp.leanRoll * 0.28
    );

    // Sync handlebar world transform before solving exact wrist targets
    root.updateMatrixWorld(true);

    const shWidth = THREE.MathUtils.lerp(0.195, 0.175, tuckFactor);
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1;

      // Exact grip anchor in barGroup -> transformed into bodyGroup space
      _ikHandLocal.set(s * curBarWidthHalf, 0.992 + curBarRise, 0.145 + curBarSweep);
      arms[i].hand.position.copy(_ikHandLocal);
      _ikHandWorld.copy(_ikHandLocal);
      barGroup.localToWorld(_ikHandWorld);
      bodyGroup.worldToLocal(_ikHandWorld);

      // Shoulder drops slightly more on inside turn + absorbs front suspension hits
      const insideDrop = s * inp.leanRoll < 0 ? Math.abs(inp.leanRoll) * 0.055 : 0;
      _ikShoulder.set(
        curChest.x + s * shWidth,
        curChest.y - 0.022 - insideDrop - shDrop * 0.25,
        curChest.z + (s * inp.leanRoll < 0 ? -0.022 : 0.01)
      );

      // Elbow pole vector: tucks tighter beside tank at speed, flares smoothly on bumps & braking
      _ikPole.set(
        s * (THREE.MathUtils.lerp(0.68, 0.44, tuckFactor) + elbowFlare * 3.8),
        THREE.MathUtils.lerp(-0.56, -0.68, tuckFactor) - elbowFlare * 1.6,
        THREE.MathUtils.lerp(0.45, 0.56, tuckFactor)
      ).normalize();

      solveTwoBoneIK(_ikShoulder, _ikHandWorld, _ikPole, UPPER_ARM_LEN, FORE_ARM_LEN, _ikElbow);
      arms[i].shoulderJoint.position.copy(_ikShoulder);
      arms[i].elbowJoint.position.copy(_ikElbow);
      orientLimb(arms[i].upper, _ikShoulder, _ikElbow);
      orientLimb(arms[i].fore, _ikElbow, _ikHandWorld);

      // Leg 2-bone IK: hugs fuel tank tighter at speed, flexes cleanly over seat bumps & foot taps
      _ikHip.set(curHip.x + s * 0.105, curHip.y - 0.015, curHip.z);
      _ikFoot.copy(curFeet[i]);
      if (i === 0 && shiftTap > 0 && !supermanActive) {
        _ikFoot.z -= shiftTap * 0.06;
        _ikFoot.y -= shiftTap * 0.032;
      }
      if (i === 1 && brakeTap > 0 && !supermanActive) {
        _ikFoot.z -= brakeTap * 0.055;
        _ikFoot.y -= brakeTap * 0.028;
      }

      // World-space ground clearance clamp so boots never clip through asphalt on steep wheelies/stunts
      const minBootWorldY = root.position.y + 0.045;
      _ikFootWorld.copy(_ikFoot);
      bodyGroup.localToWorld(_ikFootWorld);
      if (_ikFootWorld.y < minBootWorldY) {
        _ikFootWorld.y = minBootWorldY;
        bodyGroup.worldToLocal(_ikFootWorld);
        _ikFoot.copy(_ikFootWorld);
      }

      if (supermanActive) {
        _ikPole.set(s * 0.15, -0.95, 0.05).normalize();
      } else {
        // Knees grip slightly inward on the tank sides during high-speed tuck
        _ikPole.set(
          s * THREE.MathUtils.lerp(0.32, 0.14, tuckFactor),
          0.34,
          -0.88
        ).normalize();
      }

      solveTwoBoneIK(_ikHip, _ikFoot, _ikPole, THIGH_LEN, SHIN_LEN, _ikKnee);
      legs[i].hipJoint.position.copy(_ikHip);
      legs[i].kneeJoint.position.copy(_ikKnee);
      orientLimb(legs[i].thigh, _ikHip, _ikKnee);
      orientLimb(legs[i].shin, _ikKnee, _ikFoot);
      legs[i].boot.position.copy(_ikFoot);
      legs[i].boot.rotation.x = i === 0 ? shiftTap * 0.28 : brakeTap * 0.25;
    }

    // Cockpit visibility: hide torso/helmet/shoulders so camera never clips inside mesh
    headGroup.visible = !firstPerson;
    neckSeg.visible = !firstPerson;
    pelvisCap.visible = !firstPerson;
    midSpineCap.visible = !firstPerson;
    chestCap.visible = !firstPerson;
    torsoLower.visible = !firstPerson;
    torsoUpper.visible = !firstPerson;
    arms.forEach((a) => {
      a.shoulderJoint.visible = !firstPerson;
    });
    legs.forEach((l) => {
      const showThigh = !firstPerson || supermanActive;
      l.hipJoint.visible = showThigh;
      l.thigh.visible = showThigh;
      l.kneeJoint.visible = !firstPerson;
      l.shin.visible = !firstPerson;
      l.boot.visible = !firstPerson;
    });

    return tuckFactor;
  }

  let currentDamage: DamageState = { ...PRISTINE_DAMAGE };
  let currentCfg: BikeConfig = { ...initialCfg };

  function applyDamageVisuals(): void {
    const d = currentDamage;
    const baseCol = new THREE.Color(PAINT_HEX[currentCfg.paint]);
    const scuff = new THREE.Color(0x3a322a);

    // Tank scuff & dulling (preserves wet showroom clearcoat when clean)
    paintMat.color.copy(baseCol).lerp(scuff, (d.tank / 100) * 0.52);
    paintMat.roughness = 0.09 + (d.tank / 100) * 0.56 + currentCfg.dustLevel * 0.08;
    paintMat.clearcoat = Math.max(0.14, 1.0 - (d.tank / 100) * 0.78 - currentCfg.dustLevel * 0.14);

    // Side covers
    sideCoverMat.color.copy(baseCol).lerp(scuff, (d.sideCovers / 100) * 0.55);
    sideCoverMat.roughness = 0.10 + (d.sideCovers / 100) * 0.54 + currentCfg.dustLevel * 0.09;

    // Handlebar bend
    const barBend = (d.handlebars / 100) * 0.14;
    barGroup.rotation.z = barBend;
    barGroup.rotation.x = (d.handlebars / 100) * 0.06;

    // Headlight crack/tilt/dim
    headlightAssembly.rotation.z = -(d.headlight / 100) * 0.22;
    headlightAssembly.rotation.x = (d.headlight / 100) * 0.18;
    headlightLensMat.color.setHex(d.headlight > 40 ? 0x99958f : 0xffffff);

    // Drooping indicators
    indFrontGroup.rotation.z = (d.indicators / 100) * 0.18;
    indRearGroup.rotation.z = -(d.indicators / 100) * 0.22;

    // Bent or detached mirrors
    mirrorsGroup.rotation.z = (d.mirrors / 100) * 0.35;
    mirrorsGroup.visible = currentCfg.mirrors && d.mirrors < 78;

    // Exhaust dent/discolor
    exhaustRoot.rotation.z = -(d.exhaust / 100) * 0.12;
    exhaustMat.roughness = (currentCfg.exhaust === 'short' ? 0.30 : 0.075) + (d.exhaust / 100) * 0.46;

    // Mudguard scuff
    const baseFenderRough = currentCfg.fender === 'chrome' ? 0.04 : 0.11;
    fenderMat.roughness = baseFenderRough + (d.mudguards / 100) * 0.52 + currentCfg.dustLevel * 0.09;
  }

  function applyConfig(cfg: BikeConfig): void {
    currentCfg = { ...cfg };
    const spec = BIKE_MODELS[cfg.modelId];
    activeSpec = spec;

    // Active tank style & scale
    (Object.keys(tankGroups) as TankStyle[]).forEach((k) => {
      tankGroups[k].visible = k === spec.tankStyle;
    });
    const ts = spec.tankScale;
    tankRoot.scale.set(ts * 0.96, Math.min(1.08, 0.85 + ts * 0.15), Math.min(1.08, 0.9 + ts * 0.1));
    fuelCapGroup.position.set(0, (ts - 1) * 0.04, 0);

    // Decals (use iconic photo-exact CG125 decals on cg125 + factory sticker!)
    const useClassicCg = spec.id === 'cg125' && cfg.sticker === 'factory';
    tankDecalMatL.map = useClassicCg
      ? tex.tankDecal(cfg.paint, -1)
      : tex.bikeTankDecal(cfg.paint, spec.brand, spec.decalAccentA, spec.decalAccentB, cfg.sticker, -1);
    tankDecalMatR.map = useClassicCg
      ? tex.tankDecal(cfg.paint, 1)
      : tex.bikeTankDecal(cfg.paint, spec.brand, spec.decalAccentA, spec.decalAccentB, cfg.sticker, 1);
    tankDecalMatL.needsUpdate = true;
    tankDecalMatR.needsUpdate = true;

    sideDecalMatL.map = useClassicCg
      ? tex.sideDecal(cfg.paint, -1)
      : tex.bikeSideDecal(cfg.paint, spec.badgeText, spec.decalAccentA, spec.decalAccentB, cfg.sticker, -1);
    sideDecalMatR.map = useClassicCg
      ? tex.sideDecal(cfg.paint, 1)
      : tex.bikeSideDecal(cfg.paint, spec.badgeText, spec.decalAccentA, spec.decalAccentB, cfg.sticker, 1);
    sideDecalMatL.needsUpdate = true;
    sideDecalMatR.needsUpdate = true;

    // Frame, engine, chain guard
    frameDownTube.visible = spec.frameStyle !== 'underbone_cd';
    fullChainGuard.visible = spec.id === 'cg125' || spec.id === 'cg125s' || spec.id === 'cd70' || spec.id === 'gd110s';
    openChainGuard.visible = !fullChainGuard.visible;
    (Object.keys(engineGroups) as Array<keyof typeof engineGroups>).forEach((k) => {
      engineGroups[k].visible = k === spec.engineStyle;
    });

    // Wheels (spoke vs alloy, front disc vs drum, tyre width)
    const isAlloy = spec.wheelType === 'alloy';
    [frontW, rearW].forEach((w, idx) => {
      w.spokeGroup.visible = !isAlloy;
      w.alloyGroup.visible = isAlloy;
      const isFront = idx === 0;
      const disc = isFront && spec.frontBrake === 'disc';
      w.discGroup.visible = disc;
      w.drumGroup.visible = !disc;
      const scaleW =
        (cfg.tyre === 'narrow' ? 0.78 : cfg.tyre === 'sport' ? 1.16 : cfg.tyre === 'dual' ? 1.12 : 1.0) *
        (isFront ? spec.tireWidthF / 0.041 : spec.tireWidthR / 0.046);
      w.tire.scale.set(1, 1, Math.min(1.38, Math.max(0.72, scaleW)));
    });
    frontCaliper.visible = spec.frontBrake === 'disc';
    tireMat.roughness = cfg.tyre === 'sport' ? 0.74 : cfg.tyre === 'dual' ? 0.94 : 0.86;
    tireMat.color.setHex(0x1c1d20).lerp(new THREE.Color(0x52483c), cfg.dustLevel * 0.45);

    // Exhausts
    (Object.keys(stockExGroups) as ExhaustStyle[]).forEach((k) => {
      stockExGroups[k].visible = cfg.exhaust === 'stock' && k === spec.exhaustStyle;
    });
    shortSilencer.visible = cfg.exhaust === 'short';
    bassSilencer.visible = cfg.exhaust === 'bass';
    racingSilencer.visible = cfg.exhaust === 'racing';
    openPipeSilencer.visible = cfg.exhaust === 'open_pipe';

    if (cfg.exhaust === 'short') {
      exhaustMat.color.set(0x282c32);
      exhaustMat.metalness = 0.65;
    } else if (cfg.exhaust === 'bass') {
      exhaustMat.color.set(0x454c56);
      exhaustMat.metalness = 0.78;
    } else if (cfg.exhaust === 'racing') {
      exhaustMat.color.set(0xa4aebc);
      exhaustMat.metalness = 0.92;
    } else if (cfg.exhaust === 'open_pipe') {
      exhaustMat.color.set(0xc9b49a);
      exhaustMat.metalness = 0.96;
    } else {
      exhaustMat.color.set(0xe6e8ec);
      exhaustMat.metalness = 1.0;
    }

    // Align smoke emitter anchor directly with active silencer mouth
    if (cfg.exhaust === 'short') {
      exhaustTip.position.set(0.178, 0.34, 0.70);
    } else if (cfg.exhaust === 'bass') {
      exhaustTip.position.set(0.184, 0.355, 0.98);
    } else if (cfg.exhaust === 'racing') {
      exhaustTip.position.set(0.182, 0.47, 0.98);
    } else if (cfg.exhaust === 'open_pipe') {
      exhaustTip.position.set(0.178, 0.345, 0.76);
    } else if (spec.exhaustStyle === 'cd_chrome') {
      exhaustTip.position.set(0.155, 0.295, 0.88);
    } else if (spec.exhaustStyle === 'cb_black_shield') {
      exhaustTip.position.set(0.184, 0.415, 0.92);
    } else if (spec.exhaustStyle === 'ybr_upswept') {
      exhaustTip.position.set(0.182, 0.435, 0.92);
    } else if (spec.exhaustStyle === 'gs_long_chrome') {
      exhaustTip.position.set(0.182, 0.345, 1.04);
    } else if (spec.exhaustStyle === 'cg150_split') {
      exhaustTip.position.set(0.185, 0.39, 0.98);
    } else {
      exhaustTip.position.set(0.178, 0.378, 1.02);
    }

    // Fenders
    const paintCol = new THREE.Color(PAINT_HEX[cfg.paint]);
    if (cfg.fender === 'painted') {
      fenderMat.color.copy(paintCol);
      fenderMat.metalness = 0.42;
    } else {
      fenderMat.color.setHex(0xdce2e8);
      fenderMat.metalness = 1.0;
    }
    frontFenderFull.visible = cfg.fender !== 'short_bob';
    frontFenderShort.visible = cfg.fender === 'short_bob';
    fenderBraces.visible = cfg.fender !== 'short_bob';
    rearFenderMesh.scale.z = cfg.fender === 'short_bob' ? 2.6 : 3.25;

    // Fork gaiters vs red fork ears
    gaiterMeshes.forEach((m) => (m.visible = Boolean(spec.hasForkGaiters)));
    forkEarGroup.visible = cfg.headlight !== 'bikini_fairing';

    // Headlight & Indicators
    hlRect.visible = cfg.headlight === 'rect_chrome';
    hlRoundHalogen.visible = cfg.headlight === 'round_halogen';
    hlRoundLed.visible = cfg.headlight === 'round_led';
    hlBikini.visible = cfg.headlight === 'bikini_fairing';

    (Object.keys(indSets) as Array<keyof typeof indSets>).forEach((k) => {
      indSets[k].f.visible = k === cfg.indicators;
      indSets[k].r.visible = k === cfg.indicators;
    });

    // Cluster housing shape & per-bike bezel visibility
    const isRect = spec.clusterStyle === 'twin_rect' || spec.clusterStyle === 'sport_pod';
    const isRound = spec.clusterStyle === 'round_single';
    clusterHousingRect.visible = isRect;
    clusterBezelRect.visible = isRect && !spec.cluster.isDigital;
    clusterHousingRound.visible = isRound;
    clusterBezelRound.visible = isRound;
    clusterHousingTwin.visible = spec.clusterStyle === 'twin_round';
    dialFaceMesh.scale.x = isRound ? 0.60 : 1.0;
    dialGlassMesh.scale.x = isRound ? 0.60 : 1.0;
    const isDigital = Boolean(spec.cluster.isDigital);
    needleL.visible = !isDigital;
    const isCgClassicTwin = spec.cluster.dialTheme === 'honda_classic' && spec.clusterStyle === 'twin_rect';
    needleL.position.set(isRound ? 0 : isCgClassicTwin ? -0.072 : -0.068, isCgClassicTwin ? -0.003 : 0.002, 0.0115);
    needleR.visible = !isDigital && !isRound && spec.cluster.hasTach;
    needleR.position.set(isCgClassicTwin ? 0.072 : 0.068, isCgClassicTwin ? -0.003 : 0.002, 0.0115);
    const themeCols = getThemeColors(spec.cluster.dialTheme);
    needleMatL.color.set(themeCols.needle);
    needleMatR.color.set(themeCols.needle);
    needleMatL.emissive.set(themeCols.needle);
    needleMatR.emissive.set(themeCols.needle);

    // Seats
    if (cfg.seat === 'stunt') {
      seatGroup.scale.set(1, 0.72, 1);
      seatGroup.position.y = 0.78 * (1 - 0.72);
      curSeatHeightOff = -0.035;
      cafeHump.visible = false;
    } else if (cfg.seat === 'cafe') {
      seatGroup.scale.set(0.95, 0.84, 0.92);
      seatGroup.position.y = 0.78 * (1 - 0.84);
      curSeatHeightOff = -0.02;
      cafeHump.visible = true;
    } else if (cfg.seat === 'sport') {
      seatGroup.scale.set(0.96, 0.92, 0.98);
      seatGroup.position.y = 0.78 * (1 - 0.92);
      curSeatHeightOff = -0.01;
      cafeHump.visible = false;
    } else {
      seatGroup.scale.set(1, 1, 1);
      seatGroup.position.y = 0;
      curSeatHeightOff = 0;
      cafeHump.visible = false;
    }

    // Footrests
    pegRubberGroup.visible = cfg.footrest === 'rubber';
    pegAlloyGroup.visible = cfg.footrest === 'alloy';
    pegRearsetGroup.visible = cfg.footrest === 'rearset';
    curRearsetOffset = cfg.footrest === 'rearset' ? 0.17 : 0;

    // Grips
    gripMat.color.setHex(cfg.grip === 'classic' ? 0x3b2a1d : cfg.grip === 'sport' ? 0x262930 : 0x1a1b1e);

    // Plate
    if (cfg.plate === 'none') {
      plateMesh.visible = false;
    } else {
      plateMesh.visible = true;
      plateMat.map = tex.plateFor(cfg.plate, spec.badgeText);
      plateMat.needsUpdate = true;
    }

    // Rear brackets & guards
    rearRackGroup.visible = cfg.rearBracket === 'rack';
    rearChromeCarrier.visible = cfg.rearBracket === 'chromeCarrier';
    rearStuntBar.visible = cfg.rearBracket === 'stuntBar';
    crashGuardGroup.visible = cfg.crashGuard;
    mudFlap.visible = cfg.mudFlap;

    // Rim finish
    if (cfg.rims === 'gold') {
      rimMat.color.setHex(0xd9aa3c);
      rimMat.metalness = 0.94;
      rimMat.roughness = 0.18;
    } else if (cfg.rims === 'black') {
      rimMat.color.setHex(0x181a1f);
      rimMat.metalness = 0.48;
      rimMat.roughness = 0.36;
    } else if (cfg.rims === 'alloy_silver') {
      rimMat.color.setHex(0xc8d0d8);
      rimMat.metalness = 0.85;
      rimMat.roughness = 0.24;
    } else {
      rimMat.color.setHex(0xf0f2f5);
      rimMat.metalness = 0.98;
      rimMat.roughness = 0.09;
    }

    // Suspension spring visual update
    const suspSpec = SUSPENSION_SPECS[cfg.suspension];
    shockSpringMat.color.setHex(suspSpec.springHex);
    shockSpringMat.metalness = cfg.suspension === 'stock' ? 0.94 : 0.72;
    shockSpringMat.roughness = cfg.suspension === 'stock' ? 0.14 : 0.24;
    const springThick = cfg.suspension === 'stiff' ? 1.18 : cfg.suspension === 'sport' ? 1.10 : cfg.suspension === 'soft' ? 0.92 : 1.0;
    shocks.forEach(({ spring }) => {
      spring.scale.set(springThick, 1, springThick);
    });

    // Carburetor / intake pod visual update
    carbJetted.visible = cfg.carburetor === 'jetted';
    carbFlatSlide.visible = cfg.carburetor === 'flat_slide';
    carbRace.visible = cfg.carburetor === 'race_carb';

    // Rear sprocket diameter & finish update
    const spSpec = SPROCKET_SPECS[cfg.sprocket];
    const spScale = Math.sqrt(spSpec.ratioMult);
    rearSprocketGroup.scale.set(1, spScale, spScale);
    if (cfg.sprocket === 'stunt') {
      sprocketMat.color.setHex(0xd4a23b);
      sprocketMat.metalness = 0.90;
    } else if (cfg.sprocket === 'accel') {
      sprocketMat.color.setHex(0xb91c1c);
      sprocketMat.metalness = 0.65;
    } else if (cfg.sprocket === 'speed') {
      sprocketMat.color.setHex(0x2563eb);
      sprocketMat.metalness = 0.72;
    } else {
      sprocketMat.color.setHex(0xb6bec8);
      sprocketMat.metalness = 0.88;
    }

    // Dust overlay
    dustOverlay.visible = cfg.dustLevel > 0.08;
    dustMat.opacity = cfg.dustLevel * 0.35;

    // Rider clothing, gloves/bare-hand nails & helmet
    shirtMat.color.set(cfg.jacketColor);
    helmetMat.color.copy(paintCol);
    gloveMat.color.set(cfg.riderGloves ? 0x16171a : 0xc69672);
    gloveMat.roughness = cfg.riderGloves ? 0.62 : 0.85;
    arms.forEach((a) => {
      a.hand.traverse((obj) => {
        if (obj.name === 'fingerNail') obj.visible = !cfg.riderGloves;
      });
    });

    // Rebuild bars for active bike width/rise + handlebar style + mirror style
    rebuildHandlebars(cfg, spec);
    lastDialKey = '';
    drawDials(0, 0, 1, 0, false, false, 0, false, 0.86);
    applyDamageVisuals();
  }

  function applyDamage(dmg: DamageState): void {
    currentDamage = { ...dmg };
    applyDamageVisuals();
  }

  function updateDials(
    speedKmh: number,
    rpm: number,
    gear: number,
    odoKm: number,
    neutral: boolean,
    highBeam: boolean,
    turnSignal: -1 | 0 | 1,
    blinkOn: boolean,
    fuelPct = 0.86
  ): void {
    const cc = activeSpec.cluster;
    if (!cc.isDigital) {
      const maxSpd = cc.maxSpeedDial;
      needles[0].rotation.z = 2.25 - (Math.min(maxSpd, Math.max(0, speedKmh)) / maxSpd) * 4.5;
      if (cc.hasTach) {
        const maxRpm = cc.maxRpmDialK * 1000;
        needles[1].rotation.z = 2.25 - (Math.min(maxRpm, Math.max(0, rpm)) / maxRpm) * 4.5;
      }
    }
    drawDials(speedKmh, rpm, gear, odoKm, neutral, highBeam, turnSignal, blinkOn, fuelPct);
  }

  function setHandlebarShake(steerAngle: number, jitter: number): void {
    steerGroup.rotation.y = steerAngle + jitter;
  }

  applyConfig(initialCfg);
  updateForksAndShocks(0.31, 0.31);

  return {
    root,
    leanGroup,
    pitchGroup,
    bodyGroup,
    steerGroup,
    headGroup,
    riderGroup,
    frontWheel,
    rearWheel,
    frontFender,
    headlightBeam,
    headlightTarget,
    brakeLightMat,
    headlightLensMat,
    turnLMat,
    turnRMat,
    clutchLeverPivot,
    clutchArmPivot,
    frontBrakePivot,
    throttleGripPivot,
    leftFingerPivots,
    rightFingerPivots,
    kickStartPivot,
    exhaustTip,
    tailGlowMat,
    needles,
    contactShadowMesh,
    updateDials,
    updateForksAndShocks,
    updateRider,
    resetRiderSprings,
    getTuckFactor,
    applyConfig,
    applyDamage,
    setHandlebarShake,
    dispose: () => {
      dialTex.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>([
        swLMat,
        startBtnMat,
        mirGlassMat,
        tiMat,
        blueCollarMat,
        discMat,
        caliperMat,
        shockSpringMat,
        sprocketMat,
        carbPodRedMat,
        carbGoldMat,
        ledRingMat,
        dustMat,
      ]);
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const g = (obj as THREE.Mesh).geometry;
          if (g) geos.add(g);
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((m) => { if (m) mats.add(m); });
          else if (mat) mats.add(mat);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
