import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ParticleSystem } from './particles';
import {
  AnalogInputState,
  BikeConfig,
  CARB_SPECS,
  DamageState,
  EXHAUST_SPECS,
  GameModeId,
  GraphicsSettings,
  HudSnapshot,
  InputState,
  MenuScreen,
  POSES,
  PRISTINE_DAMAGE,
  SPROCKET_SPECS,
  SUPERMAN_POSE_ID,
  SUSPENSION_SPECS,
  TUNE_SPECS,
  TimeOfDay,
  WHEELIE_POSE_IDS,
  loadSavedStats,
  saveStats,
} from './types';
import { BIKE_MODELS, BikeModelSpec } from './bikes';
import { createTexturePack, TexturePack } from './textures';
import { buildHondaCG125, BikeRig, RiderKinematicsInput } from './buildBike';
import { buildWorld, WorldData } from './buildWorld';
import { CG125Audio } from './audio';
import { StreetLifeSystem } from './streetLife';

const RIDER_MASS_KG = 72;

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecLook = new THREE.Vector3();
const _vecExh = new THREE.Vector3();
const _vecExhDir = new THREE.Vector3();
const _exhQuat = new THREE.Quaternion();

const MotionBlurGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurAmount: { value: 0.0 },
    uWarmth: { value: 0.04 },
    uContrast: { value: 1.07 },
    uSat: { value: 1.08 },
    uVignette: { value: 0.24 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlurAmount;
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uSat;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.5);
      vec2 dir = vUv - center;
      float dist = length(dir);

      vec3 col;
      if (uBlurAmount > 0.0004) {
        // Keep central gauges & bike silhouette crisp; streak peripherals radially
        float mask = smoothstep(0.18, 0.72, dist);
        vec2 stepUv = dir * (uBlurAmount * mask * 0.2);
        vec3 acc = vec3(0.0);
        acc += texture2D(tDiffuse, vUv - stepUv * 2.0).rgb * 0.12;
        acc += texture2D(tDiffuse, vUv - stepUv).rgb * 0.22;
        acc += texture2D(tDiffuse, vUv).rgb * 0.32;
        acc += texture2D(tDiffuse, vUv + stepUv).rgb * 0.22;
        acc += texture2D(tDiffuse, vUv + stepUv * 2.0).rgb * 0.12;
        col = acc;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Subtle filmic warmth/cool split + contrast + saturation
      col.r *= (1.0 + uWarmth * 0.65);
      col.b *= (1.0 - uWarmth * 0.55);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, uSat);
      col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);

      // Gentle optical vignette
      float vig = 1.0 - smoothstep(0.42, 0.96, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class CG125Engine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private tex: TexturePack;
  private world: WorldData;
  private bike: BikeRig;
  private audio = new CG125Audio();

  private skyMesh: THREE.Mesh;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator;
  private envScene: THREE.Scene;
  private envSkyMat: THREE.MeshBasicMaterial;
  private envGroundMat: THREE.MeshBasicMaterial;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private particles: ParticleSystem;
  private streetLife: StreetLifeSystem;
  private prevWheelieAngle = 0;
  private rainLines: THREE.LineSegments;
  private rainPos: Float32Array;
  private resizeObserver: ResizeObserver | null = null;
  private resizeTimerId: number | null = null;
  private lastViewportW = 0;
  private lastViewportH = 0;

  private onHudUpdate: (snap: HudSnapshot) => void;
  private menuMode: MenuScreen = 'title';
  private gameMode: GameModeId = 'freeride';
  private settings: GraphicsSettings;
  private bikeConfig: BikeConfig;

  private input: InputState = {
    left: false,
    right: false,
    throttle: false,
    frontBrake: false,
    rearBrake: false,
    clutch: false,
    wheelie: false,
    superman: false,
    horn: false,
    reverse: false,
  };

  private analog: AnalogInputState = {
    steer: 0,
    throttle: 0,
    brake: 0,
    frontBrake: 0,
    rearBrake: 0,
    clutch: 0,
    leanBack: 0,
  };
  private clutchResponse = 1.0;
  private steerDeadZone = 0.08;
  private steerSensitivity = 1.0;
  private throttleSensitivity = 1.0;
  private brakeSensitivity = 1.0;
  private clutchSensitivity = 1.0;
  private clutchEnabled = true;

  // Vehicle simulation state
  private px = 0;
  private pz = 407;
  private yaw = -Math.PI / 2;
  private speed = 0;
  private accel = 0;
  private rpm = 0;
  private gear = 1;
  private engineOn = false;
  private startingEngine = false;
  private kickAnimTimer = 0;
  private shiftTapTimer = 0;
  private autoShiftCooldown = 0;
  private brakeHoldTimer = 0;
  private startTimer = 0;
  private throttle = 0;
  private smoothClutch = 0;
  private prevClutchPos = 0;
  private peakClutchRpm = 0;
  private clutchWheelieBoost = 0;
  private steerVis = 0;
  private steerAngle = 0;
  private roll = 0;
  private wheelieAngle = 0;
  private wheelieVel = 0;
  private wasClutch = false;
  private crashTimer = 0;
  private crashMessage = '';
  private noticeMessage = '';
  private noticeTimer = 0;
  private poseId = 0;
  private cameraMode: 0 | 1 | 2 = 0;
  private highBeam = false;
  private turnSignal: -1 | 0 | 1 = 0;
  private blinkTimer = 0;
  private lastBlinkOn = false;
  private wheelieTime = 0;
  private wheelieDist = 0;
  private bestWheelie = 0;
  private topSpeedKmh = 0;
  private odoM = 0;
  private crashCount = 0;
  private trialTimeS = 0;
  private trialDistM = 0;
  private safePos: [number, number, number] = [0, 407, -Math.PI / 2];
  private damage: DamageState = { ...PRISTINE_DAMAGE };
  private activeTrafficCount = 24;
  private nearTraffic = 0;
  private lastImpactMs = 0;
  private fuelPct = 0.86;
  private lowFuelWarned = false;
  private refuelCooldown = 0;
  private wasClutchPulledAudio = false;

  // Independent suspension
  private sus = [
    { y: 0, v: 0, g: 0 },
    { y: 0, v: 0, g: 0 },
  ];
  private thud = 0;
  private shake = 0;
  private lastPotholeSound = 0;
  private tuckDragFactor = 0;
  private readonly _riderInput: RiderKinematicsInput = {
    pose: POSES[0],
    dt: 0.016,
    speedRatio: 0,
    accel: 0,
    leanRoll: 0,
    steerAngle: 0,
    wheelieAngle: 0,
    frontSusVel: 0,
    rearSusVel: 0,
    frontOff: 0,
    rearOff: 0,
    frontBrake: 0,
    rearBrake: 0,
    shiftTap: 0,
    headMovement: 0.8,
    autoTuck: true,
    supermanActive: false,
    firstPerson: true,
  };

  // Orbit camera for title/garage
  private orbitYaw = 0.72;
  private orbitPitch = 0.18;
  private orbitDist = 3.0;
  private isDraggingOrbit = false;
  private lastDragX = 0;
  private lastDragY = 0;

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private physAcc = 0;
  private hudTimer = 0;
  private saveTimer = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private fpsDisplay = 60;
  private lastRenderedMs = 0;

  constructor(
    container: HTMLElement,
    initialSettings: GraphicsSettings,
    initialBikeConfig: BikeConfig,
    onHudUpdate: (snap: HudSnapshot) => void
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.bikeConfig = { ...initialBikeConfig };
    this.onHudUpdate = onHudUpdate;

    const saved = loadSavedStats();
    this.bestWheelie = saved.bestWheelieM;
    this.topSpeedKmh = saved.topSpeedKmh;
    this.odoM = saved.odometerM;
    this.crashCount = saved.crashCount;

    this.isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && initialSettings.quality !== 'low',
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.shadowMap.enabled = !this.isSoftwareGl && initialSettings.quality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    const { w, h } = this.getViewportSize();
    this.lastViewportW = w;
    this.lastViewportH = h;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.setSize(w, h, false);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xd4b592, 0.002);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(initialSettings.fov, w / h, 0.05, 2200);
    camera.rotation.order = 'YXZ';
    this.camera = camera;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envScene = new THREE.Scene();
    this.envSkyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
    this.envGroundMat = new THREE.MeshBasicMaterial({ color: 0x5c4732 });
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), this.envSkyMat);
    const envFloor = new THREE.Mesh(new THREE.CircleGeometry(19, 16), this.envGroundMat);
    envFloor.rotation.x = -Math.PI / 2;
    envFloor.position.y = -2.2;
    this.envScene.add(envDome, envFloor);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const aniso =
      initialSettings.textureQuality === 'high' && initialSettings.quality === 'ultra'
        ? maxAniso
        : initialSettings.textureQuality === 'high'
        ? Math.min(8, maxAniso)
        : initialSettings.textureQuality === 'medium'
        ? 4
        : 1;
    this.tex = createTexturePack(aniso);

    this.rebuildSkyEnv(this.tex.skyGolden, 0x5c4732);

    this.skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1100, 28, 18),
      new THREE.MeshBasicMaterial({ map: this.tex.skyGolden, side: THREE.BackSide, fog: false })
    );
    scene.add(this.skyMesh);

    this.hemiLight = new THREE.HemisphereLight(0xd9e8ff, 0x6b533b, 0.72);
    this.sunLight = new THREE.DirectionalLight(0xffdca8, 2.0);
    this.sunLight.castShadow = !this.isSoftwareGl && initialSettings.quality !== 'low';
    const initMaxTex = Math.min(4096, renderer.capabilities.maxTextureSize || 2048);
    const initShadowSz = this.isSoftwareGl ? 512 : initialSettings.quality === 'ultra' ? initMaxTex : 2048;
    this.sunLight.shadow.mapSize.set(initShadowSz, initShadowSz);
    // Tight frustum centered on player motorcycle for crisp spokes, forks & tank shadows
    this.sunLight.shadow.camera.left = -26;
    this.sunLight.shadow.camera.right = 26;
    this.sunLight.shadow.camera.top = 26;
    this.sunLight.shadow.camera.bottom = -26;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.022;
    scene.add(this.hemiLight, this.sunLight, this.sunLight.target);

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(renderer);
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(scene, camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.42, 0.90);
      this.composer.addPass(this.bloomPass);
      this.gradePass = new ShaderPass(MotionBlurGradeShader);
      this.composer.addPass(this.gradePass);
      this.composer.addPass(new SMAAPass());
      this.composer.addPass(new OutputPass());
    }

    // Subtle rain streak system (visible only in Rain mode!)
    const rainCount = 340;
    this.rainPos = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 18;
      const rz = (Math.random() - 0.5) * 44;
      const k = i * 6;
      this.rainPos[k] = rx;
      this.rainPos[k + 1] = ry;
      this.rainPos[k + 2] = rz;
      this.rainPos[k + 3] = rx;
      this.rainPos[k + 4] = ry - 0.65;
      this.rainPos[k + 5] = rz - 0.1;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({ color: 0xd0e4f5, transparent: true, opacity: 0.42 })
    );
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);

    this.world = buildWorld(this.tex, this.isSoftwareGl);
    scene.add(this.world.group);

    this.bike = buildHondaCG125(this.tex, initialBikeConfig, this.isSoftwareGl);
    scene.add(this.bike.root);
    this.particles = new ParticleSystem(this.tex);
    scene.add(this.particles.group);
    this.streetLife = new StreetLifeSystem(scene);
    this.audio.setExhaustStyle(initialBikeConfig.exhaust);
    this.audio.setSoundProfile(BIKE_MODELS[initialBikeConfig.modelId].soundProfile);

    this.spawnForMode('freeride');
    this.applySettings(initialSettings);
    this.applyTimeOfDay(initialSettings.timeOfDay);

    if (!this.isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }
    renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });
    renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    // Deferred resize sync catches Android WebView settling after immersive mode/rotation
    requestAnimationFrame(() => this.handleResize());
    this.resizeTimerId = window.setTimeout(() => this.handleResize(), 220);

    this.emitHud();
    this.lastTime = performance.now();
    this.scheduleNext();
  }

  private rebuildSkyEnv(skyTex: THREE.Texture, groundHex: number): void {
    this.envSkyMat.map = skyTex;
    this.envSkyMat.needsUpdate = true;
    this.envGroundMat.color.setHex(groundHex);
    const nextRT = this.pmrem.fromScene(this.envScene, 0.02);
    if (this.envRT) this.envRT.dispose();
    this.envRT = nextRT;
    this.scene.environment = nextRT.texture;
  }

  private getModelSpec(): BikeModelSpec {
    return BIKE_MODELS[this.bikeConfig.modelId];
  }

  private getGearRatios(): number[] {
    return this.getModelSpec().gearRatios;
  }

  public getMaxGears(): 4 | 5 | 6 {
    return this.getModelSpec().gears;
  }

  public setGameMode(mode: GameModeId): void {
    this.gameMode = mode;
    this.trialTimeS = 0;
    this.trialDistM = 0;
    this.spawnForMode(mode);
    if (mode === 'wheelie') {
      this.showNotice('Hold Space (PC) or WHEELIE (Android) to lift — release to lower smoothly!', 3.6);
    } else if (mode === 'timetrial') {
      this.showNotice('Time Trial on Expressway — start engine & push flat out!', 3.0);
    } else if (mode === 'highway') {
      this.showNotice('Highway Cruise — watch concrete barriers & traffic', 2.6);
    }
    this.emitHud();
  }

  private spawnForMode(mode: GameModeId): void {
    if (mode === 'wheelie') {
      // Dedicated wide straightaway with potholes & clear sightline
      this.px = -238;
      this.pz = 165;
      this.yaw = -Math.PI / 2;
    } else if (mode === 'timetrial') {
      // Straight widened Test Track starting at 0m marker lined with 100m..600m boards (right of median!)
      this.px = -355;
      this.pz = -161.2;
      this.yaw = -Math.PI / 2;
    } else if (mode === 'highway') {
      // Sweeping dark-tarmac 6-lane Highway Ring flanked by streetlights & reflector guide posts
      const hw = this.world.roads[0];
      const u = 0.56;
      const p = hw.curve.getPointAt(u);
      const t = hw.curve.getTangentAt(u);
      this.px = p.x - t.z * 5.8;
      this.pz = p.z + t.x * 5.8;
      this.yaw = Math.atan2(-t.x, -t.z);
    } else {
      // Free Ride spawns right on the detailed Pakistani Main Avenue with houses, shops, wires & trees!
      const ave = this.world.roads[1];
      const u = 0.20;
      const p = ave.curve.getPointAt(u);
      const t = ave.curve.getTangentAt(u);
      this.px = p.x - t.z * 1.9;
      this.pz = p.z + t.x * 1.9;
      this.yaw = Math.atan2(-t.x, -t.z);
    }
    this.safePos = [this.px, this.pz, this.yaw];
    this.speed = 0;
    this.accel = 0;
    this.wheelieAngle = 0;
    this.prevWheelieAngle = 0;
    this.wheelieVel = 0;
    this.roll = 0;
    this.steerVis = 0;
    this.crashTimer = 0;
    this.crashMessage = '';
    this.gear = 0; // Authentic Neutral when stopped
    this.rpm = this.engineOn ? 1400 : 0;
    this.autoShiftCooldown = 0;
    this.brakeHoldTimer = 0;
    this.trialTimeS = 0;
    this.trialDistM = 0;
    this.particles.reset();
    this.bike.root.position.set(this.px, this.world.getRoadHeight(this.px, this.pz), this.pz);
    this.bike.root.rotation.y = this.yaw;
    const tInfo = this.world.updateTraffic(
      0,
      this.px,
      this.pz,
      this.settings.timeOfDay === 'night',
      this.settings.trafficDensity
    );
    this.activeTrafficCount = tInfo.activeCount;
    this.nearTraffic = Math.max(0, 1 - tInfo.nearestDist / 26);
  }

  public startEngineKick(): void {
    if (this.engineOn || this.startingEngine) return;
    this.audio.unlock();
    this.startingEngine = true;
    this.kickAnimTimer = 0.52;
    const willStart = Math.random() < 0.85; // authentic 85% first-kick start chance!
    this.audio.kickStartSound(willStart);
    this.startTimer = willStart ? 0.45 : 0.35;
    this.showNotice(willStart ? 'Kicking over...' : 'Missed — kick again!', 1.0);
    window.setTimeout(() => {
      if (this.disposed) return;
      if (willStart) {
        this.engineOn = true;
        this.rpm = 1480;
        this.bike.exhaustTip.getWorldPosition(_vecExh);
        this.getExhaustDirection(_vecExhDir);
        this.particles.emitKickSmoke(_vecExh.x, _vecExh.y, _vecExh.z, _vecExhDir.x, _vecExhDir.y, _vecExhDir.z, true);
        this.showNotice('Engine running! Shift up (E) and ride.', 2.0);
      }
      this.startingEngine = false;
      this.emitHud();
    }, this.startTimer * 1000);
  }

  public startEngineElectric(): void {
    const spec = this.getModelSpec();
    if (!spec.hasSelfStart) {
      this.startEngineKick();
      return;
    }
    if (this.engineOn || this.startingEngine) return;
    this.audio.unlock();
    this.startingEngine = true;
    this.audio.electricStartSound();
    this.showNotice('Starter motor cranking...', 1.0);
    window.setTimeout(() => {
      if (this.disposed) return;
      this.engineOn = true;
      this.rpm = spec.idleRpm;
      this.startingEngine = false;
      this.bike.exhaustTip.getWorldPosition(_vecExh);
      this.getExhaustDirection(_vecExhDir);
      this.particles.emitKickSmoke(_vecExh.x, _vecExh.y, _vecExh.z, _vecExhDir.x, _vecExhDir.y, _vecExhDir.z, false);
      this.showNotice('Self-start engaged! Shift up (E) to roll.', 1.9);
      this.emitHud();
    }, 580);
  }

  public killEngine(): void {
    this.engineOn = false;
    this.startingEngine = false;
    this.rpm = 0;
    this.showNotice('Kill switch OFF — engine stopped', 1.4);
    this.emitHud();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private getViewportSize(): { w: number; h: number } {
    const rect = this.container.getBoundingClientRect();
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round(rect.width || this.container.clientWidth || vv?.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || this.container.clientHeight || vv?.height || window.innerHeight));
    return { w, h };
  }

  private handleOrientationChange = (): void => {
    this.handleResize();
    if (this.resizeTimerId !== null) {
      window.clearTimeout(this.resizeTimerId);
    }
    this.resizeTimerId = window.setTimeout(() => this.handleResize(), 180);
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const { w, h } = this.getViewportSize();
    const nextAspect = w / h;
    if (
      w === this.lastViewportW &&
      h === this.lastViewportH &&
      Math.abs(this.camera.aspect - nextAspect) < 0.0005
    ) {
      return;
    }
    this.lastViewportW = w;
    this.lastViewportH = h;
    this.camera.aspect = nextAspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.updatePixelRatio();
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.menuMode === 'garage' || this.menuMode === 'title' || this.menuMode === 'bikes') {
      this.isDraggingOrbit = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingOrbit) return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.orbitYaw -= dx * 0.008;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.04, 0.85);
  };

  private handlePointerUp = (): void => {
    this.isDraggingOrbit = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.menuMode === 'garage' || this.menuMode === 'bikes') {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.002, 1.9, 5.2);
    }
  };

  private updatePixelRatio(): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const qScale =
      this.settings.quality === 'low'
        ? 0.72
        : this.settings.quality === 'medium'
        ? 1.0
        : this.settings.quality === 'high'
        ? Math.min(window.devicePixelRatio, 1.5)
        : Math.min(window.devicePixelRatio, 2.0);
    const pr = Math.max(0.55, Math.min(2.0, qScale * this.settings.resolutionScale));
    this.renderer.setPixelRatio(pr);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
    }
  }

  public applySettings(next: GraphicsSettings): void {
    const prevTime = this.settings.timeOfDay;
    const prevShadow = this.settings.shadowQuality;
    const prevAuto = this.settings.autoTransmission;
    this.settings = { ...next };
    this.camera.fov = next.fov;
    this.camera.far = Math.round(1400 + next.renderDistance * 900);
    this.camera.updateProjectionMatrix();
    this.audio.setVolumes(next.engineVolume, next.effectsVolume, next.ambientVolume);
    this.updatePixelRatio();

    const wantShadow = !this.isSoftwareGl && next.quality !== 'low';
    this.renderer.shadowMap.enabled = wantShadow;
    this.sunLight.castShadow = wantShadow;
    if ((prevShadow !== next.shadowQuality || !this.sunLight.shadow.map) && wantShadow) {
      const maxSz = Math.min(4096, this.renderer.capabilities.maxTextureSize || 2048);
      const sz =
        next.quality === 'ultra' && next.shadowQuality === 'high'
          ? maxSz
          : next.shadowQuality === 'high'
          ? 2048
          : next.shadowQuality === 'medium'
          ? 1024
          : 512;
      this.sunLight.shadow.mapSize.set(sz, sz);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    this.world.setEnvDetail(next.envDetail);
    this.particles.setQuality(
      next.quality === 'low' ? 0.35 : next.quality === 'medium' ? 0.72 : next.quality === 'high' ? 1.0 : 1.25
    );
    if (this.bloomPass) {
      this.bloomPass.enabled = next.quality !== 'low';
    }

    const reflIntensity =
      next.quality === 'ultra' && next.reflectionQuality === 'high'
        ? 1.42
        : next.reflectionQuality === 'high'
        ? 1.28
        : next.reflectionQuality === 'medium'
        ? 0.98
        : 0.52;
    this.scene.environmentIntensity = reflIntensity;

    const fog = this.scene.fog as THREE.FogExp2;
    const baseFog =
      next.timeOfDay === 'rain' ? 0.0034 :
      next.timeOfDay === 'night' ? 0.0028 :
      next.timeOfDay === 'overcast' ? 0.0026 :
      next.timeOfDay === 'morning' ? 0.0018 :
      next.timeOfDay === 'day' ? 0.0014 : 0.0016;
    fog.density = baseFog / Math.max(0.65, next.renderDistance);

    if (prevTime !== next.timeOfDay) {
      this.applyTimeOfDay(next.timeOfDay);
    }
    if (prevAuto !== next.autoTransmission) {
      this.showNotice(next.autoTransmission ? 'Automatic Transmission' : 'Manual Gearbox + Clutch', 1.5);
    }
    if (next.autoTransmission && this.gear === 0 && this.engineOn) {
      this.gear = 1;
    }
  }

  public applyTimeOfDay(tod: TimeOfDay): void {
    const mat = this.skyMesh.material as THREE.MeshBasicMaterial;
    const fog = this.scene.fog as THREE.FogExp2;
    const isRain = tod === 'rain';
    const isNight = tod === 'night';
    this.rainLines.visible = isRain;
    this.world.setRainMode(isRain);
    this.world.setNightMode(isNight);

    if (tod === 'morning') {
      mat.map = this.tex.skyMorning;
      this.sunLight.color.setHex(0xffe1bd);
      this.sunLight.intensity = 1.95;
      this.hemiLight.color.setHex(0xb8d8f5);
      this.hemiLight.groundColor.setHex(0x635548);
      this.hemiLight.intensity = 0.78;
      fog.color.setHex(0xd4c8c0);
      fog.density = 0.0018;
      this.bike.headlightBeam.intensity = this.highBeam ? 3.2 : 1.0;
      this.bike.headlightLensMat.emissiveIntensity = this.highBeam ? 2.0 : 0.65;
      this.renderer.toneMappingExposure = 1.03;
      this.rebuildSkyEnv(this.tex.skyMorning, 0x635548);
      if (this.bloomPass) this.bloomPass.strength = 0.24;
      if (this.gradePass) {
        this.gradePass.uniforms.uWarmth.value = 0.025;
        this.gradePass.uniforms.uContrast.value = 1.06;
        this.gradePass.uniforms.uSat.value = 1.06;
        this.gradePass.uniforms.uVignette.value = 0.20;
      }
    } else if (tod === 'day') {
      mat.map = this.tex.skyDay;
      this.sunLight.color.setHex(0xfff3d8);
      this.sunLight.intensity = 2.35;
      this.hemiLight.color.setHex(0xc4e0ff);
      this.hemiLight.groundColor.setHex(0x6e604c);
      this.hemiLight.intensity = 0.82;
      fog.color.setHex(0xc9dae6);
      fog.density = 0.0013;
      this.bike.headlightBeam.intensity = this.highBeam ? 1.8 : 0;
      this.bike.headlightLensMat.emissiveIntensity = this.highBeam ? 1.7 : 0.3;
      this.renderer.toneMappingExposure = 1.04;
      this.rebuildSkyEnv(this.tex.skyDay, 0x6e604c);
      if (this.bloomPass) this.bloomPass.strength = 0.22;
      if (this.gradePass) {
        this.gradePass.uniforms.uWarmth.value = 0.015;
        this.gradePass.uniforms.uContrast.value = 1.06;
        this.gradePass.uniforms.uSat.value = 1.08;
        this.gradePass.uniforms.uVignette.value = 0.20;
      }
    } else if (tod === 'overcast') {
      mat.map = this.tex.skyOvercast;
      this.sunLight.color.setHex(0xd6dfe6);
      this.sunLight.intensity = 1.05;
      this.hemiLight.color.setHex(0xbcc6d0);
      this.hemiLight.groundColor.setHex(0x52524c);
      this.hemiLight.intensity = 0.88;
      fog.color.setHex(0xb0bcc4);
      fog.density = 0.0025;
      this.bike.headlightBeam.intensity = this.highBeam ? 3.2 : 1.0;
      this.bike.headlightLensMat.emissiveIntensity = this.highBeam ? 2.0 : 0.75;
      this.renderer.toneMappingExposure = 1.00;
      this.rebuildSkyEnv(this.tex.skyOvercast, 0x52524c);
      if (this.bloomPass) this.bloomPass.strength = 0.20;
      if (this.gradePass) {
        this.gradePass.uniforms.uWarmth.value = -0.025;
        this.gradePass.uniforms.uContrast.value = 1.05;
        this.gradePass.uniforms.uSat.value = 0.94;
        this.gradePass.uniforms.uVignette.value = 0.24;
      }
    } else if (tod === 'rain') {
      mat.map = this.tex.skyNight;
      this.sunLight.color.setHex(0x9fb8cf);
      this.sunLight.intensity = 0.82;
      this.hemiLight.color.setHex(0x748ca6);
      this.hemiLight.groundColor.setHex(0x363b40);
      this.hemiLight.intensity = 0.78;
      fog.color.setHex(0x697887);
      fog.density = 0.0033;
      this.bike.headlightBeam.intensity = this.highBeam ? 6.5 : 3.2;
      this.bike.headlightLensMat.emissiveIntensity = this.highBeam ? 2.6 : 1.4;
      this.renderer.toneMappingExposure = 1.04;
      this.rebuildSkyEnv(this.tex.skyOvercast, 0x363b40);
      if (this.bloomPass) this.bloomPass.strength = 0.30;
      if (this.gradePass) {
        this.gradePass.uniforms.uWarmth.value = -0.05;
        this.gradePass.uniforms.uContrast.value = 1.09;
        this.gradePass.uniforms.uSat.value = 0.92;
        this.gradePass.uniforms.uVignette.value = 0.28;
      }
    } else if (tod === 'night') {
      mat.map = this.tex.skyNight;
      this.sunLight.color.setHex(0x7592c4);
      this.sunLight.intensity = 0.48;
      this.hemiLight.color.setHex(0x283a58);
      this.hemiLight.groundColor.setHex(0x1b1612);
      this.hemiLight.intensity = 0.48;
      fog.color.setHex(0x121924);
      fog.density = 0.0027;
      this.bike.headlightBeam.intensity = this.highBeam ? 10.2 : 5.8;
      this.bike.headlightLensMat.emissiveIntensity = this.highBeam ? 3.2 : 1.9;
      this.renderer.toneMappingExposure = 1.12;
      this.rebuildSkyEnv(this.tex.skyNight, 0x1b1612);
      if (this.bloomPass) this.bloomPass.strength = 0.38;
      if (this.gradePass) {
        this.gradePass.uniforms.uWarmth.value = -0.04;
        this.gradePass.uniforms.uContrast.value = 1.10;
        this.gradePass.uniforms.uSat.value = 1.06;
        this.gradePass.uniforms.uVignette.value = 0.30;
      }
    } else {
      // Golden Hour — warm sunlit key light contrasting cool sky bounce
      mat.map = this.tex.skyGolden;
      this.sunLight.color.setHex(0xffc77d);
      this.sunLight.intensity = 2.28;
      this.hemiLight.color.setHex(0xa8c6e0);
      this.hemiLight.groundColor.setHex(0x523f2c);
      this.hemiLight.intensity = 0.68;
      fog.color.setHex(0xd4b592);
      fog.density = 0.0015;
      this.bike.headlightBeam.intensity = this.highBeam ? 3.8 : 1.5;
      this.bike.headlightLensMat.emissiveIntensity = this.highBeam ? 2.2 : 0.85;
      this.renderer.toneMappingExposure = 1.04;
      this.rebuildSkyEnv(this.tex.skyGolden, 0x5c4732);
      if (this.bloomPass) this.bloomPass.strength = 0.26;
      if (this.gradePass) {
        this.gradePass.uniforms.uWarmth.value = 0.05;
        this.gradePass.uniforms.uContrast.value = 1.08;
        this.gradePass.uniforms.uSat.value = 1.12;
        this.gradePass.uniforms.uVignette.value = 0.24;
      }
    }
    mat.needsUpdate = true;
  }

  public applyBikeConfig(cfg: BikeConfig): void {
    this.bikeConfig = { ...cfg };
    this.bike.applyConfig(cfg);
    this.audio.setExhaustStyle(cfg.exhaust);
    this.audio.setSoundProfile(this.getModelSpec().soundProfile);
    const maxG = this.getMaxGears();
    if (this.gear > maxG) this.gear = maxG;
    this.emitHud();
  }

  public repairBike(): void {
    this.damage = { ...PRISTINE_DAMAGE };
    this.bike.applyDamage(this.damage);
    this.fuelPct = 1.0;
    this.lowFuelWarned = false;
    this.crashTimer = 0;
    this.crashMessage = '';
    this.showNotice('Repaired & refueled to showroom condition', 1.8);
    this.emitHud();
  }

  public recoverFromCrash(): void {
    this.crashTimer = 0;
    this.crashMessage = '';
    this.px = this.safePos[0];
    this.pz = this.safePos[1];
    this.yaw = this.safePos[2];
    this.speed = 0;
    this.wheelieAngle = 0;
    this.wheelieVel = 0;
    this.roll = 0;
    this.steerVis = 0;
    this.autoShiftCooldown = 0;
    this.brakeHoldTimer = 0;
    this.bike.resetRiderSprings();
    this.showNotice('Recovered upright onto road', 1.4);
    this.emitHud();
  }

  public setMenuMode(mode: MenuScreen): void {
    this.menuMode = mode;
    this.audio.setPaused(mode === 'paused');
    if (mode === 'playing') {
      this.audio.unlock();
      if (!this.engineOn) {
        const spec = this.getModelSpec();
        this.showNotice(
          spec.hasSelfStart
            ? 'Engine off — press Self-Start (K) to fire up!'
            : 'Engine off — press Kick-Start (K) to start!',
          3.2
        );
      }
    } else if (mode === 'garage' || mode === 'bikes') {
      this.orbitYaw = mode === 'bikes' ? 0.65 : 0.85;
      this.orbitPitch = 0.16;
      this.orbitDist = mode === 'bikes' ? 3.15 : 2.85;
      this.wheelieAngle = 0;
      this.roll = 0;
    }
    this.emitHud();
  }

  public setInputKey(key: keyof InputState, value: boolean): void {
    if (value) this.audio.unlock();
    this.input[key] = value;
  }

  public setAnalogInput(partial: Partial<AnalogInputState>): void {
    if (
      (partial.throttle !== undefined && partial.throttle > 0.05) ||
      (partial.clutch !== undefined && partial.clutch > 0.05) ||
      (partial.brake !== undefined && partial.brake > 0.05)
    ) {
      this.audio.unlock();
    }
    if (partial.steer !== undefined) this.analog.steer = THREE.MathUtils.clamp(partial.steer, -1, 1);
    if (partial.throttle !== undefined) this.analog.throttle = THREE.MathUtils.clamp(partial.throttle, 0, 1);
    if (partial.brake !== undefined) this.analog.brake = THREE.MathUtils.clamp(partial.brake, 0, 1);
    if (partial.frontBrake !== undefined) this.analog.frontBrake = THREE.MathUtils.clamp(partial.frontBrake, 0, 1);
    if (partial.rearBrake !== undefined) this.analog.rearBrake = THREE.MathUtils.clamp(partial.rearBrake, 0, 1);
    if (partial.clutch !== undefined) this.analog.clutch = THREE.MathUtils.clamp(partial.clutch, 0, 1);
    if (partial.leanBack !== undefined) this.analog.leanBack = THREE.MathUtils.clamp(partial.leanBack, 0, 1);
  }

  public setControlTuning(tuning: {
    clutchEnabled: boolean;
    clutchResponse: number;
    steerDeadZone: number;
    steerSensitivity: number;
    throttleSensitivity: number;
    brakeSensitivity: number;
    clutchSensitivity: number;
  }): void {
    this.clutchEnabled = tuning.clutchEnabled;
    this.clutchResponse = THREE.MathUtils.clamp(tuning.clutchResponse, 0.5, 2.0);
    this.steerDeadZone = THREE.MathUtils.clamp(tuning.steerDeadZone, 0.02, 0.25);
    this.steerSensitivity = THREE.MathUtils.clamp(tuning.steerSensitivity, 0.5, 1.8);
    this.throttleSensitivity = THREE.MathUtils.clamp(tuning.throttleSensitivity, 0.5, 1.8);
    this.brakeSensitivity = THREE.MathUtils.clamp(tuning.brakeSensitivity, 0.5, 1.8);
    this.clutchSensitivity = THREE.MathUtils.clamp(tuning.clutchSensitivity, 0.5, 1.8);
  }

  public clearInputs(): void {
    this.input = {
      left: false,
      right: false,
      throttle: false,
      frontBrake: false,
      rearBrake: false,
      clutch: false,
      wheelie: false,
      superman: false,
      horn: false,
      reverse: false,
    };
    this.analog = {
      steer: 0,
      throttle: 0,
      brake: 0,
      frontBrake: 0,
      rearBrake: 0,
      clutch: 0,
      leanBack: 0,
    };
  }

  private getExhaustDirection(out: THREE.Vector3): THREE.Vector3 {
    this.bike.pitchGroup.getWorldQuaternion(_exhQuat);
    return out.set(0.05, 0.14, 1.0).normalize().applyQuaternion(_exhQuat);
  }

  public shiftUp(): void {
    this.audio.unlock();
    if (this.settings.autoTransmission) {
      this.showNotice('Switch to Manual mode for shifting', 1.6);
      return;
    }
    const maxG = this.getMaxGears();
    if (this.gear < maxG) {
      const spec = this.getModelSpec();
      const rpmRatio = this.rpm / Math.max(1, spec.redlineRpm);
      if (this.engineOn && rpmRatio > 0.62) {
        this.bike.exhaustTip.getWorldPosition(_vecExh);
        this.getExhaustDirection(_vecExhDir);
        this.particles.emitShiftPop(
          _vecExh.x,
          _vecExh.y,
          _vecExh.z,
          _vecExhDir.x,
          _vecExhDir.y,
          _vecExhDir.z,
          Math.min(1, (rpmRatio - 0.52) * 2.0),
          this.bikeConfig.exhaust
        );
      }
      this.gear++;
      this.shiftTapTimer = 0.22;
      this.audio.shiftClick();
      this.emitHud();
    }
  }

  public shiftDown(): void {
    this.audio.unlock();
    if (this.settings.autoTransmission) {
      this.showNotice('Switch to Manual mode for shifting', 1.6);
      return;
    }
    const minG = this.speed < 0.6 ? -1 : 0;
    if (this.gear > minG) {
      this.gear--;
      this.shiftTapTimer = 0.22;
      this.audio.shiftClick();
      this.emitHud();
    }
  }

  public cyclePose(): void {
    this.poseId = (this.poseId + 1) % POSES.length;
    const p = POSES[this.poseId];
    if (p.minSpeedMs && this.speed < p.minSpeedMs) {
      this.showNotice(`${p.name} engages above 27 km/h`, 2.0);
    } else {
      this.showNotice(`Pose: ${p.name}`, 1.3);
    }
    this.emitHud();
  }

  public cycleWheeliePose(): void {
    const idx = WHEELIE_POSE_IDS.indexOf(this.poseId);
    const nextIdx = (idx + 1) % WHEELIE_POSE_IDS.length;
    this.poseId = WHEELIE_POSE_IDS[nextIdx];
    const p = POSES[this.poseId];
    this.showNotice(`Wheelie Position: ${p.name}`, 1.4);
    this.emitHud();
  }

  public toggleSuperman(): void {
    if (this.poseId === SUPERMAN_POSE_ID) {
      this.poseId = 0;
      this.showNotice('Seated riding', 1.1);
    } else {
      this.poseId = SUPERMAN_POSE_ID;
      if (this.speed < 7.5) this.showNotice('Superman tucks smoothly above 27 km/h', 2.0);
      else this.showNotice('Superman tuck — low drag, smooth balance', 1.6);
    }
    this.emitHud();
  }

  public toggleCamera(): void {
    this.cameraMode = ((this.cameraMode + 1) % 3) as 0 | 1 | 2;
    const names = ['Cockpit View', 'Chase View', 'Low Action View'];
    this.showNotice(names[this.cameraMode], 1.2);
    this.emitHud();
  }

  public toggleHighBeam(): void {
    this.highBeam = !this.highBeam;
    this.applyTimeOfDay(this.settings.timeOfDay);
    this.showNotice(this.highBeam ? 'High Beam ON' : 'Low Beam', 1.1);
  }

  public setTurnSignal(dir: -1 | 0 | 1): void {
    this.turnSignal = this.turnSignal === dir ? 0 : dir;
  }

  public respawn(): void {
    this.spawnForMode(this.gameMode);
    this.bike.resetRiderSprings();
    this.showNotice('Bike reset to road', 1.3);
    this.emitHud();
  }

  private showNotice(msg: string, dur: number): void {
    this.noticeMessage = msg;
    this.noticeTimer = dur;
  }

  private applyImpactDamage(severity: number, sideHint = 0): void {
    const s = THREE.MathUtils.clamp(severity, 0, 1);
    const guardFactor = this.bikeConfig.crashGuard ? 0.65 : 1.0;
    const add = (cur: number, amt: number) => Math.min(100, Math.round(cur + amt));
    this.damage.headlight = add(this.damage.headlight, s * (sideHint === 0 ? 52 : 24));
    this.damage.indicators = add(this.damage.indicators, s * 46);
    this.damage.mirrors = add(this.damage.mirrors, s * 48 * guardFactor);
    this.damage.handlebars = add(this.damage.handlebars, s * 34);
    this.damage.mudguards = add(this.damage.mudguards, s * 42);
    this.damage.tank = add(this.damage.tank, s * 28 * guardFactor);
    this.damage.sideCovers = add(this.damage.sideCovers, s * 32 * guardFactor);
    this.damage.exhaust = add(this.damage.exhaust, s * 35);
    this.damage.overall = Math.round(
      (this.damage.tank +
        this.damage.headlight +
        this.damage.indicators +
        this.damage.mirrors +
        this.damage.handlebars +
        this.damage.exhaust +
        this.damage.mudguards +
        this.damage.sideCovers) /
        8
    );
    this.bike.applyDamage(this.damage);
  }

  private triggerFall(reason: string, severity = 0.65): void {
    if (this.crashTimer > 0) return;
    this.crashTimer = 2.6;
    this.crashCount++;
    this.crashMessage = reason;
    this.applyImpactDamage(severity, Math.sign(this.roll));
    this.audio.crashSound(severity);
    this.emitHud();
  }

  private resolveOBB(
    x: number,
    z: number,
    bx: number,
    bz: number,
    cos: number,
    sin: number,
    hw: number,
    hd: number,
    rad: number
  ): { nx: number; nz: number; pen: number } | null {
    const dx = x - bx;
    const dz = z - bz;
    // Transform into box local space
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const ex = hw + rad;
    const ez = hd + rad;
    if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) return null;
    const px = ex - Math.abs(lx);
    const pz = ez - Math.abs(lz);
    let nLocalX = 0;
    let nLocalZ = 0;
    let pen = 0;
    if (px < pz) {
      nLocalX = lx >= 0 ? 1 : -1;
      pen = px;
    } else {
      nLocalZ = lz >= 0 ? 1 : -1;
      pen = pz;
    }
    // Transform normal back to world space
    return {
      nx: nLocalX * cos + nLocalZ * sin,
      nz: -nLocalX * sin + nLocalZ * cos,
      pen,
    };
  }

  private resolveCollisions(
    x: number,
    z: number,
    bikeRadius = 0.44
  ): { x: number; z: number; hit: boolean; nx: number; nz: number; maxPen: number } {
    let rx = x;
    let rz = z;
    let hit = false;
    let accNx = 0;
    let accNz = 0;
    let maxPen = 0;

    for (let iter = 0; iter < 3; iter++) {
      let iterHit = false;
      for (const b of this.world.boxes) {
        const res = this.resolveOBB(rx, rz, b.x, b.z, b.cos, b.sin, b.halfW, b.halfD, bikeRadius);
        if (res && res.pen > 0.001) {
          rx += res.nx * res.pen;
          rz += res.nz * res.pen;
          accNx += res.nx;
          accNz += res.nz;
          if (res.pen > maxPen) maxPen = res.pen;
          hit = true;
          iterHit = true;
        }
      }
      for (const c of this.world.circles) {
        const dx = rx - c.x;
        const dz = rz - c.z;
        const minR = c.r + bikeRadius;
        const d2 = dx * dx + dz * dz;
        if (d2 < minR * minR) {
          const d = Math.max(0.0001, Math.sqrt(d2));
          const nx = dx / d;
          const nz = dz / d;
          const pen = minR - d;
          rx += nx * pen;
          rz += nz * pen;
          accNx += nx;
          accNz += nz;
          if (pen > maxPen) maxPen = pen;
          hit = true;
          iterHit = true;
        }
      }
      for (const t of this.world.traffic) {
        if (!t.group.visible) continue;
        const a = t.group.rotation.y;
        const res = this.resolveOBB(rx, rz, t.x, t.z, Math.cos(a), Math.sin(a), t.halfW, t.halfL, bikeRadius * 0.9);
        if (res && res.pen > 0.001) {
          rx += res.nx * res.pen;
          rz += res.nz * res.pen;
          accNx += res.nx;
          accNz += res.nz;
          if (res.pen > maxPen) maxPen = res.pen;
          hit = true;
          iterHit = true;
        }
      }
      if (!iterHit) break;
    }

    const nLen = Math.hypot(accNx, accNz);
    return {
      x: rx,
      z: rz,
      hit,
      nx: nLen > 0.0001 ? accNx / nLen : 0,
      nz: nLen > 0.0001 ? accNz / nLen : 0,
      maxPen,
    };
  }

  private stepPhysics(dt: number): void {
    const spec = this.getModelSpec();
    const supermanHold = this.input.superman;
    const desiredPoseIdx = supermanHold ? SUPERMAN_POSE_ID : this.poseId;
    const supermanActive = desiredPoseIdx === SUPERMAN_POSE_ID && this.speed >= (POSES[SUPERMAN_POSE_ID].minSpeedMs ?? 7.5);
    const pose = POSES[desiredPoseIdx === SUPERMAN_POSE_ID && !supermanActive ? 0 : desiredPoseIdx];

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const surface = this.world.getSurfaceKind(this.px, this.pz);
    const onRoad = surface !== 'dirt';
    const rainGrip = this.settings.timeOfDay === 'rain' ? 0.80 : 1.0;
    const tyreGrip = this.bikeConfig.tyre === 'sport' ? 1.06 : this.bikeConfig.tyre === 'dual' ? 0.96 : this.bikeConfig.tyre === 'narrow' ? 0.92 : 1.0;
    const grip = (onRoad ? (surface === 'lane' || surface === 'street' ? 0.90 : 1.0) : 0.56) * rainGrip * spec.gripFactor * tyreGrip;

    const carbSpec = CARB_SPECS[this.bikeConfig.carburetor];
    const sprocketSpec = SPROCKET_SPECS[this.bikeConfig.sprocket];
    const suspSpec = SUSPENSION_SPECS[this.bikeConfig.suspension];

    // Combine digital keyboard/button inputs with progressive analog mobile controls
    const rawAnalogThr = Math.min(1, this.analog.throttle * this.throttleSensitivity);
    const rawThrInput = Math.max(this.input.throttle ? 1 : 0, rawAnalogThr);
    const rawAnalogFrontBrk = Math.min(1, Math.max(this.analog.frontBrake, this.analog.brake * 0.65) * this.brakeSensitivity);
    const rawAnalogRearBrk = Math.min(1, Math.max(this.analog.rearBrake, this.analog.brake * 0.85) * this.brakeSensitivity);
    const frontBrakeInput = Math.max(this.input.frontBrake ? 1 : 0, rawAnalogFrontBrk);
    const rearBrakeInput = Math.max(this.input.rearBrake ? 1 : 0, rawAnalogRearBrk);

    // Hold S/Down briefly while stopped (or hold G / REV button) to engage Reverse gear smoothly
    if (rearBrakeInput > 0.35 && rawThrInput < 0.08 && Math.abs(this.speed) < 0.42 && this.crashTimer <= 0) {
      this.brakeHoldTimer += dt;
    } else if (rearBrakeInput <= 0.35 || rawThrInput >= 0.08) {
      this.brakeHoldTimer = 0;
    }
    const wantReverse =
      this.crashTimer <= 0 &&
      rawThrInput < 0.08 &&
      this.speed <= 0.45 &&
      (this.input.reverse || (this.gear === -1 && rearBrakeInput > 0.15) || this.brakeHoldTimer > 0.26);

    const prevThrottle = this.throttle;
    const wantThr = this.engineOn && this.crashTimer <= 0 ? rawThrInput : 0;
    // Smooth, realistic throttle ramp so small inputs don't lunge the bike forward
    const thrRate = wantThr > this.throttle ? 3.8 * carbSpec.throttleResp : 9.0;
    this.throttle = THREE.MathUtils.lerp(this.throttle, wantThr, Math.min(1, dt * thrRate));

    // Smooth exit from Reverse when pressing throttle forward
    if (this.gear === -1 && (wantThr > 0.1 || (!wantReverse && this.speed >= -0.05))) {
      this.gear = this.settings.autoTransmission ? 1 : wantThr > 0.1 ? 1 : 0;
      this.shiftTapTimer = 0.18;
    } else if (wantReverse && this.gear !== -1 && this.speed <= 0.22) {
      this.gear = -1;
      this.shiftTapTimer = 0.16;
      this.audio.shiftClick();
    }

    const ratios = this.getGearRatios();
    const maxG = this.getMaxGears();
    const tuneSpec = TUNE_SPECS[this.bikeConfig.tune];
    const exhaustSpec = EXHAUST_SPECS[this.bikeConfig.exhaust];
    const totalMass = spec.weightKg + RIDER_MASS_KG;
    const powerMult = tuneSpec.torqueMult * exhaustSpec.torqueMult * carbSpec.torqueMult;

    // Automatic transmission shifting with cooldown & RPM ratio drop (prevents skipping straight to top gear!)
    this.autoShiftCooldown = Math.max(0, this.autoShiftCooldown - dt);
    if (this.engineOn && this.settings.autoTransmission && !this.input.clutch && this.gear >= 0 && !wantReverse) {
      if (this.gear === 0 && this.throttle > 0.22) {
        this.gear = 1;
        this.shiftTapTimer = 0.2;
        this.autoShiftCooldown = 0.45;
        this.audio.shiftClick();
      } else if (this.speed < 1.8 && this.throttle < 0.08 && this.gear > 1) {
        this.gear = 1;
        this.autoShiftCooldown = 0.35;
      } else if (this.autoShiftCooldown <= 0 && this.gear > 0) {
        const curRatio = (ratios[this.gear] ?? 0) * sprocketSpec.ratioMult;
        const wheelRpmNow = (Math.max(0, this.speed) / (2 * Math.PI * spec.wheelRadiusR)) * 60 * curRatio;
        if (
          this.gear < maxG &&
          this.throttle > 0.25 &&
          this.wheelieAngle < 0.08 &&
          this.rpm > spec.redlineRpm * 0.84 &&
          wheelRpmNow >= spec.redlineRpm * 0.72
        ) {
          const nextRatio = (ratios[this.gear + 1] ?? curRatio) * sprocketSpec.ratioMult;
          this.gear++;
          this.rpm = Math.max(spec.idleRpm, this.rpm * (nextRatio / Math.max(0.01, curRatio)));
          this.shiftTapTimer = 0.2;
          this.autoShiftCooldown = 0.55;
          this.audio.shiftClick();
        } else if (this.gear > 1 && wheelRpmNow < spec.redlineRpm * 0.34) {
          const prevRatio = (ratios[this.gear - 1] ?? curRatio) * sprocketSpec.ratioMult;
          const lowerRpm = wheelRpmNow * (prevRatio / Math.max(0.01, curRatio));
          if (lowerRpm < spec.redlineRpm * 0.78) {
            this.gear--;
            this.rpm = Math.max(spec.idleRpm, lowerRpm);
            this.shiftTapTimer = 0.2;
            this.autoShiftCooldown = 0.42;
            this.audio.shiftClick();
          }
        }
      }
    }

    // Progressive clutch simulation (0 = fully engaged, 0.25..0.75 = slip/friction zone, 1 = fully disengaged)
    const rawClutchTarget =
      this.clutchEnabled && !this.settings.autoClutch
        ? Math.max(this.input.clutch ? 1 : 0, Math.min(1, this.analog.clutch * this.clutchSensitivity))
        : 0;
    const clutchSlew = (rawClutchTarget > this.smoothClutch ? 11.5 : 8.5) * this.clutchResponse;
    this.smoothClutch = THREE.MathUtils.lerp(this.smoothClutch, rawClutchTarget, Math.min(1, dt * clutchSlew));
    if (this.smoothClutch < 0.01) this.smoothClutch = 0;
    if (this.smoothClutch > 0.99) this.smoothClutch = 1;
    const clutchEngaged = THREE.MathUtils.clamp(1 - THREE.MathUtils.smoothstep(this.smoothClutch, 0.12, 0.88), 0, 1);
    const clutch = this.smoothClutch > 0.82;
    const clutchPulledAudio = this.smoothClutch > 0.34;
    if (clutchPulledAudio !== this.wasClutchPulledAudio && this.menuMode === 'playing') {
      this.audio.clutchClick(clutchPulledAudio);
    }
    this.wasClutchPulledAudio = clutchPulledAudio;

    const gearRatio = this.gear > 0 ? (ratios[this.gear] ?? 0) * sprocketSpec.ratioMult : 0;
    const wheelRpm = this.gear > 0 ? (Math.max(0, this.speed) / (2 * Math.PI * spec.wheelRadiusR)) * 60 * gearRatio : 0;

    let engineTorque = 0;
    const peakRpm = spec.redlineRpm * 0.72;
    const torqueAt = (r: number) => Math.max(0, spec.torqueNm * 1.15 - Math.pow((r - peakRpm) / (spec.redlineRpm * 0.44), 2) * (spec.torqueNm * 0.32));

    // Progressive throttle curve: gentle low-end bite for cruising/speed checks, full pull when held
    const effThrottle = this.throttle * (0.42 + 0.58 * this.throttle);

    if (this.engineOn) {
      if (this.gear > 0 && clutchEngaged > 0.04) {
        const freeTargetRpm = spec.idleRpm + this.throttle * (spec.redlineRpm - spec.idleRpm);
        const lockedTargetRpm =
          wheelRpm > spec.idleRpm + 500
            ? wheelRpm
            : Math.max(wheelRpm, spec.idleRpm + this.throttle * 3800);
        // Smooth friction blend across the half-clutch zone (authentic launch feel)
        const blendedTarget = THREE.MathUtils.lerp(freeTargetRpm, lockedTargetRpm, clutchEngaged);
        const rpmRate = wheelRpm > spec.idleRpm + 500 ? THREE.MathUtils.lerp(6.5, 19.0, clutchEngaged) : 6.4;
        this.rpm = THREE.MathUtils.lerp(this.rpm, blendedTarget, Math.min(1, dt * rpmRate));

        const baseTorque =
          wheelRpm > spec.idleRpm + 500
            ? torqueAt(this.rpm) * effThrottle * powerMult - (1 - this.throttle) * (this.rpm / 3500) * 1.4
            : torqueAt(this.rpm) * effThrottle * powerMult;
        // Slip torque transfer scales smoothly with progressive clutch engagement
        engineTorque = baseTorque * clutchEngaged;
      } else if (this.gear === -1 && wantReverse) {
        this.rpm = THREE.MathUtils.lerp(this.rpm, spec.idleRpm + 1150, dt * 5.0);
      } else {
        this.rpm = THREE.MathUtils.lerp(this.rpm, spec.idleRpm + this.throttle * (spec.redlineRpm - spec.idleRpm), dt * (this.throttle > 0.4 ? 6.2 : 3.0));
      }
      if (this.rpm > spec.redlineRpm + 300) {
        this.rpm = spec.redlineRpm;
        engineTorque = 0;
      }
    } else {
      this.rpm = THREE.MathUtils.lerp(this.rpm, 0, dt * 5);
    }

    // Track peak RPM held while clutch is pulled in for authentic clutch-pop wheelie launch
    if (this.smoothClutch > 0.50 && this.engineOn) {
      this.peakClutchRpm = Math.max(this.peakClutchRpm, this.rpm);
    } else if (this.smoothClutch < 0.15) {
      this.peakClutchRpm = THREE.MathUtils.lerp(this.peakClutchRpm, 0, dt * 4.5);
    }

    // Authentic clutch-release wheelie impulse:
    // Triggers when player builds RPM with clutch pulled, picks gear 1–3, and releases clutch rapidly with throttle.
    // Normal flat throttle without clutch release NEVER lifts the front wheel.
    const clutchDropRate = (this.prevClutchPos - this.smoothClutch) / Math.max(0.001, dt);
    if (
      this.engineOn &&
      this.gear > 0 &&
      this.gear <= 3 &&
      this.crashTimer <= 0 &&
      this.prevClutchPos > 0.36 &&
      this.smoothClutch <= 0.36 &&
      clutchDropRate > 0.75 &&
      this.peakClutchRpm > spec.redlineRpm * 0.52 &&
      this.throttle > 0.32 &&
      rearBrakeInput < 0.25 &&
      frontBrakeInput < 0.1
    ) {
      const rpmRatio = THREE.MathUtils.clamp(
        (this.peakClutchRpm - spec.redlineRpm * 0.46) / (spec.redlineRpm * 0.52),
        0.15,
        1.0
      );
      const gearMult = this.gear === 1 ? 1.0 : this.gear === 2 ? 0.80 : 0.55;
      const poseMult = pose.wheelieLiftMult ?? 1.0;
      const snapMult = THREE.MathUtils.clamp(clutchDropRate / 2.2, 0.55, 1.35);
      const popImpulse = rpmRatio * gearMult * poseMult * snapMult * sprocketSpec.ratioMult * 2.25;
      this.wheelieVel += popImpulse;
      this.clutchWheelieBoost = Math.min(1.0, this.clutchWheelieBoost + rpmRatio * 0.85);
      this.speed += 0.28 * rpmRatio;
      this.rpm *= 0.80;
      this.peakClutchRpm = 0;
      this.audio.shiftClick();
    }
    this.clutchWheelieBoost = Math.max(0, this.clutchWheelieBoost - dt * (this.throttle > 0.25 ? 0.45 : 1.6));
    if (rearBrakeInput > 0.25 || frontBrakeInput > 0.2 || this.smoothClutch > 0.65) {
      this.clutchWheelieBoost = 0;
    }

    // Legacy direct clutch-pop boost when holding Wheelie button
    if (
      this.engineOn &&
      this.wasClutch &&
      !clutch &&
      this.input.wheelie &&
      this.gear > 0 &&
      this.gear <= 2 &&
      this.rpm > 4500 &&
      this.speed > 0.6 &&
      this.speed < 20 &&
      this.crashTimer <= 0
    ) {
      const kick = (((this.rpm - 4000) / 5600) * 1.45) / Math.sqrt(this.gear);
      this.wheelieVel += kick;
      this.speed += 0.25;
      this.rpm *= 0.82;
      this.audio.shiftClick();
    }
    this.wasClutch = clutch;
    this.prevClutchPos = this.smoothClutch;

    const driveForce = ((engineTorque * gearRatio) / spec.wheelRadiusR) * Math.min(1.15, grip) * 0.98;
    const frontBrake = frontBrakeInput;
    const rearBrake = rearBrakeInput;
    const cbsFront = spec.hasCBS ? rearBrake * 0.28 : 0;
    const effFront = Math.min(1, frontBrake + cbsFront);
    const tuckAeroMult = supermanActive ? 1.0 : 1.0 - 0.12 * this.tuckDragFactor;
    const aeroDrag = pose.dragArea * tuckAeroMult * tuneSpec.dragMult * this.speed * Math.abs(this.speed) * 0.78;
    const rollingRes = Math.abs(this.speed) > 0.05 ? Math.sign(this.speed) * (onRoad ? 19 : 84) : 0;

    // Slight top-speed drag if handlebar severely bent
    const dmgSpeedPenalty = (this.damage.handlebars / 100) * 6 + (this.damage.exhaust / 100) * 4;
    const maxCapMs = Math.max(
      12,
      (spec.topSpeedKmh + tuneSpec.topSpeedBonusKmh + sprocketSpec.topSpeedDeltaKmh + (supermanActive ? 9 : 0) - dmgSpeedPenalty) / 3.6
    );
    const capFactor = this.speed > maxCapMs - 1.5 ? Math.max(0, (maxCapMs + 1.5 - this.speed) / 3) : 1;

    if (wantReverse && !frontBrake) {
      // Realistic low-speed reverse gear / walk-back control (max ~9.4 km/h)
      const maxRevMs = this.engineOn ? 2.6 : 1.7;
      const revTarget = -maxRevMs * Math.min(1.0, Math.max(0.7, grip));
      this.accel = THREE.MathUtils.clamp((revTarget - this.speed) * 3.8, -4.5, 4.5);
      this.speed = THREE.MathUtils.clamp(this.speed + this.accel * dt, -maxRevMs, 0.45);
    } else if (this.speed < 0) {
      // Stop smoothly when releasing reverse or braking while moving backward
      const revStop = (frontBrake * 6.5 + 3.2) * dt;
      this.accel = 3.2;
      this.speed = Math.min(0, this.speed + revStop);
    } else {
      const brakeDecel = this.speed > 0.05 ? (effFront * spec.frontBrakePower + rearBrake * spec.rearBrakePower) * Math.min(1.15, grip) : 0;
      this.accel = ((driveForce * capFactor) - aeroDrag - rollingRes) / totalMass - brakeDecel;
      this.speed = Math.max(0, this.speed + this.accel * dt);
    }
    if (this.crashTimer > 0) this.speed *= 1 - dt * 2.4;

    const speedKmh = Math.abs(this.speed) * 3.6;
    if (this.speed > 0 && speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    // ---- DELIBERATE-ONLY WHEELIE PHYSICS ----
    // Normal throttle, acceleration, speed, and bumps NEVER lift the front wheel.
    // Wheelies activate ONLY via:
    // (1) Holding Space (PC) or WHEELIE button (Android), OR
    // (2) Authentic clutch-pop launch (build RPM + release clutch + throttle in gear 1-3).
    const diff = this.settings.difficulty;
    const assistBalance = diff === 'beginner' ? 0.72 : diff === 'normal' ? 0.36 : 0.12;
    const poseLiftMult = pose.wheelieLiftMult ?? 1.0;
    const poseTargetRad = ((pose.wheelieTargetDeg ?? 28) * Math.PI) / 180;
    const r = Math.hypot(pose.cgForward, pose.cgHeight);
    const phi = this.wheelieAngle + Math.atan2(pose.cgHeight, pose.cgForward);

    const activeClutchWheelie = this.clutchWheelieBoost > 0.08 && this.throttle > 0.22;
    const sustainingWheelie = this.input.wheelie || (activeClutchWheelie && this.wheelieAngle > 0.05);

    // High-speed aero nose-down naturally settles wheelie past ~68 km/h
    const highSpeedSettle = this.speed > 19.0 ? Math.pow((this.speed - 19.0) / 10, 1.4) * (sustainingWheelie ? 1.3 : 4.2) : 0;

    // Gravity always pulls the front wheel down to the road unless deliberately wheelieing
    const gravityReturn = -9.81 * r * Math.cos(phi);
    let netTorque =
      gravityReturn -
      rearBrake * 11.4 -
      frontBrake * 5.8 -
      highSpeedSettle;

    const canWheelie =
      this.engineOn &&
      this.gear > 0 &&
      this.crashTimer <= 0 &&
      rearBrake < 0.25 &&
      frontBrake < 0.1 &&
      ((this.input.wheelie && this.speed > 1.0) || activeClutchWheelie);

    if (canWheelie) {
      // Smooth, controllable lift scaled by throttle, gear, clutch-pop momentum & rider pose balance point
      const thrFactor = this.input.wheelie ? 0.86 + 0.34 * this.throttle : 0.55 + 0.65 * this.throttle * this.clutchWheelieBoost;
      const speedFade = this.speed < 20 ? 1.0 : Math.max(0.32, 1 - (this.speed - 20) / 28);
      const gearFade = this.gear <= 2 ? 1.0 : this.gear === 3 ? 0.82 : 0.64;
      const angleFade = Math.max(0.18, 1 - this.wheelieAngle / 0.96);
      const torqueLift = r * Math.min(5.2, Math.max(0, driveForce / totalMass)) * Math.sin(phi) * 0.44 * poseLiftMult;
      netTorque += 9.81 * r * Math.cos(phi) * 1.12 * thrFactor * speedFade * gearFade * angleFade * Math.min(1.18, poseLiftMult) + torqueLift;

      // Active balance window matched to the rider's selected wheelie position (Seated / Lean-Back / Standing / Tail / Stunt)
      if (this.wheelieAngle > 0.14) {
        const targetAngle = Math.min(0.84, poseTargetRad * 0.82 + this.throttle * 0.18 + this.analog.leanBack * 0.12);
        const err = targetAngle - this.wheelieAngle;
        netTorque += err * (7.8 * assistBalance + 2.4);
        if (this.wheelieAngle > 0.92 && diff === 'beginner') {
          netTorque -= (this.wheelieAngle - 0.92) * 20;
        }
      }
    } else if (this.wheelieAngle > 0) {
      // Released wheelie/throttle or braked: smoothly lower front wheel back to asphalt
      netTorque -= 4.2 + Math.max(0, this.wheelieVel) * 4.5;
    }

    this.wheelieVel += (netTorque / (r * r + 0.18)) * dt;
    const damp = sustainingWheelie ? 2.6 + assistBalance * 1.2 : 3.8;
    this.wheelieVel *= Math.max(0, 1 - dt * damp);
    // Clamp descent speed on normal release so the front wheel sets down softly without slamming
    if (!sustainingWheelie && this.wheelieVel < -1.45) {
      this.wheelieVel = -1.45;
    }
    this.wheelieAngle += this.wheelieVel * dt;

    if (this.wheelieAngle <= 0 || this.speed < 0) {
      if (this.wheelieVel < -2.1) {
        this.thud = 0.7;
        this.sus[0].v -= Math.min(1.8, Math.abs(this.wheelieVel) * 0.32);
        this.audio.potholeThud(Math.min(0.85, Math.abs(this.wheelieVel) / 4.5));
        if (diff === 'pro' && this.wheelieVel < -4.8) {
          this.triggerFall('Hard landing — ease off throttle gently!', 0.45);
        }
      }
      this.wheelieAngle = 0;
      this.wheelieVel = 0;
    }
    const loopLimit = diff === 'beginner' ? 1.18 : 1.24;
    if (this.wheelieAngle > loopLimit) {
      if (diff === 'beginner') {
        this.wheelieAngle = loopLimit - 0.04;
        this.wheelieVel = -0.6;
        this.showNotice('Tip: tap Rear Brake (S/↓) to drop nose!', 1.4);
      } else {
        this.wheelieAngle = loopLimit;
        this.triggerFall('Looped out! Feather the rear brake.', 0.72);
      }
    }

    // ---- STABLE STEERING, ANALOG JOYSTICK DEAD ZONE & SUPERMAN HANDLING ----
    const rawSteerAbs = Math.abs(this.analog.steer);
    const deadSteer =
      rawSteerAbs <= this.steerDeadZone
        ? 0
        : Math.sign(this.analog.steer) * Math.min(1, ((rawSteerAbs - this.steerDeadZone) / Math.max(0.05, 1 - this.steerDeadZone)) * this.steerSensitivity);
    const digitalSteer = (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0);
    const steerTarget = Math.abs(deadSteer) > 0.01 ? deadSteer : digitalSteer;
    this.steerVis = THREE.MathUtils.lerp(this.steerVis, steerTarget, dt * (steerTarget !== 0 ? 3.2 * this.settings.cameraSensitivity : 7.0));
    const steerAuthority = supermanActive ? 0.78 : 1.0;
    this.steerAngle = ((this.steerVis * 0.56) / (1 + (this.speed * this.speed) / 62)) * steerAuthority;

    let yawRate = ((this.speed * Math.tan(this.steerAngle)) / spec.wheelbase) * (this.wheelieAngle > 0.14 ? 0.62 : 1.0);
    const maxYaw = (9.2 * Math.min(1.15, grip) * pose.stability) / Math.max(Math.abs(this.speed), 1);

    if (diff === 'pro' && this.speed > 20 && Math.abs(yawRate) > maxYaw * 1.1 && !onRoad) {
      this.triggerFall('Lost tire grip on loose shoulder!', 0.55);
    }
    yawRate = THREE.MathUtils.clamp(yawRate, -maxYaw, maxYaw);
    this.yaw += yawRate * dt;

    const targetRoll = THREE.MathUtils.clamp(Math.atan((this.speed * yawRate) / 9.81), -0.78, 0.78) + (desiredPoseIdx === 5 ? 0.06 : 0);
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, dt * 7.2);

    // Move & resolve smooth push-out / bounce / wall-slide collisions (never snaps back to safePos on scrapes!)
    const prevPx = this.px;
    const prevPz = this.pz;
    const candX = this.px + fx * this.speed * dt;
    const candZ = this.pz + fz * this.speed * dt;
    if (this.crashTimer <= 0) {
      const col = this.resolveCollisions(candX, candZ, 0.46);
      if (col.hit) {
        const vx = fx * this.speed;
        const vz = fz * this.speed;
        const vn = -(vx * col.nx + vz * col.nz); // positive when moving INTO obstacle
        // Project velocity onto wall tangent so barriers & car sides slide naturally!
        const signDir = this.speed >= 0 ? 1 : -1;
        const tangX = vx + col.nx * Math.max(0, vn);
        const tangZ = vz + col.nz * Math.max(0, vn);
        const tangSpeed = Math.hypot(tangX, tangZ);

        if (col.maxPen > 1.35) {
          this.px = this.safePos[0];
          this.pz = this.safePos[1];
          this.yaw = this.safePos[2];
          this.speed = 0;
        } else {
          this.px = col.x + col.nx * 0.025;
          this.pz = col.z + col.nz * 0.025;
        }

        if (vn > 6.8) {
          const sev = THREE.MathUtils.clamp((vn - 5) / 22, 0.30, 1.0);
          this.triggerFall(
            vn > 17 ? 'High-speed crash! Bike damaged.' : 'Hard impact with solid obstacle!',
            sev
          );
          this.speed = -signDir * Math.min(2.2, vn * 0.16);
        } else {
          // Gentle scrape or low-speed bump: slide along barrier/vehicle instead of teleporting!
          this.speed = signDir * tangSpeed * (vn > 2.2 ? 0.62 : 0.90);
          if (vn > 1.8 && performance.now() - this.lastImpactMs > 300) {
            this.lastImpactMs = performance.now();
            this.audio.potholeThud(Math.min(0.95, 0.45 + vn / 10));
            this.applyImpactDamage(Math.min(0.14, vn * 0.02), Math.sign(this.roll));
            this.showNotice(vn > 4.2 ? 'Bumped obstacle — watch clearance!' : 'Scraped barrier', 1.1);
          }
          // Slightly nudge nose away from barrier for smooth recovery
          const cross = fx * col.nz - fz * col.nx;
          this.yaw += cross * Math.min(0.08, vn * 0.015);
        }
      } else {
        this.px = candX;
        this.pz = candZ;
      }
    } else {
      this.px = candX;
      this.pz = candZ;
    }

    // World outer safety boundary
    const distOrigin = Math.hypot(this.px, this.pz);
    if (distOrigin > 540) {
      this.px *= 540 / distOrigin;
      this.pz *= 540 / distOrigin;
      this.yaw += Math.PI * 0.25 * dt;
    }

    const stepDist = Math.hypot(this.px - prevPx, this.pz - prevPz);
    this.odoM += stepDist;
    if (this.gameMode === 'timetrial' && this.speed > 0.5) {
      this.trialTimeS += dt;
      this.trialDistM += stepDist;
    }

    // Independent front & rear wheel suspension using active bike stiffness/damping
    const wheelOffsets: Array<[number, number]> = [
      [spec.wheelbase * 0.51, 0],
      [-spec.wheelbase * 0.49, 1],
    ];
    let hitHole = 0;
    for (const [offset, idx] of wheelOffsets) {
      const s = this.sus[idx];
      const wx = this.px + fx * offset;
      const wz = this.pz + fz * offset;
      const roadH = this.world.getRoadHeight(wx, wz);
      s.g = idx === 0 && this.wheelieAngle > 0.03 ? s.y : roadH;
      s.v += ((s.g - s.y) * (spec.suspStiffness * suspSpec.stiffMult) - s.v * (spec.suspDamping * suspSpec.dampMult)) * dt;
      s.y += s.v * dt;
      const ph = this.world.isNearPothole(wx, wz);
      if (ph > 0.1) hitHole = Math.max(hitHole, ph);
      if (Math.abs(s.g - s.y) > 0.03 && this.speed > 3.5 && performance.now() - this.lastPotholeSound > 240) {
        this.lastPotholeSound = performance.now();
        this.thud = 0.65;
        this.audio.potholeThud(Math.min(0.9, this.speed / 26 + ph * 0.4));
      }
    }

    if (hitHole > 0.15 && this.speed > 4) {
      this.steerAngle += Math.sin(performance.now() * 0.05) * 0.024 * hitHole;
    }

    this.thud = Math.max(0, this.thud - dt * 3.0);
    this.shake = ((Math.abs(this.sus[0].v) + Math.abs(this.sus[1].v)) * 0.34 + (onRoad ? 0 : this.speed * 0.008) + hitHole * 0.22) * this.settings.cameraShake;

    if (this.wheelieAngle > 0.13 && this.crashTimer <= 0) {
      this.wheelieTime += dt;
      this.wheelieDist += this.speed * dt;
      if (this.wheelieDist > this.bestWheelie) this.bestWheelie = this.wheelieDist;
    } else if (this.wheelieAngle < 0.03) {
      this.wheelieTime = 0;
      this.wheelieDist = 0;
    }

    if (this.crashTimer > 0) {
      this.crashTimer -= dt;
      if (this.crashTimer <= 0) {
        this.crashTimer = 0;
        this.crashMessage = '';
        this.px = this.safePos[0];
        this.pz = this.safePos[1];
        this.yaw = this.safePos[2];
        this.speed = 0;
        this.wheelieAngle = 0;
        this.wheelieVel = 0;
        this.roll = 0;
        this.steerVis = 0;
      }
    } else if (onRoad && this.wheelieAngle < 0.03 && this.speed > 2) {
      if (Math.floor(this.odoM / 8) !== Math.floor((this.odoM - this.speed * dt) / 8)) {
        this.safePos = [this.px, this.pz, this.yaw];
      }
    }

    // Gentle realistic fuel burn + automatic refill at PAK PETROL (315, -318)
    if (this.engineOn && this.menuMode === 'playing') {
      const burnRate = (0.00028 + this.throttle * 0.00145 + (this.rpm / 11000) * 0.00065) * dt;
      this.fuelPct = Math.max(0.03, this.fuelPct - burnRate);
      if (this.fuelPct < 0.16 && !this.lowFuelWarned) {
        this.lowFuelWarned = true;
        this.showNotice('Fuel low — visit Pak Petrol or press Repair!', 3.2);
      }
    }
    if (this.refuelCooldown > 0) this.refuelCooldown -= dt;
    const dPetrol = Math.hypot(this.px - 315, this.pz + 318);
    if (dPetrol < 14 && this.fuelPct < 0.96 && this.refuelCooldown <= 0) {
      this.fuelPct = 1.0;
      this.lowFuelWarned = false;
      this.refuelCooldown = 8;
      this.audio.refuelChime();
      this.showNotice('Tank full! Pak Petrol refill complete', 2.4);
    }

    const decel = prevThrottle > 0.45 && this.throttle < 0.15;
    this.audio.update({
      rpm: this.rpm,
      throttle: this.throttle,
      speedMs: Math.abs(this.speed),
      onRoad,
      surfaceRough: hitHole,
      braking: frontBrakeInput > 0.1 || (rearBrakeInput > 0.1 && this.speed > 0.4),
      engineOn: this.engineOn,
      active: this.menuMode === 'playing',
      decel,
      rain: this.settings.timeOfDay === 'rain',
      horn: this.input.horn,
      nearTraffic: this.nearTraffic,
      clutchSlip: this.smoothClutch,
    });
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();

    if (!this.isSoftwareGl && this.settings.frameRateCap > 0) {
      const minMs = 1000 / this.settings.frameRateCap;
      if (now - this.lastRenderedMs < minMs - 1) {
        this.frameId = requestAnimationFrame(this.tick);
        return;
      }
    }
    this.lastRenderedMs = now;

    const rawDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const paused = this.menuMode === 'paused';
    const dt = paused ? 0 : rawDt;

    this.fpsAcc += rawDt;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      this.fpsDisplay = Math.round(this.fpsFrames / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }

    if (this.noticeTimer > 0 && !paused) {
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) this.noticeMessage = '';
    }

    if (!paused) {
      this.blinkTimer += dt;
      const blinkOn = Math.floor(this.blinkTimer * 2.2) % 2 === 0;
      if (this.turnSignal !== 0 && blinkOn !== this.lastBlinkOn && this.menuMode === 'playing') {
        this.audio.indicatorTick();
      }
      this.lastBlinkOn = blinkOn;
    }

    // Animate kick-start lever swing & left-foot gear shift tap
    if (this.kickAnimTimer > 0) {
      this.kickAnimTimer = Math.max(0, this.kickAnimTimer - rawDt);
      const t = 1 - this.kickAnimTimer / 0.52;
      this.bike.kickStartPivot.rotation.x = Math.sin(t * Math.PI) * 1.45;
    } else {
      this.bike.kickStartPivot.rotation.x = 0;
    }
    if (this.shiftTapTimer > 0) {
      this.shiftTapTimer = Math.max(0, this.shiftTapTimer - rawDt);
    }

    if (this.menuMode === 'playing') {
      this.physAcc += dt;
      while (this.physAcc >= 1 / 120) {
        this.stepPhysics(1 / 120);
        this.physAcc -= 1 / 120;
      }
    } else if (!paused) {
      this.rpm = this.engineOn ? 1400 + Math.sin(now * 0.008) * 80 : 0;
      this.audio.update({
        rpm: this.rpm,
        throttle: 0,
        speedMs: 0,
        onRoad: true,
        surfaceRough: 0,
        braking: false,
        engineOn: this.engineOn,
        active: false,
        decel: false,
        rain: this.settings.timeOfDay === 'rain',
        horn: false,
      });
    }

    if (!paused) {
      const tInfo = this.world.updateTraffic(
        dt,
        this.px,
        this.pz,
        this.settings.timeOfDay === 'night' || this.settings.timeOfDay === 'rain',
        this.settings.trafficDensity
      );
      this.activeTrafficCount = tInfo.activeCount;
      this.nearTraffic = Math.max(0, 1 - tInfo.nearestDist / 26);
    }

    // Falling rain update centered on player
    if (this.rainLines.visible && !paused) {
      this.rainLines.position.set(this.px, 0, this.pz);
      for (let i = 0; i < this.rainPos.length; i += 6) {
        let ry = this.rainPos[i + 1] - dt * 22;
        if (ry < 0) ry = 18;
        this.rainPos[i + 1] = ry;
        this.rainPos[i + 4] = ry - 0.65;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    const spec = this.getModelSpec();
    const suspSpec = SUSPENSION_SPECS[this.bikeConfig.suspension];
    const fSus = this.sus[0];
    const rSus = this.sus[1];
    const diveScale = 1 / Math.max(0.7, suspSpec.stiffMult);
    const diveF = THREE.MathUtils.clamp(-this.accel * 0.0068 * diveScale, -0.025, 0.055);
    const squatR = THREE.MathUtils.clamp(this.accel * 0.0048 * diveScale, -0.02, 0.038);

    this.bike.root.position.set(this.px, rSus.y, this.pz);
    this.bike.root.rotation.y = this.yaw;
    this.bike.leanGroup.rotation.z =
      this.crashTimer > 0
        ? THREE.MathUtils.lerp(this.bike.leanGroup.rotation.z, this.roll < 0 ? -1.42 : 1.42, rawDt * 6)
        : this.roll;

    const pitchRoad = this.wheelieAngle < 0.03 ? Math.atan((fSus.y - diveF - rSus.y + squatR) / spec.wheelbase) : 0;
    this.bike.pitchGroup.rotation.x = this.wheelieAngle + pitchRoad;
    this.bike.pitchGroup.position.y = -squatR * 0.55;

    const frontOff = THREE.MathUtils.clamp((fSus.g ?? 0) - fSus.y + diveF, -0.05, 0.065);
    const rearOff = THREE.MathUtils.clamp((rSus.g ?? 0) - rSus.y + squatR, -0.04, 0.055);
    this.bike.frontWheel.position.y = 0.31 + frontOff;
    this.bike.frontFender.position.y = 0.31 + frontOff;
    this.bike.rearWheel.position.y = 0.31 + rearOff;
    this.bike.updateForksAndShocks(0.31 + frontOff, 0.31 + rearOff);

    const spin = (this.speed * dt) / spec.wheelRadiusR;
    this.bike.rearWheel.rotation.x -= spin;
    this.bike.frontWheel.rotation.x -= this.wheelieAngle > 0.06 ? spin * 0.45 : spin;

    this.bike.setHandlebarShake(this.steerAngle * 1.65, Math.sin(now * 0.052) * this.shake * 0.008);
    this.bike.clutchLeverPivot.rotation.y = THREE.MathUtils.lerp(this.bike.clutchLeverPivot.rotation.y, this.smoothClutch * 0.38, rawDt * 20);
    // Visible engine crankcase clutch actuator arm rotates synchronously with lever pressure!
    this.bike.clutchArmPivot.rotation.y = THREE.MathUtils.lerp(this.bike.clutchArmPivot.rotation.y, -this.smoothClutch * 0.62, rawDt * 22);
    const visualFrontBrk = Math.max(this.input.frontBrake ? 1 : 0, this.analog.frontBrake, this.analog.brake * 0.65);
    const visualRearBrk = Math.max(this.input.rearBrake ? 1 : 0, this.analog.rearBrake, this.analog.brake * 0.85);
    this.bike.frontBrakePivot.rotation.y = THREE.MathUtils.lerp(this.bike.frontBrakePivot.rotation.y, -visualFrontBrk * 0.36, rawDt * 18);
    this.bike.throttleGripPivot.rotation.x = THREE.MathUtils.lerp(this.bike.throttleGripPivot.rotation.x, this.throttle * 0.65, rawDt * 14);

    // Dynamic articulated finger animation: index & middle fingers reach forward & squeeze levers
    const lF = this.bike.leftFingerPivots;
    const rF = this.bike.rightFingerPivots;
    const clPull = this.smoothClutch;
    const brPull = visualFrontBrk;
    const fLerp = Math.min(1, rawDt * 20);
    if (lF.length === 4) {
      // Slightly uncurl to reach lever when pulled, then grip deeper as squeeze peaks
      lF[0].rotation.x = THREE.MathUtils.lerp(lF[0].rotation.x, -clPull * 0.26 + Math.sin(clPull * Math.PI) * -0.14, fLerp);
      lF[1].rotation.x = THREE.MathUtils.lerp(lF[1].rotation.x, -clPull * 0.22 + Math.sin(clPull * Math.PI) * -0.12, fLerp);
      lF[2].rotation.x = THREE.MathUtils.lerp(lF[2].rotation.x, clPull * 0.08, fLerp);
      lF[3].rotation.x = THREE.MathUtils.lerp(lF[3].rotation.x, clPull * 0.10, fLerp);
    }
    if (rF.length === 4) {
      // Throttle roll subtly tightens right fingers; brake reaches out index & middle to lever
      const thrTight = this.throttle * 0.12;
      rF[0].rotation.x = THREE.MathUtils.lerp(rF[0].rotation.x, thrTight - brPull * 0.28 + Math.sin(brPull * Math.PI) * -0.12, fLerp);
      rF[1].rotation.x = THREE.MathUtils.lerp(rF[1].rotation.x, thrTight - brPull * 0.22 + Math.sin(brPull * Math.PI) * -0.10, fLerp);
      rF[2].rotation.x = THREE.MathUtils.lerp(rF[2].rotation.x, thrTight + brPull * 0.06, fLerp);
      rF[3].rotation.x = THREE.MathUtils.lerp(rF[3].rotation.x, thrTight + brPull * 0.08, fLerp);
    }

    const isBraking = visualFrontBrk > 0.08 || visualRearBrk > 0.08;
    this.bike.brakeLightMat.emissiveIntensity = isBraking ? 2.8 : 0.65;
    this.bike.tailGlowMat.opacity = isBraking ? 0.6 : 0.16;
    this.bike.turnLMat.emissiveIntensity = this.turnSignal === -1 && this.lastBlinkOn ? 2.4 : 0.2;
    this.bike.turnRMat.emissiveIntensity = this.turnSignal === 1 && this.lastBlinkOn ? 2.4 : 0.2;

    const supermanHold = this.input.superman;
    const effectivePoseIdx = supermanHold ? SUPERMAN_POSE_ID : this.poseId;
    const supermanActive = effectivePoseIdx === SUPERMAN_POSE_ID && this.speed >= 7.5;
    const activePose = POSES[effectivePoseIdx === SUPERMAN_POSE_ID && !supermanActive ? 0 : effectivePoseIdx];
    const firstPerson = this.menuMode === 'playing' && this.cameraMode === 0;
    const shiftTap = this.shiftTapTimer > 0 ? Math.sin((this.shiftTapTimer / 0.22) * Math.PI) : 0;
    const headMove = this.settings.headMovement ?? 0.8;
    const speedKmh = this.speed * 3.6;
    const effectiveTopKmh = Math.max(
      40,
      spec.topSpeedKmh + TUNE_SPECS[this.bikeConfig.tune].topSpeedBonusKmh + SPROCKET_SPECS[this.bikeConfig.sprocket].topSpeedDeltaKmh
    );

    const ri = this._riderInput;
    ri.pose = activePose;
    ri.dt = rawDt;
    ri.speedRatio = speedKmh / effectiveTopKmh;
    ri.accel = this.accel;
    ri.leanRoll = this.bike.leanGroup.rotation.z;
    ri.steerAngle = this.steerAngle;
    ri.wheelieAngle = this.wheelieAngle;
    ri.frontSusVel = fSus.v;
    ri.rearSusVel = rSus.v;
    ri.frontOff = frontOff;
    ri.rearOff = rearOff;
    ri.frontBrake = visualFrontBrk;
    ri.rearBrake = visualRearBrk;
    ri.shiftTap = shiftTap;
    ri.headMovement = headMove;
    ri.autoTuck = this.settings.autoTuck ?? true;
    ri.supermanActive = supermanActive;
    ri.firstPerson = firstPerson;
    this.tuckDragFactor = this.bike.updateRider(ri);

    this.bike.updateDials(
      Math.abs(this.speed) * 3.6,
      this.rpm,
      this.gear,
      this.odoM / 1000,
      this.gear === 0,
      this.highBeam,
      this.turnSignal,
      this.lastBlinkOn,
      this.fuelPct
    );

    if (!paused) {
      this.streetLife.update({
        dt: rawDt,
        active: this.menuMode === 'playing',
        px: this.px,
        pz: this.pz,
        yaw: this.yaw,
        speedKmh,
        wheelieActive: this.wheelieAngle > 0.14,
        nearTraffic: this.nearTraffic,
        nearPetrol: Math.hypot(this.px - 315, this.pz + 318) < 28,
        nearChaiHotel: Math.hypot(this.px - 18, this.pz - 365) < 28,
        onHornCue: (kind) => this.audio.distantHorn(kind),
      });
    }

    // Camera modes
    if (this.menuMode === 'title') {
      if (!this.isDraggingOrbit) this.orbitYaw += rawDt * 0.11;
      const dist = 3.1;
      _vecA.set(
        this.px + Math.sin(this.yaw + this.orbitYaw) * dist,
        1.26 + Math.sin(now * 0.0007) * 0.05,
        this.pz + Math.cos(this.yaw + this.orbitYaw) * dist
      );
      this.camera.position.lerp(_vecA, Math.min(1, rawDt * 5));
      _vecLook.set(this.px, 0.72, this.pz);
      this.camera.lookAt(_vecLook);
    } else if (this.menuMode === 'garage' || this.menuMode === 'bikes') {
      if (this.menuMode === 'bikes' && !this.isDraggingOrbit) this.orbitYaw += rawDt * 0.2;
      _vecA.set(
        this.px + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
        0.78 + Math.sin(this.orbitPitch) * this.orbitDist,
        this.pz + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
      );
      this.camera.position.lerp(_vecA, Math.min(1, rawDt * 8));
      _vecLook.set(this.px, 0.68, this.pz);
      this.camera.lookAt(_vecLook);
    } else if (this.cameraMode === 0) {
      // Smoothly couple ~65% of the rider's speed-tuck drop so gauges stay clearly framed
      const tuck = this.tuckDragFactor;
      _vecB.copy(this.bike.headGroup.position);
      _vecB.y += 0.055 + tuck * 0.115;
      _vecB.z += 0.085 - tuck * 0.04;
      const worldEye = this.bike.bodyGroup.localToWorld(_vecB);
      this.camera.position.copy(worldEye);
      const speedBuzz = Math.min(1, speedKmh / 110) * 0.0045 * this.settings.cameraShake;
      this.camera.position.y += (Math.sin(now * 0.042) * this.shake * 0.012 + Math.sin(now * 0.095) * speedBuzz) * headMove;
      const pitchLook =
        -0.37 +
        this.wheelieAngle * 0.56 +
        THREE.MathUtils.clamp(this.accel * 0.0068 * headMove, -0.06, 0.05) +
        Math.sin(now * 0.031) * this.shake * 0.005 * headMove;
      this.camera.rotation.set(
        pitchLook,
        this.yaw + this.steerVis * 0.065 * headMove,
        this.bike.leanGroup.rotation.z * 0.64
      );

      // Strong, natural speed-progressive FOV expansion so 100 km/h FEELS fast!
      const fovBoost = Math.min(18, Math.max(0, (speedKmh - 22) * 0.155));
      const targetFov = this.settings.fov + fovBoost;
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, rawDt * 5.2);
        this.camera.updateProjectionMatrix();
      }
    } else if (this.cameraMode === 1) {
      const backDist = supermanActive ? 3.8 : 3.35;
      _vecA.set(
        this.px + Math.sin(this.yaw) * backDist + Math.cos(this.yaw) * 0.35,
        1.85 + Math.max(0, this.wheelieAngle * 0.32),
        this.pz + Math.cos(this.yaw) * backDist - Math.sin(this.yaw) * 0.35
      );
      this.camera.position.lerp(_vecA, Math.min(1, rawDt * 8));
      _vecLook.set(this.px, 0.92 + this.wheelieAngle * 0.52, this.pz);
      this.camera.lookAt(_vecLook);
    } else {
      // Close External Low 3/4 Action Cam showing spokes, exhaust & engine fins
      _vecA.set(
        this.px + Math.sin(this.yaw + 0.55) * 2.25,
        0.92 + Math.max(0, this.wheelieAngle * 0.25),
        this.pz + Math.cos(this.yaw + 0.55) * 2.25
      );
      this.camera.position.lerp(_vecA, Math.min(1, rawDt * 8));
      _vecLook.set(this.px, 0.72 + this.wheelieAngle * 0.35, this.pz);
      this.camera.lookAt(_vecLook);
    }

    // Smoothly restore base FOV outside Cockpit view so Chase/Garage never stay zoomed out
    if ((this.menuMode !== 'playing' || this.cameraMode !== 0) && Math.abs(this.camera.fov - this.settings.fov) > 0.08) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.settings.fov, Math.min(1, rawDt * 6.0));
      this.camera.updateProjectionMatrix();
    }

    this.sunLight.position.set(this.px + 28, 42, this.pz + 20);
    this.sunLight.target.position.set(this.px, 0, this.pz);
    this.skyMesh.position.set(this.px, 0, this.pz);

    // Dynamic exhaust smoke, dirt shoulder dust, rain spray & skid marks
    if (!paused) {
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const roadH = rSus.g ?? this.world.getRoadHeight(this.px, this.pz);
      this.bike.exhaustTip.getWorldPosition(_vecExh);
      this.getExhaustDirection(_vecExhDir);
      if (this.prevWheelieAngle > 0.22 && this.wheelieAngle < 0.06) {
        this.particles.emitLandingDust(
          this.px + fx * (spec.wheelbase * 0.5),
          roadH,
          this.pz + fz * (spec.wheelbase * 0.5),
          Math.min(1, this.prevWheelieAngle * 1.4)
        );
      }
      this.prevWheelieAngle = this.wheelieAngle;

      const carbRich =
        this.bikeConfig.carburetor === 'race_carb'
          ? 1.24
          : this.bikeConfig.carburetor === 'flat_slide'
          ? 1.14
          : this.bikeConfig.carburetor === 'jetted'
          ? 1.07
          : 1.0;
      const tuneRich =
        this.bikeConfig.tune === 'hyper'
          ? 1.26
          : this.bikeConfig.tune === 'performance'
          ? 1.14
          : this.bikeConfig.tune === 'tuned'
          ? 1.06
          : 1.0;
      const onRoadNow = this.world.isOnRoad(this.px, this.pz);
      const hardBrake = (visualFrontBrk > 0.55 && visualRearBrk > 0.45) || (visualRearBrk > 0.65 && this.speed > 11);
      this.particles.update(dt, this.camera, {
        exhaustPos: _vecExh,
        exhDirX: _vecExhDir.x,
        exhDirY: _vecExhDir.y,
        exhDirZ: _vecExhDir.z,
        rearTireX: this.px - fx * (spec.wheelbase * 0.49),
        rearTireY: roadH,
        rearTireZ: this.pz - fz * (spec.wheelbase * 0.49),
        frontTireX: this.px + fx * (spec.wheelbase * 0.51),
        frontTireY: roadH,
        frontTireZ: this.pz + fz * (spec.wheelbase * 0.51),
        yaw: this.yaw,
        fx,
        fz,
        speedMs: this.speed,
        throttle: this.throttle,
        rpmRatio: Math.min(1, this.rpm / Math.max(1, spec.redlineRpm)),
        engineOn: this.engineOn,
        exhaustStyle: this.bikeConfig.exhaust,
        richnessMult: carbRich * tuneRich,
        coolAir: this.settings.timeOfDay === 'morning' || this.settings.timeOfDay === 'night',
        onRoad: onRoadNow,
        rain: this.settings.timeOfDay === 'rain',
        brakingHard: hardBrake,
        brakeRear: visualRearBrk > 0.45,
      });
    }

    if (this.gradePass) {
      const blurSetting = this.settings.motionBlur ?? 0.65;
      const blurTarget =
        this.menuMode === 'playing' && speedKmh > 55
          ? Math.min(0.016, ((speedKmh - 55) / 85) * 0.016) * blurSetting
          : 0.0;
      this.gradePass.uniforms.uBlurAmount.value = THREE.MathUtils.lerp(
        this.gradePass.uniforms.uBlurAmount.value,
        blurTarget,
        Math.min(1, rawDt * 8)
      );
    }

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudTimer += rawDt;
    if (this.hudTimer > 0.07) {
      this.hudTimer = 0;
      this.emitHud();
    }

    this.saveTimer += rawDt;
    if (this.saveTimer > 4) {
      this.saveTimer = 0;
      saveStats({
        bestWheelieM: Math.round(this.bestWheelie),
        topSpeedKmh: Math.round(this.topSpeedKmh),
        odometerM: Math.floor(this.odoM),
        crashCount: this.crashCount,
      });
    }

    this.scheduleNext();
  };

  private emitHud(): void {
    const surface = this.world.getSurfaceKind(this.px, this.pz);
    const surfaceLabel =
      surface === 'highway'
        ? 'Highway'
        : surface === 'avenue'
        ? 'Main Road'
        : surface === 'street'
        ? 'Street'
        : surface === 'lane'
        ? 'Narrow Gali'
        : surface === 'roundabout'
        ? 'Roundabout'
        : 'Dirt Shoulder';
    const supermanActive = (this.input.superman || this.poseId === SUPERMAN_POSE_ID) && this.speed >= 7.5;
    const spec = this.getModelSpec();
    const speedLinesAlpha =
      this.menuMode === 'playing'
        ? Math.max(0, Math.min(1, ((this.speed * 3.6 - 48) / 95) * (this.settings.motionBlur ?? 0.65)))
        : 0;
    this.onHudUpdate({
      speedKmh: Math.round(Math.abs(this.speed) * 3.6),
      rpm: Math.round(this.rpm / 50) * 50,
      gear: this.gear,
      maxGears: spec.gears,
      modelId: spec.id,
      modelName: spec.name,
      frontBrakeType: spec.frontBrake,
      engineOn: this.engineOn,
      startingEngine: this.startingEngine,
      hasSelfStart: spec.hasSelfStart,
      autoTransmission: this.settings.autoTransmission,
      throttle: this.throttle,
      clutchActive: this.smoothClutch > 0.22,
      analogClutch: this.smoothClutch,
      analogThrottle: Math.max(this.input.throttle ? 1 : 0, this.analog.throttle),
      analogBrake: Math.max(this.input.frontBrake || this.input.rearBrake ? 1 : 0, this.analog.brake, this.analog.frontBrake, this.analog.rearBrake),
      analogSteer: this.steerVis,
      clutchSlipActive: this.smoothClutch >= 0.22 && this.smoothClutch <= 0.78 && this.gear > 0,
      poseId: this.poseId,
      poseName: POSES[this.poseId].name,
      supermanActive,
      cameraMode: this.cameraMode,
      wheelieActive: this.wheelieAngle > 0.13,
      wheelieDeg: Math.round((this.wheelieAngle * 180) / Math.PI),
      wheelieDistM: Math.round(this.wheelieDist),
      wheelieTimeS: this.wheelieTime,
      bestWheelieM: Math.round(this.bestWheelie),
      topSpeedKmh: Math.round(this.topSpeedKmh),
      odometerKm: this.odoM / 1000,
      crashCount: this.crashCount,
      highBeam: this.highBeam,
      turnSignal: this.turnSignal,
      onRoad: surface !== 'dirt',
      surfaceName: surfaceLabel,
      crashMessage: this.crashMessage,
      noticeMessage: this.noticeMessage,
      fps: this.fpsDisplay,
      mode: this.gameMode,
      trialTimeS: this.trialTimeS,
      trialDistM: this.trialDistM,
      speedLinesAlpha,
      damage: { ...this.damage },
      playerX: this.px,
      playerZ: this.pz,
      playerYaw: this.yaw,
      trafficCount: this.activeTrafficCount,
      fuelPct: this.fuelPct,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.resizeTimerId !== null) {
      window.clearTimeout(this.resizeTimerId);
      this.resizeTimerId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    saveStats({
      bestWheelieM: Math.round(this.bestWheelie),
      topSpeedKmh: Math.round(this.topSpeedKmh),
      odometerM: Math.floor(this.odoM),
      crashCount: this.crashCount,
    });
    this.audio.dispose();
    this.particles.dispose();
    this.streetLife.dispose();
    this.bike.dispose();
    this.world.dispose();
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.rainLines.geometry.dispose();
    (this.rainLines.material as THREE.Material).dispose();
    this.tex.dispose();
    if (this.envRT) this.envRT.dispose();
    this.envSkyMat.dispose();
    this.envGroundMat.dispose();
    this.pmrem.dispose();
    if (this.composer) this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
