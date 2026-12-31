export type BikeModelId =
  | 'cg125'
  | 'cg125s'
  | 'cg150'
  | 'cb125f'
  | 'cb150f'
  | 'cd70'
  | 'cd70_dream'
  | 'pridor'
  | 'ybr125'
  | 'ybr125g'
  | 'yb125z'
  | 'yb125zdx'
  | 'r15'
  | 'gs150'
  | 'gr150'
  | 'gd110s';

// Legacy alias kept for compatibility
export type BikeVariantId = 'standard' | 'special' | 'gold';

export type PaintVariant = 'red' | 'black' | 'blue' | 'gold' | 'green' | 'grey' | 'white';
export type SeatVariant = 'stock' | 'stunt' | 'cafe' | 'sport';
export type HandlebarVariant = 'stock' | 'clubman' | 'tall' | 'drag';
export type ExhaustVariant = 'stock' | 'short' | 'bass' | 'racing' | 'open_pipe';
export type RearBracketVariant = 'none' | 'rack' | 'chromeCarrier' | 'stuntBar';
export type RimVariant = 'chrome' | 'black' | 'gold' | 'alloy_silver';
export type HeadlightVariant = 'rect_chrome' | 'round_halogen' | 'round_led' | 'bikini_fairing';
export type IndicatorVariant = 'oval_amber' | 'round_chrome' | 'led_slim';
export type MirrorVariant = 'chrome_oval' | 'chrome_round' | 'black_sport' | 'bar_end';
export type FenderVariant = 'chrome' | 'painted' | 'short_bob';
export type TyreVariant = 'street' | 'sport' | 'dual' | 'narrow';
export type GripVariant = 'ribbed' | 'sport' | 'classic';
export type PlateVariant = 'punjab' | 'islamabad' | 'sindh' | 'none';
export type FootrestVariant = 'rubber' | 'alloy' | 'rearset';
export type StickerVariant = 'factory' | 'racing' | 'retro' | 'clean';
export type SuspensionVariant = 'stock' | 'soft' | 'sport' | 'stiff';
export type CarbVariant = 'stock' | 'jetted' | 'flat_slide' | 'race_carb';
export type SprocketVariant = 'stock' | 'accel' | 'speed' | 'stunt';

export type TuneStage = 'stock' | 'tuned' | 'performance' | 'hyper';
export type TimeOfDay = 'morning' | 'golden' | 'day' | 'overcast' | 'night' | 'rain';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type Level3 = 'low' | 'medium' | 'high';
export type FrameRateCap = 30 | 60 | 0;
export type DifficultyLevel = 'beginner' | 'normal' | 'pro';
export type GameModeId = 'freeride' | 'highway' | 'wheelie' | 'timetrial';
export type SpeedUnit = 'kmh' | 'mph';
export type MenuScreen = 'title' | 'bikes' | 'playing' | 'garage' | 'settings' | 'controls' | 'paused' | 'tutorial';

export type ControlPreset = 'classic' | 'advanced' | 'custom';
export type ClutchMode = 'slider' | 'joystick' | 'button';
export type BrakeMode = 'combined' | 'separate' | 'analog';
export type ShiftMode = 'swipe' | 'buttons' | 'both';
export type SpaceAction = 'wheelie' | 'clutch';

export type ControlId =
  | 'left'
  | 'right'
  | 'throttle'
  | 'frontBrake'
  | 'rearBrake'
  | 'clutch'
  | 'wheelie'
  | 'superman'
  | 'gearUp'
  | 'gearDown'
  | 'pose'
  | 'camera'
  | 'horn'
  | 'reverse';

export type AdvancedControlId =
  | 'joystick'
  | 'clutchSlider'
  | 'throttleBrake'
  | 'swipeZone'
  | 'frontBrakeBtn'
  | 'rearBrakeBtn'
  | 'gearUpBtn'
  | 'gearDownBtn'
  | 'poseBtn'
  | 'cameraBtn'
  | 'hornBtn'
  | 'reverseBtn'
  | 'wheelieBtn'
  | 'supermanBtn';

export interface ExhaustSpec {
  id: ExhaustVariant;
  name: string;
  short: string;
  desc: string;
  torqueMult: number;
  note?: string;
}

export const EXHAUST_SPECS: Record<ExhaustVariant, ExhaustSpec> = {
  stock: {
    id: 'stock',
    name: 'Factory Silencer',
    short: 'Stock',
    desc: 'OEM shielded exhaust note matching the bike model.',
    torqueMult: 1.0,
  },
  short: {
    id: 'short',
    name: 'Short Loud Canister',
    short: 'Short',
    desc: 'Stubby megaphone canister with sharper bark & quick snap.',
    torqueMult: 1.04,
    note: 'Aftermarket street mod.',
  },
  bass: {
    id: 'bass',
    name: 'Deep Bass Oval Pipe',
    short: 'Bass',
    desc: 'Larger oval muffler with thick low-end thump & rolled tip.',
    torqueMult: 1.03,
    note: 'Aftermarket deep pulse.',
  },
  racing: {
    id: 'racing',
    name: 'Titanium Racing Cone',
    short: 'Racing',
    desc: 'Upswept tapered cone, blued collar & crisp high-RPM rasp.',
    torqueMult: 1.09,
    note: 'Track/game mod.',
  },
  open_pipe: {
    id: 'open_pipe',
    name: 'Open Straight Pipe',
    short: 'Open',
    desc: 'Raw unbaffled street pipe with heavy pop & decel crackle.',
    torqueMult: 1.11,
    note: 'Loud stunt/game mod.',
  },
};

export interface TuneSpec {
  id: TuneStage;
  label: string;
  torqueMult: number;
  dragMult: number;
  topSpeedBonusKmh: number;
  desc: string;
  fictional?: boolean;
}

export const TUNE_SPECS: Record<TuneStage, TuneSpec> = {
  stock: {
    id: 'stock',
    label: 'Stock Spec',
    torqueMult: 1.0,
    dragMult: 1.0,
    topSpeedBonusKmh: 0,
    desc: 'Factory power, weight & realistic top speed.',
  },
  tuned: {
    id: 'tuned',
    label: 'Mild Tune (Carb & Pipe)',
    torqueMult: 1.22,
    dragMult: 0.90,
    topSpeedBonusKmh: 16,
    desc: 'Sharper midrange & +16 km/h top end.',
  },
  performance: {
    id: 'performance',
    label: 'Performance Stage',
    torqueMult: 1.48,
    dragMult: 0.80,
    topSpeedBonusKmh: 36,
    desc: 'Ported head & gearing upgrade.',
    fictional: true,
  },
  hyper: {
    id: 'hyper',
    label: 'Arcade / Hyper Stunt',
    torqueMult: 1.88,
    dragMult: 0.65,
    topSpeedBonusKmh: 62,
    desc: 'Extreme game mode for high-speed Superman runs.',
    fictional: true,
  },
};

