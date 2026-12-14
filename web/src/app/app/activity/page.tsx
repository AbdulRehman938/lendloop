import { Suspense } from "react";
import { ActivityTabs } from "@/components/activity/ActivityTabs";
import { ListSkeleton } from "@/components/ListSkeleton";

export default function ActivityPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">My activity</h1>
      {/* ?tab= is only known at request time, so everything below it is left out of the static shell */}
      <Suspense fallback={<ListSkeleton />}>
        <ActivityTabs />
      </Suspense>
    </div>
  );
}
