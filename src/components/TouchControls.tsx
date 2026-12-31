import React, { useEffect, useRef, useState } from 'react';
import { ControlId, ControlLayoutMap, DEFAULT_CONTROL_LAYOUT, InputState } from '../game/types';
import { CONTROL_META, ControlGlyph } from './ControlIcons';

interface TouchControlsProps {
  layout: ControlLayoutMap;
  editMode: boolean;
  leftHanded: boolean;
  largeControls: boolean;
  onLayoutChange: (next: ControlLayoutMap) => void;
  onExitEdit: () => void;
  onInput: (key: keyof InputState, active: boolean) => void;
  onAction: (action: 'gearUp' | 'gearDown' | 'pose' | 'camera') => void;
  supermanActive: boolean;
  clutchActive: boolean;
  gear: number;
}

const ALL_IDS: ControlId[] = [
  'left',
  'right',
  'clutch',
  'wheelie',
  'superman',
  'horn',
  'rearBrake',
  'frontBrake',
  'throttle',
  'reverse',
  'gearUp',
  'gearDown',
  'pose',
  'camera',
];

const HOLD_KEY_MAP: Partial<Record<ControlId, keyof InputState>> = {
  left: 'left',
  right: 'right',
  throttle: 'throttle',
  frontBrake: 'frontBrake',
  rearBrake: 'rearBrake',
  reverse: 'reverse',
  clutch: 'clutch',
  wheelie: 'wheelie',
  superman: 'superman',
  horn: 'horn',
};

