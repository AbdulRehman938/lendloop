"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { LoanCard } from "@/components/activity/LoanCard";
import { EmptyState } from "@/components/EmptyState";
import { buttonVariants } from "@/components/ui/button";
import { api } from "../../../convex/_generated/api";

export function MyRequests({ loans }: { loans: FunctionReturnType<typeof api.loans.myRequests> }) {
  const cancel = useMutation(api.loans.cancel);

  if (loans.length === 0) {
    return (
      <EmptyState
        title="You haven’t asked to borrow anything"
        hint="Find a tool and pick your dates."
        action={
          <Link href="/app" className={buttonVariants({ size: "lg" })}>
            Browse tools
          </Link>
        }
      />
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {loans.map((loan) => (
        <li key={loan._id}>
          <LoanCard loan={loan} person={`Owner: ${loan.lenderName}`}>
            {loan.status === "pending" && (
              <ActionButton
                variant="outline"
                aria-label={`Cancel request for ${loan.toolName}`}
                action={() => cancel({ loanId: loan._id })}
                successMessage="Request cancelled"
                pendingLabel="Cancelling…"
              >
                Cancel
              </ActionButton>
            )}
          </LoanCard>
        </li>
      ))}
    </ul>
  );
}
