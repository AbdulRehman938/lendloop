// Overdue reminders. Internal only: n8n reaches these through the signed routes in http.ts.
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { LIST_LIMIT } from "./lib/limits";
import { firstName } from "./lib/names";
import { daysBetween } from "./lib/validate";

/**
 * Access: n8n only. Overdue loans whose reminder for `today` has not been sent yet.
 * Returns just what the email needs; this is the one place a borrower's email leaves Convex.
 */
export const overdueToRemind = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", today))
      // Skip only successes, so a failed reminder can be retried the same day.
      // Filter before .take() so loans already handled today don't use up the cap.
      .filter((q) => q.not(q.and(q.eq(q.field("lastReminderDate"), today), q.eq(q.field("lastReminderStatus"), "sent"))))
      .take(LIST_LIMIT);

    const rows = await Promise.all(
      loans.map(async (loan) => {
        const borrower = await ctx.db.get(loan.borrowerId);
        const tool = await ctx.db.get(loan.toolId);
        if (!borrower || !tool) return null;
        return {
          loanId: loan._id,
          firstName: firstName(borrower.displayName),
          email: borrower.email,
          toolName: tool.name,
          endDate: loan.endDate,
          daysOverdue: daysBetween(loan.endDate, today),
        };
      }),
    );
    return rows.filter((row) => row !== null);
  },
});

/**
 * Access: n8n only. Saves a reminder result; safe to retry because there is one row per loan per day.
 * Returns null if the loan doesn't exist.
 */
export const recordStatus = internalMutation({
  args: {
    loanId: v.string(), // untrusted text from outside; normalizeId turns it into a real ID or null
    reminderDate: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    n8nExecutionId: v.optional(v.string()),
  },
  handler: async (ctx, { loanId: rawLoanId, reminderDate, status, n8nExecutionId }) => {
    const loanId = ctx.db.normalizeId("loans", rawLoanId);
    const loan = loanId && (await ctx.db.get(loanId));
    if (!loan) return null;

    // Mutations are serializable, so concurrent n8n retries cannot both insert.
    const idempotencyKey = `${loan._id}:${reminderDate}`;
    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();

    // "sent" is final: the email went out, so a late "failed" retry changes nothing.
    if (existing?.status === "sent") return { created: false };

    const result = { status, n8nExecutionId, updatedAt: Date.now() };
    if (existing) {
      await ctx.db.patch(existing._id, { ...result, attempts: existing.attempts + 1 });
    } else {
      await ctx.db.insert("reminders", { idempotencyKey, loanId: loan._id, reminderDate, attempts: 1, ...result });
    }

    // Keep the loan's summary on the newest day, even if an older day's result arrives late.
    if (!loan.lastReminderDate || reminderDate >= loan.lastReminderDate) {
      await ctx.db.patch(loan._id, { lastReminderDate: reminderDate, lastReminderStatus: status });
    }
    return { created: !existing };
  },
});
