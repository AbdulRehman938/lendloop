"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { ActionButton } from "@/components/ActionButton";
import { LoanCard } from "@/components/activity/LoanCard";
import { EmptyState } from "@/components/EmptyState";
import { ToolFormDialog } from "@/components/ToolFormDialog";
import { Button } from "@/components/ui/button";
import { usePendingAction } from "@/hooks/usePendingAction";
import { api } from "../../../convex/_generated/api";

type IncomingLoan = FunctionReturnType<typeof api.loans.incoming>[number];

/** The server already sorts pending requests first, then approved loans. */
export function IncomingList({ loans }: { loans: IncomingLoan[] }) {
  if (loans.length === 0) {
    return (
      <EmptyState
        title="No requests yet"
        hint="When a neighbor asks to borrow one of your tools, it shows up here. Listing more tools helps."
        action={<ToolFormDialog />}
      />
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {loans.map((loan) => (
        <li key={loan._id}>
          <LoanCard loan={loan} person={`Borrower: ${loan.borrowerName}`} highlightOverdue>
            {loan.status === "pending" && <DecideButtons loan={loan} />}
            {loan.status === "approved" && <MarkReturnedButton loan={loan} />}
          </LoanCard>
        </li>
      ))}
    </ul>
  );
}

/** One shared pending state, so Approve and Decline can't both be sent. */
function DecideButtons({ loan }: { loan: IncomingLoan }) {
  const decide = useMutation(api.loans.decide);
  const { pending, run } = usePendingAction();
  const [decision, setDecision] = useState<"approved" | "declined">();

  function submit(next: "approved" | "declined") {
    void run(() => {
      setDecision(next); // inside run(), so a blocked second click can't change the label
      return decide({ loanId: loan._id, decision: next });
    }, `Request ${next}`);
  }
  const request = `request from ${loan.borrowerName} for ${loan.toolName}`;

  return (
    <>
      <Button disabled={pending} onClick={() => submit("approved")} aria-label={`Approve ${request}`}>
        {pending && decision === "approved" ? "Approving…" : "Approve"}
      </Button>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => submit("declined")}
        aria-label={`Decline ${request}`}
      >
        {pending && decision === "declined" ? "Declining…" : "Decline"}
      </Button>
    </>
  );
}

function MarkReturnedButton({ loan }: { loan: IncomingLoan }) {
  const markReturned = useMutation(api.loans.markReturned);
  return (
    <ActionButton
      aria-label={`Mark ${loan.toolName} returned by ${loan.borrowerName}`}
      action={() => markReturned({ loanId: loan._id })}
      successMessage="Marked as returned"
      pendingLabel="Saving…"
    >
      Mark returned
    </ActionButton>
  );
}
