import * as THREE from 'three';
import { TexturePack } from './textures';

export interface RoadDef {
  curve: THREE.CatmullRomCurve3;
  width: number;
  kind: 'highway' | 'avenue' | 'street' | 'lane' | 'roundabout';
  length: number;
}

export interface BuildingBox {
  x: number;
  z: number;
  cos: number;
  sin: number;
  halfW: number;
  halfD: number;
}

export interface CircleObstacle {
  x: number;
  z: number;
  r: number;
}

import { createTrafficVehicleFactory, TrafficKind } from './buildTraffic';

export type { TrafficKind };

export interface TrafficCar {
  group: THREE.Group;
  kind: TrafficKind;
  roadIdx: number;
  u: number;
  speedMs: number;
  baseSpeedMs: number;
  dir: 1 | -1;
  lane: number; // 0 = inner, 1 = middle, 2 = outer (highway)
  laneOffCur: number;
  laneTarget: number;
  changeCooldown: number;
  halfW: number;
  halfL: number;
  x: number;
  z: number;
  wheels: THREE.Object3D[];
  wheelRadius: number;
  headMat: THREE.MeshStandardMaterial;
  tailMat: THREE.MeshStandardMaterial;
}

export interface Pothole {
  x: number;
  z: number;
  r: number;
  d: number;
}

export interface WorldData {
  group: THREE.Group;
  roads: RoadDef[];
  boxes: BuildingBox[];
  circles: CircleObstacle[];
  traffic: TrafficCar[];
  lampBulbs: THREE.MeshStandardMaterial[];
  lampLights: THREE.PointLight[];
  getRoadHeight: (x: number, z: number) => number;
  getSurfaceKind: (x: number, z: number) => 'highway' | 'avenue' | 'street' | 'lane' | 'roundabout' | 'dirt';
  isOnRoad: (x: number, z: number) => boolean;
  isNearPothole: (x: number, z: number) => number; // 0..1 intensity
  updateTraffic: (dt: number, playerX: number, playerZ: number, nightMode: boolean, density?: number) => { activeCount: number; nearestDist: number };
  setNightMode: (night: boolean) => void;
  setRainMode: (rain: boolean) => void;
  setEnvDetail: (level: 'low' | 'medium' | 'high') => void;
  dispose: () => void;
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
}

