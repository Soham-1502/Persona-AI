'use client';

import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import './micro-learning.css';
import MicroLearningNoiseMesh from './MicroLearningNoiseMesh';
import VoiceLines from '@/app/components/micro-learning/VoiceLines';
import SoftOrb from '@/app/components/shared/SoftOrb';
import Header from '@/app/components/shared/header/Header';
import ProtectedRoute from '@/app/components/shared/provider/ProtectedRoute';

export default function MicroLearningShell({ children }) {
    const { resolvedTheme } = useTheme();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    const isLight = resolvedTheme === 'light';
    const pathname = usePathname();
    // The voice lines stay mounted here, so that they keep flowing from page to page
    const lines = pathname === '/micro-learning';
    // The skill and course pages still draw their own background
    const ownSky = /^\/micro-learning\/(category|playlist)\//.test(pathname);
    const plain = lines || ownSky;

    // Ambient orb colors
    const orbColors = isLight ? {
        orb1: 'rgba(144, 103, 198, 0.2)',
        orb2: 'rgba(141, 134, 201, 0.2)',
        orb3: 'rgba(144, 103, 198, 0.1)',
        opacity1: 0.2,
        opacity2: 0.2,
        opacity3: 0.1,
    } : {
        orb1: 'rgba(147, 76, 240, 0.4)',
        orb2: 'rgba(79, 70, 229, 0.4)',
        orb3: 'rgba(88, 28, 135, 0.2)',
        opacity1: 0.4,
        opacity2: 0.4,
        opacity3: 0.2,
    };

    return (
        <ProtectedRoute>
        <div className={lines ? undefined : 'ml-mesh-bg'} style={{ position: 'relative', minHeight: '100vh', isolation: plain ? 'isolate' : undefined, background: lines ? 'var(--background)' : undefined }}>
            {lines && (
                <div style={{ position: 'sticky', top: 0, height: '100vh', marginBottom: '-100vh', zIndex: -1, pointerEvents: 'none' }}>
                    <VoiceLines />
                </div>
            )}
            {/* Inquizzo-style NoiseMesh (animated orbs + grain + grid) */}
            {!plain && <MicroLearningNoiseMesh />}

            {/* Ambient blur orbs */}
            {mounted && !plain && (
                <>
                    <SoftOrb size={400} blur={80} color={orbColors.orb1} className="ml-ambient-orb ml-ambient-orb-pulse" style={{ top: '-80px', left: '-80px', '--base-opacity': orbColors.opacity1 }} />
                    <SoftOrb size={300} blur={80} color={orbColors.orb2} className="ml-ambient-orb ml-ambient-orb-pulse" style={{ bottom: '40px', right: '40px', '--base-opacity': orbColors.opacity2 }} />
                    <SoftOrb size={250} blur={80} color={orbColors.orb3} className="ml-ambient-orb ml-ambient-orb-pulse" style={{ top: '50%', left: '33%', '--base-opacity': orbColors.opacity3 }} />
                </>
            )}

            {/* Shared Header — appears on every micro-learning page */}
            <Header showDateFilter={false} />

            {children}
        </div>
        </ProtectedRoute>
    );
}
