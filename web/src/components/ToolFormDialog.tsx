"use client";

import { PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { ToolForm } from "@/components/ToolForm";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Doc } from "../../convex/_generated/dataModel";

/** "List a tool" button and dialog, or "Edit" when `tool` is given. */
export function ToolFormDialog({ tool, disabled }: { tool?: Doc<"tools">; disabled?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {tool ? (
        <DialogTrigger render={<Button variant="outline" aria-label={`Edit ${tool.name}`} />}>
          <PencilIcon aria-hidden />
          Edit
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button size="lg" disabled={disabled} />}>
          <PlusIcon aria-hidden />
          List a tool
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tool ? "Edit your tool" : "List a tool"}</DialogTitle>
          <DialogDescription>
            Anyone can see its name and category. Signed-in neighbors see the rest and can ask to borrow it.
          </DialogDescription>
        </DialogHeader>
        {/* Unmounts on close, so the form starts fresh each time */}
        <ToolForm tool={tool} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