export function buildWorld(tex: TexturePack, isSoftwareGl: boolean): WorldData {
  const rng = seededRng(125);
  const group = new THREE.Group();

  // Base vast terrain plane extending far into horizon fog (no abrupt void walls!)
  const groundMat = new THREE.MeshStandardMaterial({
    map: tex.groundMap,
    bumpMap: tex.groundBump,
    bumpScale: 0.08,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.14;
  ground.receiveShadow = true;
  group.add(ground);

  const makeCurve = (pts: Array<[number, number]>, closed = false) =>
    new THREE.CatmullRomCurve3(
      pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      closed
    );

  // Interconnected road network: outer express highway ring, wide avenue, residential street, narrow gali, roundabout
  const roadSpecs: Array<{ curve: THREE.CatmullRomCurve3; width: number; kind: RoadDef['kind'] }> = [
    {
      // Long sweeping highway ring inspired by the realistic reference screenshot
      curve: makeCurve(
        [
          [0, -400],
          [290, -310],
          [400, 0],
          [285, 290],
          [0, 410],
          [-305, 295],
          [-395, 20],
          [-275, -295],
        ],
        true
      ),
      width: 24.0,
      kind: 'highway',
    },
    {
      // East-West main boulevard
      curve: makeCurve([
        [-395, 20],
        [-210, 48],
        [-65, 0],
        [0, -24],
        [65, 0],
        [210, -28],
        [400, 0],
      ]),
      width: 9.6,
      kind: 'avenue',
    },
    {
      // North-South residential concrete street
      curve: makeCurve([
        [0, -400],
        [-36, -210],
        [0, -68],
        [-24, 0],
        [0, 68],
        [36, 210],
        [0, 410],
      ]),
      width: 7.4,
      kind: 'street',
    },
    {
      // Narrow Pakistani gali / inner lane
      curve: makeCurve([
        [0, 68],
        [58, 70],
        [98, 108],
        [78, 168],
        [32, 192],
      ]),
      width: 4.8,
      kind: 'lane',
    },
    {
      // Central roundabout
      curve: makeCurve(
        [
          [24, 0],
          [0, 24],
          [-24, 0],
          [0, -24],
        ],
        true
      ),
      width: 8.6,
      kind: 'roundabout',
    },
    {
      // Long straight expressway corridor for high-speed runs & Time Trial
      curve: makeCurve([
        [-388, -165],
        [-210, -165],
        [0, -165],
        [210, -165],
        [388, -165],
      ]),
      width: 22.0,
      kind: 'highway',
    },
    {
      // Dedicated Wheelie & Pothole Practice Straight
      curve: makeCurve([
        [-255, 165],
        [-160, 165],
        [-55, 165],
        [20, 165],
      ]),
      width: 10.2,
      kind: 'avenue',
    },
  ];

  const roads: RoadDef[] = roadSpecs.map((r) => ({ ...r, length: r.curve.getLength() }));

  // Physical pothole spatial hash grid & solid collision arrays
  const potholeGrid: Record<string, Pothole[]> = {};
  const barrierBoxes: BuildingBox[] = [];
  const circles: CircleObstacle[] = [];
  const decorGroup = new THREE.Group();
  group.add(decorGroup);
  const pKey = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  const surfaceGrid = new Map<string, RoadDef['kind']>();

  // Pre-sample other road centerlines so barriers/medians NEVER block intersecting roads!
  const roadSamples: Array<Array<{ x: number; z: number; halfW: number }>> = roads.map((rd) => {
    const count = Math.ceil(rd.length / 4.5);
    const pts: Array<{ x: number; z: number; halfW: number }> = [];
    for (let i = 0; i <= count; i++) {
      const pt = rd.curve.getPointAt(i / count);
      pts.push({ x: pt.x, z: pt.z, halfW: rd.width * 0.5 });
    }
    return pts;
  });
  const isNearOtherRoad = (x: number, z: number, ownIdx: number, pad = 2.6): boolean => {
    for (let ri = 0; ri < roadSamples.length; ri++) {
      if (ri === ownIdx) continue;
      const list = roadSamples[ri];
      for (let k = 0; k < list.length; k++) {
        const pt = list[k];
        const thr = pt.halfW + pad;
        const dx = x - pt.x;
        const dz = z - pt.z;
        if (dx * dx + dz * dz < thr * thr) return true;
      }
    }
    return false;
  };

  roads.forEach((road, ri) => {
    const step = road.kind === 'highway' ? 42 : road.kind === 'roundabout' ? 999 : road.kind === 'avenue' ? 20 : 11;
    for (let d = 18; d < road.length - 12; d += step) {
      if (road.kind === 'highway' && rng() < 0.35) continue; // keep highway smoother like reference screenshot!
      const u = d / road.length;
      const p = road.curve.getPointAt(u);
      const t = road.curve.getTangentAt(u);
      const lateral = (rng() - 0.5) * road.width * 0.62;
      const h: Pothole = {
        x: p.x - t.z * lateral,
        z: p.z + t.x * lateral,
        r: road.kind === 'highway' ? 0.55 + rng() * 0.45 : 0.65 + rng() * 0.78,
        d: road.kind === 'highway' ? 0.045 + rng() * 0.045 : 0.055 + rng() * 0.075,
      };
      const k = pKey(h.x, h.z);
      (potholeGrid[k] ||= []).push(h);
    }
    void ri;
  });

  function isNearPothole(x: number, z: number): number {
    const ix = Math.floor(x / 8);
    const iz = Math.floor(z / 8);
    let maxVal = 0;
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = potholeGrid[`${ix + a},${iz + b}`];
        if (!list) continue;
        for (const h of list) {
          const d2 = ((x - h.x) ** 2 + (z - h.z) ** 2) / (h.r * h.r);
          if (d2 < 1) {
            maxVal = Math.max(maxVal, 1 - d2);
          }
        }
      }
    }
    return maxVal;
  }

  function getRoadHeight(x: number, z: number): number {
    let y = Math.sin(x * 0.32) * Math.sin(z * 0.27) * 0.008 + Math.sin(x * 1.9) * Math.sin(z * 1.6) * 0.004;
    const ix = Math.floor(x / 8);
    const iz = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = potholeGrid[`${ix + a},${iz + b}`];
        if (!list) continue;
        for (const h of list) {
          const q = ((x - h.x) ** 2 + (z - h.z) ** 2) / (h.r * h.r);
          if (q < 1.25) {
            if (q < 1.0) {
              // Real physical depression inside pothole
              y -= h.d * Math.min(1, (1 - q) * 1.7);
            } else {
              // Subtle raised lip around pothole edge for tactile wheel bounce!
              const lip = 1 - (q - 1) / 0.25;
              y += lip * h.d * 0.22;
            }
          }
        }
      }
    }
    return y;
  }

  function getSurfaceKind(x: number, z: number): RoadDef['kind'] | 'dirt' {
    return surfaceGrid.get(`${Math.round(x / 2)},${Math.round(z / 2)}`) ?? 'dirt';
  }

  function isOnRoad(x: number, z: number): boolean {
    return surfaceGrid.has(`${Math.round(x / 2)},${Math.round(z / 2)}`);
  }

  // Shared road PBR materials (deeper tarmac contrast so road speed pops!)
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: tex.asphaltMap,
    bumpMap: tex.asphaltBump,
    bumpScale: 0.052,
    roughnessMap: tex.asphaltRough,
    roughness: 0.80,
    metalness: 0.08,
    vertexColors: true,
    side: THREE.DoubleSide,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    map: tex.concreteMap,
    bumpMap: tex.concreteBump,
    bumpScale: 0.045,
    roughness: 0.94,
    metalness: 0.02,
    vertexColors: true,
    side: THREE.DoubleSide,
  });

  const lineWhiteMat = new THREE.MeshBasicMaterial({
    color: 0xe6e8eb,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  const lineYellowMat = new THREE.MeshBasicMaterial({
    color: 0xe5b22a,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  const barrierMat = new THREE.MeshStandardMaterial({
    map: tex.barrierMap,
    roughness: 0.9,
    metalness: 0.04,
  });

  // Build road meshes with true carved pothole depressions & darkened vertex AO inside holes
  roads.forEach((road, ri) => {
    const segStep = road.kind === 'highway' ? 1.5 : 0.95;
    const n = Math.ceil(road.length / segStep);
    const cols = road.kind === 'highway' ? 10 : 9;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];

    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const p = road.curve.getPointAt(u);
      const t = road.curve.getTangentAt(u);
      for (let j = 0; j <= cols; j++) {
        const lat = (j / cols - 0.5) * road.width;
        const x = p.x - t.z * lat;
        const z = p.z + t.x * lat;
        const h = getRoadHeight(x, z);
        const holeDark = THREE.MathUtils.clamp(1 + h * 5.8, 0.34, 1.0);
        // Subtle dusty darkening near shoulders
        const edgeFade = Math.abs(j / cols - 0.5) > 0.42 ? 0.9 : 1.0;
        pos.push(x, h + ri * 0.004, z);
        uv.push((j / cols) * (road.width / 6.5), (i * segStep) / 6.5);
        col.push(holeDark * edgeFade, holeDark * edgeFade, holeDark * edgeFade * 0.97);

        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            const gx = Math.round(x / 2) + (j > 0 && j < cols ? a : 0);
            const gz = Math.round(z / 2) + (j > 0 && j < cols ? b : 0);
            const sk = `${gx},${gz}`;
            if (!surfaceGrid.has(sk)) surfaceGrid.set(sk, road.kind);
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j;
        const b = a + cols + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, road.kind === 'street' || road.kind === 'lane' ? concreteMat : asphaltMat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    group.add(mesh);

    // Crisp 6-lane divided highway markings + natural dusty gravel shoulder blending
    if (road.kind === 'highway') {
      const shoulderHalf = road.width * 0.5;
      const shoulderPos: number[] = [];
      const shoulderIdx: number[] = [];
      const shoulderMat = new THREE.MeshStandardMaterial({
        color: 0x9b8662,
        roughness: 0.96,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 2,
      });
      const shSteps = Math.ceil(road.length / 4.5);
      for (let si = 0; si <= shSteps; si++) {
        const p = road.curve.getPointAt(si / shSteps);
        const t = road.curve.getTangentAt(si / shSteps);
        const base = si * 4;
        for (const side of [-1, 1]) {
          const inLat = side * (shoulderHalf - 0.15);
          const outLat = side * (shoulderHalf + 2.8);
          shoulderPos.push(p.x - t.z * inLat, -0.02, p.z + t.x * inLat);
          shoulderPos.push(p.x - t.z * outLat, -0.11, p.z + t.x * outLat);
        }
        if (si < shSteps) {
          shoulderIdx.push(base, base + 4, base + 1, base + 1, base + 4, base + 5);
          shoulderIdx.push(base + 2, base + 3, base + 6, base + 3, base + 7, base + 6);
        }
      }
      const shGeo = new THREE.BufferGeometry();
      shGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderPos, 3));
      shGeo.setIndex(shoulderIdx);
      shGeo.computeVertexNormals();
      const shMesh = new THREE.Mesh(shGeo, shoulderMat);
      shMesh.receiveShadow = true;
      group.add(shMesh);

      const dashOffsets = [
        -road.width * 0.325,
        -road.width * 0.165,
        road.width * 0.165,
        road.width * 0.325,
      ];
      const dashGeo = new THREE.BoxGeometry(0.16, 0.014, 3.6);
      const edgeGeo = new THREE.BoxGeometry(0.20, 0.014, 6.2);
      const dashCount = Math.floor(road.length / 10.0);
      const dashes = new THREE.InstancedMesh(dashGeo, lineWhiteMat, dashCount * dashOffsets.length);
      const edges = new THREE.InstancedMesh(edgeGeo, lineWhiteMat, Math.floor(road.length / 6) * 2);
      const yellowCenter = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.014, 6.2), lineYellowMat, Math.floor(road.length / 6) * 2);
      const dummy = new THREE.Object3D();

      let di = 0;
      for (let d = 0; d < road.length && di < dashes.count; d += 10.0) {
        const u = (d % road.length) / road.length;
        const p = road.curve.getPointAt(u);
        const t = road.curve.getTangentAt(u);
        const yaw = Math.atan2(t.x, t.z);
        for (const off of dashOffsets) {
          if (di >= dashes.count) break;
          const lx = p.x - t.z * off;
          const lz = p.z + t.x * off;
          dummy.position.set(lx, getRoadHeight(lx, lz) + 0.016 + ri * 0.004, lz);
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          dashes.setMatrixAt(di++, dummy.matrix);
        }
      }
      dashes.count = di;
      dashes.instanceMatrix.needsUpdate = true;
      dashes.computeBoundingSphere();
      group.add(dashes);

      let ei = 0;
      let yi = 0;
      const eStep = 6.0;
      for (let d = 0; d < road.length - eStep; d += eStep) {
        const u = d / road.length;
        const p = road.curve.getPointAt(u);
        const t = road.curve.getTangentAt(u);
        const yaw = Math.atan2(t.x, t.z);
        for (const yOff of [-0.62, 0.62]) {
          if (yi >= yellowCenter.count) break;
          const yx = p.x - t.z * yOff;
          const yz = p.z + t.x * yOff;
          dummy.position.set(yx, getRoadHeight(yx, yz) + 0.016 + ri * 0.004, yz);
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          yellowCenter.setMatrixAt(yi++, dummy.matrix);
        }
        for (const off of [-road.width * 0.465, road.width * 0.465]) {
          if (ei >= edges.count) break;
          const lx = p.x - t.z * off;
          const lz = p.z + t.x * off;
          dummy.position.set(lx, getRoadHeight(lx, lz) + 0.016 + ri * 0.004, lz);
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          edges.setMatrixAt(ei++, dummy.matrix);
        }
      }
      edges.count = ei;
      yellowCenter.count = yi;
      edges.instanceMatrix.needsUpdate = true;
      edges.computeBoundingSphere();
      yellowCenter.instanceMatrix.needsUpdate = true;
      yellowCenter.computeBoundingSphere();
      group.add(edges, yellowCenter);

      // Concrete Jersey Barriers along outer edges + Central Highway Median Divider (never blocking crossings!)
      const barSegLen = 8.5;
      const barCount = Math.floor(road.length / barSegLen);
      const barrierGeo = new THREE.BoxGeometry(0.46, 0.92, barSegLen + 0.25);
      const barriers = new THREE.InstancedMesh(barrierGeo, barrierMat, barCount * 2);
      const medians = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.86, barSegLen + 0.2), barrierMat, barCount);
      barriers.castShadow = !isSoftwareGl;
      barriers.receiveShadow = true;
      medians.castShadow = !isSoftwareGl;
      medians.receiveShadow = true;
      let bi = 0;
      let mi = 0;
      for (let i = 0; i < barCount; i++) {
        const u = (i * barSegLen) / road.length;
        const p = road.curve.getPointAt(u);
        const t = road.curve.getTangentAt(u);
        const yaw = Math.atan2(t.x, t.z);
        const barCos = Math.cos(yaw);
        const barSin = Math.sin(yaw);

        const nearCenterCross =
          isNearOtherRoad(p.x, p.z, ri, 5.2) ||
          (ri === 5 && (Math.abs(p.x) < 32 || Math.abs(Math.abs(p.x) - 380) < 32));

        // Central concrete divider (with wide clean gaps at ALL intersections!)
        if (mi < medians.count) {
          if (nearCenterCross) {
            dummy.position.set(0, -10, 0);
          } else {
            dummy.position.set(p.x, 0.30, p.z);
            barrierBoxes.push({
              x: p.x,
              z: p.z,
              cos: barCos,
              sin: barSin,
              halfW: 0.30,
              halfD: (barSegLen + 0.1) * 0.5,
            });
          }
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          medians.setMatrixAt(mi++, dummy.matrix);
        }

        for (const side of [-1, 1]) {
          const ox = p.x - t.z * side * (road.width * 0.5 + 0.65);
          const oz = p.z + t.x * side * (road.width * 0.5 + 0.65);
          const nearCross =
            isNearOtherRoad(ox, oz, ri, 5.6) ||
            (ri === 5 && (Math.abs(ox) < 32 || Math.abs(Math.abs(ox) - 380) < 32));
          if (nearCross) {
            dummy.position.set(0, -10, 0);
          } else {
            dummy.position.set(ox, 0.34, oz);
            barrierBoxes.push({
              x: ox,
              z: oz,
              cos: barCos,
              sin: barSin,
              halfW: 0.26,
              halfD: (barSegLen + 0.1) * 0.5,
            });
          }
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          barriers.setMatrixAt(bi++, dummy.matrix);
        }
      }
      barriers.count = bi;
      medians.count = mi;
      barriers.instanceMatrix.needsUpdate = true;
      barriers.computeBoundingSphere();
      medians.instanceMatrix.needsUpdate = true;
      medians.computeBoundingSphere();
      group.add(barriers, medians);
    } else if (road.kind === 'avenue') {
      const dashCount = Math.floor(road.length / 8.5);
      const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.014, 2.8), lineWhiteMat, dashCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < dashCount; i++) {
        const u = (i * 8.5) / road.length;
        const p = road.curve.getPointAt(u);
        const t = road.curve.getTangentAt(u);
        dummy.position.set(p.x, getRoadHeight(p.x, p.z) + 0.016, p.z);
        dummy.rotation.set(0, Math.atan2(t.x, t.z), 0);
        dummy.updateMatrix();
        dashes.setMatrixAt(i, dummy.matrix);
      }
      dashes.instanceMatrix.needsUpdate = true;
      dashes.computeBoundingSphere();
      group.add(dashes);
    }
  });

  // Central roundabout green planted island & monument pillar
  const curb = new THREE.Mesh(
    new THREE.CylinderGeometry(16.2, 16.5, 0.32, 32),
    new THREE.MeshStandardMaterial({ color: 0x99958d, roughness: 0.9 })
  );
  curb.position.set(0, 0.04, 0);
  curb.receiveShadow = true;
  group.add(curb);
  const lawn = new THREE.Mesh(
    new THREE.CylinderGeometry(15.2, 15.2, 0.35, 32),
    new THREE.MeshStandardMaterial({ color: 0x3f6e33, roughness: 0.95 })
  );
  lawn.position.set(0, 0.05, 0);
  group.add(lawn);
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 3.3, 1.4, 16),
    new THREE.MeshStandardMaterial({ color: 0xdfd8c9, roughness: 0.72 })
  );
  plinth.position.set(0, 0.85, 0);
  plinth.castShadow = true;
  group.add(plinth);
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 7.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x166d3c, roughness: 0.42, metalness: 0.25 })
  );
  spire.position.set(0, 5.1, 0);
  spire.castShadow = true;
  group.add(spire);
  circles.push({ x: 0, z: 0, r: 3.3 });

  // ---- Concrete Overhead Highway Bridge Overpasses (with solid pier collisions!) ----
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xa49f96, roughness: 0.88, metalness: 0.05 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x4b525c, roughness: 0.55, metalness: 0.6 });
  [
    { roadIdx: 0, u: 0.18 },
    { roadIdx: 0, u: 0.68 },
    { roadIdx: 5, u: 0.38 },
  ].forEach(({ roadIdx, u }) => {
    const rd = roads[roadIdx];
    const p = rd.curve.getPointAt(u);
    const t = rd.curve.getTangentAt(u);
    const yaw = Math.atan2(t.x, t.z);
    const span = rd.width + 11.5;
    const bg = new THREE.Group();
    bg.position.set(p.x, 0, p.z);
    bg.rotation.y = yaw;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span + 4, 1.35, 7.2), bridgeMat);
    deck.position.y = 7.4;
    deck.castShadow = !isSoftwareGl;
    deck.receiveShadow = true;
    bg.add(deck);
    for (const sz of [-3.4, 3.4]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(span + 4, 0.9, 0.24), railMat);
      r.position.set(0, 8.5, sz);
      bg.add(r);
    }
    for (const sx of [-1, 1]) {
      const pierX = sx * (rd.width * 0.5 + 2.8);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.1, 2.2), bridgeMat);
      pier.position.set(pierX, 3.4, 0);
      pier.castShadow = !isSoftwareGl;
      bg.add(pier);
      // World-space collision box matching visible concrete bridge pier
      const wx = p.x - t.z * pierX;
      const wz = p.z + t.x * pierX;
      barrierBoxes.push({ x: wx, z: wz, cos: Math.cos(yaw), sin: Math.sin(yaw), halfW: 0.85, halfD: 1.25 });
    }
    group.add(bg);
  });

  // ---- Pakistani Highway Billboards on steel stanchions (solid pole collisions!) ----
  const billPoleMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.72, roughness: 0.42 });
  [
    { roadIdx: 0, u: 0.06, side: 1, ti: 0 },
    { roadIdx: 0, u: 0.29, side: -1, ti: 1 },
    { roadIdx: 0, u: 0.55, side: 1, ti: 2 },
    { roadIdx: 0, u: 0.82, side: -1, ti: 3 },
    { roadIdx: 5, u: 0.65, side: 1, ti: 0 },
    { roadIdx: 5, u: 0.20, side: -1, ti: 2 },
  ].forEach(({ roadIdx, u, side, ti }) => {
    const rd = roads[roadIdx];
    const p = rd.curve.getPointAt(u);
    const t = rd.curve.getTangentAt(u);
    const off = side * (rd.width * 0.5 + 4.8);
    const bx = p.x - t.z * off;
    const bz = p.z + t.x * off;
    const bbg = new THREE.Group();
    bbg.position.set(bx, -0.1, bz);
    bbg.rotation.y = Math.atan2(-t.x, -t.z) + side * 0.28;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 7.2, 12), billPoleMat);
    st.position.y = 3.6;
    st.castShadow = !isSoftwareGl;
    bbg.add(st);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 3.7, 0.34),
      new THREE.MeshStandardMaterial({ map: tex.billboards[ti % tex.billboards.length], roughness: 0.5 })
    );
    board.position.y = 8.4;
    bbg.add(board);
    group.add(bbg);
    circles.push({ x: bx, z: bz, r: 0.45 });
  });

  // ---- Pakistani Buildings (Multi-storey houses, balconies, grills, solar panels, AC units, shop awnings) ----
  const boxes: BuildingBox[] = [];
  barrierBoxes.forEach((bb) => boxes.push(bb));
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xb7aa96, roughness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xded6c8, roughness: 0.86 });
  const grillMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.55, metalness: 0.65 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x1a232d, roughness: 0.48 });
  const solarMat = new THREE.MeshPhysicalMaterial({ color: 0x122645, metalness: 0.72, roughness: 0.14, clearcoat: 0.8 });
  const acBoxMat = new THREE.MeshStandardMaterial({ color: 0xd8dbe0, roughness: 0.65 });
  const awningMats = [
    new THREE.MeshStandardMaterial({ color: 0x165e3a, roughness: 0.78 }),
    new THREE.MeshStandardMaterial({ color: 0x9e2329, roughness: 0.78 }),
    new THREE.MeshStandardMaterial({ color: 0x1d4d7c, roughness: 0.78 }),
  ];
  const shopMats = tex.shopWalls.map((m) => new THREE.MeshStandardMaterial({ map: m, roughness: 0.86 }));
  const houseMats = tex.houseWalls.map((m) => new THREE.MeshStandardMaterial({ map: m, roughness: 0.88 }));

  function placeBuilding(
    x: number,
    z: number,
    angle: number,
    w: number,
    h: number,
    d: number,
    wallMat: THREE.MeshStandardMaterial,
    isShop: boolean
  ): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (const i of [-1, -0.5, 0, 0.5, 1]) {
      for (const j of [-1, 0, 1]) {
        const lx = i * (w * 0.52);
        const lz = j * (d * 0.52);
        if (isOnRoad(x + lx * c + lz * s, z - lx * s + lz * c)) return;
      }
    }
    const bg = new THREE.Group();
    bg.position.set(x, -0.14, z);
    bg.rotation.y = angle;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
    mesh.position.y = h / 2;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    bg.add(mesh);

    // Classic Pakistani rooftop parapet rim + concrete cornice ledge
    const par = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.65, d + 0.22), trimMat);
    par.position.y = h + 0.30;
    bg.add(par);

    // Sidewalk kerb slab along street frontage
    const curbFront = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.22, 1.3), trimMat);
    curbFront.position.set(0, 0.11, d / 2 + 0.6);
    curbFront.receiveShadow = true;
    bg.add(curbFront);

    if (isShop) {
      // Corrugated shop awning projecting toward road
      const awn = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.92, 0.12, 1.45),
        awningMats[Math.floor(rng() * awningMats.length)]
      );
      awn.position.set(0, 2.75, d / 2 + 0.65);
      awn.rotation.x = 0.28;
      bg.add(awn);
    } else {
      // Multi-storey residential concrete balcony + steel grill railing + boundary gate wall
      if (h > 4.8) {
        const bal = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.18, 0.95), trimMat);
        bal.position.set(0, h * 0.56, d / 2 + 0.42);
        bg.add(bal);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.68, 0.08), grillMat);
        rail.position.set(0, h * 0.56 + 0.42, d / 2 + 0.86);
        bg.add(rail);
      }
      // Small AC outdoor condenser unit on façade
      if (rng() < 0.72) {
        const ac = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.52, 0.32), acBoxMat);
        ac.position.set((rng() - 0.5) * w * 0.55, Math.min(h - 1.0, 2.8 + rng() * 1.4), d / 2 + 0.18);
        bg.add(ac);
      }
    }

    // Overhead black water tank on ~60% of Pakistani roofs
    if (rng() < 0.60) {
      const wt = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.18, 12), tankMat);
      wt.position.set((rng() - 0.5) * w * 0.45, h + 1.18, (rng() - 0.5) * d * 0.4);
      bg.add(wt);
    }

    // Tilted blue rooftop solar panel array on ~35% of buildings
    if (rng() < 0.35) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 1.35), solarMat);
      sp.position.set((rng() - 0.5) * w * 0.35, h + 1.15, (rng() - 0.5) * d * 0.3);
      sp.rotation.x = 0.36;
      bg.add(sp);
    }

    group.add(bg);
    boxes.push({ x, z, cos: c, sin: s, halfW: w / 2, halfD: d / 2 });
  }

  [1, 2, 3].forEach((ri) => {
    const road = roads[ri];
    for (let d = 10; d < road.length - 8; d += ri === 3 ? 8.4 : 10.2) {
      for (const sd of [-1, 1]) {
        const u = d / road.length;
        const p = road.curve.getPointAt(u);
        const t = road.curve.getTangentAt(u);
        const offset = sd * (road.width * 0.5 + 5.1);
        const bx = p.x - t.z * offset;
        const bz = p.z + t.x * offset;
        if (Math.hypot(bx, bz) < 33) continue;
        if (rng() < 0.90) {
          const isShop = ri === 1 ? rng() < 0.62 : rng() < 0.32;
          const wm = isShop ? shopMats[Math.floor(rng() * shopMats.length)] : houseMats[Math.floor(rng() * houseMats.length)];
          placeBuilding(
            bx,
            bz,
            Math.atan2(-t.z, t.x) + (sd < 0 ? Math.PI : 0),
            8.2 + rng() * 2.0,
            isShop ? 4.4 + rng() * 3.8 : 5.8 + rng() * 4.4,
            5.6 + rng() * 1.4,
            wm,
            isShop
          );
        }
      }
    }
  });

  // Prominent Pakistani Chai Hotel & Market near roundabout/avenue
  placeBuilding(18, 365, 0, 10.5, 4.6, 6.2, shopMats[1], true);

  // Subtle parked roadside auto-rickshaw & hatchback along Main Avenue for lived-in street feel
  const parkMat = new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.35, metalness: 0.3 });
  const parkTireM = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9 });
  [
    { x: -165, z: 46.5, rot: 1.45 },
    { x: 112, z: -15.5, rot: -1.42 },
  ].forEach(({ x, z, rot }) => {
    const car = new THREE.Group();
    car.position.set(x, 0, z);
    car.rotation.y = rot;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.62, 3.3), parkMat);
    body.position.y = 0.56;
    car.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.52, 1.75), new THREE.MeshStandardMaterial({ color: 0x1c2b3a, metalness: 0.8, roughness: 0.1 }));
    cab.position.set(0, 1.08, 0.12);
    car.add(cab);
    for (const sx of [-0.76, 0.76]) {
      for (const sz of [-1.05, 1.05]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12), parkTireM);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx, 0.28, sz);
        car.add(w);
      }
    }
    group.add(car);
    boxes.push({ x, z, cos: Math.cos(rot), sin: Math.sin(rot), halfW: 0.85, halfD: 1.7 });
  });

  // ---- Petrol Station ("PAK PETROL") along Highway ----
  {
    const px = 315;
    const pz = -318;
    const st = new THREE.Group();
    st.position.set(px, -0.14, pz);
    st.rotation.y = -0.68;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(18, 0.25, 11), new THREE.MeshStandardMaterial({ color: 0x5c5d60, roughness: 0.9 }));
    pad.receiveShadow = true;
    st.add(pad);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 0.65, roughness: 0.35 });
    for (const sx of [-6, 0, 6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 5.4, 12), poleMat);
      col.position.set(sx, 2.7, 0);
      col.castShadow = !isSoftwareGl;
      st.add(col);
    }
    const fasciaMat = new THREE.MeshStandardMaterial({ map: tex.petrolFascia, emissive: new THREE.Color(0x0a381e), emissiveIntensity: 0.45 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(16, 0.95, 8.2), [fasciaMat, fasciaMat, roofMat, roofMat, fasciaMat, fasciaMat]);
    canopy.position.set(0, 5.6, 0);
    canopy.castShadow = !isSoftwareGl;
    st.add(canopy);
    // Red fuel pumps
    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xc22026, roughness: 0.35, metalness: 0.25 });
    for (const sx of [-3, 3]) {
      const pm = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.65, 0.55), pumpMat);
      pm.position.set(sx, 0.92, 0);
      st.add(pm);
    }
    group.add(st);
    // Solid collision boxes for petrol canopy columns & fuel pumps
    const stCos = Math.cos(-0.68);
    const stSin = Math.sin(-0.68);
    for (const sx of [-6, 0, 6]) {
      circles.push({ x: px + sx * stCos, z: pz - sx * stSin, r: 0.34 });
    }
    for (const sx of [-3, 3]) {
      boxes.push({ x: px + sx * stCos, z: pz - sx * stSin, cos: stCos, sin: stSin, halfW: 0.52, halfD: 0.38 });
    }
  }

  // ---- Directional Green Highway Road Signs ----
  const poleM = new THREE.MeshStandardMaterial({ color: 0x8d9298, metalness: 0.78, roughness: 0.38 });
  [
    { x: 14, z: 330, rot: 0, texIdx: 0 },
    { x: -12, z: -290, rot: Math.PI, texIdx: 1 },
    { x: 185, z: -24, rot: -Math.PI / 2, texIdx: 2 },
  ].forEach(({ x, z, rot, texIdx }) => {
    const sg = new THREE.Group();
    sg.position.set(x, -0.1, z);
    sg.rotation.y = rot;
    for (const px of [-1.4, 1.4]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 4.6, 10), poleM);
      p.position.set(px, 2.3, 0);
      sg.add(p);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 1.65, 0.12),
      new THREE.MeshStandardMaterial({ map: tex.signTextures[texIdx], roughness: 0.45, metalness: 0.12 })
    );
    board.position.set(0, 4.0, 0);
    sg.add(board);
    group.add(sg);
    for (const px of [-1.4, 1.4]) {
      circles.push({ x: x + px * Math.cos(rot), z: z - px * Math.sin(rot), r: 0.16 });
    }
  });

  // ---- Realistic Layered Alpha-Cutout Trees (Neem / Sheesham — NO sphere lollipops!) ----
  const treePositions: Array<{ x: number; z: number; scale: number; tint: number; rot: number }> = [];
  const hw = roads[0];
  for (let i = 0; i < 240; i++) {
    const u = i / 240;
    const p = hw.curve.getPointAt(u);
    const t = hw.curve.getTangentAt(u);
    const side = i % 2 === 0 ? 1 : -1;
    const off = side * (hw.width * 0.5 + 4.2 + rng() * 20);
    const tx = p.x - t.z * off;
    const tz = p.z + t.x * off;
    if (isOnRoad(tx, tz)) continue;
    treePositions.push({ x: tx, z: tz, scale: 0.92 + rng() * 0.65, tint: 0.82 + rng() * 0.34, rot: rng() * Math.PI * 2 });
  }
  // Street trees along Main Avenue & Test Track for dense optical flow!
  [roads[1], roads[5]].forEach((rd) => {
    for (let d = 16; d < rd.length - 16; d += 22) {
      const u = d / rd.length;
      const p = rd.curve.getPointAt(u);
      const t = rd.curve.getTangentAt(u);
      for (const sd of [-1, 1]) {
        const off = sd * (rd.width * 0.5 + 3.2 + rng() * 1.8);
        const tx = p.x - t.z * off;
        const tz = p.z + t.x * off;
        if (!isOnRoad(tx, tz)) {
          treePositions.push({ x: tx, z: tz, scale: 0.85 + rng() * 0.48, tint: 0.85 + rng() * 0.3, rot: rng() * Math.PI * 2 });
        }
      }
    }
  });

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3523, roughness: 0.96 });
  const leafCardMat = new THREE.MeshStandardMaterial({
    map: tex.foliageTex,
    alphaTest: 0.40,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.26, 4.1, 7), trunkMat, treePositions.length);
  const branchInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.105, 2.35, 6), trunkMat, treePositions.length * 2);
  const cardGeo = new THREE.PlaneGeometry(4.6, 3.9);
  const leafCardA = new THREE.InstancedMesh(cardGeo, leafCardMat, treePositions.length);
  const leafCardB = new THREE.InstancedMesh(cardGeo, leafCardMat, treePositions.length);
  const leafCardC = new THREE.InstancedMesh(cardGeo, leafCardMat, treePositions.length);
  const leafCardD = new THREE.InstancedMesh(cardGeo, leafCardMat, treePositions.length);

  const dummy = new THREE.Object3D();
  const colTmp = new THREE.Color();
  treePositions.forEach((tp, i) => {
    circles.push({ x: tp.x, z: tp.z, r: 0.28 * tp.scale });
    const hVar = 0.88 + rng() * 0.28;
    const wVar = 0.9 + rng() * 0.3;
    dummy.position.set(tp.x, 1.85 * tp.scale * hVar, tp.z);
    dummy.rotation.set((rng() - 0.5) * 0.05, tp.rot, (rng() - 0.5) * 0.07);
    dummy.scale.set(tp.scale, tp.scale * hVar, tp.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    // Secondary angled wooden branches for richer organic silhouette
    for (let br = 0; br < 2; br++) {
      const bAng = tp.rot + br * Math.PI + (rng() - 0.5) * 0.9;
      dummy.position.set(
        tp.x + Math.cos(bAng) * 0.42 * tp.scale,
        (2.85 + br * 0.35) * tp.scale * hVar,
        tp.z + Math.sin(bAng) * 0.42 * tp.scale
      );
      dummy.rotation.set(Math.sin(bAng) * 0.58, bAng, -Math.cos(bAng) * 0.58);
      dummy.scale.set(tp.scale, tp.scale * 0.95, tp.scale);
      dummy.updateMatrix();
      branchInst.setMatrixAt(i * 2 + br, dummy.matrix);
    }

    const greenShift = 0.86 + rng() * 0.26;
    colTmp.setRGB(0.84 * tp.tint, 0.96 * tp.tint * greenShift, 0.72 * tp.tint);
    leafCardA.setColorAt(i, colTmp);
    dummy.position.set(tp.x, 3.95 * tp.scale * hVar, tp.z);
    dummy.rotation.set(0.10, tp.rot, 0.02);
    dummy.scale.set(tp.scale * wVar, tp.scale, tp.scale * wVar);
    dummy.updateMatrix();
    leafCardA.setMatrixAt(i, dummy.matrix);

    leafCardB.setColorAt(i, colTmp.clone().multiplyScalar(0.88));
    dummy.rotation.set(-0.08, tp.rot + Math.PI / 3, 0.07);
    dummy.position.set(tp.x + Math.cos(tp.rot) * 0.38, 4.15 * tp.scale * hVar, tp.z + Math.sin(tp.rot) * 0.38);
    dummy.updateMatrix();
    leafCardB.setMatrixAt(i, dummy.matrix);

    leafCardC.setColorAt(i, colTmp.clone().multiplyScalar(1.06));
    dummy.rotation.set(0.14, tp.rot + (2 * Math.PI) / 3, -0.06);
    dummy.position.set(tp.x, 4.7 * tp.scale * hVar, tp.z);
    dummy.scale.set(tp.scale * wVar * 0.9, tp.scale * 0.86, tp.scale * wVar * 0.9);
    dummy.updateMatrix();
    leafCardC.setMatrixAt(i, dummy.matrix);

    leafCardD.setColorAt(i, colTmp.clone().multiplyScalar(0.96));
    dummy.rotation.set(Math.PI / 2 - 0.14, tp.rot + 0.5, 0.12);
    dummy.position.set(tp.x, 4.35 * tp.scale * hVar, tp.z);
    dummy.scale.set(tp.scale * wVar * 0.95, tp.scale * wVar * 0.95, tp.scale);
    dummy.updateMatrix();
    leafCardD.setMatrixAt(i, dummy.matrix);
  });
  [trunkInst, branchInst, leafCardA, leafCardB, leafCardC, leafCardD].forEach((im) => {
    im.castShadow = !isSoftwareGl;
    im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  });

  // Low desert scrub bushes scattered outside highway shoulders (grounds terrain naturally!)
  const bushCount = 190;
  const bushInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 1.15), leafCardMat, bushCount * 2);
  let bIdx = 0;
  for (let i = 0; i < bushCount; i++) {
    const u = rng();
    const p = hw.curve.getPointAt(u);
    const t = hw.curve.getTangentAt(u);
    const side = rng() > 0.5 ? 1 : -1;
    const off = side * (hw.width * 0.5 + 3.2 + rng() * 34);
    const bx = p.x - t.z * off;
    const bz = p.z + t.x * off;
    if (isOnRoad(bx, bz)) continue;
    const sc = 0.72 + rng() * 0.95;
    const rot = rng() * Math.PI;
    colTmp.setRGB(0.68 + rng() * 0.18, 0.74 + rng() * 0.18, 0.44 + rng() * 0.14);
    for (let k = 0; k < 2; k++) {
      bushInst.setColorAt(bIdx, colTmp);
      dummy.position.set(bx, 0.36 * sc, bz);
      dummy.rotation.set(0, rot + k * (Math.PI / 2), 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      bushInst.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  bushInst.count = bIdx;
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  decorGroup.add(bushInst);

  // Subtle rolling desert earthen berms / dunes beyond the highway ring for natural ground elevation
  const duneMat = new THREE.MeshStandardMaterial({ color: 0xa48c64, roughness: 0.98, metalness: 0.0 });
  const duneCount = 34;
  const duneInst = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), duneMat, duneCount);
  for (let i = 0; i < duneCount; i++) {
    const a = (i / duneCount) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    const rad = 490 + rng() * 145;
    const dx = Math.cos(a) * rad;
    const dz = Math.sin(a) * rad;
    dummy.position.set(dx, -1.5, dz);
    dummy.rotation.set(0, a + rng() * 1.4, 0);
    dummy.scale.set(38 + rng() * 58, 6 + rng() * 15, 22 + rng() * 34);
    dummy.updateMatrix();
    duneInst.setMatrixAt(i, dummy.matrix);
  }
  duneInst.instanceMatrix.needsUpdate = true;
  duneInst.computeBoundingSphere();
  group.add(duneInst);

  // ---- Pakistani Utility Poles & Sagging Overhead Power Lines along Main Avenue ----
  const wireMat = new THREE.LineBasicMaterial({ color: 0x16181c });
  const poleWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c5b58, roughness: 0.9 });
  const ave = roads[1];
  const prevPoleTop: THREE.Vector3[] = [];
  for (let d = 14; d < ave.length - 14; d += 26) {
    const u = d / ave.length;
    const p = ave.curve.getPointAt(u);
    const t = ave.curve.getTangentAt(u);
    const sideOff = ave.width * 0.5 + 1.15;
    const px = p.x - t.z * sideOff;
    const pz = p.z + t.x * sideOff;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8.2, 8), poleWoodMat);
    pole.position.set(px, 3.9, pz);
    group.add(pole);
    circles.push({ x: px, z: pz, r: 0.22 });
    const crossArm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), poleM);
    crossArm.position.set(px, 7.6, pz);
    crossArm.rotation.y = Math.atan2(-t.z, t.x);
    group.add(crossArm);

    const curTop = new THREE.Vector3(px, 7.65, pz);
    if (prevPoleTop.length > 0) {
      const prev = prevPoleTop[prevPoleTop.length - 1];
      if (prev.distanceTo(curTop) < 38) {
        for (const wOff of [-0.52, 0.52]) {
          const pts: THREE.Vector3[] = [];
          for (let s = 0; s <= 6; s++) {
            const k = s / 6;
            const sag = Math.sin(k * Math.PI) * 0.65;
            pts.push(new THREE.Vector3(
              THREE.MathUtils.lerp(prev.x, curTop.x, k) + wOff * 0.4,
              THREE.MathUtils.lerp(prev.y, curTop.y, k) - sag,
              THREE.MathUtils.lerp(prev.z, curTop.z, k) + wOff * 0.4
            ));
          }
          decorGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
        }
      }
    }
    prevPoleTop.push(curTop);
  }

  // ---- Roadside Iron Drainage Grates along Avenue & Residential Street ----
  const drainMat = new THREE.MeshStandardMaterial({ map: tex.drainTex, roughness: 0.85, metalness: 0.4 });
  const drainGeo = new THREE.PlaneGeometry(0.62, 0.96);
  const drainInst = new THREE.InstancedMesh(drainGeo, drainMat, 36);
  let drainI = 0;
  [roads[1], roads[2]].forEach((rd) => {
    for (let d = 24; d < rd.length - 20 && drainI < 36; d += 34) {
      const u = d / rd.length;
      const p = rd.curve.getPointAt(u);
      const t = rd.curve.getTangentAt(u);
      const side = drainI % 2 === 0 ? 1 : -1;
      const off = side * (rd.width * 0.5 - 0.55);
      dummy.position.set(p.x - t.z * off, getRoadHeight(p.x - t.z * off, p.z + t.x * off) + 0.02, p.z + t.x * off);
      dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(t.x, t.z));
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drainInst.setMatrixAt(drainI++, dummy.matrix);
    }
  });
  drainInst.count = drainI;
  drainInst.instanceMatrix.needsUpdate = true;
  drainInst.computeBoundingSphere();
  decorGroup.add(drainInst);

  // ---- Dense Highway Reflector Guide Posts (strong optical flow cue at 100+ km/h!) ----
  const guideMat = new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.45 });
  const guideReflMat = new THREE.MeshBasicMaterial({ color: 0xff9214 });
  const guideStep = 18;
  const gCount = Math.floor(hw.length / guideStep) * 2;
  const gPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.85, 0.08), guideMat, gCount);
  const gRefl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.14, 0.09), guideReflMat, gCount);
  let gi = 0;
  for (let d = 0; d < hw.length && gi < gCount; d += guideStep) {
    const u = d / hw.length;
    const p = hw.curve.getPointAt(u);
    const t = hw.curve.getTangentAt(u);
    const yaw = Math.atan2(t.x, t.z);
    for (const side of [-1, 1]) {
      if (gi >= gCount) break;
      const gx = p.x - t.z * side * (hw.width * 0.5 + 0.18);
      const gz = p.z + t.x * side * (hw.width * 0.5 + 0.18);
      dummy.position.set(gx, 0.45, gz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gPosts.setMatrixAt(gi, dummy.matrix);
      dummy.position.set(gx, 0.72, gz);
      dummy.updateMatrix();
      gRefl.setMatrixAt(gi, dummy.matrix);
      gi++;
    }
  }
  gPosts.count = gi;
  gRefl.count = gi;
  gPosts.instanceMatrix.needsUpdate = true;
  gRefl.instanceMatrix.needsUpdate = true;
  gPosts.computeBoundingSphere();
  gRefl.computeBoundingSphere();
  decorGroup.add(gPosts, gRefl);

  // ---- Test Track / Time Trial 0m–600m Distance Markers along outer edge of widened expressway (z = -165) ----
  tex.distanceSigns.forEach((dt, idx) => {
    const mx = -355 + idx * 100;
    const mz = -165 - roads[5].width * 0.5 - 2.6;
    const sg = new THREE.Group();
    sg.position.set(mx, 0, mz);
    sg.rotation.y = Math.PI / 2;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.8, 8), poleM);
    p.position.y = 1.4;
    sg.add(p);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 1.15, 0.08),
      new THREE.MeshStandardMaterial({ map: dt, roughness: 0.4 })
    );
    board.position.y = 2.6;
    sg.add(board);
    group.add(sg);
    circles.push({ x: mx, z: mz, r: 0.18 });
  });

  // ---- Tall Curved Highway Streetlights (denser for crisp speed flow!) ----
  const lampBulbs: THREE.MeshStandardMaterial[] = [];
  const lampLights: THREE.PointLight[] = [];
  const sharedBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4ad,
    emissive: new THREE.Color(0xffb44c),
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });
  lampBulbs.push(sharedBulbMat);

  const lampCount = 72;
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.115, 7.6, 8), poleM, lampCount);
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.11, 0.11), poleM, lampCount);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.16, 0.34), sharedBulbMat, lampCount);
  const lampPoolMat = new THREE.MeshBasicMaterial({
    map: tex.lampPoolTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lampPools = new THREE.InstancedMesh(new THREE.PlaneGeometry(14.5, 14.5), lampPoolMat, lampCount);

  for (let i = 0; i < lampCount; i++) {
    const u = i / lampCount;
    const p = hw.curve.getPointAt(u);
    const t = hw.curve.getTangentAt(u);
    const side = i % 2 === 0 ? 1 : -1;
    const off = side * (hw.width * 0.5 + 1.45);
    const lx = p.x - t.z * off;
    const lz = p.z + t.x * off;
    const yaw = Math.atan2(-t.z, t.x) + (side > 0 ? Math.PI : 0);

    dummy.position.set(lx, 3.65, lz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    circles.push({ x: lx, z: lz, r: 0.22 });

    dummy.position.set(lx - t.z * (-side * 0.85), 7.42, lz + t.x * (-side * 0.85));
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    const headX = lx - t.z * (-side * 1.6);
    const headZ = lz + t.x * (-side * 1.6);
    dummy.position.set(headX, 7.28, headZ);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);

    dummy.position.set(headX - t.z * (-side * 3.0), 0.06, headZ + t.x * (-side * 3.0));
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    lampPools.setMatrixAt(i, dummy.matrix);
  }
  [poles, arms, heads, lampPools].forEach((im) => {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  });

  // ---- Smooth Continuous Margalla-Inspired Horizon Ridge (NO cartoon cone pyramids!) ----
  const ridgeSeg = 96;
  const ridgeGeo = new THREE.CylinderGeometry(720, 820, 120, ridgeSeg, 6, true);
  const rPos = ridgeGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    if (vy > -50) {
      const a = Math.atan2(vz, vx);
      const tNorm = (vy + 60) / 120;
      const undul =
        Math.sin(a * 5 + 0.4) * 28 +
        Math.sin(a * 11 - 1.2) * 15 +
        Math.sin(a * 19 + 2.1) * 7;
      rPos.setY(i, Math.max(-18, -14 + tNorm * (42 + undul)));
    } else {
      rPos.setY(i, -18);
    }
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: 0x5c6860,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.BackSide,
  });
  group.add(new THREE.Mesh(ridgeGeo, ridgeMat));

  // ---- Heavy Live Multi-Class AI Traffic (64 Sculpted Vehicles via buildTraffic.ts) ----
  const vehicleFactory = createTrafficVehicleFactory(tex, isSoftwareGl);

  const carPalette = [0xf2f2f4, 0xc7c9cd, 0x22262e, 0xa81f26, 0x1e406d, 0xd4d0c5, 0x2f5233, 0x5c4738];
  const hwKinds: TrafficKind[] = ['sedan', 'suv', 'pickup', 'sedan', 'truck', 'van', 'cd70', 'cg125', 'bus', 'delivery', 'sedan', 'suv', 'pickup', 'rickshaw'];
  const cityKinds: TrafficKind[] = ['rickshaw', 'cd70', 'cg125', 'delivery', 'sedan', 'pickup', 'van', 'rickshaw', 'cd70'];
  const traffic: TrafficCar[] = [];
  const laneOffFor = (rd: RoadDef, lane: number) =>
    rd.kind === 'highway' ? rd.width * (0.115 + lane * 0.14) : rd.width * 0.24;

  const TOTAL_TRAFFIC = 64;
  for (let i = 0; i < TOTAL_TRAFFIC; i++) {
    const roadIdx = i < 34 ? 0 : i < 50 ? 5 : 1;
    const isHw = roadIdx === 0 || roadIdx === 5;
    const kind = isHw ? hwKinds[i % hwKinds.length] : cityKinds[i % cityKinds.length];
    const v = vehicleFactory.buildVehicle(kind, carPalette[i % carPalette.length]);
    group.add(v.group);

    const baseSpd =
      kind === 'bus' ? 14 + rng() * 4.5 :
      kind === 'truck' ? 12 + rng() * 4 :
      kind === 'rickshaw' ? 8 + rng() * 2.5 :
      kind === 'cd70' ? 11 + rng() * 3.5 :
      kind === 'delivery' ? 13 + rng() * 4 :
      kind === 'cg125' ? 16 + rng() * 6 :
      kind === 'van' ? 15 + rng() * 5 :
      kind === 'pickup' ? 17 + rng() * 6 :
      isHw ? 18 + rng() * 10 : 9 + rng() * 5;

    const lane = isHw ? i % 3 : 0;
    const rd = roads[roadIdx];
    const laneOffCur = laneOffFor(rd, lane);

    traffic.push({
      group: v.group,
      kind,
      roadIdx,
      u: (i * 0.067 + 0.03) % 1,
      speedMs: baseSpd,
      baseSpeedMs: baseSpd,
      dir: i % 2 === 0 ? 1 : -1,
      lane,
      laneOffCur,
      laneTarget: laneOffCur,
      changeCooldown: 1.5 + rng() * 5,
      halfW: v.halfW,
      halfL: v.halfL,
      x: 0,
      z: 0,
      wheels: v.wheels,
      wheelRadius: v.wheelRadius,
      headMat: v.headMat,
      tailMat: v.tailMat,
    });
  }

  function updateTraffic(
    dt: number,
    playerX: number,
    playerZ: number,
    nightMode: boolean,
    density = 1.0
  ): { activeCount: number; nearestDist: number } {
    const activeCount = Math.max(12, Math.min(traffic.length, Math.round(traffic.length * (0.48 + density * 0.36))));
    let nearestDist = 999;

    for (let i = 0; i < traffic.length; i++) {
      const c = traffic[i];
      if (i >= activeCount) {
        c.group.visible = false;
        c.x = -9999;
        c.z = -9999;
        continue;
      }
      c.group.visible = true;
      const road = roads[c.roadIdx];
      const isHw = road.kind === 'highway';
      const p = road.curve.getPointAt(c.u);
      const t = road.curve.getTangentAt(c.u).multiplyScalar(c.dir);

      // Spacing, braking & 3-lane overtaking AI on widened highways
      let targetSpd = c.baseSpeedMs;
      let blockedAhead = false;
      for (let j = 0; j < activeCount; j++) {
        if (i === j) continue;
        const o = traffic[j];
        if (o.roadIdx !== c.roadIdx || o.dir !== c.dir) continue;
        let du = (o.u - c.u) * c.dir;
        if (c.roadIdx === 0) {
          if (du < -0.5) du += 1;
          if (du > 0.5) du -= 1;
        }
        const aheadM = du * road.length;
        const latGap = Math.abs(o.laneOffCur - c.laneOffCur);
        if (aheadM > 0 && aheadM < o.halfL + c.halfL + 11.5 && latGap < o.halfW + c.halfW + 0.85) {
          blockedAhead = true;
          targetSpd = Math.min(targetSpd, Math.max(3, o.speedMs * 0.90));
        }
      }

      // Smooth multi-lane change to overtake slower vehicle ahead
      c.changeCooldown -= dt;
      if (isHw && blockedAhead && c.changeCooldown <= 0) {
        const candidates = [c.lane - 1, c.lane + 1].filter((l) => l >= 0 && l <= 2);
        for (const nextLane of candidates) {
          const nextOff = laneOffFor(road, nextLane);
          let clear = true;
          for (let j = 0; j < activeCount; j++) {
            if (i === j) continue;
            const o = traffic[j];
            if (o.roadIdx !== c.roadIdx || o.dir !== c.dir) continue;
            if (Math.abs(o.laneOffCur - nextOff) > 1.9) continue;
            let du = (o.u - c.u) * c.dir;
            if (c.roadIdx === 0) {
              if (du < -0.5) du += 1;
              if (du > 0.5) du -= 1;
            }
            if (Math.abs(du * road.length) < o.halfL + c.halfL + 10.5) {
              clear = false;
              break;
            }
          }
          if (clear) {
            c.lane = nextLane;
            c.laneTarget = nextOff;
            c.changeCooldown = 3.0 + rng() * 3.5;
            break;
          }
        }
      }

      c.laneOffCur += (c.laneTarget - c.laneOffCur) * Math.min(1, dt * 3.2);
      const cx = p.x + t.z * c.laneOffCur;
      const cz = p.z - t.x * c.laneOffCur;

      // Brake gently if player is directly in front
      const pDist = Math.hypot(cx + t.x * (c.halfL + 3.2) - playerX, cz + t.z * (c.halfL + 3.2) - playerZ);
      if (pDist < 4.5) targetSpd = 0;

      c.speedMs += (targetSpd - c.speedMs) * Math.min(1, dt * (targetSpd < c.speedMs ? 5.5 : 2.2));
      c.u += (c.dir * c.speedMs * dt) / road.length;
      if (c.roadIdx === 0) {
        c.u = (c.u + 1) % 1;
      } else {
        if (c.u > 0.96) {
          c.u = 0.96;
          c.dir = -1;
        } else if (c.u < 0.04) {
          c.u = 0.04;
          c.dir = 1;
        }
      }

      c.x = cx;
      c.z = cz;
      c.group.position.set(cx, getRoadHeight(cx, cz), cz);
      c.group.rotation.y = Math.atan2(-t.x, -t.z);
      const wheelSpin = (c.speedMs * dt) / Math.max(0.18, c.wheelRadius);
      for (let wi = 0; wi < c.wheels.length; wi++) {
        c.wheels[wi].rotation.x -= wheelSpin;
      }
      const braking = targetSpd < c.speedMs - 1.5;
      c.headMat.emissiveIntensity = nightMode ? 2.4 : 0.65;
      c.tailMat.emissiveIntensity = braking ? 3.2 : nightMode ? 1.5 : 0.55;

      const dToPlayer = Math.hypot(cx - playerX, cz - playerZ);
      if (dToPlayer < nearestDist) nearestDist = dToPlayer;
    }

    return { activeCount, nearestDist };
  }

  function setNightMode(night: boolean): void {
    sharedBulbMat.emissiveIntensity = night ? 2.8 : 0.45;
    lampPoolMat.opacity = night ? 0.52 : 0.0;
  }

  function setRainMode(rain: boolean): void {
    asphaltMat.roughness = rain ? 0.24 : 0.80;
    asphaltMat.metalness = rain ? 0.28 : 0.08;
    concreteMat.roughness = rain ? 0.42 : 0.94;
    asphaltMat.needsUpdate = true;
    concreteMat.needsUpdate = true;
  }

  function setEnvDetail(level: 'low' | 'medium' | 'high'): void {
    decorGroup.visible = level !== 'low';
  }

  return {
    group,
    roads,
    boxes,
    circles,
    traffic,
    lampBulbs,
    lampLights,
    getRoadHeight,
    getSurfaceKind,
    isOnRoad,
    isNearPothole,
    updateTraffic,
    setNightMode,
    setRainMode,
    setEnvDetail,
    dispose: () => {
      vehicleFactory.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
          const g = (obj as THREE.Mesh).geometry;
          if (g) geos.add(g);
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((x) => { if (x) mats.add(x); });
          else if (m) mats.add(m);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
