import React, { useState } from 'react';
import { BIKE_MODEL_ORDER, BIKE_MODELS } from '../game/bikes';
import {
  BikeConfig,
  BikeModelId,
  CARB_SPECS,
  CarbVariant,
  DamageState,
  EXHAUST_SPECS,
  ExhaustVariant,
  FenderVariant,
  FootrestVariant,
  GripVariant,
  HandlebarVariant,
  HeadlightVariant,
  IndicatorVariant,
  MirrorVariant,
  PAINT_HEX,
  PaintVariant,
  PlateVariant,
  RearBracketVariant,
  RimVariant,
  SPROCKET_SPECS,
  SeatVariant,
  SprocketVariant,
  StickerVariant,
  SUSPENSION_SPECS,
  SuspensionVariant,
  TUNE_SPECS,
  TimeOfDay,
  TuneStage,
  TyreVariant,
} from '../game/types';
import { ArrowLeft, LayoutGrid, Play, RotateCcw, Wrench } from 'lucide-react';
import { useViewport } from '../hooks/useViewport';

interface GaragePanelProps {
  config: BikeConfig;
  timeOfDay: TimeOfDay;
  damage: DamageState;
  onChange: (next: BikeConfig) => void;
  onTimeOfDay: (t: TimeOfDay) => void;
  onRepair: () => void;
  onOpenBikes: () => void;
  onStartRide: () => void;
  onBack: () => void;
}

type GarageTab = 'model' | 'body' | 'parts' | 'exhaust' | 'tuning' | 'rider';

const TABS: Array<{ id: GarageTab; label: string }> = [
  { id: 'model', label: 'Model' },
  { id: 'body', label: 'Body & Lights' },
  { id: 'parts', label: 'Wheels & Trim' },
  { id: 'exhaust', label: 'Exhaust' },
  { id: 'tuning', label: 'Tuning & Wear' },
  { id: 'rider', label: 'Rider' },
];

const PAINTS: Array<{ id: PaintVariant; label: string }> = [
  { id: 'red', label: 'Red' },
  { id: 'black', label: 'Black' },
  { id: 'blue', label: 'Blue' },
  { id: 'gold', label: 'Gold' },
  { id: 'green', label: 'Green' },
  { id: 'grey', label: 'Grey' },
  { id: 'white', label: 'White' },
];

const STICKERS: Array<{ id: StickerVariant; label: string }> = [
  { id: 'factory', label: 'Factory' },
  { id: 'racing', label: 'Racing' },
  { id: 'retro', label: 'Retro' },
  { id: 'clean', label: 'Clean' },
];

const SEATS: Array<{ id: SeatVariant; label: string }> = [
  { id: 'stock', label: 'Stock' },
  { id: 'stunt', label: 'Stunt' },
  { id: 'cafe', label: 'Cafe' },
  { id: 'sport', label: 'Sport' },
];

const BARS: Array<{ id: HandlebarVariant; label: string }> = [
  { id: 'stock', label: 'Stock' },
  { id: 'clubman', label: 'Low Sport' },
  { id: 'tall', label: 'High Rise' },
  { id: 'drag', label: 'Drag Bar' },
];

const HEADLIGHTS: Array<{ id: HeadlightVariant; label: string }> = [
  { id: 'rect_chrome', label: 'Rect Chrome' },
  { id: 'round_halogen', label: 'Round Classic' },
  { id: 'round_led', label: 'Round LED' },
  { id: 'bikini_fairing', label: 'Sport Fairing' },
];

const INDICATORS: Array<{ id: IndicatorVariant; label: string }> = [
  { id: 'oval_amber', label: 'Oval Amber' },
  { id: 'round_chrome', label: 'Round Chrome' },
  { id: 'led_slim', label: 'LED Slim' },
];

const FENDERS: Array<{ id: FenderVariant; label: string }> = [
  { id: 'chrome', label: 'Chrome' },
  { id: 'painted', label: 'Painted' },
  { id: 'short_bob', label: 'Short Bob' },
];

const RIMS: Array<{ id: RimVariant; label: string; swatch: string }> = [
  { id: 'chrome', label: 'Chrome', swatch: '#d5dbe2' },
  { id: 'black', label: 'Black', swatch: '#1e232a' },
  { id: 'gold', label: 'Gold', swatch: '#d4a23b' },
  { id: 'alloy_silver', label: 'Alloy', swatch: '#a7b0bb' },
];

