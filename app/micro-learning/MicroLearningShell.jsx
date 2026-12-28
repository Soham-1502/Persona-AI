'use client';

import { usePathname } from 'next/navigation';
import './micro-learning.css';
import VoiceLines from '@/app/components/micro-learning/VoiceLines';
import Header from '@/app/components/shared/header/Header';
import ProtectedRoute from '@/app/components/shared/provider/ProtectedRoute';

export default function MicroLearningShell({ children }) {
    const pathname = usePathname();
    // The voice lines stay mounted here, so that they keep flowing from the start page to a skill
    const start = pathname === '/micro-learning';
    const skill = pathname.startsWith('/micro-learning/category/');

    return (
        <ProtectedRoute>
        <div style={{ position: 'relative', minHeight: '100vh', isolation: 'isolate', background: 'var(--background)' }}>
            {(start || skill) && (
                <div style={{
                    zIndex: -1,
                    pointerEvents: 'none',
                    // On a skill page: lower, quieter and only behind the title
                    ...(start
                        ? { position: 'sticky', top: 0, height: '100vh', marginBottom: '-100vh' }
                        : { position: 'absolute', top: 64, left: 0, right: 0, height: 340, opacity: 0.55, maskImage: 'linear-gradient(#000 60%, transparent)' }),
                }}>
                    <VoiceLines />
                </div>
            )}

            {/* Shared Header — appears on every micro-learning page */}
            <Header showDateFilter={false} />

            {children}
        </div>
        </ProtectedRoute>
    );
}
