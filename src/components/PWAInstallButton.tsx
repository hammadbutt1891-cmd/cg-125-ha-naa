import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  if (isInstalled || !isInstallable) return null;

  return (
    <button
      type="button"
      onClick={install}
      className="inline-flex items-center gap-2 px-3.5 py-3 rounded-lg text-white font-semibold text-sm hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
      style={{ backgroundColor: 'rgba(18, 22, 28, 0.80)', border: '1px solid rgba(255,255,255,0.22)' }}
    >
      <Download className="w-4 h-4" />
      Install Offline
    </button>
  );
};
