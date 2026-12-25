'use client';

import React from 'react';

const SHINE =
    'linear-gradient(105deg, transparent 30%, oklch(0.665 0.165 285 / 70%) 50%, transparent 70%)';

export const ShinyButton = React.forwardRef(({ children, className = '', ...props }, ref) => {
    return (
        <button
            ref={ref}
            className={[
                'relative cursor-pointer rounded-full border border-white/20 px-8 py-3 font-semibold transition-[background-color,border-color,box-shadow,scale] duration-300 ease-in-out active:scale-95',
                'bg-white/5 hover:bg-white/10 hover:shadow-[0_0_24px_rgba(255,255,255,0.1)] hover:border-white/40',
                'dark:bg-primary/5 dark:border-primary/20 dark:hover:border-primary/40 dark:hover:shadow-[0_0_20px_oklch(0.565_0.145_285/15%)]',
                className,
            ].join(' ')}
            {...props}
        >
            {/* Light that sweeps over the button */}
            <span aria-hidden className="absolute inset-0 overflow-hidden rounded-[inherit] opacity-40">
                <span className="button-shine absolute inset-0" style={{ background: SHINE }} />
            </span>

            <span className="relative block size-full text-sm tracking-wide uppercase font-bold text-foreground">
                {children}
            </span>
        </button>
    );
});

ShinyButton.displayName = 'ShinyButton';
