import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { adminQuery, assertOwner, userMutation, userQuery } from "./lib/access";
import { LIST_LIMIT } from "./lib/limits";
import { assertNoOverlap, assertNotOverdue, changeLoanStatus } from "./lib/loans";
import { enqueueEvent } from "./lib/outbox";
import { loanDates, loanNote, todayUTC } from "./lib/validate";

// ---- Mutations ----

/** Access: any signed-in user, except for their own tool. The borrower is always the caller. */
export const request = userMutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, { toolId, startDate, endDate, note }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.status !== "active") {
      throw new ConvexError({ code: "NOT_FOUND", message: "This tool is no longer listed." });
    }
    if (tool.ownerId === ctx.viewer._id) {
      throw new ConvexError({ code: "OWN_TOOL", message: "You can't borrow your own tool." });
    }
    loanDates(startDate, endDate);
    const cleanNote = loanNote(note);
    await assertNoPendingRequest(ctx, toolId, ctx.viewer._id);
    await assertNoOverlap(ctx, toolId, startDate, endDate);

    const loanId = await ctx.db.insert("loans", {
      toolId,
      lenderId: tool.ownerId,
      borrowerId: ctx.viewer._id,
      startDate,
      endDate,
      note: cleanNote,
      status: "pending",
    });
    await enqueueEvent(ctx, { type: "loan.created", loanId, status: "pending" });
    return loanId;
  },
});

/** Access: the borrower only. The state machine limits this to pending requests. */
export const cancel = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    if (loan.borrowerId !== ctx.viewer._id) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Only the borrower can cancel this request." });
    }
    await changeLoanStatus(ctx, loan, "cancelled");
  },
});

/** Access: the lender only. */
export const decide = userMutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approved"), v.literal("declined")) },
  handler: async (ctx, { loanId, decision }) => {
    const loan = await getLoan(ctx, loanId);
    assertOwner(ctx.viewer, loan.lenderId);

    // Only for pending loans; for any other status changeLoanStatus reports the real problem.
    if (decision === "approved" && loan.status === "pending") {
      if (loan.endDate < todayUTC()) {
        throw new ConvexError({ code: "DATES_PASSED", message: "These dates have already passed." });
      }
      await assertNotOverdue(ctx, loan.toolId);
      // Another request may have been approved since this one was made.
      await assertNoOverlap(ctx, loan.toolId, loan.startDate, loan.endDate);
    }
    await changeLoanStatus(ctx, loan, decision);
  },
});

/** Access: the lender only, because they are the one who gets the tool back. */
export const markReturned = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertOwner(ctx.viewer, loan.lenderId);
    await changeLoanStatus(ctx, loan, "returned");
  },
});

// ---- Queries ----

/** Access: signed-in user, only loans where they are the borrower. */
export const myRequests = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.viewer._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(
      loans.map(async (loan) => ({
        ...(await toLoanRow(ctx, loan)),
        lenderName: await displayName(ctx, loan.lenderId),
      })),
    );
  },
});

// Loans needing action come first, so the cap can only ever cut off old history.
const INCOMING_ORDER = ["pending", "approved", "returned", "declined", "cancelled"] as const;

/** Access: signed-in user, only loans where they are the lender. */
export const incoming = userQuery({
  args: {},
  handler: async (ctx) => {
    const byStatus = await Promise.all(
      INCOMING_ORDER.map((status) =>
        ctx.db
          .query("loans")
          .withIndex("by_lender_status", (q) => q.eq("lenderId", ctx.viewer._id).eq("status", status))
          .order("desc")
          .take(LIST_LIMIT),
      ),
    );
    return await Promise.all(
      byStatus
        .flat()
        .slice(0, LIST_LIMIT)
        .map(async (loan) => ({
          ...(await toLoanRow(ctx, loan)),
          borrowerName: await displayName(ctx, loan.borrowerId),
        })),
    );
  },
});

/** Access: admins only. Names of both parties, still no emails. */
export const listAll = adminQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").order("desc").take(LIST_LIMIT);
    return await Promise.all(
      loans.map(async (loan) => ({
        ...(await toLoanRow(ctx, loan)),
        lenderName: await displayName(ctx, loan.lenderId),
        borrowerName: await displayName(ctx, loan.borrowerId),
      })),
    );
  },
});

// ---- Helpers ----

async function getLoan(ctx: QueryCtx, loanId: Id<"loans">) {
  const loan = await ctx.db.get(loanId);
  if (!loan) throw new ConvexError({ code: "NOT_FOUND", message: "Loan not found." });
  return loan;
}

async function assertNoPendingRequest(ctx: QueryCtx, toolId: Id<"tools">, borrowerId: Id<"users">) {
  const existing = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
    .filter((q) => q.eq(q.field("borrowerId"), borrowerId))
    .first();
  if (existing) {
    throw new ConvexError({ code: "ALREADY_REQUESTED", message: "You already have a pending request for this tool." });
  }
}

/** Returns the name only, so a caller can't leak the rest of another user's row. */
async function displayName(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.db.get(userId))?.displayName ?? "Unknown";
}

/** A loan holds IDs, dates, status and note only, so its own fields are safe for both parties. */
async function toLoanRow(ctx: QueryCtx, loan: Doc<"loans">) {
  const tool = await ctx.db.get(loan.toolId);
  return {
    ...loan,
    toolName: tool?.name ?? "Unknown tool",
    isOverdue: loan.status === "approved" && loan.endDate < todayUTC(), // derived, never stored
  };
}
