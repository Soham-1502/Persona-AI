'use client';

import { Input } from '@/components/ui/input';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

const FIELD = "w-full px-4 py-3.5 rounded-xl bg-muted/50 border border-transparent focus:border-primary focus:bg-background transition-all duration-200 text-foreground placeholder:text-muted-foreground";

/** The second step of signing up: the code that was emailed. */
export default function CodeStep({ pending, onDone }) {
    const router = useRouter();
    const [code, setCode] = useState('');
    const [username, setUsername] = useState('');
    const [usernameTaken, setUsernameTaken] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    async function send(path, body) {
        setIsLoading(true);
        setError('');
        try {
            const res = await fetch(`/api/auth/${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ signupId: pending.signupId, ...body }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.message || 'Something went wrong. Please try again.');
                if (data.code === 'USERNAME_TAKEN') setUsernameTaken(true);
                if (data.code === 'SIGNUP_EXPIRED') {
                    toast.error(data.message);
                    onDone();
                }
                return null;
            }
            return data;
        } catch {
            setError('Cannot reach server. Please try again.');
            return null;
        } finally {
            setIsLoading(false);
        }
    }

    async function confirm(e) {
        e.preventDefault();
        const data = await send('verify-signup', { code, ...(username && { username }) });
        if (!data) return;

        // Store token and user data
        localStorage.setItem('token', data.data);
        localStorage.setItem('user', JSON.stringify(data.user));
        onDone();
        toast.success('Account created successfully!');
        router.push('/dashboard');
    }

    async function resend() {
        const data = await send('resend-signup');
        if (!data) return;
        setCode('');
        toast.success(data.message);
    }

    return (
        <form onSubmit={confirm} className="w-full max-w-92.5 space-y-4">
            <p className="text-sm text-muted-foreground text-center">
                We sent an email to <span className="text-foreground font-medium break-all">{pending.email}</span>.
                Enter the 6-digit code from it. It can take a minute to arrive.
            </p>

            <Input
                aria-label="6-digit code"
                placeholder="6-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                disabled={isLoading}
                className={`${FIELD} text-center tracking-[0.5em]`}
            />

            {usernameTaken && (
                <Input
                    aria-label="New username"
                    placeholder="New username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={isLoading}
                    className={FIELD}
                />
            )}

            {error && (
                <div role="alert" className="w-full px-4 py-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center">
                    {error}
                </div>
            )}

            <button
                type="submit"
                disabled={isLoading || code.length !== 6 || (usernameTaken && !username)}
                className="w-full bg-primary hover:bg-primary/90 transition-colors duration-200 py-3.5 px-6 font-semibold text-primary-foreground text-sm rounded-full shadow-persona-purple hover:shadow-persona-hover disabled:opacity-50 disabled:cursor-not-allowed"
            >
                {isLoading ? 'Please wait...' : 'Create account'}
            </button>

            <div className="flex justify-between text-sm">
                <button type="button" onClick={resend} disabled={isLoading} className="text-primary hover:text-primary/80 font-medium disabled:opacity-50">
                    Resend code
                </button>
                <button type="button" onClick={onDone} disabled={isLoading} className="text-primary hover:text-primary/80 font-medium disabled:opacity-50">
                    Change email
                </button>
            </div>

            <p className="text-xs text-muted-foreground text-center">
                Already signed up with this email? <Link href="/login" className="text-primary hover:underline">Sign in</Link>
            </p>
        </form>
    );
}
