import { TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LOAN_STATUS, type LoanStatus } from "@/lib/loanStatus";

/** The stored status, plus "Overdue" when the server derived it. Always text, never colour alone. */
export function LoanStatusBadges({ status, isOverdue }: { status: LoanStatus; isOverdue: boolean }) {
  const { label, className } = LOAN_STATUS[status];
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <Badge className={className}>{label}</Badge>
      {isOverdue && (
        <Badge className="bg-red-100 text-red-900">
          <TriangleAlertIcon aria-hidden />
          Overdue
        </Badge>
      )}
    </span>
  );
}
