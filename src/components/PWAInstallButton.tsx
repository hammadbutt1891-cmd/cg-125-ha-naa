import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  if (isInstalled || !isInstallable) return null;

  return (
    <button
      type="button"
      onClick={install}
      className={`inline-flex items-center gap-1.5 rounded-lg text-white font-semibold hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 ${
        compact ? 'px-2.5 py-2 text-xs' : 'px-3.5 py-3 text-sm'
      }`}
      style={{ backgroundColor: 'rgba(18, 22, 28, 0.80)', border: '1px solid rgba(255,255,255,0.22)' }}
    >
      <Download className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      Install Offline
    </button>
  );
};
