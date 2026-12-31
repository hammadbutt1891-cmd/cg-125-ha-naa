import { useEffect, useRef, useState } from 'react';
import { BIKE_MODELS } from './game/bikes';
import { CG125Engine } from './game/engine';
import {
  BikeConfig,
  BikeModelId,
  ControlLayoutMap,
  DEFAULT_CONTROL_LAYOUT,
  GameModeId,
  GraphicsSettings,
  HudSnapshot,
  InputState,
  MenuScreen,
  PRISTINE_DAMAGE,
  loadSavedBikeConfig,
  loadSavedLayout,
  loadSavedSettings,
  loadSavedStats,
  saveBikeConfig,
  saveLayout,
  saveSettings,
} from './game/types';
import { BikeSelectModal } from './components/BikeSelectModal';
import { GaragePanel } from './components/GaragePanel';
import { Minimap } from './components/Minimap';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { SpeedOverlay } from './components/SpeedOverlay';
import { TouchControls } from './components/TouchControls';
import {
  ArrowLeft,
  Bike,
  BookOpen,
  Eye,
  EyeOff,
  Pause,
  Play,
  Power,
  RotateCcw,
  Settings,
  Sliders,
  Wrench,
  X,
  Zap,
} from 'lucide-react';

const savedInit = loadSavedStats();

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpm: 0,
  gear: 1,
  maxGears: 4,
  modelId: 'cg125',
  modelName: 'Honda CG125',
  frontBrakeType: 'drum',
  engineOn: true,
  startingEngine: false,
  hasSelfStart: false,
  autoTransmission: false,
  throttle: 0,
  clutchActive: false,
  poseId: 0,
  poseName: 'Seated',
  supermanActive: false,
  cameraMode: 0,
  wheelieActive: false,
  wheelieDeg: 0,
  wheelieDistM: 0,
  wheelieTimeS: 0,
  bestWheelieM: savedInit.bestWheelieM,
  topSpeedKmh: savedInit.topSpeedKmh,
  odometerKm: savedInit.odometerM / 1000,
  crashCount: savedInit.crashCount,
  highBeam: false,
  turnSignal: 0,
  onRoad: true,
  surfaceName: 'Highway',
  crashMessage: '',
  noticeMessage: '',
  fps: 60,
  mode: 'freeride',
  trialTimeS: 0,
  trialDistM: 0,
  speedLinesAlpha: 0,
  damage: PRISTINE_DAMAGE,
  playerX: 0,
  playerZ: -165,
  playerYaw: Math.PI / 2,
  trafficCount: 24,
};

const KEY_TO_HOLD: Record<string, keyof InputState> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  ArrowDown: 'rearBrake',
  KeyS: 'rearBrake',
  KeyG: 'reverse',
  KeyF: 'frontBrake',
  ShiftLeft: 'clutch',
  ShiftRight: 'clutch',
  Space: 'wheelie',
  KeyB: 'horn',
};

const GAME_MODES: Array<{ id: GameModeId; label: string; desc: string }> = [
  { id: 'freeride', label: 'Free Ride', desc: 'Pakistani street & bazaar' },
  { id: 'highway', label: 'Highway', desc: 'Multi-lane expressway & traffic' },
  { id: 'wheelie', label: 'Wheelie Lane', desc: 'Stunt & pothole straight' },
  { id: 'timetrial', label: 'Test Track', desc: '0m–600m speed run' },
];

