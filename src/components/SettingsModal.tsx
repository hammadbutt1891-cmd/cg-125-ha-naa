import React, { useEffect, useState } from 'react';
import {
  AdvancedControlConfig,
  BrakeMode,
  ClutchMode,
  ControlPreset,
  DEFAULT_CONTROL_CONFIG,
  DEFAULT_KEY_BINDINGS,
  DifficultyLevel,
  FrameRateCap,
  GRAPHICS_PRESETS,
  GraphicsQuality,
  GraphicsSettings,
  KeyBindings,
  Level3,
  ShiftMode,
  SpaceAction,
  SpeedUnit,
  TimeOfDay,
} from '../game/types';
import { ArrowLeft, Gamepad2, Keyboard, RotateCcw, Sliders, Sparkles, Volume2, X } from 'lucide-react';
import { useViewport } from '../hooks/useViewport';

interface SettingsModalProps {
  settings: GraphicsSettings;
  controlConfig: AdvancedControlConfig;
  keyBindings: KeyBindings;
  fps?: number;
  onChange: (next: GraphicsSettings) => void;
  onControlConfigChange: (next: AdvancedControlConfig) => void;
  onKeyBindingsChange: (next: KeyBindings) => void;
  onEditControls: () => void;
  onClose: () => void;
}

type SettingsTab = 'graphics' | 'controls' | 'keys' | 'audio';

const QUALITIES: Array<{ id: GraphicsQuality; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
  { id: 'custom', label: 'Custom' },
];

const LEVELS: Array<{ id: Level3; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const WEATHERS: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'golden', label: 'Sunset' },
  { id: 'day', label: 'Afternoon' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'night', label: 'Night' },
  { id: 'rain', label: 'Rain' },
];

const DIFFICULTIES: Array<{ id: DifficultyLevel; label: string; desc: string }> = [
  { id: 'beginner', label: 'Beginner', desc: 'Forgiving balance assist' },
  { id: 'normal', label: 'Normal', desc: 'Balanced throttle control' },
  { id: 'pro', label: 'Pro', desc: 'Manual balance window' },
];

const KEY_LABELS: Array<{ key: Exclude<keyof KeyBindings, 'spaceAction'>; label: string }> = [
  { key: 'throttle', label: 'Throttle' },
  { key: 'rearBrake', label: 'Rear Brake' },
  { key: 'frontBrake', label: 'Front Brake' },
  { key: 'steerLeft', label: 'Steer Left' },
  { key: 'steerRight', label: 'Steer Right' },
  { key: 'clutch', label: 'Clutch' },
  { key: 'wheelie', label: 'Wheelie' },
  { key: 'shiftUp', label: 'Gear Up' },
  { key: 'shiftDown', label: 'Gear Down' },
  { key: 'reverse', label: 'Reverse' },
  { key: 'engineToggle', label: 'Start / Kill' },
  { key: 'pose', label: 'Cycle Pose' },
  { key: 'superman', label: 'Superman' },
  { key: 'camera', label: 'Camera' },
  { key: 'horn', label: 'Horn' },
  { key: 'highBeam', label: 'High Beam' },
  { key: 'turnLeft', label: 'Signal Left' },
  { key: 'turnRight', label: 'Signal Right' },
  { key: 'reset', label: 'Reset Bike' },
  { key: 'toggleHud', label: 'Toggle HUD' },
  { key: 'toggleAuto', label: 'Auto / Manual' },
];

