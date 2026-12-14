"use client";

import { useQuery } from "convex/react";
import { EmptyState } from "@/components/EmptyState";
import { ListSkeleton } from "@/components/ListSkeleton";
import { RemoveToolDialog } from "@/components/RemoveToolDialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CATEGORY_LABELS } from "@/lib/toolOptions";
import { api } from "../../../convex/_generated/api";

/** Rendered by AdminPanel for admins only. */
export function AdminListings() {
  const tools = useQuery(api.tools.list, {});

  if (!tools) return <ListSkeleton />;
  if (tools.length === 0) {
    return <EmptyState title="No active listings" hint="Tools appear here as soon as someone lists one." />;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Tool</TableHead>
          <TableHead>Category</TableHead>
          <TableHead>Owner</TableHead>
          <TableHead>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tools.map((tool) => (
          <TableRow key={tool._id}>
            <TableCell className="min-w-36 font-medium whitespace-normal wrap-anywhere">{tool.name}</TableCell>
            <TableCell>{CATEGORY_LABELS[tool.category]}</TableCell>
            <TableCell>{tool.owner.displayName}</TableCell>
            <TableCell className="text-right">
              <RemoveToolDialog toolId={tool._id} toolName={tool.name} askReason />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