const CAMERA_LABELS = ['Cockpit', 'Chase', 'Action'] as const;

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CG125Engine | null>(null);

  const [menu, setMenu] = useState<MenuScreen>('title');
  const [navStack, setNavStack] = useState<MenuScreen[]>([]);
  const [mode, setMode] = useState<GameModeId>('freeride');
  const [settings, setSettings] = useState<GraphicsSettings>(() => loadSavedSettings());
  const [bikeConfig, setBikeConfig] = useState<BikeConfig>(() => loadSavedBikeConfig());
  const [layout, setLayout] = useState<ControlLayoutMap>(() => loadSavedLayout());
  const [hud, setHud] = useState<HudSnapshot>(() => {
    const spec = BIKE_MODELS[bikeConfig.modelId];
    return {
      ...INITIAL_HUD,
      modelId: spec.id,
      modelName: spec.name,
      frontBrakeType: spec.frontBrake,
      maxGears: spec.gears,
      hasSelfStart: spec.hasSelfStart,
    };
  });
  const [showControls, setShowControls] = useState(true);
  const [editControls, setEditControls] = useState(false);

  // Initialize Three.js engine once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new CG125Engine(el, settings, bikeConfig, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSettingsChange = (next: GraphicsSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  };

  const handleBikeChange = (next: BikeConfig) => {
    setBikeConfig(next);
    saveBikeConfig(next);
    engineRef.current?.applyBikeConfig(next);
  };

  const handleSelectModel = (id: BikeModelId) => {
    const s = BIKE_MODELS[id];
    const next: BikeConfig = {
      ...bikeConfig,
      modelId: id,
      paint: s.defaultPaint,
      sticker: 'factory',
      rims: s.defaultRim,
      headlight: s.defaultHeadlight,
      indicators: s.defaultIndicator,
      seat: s.defaultSeat,
      handlebars: s.defaultBars,
      exhaust: s.defaultExhaust,
      mirrorStyle: s.defaultMirror,
      fender: s.defaultFender,
      tyre: s.defaultTyre,
      grip: s.defaultGrip,
      plate: s.defaultPlate,
      footrest: s.defaultFootrest,
      suspension: 'stock',
      carburetor: 'stock',
      sprocket: 'stock',
      dustLevel: id === 'cg125' ? 0.18 : 0.10,
    };
    handleBikeChange(next);
  };

  const handleLayoutChange = (next: ControlLayoutMap) => {
    setLayout(next);
    saveLayout(next);
  };

  const applyMenu = (next: MenuScreen) => {
    if (next !== 'playing') {
      engineRef.current?.clearInputs();
    }
    setMenu(next);
    engineRef.current?.setMenuMode(next);
  };

  const pushMenu = (next: MenuScreen) => {
    if (next === menu) return;
    setNavStack((prev) => [...prev, menu]);
    applyMenu(next);
  };

  const goBack = () => {
    setNavStack((prev) => {
      if (prev.length === 0) {
        const fallback: MenuScreen = menu === 'paused' ? 'playing' : 'title';
        applyMenu(fallback);
        return [];
      }
      const next = prev[prev.length - 1];
      applyMenu(next);
      return prev.slice(0, -1);
    });
  };

  const resetToMenu = (next: MenuScreen) => {
    setNavStack([]);
    applyMenu(next);
  };

  const launchMode = (nextMode: GameModeId) => {
    setMode(nextMode);
    engineRef.current?.setGameMode(nextMode);
    resetToMenu('playing');
  };

  const triggerEngineStartStop = () => {
    const eng = engineRef.current;
    if (!eng) return;
    if (hud.engineOn) {
      eng.killEngine();
    } else if (hud.hasSelfStart) {
      eng.startEngineElectric();
    } else {
      eng.startEngineKick();
    }
  };

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const eng = engineRef.current;
      if (!eng) return;

      if (e.code === 'Escape') {
        e.preventDefault();
        if (editControls) {
          setEditControls(false);
          return;
        }
        if (menu === 'playing') {
          pushMenu('paused');
        } else if (menu !== 'title') {
          goBack();
        }
        return;
      }

      if (menu !== 'playing') return;

      const holdKey = KEY_TO_HOLD[e.code];
      if (holdKey) {
        e.preventDefault();
        eng.setInputKey(holdKey, true);
        return;
      }

      if (e.repeat) return;
      switch (e.code) {
        case 'KeyK':
          if (hud.engineOn) eng.killEngine();
          else if (hud.hasSelfStart) eng.startEngineElectric();
          else eng.startEngineKick();
          break;
        case 'KeyE':
          eng.shiftUp();
          break;
        case 'KeyQ':
          eng.shiftDown();
          break;
        case 'KeyP':
          eng.cyclePose();
          break;
        case 'KeyX':
          eng.toggleSuperman();
          break;
        case 'KeyV':
          eng.toggleCamera();
          break;
        case 'KeyM': {
          const next = { ...settings, autoTransmission: !settings.autoTransmission };
          handleSettingsChange(next);
          break;
        }
        case 'KeyL':
          eng.toggleHighBeam();
          break;
        case 'KeyZ':
          eng.setTurnSignal(-1);
          break;
        case 'KeyC':
          eng.setTurnSignal(1);
          break;
        case 'KeyH':
          setShowControls((v) => !v);
          break;
        case 'KeyR':
          eng.respawn();
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const holdKey = KEY_TO_HOLD[e.code];
      if (holdKey) engineRef.current?.setInputKey(holdKey, false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu, navStack, editControls, settings, hud.engineOn, hud.hasSelfStart]);

  const handleTouchAction = (action: 'gearUp' | 'gearDown' | 'pose' | 'camera') => {
    const eng = engineRef.current;
    if (!eng) return;
    if (action === 'gearUp') eng.shiftUp();
    else if (action === 'gearDown') eng.shiftDown();
    else if (action === 'pose') eng.cyclePose();
    else if (action === 'camera') eng.toggleCamera();
  };

  const handleExit = () => {
    engineRef.current?.clearInputs();
    resetToMenu('title');
  };

  const displaySpeed =
    settings.speedUnit === 'mph' ? Math.round(hud.speedKmh * 0.621371) : hud.speedKmh;
  const displayTopSpeed =
    settings.speedUnit === 'mph' ? Math.round(hud.topSpeedKmh * 0.621371) : hud.topSpeedKmh;
  const speedUnitLabel = settings.speedUnit === 'mph' ? 'mph' : 'km/h';
  const activeSpec = BIKE_MODELS[bikeConfig.modelId];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0e1116] text-white">
      {/* Isolated Full-Viewport WebGL Container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* TITLE SCREEN OVERLAY */}
      {menu === 'title' && (
        <div
          className="fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgba(8,10,14,0.78) 0%, rgba(8,10,14,0.28) 56%, rgba(8,10,14,0.08) 100%)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium tracking-wider text-white/85">
              {activeSpec.name} · {activeSpec.yearLabel} · {activeSpec.frontBrake === 'disc' ? 'Front Disc' : 'Drum'}
            </div>
            <div className="text-xs font-mono-num text-white/75">
              Best wheelie {hud.bestWheelieM} m · Top {displayTopSpeed} {speedUnitLabel} · Odo {hud.odometerKm.toFixed(1)} km
            </div>
          </div>

          <div className="max-w-xl pointer-events-auto">
            <h1 className="font-display text-6xl sm:text-7xl font-bold tracking-tight text-white leading-[0.95] text-balance">
              CG125 Street Legends
            </h1>
            <p className="mt-3 text-sm sm:text-base text-white/80 max-w-md leading-relaxed">
              16 authentic Pakistani motorcycles with real engine notes, damage physics, and a widened multi-lane highway packed with live traffic.
            </p>

            {/* Compact Game Mode Selector */}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-lg">
              {GAME_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`text-left px-3 py-2 rounded-lg transition-colors ${
                    mode === m.id ? 'bg-white/20 text-white' : 'bg-black/45 text-white/75 hover:bg-white/15'
                  }`}
                  style={{
                    border: mode === m.id ? '1px solid #ef2b33' : '1px solid rgba(255,255,255,0.16)',
                  }}
                >
                  <div className="text-xs font-semibold whitespace-nowrap">{m.label}</div>
                  <div className="text-[10px] text-white/60 leading-tight mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => launchMode(mode)}
                className="inline-flex items-center gap-2.5 px-7 py-3 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] text-white font-semibold text-base transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Ride
              </button>
              <button
                type="button"
                onClick={() => pushMenu('bikes')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-white font-semibold text-sm hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'rgba(18, 22, 28, 0.84)', border: '1px solid rgba(255,255,255,0.22)' }}
              >
                <Bike className="w-4 h-4" />
                Bikes (16)
              </button>
              <button
                type="button"
                onClick={() => pushMenu('garage')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-white font-semibold text-sm hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'rgba(18, 22, 28, 0.80)', border: '1px solid rgba(255,255,255,0.22)' }}
              >
                <Wrench className="w-4 h-4" />
                Garage
              </button>
              <button
                type="button"
                onClick={() => pushMenu('settings')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-white font-semibold text-sm hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'rgba(18, 22, 28, 0.80)', border: '1px solid rgba(255,255,255,0.22)' }}
              >
                <Settings className="w-4 h-4" />
                Settings
              </button>
              <button
                type="button"
                onClick={() => pushMenu('tutorial')}
                className="inline-flex items-center gap-2 px-3.5 py-3 rounded-lg text-white/90 font-medium text-sm hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'rgba(18, 22, 28, 0.68)', border: '1px solid rgba(255,255,255,0.16)' }}
              >
                <BookOpen className="w-4 h-4" />
                Tutorial
              </button>
              <button
                type="button"
                onClick={() => {
                  resetToMenu('playing');
                  setShowControls(true);
                  setEditControls(true);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-3 rounded-lg text-white/85 font-medium text-sm hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'rgba(18, 22, 28, 0.64)', border: '1px solid rgba(255,255,255,0.16)' }}
              >
                <Sliders className="w-4 h-4" />
                Controls
              </button>
              <PWAInstallButton />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-white/65">
            <span>Drag anywhere on the title scene to inspect your bike</span>
            <span>K Start/Kill · W/↑ Gas · F Front Brake · S/↓ Rear Brake · G Reverse · Space Wheelie · X Superman · B Horn</span>
          </div>
        </div>
      )}

      {/* RIDING HUD */}
      {menu === 'playing' && (
        <>
          <SpeedOverlay intensity={hud.speedLinesAlpha} />
          <div className="fixed inset-x-0 top-0 z-10 p-3 sm:p-4 flex items-start justify-between pointer-events-none gap-2">
            {/* Compact numeric telemetry */}
            <div
              className="rounded-xl px-3.5 py-2.5 text-white min-w-[178px]"
              style={{ backgroundColor: 'rgba(11, 14, 19, 0.78)', border: '1px solid rgba(255,255,255,0.14)' }}
            >
              <div className="flex items-baseline gap-2 leading-none">
                <span className="font-mono-num text-3xl font-semibold tracking-tight">{displaySpeed}</span>
                <span className="text-xs text-white/65">{speedUnitLabel}</span>
                <span className={`ml-auto font-mono-num text-lg font-semibold ${hud.gear === -1 ? 'text-sky-400' : 'text-amber-400'}`}>
                  {hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : `G${hud.gear}/${hud.maxGears}`}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-num text-white/75">
                <span>{hud.engineOn ? `${hud.rpm} rpm` : hud.startingEngine ? 'Starting...' : 'Engine Off'}</span>
                <span>{hud.autoTransmission ? 'Auto' : 'Manual'}</span>
              </div>
              <div className="mt-1 pt-1 border-t border-white/10 flex items-center justify-between text-[11px] text-white/70 gap-2">
                <span className="truncate">{hud.surfaceName}</span>
                <span className="font-mono-num shrink-0">{CAMERA_LABELS[hud.cameraMode]}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] font-mono-num text-white/55 gap-2">
                <span className="truncate">{BIKE_MODELS[hud.modelId].shortName} · {hud.frontBrakeType === 'disc' ? 'Disc' : 'Drum'}</span>
                <span className="shrink-0">{hud.trafficCount} veh</span>
              </div>

              {hud.damage.overall > 5 && (
                <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center justify-between gap-2 pointer-events-auto">
                  <span className={`text-[10px] font-mono-num font-semibold ${hud.damage.overall > 50 ? 'text-red-400' : 'text-amber-300'}`}>
                    Dmg {Math.round(hud.damage.overall)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.repairBike()}
                    className="px-2 py-0.5 rounded-md bg-amber-500 hover:bg-amber-400 text-black text-[10px] font-semibold whitespace-nowrap"
                  >
                    Repair
                  </button>
                </div>
              )}
            </div>

            {/* Right column: compact action buttons + minimap */}
            <div className="flex flex-col items-end gap-2">
              <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  type="button"
                  onClick={triggerEngineStartStop}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    hud.engineOn
                      ? 'text-white/85 hover:bg-white/20'
                      : 'bg-amber-500 text-black hover:bg-amber-400'
                  }`}
                  style={
                    hud.engineOn
                      ? { backgroundColor: 'rgba(12, 15, 20, 0.78)', border: '1px solid rgba(255,255,255,0.16)' }
                      : undefined
                  }
                  title="Start or kill engine (K)"
                >
                  {hud.engineOn ? (
                    <>
                      <Power className="w-3.5 h-3.5" />
                      Kill
                    </>
                  ) : hud.hasSelfStart ? (
                    <>
                      <Zap className="w-3.5 h-3.5" />
                      Self-Start
                    </>
                  ) : (
                    <>
                      <Power className="w-3.5 h-3.5" />
                      Kick Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...settings, autoTransmission: !settings.autoTransmission };
                    handleSettingsChange(next);
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                  style={{ backgroundColor: 'rgba(12, 15, 20, 0.78)', border: '1px solid rgba(255,255,255,0.16)' }}
                >
                  {hud.autoTransmission ? 'Auto' : 'Manual'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowControls((v) => !v)}
                  className="p-2 rounded-lg text-white hover:bg-white/20 transition-colors"
                  style={{ backgroundColor: 'rgba(12, 15, 20, 0.78)', border: '1px solid rgba(255,255,255,0.16)' }}
                  title="Toggle on-screen controls (H)"
                  aria-label="Toggle controls"
                >
                  {showControls ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.respawn()}
                  className="p-2 rounded-lg text-white hover:bg-white/20 transition-colors"
                  style={{ backgroundColor: 'rgba(12, 15, 20, 0.78)', border: '1px solid rgba(255,255,255,0.16)' }}
                  title="Reset bike (R)"
                  aria-label="Reset bike"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => pushMenu('garage')}
                  className="p-2 rounded-lg text-white hover:bg-white/20 transition-colors"
                  style={{ backgroundColor: 'rgba(12, 15, 20, 0.78)', border: '1px solid rgba(255,255,255,0.16)' }}
                  title="Garage"
                  aria-label="Garage"
                >
                  <Wrench className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => pushMenu('paused')}
                  className="p-2 rounded-lg text-white hover:bg-white/20 transition-colors"
                  style={{ backgroundColor: 'rgba(12, 15, 20, 0.78)', border: '1px solid rgba(255,255,255,0.16)' }}
                  title="Pause (Esc)"
                  aria-label="Pause"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
              <Minimap x={hud.playerX} z={hud.playerZ} yaw={hud.playerYaw} />
            </div>
          </div>

          {/* Time Trial banner */}
          {hud.mode === 'timetrial' && (
            <div className="fixed top-4 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
              <div
                className="rounded-lg px-4 py-1.5 font-mono-num text-xs sm:text-sm font-semibold text-white"
                style={{ backgroundColor: 'rgba(12, 15, 20, 0.78)', border: '1px solid rgba(255,255,255,0.18)' }}
              >
                {hud.trialTimeS.toFixed(1)} s · {Math.round(hud.trialDistM)} m
              </div>
            </div>
          )}

          {/* Prominent Start Engine prompt when engine is off */}
          {!hud.engineOn && !hud.startingEngine && !hud.crashMessage && (
            <div className="fixed bottom-28 sm:bottom-32 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
              <button
                type="button"
                onClick={triggerEngineStartStop}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm shadow-lg transition-colors whitespace-nowrap"
              >
                {hud.hasSelfStart ? <Zap className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                {hud.hasSelfStart ? 'Press Self-Start (K)' : 'Kick Start Engine (K)'}
              </button>
            </div>
          )}

          {/* Live Wheelie Counter */}
          {hud.wheelieActive && !hud.crashMessage && (
            <div className="fixed top-16 left-1/2 -translate-x-1/2 z-10 pointer-events-none text-center">
              <div
                className="rounded-lg px-4 py-1.5 font-mono-num text-sm font-semibold text-amber-300"
                style={{ backgroundColor: 'rgba(12, 14, 18, 0.82)', border: '1px solid rgba(245,158,11,0.45)' }}
              >
                WHEELIE {hud.wheelieDistM} m · {hud.wheelieTimeS.toFixed(1)} s · {hud.wheelieDeg}°
              </div>
            </div>
          )}

          {/* Superman active notice */}
          {hud.supermanActive && !hud.crashMessage && (
            <div className="fixed top-26 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
              <div className="rounded-md px-3 py-1 text-xs font-semibold text-white bg-[#d92128]/90 whitespace-nowrap">
                Superman Tuck · Low Drag
              </div>
            </div>
          )}

          {/* Crash / Notice messages */}
          {(hud.crashMessage || hud.noticeMessage) && (
            <div className="fixed top-1/4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2.5 text-center px-4">
              <div
                className={`rounded-xl px-5 py-2.5 text-base sm:text-lg font-semibold ${
                  hud.crashMessage ? 'text-red-200' : 'text-white'
                }`}
                style={{
                  backgroundColor: hud.crashMessage ? 'rgba(120, 16, 20, 0.90)' : 'rgba(12, 15, 20, 0.84)',
                  border: hud.crashMessage ? '1px solid rgba(255,120,120,0.45)' : '1px solid rgba(255,255,255,0.16)',
                }}
              >
                {hud.crashMessage || hud.noticeMessage}
              </div>
              {hud.crashMessage && (
                <div className="flex items-center gap-2 pointer-events-auto">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.recoverFromCrash()}
                    className="px-4 py-2 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] text-xs font-semibold text-white whitespace-nowrap"
                  >
                    Recover Bike
                  </button>
                  {hud.damage.overall > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.repairBike();
                        engineRef.current?.recoverFromCrash();
                      }}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-black whitespace-nowrap"
                    >
                      Repair &amp; Recover
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Touch Controls */}
          {settings.showTouchControls && showControls && (
            <TouchControls
              layout={layout}
              editMode={editControls}
              leftHanded={settings.leftHanded}
              largeControls={settings.largeControls}
              onLayoutChange={handleLayoutChange}
              onExitEdit={() => setEditControls(false)}
              onInput={(k, v) => engineRef.current?.setInputKey(k, v)}
              onAction={handleTouchAction}
              supermanActive={hud.supermanActive}
              clutchActive={hud.clutchActive}
              gear={hud.gear}
            />
          )}
        </>
      )}

      {/* MOTORCYCLE SELECTOR SHOWROOM */}
      {menu === 'bikes' && (
        <BikeSelectModal
          selectedModelId={bikeConfig.modelId}
          onSelectModel={handleSelectModel}
          onCustomize={() => pushMenu('garage')}
          onRide={() => resetToMenu('playing')}
          onBack={goBack}
        />
      )}

      {/* GARAGE PANEL */}
      {menu === 'garage' && (
        <GaragePanel
          config={bikeConfig}
          timeOfDay={settings.timeOfDay}
          damage={hud.damage}
          onChange={handleBikeChange}
          onTimeOfDay={(t) => handleSettingsChange({ ...settings, timeOfDay: t })}
          onRepair={() => engineRef.current?.repairBike()}
          onOpenBikes={() => pushMenu('bikes')}
          onStartRide={() => resetToMenu('playing')}
          onBack={goBack}
        />
      )}

      {/* SETTINGS MODAL */}
      {menu === 'settings' && (
        <SettingsModal
          settings={settings}
          fps={hud.fps}
          onChange={handleSettingsChange}
          onEditControls={() => {
            handleSettingsChange({ ...settings, showTouchControls: true });
            setShowControls(true);
            resetToMenu('playing');
            setEditControls(true);
          }}
          onClose={goBack}
        />
      )}

      {/* WHEELIE TUTORIAL MODAL */}
      {menu === 'tutorial' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(6, 8, 12, 0.74)' }}>
          <div
            className="w-full max-w-lg rounded-xl p-6 text-white"
            style={{ backgroundColor: 'rgba(16, 20, 26, 0.97)', border: '1px solid rgba(255,255,255,0.14)' }}
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={goBack}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <h2 className="font-display text-3xl font-bold tracking-wide leading-none">Riding Guide</h2>
              </div>
              <button
                type="button"
                onClick={goBack}
                className="p-2 rounded-lg bg-white/8 hover:bg-white/16 text-white"
                aria-label="Close tutorial"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-white/85 leading-relaxed">
              <div>
                <div className="font-semibold text-white">1. Start the motorcycle</div>
                <p className="text-xs text-white/70 mt-0.5">
                  Classic kick-start bikes include Honda CG125, CD70, CD70 Dream, and Pridor (K or Kick Start button). Electric self-start models include CG125S, CG150, CB125F, CB150F, YBR125, YBR125G, YB125Z, YB125Z-DX, R15 V4 (6-speed), GS150, GR150, and GD110S.
                </p>
              </div>
              <div>
                <div className="font-semibold text-white">2. Braking &amp; reverse</div>
                <p className="text-xs text-white/70 mt-0.5">
                  Use <strong className="text-white">F</strong> for Front Brake and <strong className="text-white">S / ↓</strong> for Rear Brake. Hold <strong className="text-white">G</strong> (or keep holding <strong className="text-white">S / ↓</strong> while stopped) to walk the bike in Reverse. Front-disc models stop much stronger than drum-brake classics.
                </p>
              </div>
              <div>
                <div className="font-semibold text-white">3. Deliberate wheelies</div>
                <p className="text-xs text-white/70 mt-0.5">
                  Normal riding and throttle keep both wheels planted. Press and hold <strong className="text-white">Space</strong> (PC) or the <strong className="text-white">WHEELIE</strong> button (Android) while moving in gear to lift the front wheel. Release to set it down smoothly, or tap Rear Brake (<strong className="text-white">S / ↓</strong>) to drop faster.
                </p>
              </div>
              <div>
                <div className="font-semibold text-white">4. Superman tuck &amp; crash damage</div>
                <p className="text-xs text-white/70 mt-0.5">
                  Above 27 km/h, press <strong className="text-white">X</strong> for the low-drag Superman pose. Hitting traffic, barriers, bridge piers, poles, or trees visibly bends and scuffs bike parts — use Repair from the HUD or Garage.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={goBack}
                className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-sm font-medium"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => launchMode('wheelie')}
                className="px-5 py-2.5 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] text-sm font-semibold text-white"
              >
                Open Wheelie Practice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MENU */}
      {menu === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(6, 8, 12, 0.70)' }}>
          <div
            className="w-full max-w-sm rounded-xl p-6 text-white text-center space-y-2.5"
            style={{ backgroundColor: 'rgba(15, 19, 25, 0.96)', border: '1px solid rgba(255,255,255,0.14)' }}
          >
            <h2 className="font-display text-3xl font-bold tracking-wide mb-3">Paused</h2>
            <button
              type="button"
              onClick={() => resetToMenu('playing')}
              className="w-full py-3 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] font-semibold text-sm"
            >
              Resume Ride
            </button>
            <button
              type="button"
              onClick={() => pushMenu('bikes')}
              className="w-full py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm"
            >
              Switch Motorcycle (16)
            </button>
            <button
              type="button"
              onClick={() => pushMenu('garage')}
              className="w-full py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm"
            >
              Garage &amp; Customization
            </button>
            {hud.damage.overall > 0 && (
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.repairBike();
                  resetToMenu('playing');
                }}
                className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm"
              >
                Repair Bike ({Math.round(hud.damage.overall)}%)
              </button>
            )}
            <button
              type="button"
              onClick={() => pushMenu('settings')}
              className="w-full py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm"
            >
              Settings &amp; Graphics
            </button>
            <button
              type="button"
              onClick={() => pushMenu('tutorial')}
              className="w-full py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm"
            >
              Riding Guide
            </button>
            <button
              type="button"
              onClick={() => {
                setShowControls(true);
                resetToMenu('playing');
                setEditControls(true);
              }}
              className="w-full py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold text-sm"
            >
              Edit Control Layout
            </button>
            <button
              type="button"
              onClick={() => {
                handleLayoutChange(DEFAULT_CONTROL_LAYOUT);
                engineRef.current?.respawn();
                resetToMenu('playing');
              }}
              className="w-full py-2.5 rounded-lg bg-white/6 hover:bg-white/14 text-white/80 font-medium text-sm"
            >
              Reset Bike
            </button>
            <button
              type="button"
              onClick={handleExit}
              className="w-full py-2 rounded-lg bg-transparent hover:bg-white/8 text-white/60 font-medium text-sm"
            >
              Exit to Title
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
