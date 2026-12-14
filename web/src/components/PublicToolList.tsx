"use client";

import { useQuery } from "convex/react";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonGrid } from "@/components/SkeletonGrid";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_LABELS } from "@/lib/toolOptions";
import { api } from "../../convex/_generated/api";

/** Public: the server only sends each tool's name and category. */
export function PublicToolList() {
  const tools = useQuery(api.tools.listPublic);

  if (!tools) return <SkeletonGrid itemClassName="h-14 rounded-xl" />;
  if (tools.length === 0) {
    return <EmptyState title="No tools listed yet" hint="Sign in and be the first to share one." />;
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((tool) => (
        <li key={tool._id} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4">
          <span className="min-w-0 font-medium wrap-anywhere">{tool.name}</span>
          <Badge variant="secondary">{CATEGORY_LABELS[tool.category]}</Badge>
        </li>
      ))}
    </ul>
  );
}
