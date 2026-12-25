'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useGoogleLogin } from '@react-oauth/google';
import { toast } from 'sonner';

export default function GoogleSignInButton({ onError }) {
  const router = useRouter();
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const googleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      setIsGoogleLoading(true);
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accessToken: tokenResponse.access_token }),
        });

        const responseData = await res.json();

        if (!res.ok) {
          onError?.(responseData.message || 'Google login failed');
          toast.error('Google login failed');
          return;
        }

        localStorage.setItem('token', responseData.data);
        if (responseData.user) {
          localStorage.setItem('user', JSON.stringify(responseData.user));
        }

        toast.success('Login successful!');
        router.push('/dashboard');
      } catch (error) {
        console.error('Google login error:', error);
        onError?.('Failed to login with Google');
        toast.error('Failed to login with Google');
      } finally {
        setIsGoogleLoading(false);
      }
    },
    onError: () => {
      onError?.('Google login failed');
      toast.error('Google login failed');
    },
  });

  return (
    <button
      type="button"
      onClick={() => googleLogin()}
      disabled={isGoogleLoading}
      className="flex items-center justify-center gap-3 w-full px-6 py-3.5 bg-background border border-border rounded-xl hover:bg-muted/50 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm group font-medium"
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="group-hover:scale-110 transition-transform">
        <path d="M19.8055 10.2292C19.8055 9.55056 19.7495 8.86717 19.6295 8.19788H10.2002V12.0488H15.6014C15.377 13.2911 14.6571 14.3898 13.6106 15.0879V17.5866H16.8248C18.7171 15.8449 19.8055 13.2728 19.8055 10.2292Z" fill="#4285F4" />
        <path d="M10.2002 20.0006C12.9515 20.0006 15.2664 19.1151 16.8294 17.5865L13.6152 15.0879C12.7362 15.6979 11.6044 16.0433 10.2049 16.0433C7.54355 16.0433 5.29065 14.2834 4.51927 11.9169H1.21582V14.4927C2.81488 17.8695 6.35427 20.0006 10.2002 20.0006Z" fill="#34A853" />
        <path d="M4.51459 11.9169C4.09045 10.6746 4.09045 9.33008 4.51459 8.08777V5.51196H1.21582C-0.154209 8.33808 -0.154209 11.6665 1.21582 14.4927L4.51459 11.9169Z" fill="#FBBC04" />
        <path d="M10.2002 3.95805C11.6794 3.936 13.1065 4.47247 14.1856 5.45722L17.0291 2.60289C15.1754 0.904767 12.7318 -0.0292369 10.2002 0.000549919C6.35427 0.000549919 2.81488 2.13165 1.21582 5.51197L4.51459 8.08778C5.28131 5.71655 7.53888 3.95805 10.2002 3.95805Z" fill="#EA4335" />
      </svg>
      <span>{isGoogleLoading ? 'Connecting...' : 'Continue with Google'}</span>
    </button>
  );
}