export const TouchControls: React.FC<TouchControlsProps> = ({
  layout,
  editMode,
  leftHanded,
  largeControls,
  onLayoutChange,
  onExitEdit,
  onInput,
  onAction,
  supermanActive,
  clutchActive,
  gear,
}) => {
  const [selectedId, setSelectedId] = useState<ControlId>('throttle');
  const [activeIds, setActiveIds] = useState<Record<string, boolean>>({});
  const [viewportH, setViewportH] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 720
  );
  const boundsRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: ControlId; pointerId: number } | null>(null);
  // Multi-touch pointer tracking so holding Steering + Throttle + Wheelie never drops or sticks
  const activePointersRef = useRef<Map<number, ControlId>>(new Map());
  const onInputRef = useRef(onInput);
  onInputRef.current = onInput;

  useEffect(() => {
    const syncH = () => setViewportH(window.visualViewport?.height || window.innerHeight);
    window.addEventListener('resize', syncH);
    window.addEventListener('orientationchange', syncH);
    window.visualViewport?.addEventListener('resize', syncH);
    syncH();
    return () => {
      window.removeEventListener('resize', syncH);
      window.removeEventListener('orientationchange', syncH);
      window.visualViewport?.removeEventListener('resize', syncH);
    };
  }, []);

  const syncControlPressed = (id: ControlId) => {
    let stillHeld = false;
    activePointersRef.current.forEach((cid) => {
      if (cid === id) stillHeld = true;
    });
    setActiveIds((prev) => (prev[id] === stillHeld ? prev : { ...prev, [id]: stillHeld }));
    const holdKey = HOLD_KEY_MAP[id];
    if (holdKey) onInputRef.current(holdKey, stillHeld);
  };

  const releaseAllPointers = () => {
    const map = activePointersRef.current;
    if (map.size === 0) return;
    const cleared = new Set<ControlId>();
    map.forEach((cid) => cleared.add(cid));
    map.clear();
    cleared.forEach((cid) => {
      const holdKey = HOLD_KEY_MAP[cid];
      if (holdKey) onInputRef.current(holdKey, false);
    });
    setActiveIds({});
  };

  // Release any held touch inputs if app is backgrounded, rotated, or loses focus
  useEffect(() => {
    const onBlur = () => releaseAllPointers();
    const onVisibility = () => {
      if (document.hidden) releaseAllPointers();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseAllPointers();
    };
  }, []);

  const handlePointerDown = (id: ControlId, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Fallback safely if browser denies pointer capture
    }
    if (editMode) {
      setSelectedId(id);
      dragRef.current = { id, pointerId: e.pointerId };
      return;
    }
    const holdKey = HOLD_KEY_MAP[id];
    if (holdKey) {
      activePointersRef.current.set(e.pointerId, id);
      syncControlPressed(id);
    } else if (id === 'gearUp' || id === 'gearDown' || id === 'pose' || id === 'camera') {
      setActiveIds((prev) => ({ ...prev, [id]: true }));
      onAction(id);
      window.setTimeout(() => {
        setActiveIds((prev) => ({ ...prev, [id]: false }));
      }, 120);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!editMode || !dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    e.preventDefault();
    const rect = boundsRef.current?.getBoundingClientRect();
    const w = Math.max(1, rect?.width || window.innerWidth);
    const h = Math.max(1, rect?.height || window.innerHeight);
    const leftOffset = rect?.left || 0;
    const topOffset = rect?.top || 0;
    const rawXPct = Math.max(5, Math.min(95, ((e.clientX - leftOffset) / w) * 100));
    const xPct = leftHanded ? 100 - rawXPct : rawXPct;
    const yPct = Math.max(8, Math.min(92, ((e.clientY - topOffset) / h) * 100));
    const id = dragRef.current.id;
    onLayoutChange({
      ...layout,
      [id]: { ...layout[id], xPct, yPct },
    });
  };

  const handlePointerUp = (id: ControlId, e: React.PointerEvent) => {
    if (editMode) {
      if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
      return;
    }
    const mapped = activePointersRef.current.get(e.pointerId);
    activePointersRef.current.delete(e.pointerId);
    if (mapped) {
      syncControlPressed(mapped);
    } else if (HOLD_KEY_MAP[id]) {
      syncControlPressed(id);
    }
  };

  const selectedRect = layout[selectedId];
  const compactFactor = viewportH < 430 ? 0.80 : viewportH < 520 ? 0.88 : 1.0;
  const scaleMult = (largeControls ? 1.18 : 1.0) * compactFactor;

  return (
    <div
      ref={boundsRef}
      className="fixed safe-touch-bounds z-20 pointer-events-none select-none touch-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {ALL_IDS.map((id) => {
        const rect = layout[id];
        const meta = CONTROL_META[id];
        const isHeld = !!activeIds[id] || (id === 'superman' && supermanActive) || (id === 'clutch' && clutchActive);
        const basePx = id === 'throttle' ? 74 : id === 'left' || id === 'right' ? 66 : id === 'wheelie' || id === 'clutch' ? 62 : id === 'horn' || id === 'reverse' ? 48 : 54;
        const sizePx = Math.round(basePx * rect.size * scaleMult);
        const isSel = editMode && selectedId === id;
        const displayX = leftHanded ? 100 - rect.xPct : rect.xPct;

        let bg = 'rgba(15, 19, 24, 0.74)';
        let border = '1px solid rgba(255, 255, 255, 0.24)';
        if (meta.accent === 'red') {
          bg = isHeld ? 'rgba(205, 28, 36, 0.94)' : 'rgba(155, 22, 28, 0.76)';
          border = '1px solid rgba(255, 180, 180, 0.42)';
        } else if (meta.accent === 'amber') {
          bg = isHeld ? 'rgba(217, 119, 6, 0.96)' : 'rgba(165, 86, 12, 0.78)';
          border = '1px solid rgba(253, 224, 71, 0.48)';
        } else if (meta.accent === 'cyan') {
          bg = isHeld || gear === -1 ? 'rgba(14, 116, 144, 0.95)' : 'rgba(12, 74, 110, 0.74)';
          border = '1px solid rgba(125, 211, 252, 0.45)';
        } else if (isHeld) {
          bg = 'rgba(225, 38, 45, 0.85)';
        }

        if (isSel) border = '2px solid #f59e0b';

        return (
          <button
            key={id}
            type="button"
            onPointerDown={(e) => handlePointerDown(id, e)}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => handlePointerUp(id, e)}
            onPointerCancel={(e) => handlePointerUp(id, e)}
            onLostPointerCapture={(e) => handlePointerUp(id, e)}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: `${displayX}%`,
              top: `${rect.yPct}%`,
              width: `${sizePx}px`,
              height: `${id === 'throttle' ? Math.round(sizePx * 1.18) : sizePx}px`,
              opacity: editMode ? Math.max(0.75, rect.opacity) : rect.opacity,
              transform: 'translate(-50%, -50%)',
              backgroundColor: bg,
              border,
            }}
            className={`pointer-events-auto absolute ${
              id === 'throttle' ? 'rounded-3xl' : id === 'clutch' || id === 'frontBrake' ? 'rounded-xl' : 'rounded-2xl'
            } text-white flex flex-col items-center justify-center gap-0.5 touch-none select-none active:scale-95 transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400`}
            aria-label={meta.label}
          >
            <ControlGlyph id={id} className={id === 'throttle' ? 'w-8 h-8' : id === 'horn' || id === 'reverse' ? 'w-5 h-5' : 'w-6 h-6'} />
            <span className="text-[10px] font-semibold tracking-wide leading-none opacity-95">
              {id === 'gearUp' || id === 'gearDown' ? `${meta.short} (${gear === -1 ? 'R' : gear || 'N'})` : meta.short}
            </span>
          </button>
        );
      })}

      {editMode && (
        <div
          className="pointer-events-auto fixed top-4 left-1/2 -translate-x-1/2 z-30 rounded-xl px-5 py-3 flex flex-wrap items-center gap-4 text-xs text-white"
          style={{ backgroundColor: 'rgba(14, 17, 22, 0.94)', border: '1px solid rgba(255,255,255,0.18)' }}
        >
          <span className="font-semibold text-amber-400 whitespace-nowrap">
            Drag icons · Editing: {CONTROL_META[selectedId].label}
          </span>
          <label className="flex items-center gap-2 whitespace-nowrap">
            <span className="text-white/70">Size</span>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={selectedRect.size}
              onChange={(e) =>
                onLayoutChange({
                  ...layout,
                  [selectedId]: { ...selectedRect, size: Number(e.target.value) },
                })
              }
              className="cg-slider w-20"
            />
          </label>
          <label className="flex items-center gap-2 whitespace-nowrap">
            <span className="text-white/70">Opacity</span>
            <input
              type="range"
              min={0.3}
              max={1.0}
              step={0.05}
              value={selectedRect.opacity}
              onChange={(e) =>
                onLayoutChange({
                  ...layout,
                  [selectedId]: { ...selectedRect, opacity: Number(e.target.value) },
                })
              }
              className="cg-slider w-20"
            />
          </label>
          <button
            type="button"
            onClick={() => onLayoutChange(DEFAULT_CONTROL_LAYOUT)}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium whitespace-nowrap"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onExitEdit}
            className="px-4 py-1.5 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] text-white font-semibold whitespace-nowrap"
          >
            Save &amp; Done
          </button>
        </div>
      )}
    </div>
  );
};
