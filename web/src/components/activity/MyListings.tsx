"use client";

import { EmptyState } from "@/components/EmptyState";
import { RemoveToolDialog } from "@/components/RemoveToolDialog";
import { ToolFormDialog } from "@/components/ToolFormDialog";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/toolOptions";
import { cn } from "@/lib/utils";
import type { Doc } from "../../../convex/_generated/dataModel";

export function MyListings({ tools }: { tools: Doc<"tools">[] }) {
  if (tools.length === 0) {
    return (
      <EmptyState
        title="You haven’t listed any tools"
        hint="List one you rarely use and help a neighbor out."
        action={<ToolFormDialog />}
      />
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {tools.map((tool) => (
        <li key={tool._id}>
          <ListingRow tool={tool} />
        </li>
      ))}
    </ul>
  );
}

function ListingRow({ tool }: { tool: Doc<"tools"> }) {
  const removed = tool.status === "removed";
  const removedByAdmin = removed && tool.removedBy !== tool.ownerId;

  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between",
        removed && "bg-muted text-muted-foreground",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-medium wrap-anywhere">{tool.name}</h2>
          <Badge className={removed ? "bg-zinc-200 text-zinc-800" : "bg-green-100 text-green-900"}>
            {removed ? "Removed" : "Listed"}
          </Badge>
        </div>
        <p className="text-muted-foreground">
          {CATEGORY_LABELS[tool.category]} · Condition: {CONDITION_LABELS[tool.condition]}
        </p>
        {removedByAdmin && <p className="wrap-anywhere">Removed by an admin: {tool.removalReason}</p>}
      </div>
      {!removed && (
        <div className="flex shrink-0 gap-2">
          <ToolFormDialog tool={tool} />
          <RemoveToolDialog toolId={tool._id} toolName={tool.name} />
        </div>
      )}
    </article>
  );
}
