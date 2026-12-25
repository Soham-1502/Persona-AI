export default function Loading() {
  return (
    <div role="status" className="min-h-screen w-full flex items-center justify-center bg-background">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      <span className="sr-only">Loading dashboard</span>
    </div>
  );
}
