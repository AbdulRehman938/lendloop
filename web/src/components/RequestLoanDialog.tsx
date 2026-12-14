"use client";

import { useState } from "react";
import { RequestLoanForm } from "@/components/RequestLoanForm";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Id } from "../../convex/_generated/dataModel";

export function RequestLoanDialog({ toolId, toolName }: { toolId: Id<"tools">; toolName: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="w-full" aria-label={`Request to borrow ${toolName}`} />}>
        Request to borrow
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug wrap-anywhere">Request to borrow {toolName}</DialogTitle>
          <DialogDescription>The owner will approve or decline your request.</DialogDescription>
        </DialogHeader>
        {/* Unmounts on close, so the form starts empty each time */}
        <RequestLoanForm toolId={toolId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
