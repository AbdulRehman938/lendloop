import { Skeleton } from "@/components/ui/skeleton";

/** Loading placeholder for a grid of cards. `itemClassName` sets the card height. */
export function SkeletonGrid({ itemClassName }: { itemClassName: string }) {
  return (
    <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <span className="sr-only">Loading tools…</span>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className={itemClassName} />
      ))}
    </div>
  );
}
