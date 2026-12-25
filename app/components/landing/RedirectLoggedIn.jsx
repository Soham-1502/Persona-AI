'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth-client';

const noUpdates = () => () => {};

// The landing page comes ready from the server, so visitors see it at once.
// Someone who is logged in goes on to the dashboard.
export default function RedirectLoggedIn({ children }) {
  const router = useRouter();
  const isLoggedIn = useSyncExternalStore(noUpdates, isAuthenticated, () => false);

  useEffect(() => {
    if (isLoggedIn) router.replace('/dashboard');
  }, [isLoggedIn, router]);

  return isLoggedIn ? <div className="min-h-screen bg-background" /> : children;
}
