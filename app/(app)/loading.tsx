import { Skeleton } from "@/components/ui/skeleton";

export default function AppLoading() {
  return (
    <div className="space-y-8" aria-label="Loading page" role="status">
      <div className="space-y-3">
        <Skeleton className="h-5 w-32 rounded-full bg-brand-sand" />
        <Skeleton className="h-10 w-72 max-w-full rounded-xl bg-brand-sand" />
        <Skeleton className="h-5 w-full max-w-xl rounded-full bg-brand-sand" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-28 rounded-2xl bg-brand-sand" />
        ))}
      </div>
      <div className="space-y-4">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-40 rounded-3xl bg-brand-sand" />
        ))}
      </div>
      <span className="sr-only">Loading your workspace…</span>
    </div>
  );
}
