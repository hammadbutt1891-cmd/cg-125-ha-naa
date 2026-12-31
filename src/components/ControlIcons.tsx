import React from 'react';
import { ControlId } from '../game/types';

export const ControlGlyph: React.FC<{ id: ControlId; className?: string }> = ({ id, className = 'w-6 h-6' }) => {
  switch (id) {
    case 'throttle':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <rect x="10" y="6" width="12" height="20" rx="4" />
          <path d="M10 11h12M10 16h12M10 21h12" />
          <path d="M6 12c0-4 2-6 4-6M26 20c0 4-2 6-4 6" />
          <path d="M24 8l2 2-2 2" />
        </svg>
      );
    case 'clutch':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="8" cy="12" r="3" />
          <path d="M11 12h6c4 0 8 4 10 9" />
          <path d="M7 18h14" strokeDasharray="3 3" opacity="0.65" />
          <circle cx="27" cy="21" r="1.5" fill="currentColor" />
        </svg>
      );
    case 'frontBrake':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="16" cy="16" r="10" />
          <circle cx="16" cy="16" r="4" />
          <path d="M23 9l2-2M26 16h-3M23 23l2 2" strokeWidth="2.5" />
        </svg>
      );
    case 'rearBrake':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M6 21h16l4-7" />
          <rect x="20" y="10" width="7" height="5" rx="1.5" />
          <circle cx="7" cy="21" r="2.2" fill="currentColor" />
        </svg>
      );
    case 'wheelie':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="9" cy="22" r="4.5" />
          <circle cx="23" cy="11" r="4" />
          <path d="M9 22l7-5 7-6M13 18l-1-6 6-2" />
        </svg>
      );
    case 'superman':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="22" cy="9" r="2.5" />
          <path d="M5 18l11-4 5-2" />
          <path d="M4 21l7-3M16 14l-5 8M18 13l7 1" />
          <path d="M3 12h6M3 15h4" opacity="0.65" />
        </svg>
      );
    case 'horn':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M6 13h5l8-5v16l-8-5H6z" />
          <path d="M23 12c2 2 2 6 0 8M26 9c3.5 3.5 3.5 10.5 0 14" />
        </svg>
      );
    case 'gearUp':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 20l8-8 8 8" />
        </svg>
      );
    case 'gearDown':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 12l8 8 8-8" />
        </svg>
      );
    case 'left':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M20 7l-9 9 9 9" />
        </svg>
      );
    case 'right':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 7l9 9-9 9" />
        </svg>
      );
    case 'pose':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="16" cy="7" r="3" />
          <path d="M16 10v8l-5 7M16 18l5 7M10 15h12" />
        </svg>
      );
    case 'reverse':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 10l-6 6 6 6" />
          <path d="M6 16h14a6 6 0 0 1 0 12h-3" />
        </svg>
      );
    case 'camera':
      return (
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <rect x="4" y="9" width="24" height="16" rx="3" />
          <circle cx="16" cy="17" r="4" />
          <path d="M11 9l2-3h6l2 3" />
        </svg>
      );
  }
};

export const CONTROL_META: Record<ControlId, { label: string; short: string; accent?: string }> = {
  left: { label: 'Steer Left', short: 'L' },
  right: { label: 'Steer Right', short: 'R' },
  clutch: { label: 'Clutch', short: 'Clutch' },
  wheelie: { label: 'Wheelie (Hold)', short: 'WHEELIE', accent: 'amber' },
  superman: { label: 'Superman', short: 'Super', accent: 'red' },
  horn: { label: 'Horn', short: 'Horn' },
  rearBrake: { label: 'Rear Brake', short: 'R-Brk' },
  frontBrake: { label: 'Front Brake', short: 'F-Brk' },
  throttle: { label: 'Throttle', short: 'Gas', accent: 'red' },
  reverse: { label: 'Reverse', short: 'REV', accent: 'cyan' },
  gearUp: { label: 'Gear +', short: 'G+' },
  gearDown: { label: 'Gear −', short: 'G−' },
  pose: { label: 'Pose', short: 'Pose' },
  camera: { label: 'Camera', short: 'Cam' },
};