export interface SuspensionSpec {
  id: SuspensionVariant;
  label: string;
  stiffMult: number;
  dampMult: number;
  springHex: number;
  desc: string;
}

export const SUSPENSION_SPECS: Record<SuspensionVariant, SuspensionSpec> = {
  stock: { id: 'stock', label: 'Factory Chrome', stiffMult: 1.0, dampMult: 1.0, springHex: 0xd9dfe6, desc: 'Balanced everyday road comfort.' },
  soft: { id: 'soft', label: 'Plush Touring', stiffMult: 0.78, dampMult: 0.85, springHex: 0x3b82f6, desc: 'Softer travel for rough potholes.' },
  sport: { id: 'sport', label: 'Red Gas-Charged', stiffMult: 1.24, dampMult: 1.18, springHex: 0xd92128, desc: 'Sharper turn-in & reduced dive.' },
  stiff: { id: 'stiff', label: 'Gold Heavy-Duty', stiffMult: 1.48, dampMult: 1.32, springHex: 0xd4a23b, desc: 'Firm stunt & high-speed stability.' },
};

export interface CarbSpec {
  id: CarbVariant;
  label: string;
  torqueMult: number;
  throttleResp: number;
  desc: string;
}

export const CARB_SPECS: Record<CarbVariant, CarbSpec> = {
  stock: { id: 'stock', label: 'Stock Airbox', torqueMult: 1.0, throttleResp: 1.0, desc: 'Factory smooth fueling & idle.' },
  jetted: { id: 'jetted', label: 'Up-Jetted + Pod', torqueMult: 1.06, throttleResp: 1.18, desc: 'Snappier midrange with cone filter.' },
  flat_slide: { id: 'flat_slide', label: 'Flat-Slide 28mm', torqueMult: 1.12, throttleResp: 1.32, desc: 'Direct throttle pull & faster revs.' },
  race_carb: { id: 'race_carb', label: 'Billet Velocity Stack', torqueMult: 1.18, throttleResp: 1.45, desc: 'Peak high-RPM race fueling.' },
};

export interface SprocketSpec {
  id: SprocketVariant;
  label: string;
  ratioMult: number;
  topSpeedDeltaKmh: number;
  teethLabel: string;
  desc: string;
}

export const SPROCKET_SPECS: Record<SprocketVariant, SprocketSpec> = {
  stock: { id: 'stock', label: 'Factory Ratio', ratioMult: 1.0, topSpeedDeltaKmh: 0, teethLabel: '38T', desc: 'Balanced factory acceleration & cruising.' },
  accel: { id: 'accel', label: 'Quick Accel', ratioMult: 1.11, topSpeedDeltaKmh: -7, teethLabel: '42T', desc: 'Stronger low-gear launch & easier wheelies.' },
  speed: { id: 'speed', label: 'Highway Tall', ratioMult: 0.90, topSpeedDeltaKmh: 11, teethLabel: '34T', desc: 'Lower cruising RPM & higher top speed.' },
  stunt: { id: 'stunt', label: 'Stunt Big-Rear', ratioMult: 1.24, topSpeedDeltaKmh: -15, teethLabel: '46T', desc: 'Massive torque pull for slow wheelies.' },
};

export interface DamageState {
  overall: number; // 0 = pristine, 100 = wrecked
  tank: number; // 0..100
  headlight: number;
  indicators: number;
  mirrors: number;
  handlebars: number;
  exhaust: number;
  mudguards: number;
  sideCovers: number;
}

export const PRISTINE_DAMAGE: DamageState = {
  overall: 0,
  tank: 0,
  headlight: 0,
  indicators: 0,
  mirrors: 0,
  handlebars: 0,
  exhaust: 0,
  mudguards: 0,
  sideCovers: 0,
};

export interface BikeConfig {
  modelId: BikeModelId;
  paint: PaintVariant;
  sticker: StickerVariant;
  seat: SeatVariant;
  handlebars: HandlebarVariant;
  exhaust: ExhaustVariant;
  rearBracket: RearBracketVariant;
  rims: RimVariant;
  headlight: HeadlightVariant;
  indicators: IndicatorVariant;
  mirrorStyle: MirrorVariant;
  fender: FenderVariant;
  tyre: TyreVariant;
  grip: GripVariant;
  plate: PlateVariant;
  footrest: FootrestVariant;
  mirrors: boolean;
  crashGuard: boolean;
  mudFlap: boolean;
  suspension: SuspensionVariant;
  carburetor: CarbVariant;
  sprocket: SprocketVariant;
  tune: TuneStage;
  riderGloves: boolean;
  jacketColor: string;
  dustLevel: number; // 0..1 light dust/wear realism
}

export interface GraphicsSettings {
  quality: GraphicsQuality;
  shadowQuality: Level3;
  textureQuality: Level3;
  antialias: boolean;
  renderDistance: number; // 0.6..1.6
  trafficDensity: number; // 0.2..2.0
  reflectionQuality: Level3;
  envDetail: Level3;
  resolutionScale: number; // 0.6..1.4
  fov: number; // 60..102
  cameraSensitivity: number; // 0.5..1.8
  cameraShake: number; // 0..1.5
  motionBlur: number; // 0..1.0
  headMovement: number; // 0..1.5
  autoTuck: boolean;
  engineVolume: number; // 0..1
  effectsVolume: number; // 0..1
  ambientVolume: number; // 0..1
  autoTransmission: boolean;
  autoClutch: boolean;
  difficulty: DifficultyLevel;
  speedUnit: SpeedUnit;
  frameRateCap: FrameRateCap;
  timeOfDay: TimeOfDay;
  showTouchControls: boolean;
  leftHanded: boolean;
  largeControls: boolean;
}

export interface ControlRect {
  xPct: number;
  yPct: number;
  size: number;
  opacity: number;
}

export type ControlLayoutMap = Record<ControlId, ControlRect>;
export type AdvancedControlLayoutMap = Record<AdvancedControlId, ControlRect>;