const TYRES: Array<{ id: TyreVariant; label: string }> = [
  { id: 'street', label: 'Street' },
  { id: 'sport', label: 'Sport Wide' },
  { id: 'dual', label: 'Dual Purpose' },
  { id: 'narrow', label: 'Narrow' },
];

const GRIPS: Array<{ id: GripVariant; label: string }> = [
  { id: 'ribbed', label: 'Ribbed' },
  { id: 'sport', label: 'Sport' },
  { id: 'classic', label: 'Classic' },
];

const FOOTRESTS: Array<{ id: FootrestVariant; label: string }> = [
  { id: 'rubber', label: 'Rubber' },
  { id: 'alloy', label: 'Alloy' },
  { id: 'rearset', label: 'Rearset' },
];

const MIRROR_STYLES: Array<{ id: MirrorVariant; label: string }> = [
  { id: 'chrome_oval', label: 'Oval Chrome' },
  { id: 'chrome_round', label: 'Round Chrome' },
  { id: 'black_sport', label: 'Black Sport' },
  { id: 'bar_end', label: 'Bar-End' },
];

const PLATES: Array<{ id: PlateVariant; label: string }> = [
  { id: 'punjab', label: 'Punjab' },
  { id: 'islamabad', label: 'Islamabad' },
  { id: 'sindh', label: 'Sindh' },
  { id: 'none', label: 'None' },
];

const REAR_BRACKETS: Array<{ id: RearBracketVariant; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'rack', label: 'Black Rack' },
  { id: 'chromeCarrier', label: 'Chrome Carrier' },
  { id: 'stuntBar', label: 'Stunt Bar' },
];

const EXHAUST_ORDER: ExhaustVariant[] = ['stock', 'short', 'bass', 'racing', 'open_pipe'];
const TUNE_ORDER: TuneStage[] = ['stock', 'tuned', 'performance', 'hyper'];
const SUSPENSION_ORDER: SuspensionVariant[] = ['stock', 'soft', 'sport', 'stiff'];
const CARB_ORDER: CarbVariant[] = ['stock', 'jetted', 'flat_slide', 'race_carb'];
const SPROCKET_ORDER: SprocketVariant[] = ['stock', 'accel', 'speed', 'stunt'];

const JACKET_COLORS: Array<{ hex: string; label: string }> = [
  { hex: '#202b38', label: 'Navy' },
  { hex: '#202429', label: 'Charcoal' },
  { hex: '#4a5539', label: 'Olive' },
  { hex: '#5f252a', label: 'Burgundy' },
  { hex: '#7c5c3e', label: 'Tan' },
];

const TIMES: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'golden', label: 'Golden' },
  { id: 'day', label: 'Day' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'night', label: 'Night' },
  { id: 'rain', label: 'Rain' },
];

function configForModelDefaults(current: BikeConfig, id: BikeModelId): BikeConfig {
  const s = BIKE_MODELS[id];
  return {
    ...current,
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
    mirrors: true,
    crashGuard: true,
    mudFlap: true,
    rearBracket: 'none',
    suspension: 'stock',
    carburetor: 'stock',
    sprocket: 'stock',
    tune: 'stock',
    dustLevel: id === 'cg125' ? 0.18 : 0.10,
  };
}

