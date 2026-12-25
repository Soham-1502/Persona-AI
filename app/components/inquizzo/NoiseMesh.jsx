'use client';

import NoiseLayer from '@/app/components/shared/NoiseLayer';
import SoftOrb from '@/app/components/shared/SoftOrb';

export default function NoiseMesh() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
      {/* Animated gradient orbs */}
      <SoftOrb size={420} blur={120} color="hsl(var(--iq-purple) / 0.45)" className="absolute opacity-30 animate-orbit-1" style={{ top: 'calc(10% + 90px)', left: 'calc(20% + 90px)' }} />
      <SoftOrb size={350} blur={100} color="hsl(var(--iq-pink) / 0.38)" className="absolute opacity-20 animate-orbit-2" style={{ top: 'calc(50% + 75px)', right: 'calc(10% + 75px)' }} />
      <SoftOrb size={280} blur={80} color="hsl(var(--iq-purple) / 0.3)" className="absolute opacity-25 animate-orbit-3" style={{ bottom: 'calc(10% + 60px)', left: 'calc(40% + 60px)' }} />

      <NoiseLayer />

      {/* Subtle grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(hsl(var(--iq-purple) / 0.04) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--iq-purple) / 0.04) 1px, transparent 1px)',
          backgroundSize: '60px 60px',
        }}
      />
    </div>
  );
}
