import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedControlConfig,
  AdvancedControlId,
  AnalogInputState,
  DEFAULT_ADVANCED_LAYOUT,
  InputState,
  POSES,
} from '../game/types';
import { useViewport } from '../hooks/useViewport';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronLeft,
  ChevronRight,
  PersonStanding,
  RotateCcw,
  Volume2,
  Zap,
} from 'lucide-react';

interface AdvancedTouchControlsProps {
  config: AdvancedControlConfig;
  editMode: boolean;
  leftHanded: boolean;
  largeControls: boolean;
  gear: number;
  maxGears: 4 | 5 | 6;
  poseId: number;
  supermanActive: boolean;
  clutchActive: boolean;
  analogClutch: number;
  onConfigChange: (next: AdvancedControlConfig) => void;
  onExitEdit: () => void;
  onAnalog: (partial: Partial<AnalogInputState>) => void;
  onInput: (key: keyof InputState, active: boolean) => void;
  onAction: (action: 'gearUp' | 'gearDown' | 'pose' | 'wheeliePose' | 'camera') => void;
}

const ADV_LABELS: Record<AdvancedControlId, string> = {
  joystick: 'Steering Joystick',
  clutchSlider: 'Clutch Control',
  throttleBrake: 'Throttle / Brake Slider',
  swipeZone: 'Swipe Gear Shift',
  frontBrakeBtn: 'Front Brake',
  rearBrakeBtn: 'Rear Brake',
  gearUpBtn: 'Gear +',
  gearDownBtn: 'Gear −',
  wheelieBtn: 'Wheelie Hold',
  supermanBtn: 'Superman',
  poseBtn: 'Wheelie Pose',
  cameraBtn: 'Camera',
  hornBtn: 'Horn',
  reverseBtn: 'Reverse',
};

const ALL_ADV_IDS: AdvancedControlId[] = [
  'joystick',
  'clutchSlider',
  'throttleBrake',
  'swipeZone',
  'frontBrakeBtn',
  'rearBrakeBtn',
  'gearUpBtn',
  'gearDownBtn',
  'wheelieBtn',
  'supermanBtn',
  'poseBtn',
  'cameraBtn',
  'hornBtn',
  'reverseBtn',
];

