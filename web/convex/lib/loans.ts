// Loan rules shared by loans.ts and tools.ts.
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { assertTransition, rangesOverlap } from "./access";
import { enqueueEvent } from "./outbox";
import { todayUTC } from "./validate";

/**
 * The only place a loan's status is changed: checks the state machine, stamps the time, queues the event.
 * Callers must check WHO may make the change first.
 */
export async function changeLoanStatus(ctx: MutationCtx, loan: Doc<"loans">, status: Doc<"loans">["status"]) {
  assertTransition(loan.status, status);
  const now = Date.now();
  await ctx.db.patch(loan._id, status === "returned" ? { status, returnedAt: now } : { status, decidedAt: now });
  await enqueueEvent(ctx, { type: "loan.status_changed", loanId: loan._id, status });
}

/** All approved (not yet returned) loans of a tool. Uncapped: missing one would allow a double booking. */
export async function approvedLoans(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
}

/** A date-overlap check alone would miss this: the tool is still out although its booking has ended. */
export async function assertNotOverdue(ctx: QueryCtx, toolId: Id<"tools">) {
  const today = todayUTC();
  const booked = await approvedLoans(ctx, toolId);
  if (booked.some((loan) => loan.endDate < today)) {
    throw new ConvexError({
      code: "TOOL_OVERDUE",
      message: "This tool hasn't come back from its last loan yet. Mark that loan returned before approving a new one.",
    });
  }
}

/** Mutations are serializable, so two simultaneous approvals cannot both pass this check. */
export async function assertNoOverlap(ctx: QueryCtx, toolId: Id<"tools">, startDate: string, endDate: string) {
  const booked = await approvedLoans(ctx, toolId);
  if (booked.some((loan) => rangesOverlap(startDate, endDate, loan.startDate, loan.endDate))) {
    throw new ConvexError({ code: "DATES_UNAVAILABLE", message: "This tool is already booked for some of those dates." });
  }
}
