// Endpoints n8n calls. Served at https://<deployment>.convex.site/...
import { httpRouter } from "convex/server";
import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifySignature } from "./lib/hmac";

const http = httpRouter();

/** Wraps a handler: reads the RAW body, verifies HMAC + timestamp, then parses JSON. */
function signed(handler: (ctx: ActionCtx, body: any) => Promise<Response>) {
  return httpAction(async (ctx, req) => {
    const raw = await req.text(); // verify the raw bytes, before JSON.parse
    const ok = await verifySignature(
      process.env.N8N_TO_CONVEX_SECRET!,
      req.headers.get("X-LendLoop-Signature"),
      raw,
    );
    if (!ok) return new Response("invalid signature", { status: 401 });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return new Response("bad json", { status: 400 });
    }
    return handler(ctx, body);
  });
}

// TODO(reminders phase): uncomment both routes once convex/reminders.ts exists.
// They are off because internal.reminders.* is missing and would break `npx convex dev`.
//
// // 1) n8n daily schedule asks: which loans are overdue and not yet reminded today?
// http.route({
//   path: "/n8n/overdue",
//   method: "POST",
//   handler: signed(async (ctx, { today }) => {
//     // Returns ONLY: loanId, borrower first name + email, tool name, endDate, daysOverdue.
//     const rows = await ctx.runQuery(internal.reminders.overdueToRemind, { today });
//     return Response.json({ items: rows });
//   }),
// });
//
// // 2) n8n writes back the reminder result. Safe to retry: same key -> update, never a 2nd row.
// http.route({
//   path: "/n8n/reminder-status",
//   method: "POST",
//   handler: signed(async (ctx, b) => {
//     // Validate shape here (or with zod) before calling the internal mutation.
//     const result = await ctx.runMutation(internal.reminders.recordStatus, {
//       loanId: b.loanId,
//       reminderDate: b.reminderDate,
//       status: b.status,
//       n8nExecutionId: b.executionId,
//     });
//     return Response.json(result); // { created: boolean } -> visible in n8n for debugging
//   }),
// });

export default http;

/* ---- convex/reminders.ts (sketch) ----------------------------------------------

export const recordStatus = internalMutation({
  args: {
    loanId: v.id("loans"),
    reminderDate: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    n8nExecutionId: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const idempotencyKey = `${a.loanId}:${a.reminderDate}`;
    // Convex mutations are serializable transactions, so this read-then-write
    // cannot race into two rows even if n8n retries concurrently.
    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();

    if (existing) {
      // "sent" is terminal: a late "failed" retry must not downgrade it.
      if (existing.status !== "sent") {
        await ctx.db.patch(existing._id, {
          status: a.status, attempts: existing.attempts + 1,
          n8nExecutionId: a.n8nExecutionId, updatedAt: Date.now(),
        });
      }
    } else {
      await ctx.db.insert("reminders", {
        idempotencyKey, loanId: a.loanId, reminderDate: a.reminderDate,
        status: a.status, attempts: 1, n8nExecutionId: a.n8nExecutionId, updatedAt: Date.now(),
      });
    }
    await ctx.db.patch(a.loanId, { lastReminderDate: a.reminderDate, lastReminderStatus: a.status });
    return { created: !existing };
  },
});
-------------------------------------------------------------------------------- */