export const GaragePanel: React.FC<GaragePanelProps> = ({
  config,
  timeOfDay,
  damage,
  onChange,
  onTimeOfDay,
  onRepair,
  onOpenBikes,
  onStartRide,
  onBack,
}) => {
  const [tab, setTab] = useState<GarageTab>('model');
  const vp = useViewport();
  const activeSpec = BIKE_MODELS[config.modelId];

  const update = <K extends keyof BikeConfig>(k: K, v: BikeConfig[K]) => {
    onChange({ ...config, [k]: v });
  };

  const selectModel = (id: BikeModelId) => {
    onChange(configForModelDefaults(config, id));
  };

  return (
    <div
      className={`fixed inset-0 z-30 pointer-events-none flex flex-col justify-between ${
        vp.isCompact ? 'safe-overlay gap-1.5' : 'safe-overlay-desktop gap-3'
      }`}
      style={{ height: `${vp.height}px` }}
    >
      {/* Top minimal bar */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            className={`inline-flex items-center gap-1.5 rounded-lg font-semibold text-white hover:bg-white/15 transition-colors whitespace-nowrap shrink-0 ${
              vp.isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
            }`}
            style={{ backgroundColor: 'rgba(14, 17, 22, 0.88)', border: '1px solid rgba(255,255,255,0.16)' }}
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          {damage.overall > 0 && (
            <button
              type="button"
              onClick={onRepair}
              className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-black transition-colors whitespace-nowrap shrink-0 ${
                vp.isCompact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Repair ({Math.round(damage.overall)}%)
            </button>
          )}
        </div>

        {!vp.isCompact && (
          <div className="text-center pointer-events-none">
            <p className="font-display text-2xl font-bold tracking-wide text-white leading-none">
              {activeSpec.name}
            </p>
            <p className="text-xs text-white/70 mt-1">
              {activeSpec.cc}cc · {activeSpec.gears}-Speed · {activeSpec.frontBrake === 'disc' ? 'Front Disc' : 'Drum'} · Drag to orbit
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onStartRide}
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-lg font-semibold text-white bg-[#d92128] hover:bg-[#ef2b33] transition-colors whitespace-nowrap shrink-0 ${
            vp.isCompact ? 'px-4 py-1.5 text-xs' : 'px-5 py-2.5 text-sm'
          }`}
        >
          <Play className={vp.isCompact ? 'w-3.5 h-3.5 fill-current' : 'w-4 h-4 fill-current'} />
          Start Ride
        </button>
      </div>

      {/* Unified bottom compact customizer dock — keeps 3D bike unobstructed in center */}
      <div
        className={`pointer-events-auto w-full max-w-6xl mx-auto rounded-xl text-white ${vp.isCompact ? 'p-2' : 'p-4'}`}
        style={{ backgroundColor: 'rgba(13, 16, 21, 0.92)', border: '1px solid rgba(255,255,255,0.14)' }}
      >
        {/* Tab Row + Reset */}
        <div className={`flex items-center justify-between gap-2 border-b border-white/10 overflow-x-auto scroll-x-panel ${
          vp.isCompact ? 'mb-1.5 pb-1.5' : 'mb-3 pb-2.5'
        }`}>
          <div className="flex items-center gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  vp.isCompact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
                } ${
                  tab === t.id ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/16'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onChange(configForModelDefaults(config, config.modelId))}
            className={`inline-flex items-center gap-1 rounded-lg bg-white/8 hover:bg-white/16 text-[11px] font-medium text-white/80 whitespace-nowrap shrink-0 ${
              vp.isCompact ? 'px-2 py-1' : 'px-2.5 py-1.5'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Bike
          </button>
        </div>

        {/* Active Tab Content */}
        <div
          className={`overflow-y-auto scroll-panel pr-0.5 ${vp.isCompact ? '' : 'max-h-44'}`}
          style={vp.isCompact ? { maxHeight: `${Math.max(96, Math.round(vp.height * 0.34))}px` } : undefined}
        >
          {tab === 'model' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-white/75">
                  <span className="font-semibold text-white">{activeSpec.name}</span> — {activeSpec.tagline}
                </div>
                <button
                  type="button"
                  onClick={onOpenBikes}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Browse All {BIKE_MODEL_ORDER.length} Bikes
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-1.5">
                {BIKE_MODEL_ORDER.map((id) => {
                  const v = BIKE_MODELS[id];
                  const active = config.modelId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectModel(id)}
                      className={`text-left rounded-lg px-2.5 py-2 transition-colors ${
                        active ? 'bg-white/16 text-white' : 'bg-white/5 text-white/80 hover:bg-white/10'
                      }`}
                      style={{ border: active ? '1px solid #ef2b33' : '1px solid rgba(255,255,255,0.08)' }}
                    >
                      <div className="font-semibold text-xs truncate">{v.shortName}</div>
                      <div className="text-[10px] font-mono-num text-white/55 mt-0.5">
                        {v.cc}cc · {v.gears}G
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'body' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="lg:col-span-2">
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Paint Finish</div>
                <div className="flex flex-wrap gap-1.5">
                  {PAINTS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => update('paint', p.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        config.paint === p.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                      style={{ border: config.paint === p.id ? '1px solid rgba(255,255,255,0.65)' : '1px solid transparent' }}
                    >
                      <span className="w-3 h-3 rounded-sm border border-white/40 shrink-0" style={{ backgroundColor: PAINT_HEX[p.id] }} />
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Stickers / Decals</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {STICKERS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => update('sticker', s.id)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        config.sticker === s.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Seat Style</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SEATS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => update('seat', s.id)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        config.seat === s.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Handlebars</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BARS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => update('handlebars', b.id)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        config.handlebars === b.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Headlight</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {HEADLIGHTS.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => update('headlight', h.id)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.headlight === h.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Indicators</div>
                <div className="grid grid-cols-3 gap-1">
                  {INDICATORS.map((ind) => (
                    <button
                      key={ind.id}
                      type="button"
                      onClick={() => update('indicators', ind.id)}
                      className={`px-1.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.indicators === ind.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {ind.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Mudguards / Fenders</div>
                <div className="grid grid-cols-3 gap-1">
                  {FENDERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => update('fender', f.id)}
                      className={`px-1.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.fender === f.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'parts' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Wheel Rims</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RIMS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => update('rims', r.id)}
                      className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        config.rims === r.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                      style={{ border: config.rims === r.id ? '1px solid rgba(255,255,255,0.65)' : '1px solid transparent' }}
                    >
                      <span className="w-2.5 h-2.5 rounded-sm border border-white/40 shrink-0" style={{ backgroundColor: r.swatch }} />
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Tyres</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TYRES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => update('tyre', t.id)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.tyre === t.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Mirror Style</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MIRROR_STYLES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => update('mirrorStyle', m.id)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.mirrorStyle === m.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Rear Bracket</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {REAR_BRACKETS.map((rb) => (
                    <button
                      key={rb.id}
                      type="button"
                      onClick={() => update('rearBracket', rb.id)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.rearBracket === rb.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/75 hover:bg-white/12'
                      }`}
                    >
                      {rb.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Grips</div>
                <div className="grid grid-cols-3 gap-1">
                  {GRIPS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => update('grip', g.id)}
                      className={`px-1.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.grip === g.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Footrests</div>
                <div className="grid grid-cols-3 gap-1">
                  {FOOTRESTS.map((fr) => (
                    <button
                      key={fr.id}
                      type="button"
                      onClick={() => update('footrest', fr.id)}
                      className={`px-1.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.footrest === fr.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {fr.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">License Plate</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PLATES.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => update('plate', pl.id)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config.plate === pl.id ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/70 hover:bg-white/12'
                      }`}
                    >
                      {pl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Toggles</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['crashGuard', 'Guard'],
                      ['mirrors', 'Mirrors'],
                      ['mudFlap', 'Flap'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => update(key, !config[key])}
                      className={`px-1.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                        config[key] ? 'bg-white/22 text-white' : 'bg-white/5 text-white/50 hover:bg-white/12'
                      }`}
                      style={{ border: config[key] ? '1px solid rgba(255,255,255,0.45)' : '1px solid transparent' }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'exhaust' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {EXHAUST_ORDER.map((exId) => {
                const ex = EXHAUST_SPECS[exId];
                const active = config.exhaust === exId;
                return (
                  <button
                    key={exId}
                    type="button"
                    onClick={() => update('exhaust', exId)}
                    className={`text-left rounded-lg p-2.5 transition-colors ${
                      active ? 'bg-[#d92128] text-white' : 'bg-white/5 text-white/80 hover:bg-white/12'
                    }`}
                  >
                    <div className="text-xs font-semibold flex items-center justify-between gap-1">
                      <span>{ex.short}</span>
                      {ex.torqueMult > 1 && (
                        <span className="text-[10px] font-mono-num opacity-95">
                          +{Math.round((ex.torqueMult - 1) * 100)}%
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] opacity-85 mt-0.5 font-medium">{ex.name}</div>
                    <div className="text-[10px] opacity-70 mt-1 leading-snug">{ex.desc}</div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'tuning' && (
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Engine Stage</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {TUNE_ORDER.map((id) => {
                    const t = TUNE_SPECS[id];
                    const active = config.tune === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => update('tune', id)}
                        className={`text-left rounded-lg p-2.5 transition-colors ${
                          active ? 'bg-white/16 text-white' : 'bg-white/5 text-white/80 hover:bg-white/10'
                        }`}
                        style={{ border: active ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.08)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs">{t.label}</span>
                          {t.topSpeedBonusKmh > 0 && (
                            <span className="text-[10px] font-mono-num text-amber-300 shrink-0">
                              +{t.topSpeedBonusKmh} km/h
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-white/60 mt-1 leading-snug">{t.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div>
                  <div className="text-[11px] font-semibold text-white/60 mb-1.5">Suspension</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SUSPENSION_ORDER.map((id) => {
                      const sp = SUSPENSION_SPECS[id];
                      const active = config.suspension === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update('suspension', id)}
                          className={`text-left rounded-lg px-2.5 py-2 transition-colors ${
                            active ? 'bg-white/16 text-white' : 'bg-white/5 text-white/75 hover:bg-white/10'
                          }`}
                          style={{ border: active ? '1px solid #ef2b33' : '1px solid rgba(255,255,255,0.08)' }}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-sm border border-white/40 shrink-0"
                              style={{ backgroundColor: `#${sp.springHex.toString(16).padStart(6, '0')}` }}
                            />
                            <span className="text-[11px] font-semibold truncate">{sp.label}</span>
                          </div>
                          <div className="text-[10px] text-white/55 mt-0.5 leading-snug">{sp.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-white/60 mb-1.5">Carburetor &amp; Intake</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CARB_ORDER.map((id) => {
                      const cb = CARB_SPECS[id];
                      const active = config.carburetor === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update('carburetor', id)}
                          className={`text-left rounded-lg px-2.5 py-2 transition-colors ${
                            active ? 'bg-white/16 text-white' : 'bg-white/5 text-white/75 hover:bg-white/10'
                          }`}
                          style={{ border: active ? '1px solid #ef2b33' : '1px solid rgba(255,255,255,0.08)' }}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold truncate">{cb.label}</span>
                            {cb.torqueMult > 1 && (
                              <span className="text-[10px] font-mono-num text-amber-300 shrink-0">
                                +{Math.round((cb.torqueMult - 1) * 100)}%
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-white/55 mt-0.5 leading-snug">{cb.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-white/60 mb-1.5">Rear Sprocket</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SPROCKET_ORDER.map((id) => {
                      const sk = SPROCKET_SPECS[id];
                      const active = config.sprocket === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update('sprocket', id)}
                          className={`text-left rounded-lg px-2.5 py-2 transition-colors ${
                            active ? 'bg-white/16 text-white' : 'bg-white/5 text-white/75 hover:bg-white/10'
                          }`}
                          style={{ border: active ? '1px solid #ef2b33' : '1px solid rgba(255,255,255,0.08)' }}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold truncate">{sk.label}</span>
                            <span className="text-[10px] font-mono-num text-white/70 shrink-0">{sk.teethLabel}</span>
                          </div>
                          <div className="text-[10px] text-white/55 mt-0.5 leading-snug">{sk.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <label className="block max-w-sm">
                <div className="flex justify-between mb-1 text-xs">
                  <span className="text-white/75">Road Dust / Wear</span>
                  <span className="font-mono-num text-white/85">{Math.round(config.dustLevel * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.dustLevel}
                  onChange={(e) => update('dustLevel', Number(e.target.value))}
                  className="cg-slider w-full"
                />
              </label>
            </div>
          )}

          {tab === 'rider' && (
            <div className="flex flex-wrap items-center gap-6 py-1">
              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Jacket Color</div>
                <div className="flex flex-wrap items-center gap-2">
                  {JACKET_COLORS.map((j) => (
                    <button
                      key={j.hex}
                      type="button"
                      onClick={() => update('jacketColor', j.hex)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        config.jacketColor === j.hex ? 'bg-white/22 text-white' : 'bg-white/6 text-white/70 hover:bg-white/12'
                      }`}
                      style={{ border: config.jacketColor === j.hex ? '1px solid rgba(255,255,255,0.65)' : '1px solid transparent' }}
                    >
                      <span className="w-3.5 h-3.5 rounded-sm border border-white/40 shrink-0" style={{ backgroundColor: j.hex }} />
                      {j.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/60 mb-1.5">Riding Gloves</div>
                <button
                  type="button"
                  onClick={() => update('riderGloves', !config.riderGloves)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    config.riderGloves ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/70 hover:bg-white/15'
                  }`}
                >
                  {config.riderGloves ? 'Gloves On' : 'Bare Hands'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Lighting & weather preview row */}
        <div className={`border-t border-white/10 flex flex-wrap items-center justify-between gap-2 ${
          vp.isCompact ? 'mt-1.5 pt-1.5' : 'mt-3 pt-2.5'
        }`}>
          <div className="flex items-center gap-1 overflow-x-auto scroll-x-panel">
            <span className="text-[11px] text-white/60 font-semibold mr-1 shrink-0">Preview</span>
            {TIMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTimeOfDay(t.id)}
                className={`rounded-md font-medium whitespace-nowrap shrink-0 transition-colors ${
                  vp.isCompact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
                } ${
                  timeOfDay === t.id ? 'bg-amber-500 text-black' : 'bg-white/8 text-white/75 hover:bg-white/15'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {!vp.isTiny && (
            <span className={`${vp.isCompact ? 'text-[10px]' : 'text-[11px]'} text-white/50 whitespace-nowrap`}>Saves automatically</span>
          )}
        </div>
      </div>
    </div>
  );
};
