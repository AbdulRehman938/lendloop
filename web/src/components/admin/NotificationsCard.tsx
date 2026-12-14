"use client";

import { useMutation, useQuery } from "convex/react";
import { ActionButton } from "@/components/ActionButton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/formatCount";
import { cn } from "@/lib/utils";
import { api } from "../../../convex/_generated/api";

/** Email notification health. Rendered by AdminPanel for admins only. */
export function NotificationsCard() {
  const stats = useQuery(api.outbox.stats, {});
  const retryFailed = useMutation(api.outbox.retryFailed);

  if (!stats) return <Skeleton className="h-32 rounded-xl" />;
  return (
    <Card>
      <CardHeader>
        <h2 className="text-base font-medium">Notifications</h2>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-4">
        <dl className="flex gap-8">
          <Stat label="Pending" count={stats.pending} />
          <Stat label="Sent" count={stats.sent} />
          <Stat label="Failed" count={stats.failed} className={cn(stats.failed > 0 && "text-destructive")} />
        </dl>
        {stats.failed > 0 && (
          <ActionButton
            variant="outline"
            action={() => retryFailed({})}
            successMessage="Retrying failed notifications"
            pendingLabel="Retrying…"
          >
            Retry failed
          </ActionButton>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, count, className }: { label: string; count: number; className?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("text-xl font-semibold tabular-nums", className)}>{formatCount(count)}</dd>
    </div>
  );
}
