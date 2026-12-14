"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { usePendingAction } from "@/hooks/usePendingAction";
import { validationError } from "@/lib/errors";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { TEXT_LIMITS } from "../../convex/lib/limits";
import { removalReason } from "../../convex/lib/validate";

type Props = {
  toolId: Id<"tools">;
  toolName: string;
  /** Admins must say why. The server requires it too when the tool isn't theirs. */
  askReason?: boolean;
};

export function RemoveToolDialog({ toolId, toolName, askReason = false }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="destructive" aria-label={`Remove ${toolName}`} />}>Remove</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug wrap-anywhere">Remove {toolName}?</DialogTitle>
          <DialogDescription>
            It will no longer be listed, and any pending requests will be declined. This can’t be undone.
          </DialogDescription>
        </DialogHeader>
        <RemoveToolForm toolId={toolId} askReason={askReason} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

type FormProps = { toolId: Id<"tools">; askReason: boolean; onDone: () => void };

function RemoveToolForm({ toolId, askReason, onDone }: FormProps) {
  const removeTool = useMutation(api.tools.remove);
  const { pending, run } = usePendingAction();
  const [reason, setReason] = useState("");
  const [attempted, setAttempted] = useState(false);
  const reasonError = askReason ? validationError(() => removalReason(reason)) : undefined;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (reasonError) return;
    const args = askReason ? { toolId, reason } : { toolId };
    if (await run(() => removeTool(args), "The listing was removed")) onDone();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-w-0 flex-col gap-4">
      {askReason && (
        <FormField
          id="removal-reason"
          label="Reason"
          hint="The owner will see this."
          error={attempted ? reasonError : undefined}
          count={{ used: reason.trim().length, max: TEXT_LIMITS.removalReason.max }}
        >
          {(control) => <Textarea {...control} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </FormField>
      )}
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>Keep it</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? "Removing…" : "Remove"}
        </Button>
      </div>
    </form>
  );
}
