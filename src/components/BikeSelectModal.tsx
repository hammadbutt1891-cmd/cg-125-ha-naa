import React, { useState } from 'react';
import { BIKE_MODEL_ORDER, BIKE_MODELS, BikeModelSpec } from '../game/bikes';
import { BikeModelId, PAINT_HEX } from '../game/types';
import { ArrowLeft, Play, Wrench } from 'lucide-react';
import { useViewport } from '../hooks/useViewport';

interface BikeSelectModalProps {
  selectedModelId: BikeModelId;
  onSelectModel: (id: BikeModelId) => void;
  onCustomize: () => void;
  onRide: () => void;
  onBack: () => void;
}

type CategoryFilter = 'All' | BikeModelSpec['category'];

const CATEGORIES: CategoryFilter[] = ['All', 'Classic', 'Commuter', 'Sport', 'Touring'];

export const BikeSelectModal: React.FC<BikeSelectModalProps> = ({
  selectedModelId,
  onSelectModel,
  onCustomize,
  onRide,
  onBack,
}) => {
  const [filter, setFilter] = useState<CategoryFilter>('All');
  const vp = useViewport();
  const active = BIKE_MODELS[selectedModelId];

  const visibleIds = BIKE_MODEL_ORDER.filter((id) =>
    filter === 'All' ? true : BIKE_MODELS[id].category === filter
  );

  return (
    <div
      className={`fixed inset-0 z-30 pointer-events-none flex flex-col justify-between ${
        vp.isCompact ? 'safe-overlay gap-1.5' : 'safe-overlay-desktop gap-3'
      }`}
      style={{ height: `${vp.height}px` }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-lg font-semibold text-white hover:bg-white/15 transition-colors whitespace-nowrap shrink-0 ${
            vp.isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
          }`}
          style={{ backgroundColor: 'rgba(14, 17, 22, 0.88)', border: '1px solid rgba(255,255,255,0.16)' }}
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {!vp.isCompact && (
          <div className="text-center">
            <p className="font-display text-2xl font-bold tracking-wide text-white leading-none">
              Motorcycles
            </p>
            <p className="text-xs text-white/70 mt-1">Drag to orbit · Scroll to zoom</p>
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCustomize}
            className={`inline-flex items-center gap-1.5 rounded-lg font-semibold text-white hover:bg-white/18 transition-colors whitespace-nowrap shrink-0 ${
              vp.isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
            }`}
            style={{ backgroundColor: 'rgba(14, 17, 22, 0.88)', border: '1px solid rgba(255,255,255,0.20)' }}
          >
            <Wrench className={vp.isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            Customize
          </button>
          <button
            type="button"
            onClick={onRide}
            className={`inline-flex items-center gap-1.5 rounded-lg font-semibold text-white bg-[#d92128] hover:bg-[#ef2b33] transition-colors whitespace-nowrap shrink-0 ${
              vp.isCompact ? 'px-4 py-1.5 text-xs' : 'px-5 py-2.5 text-sm'
            }`}
          >
            <Play className={vp.isCompact ? 'w-3.5 h-3.5 fill-current' : 'w-4 h-4 fill-current'} />
            Ride Now
          </button>
        </div>
      </div>

      {/* Bottom Showroom Dock — keeps 3D bike unobstructed in center */}
      <div className={`pointer-events-auto w-full max-w-6xl mx-auto flex flex-col min-h-0 ${vp.isCompact ? 'gap-1.5' : 'gap-2.5'}`}>
        {/* Selected Bike Spec Strip */}
        <div
          className={`rounded-xl text-white flex flex-col md:flex-row md:items-center justify-between ${
            vp.isCompact ? 'px-3 py-1.5 gap-1.5' : 'px-4 py-3 gap-3'
          }`}
          style={{ backgroundColor: 'rgba(13, 16, 21, 0.90)', border: '1px solid rgba(255,255,255,0.14)' }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className={`font-display font-bold tracking-wide leading-none text-white ${vp.isCompact ? 'text-lg' : 'text-2xl'}`}>
                {active.name}
              </h2>
              <span className={`${vp.isCompact ? 'text-[10px]' : 'text-xs'} font-medium text-amber-400`}>{active.yearLabel}</span>
            </div>
            {!vp.isCompact && (
              <p className="text-xs text-white/70 mt-1 leading-snug">{active.tagline}</p>
            )}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-4 gap-y-1.5 text-xs font-mono-num shrink-0">
            <div>
              <div className="text-[10px] text-white/50 uppercase tracking-wider">Engine</div>
              <div className="font-semibold text-white">{active.cc} cc</div>
            </div>
            <div>
              <div className="text-[10px] text-white/50 uppercase tracking-wider">Output</div>
              <div className="font-semibold text-white">{active.hp} HP · {active.torqueNm} Nm</div>
            </div>
            <div>
              <div className="text-[10px] text-white/50 uppercase tracking-wider">Weight</div>
              <div className="font-semibold text-white">{active.weightKg} kg</div>
            </div>
            <div>
              <div className="text-[10px] text-white/50 uppercase tracking-wider">Gearbox</div>
              <div className="font-semibold text-white">{active.gears}-Speed</div>
            </div>
            <div>
              <div className="text-[10px] text-white/50 uppercase tracking-wider">Brakes</div>
              <div className="font-semibold text-white">
                {active.frontBrake === 'disc' ? 'F-Disc' : 'F-Drum'}
                {active.hasCBS ? ' CBS' : ''}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-white/50 uppercase tracking-wider">Top / Start</div>
              <div className="font-semibold text-white">
                {active.topSpeedKmh} · {active.hasSelfStart ? 'Self' : 'Kick'}
              </div>
            </div>
          </div>
        </div>

        {/* Category Filter + 16-Bike Selector */}
        <div
          className={`rounded-xl text-white ${vp.isCompact ? 'p-2' : 'p-3'}`}
          style={{ backgroundColor: 'rgba(13, 16, 21, 0.92)', border: '1px solid rgba(255,255,255,0.14)' }}
        >
          <div className={`flex items-center justify-between gap-2 overflow-x-auto scroll-x-panel pb-0.5 ${vp.isCompact ? 'mb-1.5' : 'mb-2.5'}`}>
            <div className="flex items-center gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`rounded-md font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    vp.isCompact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
                  } ${
                    filter === cat ? 'bg-[#d92128] text-white' : 'bg-white/8 text-white/75 hover:bg-white/16'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-white/50 font-mono-num whitespace-nowrap shrink-0">
              {visibleIds.length} of {BIKE_MODEL_ORDER.length} models
            </span>
          </div>

          <div
            className={`grid grid-cols-2 sm:grid-cols-4 overflow-y-auto scroll-panel pr-0.5 ${
              vp.isCompact ? 'gap-1.5' : 'gap-2 max-h-56'
            }`}
            style={vp.isCompact ? { maxHeight: `${Math.max(88, Math.round(vp.height * 0.28))}px` } : undefined}
          >
            {visibleIds.map((id) => {
              const b = BIKE_MODELS[id];
              const isSelected = id === selectedModelId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectModel(id)}
                  className={`text-left rounded-lg p-2.5 transition-colors flex flex-col justify-between min-h-[68px] ${
                    isSelected ? 'bg-white/16 text-white' : 'bg-white/5 text-white/80 hover:bg-white/12'
                  }`}
                  style={{
                    border: isSelected ? '1px solid #ef2b33' : '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-semibold text-xs leading-tight truncate">{b.shortName}</span>
                    <span
                      className="w-2.5 h-2.5 rounded-sm border border-white/40 shrink-0"
                      style={{ backgroundColor: PAINT_HEX[b.defaultPaint] }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-num text-white/60">
                    <span>{b.cc}cc · {b.gears}G</span>
                    <span className={b.frontBrake === 'disc' ? 'text-amber-400' : 'text-white/55'}>
                      {b.frontBrake === 'disc' ? 'Disc' : 'Drum'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
