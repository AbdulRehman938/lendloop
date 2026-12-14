"use client";

import type { FunctionReturnType } from "convex/server";
import { RequestLoanDialog } from "@/components/RequestLoanDialog";
import { TrustedBadge } from "@/components/TrustedBadge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/toolOptions";
import type { api } from "../../convex/_generated/api";

type Tool = FunctionReturnType<typeof api.tools.list>[number];

export function ToolCard({ tool }: { tool: Tool }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <h2 className="text-base font-medium wrap-anywhere">{tool.name}</h2>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="secondary">{CATEGORY_LABELS[tool.category]}</Badge>
          <Badge variant="outline">Condition: {CONDITION_LABELS[tool.condition]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {tool.description && (
          <p className="whitespace-pre-line wrap-anywhere text-muted-foreground">{tool.description}</p>
        )}
        <p className="mt-auto flex flex-wrap items-center gap-2">
          <span className="wrap-anywhere">Owner: {tool.owner.displayName}</span>
          {tool.owner.trustedLender && <TrustedBadge />}
        </p>
      </CardContent>
      <CardFooter>
        {/* The server also refuses requests for your own tool. */}
        {tool.isMine ? (
          <span className="flex h-8 items-center text-muted-foreground">Your listing</span>
        ) : (
          <RequestLoanDialog toolId={tool._id} toolName={tool.name} />
        )}
      </CardFooter>
    </Card>
  );
}
