'use client';

// Shown when the root layout itself fails, so it can't use the app's styles
export default function GlobalError({ reset }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', textAlign: 'center', padding: '20vh 16px' }}>
        <h1>Something went wrong</h1>
        <p>Please try again.</p>
        <button onClick={reset} style={{ padding: '10px 24px', cursor: 'pointer' }}>Try again</button>
      </body>
    </html>
  );
}