export interface AdvancedControlConfig {
  preset: ControlPreset;
  clutchEnabled: boolean;
  clutchMode: ClutchMode;
  analogThrottle: boolean;
  analogBrake: boolean;
  brakeMode: BrakeMode;
  shiftMode: ShiftMode;
  steerSensitivity: number;    // 0.5..1.8
  clutchSensitivity: number;   // 0.5..1.8
  clutchResponse: number;      // 0.5..2.0
  throttleSensitivity: number; // 0.5..1.8
  brakeSensitivity: number;    // 0.5..1.8
  swipeSensitivity: number;    // 0.5..1.8
  steerDeadZone: number;       // 0.02..0.25
  globalScale: number;         // 0.7..1.4
  globalOpacity: number;       // 0.3..1.0
  advancedLayout: AdvancedControlLayoutMap;
}

export interface KeyBindings {
  throttle: string;
  rearBrake: string;
  frontBrake: string;
  steerLeft: string;
  steerRight: string;
  clutch: string;
  wheelie: string;
  shiftUp: string;
  shiftDown: string;
  reverse: string;
  reset: string;
  camera: string;
  pose: string;
  superman: string;
  horn: string;
  highBeam: string;
  engineToggle: string;
  turnLeft: string;
  turnRight: string;
  toggleHud: string;
  toggleAuto: string;
  spaceAction: SpaceAction;
}

export interface AnalogInputState {
  steer: number;      // -1 (right) .. 0 .. +1 (left)
  throttle: number;   // 0..1
  brake: number;      // 0..1 combined analog brake
  frontBrake: number; // 0..1 independent front brake
  rearBrake: number;  // 0..1 independent rear brake
  clutch: number;     // 0 (engaged) .. 1 (fully pulled/disengaged)
  leanBack: number;   // 0..1 rider lean-back weight transfer
}

export interface PoseMeta {
  id: number;
  name: string;
  short: string;
  hip: [number, number, number];
  chest: [number, number, number];
  footL: [number, number, number];
  footR: [number, number, number];
  cgForward: number;
  cgHeight: number;
  dragArea: number;
  stability: number;
  minSpeedMs?: number;
  lockFeet?: boolean;
  wheelieLiftMult?: number;
  wheelieTargetDeg?: number;
  wheeliePose?: boolean;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  gear: number;
  maxGears: 4 | 5 | 6;
  modelId: BikeModelId;
  modelName: string;
  frontBrakeType: 'disc' | 'drum';
  engineOn: boolean;
  startingEngine: boolean;
  hasSelfStart: boolean;
  autoTransmission: boolean;
  throttle: number;
  clutchActive: boolean;
  analogClutch: number;
  analogThrottle: number;
  analogBrake: number;
  analogSteer: number;
  clutchSlipActive: boolean;
  poseId: number;
  poseName: string;
  supermanActive: boolean;
  cameraMode: 0 | 1 | 2;
  wheelieActive: boolean;
  wheelieDeg: number;
  wheelieDistM: number;
  wheelieTimeS: number;
  bestWheelieM: number;
  topSpeedKmh: number;
  odometerKm: number;
  crashCount: number;
  highBeam: boolean;
  turnSignal: -1 | 0 | 1;
  onRoad: boolean;
  surfaceName: string;
  crashMessage: string;
  noticeMessage: string;
  fps: number;
  mode: GameModeId;
  trialTimeS: number;
  trialDistM: number;
  speedLinesAlpha: number;
  damage: DamageState;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  trafficCount: number;
  fuelPct: number;
}

export interface InputState {
  left: boolean;
  right: boolean;
  throttle: boolean;
  frontBrake: boolean;
  rearBrake: boolean;
  clutch: boolean;
  wheelie: boolean;
  superman: boolean;
  horn: boolean;
  reverse: boolean;
}

// Rider poses matched to realistic CG125 peg/seat/tail geometry
export const POSES: PoseMeta[] = [
  {
    id: 0,
    name: 'Seated',
    short: 'Seat',
    hip: [0, 0.90, 0.30],
    chest: [0, 1.32, 0.12],
    footL: [-0.215, 0.31, 0.04],
    footR: [0.215, 0.31, 0.04],
    cgForward: 0.60,
    cgHeight: 0.64,
    dragArea: 0.31,
    stability: 1.0,
    lockFeet: true,
    wheelieLiftMult: 0.96,
    wheelieTargetDeg: 26,
    wheeliePose: true,
  },
  {
    id: 1,
    name: 'Feet Back (Rear Pegs)',
    short: 'Back',
    hip: [0, 0.91, 0.38],
    chest: [0, 1.31, 0.16],
    footL: [-0.22, 0.39, 0.44],
    footR: [0.22, 0.39, 0.44],
    cgForward: 0.50,
    cgHeight: 0.65,
    dragArea: 0.32,
    stability: 0.92,
    wheelieLiftMult: 1.08,
    wheelieTargetDeg: 32,
  },
  {
    id: 2,
    name: 'One-Foot Up',
    short: '1-Foot',
    hip: [0, 0.91, 0.31],
    chest: [0, 1.32, 0.12],
    footL: [-0.215, 0.31, 0.04],
    footR: [0.24, 0.94, -0.34],
    cgForward: 0.56,
    cgHeight: 0.66,
    dragArea: 0.34,
    stability: 0.88,
    wheelieLiftMult: 1.0,
    wheelieTargetDeg: 29,
  },
  {
    id: 3,
    name: 'Foot on Tail',
    short: 'Tail',
    hip: [0, 0.93, 0.25],
    chest: [0, 1.33, 0.06],
    footL: [-0.215, 0.31, 0.04],
    footR: [0.0, 0.82, 0.86],
    cgForward: 0.45,
    cgHeight: 0.68,
    dragArea: 0.34,
    stability: 0.82,
    wheelieLiftMult: 1.15,
    wheelieTargetDeg: 38,
    wheeliePose: true,
  },
  {
    id: 4,
    name: 'Standing',
    short: 'Stand',
    hip: [0, 1.15, 0.20],
    chest: [0, 1.57, 0.04],
    footL: [-0.215, 0.32, 0.04],
    footR: [0.215, 0.32, 0.04],
    cgForward: 0.53,
    cgHeight: 0.82,
    dragArea: 0.39,
    stability: 0.80,
    lockFeet: true,
    wheelieLiftMult: 1.06,
    wheelieTargetDeg: 34,
    wheeliePose: true,
  },
  {
    id: 5,
    name: 'Side Leg',
    short: 'Side',
    hip: [0.13, 0.89, 0.30],
    chest: [0.05, 1.29, 0.12],
    footL: [-0.215, 0.31, 0.04],
    footR: [0.64, 0.52, 0.05],
    cgForward: 0.55,
    cgHeight: 0.62,
    dragArea: 0.36,
    stability: 0.80,
    wheelieLiftMult: 0.98,
    wheelieTargetDeg: 28,
  },
  {
    id: 6,
    name: 'Superman',
    short: 'Super',
    hip: [0, 0.93, 0.66],
    chest: [0, 0.99, 0.18],
    footL: [-0.11, 1.01, 1.42],
    footR: [0.11, 1.01, 1.42],
    cgForward: 0.42,
    cgHeight: 0.58,
    dragArea: 0.175,
    stability: 0.78,
    minSpeedMs: 7.5,
  },
  {
    id: 7,
    name: 'Lean-Back Wheelie',
    short: 'Lean',
    hip: [0, 0.89, 0.36],
    chest: [0, 1.28, 0.24],
    footL: [-0.215, 0.31, 0.04],
    footR: [0.215, 0.31, 0.04],
    cgForward: 0.44,
    cgHeight: 0.69,
    dragArea: 0.34,
    stability: 0.90,
    lockFeet: true,
    wheelieLiftMult: 1.18,
    wheelieTargetDeg: 36,
    wheeliePose: true,
  },
  {
    id: 8,
    name: 'Aggressive Stunt',
    short: 'Stunt',
    hip: [0, 0.94, 0.44],
    chest: [0, 1.32, 0.32],
    footL: [-0.22, 0.39, 0.44],
    footR: [0.02, 0.83, 0.88],
    cgForward: 0.39,
    cgHeight: 0.73,
    dragArea: 0.38,
    stability: 0.76,
    wheelieLiftMult: 1.28,
    wheelieTargetDeg: 43,
    wheeliePose: true,
  },
];

