import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type LoanEvent = Pick<Doc<"outbox">, "type" | "loanId" | "status">;

/**
 * Records an event in the SAME transaction as the loan change, so neither can exist without the other.
 * IDs only: names and emails are looked up at send time (data minimisation).
 */
export async function enqueueEvent(ctx: MutationCtx, { type, loanId, status }: LoanEvent) {
  const outboxId = await ctx.db.insert("outbox", {
    eventId: crypto.randomUUID(), // n8n uses this to ignore duplicate deliveries
    type,
    loanId,
    status,
    state: "pending",
    attempts: 0,
  });
  // Scheduled only if this transaction commits, so n8n never hears about a change that was rolled back.
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId });
}
