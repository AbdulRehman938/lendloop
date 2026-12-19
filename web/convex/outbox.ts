// Delivers outbox events to n8n: signed, retried with backoff, at least once.
// n8n may see the same event twice (e.g. we time out after it succeeded), so it must dedupe on eventId.
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { adminMutation, adminQuery } from "./lib/access";
import { signatureHeader } from "./lib/hmac";
import { LIST_LIMIT } from "./lib/limits";
import { firstName } from "./lib/names";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const TIMEOUT_MS = 10 * SECOND;
const RETRY_DELAYS_MS = [30 * SECOND, 2 * MINUTE, 10 * MINUTE, 60 * MINUTE];
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const STUCK_AFTER_MS = 5 * MINUTE;
const MAX_ERROR_LENGTH = 200;

/** Everything n8n receives. Adding a field here is a privacy decision. */
export type EventPayload = {
  eventId: string;
  type: Doc<"outbox">["type"];
  occurredAt: string;
  loan: { id: Id<"loans">; status: Doc<"loans">["status"]; startDate: string; endDate: string };
  tool: { name: string };
  recipient: { firstName: string; email: string };
};

// ---- Delivery (internal only) ----

/** Access: scheduler only. Sends one event to n8n and records the result. */
export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }): Promise<void> => {
    const url = process.env.N8N_NOTIFY_WEBHOOK_URL;
    const secret = process.env.CONVEX_TO_N8N_SECRET;
    if (!url || !secret) {
      // The app must work without n8n. The row stays pending and the cron tries again later.
      console.warn("Notification not sent: N8N_NOTIFY_WEBHOOK_URL or CONVEX_TO_N8N_SECRET is not set");
      return;
    }

    let error: string | null;
    try {
      const payload: EventPayload | null = await ctx.runQuery(internal.outbox.buildPayload, { outboxId });
      if (!payload) return; // already delivered or given up on
      error = await post(url, secret, payload);
    } catch {
      error = "Could not build or sign the event";
    }

    if (error === null) await ctx.runMutation(internal.outbox.markSent, { outboxId });
    else await ctx.runMutation(internal.outbox.recordFailure, { outboxId, error });
  },
});

/**
 * Returns null only when n8n accepted the event, otherwise a short error that is safe to store.
 * Raw errors and response bodies are left out: they can contain the webhook URL or personal data.
 */
async function post(url: string, secret: string, payload: EventPayload): Promise<string | null> {
  const rawBody = JSON.stringify(payload); // sign and send the same bytes
  const signature = await signatureHeader(secret, rawBody);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-LendLoop-Signature": signature,
        "X-LendLoop-Event-Id": payload.eventId,
        // Skips ngrok's browser warning page, which would otherwise answer instead of n8n.
        "ngrok-skip-browser-warning": "1",
      },
      body: rawBody,
      signal: controller.signal,
    });
    if (!response.ok) return `n8n answered HTTP ${response.status}`;
    return (await isAccepted(response)) ? null : "unexpected response from n8n";
  } catch {
    return controller.signal.aborted ? `No answer within ${TIMEOUT_MS / SECOND} seconds` : "Could not reach n8n";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * True only for n8n's Accept reply, {"ok": true}. A tunnel's warning or error page can also answer 200,
 * and counting that as delivered would lose the event.
 */
async function isAccepted(response: Response): Promise<boolean> {
  try {
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null && "ok" in body && body.ok === true;
  } catch {
    return false; // not JSON, e.g. an HTML page
  }
}

/** Access: `deliver` only. Looks up names and email at send time; returns null if nothing is left to send. */
export const buildPayload = internalQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }): Promise<EventPayload | null> => {
    const event = await ctx.db.get(outboxId);
    if (!event || event.state !== "pending") return null;

    const loan = await ctx.db.get(event.loanId);
    if (!loan) throw new Error("Loan not found");
    const tool = await ctx.db.get(loan.toolId);
    const recipient = await ctx.db.get(recipientId(event, loan));
    if (!tool || !recipient) throw new Error("Tool or recipient not found");

    return {
      eventId: event.eventId,
      type: event.type,
      occurredAt: new Date(event._creationTime).toISOString(),
      // The status when the event happened; the loan may have moved on since.
      loan: { id: loan._id, status: event.status, startDate: loan.startDate, endDate: loan.endDate },
      tool: { name: tool.name },
      recipient: { firstName: firstName(recipient.displayName), email: recipient.email },
    };
  },
});