export const WHEELIE_POSE_IDS: readonly number[] = [0, 7, 4, 3, 8];

export const SUPERMAN_POSE_ID = 6;

const isTouchDevice =
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || (navigator && navigator.maxTouchPoints > 0));

export const DEFAULT_BIKE_CONFIG: BikeConfig = {
  modelId: 'cg125',
  paint: 'red',
  sticker: 'factory',
  seat: 'stock',
  handlebars: 'stock',
  exhaust: 'stock',
  rearBracket: 'none',
  rims: 'chrome',
  headlight: 'rect_chrome',
  indicators: 'oval_amber',
  mirrorStyle: 'chrome_oval',
  fender: 'chrome',
  tyre: 'street',
  grip: 'ribbed',
  plate: 'punjab',
  footrest: 'rubber',
  mirrors: true,
  crashGuard: true,
  mudFlap: true,
  suspension: 'stock',
  carburetor: 'stock',
  sprocket: 'stock',
  tune: 'stock',
  riderGloves: true,
  jacketColor: '#202b38',
  dustLevel: 0.18,
};

export const DEFAULT_SETTINGS: GraphicsSettings = {
  quality: 'ultra',
  shadowQuality: 'high',
  textureQuality: 'high',
  antialias: true,
  renderDistance: 1.3,
  trafficDensity: 1.0,
  reflectionQuality: 'high',
  envDetail: 'high',
  resolutionScale: 1.0,
  fov: 78,
  cameraSensitivity: 1.0,
  cameraShake: 0.75,
  motionBlur: 0.65,
  headMovement: 0.8,
  autoTuck: true,
  engineVolume: 0.82,
  effectsVolume: 0.85,
  ambientVolume: 0.65,
  autoTransmission: false,
  autoClutch: false,
  difficulty: 'normal',
  speedUnit: 'kmh',
  frameRateCap: 0,
  timeOfDay: 'golden',
  showTouchControls: isTouchDevice,
  leftHanded: false,
  largeControls: false,
};

export const GRAPHICS_PRESETS: Record<
  Exclude<GraphicsQuality, 'custom'>,
  Pick<
    GraphicsSettings,
    | 'shadowQuality'
    | 'textureQuality'
    | 'reflectionQuality'
    | 'envDetail'
    | 'renderDistance'
    | 'trafficDensity'
    | 'resolutionScale'
    | 'motionBlur'
    | 'antialias'
  >
> = {
  low: {
    shadowQuality: 'low',
    textureQuality: 'low',
    reflectionQuality: 'low',
    envDetail: 'low',
    renderDistance: 0.7,
    trafficDensity: 0.5,
    resolutionScale: 0.75,
    motionBlur: 0.0,
    antialias: false,
  },
  medium: {
    shadowQuality: 'medium',
    textureQuality: 'medium',
    reflectionQuality: 'medium',
    envDetail: 'medium',
    renderDistance: 1.0,
    trafficDensity: 0.8,
    resolutionScale: 0.95,
    motionBlur: 0.35,
    antialias: true,
  },
  high: {
    shadowQuality: 'high',
    textureQuality: 'high',
    reflectionQuality: 'high',
    envDetail: 'high',
    renderDistance: 1.2,
    trafficDensity: 1.0,
    resolutionScale: 1.0,
    motionBlur: 0.55,
    antialias: true,
  },
  ultra: {
    shadowQuality: 'high',
    textureQuality: 'high',
    reflectionQuality: 'high',
    envDetail: 'high',
    renderDistance: 1.4,
    trafficDensity: 1.3,
    resolutionScale: 1.15,
    motionBlur: 0.75,
    antialias: true,
  },
};

export const DEFAULT_ADVANCED_LAYOUT: AdvancedControlLayoutMap = {
  joystick:      { xPct: 14, yPct: 74, size: 1.0,  opacity: 0.82 },
  clutchSlider:  { xPct: 28, yPct: 74, size: 1.0,  opacity: 0.84 },
  throttleBrake: { xPct: 91, yPct: 71, size: 1.0,  opacity: 0.88 },
  swipeZone:     { xPct: 76, yPct: 78, size: 1.0,  opacity: 0.76 },
  frontBrakeBtn: { xPct: 78, yPct: 56, size: 0.86, opacity: 0.82 },
  rearBrakeBtn:  { xPct: 70, yPct: 56, size: 0.86, opacity: 0.82 },
  gearUpBtn:     { xPct: 79, yPct: 68, size: 0.80, opacity: 0.78 },
  gearDownBtn:   { xPct: 71, yPct: 68, size: 0.80, opacity: 0.78 },
  wheelieBtn:    { xPct: 39, yPct: 83, size: 0.86, opacity: 0.84 },
  supermanBtn:   { xPct: 48, yPct: 83, size: 0.78, opacity: 0.78 },
  poseBtn:       { xPct: 63, yPct: 84, size: 0.78, opacity: 0.76 },
  cameraBtn:     { xPct: 94, yPct: 35, size: 0.72, opacity: 0.74 },
  hornBtn:       { xPct: 39, yPct: 68, size: 0.70, opacity: 0.74 },
  reverseBtn:    { xPct: 55, yPct: 84, size: 0.74, opacity: 0.76 },
};