function formatKeyCode(code: string): string {
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft') return 'L-Shift';
  if (code === 'ShiftRight') return 'R-Shift';
  if (code === 'ControlLeft') return 'L-Ctrl';
  if (code === 'ControlRight') return 'R-Ctrl';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5);
  return code;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  controlConfig,
  keyBindings,
  fps,
  onChange,
  onControlConfigChange,
  onKeyBindingsChange,
  onEditControls,
  onClose,
}) => {
  const vp = useViewport();
  const [tab, setTab] = useState<SettingsTab>('controls');
  const [rebinding, setRebinding] = useState<Exclude<keyof KeyBindings, 'spaceAction'> | null>(null);

  useEffect(() => {
    if (!rebinding) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRebinding(null);
        return;
      }
      onKeyBindingsChange({ ...keyBindings, [rebinding]: e.code });
      setRebinding(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [rebinding, keyBindings, onKeyBindingsChange]);

  const set = <K extends keyof GraphicsSettings>(k: K, v: GraphicsSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  const setGraphicKnob = <K extends keyof GraphicsSettings>(k: K, v: GraphicsSettings[K]) => {
    onChange({ ...settings, [k]: v, quality: 'custom' });
  };

  const applyPreset = (q: GraphicsQuality) => {
    if (q === 'custom') {
      onChange({ ...settings, quality: 'custom' });
      return;
    }
    const preset = GRAPHICS_PRESETS[q];
    onChange({ ...settings, quality: q, ...preset });
  };

  const setCtrl = <K extends keyof AdvancedControlConfig>(k: K, v: AdvancedControlConfig[K]) => {
    onControlConfigChange({ ...controlConfig, [k]: v });
  };

  const setCtrlCustom = <K extends keyof AdvancedControlConfig>(k: K, v: AdvancedControlConfig[K]) => {
    const nextPreset: ControlPreset =
      controlConfig.preset === 'classic' ? 'classic' : 'custom';
    onControlConfigChange({ ...controlConfig, [k]: v, preset: nextPreset });
  };

  const renderLevelPicker = (
    label: string,
    key: 'shadowQuality' | 'textureQuality' | 'reflectionQuality' | 'envDetail'
  ) => (
    <div>
      <div className="text-[11px] font-medium text-white/75 mb-1">{label}</div>
      <div className="grid grid-cols-3 gap-1">
        {LEVELS.map((lv) => (
          <button
            key={lv.id}
            type="button"
            onClick={() => setGraphicKnob(key, lv.id)}
            className={`py-1.5 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors ${
              settings[key] === lv.id ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/70 hover:bg-white/15'
            }`}
          >
            {lv.label}
          </button>
        ))}
      </div>
    </div>
  );

  const renderSlider = (
    label: string,
    valueText: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onVal: (v: number) => void
  ) => (
    <label className="block">
      <div className="flex justify-between mb-0.5 text-[11px]">
        <span className="text-white/85">{label}</span>
        <span className="font-mono-num text-white/75">{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onVal(Number(e.target.value))}
        className="cg-slider w-full"
      />
    </label>
  );

  const TABS: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'controls', label: 'Controls', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
    { id: 'graphics', label: 'Graphics', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'keys', label: 'PC Keys', icon: <Keyboard className="w-3.5 h-3.5" /> },
    { id: 'audio', label: 'Audio & Ride', icon: <Volume2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center ${vp.isCompact ? 'safe-overlay' : 'safe-overlay-desktop'}`}
      style={{ height: `${vp.height}px`, backgroundColor: 'rgba(6, 8, 12, 0.78)' }}
    >
      <div
        className={`w-full max-w-3xl max-h-full flex flex-col rounded-xl text-white overflow-hidden ${vp.isCompact ? 'p-3' : 'p-5'}`}
        style={{ backgroundColor: 'rgba(14, 18, 24, 0.98)', border: '1px solid rgba(255,255,255,0.14)' }}
      >
        {/* Header */}
        <div className={`flex items-center justify-between gap-2 border-b border-white/10 shrink-0 ${vp.isCompact ? 'pb-2 mb-2' : 'pb-3 mb-3'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <h2 className={`font-display font-bold tracking-wide leading-none ${vp.isCompact ? 'text-2xl' : 'text-3xl'}`}>
              Settings
            </h2>
            {typeof fps === 'number' && (
              <span className="text-[11px] font-mono-num text-white/55 whitespace-nowrap">{fps} FPS</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-white shrink-0"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="grid grid-cols-4 gap-1.5 shrink-0 mb-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setRebinding(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                tab === t.id ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/16'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto scroll-panel pr-1 space-y-3.5 text-sm">
          {/* ==================== CONTROLS TAB ==================== */}
          {tab === 'controls' && (
            <>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-white">Mobile Control Preset</span>
                  <span className="text-[10px] text-white/55">Saved automatically</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['classic', 'Classic Controls', 'Button layout'],
                      ['advanced', 'Advanced Simulator', 'Joystick + Clutch + Analog'],
                      ['custom', 'Custom Controls', 'Your custom tweaks'],
                    ] as Array<[ControlPreset, string, string]>
                  ).map(([id, label, desc]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCtrl('preset', id)}
                      className={`py-2 px-2 rounded-lg text-center transition-colors ${
                        controlConfig.preset === id
                          ? 'bg-[#d92128] text-white'
                          : 'bg-white/8 text-white/75 hover:bg-white/16'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{label}</div>
                      <div className="text-[9px] opacity-75 mt-0.5 leading-tight">{desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.showTouchControls}
                    onChange={(e) => set('showTouchControls', e.target.checked)}
                    className="w-4 h-4 accent-[#d92128]"
                  />
                  <span>On-screen controls</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.leftHanded}
                    onChange={(e) => set('leftHanded', e.target.checked)}
                    className="w-4 h-4 accent-[#d92128]"
                  />
                  <span>Left-handed mirror</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.largeControls}
                    onChange={(e) => set('largeControls', e.target.checked)}
                    className="w-4 h-4 accent-[#d92128]"
                  />
                  <span>Large buttons</span>
                </label>
              </div>

              {controlConfig.preset !== 'classic' && (
                <div className="pt-2.5 border-t border-white/10 space-y-3">
                  <div className="grid grid-cols-1 gap-3" style={{ gridTemplateColumns: vp.width < 560 ? '1fr' : '1fr 1fr 1fr' }}>
                    <div>
                      <div className="text-[11px] font-medium text-white/75 mb-1">Clutch Mode</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['slider', 'joystick', 'button'] as ClutchMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setCtrlCustom('clutchMode', m)}
                            className={`py-1.5 rounded-md text-[10px] font-semibold capitalize ${
                              controlConfig.clutchMode === m ? 'bg-amber-500 text-black' : 'bg-white/8 text-white/70 hover:bg-white/15'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-white/75 mb-1">Brake Mode</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['analog', 'combined', 'separate'] as BrakeMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setCtrlCustom('brakeMode', m)}
                            className={`py-1.5 rounded-md text-[10px] font-semibold capitalize ${
                              controlConfig.brakeMode === m ? 'bg-amber-500 text-black' : 'bg-white/8 text-white/70 hover:bg-white/15'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-white/75 mb-1">Gear Shifting</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['swipe', 'buttons', 'both'] as ShiftMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setCtrlCustom('shiftMode', m)}
                            className={`py-1.5 rounded-md text-[10px] font-semibold capitalize ${
                              controlConfig.shiftMode === m ? 'bg-amber-500 text-black' : 'bg-white/8 text-white/70 hover:bg-white/15'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={controlConfig.clutchEnabled}
                        onChange={(e) => setCtrlCustom('clutchEnabled', e.target.checked)}
                        className="w-4 h-4 accent-[#d92128]"
                      />
                      <span>Enable progressive clutch</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={controlConfig.analogThrottle}
                        onChange={(e) => setCtrlCustom('analogThrottle', e.target.checked)}
                        className="w-4 h-4 accent-[#d92128]"
                      />
                      <span>Analog throttle</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={controlConfig.analogBrake}
                        onChange={(e) => setCtrlCustom('analogBrake', e.target.checked)}
                        className="w-4 h-4 accent-[#d92128]"
                      />
                      <span>Analog braking</span>
                    </label>
                  </div>

                  <div className="grid gap-x-5 gap-y-2.5" style={{ gridTemplateColumns: vp.width < 520 ? '1fr' : '1fr 1fr' }}>
                    {renderSlider('Steering Sensitivity', `${controlConfig.steerSensitivity.toFixed(2)}×`, controlConfig.steerSensitivity, 0.5, 1.8, 0.05, (v) => setCtrlCustom('steerSensitivity', v))}
                    {renderSlider('Steering Dead Zone', `${Math.round(controlConfig.steerDeadZone * 100)}%`, controlConfig.steerDeadZone, 0.02, 0.25, 0.01, (v) => setCtrlCustom('steerDeadZone', v))}
                    {renderSlider('Clutch Sensitivity', `${controlConfig.clutchSensitivity.toFixed(2)}×`, controlConfig.clutchSensitivity, 0.5, 1.8, 0.05, (v) => setCtrlCustom('clutchSensitivity', v))}
                    {renderSlider('Clutch Response Speed', `${controlConfig.clutchResponse.toFixed(2)}×`, controlConfig.clutchResponse, 0.5, 2.0, 0.05, (v) => setCtrlCustom('clutchResponse', v))}
                    {renderSlider('Throttle Sensitivity', `${controlConfig.throttleSensitivity.toFixed(2)}×`, controlConfig.throttleSensitivity, 0.5, 1.8, 0.05, (v) => setCtrlCustom('throttleSensitivity', v))}
                    {renderSlider('Brake Sensitivity', `${controlConfig.brakeSensitivity.toFixed(2)}×`, controlConfig.brakeSensitivity, 0.5, 1.8, 0.05, (v) => setCtrlCustom('brakeSensitivity', v))}
                    {renderSlider('Swipe Shift Sensitivity', `${controlConfig.swipeSensitivity.toFixed(2)}×`, controlConfig.swipeSensitivity, 0.5, 1.8, 0.05, (v) => setCtrlCustom('swipeSensitivity', v))}
                    {renderSlider('Global Control Size', `${Math.round(controlConfig.globalScale * 100)}%`, controlConfig.globalScale, 0.7, 1.4, 0.05, (v) => setCtrlCustom('globalScale', v))}
                    {renderSlider('Global Opacity', `${Math.round(controlConfig.globalOpacity * 100)}%`, controlConfig.globalOpacity, 0.3, 1.0, 0.05, (v) => setCtrlCustom('globalOpacity', v))}
                  </div>
                </div>
              )}

              <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onEditControls}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] text-xs font-semibold text-white whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Customize HUD Layout
                </button>
                <button
                  type="button"
                  onClick={() => onControlConfigChange({ ...DEFAULT_CONTROL_CONFIG })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white/90 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Controls
                </button>
              </div>
            </>
          )}

          {/* ==================== GRAPHICS TAB ==================== */}
          {tab === 'graphics' && (
            <>
              <div>
                <div className="flex flex-wrap justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold">Graphics Preset</span>
                  <span className="text-[10px] text-white/55">Lower presets improve battery &amp; frame rate</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {QUALITIES.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => applyPreset(q.id)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        settings.quality === q.id ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-2.5" style={{ gridTemplateColumns: vp.width < 560 ? '1fr 1fr' : 'repeat(4, 1fr)' }}>
                {renderLevelPicker('Shadows', 'shadowQuality')}
                {renderLevelPicker('Textures', 'textureQuality')}
                {renderLevelPicker('Reflections', 'reflectionQuality')}
                {renderLevelPicker('Env Detail', 'envDetail')}
              </div>

              <div className="grid gap-x-5 gap-y-2.5" style={{ gridTemplateColumns: vp.width < 520 ? '1fr' : '1fr 1fr' }}>
                {renderSlider('Render Distance', `${Math.round(settings.renderDistance * 100)}%`, settings.renderDistance, 0.6, 1.6, 0.1, (v) => setGraphicKnob('renderDistance', v))}
                {renderSlider('Traffic Density', `${Math.round(settings.trafficDensity * 100)}%`, settings.trafficDensity, 0.2, 2.0, 0.1, (v) => setGraphicKnob('trafficDensity', v))}
                {renderSlider('Resolution Scale', `${Math.round(settings.resolutionScale * 100)}%`, settings.resolutionScale, 0.6, 1.4, 0.1, (v) => setGraphicKnob('resolutionScale', v))}
                {renderSlider('Motion Blur / Speed Lines', `${Math.round((settings.motionBlur ?? 0.65) * 100)}%`, settings.motionBlur ?? 0.65, 0, 1, 0.05, (v) => setGraphicKnob('motionBlur', v))}
                {renderSlider('Field of View (FOV)', `${settings.fov}°`, settings.fov, 60, 102, 1, (v) => set('fov', v))}
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-[11px] text-white/85">
                <input
                  type="checkbox"
                  checked={settings.antialias}
                  onChange={(e) => setGraphicKnob('antialias', e.target.checked)}
                  className="w-4 h-4 accent-[#d92128]"
                />
                <span>Anti-Aliasing (applies after app reload)</span>
              </label>

              <div className="pt-2.5 border-t border-white/10">
                <div className="text-xs font-semibold mb-1.5">Time of Day &amp; Weather</div>
                <div className="grid gap-1.5" style={{ gridTemplateColumns: vp.width < 540 ? 'repeat(3, 1fr)' : 'repeat(6, 1fr)' }}>
                  {WEATHERS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => set('timeOfDay', w.id)}
                      className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        settings.timeOfDay === w.id ? 'bg-amber-500 text-black' : 'bg-white/8 text-white/75 hover:bg-white/15'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ==================== PC KEYS TAB ==================== */}
          {tab === 'keys' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div>
                  <div className="text-xs font-semibold">Spacebar Primary Action</div>
                  <div className="text-[10px] text-white/55">Choose whether Space activates Wheelie or Clutch</div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['wheelie', 'clutch'] as SpaceAction[]).map((sa) => (
                    <button
                      key={sa}
                      type="button"
                      onClick={() => onKeyBindingsChange({ ...keyBindings, spaceAction: sa })}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold capitalize ${
                        keyBindings.spaceAction === sa ? 'bg-amber-500 text-black' : 'bg-white/8 text-white/75 hover:bg-white/15'
                      }`}
                    >
                      Space = {sa}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-1.5" style={{ gridTemplateColumns: vp.width < 540 ? '1fr 1fr' : 'repeat(3, 1fr)' }}>
                {KEY_LABELS.map(({ key, label }) => {
                  const isActive = rebinding === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRebinding(isActive ? null : key)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] transition-colors ${
                        isActive ? 'bg-amber-500 text-black font-semibold' : 'bg-white/6 hover:bg-white/14 text-white/85'
                      }`}
                    >
                      <span className="truncate">{label}</span>
                      <span className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded ${isActive ? 'bg-black/20 text-black' : 'bg-black/40 text-amber-300'}`}>
                        {isActive ? 'Press key...' : formatKeyCode(keyBindings[key])}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 flex justify-between items-center gap-2 border-t border-white/10">
                <span className="text-[10px] text-white/55">Click any action, then press a keyboard key (Esc to cancel)</span>
                <button
                  type="button"
                  onClick={() => {
                    setRebinding(null);
                    onKeyBindingsChange({ ...DEFAULT_KEY_BINDINGS });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Keys
                </button>
              </div>
            </>
          )}

          {/* ==================== AUDIO & RIDE TAB ==================== */}
          {tab === 'audio' && (
            <>
              <div>
                <div className="text-xs font-semibold mb-1.5">Wheelie &amp; Riding Difficulty</div>
                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTIES.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => set('difficulty', d.id)}
                      className={`py-2 px-2 rounded-lg text-center transition-colors ${
                        settings.difficulty === d.id ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                      }`}
                    >
                      <div className="text-[11px] font-semibold">{d.label}</div>
                      <div className="text-[9px] opacity-75 mt-0.5">{d.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-semibold mb-1.5">Transmission</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => set('autoTransmission', false)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold ${
                        !settings.autoTransmission ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                      }`}
                    >
                      Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => set('autoTransmission', true)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold ${
                        settings.autoTransmission ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                      }`}
                    >
                      Automatic
                    </button>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold mb-1.5">Speed Units</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['kmh', 'mph'] as SpeedUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => set('speedUnit', u)}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold ${
                          settings.speedUnit === u ? 'bg-white/25 text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                        }`}
                      >
                        {u === 'kmh' ? 'km/h' : 'mph'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-2 text-[11px]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoClutch}
                    onChange={(e) => set('autoClutch', e.target.checked)}
                    className="w-4 h-4 accent-[#d92128]"
                  />
                  <span>Auto-clutch assist when shifting</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoTuck ?? true}
                    onChange={(e) => set('autoTuck', e.target.checked)}
                    className="w-4 h-4 accent-[#d92128]"
                  />
                  <span>Auto-tuck chest at high speed</span>
                </label>
              </div>

              <div className="grid gap-x-5 gap-y-2.5 pt-2 border-t border-white/10" style={{ gridTemplateColumns: vp.width < 520 ? '1fr' : '1fr 1fr 1fr' }}>
                {renderSlider('Engine Volume', `${Math.round(settings.engineVolume * 100)}%`, settings.engineVolume, 0, 1, 0.05, (v) => set('engineVolume', v))}
                {renderSlider('Effects & Horn', `${Math.round(settings.effectsVolume * 100)}%`, settings.effectsVolume, 0, 1, 0.05, (v) => set('effectsVolume', v))}
                {renderSlider('Traffic & Ambient', `${Math.round(settings.ambientVolume * 100)}%`, settings.ambientVolume, 0, 1, 0.05, (v) => set('ambientVolume', v))}
              </div>

              <div className="grid gap-x-5 gap-y-2.5 pt-2 border-t border-white/10" style={{ gridTemplateColumns: vp.width < 520 ? '1fr' : '1fr 1fr 1fr' }}>
                {renderSlider('Steer / Cam Sensitivity', `${settings.cameraSensitivity.toFixed(1)}×`, settings.cameraSensitivity, 0.5, 1.8, 0.1, (v) => set('cameraSensitivity', v))}
                {renderSlider('Camera Shake', `${Math.round(settings.cameraShake * 100)}%`, settings.cameraShake, 0, 1.5, 0.05, (v) => set('cameraShake', v))}
                {renderSlider('Head Movement', `${Math.round((settings.headMovement ?? 0.8) * 100)}%`, settings.headMovement ?? 0.8, 0, 1.5, 0.05, (v) => set('headMovement', v))}
              </div>

              <div>
                <div className="text-xs font-semibold mb-1.5">Frame Rate Target</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      [30, '30 FPS'],
                      [60, '60 FPS'],
                      [0, 'Unlimited'],
                    ] as Array<[FrameRateCap, string]>
                  ).map(([cap, label]) => (
                    <button
                      key={cap}
                      type="button"
                      onClick={() => set('frameRateCap', cap)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold ${
                        settings.frameRateCap === cap ? 'bg-white/25 text-white' : 'bg-white/8 text-white/70 hover:bg-white/15'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="mt-3 pt-2.5 border-t border-white/10 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] font-semibold text-xs text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
