import React from 'react';

interface MinimapProps {
  x: number;
  z: number;
  yaw: number;
  compact?: boolean;
}

/** Compact stylized SVG minimap showing the Pakistan-inspired highway ring, expressway, streets, roundabout & practice lane */
export const Minimap: React.FC<MinimapProps> = ({ x, z, yaw, compact = false }) => {
  // World coordinate bounds roughly [-430..430] mapped to [0..120]
  const map = (v: number) => ((v + 440) / 880) * 116 + 2;
  const px = map(x);
  const pz = map(z);
  const deg = (-yaw * 180) / Math.PI;
  const sz = compact ? 76 : 112;

  return (
    <div
      className="rounded-xl p-1.5 pointer-events-none hidden sm:block"
      style={{ backgroundColor: 'rgba(11, 14, 19, 0.72)', border: '1px solid rgba(255,255,255,0.14)' }}
      aria-label="Road minimap"
    >
      <svg width={sz} height={sz} viewBox="0 0 120 120" className="block">
        {/* Background terrain */}
        <rect x="0" y="0" width="120" height="120" rx="8" fill="#182026" />
        {/* Highway Ring */}
        <ellipse cx="60" cy="60" rx="52" ry="52" fill="none" stroke="#64707d" strokeWidth="4.5" />
        {/* Expressway Straight (Time Trial) */}
        <line x1="10" y1={map(-165)} x2="110" y2={map(-165)} stroke="#7b8794" strokeWidth="3.2" />
        {/* Main E-W Avenue */}
        <line x1="10" y1={map(12)} x2="110" y2={map(12)} stroke="#52606d" strokeWidth="2.6" />
        {/* Main N-S Residential Street */}
        <line x1={map(0)} y1="10" x2={map(0)} y2="110" stroke="#52606d" strokeWidth="2.4" />
        {/* Wheelie & Pothole Practice Straight */}
        <line x1={map(-255)} y1={map(165)} x2={map(20)} y2={map(165)} stroke="#d97706" strokeWidth="3" />
        {/* Central Roundabout */}
        <circle cx={map(0)} cy={map(0)} r="4.5" fill="#234d30" stroke="#7b8794" strokeWidth="1.8" />
        {/* Player Arrow */}
        <g transform={`translate(${px}, ${pz}) rotate(${deg})`}>
          <polygon points="0,-5.5 4,4 0,2 -4,4" fill="#ef2b33" stroke="#ffffff" strokeWidth="1" />
        </g>
      </svg>
    </div>
  );
};
