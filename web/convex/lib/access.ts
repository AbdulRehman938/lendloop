// Every public Convex function goes through one of these wrappers.
// Rule of thumb for reviewers: raw `query`/`mutation` appear ONLY in tools.listPublic;
// anything n8n touches is `internal*` and is reachable only through a signed httpAction.
import {
  customCtx,
  customMutation,
  customQuery,
} from "convex-helpers/server/customFunctions";
import { ConvexError } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

type Ctx = QueryCtx | MutationCtx;

export async function getViewer(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

async function requireViewer(ctx: Ctx): Promise<Doc<"users">> {
  const viewer = await getViewer(ctx);
  if (!viewer) throw new ConvexError({ code: "UNAUTHENTICATED" });
  return viewer;
}

async function requireAdmin(ctx: Ctx): Promise<Doc<"users">> {
  const viewer = await requireViewer(ctx);
  if (viewer.role !== "admin") throw new ConvexError({ code: "FORBIDDEN" });
  return viewer;
}

/** Signed-in user; `ctx.viewer` is the users row (never trust a userId from args). */
export const userQuery = customQuery(query, customCtx(async (ctx) => ({ viewer: await requireViewer(ctx) })));
export const userMutation = customMutation(mutation, customCtx(async (ctx) => ({ viewer: await requireViewer(ctx) })));

/**
 * Valid Clerk JWT, but the users row may not exist yet (`ctx.viewer` can be null).
 * ONLY for users.ensureUser, which creates that row; everything else uses userMutation.
 */
export const identityMutation = customMutation(
  mutation,
  customCtx(async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError({ code: "UNAUTHENTICATED" });
    return { identity, viewer: await getViewer(ctx) };
  }),
);

/** Admin only. */
export const adminQuery = customQuery(query, customCtx(async (ctx) => ({ viewer: await requireAdmin(ctx) })));
export const adminMutation = customMutation(mutation, customCtx(async (ctx) => ({ viewer: await requireAdmin(ctx) })));

// ---- Ownership / state assertions (use inside handlers) ----

export function assertOwner(viewer: Doc<"users">, ownerId: Doc<"users">["_id"]) {
  if (viewer._id !== ownerId) throw new ConvexError({ code: "FORBIDDEN", message: "Not your listing" });
}

type LoanStatus = Doc<"loans">["status"];

/** The only legal state machine. Anything else is rejected server-side. */
const TRANSITIONS: Record<LoanStatus, readonly LoanStatus[]> = {
  pending: ["approved", "declined", "cancelled"],
  approved: ["returned"],
  declined: [],
  cancelled: [],
  returned: [],
};

export function assertTransition(from: LoanStatus, to: LoanStatus) {
  if (!TRANSITIONS[from].includes(to)) {
    // Shown to users: usually the other party acted first (e.g. cancelled while you approved).
    throw new ConvexError({ code: "INVALID_TRANSITION", message: `This can't be changed: the loan is already ${from}.` });
  }
}

/** Inclusive ISO-date range overlap. */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  return aStart <= bEnd && bStart <= aEnd;
}
