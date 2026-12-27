'use client';

import { useEffect } from 'react';

export default function ErrorPage({ error, reset }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-3xl font-bold text-foreground">Something went wrong</h1>
      <p className="text-muted-foreground">Please try again. If it keeps happening, let us know through the contact page.</p>
      <div className="flex gap-3">
        <button onClick={reset} className="rounded-full bg-primary-strong px-6 py-2.5 text-sm font-semibold text-primary-foreground cursor-pointer">
          Try again
        </button>
        <a href="/contact" className="rounded-full border border-border px-6 py-2.5 text-sm font-semibold text-foreground">
          Contact us
        </a>
      </div>
    </div>
  );
}
