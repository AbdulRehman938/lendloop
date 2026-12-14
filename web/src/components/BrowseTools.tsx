"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import { CategoryFilter } from "@/components/CategoryFilter";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonGrid } from "@/components/SkeletonGrid";
import { ToolCard } from "@/components/ToolCard";
import { ToolFormDialog } from "@/components/ToolFormDialog";
import { useViewer } from "@/hooks/useViewer";
import type { Category } from "@/lib/toolOptions";
import { api } from "../../convex/_generated/api";

export function BrowseTools() {
  const { status } = useViewer();
  const [category, setCategory] = useState<Category>();
  const tools = useQuery(api.tools.list, status === "ready" ? { category } : "skip");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Browse tools</h1>
        <ToolFormDialog disabled={status !== "ready"} />
      </div>
      <CategoryFilter value={category} onChange={setCategory} />
      {!tools ? (
        <SkeletonGrid itemClassName="h-52 rounded-xl" />
      ) : tools.length === 0 ? (
        <EmptyState
          title={category ? "No tools in this category" : "No tools listed yet"}
          hint={category ? "Try another category, or list one yourself." : "Be the first to list one."}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <li key={tool._id}>
              <ToolCard tool={tool} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
