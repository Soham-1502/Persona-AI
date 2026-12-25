'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import NoiseLayer from '@/app/components/shared/NoiseLayer';
import SoftOrb from '@/app/components/shared/SoftOrb';

/**
 * MicroLearningNoiseMesh
 * Self-contained background overlay replicating InQuizzo's NoiseMesh.
 * Now theme-aware: adjusts colors and opacities for light/dark modes.
 */
export default function MicroLearningNoiseMesh() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Avoid hydration mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const isLight = resolvedTheme === 'light';

  // Light mode colors (softer, more pastel)
  // Dark mode colors (original InQuizzo vibrancy)
  const colors = isLight ? {
    orb1: 'rgba(144, 103, 198, 0.4)',
    orb2: 'rgba(141, 134, 201, 0.3)',
    orb3: 'rgba(144, 103, 198, 0.2)',
    noiseOpacity: 0.015,
    gridColor: 'rgba(144, 103, 198, 0.03)',
  } : {
    orb1: 'rgba(106, 74, 155, 0.6)',
    orb2: 'rgba(200, 78, 138, 0.5)',
    orb3: 'rgba(106, 74, 155, 0.4)',
    noiseOpacity: 0.03,
    gridColor: 'rgba(106, 74, 155, 0.04)',
  };

  return (
    <div className="ml-noise-mesh">
      {/* Animated gradient orbs */}
      <SoftOrb size={420} blur={120} color={colors.orb1} className="ml-orbit-1" style={{ position: 'absolute', top: 'calc(10% + 90px)', left: 'calc(20% + 90px)' }} />
      <SoftOrb size={350} blur={100} color={colors.orb2} className="ml-orbit-2" style={{ position: 'absolute', top: 'calc(50% + 75px)', right: 'calc(10% + 75px)' }} />
      <SoftOrb size={280} blur={80} color={colors.orb3} className="ml-orbit-3" style={{ position: 'absolute', bottom: 'calc(10% + 60px)', left: 'calc(40% + 60px)' }} />

      <NoiseLayer opacity={colors.noiseOpacity} />

      {/* Subtle grid */}
      <div
        className="ml-grid-overlay"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          backgroundImage:
            `linear-gradient(${colors.gridColor} 1px, transparent 1px), linear-gradient(90deg, ${colors.gridColor} 1px, transparent 1px)`,
          backgroundSize: '60px 60px',
        }}
      />
    </div>
  );
}
