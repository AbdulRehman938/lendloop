import type { ReactNode } from "react";
import { LoanStatusBadges } from "@/components/LoanStatusBadges";
import { formatDateRange } from "@/lib/dates";
import type { LoanStatus } from "@/lib/loanStatus";
import { cn } from "@/lib/utils";

type Props = {
  loan: {
    toolName: string;
    startDate: string;
    endDate: string;
    note?: string;
    status: LoanStatus;
    isOverdue: boolean;
  };
  /** The other party, e.g. "Borrower: Bo". */
  person: string;
  /** Adds a red border and background when overdue. */
  highlightOverdue?: boolean;
  children?: ReactNode; // action buttons
};

export function LoanCard({ loan, person, highlightOverdue = false, children }: Props) {
  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between",
        highlightOverdue && loan.isOverdue && "border-red-300 bg-red-50",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-medium wrap-anywhere">{loan.toolName}</h2>
          <LoanStatusBadges status={loan.status} isOverdue={loan.isOverdue} />
        </div>
        <p className="wrap-anywhere">{person}</p>
        <p className="text-muted-foreground">{formatDateRange(loan.startDate, loan.endDate)}</p>
        {loan.note && <p className="whitespace-pre-line wrap-anywhere text-muted-foreground">“{loan.note}”</p>}
      </div>
      <div className="flex shrink-0 gap-2 empty:hidden">{children}</div>
    </article>
  );
}
