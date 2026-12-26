'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth-client';

// Anonymous page counts for users who turned on "Data Sharing" in Settings.
// The server checks the setting and stores only a daily total per section.
export default function PageViewCounter() {
  const section = usePathname().split('/')[1];

  useEffect(() => {
    if (!section || !isAuthenticated()) return;
    // Plain fetch: a background count must not send anyone to the login page
    fetch('/api/analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: `/${section}` }),
    }).catch(() => {});
  }, [section]);

  return null;
}