export const DEFAULT_CONTROL_CONFIG: AdvancedControlConfig = {
  preset: isTouchDevice ? 'advanced' : 'classic',
  clutchEnabled: true,
  clutchMode: 'slider',
  analogThrottle: true,
  analogBrake: true,
  brakeMode: 'analog',
  shiftMode: 'both',
  steerSensitivity: 1.0,
  clutchSensitivity: 1.0,
  clutchResponse: 1.0,
  throttleSensitivity: 1.0,
  brakeSensitivity: 1.0,
  swipeSensitivity: 1.0,
  steerDeadZone: 0.08,
  globalScale: 1.0,
  globalOpacity: 0.92,
  advancedLayout: DEFAULT_ADVANCED_LAYOUT,
};

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  throttle: 'KeyW',
  rearBrake: 'KeyS',
  frontBrake: 'KeyF',
  steerLeft: 'KeyA',
  steerRight: 'KeyD',
  clutch: 'ShiftLeft',
  wheelie: 'Space',
  shiftUp: 'KeyE',
  shiftDown: 'KeyQ',
  reverse: 'KeyG',
  reset: 'KeyR',
  camera: 'KeyV',
  pose: 'KeyP',
  superman: 'KeyX',
  horn: 'KeyB',
  highBeam: 'KeyL',
  engineToggle: 'KeyK',
  turnLeft: 'KeyZ',
  turnRight: 'KeyC',
  toggleHud: 'KeyH',
  toggleAuto: 'KeyM',
  spaceAction: 'wheelie',
};

export const DEFAULT_CONTROL_LAYOUT: ControlLayoutMap = {
  left:       { xPct: 6,  yPct: 86, size: 0.96, opacity: 0.78 },
  right:      { xPct: 16, yPct: 86, size: 0.96, opacity: 0.78 },
  clutch:     { xPct: 6,  yPct: 69, size: 0.88, opacity: 0.78 },
  wheelie:    { xPct: 16, yPct: 69, size: 0.90, opacity: 0.86 },
  superman:   { xPct: 26, yPct: 86, size: 0.84, opacity: 0.82 },
  horn:       { xPct: 26, yPct: 71, size: 0.72, opacity: 0.74 },
  rearBrake:  { xPct: 76, yPct: 86, size: 0.88, opacity: 0.80 },
  frontBrake: { xPct: 85, yPct: 68, size: 0.88, opacity: 0.80 },
  throttle:   { xPct: 93, yPct: 82, size: 1.08, opacity: 0.88 },
  gearUp:     { xPct: 94, yPct: 54, size: 0.80, opacity: 0.78 },
  gearDown:   { xPct: 85, yPct: 54, size: 0.80, opacity: 0.78 },
  pose:       { xPct: 76, yPct: 70, size: 0.78, opacity: 0.76 },
  camera:     { xPct: 94, yPct: 34, size: 0.74, opacity: 0.76 },
  reverse:    { xPct: 26, yPct: 57, size: 0.78, opacity: 0.78 },
};

export const PAINT_HEX: Record<PaintVariant, string> = {
  red: '#b81118',
  black: '#111317',
  blue: '#103c85',
  gold: '#9c7820',
  green: '#2a4d34',
  grey: '#484f57',
  white: '#e6e8ec',
};

const STORAGE_KEY_BIKE = 'cg125_bike_config_v4';
const STORAGE_KEY_SETTINGS = 'cg125_settings_v5';
const STORAGE_KEY_LAYOUT = 'cg125_layout_v4';
const STORAGE_KEY_CONTROL_CFG = 'cg125_control_cfg_v1';
const STORAGE_KEY_KEYBINDS = 'cg125_keybinds_v1';
const STORAGE_KEY_STATS = 'cg125_stats_v4';

export interface SavedStats {
  bestWheelieM: number;
  topSpeedKmh: number;
  odometerM: number;
  crashCount: number;
}

const MODEL_IDS: readonly BikeModelId[] = [
  'cg125', 'cg125s', 'cg150', 'cb125f', 'cb150f', 'cd70', 'cd70_dream', 'pridor',
  'ybr125', 'ybr125g', 'yb125z', 'yb125zdx', 'r15', 'gs150', 'gr150', 'gd110s',
];
const SUSPENSIONS: readonly SuspensionVariant[] = ['stock', 'soft', 'sport', 'stiff'];
const CARBS: readonly CarbVariant[] = ['stock', 'jetted', 'flat_slide', 'race_carb'];
const SPROCKETS: readonly SprocketVariant[] = ['stock', 'accel', 'speed', 'stunt'];
const PAINTS: readonly PaintVariant[] = ['red', 'black', 'blue', 'gold', 'green', 'grey', 'white'];
const STICKERS: readonly StickerVariant[] = ['factory', 'racing', 'retro', 'clean'];
const SEATS: readonly SeatVariant[] = ['stock', 'stunt', 'cafe', 'sport'];
const BARS: readonly HandlebarVariant[] = ['stock', 'clubman', 'tall', 'drag'];
const EXHAUSTS: readonly ExhaustVariant[] = ['stock', 'short', 'bass', 'racing', 'open_pipe'];
const BRACKETS: readonly RearBracketVariant[] = ['none', 'rack', 'chromeCarrier', 'stuntBar'];
const RIMS: readonly RimVariant[] = ['chrome', 'black', 'gold', 'alloy_silver'];
const HEADLIGHTS: readonly HeadlightVariant[] = ['rect_chrome', 'round_halogen', 'round_led', 'bikini_fairing'];
const INDICATORS: readonly IndicatorVariant[] = ['oval_amber', 'round_chrome', 'led_slim'];
const MIRRORS: readonly MirrorVariant[] = ['chrome_oval', 'chrome_round', 'black_sport', 'bar_end'];
const FENDERS: readonly FenderVariant[] = ['chrome', 'painted', 'short_bob'];
const TYRES: readonly TyreVariant[] = ['street', 'sport', 'dual', 'narrow'];
const GRIPS: readonly GripVariant[] = ['ribbed', 'sport', 'classic'];
const PLATES: readonly PlateVariant[] = ['punjab', 'islamabad', 'sindh', 'none'];
const FOOTRESTS: readonly FootrestVariant[] = ['rubber', 'alloy', 'rearset'];
const TUNES: readonly TuneStage[] = ['stock', 'tuned', 'performance', 'hyper'];
const QUALITIES: readonly GraphicsQuality[] = ['low', 'medium', 'high', 'ultra', 'custom'];
const LEVELS: readonly Level3[] = ['low', 'medium', 'high'];
const DIFFICULTIES: readonly DifficultyLevel[] = ['beginner', 'normal', 'pro'];
const UNITS: readonly SpeedUnit[] = ['kmh', 'mph'];
const TIMES: readonly TimeOfDay[] = ['morning', 'golden', 'day', 'overcast', 'night', 'rain'];
const CONTROL_PRESETS: readonly ControlPreset[] = ['classic', 'advanced', 'custom'];
const CLUTCH_MODES: readonly ClutchMode[] = ['slider', 'joystick', 'button'];
const BRAKE_MODES: readonly BrakeMode[] = ['combined', 'separate', 'analog'];
const SHIFT_MODES: readonly ShiftMode[] = ['swipe', 'buttons', 'both'];
const SPACE_ACTIONS: readonly SpaceAction[] = ['wheelie', 'clutch'];

