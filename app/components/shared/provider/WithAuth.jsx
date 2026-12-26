'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth-client';

export default function WithAuth(WrappedComponent) {
    return function ProtectedRoute(props) {
        const router = useRouter();
        const [allowed, setAllowed] = useState(false);

        useEffect(() => {
            if (!isAuthenticated()) {
                // If not logged in, redirect to landing page
                router.push('/');
            } else {
                setAllowed(true);
            }
        }, [router]);

        // Show loading spinner while checking auth state
        if (!allowed) {
            return (
                <div className="min-h-screen w-full flex items-center justify-center bg-background">
                    <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
                        <p className="text-muted-foreground">Checking authentication...</p>
                    </div>
                </div>
            );
        }

        // Render the required component if authenticated
        return <WrappedComponent {...props} />;
    };
}
