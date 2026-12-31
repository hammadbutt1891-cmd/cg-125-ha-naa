import React from 'react';
import {
  DifficultyLevel,
  FrameRateCap,
  GraphicsQuality,
  GraphicsSettings,
  Level3,
  SpeedUnit,
  TimeOfDay,
} from '../game/types';
import { ArrowLeft, X } from 'lucide-react';
import { useViewport } from '../hooks/useViewport';

interface SettingsModalProps {
  settings: GraphicsSettings;
  fps?: number;
  onChange: (next: GraphicsSettings) => void;
  onEditControls: () => void;
  onClose: () => void;
}

const QUALITIES: Array<{ id: GraphicsQuality; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const LEVELS: Array<{ id: Level3; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const WEATHERS: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'day', label: 'Day' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'night', label: 'Night' },
  { id: 'rain', label: 'Rain' },
];

const DIFFICULTIES: Array<{ id: DifficultyLevel; label: string; desc: string }> = [
  { id: 'beginner', label: 'Beginner', desc: 'Forgiving wheelie assist' },
  { id: 'normal', label: 'Normal', desc: 'Balanced throttle control' },
  { id: 'pro', label: 'Pro', desc: 'Manual balance window' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  fps,
  onChange,
  onEditControls,
  onClose,
}) => {
  const vp = useViewport();
  const set = <K extends keyof GraphicsSettings>(k: K, v: GraphicsSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  const renderLevelPicker = (label: string, key: 'shadowQuality' | 'textureQuality' | 'reflectionQuality' | 'envDetail') => (
    <div>
      <div className="text-[11px] font-medium text-white/75 mb-1.5">{label}</div>
      <div className="grid grid-cols-3 gap-1">
        {LEVELS.map((lv) => (
          <button
            key={lv.id}
            type="button"
            onClick={() => set(key, lv.id)}
            className={`py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
              settings[key] === lv.id ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/70 hover:bg-white/15'
            }`}
          >
            {lv.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center ${vp.isCompact ? 'safe-overlay' : 'safe-overlay-desktop'}`}
      style={{ height: `${vp.height}px`, backgroundColor: 'rgba(6, 8, 12, 0.74)' }}
    >
      <div
        className={`w-full max-w-2xl max-h-full overflow-y-auto scroll-panel rounded-xl text-white ${vp.isCompact ? 'p-4' : 'p-6'}`}
        style={{ backgroundColor: 'rgba(16, 20, 26, 0.97)', border: '1px solid rgba(255,255,255,0.14)' }}
      >
        <div className={`flex items-center justify-between border-b border-white/10 ${vp.isCompact ? 'mb-3.5 pb-2.5' : 'mb-5 pb-3.5'}`}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-3xl font-bold tracking-wide leading-none">Settings</h2>
              {typeof fps === 'number' && (
                <span className="text-xs font-mono-num text-white/55">{fps} FPS</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-white/8 hover:bg-white/16 text-white"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5 text-sm">
          {/* Graphics Preset */}
          <div>
            <div className="flex flex-wrap justify-between gap-2 mb-2">
              <span className="font-medium">Graphics Preset</span>
              <span className="text-white/55 text-xs">Low or Medium recommended on integrated laptops</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {QUALITIES.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => set('quality', q.id)}
                  className={`py-2 rounded-lg font-semibold whitespace-nowrap transition-colors ${
                    settings.quality === q.id ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {/* Granular V4 Graphics Options */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            {renderLevelPicker('Shadow Quality', 'shadowQuality')}
            {renderLevelPicker('Texture Quality', 'textureQuality')}
            {renderLevelPicker('Reflections', 'reflectionQuality')}
            {renderLevelPicker('Env Detail', 'envDetail')}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Render Distance</span>
                <span className="font-mono-num text-white/80">{Math.round(settings.renderDistance * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.1}
                value={settings.renderDistance}
                onChange={(e) => set('renderDistance', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Traffic Density</span>
                <span className="font-mono-num text-white/80">{Math.round(settings.trafficDensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={2.0}
                step={0.1}
                value={settings.trafficDensity}
                onChange={(e) => set('trafficDensity', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>
          </div>

          <label className="flex items-center gap-3 cursor-pointer text-xs text-white/85">
            <input
              type="checkbox"
              checked={settings.antialias}
              onChange={(e) => set('antialias', e.target.checked)}
              className="w-4 h-4 accent-[#d92128]"
            />
            <span>Anti-Aliasing (applies on next reload)</span>
          </label>

          {/* Time of Day / Weather */}
          <div className="pt-2 border-t border-white/10">
            <div className="font-medium mb-2">Lighting &amp; Weather</div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {WEATHERS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => set('timeOfDay', w.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    settings.timeOfDay === w.id ? 'bg-amber-500 text-black' : 'bg-white/8 text-white/75 hover:bg-white/15'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          {/* Riding Difficulty */}
          <div>
            <div className="font-medium mb-2">Wheelie &amp; Riding Difficulty</div>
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
                  <div className="text-xs font-semibold">{d.label}</div>
                  <div className="text-[10px] opacity-75 mt-0.5">{d.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Transmission & Units */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="font-medium mb-2">Transmission</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => set('autoTransmission', false)}
                  className={`py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    !settings.autoTransmission ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                  }`}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => set('autoTransmission', true)}
                  className={`py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    settings.autoTransmission ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                  }`}
                >
                  Automatic
                </button>
              </div>
            </div>

            <div>
              <div className="font-medium mb-2">Speed Units</div>
              <div className="grid grid-cols-2 gap-2">
                {(['kmh', 'mph'] as SpeedUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => set('speedUnit', u)}
                    className={`py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      settings.speedUnit === u ? 'bg-white/25 text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                    }`}
                  >
                    {u === 'kmh' ? 'km/h' : 'mph'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer text-xs text-white/85">
            <input
              type="checkbox"
              checked={settings.autoClutch}
              onChange={(e) => set('autoClutch', e.target.checked)}
              className="w-4 h-4 accent-[#d92128]"
            />
            <span>Auto-clutch assist when shifting or stopping</span>
          </label>

          {/* Display & Camera Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 pt-3 border-t border-white/10">
            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Resolution Scale</span>
                <span className="font-mono-num text-white/80">{Math.round(settings.resolutionScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.1}
                value={settings.resolutionScale}
                onChange={(e) => set('resolutionScale', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Field of View (FOV)</span>
                <span className="font-mono-num text-white/80">{settings.fov}°</span>
              </div>
              <input
                type="range"
                min={60}
                max={102}
                step={1}
                value={settings.fov}
                onChange={(e) => set('fov', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Camera &amp; Steer Sensitivity</span>
                <span className="font-mono-num text-white/80">{settings.cameraSensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.1}
                value={settings.cameraSensitivity}
                onChange={(e) => set('cameraSensitivity', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Camera Shake</span>
                <span className="font-mono-num text-white/80">{Math.round(settings.cameraShake * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={settings.cameraShake}
                onChange={(e) => set('cameraShake', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Speed Lines / Peripheral Blur</span>
                <span className="font-mono-num text-white/80">{Math.round((settings.motionBlur ?? 0.65) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.motionBlur ?? 0.65}
                onChange={(e) => set('motionBlur', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Rider Head Movement</span>
                <span className="font-mono-num text-white/80">{Math.round((settings.headMovement ?? 0.8) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={settings.headMovement ?? 0.8}
                onChange={(e) => set('headMovement', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>
          </div>

          <label className="flex items-center gap-3 cursor-pointer text-xs text-white/85">
            <input
              type="checkbox"
              checked={settings.autoTuck ?? true}
              onChange={(e) => set('autoTuck', e.target.checked)}
              className="w-4 h-4 accent-[#d92128]"
            />
            <span>Auto-tuck rider chest toward tank at high speed</span>
          </label>

          {/* Audio Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-3 pt-3 border-t border-white/10">
            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Engine Volume</span>
                <span className="font-mono-num text-white/80">{Math.round(settings.engineVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.engineVolume}
                onChange={(e) => set('engineVolume', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Effects &amp; Horn</span>
                <span className="font-mono-num text-white/80">{Math.round(settings.effectsVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.effectsVolume}
                onChange={(e) => set('effectsVolume', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between mb-1 text-xs">
                <span>Traffic &amp; Ambient</span>
                <span className="font-mono-num text-white/80">{Math.round(settings.ambientVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.ambientVolume}
                onChange={(e) => set('ambientVolume', Number(e.target.value))}
                className="cg-slider w-full"
              />
            </label>
          </div>

          {/* Frame rate cap */}
          <div>
            <div className="font-medium mb-2 text-xs">Frame Rate Target</div>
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
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                    settings.frameRateCap === cap ? 'bg-white/25 text-white' : 'bg-white/8 text-white/70 hover:bg-white/15'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Touch Controls & Accessibility */}
          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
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
            <button
              type="button"
              onClick={onEditControls}
              className="px-4 py-2 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-semibold whitespace-nowrap"
            >
              Customize Control Layout
            </button>
          </div>

          {/* Keyboard Reference */}
          <div className="pt-3 border-t border-white/10 text-xs text-white/65 grid grid-cols-2 sm:grid-cols-3 gap-y-1.5 gap-x-4">
            <span><strong className="text-white">K</strong> Start / Kill engine</span>
            <span><strong className="text-white">W / ↑</strong> Throttle</span>
            <span><strong className="text-white">S / ↓</strong> Rear brake / Reverse</span>
            <span><strong className="text-white">G</strong> Reverse (hold)</span>
            <span><strong className="text-white">F</strong> Front brake</span>
            <span><strong className="text-white">A / D / ← →</strong> Steer</span>
            <span><strong className="text-white">Shift</strong> Clutch</span>
            <span><strong className="text-white">Space</strong> Wheelie</span>
            <span><strong className="text-white">E / Q</strong> Gear + / −</span>
            <span><strong className="text-white">X</strong> Superman tuck</span>
            <span><strong className="text-white">P</strong> Cycle pose</span>
            <span><strong className="text-white">V</strong> Camera (3 views)</span>
            <span><strong className="text-white">B</strong> Horn</span>
            <span><strong className="text-white">L</strong> High beam</span>
            <span><strong className="text-white">Z / C</strong> Turn signals</span>
            <span><strong className="text-white">H / R</strong> Controls / Reset</span>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] font-semibold text-sm text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
