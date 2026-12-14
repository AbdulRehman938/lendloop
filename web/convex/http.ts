// Endpoints n8n calls. Served at https://<deployment>.convex.site/...
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { verifySignature } from "./lib/hmac";
import { isIsoDate } from "./lib/validate";

const http = httpRouter();

const badRequest = (error: string) => Response.json({ error }, { status: 400 });

/**
 * Wraps a handler: reads the RAW body, verifies HMAC + timestamp, then parses JSON.
 * The body stays `unknown`: a valid signature proves who sent it, not that its shape is right.
 */
function signed(handler: (ctx: ActionCtx, body: unknown) => Promise<Response>) {
  return httpAction(async (ctx, req) => {
    const secret = process.env.N8N_TO_CONVEX_SECRET;
    if (!secret) {
      // Fail closed: never verify against an empty key, which anyone could sign with.
      console.error("N8N_TO_CONVEX_SECRET is not set");
      return Response.json({ error: "server not configured" }, { status: 500 });
    }
    const raw = await req.text(); // verify the raw bytes, before JSON.parse
    if (!(await verifySignature(secret, req.headers.get("X-LendLoop-Signature"), raw))) {
      return Response.json({ error: "invalid signature" }, { status: 401 });
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return badRequest("body must be JSON");
    }
    return handler(ctx, body);
  });
}

// ---- Body checks ----

function isObject(body: unknown): body is Record<string, unknown> {
  return typeof body === "object" && body !== null;
}

function isOverdueBody(body: unknown): body is { today: string } {
  return isObject(body) && isIsoDate(body.today);
}

type ReminderStatusBody = {
  loanId: string;
  reminderDate: string;
  status: "sent" | "failed";
  executionId?: string;
};

function isReminderStatusBody(body: unknown): body is ReminderStatusBody {
  return (
    isObject(body) &&
    typeof body.loanId === "string" &&
    isIsoDate(body.reminderDate) &&
    (body.status === "sent" || body.status === "failed") &&
    (body.executionId === undefined || typeof body.executionId === "string")
  );
}

// ---- Routes ----

// 1) n8n daily schedule asks: which loans are overdue and not yet reminded today?
http.route({
  path: "/n8n/overdue",
  method: "POST",
  handler: signed(async (ctx, body) => {
    if (!isOverdueBody(body)) return badRequest("expected { today: YYYY-MM-DD }");
    const items = await ctx.runQuery(internal.reminders.overdueToRemind, { today: body.today });
    return Response.json({ items });
  }),
});

// 2) n8n writes back the reminder result. Safe to retry: same key -> update, never a 2nd row.
http.route({
  path: "/n8n/reminder-status",
  method: "POST",
  handler: signed(async (ctx, body) => {
    if (!isReminderStatusBody(body)) {
      return badRequest("expected { loanId, reminderDate: YYYY-MM-DD, status: sent | failed, executionId? }");
    }
    const { loanId, reminderDate, status, executionId } = body;
    const result = await ctx.runMutation(internal.reminders.recordStatus, {
      loanId,
      reminderDate,
      status,
      n8nExecutionId: executionId,
    });
    if (!result) return badRequest("unknown loanId");
    return Response.json(result); // { created: boolean } -> visible in n8n for debugging
  }),
});

export default http;