function pickOne<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.min(max, Math.max(min, val)) : fallback;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function migrateModelId(parsed: Record<string, unknown>): BikeModelId {
  if (typeof parsed.modelId === 'string' && (MODEL_IDS as readonly string[]).includes(parsed.modelId)) {
    return parsed.modelId as BikeModelId;
  }
  if (parsed.variant === 'special' || parsed.variant === 'gold') return 'cg125s';
  return 'cg125';
}

export function loadSavedBikeConfig(): BikeConfig {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY_BIKE) ||
      localStorage.getItem('cg125_bike_config_v3') ||
      localStorage.getItem('cg125_bike_config_v2');
    if (!raw) return DEFAULT_BIKE_CONFIG;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return DEFAULT_BIKE_CONFIG;
    const jacketColor =
      typeof parsed.jacketColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.jacketColor)
        ? parsed.jacketColor
        : DEFAULT_BIKE_CONFIG.jacketColor;
    const exhRaw = parsed.exhaust === 'black' ? 'bass' : parsed.exhaust === 'sport' ? 'racing' : parsed.exhaust;
    return {
      modelId: migrateModelId(parsed),
      paint: pickOne(parsed.paint, PAINTS, DEFAULT_BIKE_CONFIG.paint),
      sticker: pickOne(parsed.sticker, STICKERS, DEFAULT_BIKE_CONFIG.sticker),
      seat: pickOne(parsed.seat, SEATS, DEFAULT_BIKE_CONFIG.seat),
      handlebars: pickOne(parsed.handlebars, BARS, DEFAULT_BIKE_CONFIG.handlebars),
      exhaust: pickOne(exhRaw, EXHAUSTS, DEFAULT_BIKE_CONFIG.exhaust),
      rearBracket: pickOne(parsed.rearBracket, BRACKETS, DEFAULT_BIKE_CONFIG.rearBracket),
      rims: pickOne(parsed.rims, RIMS, DEFAULT_BIKE_CONFIG.rims),
      headlight: pickOne(parsed.headlight, HEADLIGHTS, DEFAULT_BIKE_CONFIG.headlight),
      indicators: pickOne(parsed.indicators, INDICATORS, DEFAULT_BIKE_CONFIG.indicators),
      mirrorStyle: pickOne(parsed.mirrorStyle, MIRRORS, DEFAULT_BIKE_CONFIG.mirrorStyle),
      fender: pickOne(parsed.fender, FENDERS, DEFAULT_BIKE_CONFIG.fender),
      tyre: pickOne(parsed.tyre, TYRES, DEFAULT_BIKE_CONFIG.tyre),
      grip: pickOne(parsed.grip, GRIPS, DEFAULT_BIKE_CONFIG.grip),
      plate: pickOne(parsed.plate, PLATES, DEFAULT_BIKE_CONFIG.plate),
      footrest: pickOne(parsed.footrest, FOOTRESTS, DEFAULT_BIKE_CONFIG.footrest),
      mirrors: typeof parsed.mirrors === 'boolean' ? parsed.mirrors : DEFAULT_BIKE_CONFIG.mirrors,
      crashGuard: typeof parsed.crashGuard === 'boolean' ? parsed.crashGuard : DEFAULT_BIKE_CONFIG.crashGuard,
      mudFlap: typeof parsed.mudFlap === 'boolean' ? parsed.mudFlap : DEFAULT_BIKE_CONFIG.mudFlap,
      suspension: pickOne(parsed.suspension, SUSPENSIONS, DEFAULT_BIKE_CONFIG.suspension),
      carburetor: pickOne(parsed.carburetor, CARBS, DEFAULT_BIKE_CONFIG.carburetor),
      sprocket: pickOne(parsed.sprocket, SPROCKETS, DEFAULT_BIKE_CONFIG.sprocket),
      tune: pickOne(parsed.tune, TUNES, DEFAULT_BIKE_CONFIG.tune),
      riderGloves: typeof parsed.riderGloves === 'boolean' ? parsed.riderGloves : DEFAULT_BIKE_CONFIG.riderGloves,
      jacketColor,
      dustLevel: clampNum(parsed.dustLevel, 0, 1, DEFAULT_BIKE_CONFIG.dustLevel),
    };
  } catch {
    return DEFAULT_BIKE_CONFIG;
  }
}

export function saveBikeConfig(cfg: BikeConfig): void {
  try { localStorage.setItem(STORAGE_KEY_BIKE, JSON.stringify(cfg)); } catch {}
}

