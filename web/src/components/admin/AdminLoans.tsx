"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { FormField } from "@/components/FormField";
import { ListSkeleton } from "@/components/ListSkeleton";
import { LoanStatusBadges } from "@/components/LoanStatusBadges";
import { OptionSelect } from "@/components/OptionSelect";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateRange } from "@/lib/dates";
import { LOAN_STATUS, type LoanStatus } from "@/lib/loanStatus";
import { api } from "../../../convex/_generated/api";

type Filter = "all" | "overdue" | LoanStatus;

const FILTER_LABELS: Record<Filter, string> = {
  all: "All statuses",
  pending: LOAN_STATUS.pending.label,
  approved: LOAN_STATUS.approved.label,
  overdue: "Overdue",
  returned: LOAN_STATUS.returned.label,
  declined: LOAN_STATUS.declined.label,
  cancelled: LOAN_STATUS.cancelled.label,
};

/** Rendered by AdminPanel for admins only. */
export function AdminLoans() {
  const loans = useQuery(api.loans.listAll, {});
  const [filter, setFilter] = useState<Filter>("all");

  if (!loans) return <ListSkeleton />;
  if (loans.length === 0) {
    return <EmptyState title="No loans yet" hint="Loans appear here when someone asks to borrow a tool." />;
  }

  // Filters the newest loans the server returned; filter on the server once listAll is paginated.
  const visible = loans.filter((loan) => {
    if (filter === "all") return true;
    return filter === "overdue" ? loan.isOverdue : loan.status === filter;
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="w-48">
        <FormField id="loan-status-filter" label="Status">
          {(control) => (
            <OptionSelect control={control} options={FILTER_LABELS} value={filter} onChange={setFilter} />
          )}
        </FormField>
      </div>
      {visible.length === 0 ? (
        <EmptyState title="No loans with this status" hint="Choose another status to see more." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tool</TableHead>
              <TableHead>Lender</TableHead>
              <TableHead>Borrower</TableHead>
              <TableHead>Dates</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Reminder</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((loan) => (
              <TableRow key={loan._id}>
                <TableCell className="min-w-36 font-medium whitespace-normal wrap-anywhere">{loan.toolName}</TableCell>
                <TableCell>{loan.lenderName}</TableCell>
                <TableCell>{loan.borrowerName}</TableCell>
                <TableCell>{formatDateRange(loan.startDate, loan.endDate)}</TableCell>
                <TableCell>
                  <LoanStatusBadges status={loan.status} isOverdue={loan.isOverdue} />
                </TableCell>
                <TableCell>
                  <ReminderCell status={loan.lastReminderStatus} date={loan.lastReminderDate} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

/** The latest overdue reminder n8n reported for the loan, e.g. "sent 2026-12-15". */
function ReminderCell({ status, date }: { status?: "sent" | "failed"; date?: string }) {
  if (!status || !date) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={status === "failed" ? "text-destructive" : undefined}>
      {status} {date}
    </span>
  );
}