const HOLD_BTN_KEY: Partial<Record<AdvancedControlId, keyof InputState>> = {
  frontBrakeBtn: 'frontBrake',
  rearBrakeBtn: 'rearBrake',
  wheelieBtn: 'wheelie',
  supermanBtn: 'superman',
  hornBtn: 'horn',
  reverseBtn: 'reverse',
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export const AdvancedTouchControls: React.FC<AdvancedTouchControlsProps> = ({
  config,
  editMode,
  leftHanded,
  largeControls,
  gear,
  maxGears,
  poseId,
  supermanActive,
  clutchActive,
  analogClutch,
  onConfigChange,
  onExitEdit,
  onAnalog,
  onInput,
  onAction,
}) => {
  const vp = useViewport();
  const boundsRef = useRef<HTMLDivElement | null>(null);

  // Edit mode drag state
  const [selectedId, setSelectedId] = useState<AdvancedControlId>('joystick');
  const dragRef = useRef<{ id: AdvancedControlId; pointerId: number } | null>(null);

  // Independent multi-touch visual states
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });
  const [clutchVal, setClutchVal] = useState(0); // 0..1
  const [tbVal, setTbVal] = useState(0); // -1 (brake) .. 0 (neutral) .. +1 (throttle)
  const [swipeFlash, setSwipeFlash] = useState<'' | 'up' | 'down'>('');
  const [swipeDragX, setSwipeDragX] = useState(0);
  const [heldBtns, setHeldBtns] = useState<Record<string, boolean>>({});

  // Independent pointer ID tracking refs (zero cross-interference!)
  const joyPtrRef = useRef<{ id: number; cx: number; cy: number; radius: number } | null>(null);
  const clutchPtrRef = useRef<{ id: number; top: number; height: number } | null>(null);
  const tbPtrRef = useRef<{ id: number; top: number; height: number } | null>(null);
  const swipePtrRef = useRef<{ id: number; startX: number; shifted: boolean } | null>(null);
  const btnPtrsRef = useRef<Map<number, AdvancedControlId>>(new Map());
  const swipeTimerRef = useRef<number | null>(null);

  const onAnalogRef = useRef(onAnalog);
  onAnalogRef.current = onAnalog;
  const onInputRef = useRef(onInput);
  onInputRef.current = onInput;
  const configRef = useRef(config);
  configRef.current = config;

  const releaseAll = () => {
    joyPtrRef.current = null;
    clutchPtrRef.current = null;
    tbPtrRef.current = null;
    swipePtrRef.current = null;
    setJoyKnob({ x: 0, y: 0, active: false });
    setClutchVal(0);
    setTbVal(0);
    setSwipeDragX(0);
    onAnalogRef.current({
      steer: 0,
      throttle: 0,
      brake: 0,
      frontBrake: 0,
      rearBrake: 0,
      clutch: 0,
    });
    const cleared = new Set<AdvancedControlId>();
    btnPtrsRef.current.forEach((cid) => cleared.add(cid));
    btnPtrsRef.current.clear();
    cleared.forEach((cid) => {
      const k = HOLD_BTN_KEY[cid];
      if (k) onInputRef.current(k, false);
    });
    setHeldBtns({});
  };

  useEffect(() => {
    const onBlur = () => releaseAll();
    const onVisibility = () => {
      if (document.hidden) releaseAll();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      if (swipeTimerRef.current !== null) window.clearTimeout(swipeTimerRef.current);
      releaseAll();
    };
  }, []);

  // Release inputs when toggling into editMode
  useEffect(() => {
    if (editMode) releaseAll();
  }, [editMode]);

  const compactFactor = vp.height < 380 ? 0.74 : vp.height < 460 ? 0.84 : vp.height < 540 ? 0.92 : 1.0;
  const scaleBase = compactFactor * (largeControls ? 1.14 : 1.0) * config.globalScale;

  const isVisible = (id: AdvancedControlId): boolean => {
    if (editMode) {
      if (id === 'clutchSlider') return config.clutchEnabled;
      return true;
    }
    switch (id) {
      case 'clutchSlider':
        return config.clutchEnabled && (config.clutchMode === 'slider' || config.clutchMode === 'button');
      case 'swipeZone':
        return config.shiftMode === 'swipe' || config.shiftMode === 'both';
      case 'gearUpBtn':
      case 'gearDownBtn':
        return config.shiftMode === 'buttons' || config.shiftMode === 'both';
      case 'frontBrakeBtn':
        return config.brakeMode === 'separate' || config.brakeMode === 'analog';
      case 'rearBrakeBtn':
        return config.brakeMode === 'separate';
      default:
        return true;
    }
  };

  const posStyle = (id: AdvancedControlId): React.CSSProperties => {
    const r = config.advancedLayout[id];
    const displayX = leftHanded ? 100 - r.xPct : r.xPct;
    const op = editMode ? Math.max(0.76, r.opacity) : clamp(r.opacity * config.globalOpacity, 0.25, 1.0);
    return {
      left: `${displayX}%`,
      top: `${r.yPct}%`,
      transform: 'translate(-50%, -50%)',
      opacity: op,
    };
  };

  const startEditDrag = (id: AdvancedControlId, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    setSelectedId(id);
    dragRef.current = { id, pointerId: e.pointerId };
  };

  const moveEditDrag = (e: React.PointerEvent) => {
    if (!editMode || !dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    e.preventDefault();
    const rect = boundsRef.current?.getBoundingClientRect();
    const w = Math.max(1, rect?.width || window.innerWidth);
    const h = Math.max(1, rect?.height || window.innerHeight);
    const rawXPct = clamp(((e.clientX - (rect?.left || 0)) / w) * 100, 6, 94);
    const xPct = leftHanded ? 100 - rawXPct : rawXPct;
    const yPct = clamp(((e.clientY - (rect?.top || 0)) / h) * 100, 12, 92);
    const id = dragRef.current.id;
    onConfigChange({
      ...configRef.current,
      advancedLayout: {
        ...configRef.current.advancedLayout,
        [id]: { ...configRef.current.advancedLayout[id], xPct, yPct },
      },
    });
  };

  const endEditDrag = (e: React.PointerEvent) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };

  // ---- 1. LEFT ANALOG JOYSTICK (Steering X + optional progressive Clutch Y) ----
  const updateJoystick = (clientX: number, clientY: number) => {
    const j = joyPtrRef.current;
    if (!j) return;
    const dx = (clientX - j.cx) / j.radius;
    const dy = (clientY - j.cy) / j.radius;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(1, dist);
    const nx = dist > 0.001 ? (dx / dist) * clampedDist : 0;
    const ny = dist > 0.001 ? (dy / dist) * clampedDist : 0;

    setJoyKnob({ x: nx, y: ny, active: true });
    // Pushing RIGHT on joystick -> negative steer; LEFT -> positive steer (matches engine.ts)
    const steerVal = clamp(-nx, -1, 1);
    if (configRef.current.clutchEnabled && configRef.current.clutchMode === 'joystick') {
      // Pull joystick DOWN or UP away from vertical center to engage clutch progressively (0..100%)
      const cDead = 0.14;
      const absY = Math.abs(ny);
      const clutchOut = absY <= cDead ? 0 : clamp((absY - cDead) / (1 - cDead), 0, 1);
      setClutchVal(clutchOut);
      onAnalogRef.current({ steer: steerVal, clutch: clutchOut });
    } else {
      onAnalogRef.current({ steer: steerVal });
    }
  };

  const handleJoyDown = (e: React.PointerEvent) => {
    if (editMode) return startEditDrag('joystick', e);
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    joyPtrRef.current = {
      id: e.pointerId,
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      radius: Math.max(24, rect.width * 0.42),
    };
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent) => {
    if (editMode) return moveEditDrag(e);
    if (joyPtrRef.current?.id !== e.pointerId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent) => {
    if (editMode) return endEditDrag(e);
    if (joyPtrRef.current?.id !== e.pointerId) return;
    joyPtrRef.current = null;
    setJoyKnob({ x: 0, y: 0, active: false });
    if (configRef.current.clutchEnabled && configRef.current.clutchMode === 'joystick') {
      setClutchVal(0);
      onAnalogRef.current({ steer: 0, clutch: 0 });
    } else {
      onAnalogRef.current({ steer: 0 });
    }
  };

  // ---- 2. VERTICAL PROGRESSIVE CLUTCH SLIDER (0% engaged .. 100% disengaged) ----
  const updateClutchSlider = (clientY: number) => {
    const c = clutchPtrRef.current;
    if (!c) return;
    // Bottom = 0% (engaged), Top = 100% (pulled/disengaged)
    const frac = clamp(1 - (clientY - c.top) / Math.max(1, c.height), 0, 1);
    setClutchVal(frac);
    onAnalogRef.current({ clutch: frac });
  };

  const handleClutchDown = (e: React.PointerEvent) => {
    if (editMode) return startEditDrag('clutchSlider', e);
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    if (configRef.current.clutchMode === 'button') {
      setClutchVal(1);
      onAnalogRef.current({ clutch: 1 });
      clutchPtrRef.current = { id: e.pointerId, top: 0, height: 1 };
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const pad = 16;
    clutchPtrRef.current = { id: e.pointerId, top: rect.top + pad, height: Math.max(30, rect.height - pad * 2) };
    updateClutchSlider(e.clientY);
  };

  const handleClutchMove = (e: React.PointerEvent) => {
    if (editMode) return moveEditDrag(e);
    if (clutchPtrRef.current?.id !== e.pointerId) return;
    if (configRef.current.clutchMode === 'button') return;
    e.preventDefault();
    updateClutchSlider(e.clientY);
  };

  const handleClutchUp = (e: React.PointerEvent) => {
    if (editMode) return endEditDrag(e);
    if (clutchPtrRef.current?.id !== e.pointerId) return;
    clutchPtrRef.current = null;
    setClutchVal(0);
    onAnalogRef.current({ clutch: 0 });
  };

  // ---- 3. RIGHT VERTICAL ANALOG THROTTLE / BRAKE SLIDER ----
  const updateThrottleBrake = (clientY: number) => {
    const t = tbPtrRef.current;
    if (!t) return;
    const raw = clamp(1 - ((clientY - t.top) / Math.max(1, t.height)) * 2, -1, 1); // +1 top, 0 center, -1 bottom
    const deadZone = 0.14; // neutral center prevents accidental braking while accelerating!
    const allowBrakeDown = configRef.current.brakeMode !== 'separate';

    let nextTb = 0;
    let thr = 0;
    let brk = 0;
    if (raw > deadZone) {
      const mag = (raw - deadZone) / (1 - deadZone);
      thr = configRef.current.analogThrottle ? mag : 1;
      nextTb = thr;
    } else if (raw < -deadZone && allowBrakeDown) {
      const mag = (-raw - deadZone) / (1 - deadZone);
      brk = configRef.current.analogBrake ? mag : 1;
      nextTb = -brk;
    }
    setTbVal(nextTb);
    onAnalogRef.current({
      throttle: thr,
      brake: brk,
    });
  };

  const handleTbDown = (e: React.PointerEvent) => {
    if (editMode) return startEditDrag('throttleBrake', e);
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const pad = 18;
    tbPtrRef.current = { id: e.pointerId, top: rect.top + pad, height: Math.max(40, rect.height - pad * 2) };
    updateThrottleBrake(e.clientY);
  };

  const handleTbMove = (e: React.PointerEvent) => {
    if (editMode) return moveEditDrag(e);
    if (tbPtrRef.current?.id !== e.pointerId) return;
    e.preventDefault();
    updateThrottleBrake(e.clientY);
  };

  const handleTbUp = (e: React.PointerEvent) => {
    if (editMode) return endEditDrag(e);
    if (tbPtrRef.current?.id !== e.pointerId) return;
    tbPtrRef.current = null;
    setTbVal(0);
    onAnalogRef.current({ throttle: 0, brake: 0 });
  };

  // ---- 4. HORIZONTAL SWIPE GEAR-SHIFT ZONE (strictly 1 shift per swipe) ----
  const handleSwipeDown = (e: React.PointerEvent) => {
    if (editMode) return startEditDrag('swipeZone', e);
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    swipePtrRef.current = { id: e.pointerId, startX: e.clientX, shifted: false };
    setSwipeDragX(0);
  };

  const handleSwipeMove = (e: React.PointerEvent) => {
    if (editMode) return moveEditDrag(e);
    const s = swipePtrRef.current;
    if (!s || s.id !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - s.startX;
    setSwipeDragX(clamp(dx, -40, 40));
    const threshold = Math.max(20, 42 / configRef.current.swipeSensitivity);
    if (!s.shifted && Math.abs(dx) >= threshold) {
      s.shifted = true;
      const isUp = dx > 0;
      onAction(isUp ? 'gearUp' : 'gearDown');
      setSwipeFlash(isUp ? 'up' : 'down');
      if (swipeTimerRef.current !== null) window.clearTimeout(swipeTimerRef.current);
      swipeTimerRef.current = window.setTimeout(() => setSwipeFlash(''), 260);
    }
  };

  const handleSwipeUp = (e: React.PointerEvent) => {
    if (editMode) return endEditDrag(e);
    if (swipePtrRef.current?.id !== e.pointerId) return;
    swipePtrRef.current = null;
    setSwipeDragX(0);
  };

  // ---- 5. STANDARD BUTTONS (Multi-touch independent) ----
  const syncHeldBtn = (id: AdvancedControlId) => {
    let held = false;
    btnPtrsRef.current.forEach((cid) => {
      if (cid === id) held = true;
    });
    setHeldBtns((prev) => (prev[id] === held ? prev : { ...prev, [id]: held }));
    const k = HOLD_BTN_KEY[id];
    if (k) onInputRef.current(k, held);
  };

  const handleBtnDown = (id: AdvancedControlId, e: React.PointerEvent) => {
    if (editMode) return startEditDrag(id, e);
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    const holdKey = HOLD_BTN_KEY[id];
    if (holdKey) {
      btnPtrsRef.current.set(e.pointerId, id);
      syncHeldBtn(id);
    } else if (id === 'gearUpBtn') {
      onAction('gearUp');
    } else if (id === 'gearDownBtn') {
      onAction('gearDown');
    } else if (id === 'poseBtn') {
      onAction('wheeliePose');
    } else if (id === 'cameraBtn') {
      onAction('camera');
    }
  };

  const handleBtnUp = (id: AdvancedControlId, e: React.PointerEvent) => {
    if (editMode) return endEditDrag(e);
    const mapped = btnPtrsRef.current.get(e.pointerId);
    btnPtrsRef.current.delete(e.pointerId);
    if (mapped) syncHeldBtn(mapped);
    else if (HOLD_BTN_KEY[id]) syncHeldBtn(id);
  };

  const gearText = gear === -1 ? 'R' : gear === 0 ? 'N' : `${gear}`;
  const clutchPct = Math.round(clamp(Math.max(clutchVal, analogClutch), 0, 1) * 100);
  const thrPct = Math.round(Math.max(0, tbVal) * 100);
  const brkPct = Math.round(Math.max(0, -tbVal) * 100);

  const joySize = Math.round(118 * config.advancedLayout.joystick.size * scaleBase);
  const knobSize = Math.round(joySize * 0.36);
  const clutchH = Math.round(136 * config.advancedLayout.clutchSlider.size * scaleBase);
  const clutchW = Math.round(48 * config.advancedLayout.clutchSlider.size * scaleBase);
  const tbH = Math.round(176 * config.advancedLayout.throttleBrake.size * scaleBase);
  const tbW = Math.round(58 * config.advancedLayout.throttleBrake.size * scaleBase);
  const swipeW = Math.round(118 * config.advancedLayout.swipeZone.size * scaleBase);
  const swipeH = Math.round(48 * config.advancedLayout.swipeZone.size * scaleBase);

  const selRect = config.advancedLayout[selectedId];
  const selBorder = (id: AdvancedControlId) =>
    editMode && selectedId === id ? '2px solid #f59e0b' : '1px solid rgba(255,255,255,0.26)';

  const renderBtn = (
    id: AdvancedControlId,
    basePx: number,
    content: React.ReactNode,
    label: string,
    accent: 'neutral' | 'red' | 'amber' | 'cyan' = 'neutral'
  ) => {
    if (!isVisible(id)) return null;
    const sz = Math.round(basePx * config.advancedLayout[id].size * scaleBase);
    const active = !!heldBtns[id] || (id === 'supermanBtn' && supermanActive);
    let bg = 'rgba(14, 18, 24, 0.72)';
    if (accent === 'red') bg = active ? 'rgba(217, 33, 40, 0.94)' : 'rgba(145, 22, 28, 0.74)';
    else if (accent === 'amber') bg = active ? 'rgba(217, 119, 6, 0.95)' : 'rgba(146, 76, 12, 0.76)';
    else if (accent === 'cyan') bg = active || (id === 'reverseBtn' && gear === -1) ? 'rgba(14, 116, 144, 0.94)' : 'rgba(12, 68, 98, 0.72)';
    else if (active) bg = 'rgba(225, 38, 45, 0.85)';

    return (
      <button
        key={id}
        type="button"
        onPointerDown={(e) => handleBtnDown(id, e)}
        onPointerMove={moveEditDrag}
        onPointerUp={(e) => handleBtnUp(id, e)}
        onPointerCancel={(e) => handleBtnUp(id, e)}
        onLostPointerCapture={(e) => handleBtnUp(id, e)}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          ...posStyle(id),
          width: `${sz}px`,
          height: `${sz}px`,
          backgroundColor: bg,
          border: selBorder(id),
        }}
        className="pointer-events-auto absolute rounded-2xl text-white flex flex-col items-center justify-center gap-0.5 touch-none select-none active:scale-95 transition-transform"
        aria-label={ADV_LABELS[id]}
      >
        {content}
        <span className="text-[9px] font-semibold leading-none tracking-wide opacity-95 whitespace-nowrap">
          {label}
        </span>
      </button>
    );
  };

  return (
    <div
      ref={boundsRef}
      className="fixed safe-touch-bounds z-20 pointer-events-none select-none touch-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 1. LEFT TRANSLUCENT CIRCULAR ANALOG JOYSTICK */}
      {isVisible('joystick') && (
        <div
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          onLostPointerCapture={handleJoyUp}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            ...posStyle('joystick'),
            width: `${joySize}px`,
            height: `${joySize}px`,
            background: 'radial-gradient(circle, rgba(255,255,255,0.06) 0%, rgba(14,18,24,0.70) 76%)',
            border: selBorder('joystick'),
            boxShadow: 'inset 0 0 18px rgba(0,0,0,0.45)',
          }}
          className="pointer-events-auto absolute rounded-full flex items-center justify-center touch-none"
          aria-label="Analog steering joystick"
        >
          {/* Dead-zone ring & axis ticks */}
          <div
            className="absolute rounded-full border border-white/20 pointer-events-none"
            style={{ width: `${Math.round(joySize * Math.max(0.18, config.steerDeadZone * 1.9))}px`, height: `${Math.round(joySize * Math.max(0.18, config.steerDeadZone * 1.9))}px` }}
          />
          <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-px bg-white/15 pointer-events-none" />
          <div className="absolute inset-y-3 left-1/2 -translate-x-1/2 w-px bg-white/12 pointer-events-none" />
          <ChevronLeft className="w-3.5 h-3.5 text-white/40 absolute left-2 pointer-events-none" />
          <ChevronRight className="w-3.5 h-3.5 text-white/40 absolute right-2 pointer-events-none" />

          {/* White draggable knob */}
          <div
            className="rounded-full pointer-events-none transition-transform duration-75"
            style={{
              width: `${knobSize}px`,
              height: `${knobSize}px`,
              transform: `translate(${joyKnob.x * joySize * 0.31}px, ${joyKnob.y * joySize * 0.31}px)`,
              background: joyKnob.active
                ? 'radial-gradient(circle at 35% 30%, #ffffff 0%, #dbe4ee 75%)'
                : 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.92) 0%, rgba(205,215,226,0.72) 85%)',
              boxShadow: joyKnob.active
                ? '0 0 12px rgba(255,255,255,0.55), 0 3px 8px rgba(0,0,0,0.5)'
                : '0 2px 6px rgba(0,0,0,0.45)',
            }}
          />

          <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[9px] font-semibold tracking-wider text-white/80 whitespace-nowrap uppercase pointer-events-none">
            {config.clutchEnabled && config.clutchMode === 'joystick' ? `Steer · C ${clutchPct}%` : 'Steer'}
          </span>
        </div>
      )}

      {/* 2. DEDICATED PROGRESSIVE CLUTCH SLIDER (or Button mode) */}
      {isVisible('clutchSlider') && (
        config.clutchMode === 'button' ? (
          <button
            type="button"
            onPointerDown={handleClutchDown}
            onPointerMove={moveEditDrag}
            onPointerUp={handleClutchUp}
            onPointerCancel={handleClutchUp}
            onLostPointerCapture={handleClutchUp}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              ...posStyle('clutchSlider'),
              width: `${Math.round(60 * config.advancedLayout.clutchSlider.size * scaleBase)}px`,
              height: `${Math.round(60 * config.advancedLayout.clutchSlider.size * scaleBase)}px`,
              backgroundColor: clutchActive ? 'rgba(245, 158, 11, 0.92)' : 'rgba(14, 18, 24, 0.76)',
              border: selBorder('clutchSlider'),
            }}
            className="pointer-events-auto absolute rounded-2xl text-white flex flex-col items-center justify-center touch-none select-none"
            aria-label="Clutch button"
          >
            <span className="text-xs font-bold leading-none">CLU</span>
            <span className="text-[9px] font-mono-num opacity-85 mt-0.5">{clutchPct}%</span>
          </button>
        ) : (
          <div
            onPointerDown={handleClutchDown}
            onPointerMove={handleClutchMove}
            onPointerUp={handleClutchUp}
            onPointerCancel={handleClutchUp}
            onLostPointerCapture={handleClutchUp}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              ...posStyle('clutchSlider'),
              width: `${clutchW}px`,
              height: `${clutchH}px`,
              backgroundColor: 'rgba(14, 18, 24, 0.72)',
              border: selBorder('clutchSlider'),
              boxShadow: 'inset 0 0 12px rgba(0,0,0,0.45)',
            }}
            className="pointer-events-auto absolute rounded-full flex flex-col items-center justify-between py-2 touch-none"
            aria-label="Progressive clutch slider"
          >
            {/* Half-clutch friction zone band (30–70%) */}
            <div
              className="absolute left-1 right-1 rounded-full pointer-events-none"
              style={{
                top: '28%',
                bottom: '28%',
                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                borderTop: '1px dashed rgba(245, 158, 11, 0.45)',
                borderBottom: '1px dashed rgba(245, 158, 11, 0.45)',
              }}
            />
            {/* Fill */}
            <div
              className="absolute bottom-1 left-1 right-1 rounded-full pointer-events-none"
              style={{
                height: `${Math.max(0, clutchVal * 94)}%`,
                background: 'linear-gradient(0deg, rgba(245,158,11,0.52) 0%, rgba(251,191,36,0.85) 100%)',
              }}
            />
            {/* Knob */}
            <div
              className="absolute left-1/2 rounded-full pointer-events-none"
              style={{
                width: `${Math.max(26, clutchW - 10)}px`,
                height: `${Math.max(22, Math.round(clutchW * 0.60))}px`,
                bottom: `calc(${clutchVal * 78}% + 6px)`,
                transform: 'translateX(-50%)',
                background: 'linear-gradient(180deg, #ffffff 0%, #dbe2ea 100%)',
                boxShadow: '0 2px 7px rgba(0,0,0,0.55)',
              }}
            />
            <span className="relative z-10 text-[9px] font-bold tracking-wider text-amber-300/90 uppercase pointer-events-none">
              CLU
            </span>
            <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[9px] font-mono-num font-semibold text-amber-200 whitespace-nowrap pointer-events-none">
              {clutchPct}%
            </span>
          </div>
        )
      )}

      {/* 3. RIGHT VERTICAL ANALOG THROTTLE / BRAKE SLIDER */}
      {isVisible('throttleBrake') && (
        <div
          onPointerDown={handleTbDown}
          onPointerMove={handleTbMove}
          onPointerUp={handleTbUp}
          onPointerCancel={handleTbUp}
          onLostPointerCapture={handleTbUp}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            ...posStyle('throttleBrake'),
            width: `${tbW}px`,
            height: `${tbH}px`,
            backgroundColor: 'rgba(14, 18, 24, 0.74)',
            border: selBorder('throttleBrake'),
            boxShadow: 'inset 0 0 14px rgba(0,0,0,0.5)',
          }}
          className="pointer-events-auto absolute rounded-full flex flex-col items-center justify-between py-2.5 touch-none"
          aria-label="Analog throttle and brake slider"
        >
          {/* Throttle fill (top half) */}
          <div
            className="absolute left-1.5 right-1.5 bottom-1/2 rounded-t-full pointer-events-none"
            style={{
              height: `${Math.max(0, tbVal) * 46}%`,
              background: 'linear-gradient(0deg, rgba(34,197,94,0.45) 0%, rgba(245,158,11,0.78) 65%, rgba(239,68,68,0.92) 100%)',
            }}
          />
          {/* Brake fill (bottom half) */}
          {config.brakeMode !== 'separate' && (
            <div
              className="absolute left-1.5 right-1.5 top-1/2 rounded-b-full pointer-events-none"
              style={{
                height: `${Math.max(0, -tbVal) * 46}%`,
                background: 'linear-gradient(180deg, rgba(239,68,68,0.48) 0%, rgba(220,38,38,0.94) 100%)',
              }}
            />
          )}

          {/* Neutral center dead-zone bar */}
          <div
            className="absolute left-1 right-1 top-1/2 -translate-y-1/2 rounded-sm border-y border-white/25 pointer-events-none"
            style={{ height: '14%', backgroundColor: 'rgba(255,255,255,0.06)' }}
          />

          <div className="relative z-10 flex flex-col items-center pointer-events-none">
            <ArrowUp className="w-3.5 h-3.5 text-emerald-300/85" />
            <span className="text-[8px] font-bold tracking-wider text-white/70">GAS</span>
          </div>

          <div className="relative z-10 flex flex-col items-center pointer-events-none">
            <span className="text-[8px] font-bold tracking-wider text-white/70">
              {config.brakeMode === 'separate' ? 'OFF' : 'BRK'}
            </span>
            {config.brakeMode !== 'separate' && <ArrowDown className="w-3.5 h-3.5 text-red-400/90" />}
          </div>

          {/* White thumb knob */}
          <div
            className="absolute left-1/2 rounded-full pointer-events-none"
            style={{
              width: `${Math.max(32, tbW - 10)}px`,
              height: `${Math.max(26, Math.round(tbW * 0.52))}px`,
              top: `calc(50% - ${tbVal * 38}%)`,
              transform: 'translate(-50%, -50%)',
              background: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #dce3ec 80%)',
              boxShadow:
                tbVal > 0.05
                  ? '0 0 12px rgba(251,191,36,0.6), 0 3px 8px rgba(0,0,0,0.55)'
                  : tbVal < -0.05
                  ? '0 0 12px rgba(239,68,68,0.65), 0 3px 8px rgba(0,0,0,0.55)'
                  : '0 2px 7px rgba(0,0,0,0.55)',
            }}
          />

          <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[9px] font-mono-num font-semibold text-white/85 whitespace-nowrap pointer-events-none">
            {thrPct > 0 ? `G ${thrPct}%` : brkPct > 0 ? `B ${brkPct}%` : 'NEU'}
          </span>
        </div>
      )}

      {/* 4. HORIZONTAL SWIPE GEAR-SHIFT ZONE */}
      {isVisible('swipeZone') && (
        <div
          onPointerDown={handleSwipeDown}
          onPointerMove={handleSwipeMove}
          onPointerUp={handleSwipeUp}
          onPointerCancel={handleSwipeUp}
          onLostPointerCapture={handleSwipeUp}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            ...posStyle('swipeZone'),
            width: `${swipeW}px`,
            height: `${swipeH}px`,
            backgroundColor:
              swipeFlash === 'up'
                ? 'rgba(34, 197, 94, 0.55)'
                : swipeFlash === 'down'
                ? 'rgba(239, 68, 68, 0.55)'
                : 'rgba(14, 18, 24, 0.72)',
            border: selBorder('swipeZone'),
          }}
          className="pointer-events-auto absolute rounded-full flex items-center justify-between px-3 touch-none transition-colors"
          aria-label="Swipe left or right to shift gears"
        >
          <div className="flex items-center text-white/55 pointer-events-none">
            <ChevronLeft className="w-4 h-4" />
            <span className="text-[9px] font-bold">−</span>
          </div>
          <div
            className="flex items-baseline gap-0.5 pointer-events-none transition-transform duration-75"
            style={{ transform: `translateX(${swipeDragX * 0.25}px)` }}
          >
            <span className={`font-mono-num text-base font-bold leading-none ${gear === -1 ? 'text-sky-400' : 'text-amber-300'}`}>
              {gearText}
            </span>
            <span className="text-[9px] font-mono-num text-white/50">/{maxGears}</span>
          </div>
          <div className="flex items-center text-white/55 pointer-events-none">
            <span className="text-[9px] font-bold">+</span>
            <ChevronRight className="w-4 h-4" />
          </div>
          <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 text-[8px] font-semibold tracking-wider text-white/65 whitespace-nowrap uppercase pointer-events-none">
            Swipe Gear
          </span>
        </div>
      )}

      {/* 5. INDEPENDENT / AUXILIARY BUTTONS */}
      {renderBtn('frontBrakeBtn', 52, <span className="text-[11px] font-bold leading-none">F</span>, 'F-Brk', 'red')}
      {renderBtn('rearBrakeBtn', 52, <span className="text-[11px] font-bold leading-none">R</span>, 'R-Brk', 'red')}
      {renderBtn('gearUpBtn', 46, <ChevronRight className="w-5 h-5" />, 'G+', 'neutral')}
      {renderBtn('gearDownBtn', 46, <ChevronLeft className="w-5 h-5" />, 'G−', 'neutral')}
      {renderBtn('wheelieBtn', 56, <Zap className="w-5 h-5" />, 'Wheelie', 'amber')}
      {renderBtn('supermanBtn', 48, <PersonStanding className="w-5 h-5" />, 'Super', 'red')}
      {renderBtn('poseBtn', 48, <span className="text-[10px] font-bold leading-none">{POSES[poseId]?.short || 'Seat'}</span>, 'Pose', 'neutral')}
      {renderBtn('cameraBtn', 44, <Camera className="w-4 h-4" />, 'Cam', 'neutral')}
      {renderBtn('hornBtn', 42, <Volume2 className="w-4 h-4" />, 'Horn', 'neutral')}
      {renderBtn('reverseBtn', 44, <RotateCcw className="w-4 h-4" />, 'Rev', 'cyan')}

      {/* EDIT / CUSTOMIZE HUD TOOLBAR */}
      {editMode && (
        <div
          className={`pointer-events-auto fixed top-2 left-1/2 -translate-x-1/2 z-30 rounded-xl flex flex-wrap items-center justify-center text-white ${
            vp.isCompact ? 'px-3 py-1.5 gap-2 text-[10px] max-w-[94vw]' : 'px-5 py-2.5 gap-3.5 text-xs'
          }`}
          style={{ backgroundColor: 'rgba(14, 17, 22, 0.96)', border: '1px solid rgba(255,255,255,0.2)' }}
        >
          <span className="font-semibold text-amber-400 whitespace-nowrap">
            Drag · {ADV_LABELS[selectedId]}
          </span>
          <label className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-white/70">Size</span>
            <input
              type="range"
              min={0.65}
              max={1.45}
              step={0.05}
              value={selRect.size}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  advancedLayout: {
                    ...config.advancedLayout,
                    [selectedId]: { ...selRect, size: Number(e.target.value) },
                  },
                })
              }
              className="cg-slider w-16"
            />
          </label>
          <label className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-white/70">Opacity</span>
            <input
              type="range"
              min={0.25}
              max={1.0}
              step={0.05}
              value={selRect.opacity}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  advancedLayout: {
                    ...config.advancedLayout,
                    [selectedId]: { ...selRect, opacity: Number(e.target.value) },
                  },
                })
              }
              className="cg-slider w-16"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              onConfigChange({
                ...config,
                advancedLayout: { ...DEFAULT_ADVANCED_LAYOUT },
              })
            }
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium whitespace-nowrap"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onExitEdit}
            className="px-3 py-1 rounded-lg bg-[#d92128] hover:bg-[#ef2b33] text-white font-semibold whitespace-nowrap"
          >
            Save &amp; Done
          </button>
        </div>
      )}
    </div>
  );
};