export function loadSavedSettings(): GraphicsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS) || localStorage.getItem('cg125_settings_v3');
    if (!raw) return DEFAULT_SETTINGS;
    const p: unknown = JSON.parse(raw);
    if (!isPlainObject(p)) return DEFAULT_SETTINGS;
    const rawCap = p.frameRateCap;
    const frameRateCap: FrameRateCap = rawCap === 30 || rawCap === 60 || rawCap === 0 ? rawCap : DEFAULT_SETTINGS.frameRateCap;
    return {
      quality: pickOne(p.quality, QUALITIES, DEFAULT_SETTINGS.quality),
      shadowQuality: pickOne(p.shadowQuality, LEVELS, DEFAULT_SETTINGS.shadowQuality),
      textureQuality: pickOne(p.textureQuality, LEVELS, DEFAULT_SETTINGS.textureQuality),
      antialias: typeof p.antialias === 'boolean' ? p.antialias : DEFAULT_SETTINGS.antialias,
      renderDistance: clampNum(p.renderDistance, 0.6, 1.6, DEFAULT_SETTINGS.renderDistance),
      trafficDensity: clampNum(p.trafficDensity, 0.2, 2.0, DEFAULT_SETTINGS.trafficDensity),
      reflectionQuality: pickOne(p.reflectionQuality, LEVELS, DEFAULT_SETTINGS.reflectionQuality),
      envDetail: pickOne(p.envDetail, LEVELS, DEFAULT_SETTINGS.envDetail),
      resolutionScale: clampNum(p.resolutionScale, 0.6, 1.4, DEFAULT_SETTINGS.resolutionScale),
      fov: clampNum(p.fov, 60, 102, DEFAULT_SETTINGS.fov),
      cameraSensitivity: clampNum(p.cameraSensitivity, 0.5, 1.8, DEFAULT_SETTINGS.cameraSensitivity),
      cameraShake: clampNum(p.cameraShake, 0, 1.5, DEFAULT_SETTINGS.cameraShake),
      motionBlur: clampNum(p.motionBlur, 0, 1.0, DEFAULT_SETTINGS.motionBlur),
      headMovement: clampNum(p.headMovement, 0, 1.5, DEFAULT_SETTINGS.headMovement),
      autoTuck: typeof p.autoTuck === 'boolean' ? p.autoTuck : DEFAULT_SETTINGS.autoTuck,
      engineVolume: clampNum(p.engineVolume, 0, 1, DEFAULT_SETTINGS.engineVolume),
      effectsVolume: clampNum(p.effectsVolume, 0, 1, DEFAULT_SETTINGS.effectsVolume),
      ambientVolume: clampNum(p.ambientVolume, 0, 1, DEFAULT_SETTINGS.ambientVolume),
      autoTransmission: typeof p.autoTransmission === 'boolean' ? p.autoTransmission : DEFAULT_SETTINGS.autoTransmission,
      autoClutch: typeof p.autoClutch === 'boolean' ? p.autoClutch : DEFAULT_SETTINGS.autoClutch,
      difficulty: pickOne(p.difficulty, DIFFICULTIES, DEFAULT_SETTINGS.difficulty),
      speedUnit: pickOne(p.speedUnit, UNITS, DEFAULT_SETTINGS.speedUnit),
      frameRateCap,
      timeOfDay: pickOne(p.timeOfDay, TIMES, DEFAULT_SETTINGS.timeOfDay),
      showTouchControls: typeof p.showTouchControls === 'boolean' ? p.showTouchControls : DEFAULT_SETTINGS.showTouchControls,
      leftHanded: typeof p.leftHanded === 'boolean' ? p.leftHanded : DEFAULT_SETTINGS.leftHanded,
      largeControls: typeof p.largeControls === 'boolean' ? p.largeControls : DEFAULT_SETTINGS.largeControls,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: GraphicsSettings): void {
  try { localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(s)); } catch {}
}

export function loadSavedLayout(): ControlLayoutMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LAYOUT) || localStorage.getItem('cg125_layout_v3');
    if (!raw) return DEFAULT_CONTROL_LAYOUT;
    const p: unknown = JSON.parse(raw);
    if (!isPlainObject(p)) return DEFAULT_CONTROL_LAYOUT;
    const next = { ...DEFAULT_CONTROL_LAYOUT };
    (Object.keys(DEFAULT_CONTROL_LAYOUT) as ControlId[]).forEach((id) => {
      const def = DEFAULT_CONTROL_LAYOUT[id];
      const item = p[id];
      if (isPlainObject(item)) {
        next[id] = {
          xPct: clampNum(item.xPct, 4, 96, def.xPct),
          yPct: clampNum(item.yPct, 8, 94, def.yPct),
          size: clampNum(item.size, 0.7, 1.4, def.size),
          opacity: clampNum(item.opacity, 0.3, 1.0, def.opacity),
        };
      }
    });
    return next;
  } catch {
    return DEFAULT_CONTROL_LAYOUT;
  }
}

export function saveLayout(layout: ControlLayoutMap): void {
  try { localStorage.setItem(STORAGE_KEY_LAYOUT, JSON.stringify(layout)); } catch {}
}

