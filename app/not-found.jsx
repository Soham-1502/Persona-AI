import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-3xl font-bold text-foreground">Page not found</h1>
      <p className="text-muted-foreground">This page doesn&apos;t exist, or it isn&apos;t public.</p>
      <Link href="/" className="rounded-full bg-primary-strong px-6 py-2.5 text-sm font-semibold text-primary-foreground">
        Go to the home page
      </Link>
    </div>
  );
}