/** Tell the person who didn't act: the lender about new or cancelled requests, otherwise the borrower. */
function recipientId(event: Doc<"outbox">, loan: Doc<"loans">): Id<"users"> {
  const borrowerActed = event.type === "loan.created" || event.status === "cancelled";
  return borrowerActed ? loan.lenderId : loan.borrowerId;
}

/** Access: `deliver` only. */
export const markSent = internalMutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    await ctx.db.patch(outboxId, { state: "sent", lastError: undefined, nextAttemptAt: undefined });
  },
});

/** Access: `deliver` only. Schedules the next retry, or gives up after MAX_ATTEMPTS. */
export const recordFailure = internalMutation({
  args: { outboxId: v.id("outbox"), error: v.string() },
  handler: async (ctx, { outboxId, error }) => {
    const event = await ctx.db.get(outboxId);
    if (!event || event.state !== "pending") return; // e.g. an overlapping delivery succeeded

    const attempts = event.attempts + 1;
    const lastError = error.slice(0, MAX_ERROR_LENGTH);
    if (attempts >= MAX_ATTEMPTS) {
      await ctx.db.patch(outboxId, { state: "failed", attempts, lastError, nextAttemptAt: undefined });
      return;
    }
    await ctx.db.patch(outboxId, { attempts, lastError });
    await scheduleDelivery(ctx, outboxId, RETRY_DELAYS_MS[attempts - 1]);
  },
});

/** Access: cron only (crons.ts). Picks up events whose delivery was lost, e.g. because an action crashed. */
export const requeueStuck = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - STUCK_AFTER_MS;
    const stuck = await ctx.db
      .query("outbox")
      .withIndex("by_state", (q) => q.eq("state", "pending").lt("_creationTime", cutoff))
      // Leave rows that are still waiting for their backoff.
      .filter((q) => q.or(q.eq(q.field("nextAttemptAt"), undefined), q.lt(q.field("nextAttemptAt"), cutoff)))
      .take(LIST_LIMIT);
    for (const event of stuck) await scheduleDelivery(ctx, event._id, 0);
  },
});

async function scheduleDelivery(ctx: MutationCtx, outboxId: Id<"outbox">, delayMs: number) {
  await ctx.db.patch(outboxId, { nextAttemptAt: Date.now() + delayMs });
  await ctx.scheduler.runAfter(delayMs, internal.outbox.deliver, { outboxId });
}

// ---- Admin ----

/** Access: admins only. Counts only; each stops at LIST_LIMIT. */
export const stats = adminQuery({
  args: {},
  handler: async (ctx) => ({
    pending: await countState(ctx, "pending"),
    sent: await countState(ctx, "sent"),
    failed: await countState(ctx, "failed"),
  }),
});

/** Access: admins only. Gives failed events a fresh set of attempts. */
export const retryFailed = adminMutation({
  args: {},
  handler: async (ctx) => {
    const failed = await byState(ctx, "failed").take(LIST_LIMIT);
    if (failed.length === 0) {
      throw new ConvexError({ code: "NOTHING_TO_RETRY", message: "There are no failed notifications to retry." });
    }
    for (const event of failed) {
      await ctx.db.patch(event._id, { state: "pending", attempts: 0, lastError: undefined });
      await scheduleDelivery(ctx, event._id, 0);
    }
  },
});

function byState(ctx: QueryCtx, state: Doc<"outbox">["state"]) {
  return ctx.db.query("outbox").withIndex("by_state", (q) => q.eq("state", state));
}

async function countState(ctx: QueryCtx, state: Doc<"outbox">["state"]) {
  return (await byState(ctx, state).take(LIST_LIMIT)).length;
}