export function loadSavedControlConfig(): AdvancedControlConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONTROL_CFG);
    if (!raw) return DEFAULT_CONTROL_CONFIG;
    const p: unknown = JSON.parse(raw);
    if (!isPlainObject(p)) return DEFAULT_CONTROL_CONFIG;
    const nextLayout: AdvancedControlLayoutMap = { ...DEFAULT_ADVANCED_LAYOUT };
    if (isPlainObject(p.advancedLayout)) {
      (Object.keys(DEFAULT_ADVANCED_LAYOUT) as AdvancedControlId[]).forEach((id) => {
        const def = DEFAULT_ADVANCED_LAYOUT[id];
        const item = (p.advancedLayout as Record<string, unknown>)[id];
        if (isPlainObject(item)) {
          nextLayout[id] = {
            xPct: clampNum(item.xPct, 4, 96, def.xPct),
            yPct: clampNum(item.yPct, 8, 94, def.yPct),
            size: clampNum(item.size, 0.65, 1.45, def.size),
            opacity: clampNum(item.opacity, 0.25, 1.0, def.opacity),
          };
        }
      });
    }
    return {
      preset: pickOne(p.preset, CONTROL_PRESETS, DEFAULT_CONTROL_CONFIG.preset),
      clutchEnabled: typeof p.clutchEnabled === 'boolean' ? p.clutchEnabled : DEFAULT_CONTROL_CONFIG.clutchEnabled,
      clutchMode: pickOne(p.clutchMode, CLUTCH_MODES, DEFAULT_CONTROL_CONFIG.clutchMode),
      analogThrottle: typeof p.analogThrottle === 'boolean' ? p.analogThrottle : DEFAULT_CONTROL_CONFIG.analogThrottle,
      analogBrake: typeof p.analogBrake === 'boolean' ? p.analogBrake : DEFAULT_CONTROL_CONFIG.analogBrake,
      brakeMode: pickOne(p.brakeMode, BRAKE_MODES, DEFAULT_CONTROL_CONFIG.brakeMode),
      shiftMode: pickOne(p.shiftMode, SHIFT_MODES, DEFAULT_CONTROL_CONFIG.shiftMode),
      steerSensitivity: clampNum(p.steerSensitivity, 0.5, 1.8, DEFAULT_CONTROL_CONFIG.steerSensitivity),
      clutchSensitivity: clampNum(p.clutchSensitivity, 0.5, 1.8, DEFAULT_CONTROL_CONFIG.clutchSensitivity),
      clutchResponse: clampNum(p.clutchResponse, 0.5, 2.0, DEFAULT_CONTROL_CONFIG.clutchResponse),
      throttleSensitivity: clampNum(p.throttleSensitivity, 0.5, 1.8, DEFAULT_CONTROL_CONFIG.throttleSensitivity),
      brakeSensitivity: clampNum(p.brakeSensitivity, 0.5, 1.8, DEFAULT_CONTROL_CONFIG.brakeSensitivity),
      swipeSensitivity: clampNum(p.swipeSensitivity, 0.5, 1.8, DEFAULT_CONTROL_CONFIG.swipeSensitivity),
      steerDeadZone: clampNum(p.steerDeadZone, 0.02, 0.25, DEFAULT_CONTROL_CONFIG.steerDeadZone),
      globalScale: clampNum(p.globalScale, 0.7, 1.4, DEFAULT_CONTROL_CONFIG.globalScale),
      globalOpacity: clampNum(p.globalOpacity, 0.3, 1.0, DEFAULT_CONTROL_CONFIG.globalOpacity),
      advancedLayout: nextLayout,
    };
  } catch {
    return DEFAULT_CONTROL_CONFIG;
  }
}

export function saveControlConfig(cfg: AdvancedControlConfig): void {
  try { localStorage.setItem(STORAGE_KEY_CONTROL_CFG, JSON.stringify(cfg)); } catch {}
}

export function loadSavedKeyBindings(): KeyBindings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_KEYBINDS);
    if (!raw) return DEFAULT_KEY_BINDINGS;
    const p: unknown = JSON.parse(raw);
    if (!isPlainObject(p)) return DEFAULT_KEY_BINDINGS;
    const pickKey = (k: keyof KeyBindings, fallback: string) =>
      typeof p[k] === 'string' && (p[k] as string).length > 0 && (p[k] as string).length <= 24 ? (p[k] as string) : fallback;
    return {
      throttle: pickKey('throttle', DEFAULT_KEY_BINDINGS.throttle),
      rearBrake: pickKey('rearBrake', DEFAULT_KEY_BINDINGS.rearBrake),
      frontBrake: pickKey('frontBrake', DEFAULT_KEY_BINDINGS.frontBrake),
      steerLeft: pickKey('steerLeft', DEFAULT_KEY_BINDINGS.steerLeft),
      steerRight: pickKey('steerRight', DEFAULT_KEY_BINDINGS.steerRight),
      clutch: pickKey('clutch', DEFAULT_KEY_BINDINGS.clutch),
      wheelie: pickKey('wheelie', DEFAULT_KEY_BINDINGS.wheelie),
      shiftUp: pickKey('shiftUp', DEFAULT_KEY_BINDINGS.shiftUp),
      shiftDown: pickKey('shiftDown', DEFAULT_KEY_BINDINGS.shiftDown),
      reverse: pickKey('reverse', DEFAULT_KEY_BINDINGS.reverse),
      reset: pickKey('reset', DEFAULT_KEY_BINDINGS.reset),
      camera: pickKey('camera', DEFAULT_KEY_BINDINGS.camera),
      pose: pickKey('pose', DEFAULT_KEY_BINDINGS.pose),
      superman: pickKey('superman', DEFAULT_KEY_BINDINGS.superman),
      horn: pickKey('horn', DEFAULT_KEY_BINDINGS.horn),
      highBeam: pickKey('highBeam', DEFAULT_KEY_BINDINGS.highBeam),
      engineToggle: pickKey('engineToggle', DEFAULT_KEY_BINDINGS.engineToggle),
      turnLeft: pickKey('turnLeft', DEFAULT_KEY_BINDINGS.turnLeft),
      turnRight: pickKey('turnRight', DEFAULT_KEY_BINDINGS.turnRight),
      toggleHud: pickKey('toggleHud', DEFAULT_KEY_BINDINGS.toggleHud),
      toggleAuto: pickKey('toggleAuto', DEFAULT_KEY_BINDINGS.toggleAuto),
      spaceAction: pickOne(p.spaceAction, SPACE_ACTIONS, DEFAULT_KEY_BINDINGS.spaceAction),
    };
  } catch {
    return DEFAULT_KEY_BINDINGS;
  }
}

export function saveKeyBindings(kb: KeyBindings): void {
  try { localStorage.setItem(STORAGE_KEY_KEYBINDS, JSON.stringify(kb)); } catch {}
}

export function loadSavedStats(): SavedStats {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY_STATS) ||
      localStorage.getItem('cg125_stats_v3') ||
      localStorage.getItem('cg125_stats_v2');
    if (!raw) return { bestWheelieM: 0, topSpeedKmh: 0, odometerM: 0, crashCount: 0 };
    const p: unknown = JSON.parse(raw);
    if (!isPlainObject(p)) return { bestWheelieM: 0, topSpeedKmh: 0, odometerM: 0, crashCount: 0 };
    return {
      bestWheelieM: clampNum(p.bestWheelieM, 0, 1_000_000, 0),
      topSpeedKmh: clampNum(p.topSpeedKmh, 0, 500, 0),
      odometerM: clampNum(p.odometerM, 0, 1_000_000_000, 0),
      crashCount: clampNum(p.crashCount, 0, 1_000_000, 0),
    };
  } catch {
    return { bestWheelieM: 0, topSpeedKmh: 0, odometerM: 0, crashCount: 0 };
  }
}

export function saveStats(stats: SavedStats): void {
  try { localStorage.setItem(STORAGE_KEY_STATS, JSON.stringify(stats)); } catch {}
}
