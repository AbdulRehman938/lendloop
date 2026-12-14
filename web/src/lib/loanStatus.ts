import type { Doc } from "../../convex/_generated/dataModel";

export type LoanStatus = Doc<"loans">["status"];

// Keys come from the Convex schema, so the build fails if a status is added and not handled here.
export const LOAN_STATUS: Record<LoanStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-amber-100 text-amber-900" },
  approved: { label: "Approved", className: "bg-blue-100 text-blue-900" },
  returned: { label: "Returned", className: "bg-green-100 text-green-900" },
  declined: { label: "Declined", className: "bg-zinc-200 text-zinc-800" },
  cancelled: { label: "Cancelled", className: "bg-zinc-200 text-zinc-800" },
};
