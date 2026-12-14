import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type LoanEvent = Pick<Doc<"outbox">, "type" | "loanId" | "status">;

/**
 * Records an event in the SAME transaction as the loan change, so neither can exist without the other.
 * IDs only: names and emails are looked up at send time (data minimisation).
 */
export async function enqueueEvent(ctx: MutationCtx, { type, loanId, status }: LoanEvent) {
  await ctx.db.insert("outbox", {
    eventId: crypto.randomUUID(), // n8n uses this to ignore duplicate deliveries
    type,
    loanId,
    status,
    state: "pending",
    attempts: 0,
  });
  // TODO(Phase 4): ctx.scheduler.runAfter(0, internal.<delivery action>, ...) to send it to n8n.
}
