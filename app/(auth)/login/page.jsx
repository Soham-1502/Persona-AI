'use client';

import Link from 'next/link';
import SignInForm from './signin-form';
import GoogleSignInButton from '@/app/components/shared/auth/GoogleSignInButton';
import { useState, useEffect } from 'react';
import { useTheme } from 'next-themes';
import FloatingLines from '@/app/components/landing/ui/FloatingLines';
import { ChevronRight, LogIn } from 'lucide-react';

export default function SignInPage() {
  const { theme } = useTheme();
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className="min-h-screen w-full bg-background flex items-center justify-center p-4 relative overflow-hidden auth-page-enter">
      {/* Background Effect */}
      {mounted && (
        <div className="absolute inset-0 z-0">
          <FloatingLines
            lineCount={4}
            strokeWidth={1.5}
            linesGradient={theme === 'light' ? ["#8b5cf6", "#a78bfa", "#7c3aed"] : ["#9067c6", "#df58cd", "#8d86c9", "#a89acd"]}
            animationSpeed={theme === 'light' ? 1 : 1}
            interactive={true}
            bendRadius={theme === 'light' ? 5 : 0.4}
            bendStrength={theme === 'light' ? -0.5 : 4}
            mouseDamping={theme === 'light' ? 0.05 : 0.08}
            parallax={false}
            parallaxStrength={theme === 'light' ? 0.2 : 0.15}
            mixBlendMode="normal"
          />
        </div>
      )}

      <div className="w-full max-w-[1000px] flex rounded-2xl shadow-2xl overflow-hidden bg-card/60 backdrop-blur-xl border border-white/10 z-10 transition-all duration-300">
        {/* Left Side - Sign In Form */}
        <div className="flex-[1.2] flex flex-col items-center justify-center px-8 py-12 sm:px-16 auth-form-slide-left relative overflow-hidden">
          <div className="w-full max-w-[380px] space-y-8">
            {/* Header */}
            <div className="text-center">
              <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-primary/20 shadow-inner">
                <LogIn className="w-8 h-8 text-primary" />
              </div>
              <h1 className="text-foreground font-bold text-3xl sm:text-4xl mb-3 tracking-tight">
                Welcome Back
              </h1>
              <p className="text-muted-foreground text-sm">
                Enter your credentials to access your dashboard
              </p>
            </div>

            {/* Google Sign In */}
            <GoogleSignInButton onError={setError} />

            {/* Divider */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border"></div>
              </div>
              <div className="relative flex justify-center text-xs uppercase tracking-wider">
                <span className="px-3 text-muted-foreground bg-card/60 backdrop-blur-md">
                  Or email
                </span>
              </div>
            </div>

            {/* Form */}
            <SignInForm />

            {/* Error */}
            {error && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center font-medium animate-in fade-in slide-in-from-top-1">
                {error}
              </div>
            )}
          </div>
        </div>

        {/* Right Side - Features/CTA */}
        <div className="hidden lg:flex lg:flex-1 flex-col items-center justify-center gradient-persona-primary p-12 text-center text-white relative overflow-hidden auth-form-slide-right">
          <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_white_1px,_transparent_1px)] bg-[length:24px_24px]"></div>

          <div className="relative z-10 max-w-xs">
            <h2 className="font-bold text-4xl mb-6">PersonaAI</h2>
            <p className="text-white/80 mb-10 text-lg leading-relaxed font-light">
              Your AI-powered companion for personal growth and social mastery.
            </p>

            <div className="space-y-4 mb-10">
              {[
                "Interactive Learning",
                "Confidence Coaching",
                "Social Mentorship"
              ].map((feature, i) => (
                <div key={i} className="flex items-center gap-3 text-sm font-medium bg-white/10 backdrop-blur-md py-2 px-4 rounded-full border border-white/10">
                  <div className="w-1.5 h-1.5 rounded-full bg-white shadow-sm shadow-white"></div>
                  {feature}
                </div>
              ))}
            </div>

            <div className="space-y-4">
              <p className="text-sm text-white/60">New to the platform?</p>
              <Link href="/signup" className="group inline-flex items-center gap-2 bg-white text-primary hover:bg-white/90 transition-all py-3.5 px-10 font-bold text-sm rounded-full shadow-2xl hover:shadow-primary/40 hover:-translate-y-0.5 active:translate-y-0">
                Create Account
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Footer */}
      <div className="lg:hidden fixed bottom-8 w-full text-center px-6">
        <p className="text-muted-foreground text-sm flex items-center justify-center gap-2">
          Don't have an account?{' '}
          <Link href="/signup" className="text-primary font-bold hover:underline">
            Sign Up
          </Link>
        </p>
      </div>
    </div>
  );
}