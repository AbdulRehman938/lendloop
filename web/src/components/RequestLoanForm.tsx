"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { usePendingAction } from "@/hooks/usePendingAction";
import { validationError } from "@/lib/errors";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { MAX_LOAN_DAYS, TEXT_LIMITS } from "../../convex/lib/limits";
import { loanDates, loanNote, todayUTC } from "../../convex/lib/validate";

export function RequestLoanForm({ toolId, onDone }: { toolId: Id<"tools">; onDone: () => void }) {
  const requestLoan = useMutation(api.loans.request);
  const { pending, run } = usePendingAction();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [note, setNote] = useState("");
  const [attempted, setAttempted] = useState(false); // errors appear after the first submit, then update live

  const today = todayUTC(); // same clock as the server
  const dateError = validationError(() => loanDates(startDate, endDate));
  const noteError = validationError(() => loanNote(note));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (dateError || noteError) return;

    // Can still fail on the server, e.g. if the dates were booked a moment ago.
    if (await run(() => requestLoan({ toolId, startDate, endDate, note }), "Request sent to the owner")) onDone();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-w-0 flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="loan-start" label="Start date">
          {(control) => (
            <Input
              {...control}
              type="date"
              min={today}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          )}
        </FormField>
        <FormField
          id="loan-end"
          label="End date"
          error={attempted ? dateError : undefined}
          hint={`Maximum ${MAX_LOAN_DAYS} days`}
        >
          {(control) => (
            <Input
              {...control}
              type="date"
              min={startDate || today}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          )}
        </FormField>
      </div>

      <FormField
        id="loan-note"
        label="Note to the owner (optional)"
        error={attempted ? noteError : undefined}
        count={{ used: note.trim().length, max: TEXT_LIMITS.note.max }}
      >
        {(control) => <Textarea {...control} value={note} onChange={(e) => setNote(e.target.value)} />}
      </FormField>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Sending…" : "Send request"}
      </Button>
    </form>
  );
}
