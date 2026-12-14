import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { assertOwner, userMutation, userQuery } from "./lib/access";
import { LIST_LIMIT } from "./lib/limits";
import { approvedLoans, changeLoanStatus } from "./lib/loans";
import { removalReason, toolDescription, toolName } from "./lib/validate";
import { category, condition } from "./schema";

const toolFields = { name: v.string(), category, condition, description: v.string() };

/** Text is trimmed and length-checked; category and condition are already checked by `toolFields`. */
function cleanFields(args: Pick<Doc<"tools">, "name" | "category" | "condition" | "description">) {
  return {
    name: toolName(args.name),
    category: args.category,
    condition: args.condition,
    description: toolDescription(args.description),
  };
}

async function getActiveTool(ctx: QueryCtx, toolId: Id<"tools">) {
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.status !== "active") {
    throw new ConvexError({ code: "NOT_FOUND", message: "This tool is no longer listed." });
  }
  return tool;
}

/** Access: anyone, signed out included. The app's only raw query, so it returns name and category only. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status_category", (q) => q.eq("status", "active"))
      .take(LIST_LIMIT);
    return tools.map(({ _id, name, category }) => ({ _id, name, category }));
  },
});

/** Access: any signed-in user. Owners appear by display name only, never email. */
export const list = userQuery({
  args: { category: v.optional(category) },
  handler: async (ctx, args) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status_category", (q) => {
        const active = q.eq("status", "active");
        return args.category ? active.eq("category", args.category) : active;
      })
      .take(LIST_LIMIT);

    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get(tool.ownerId);
        return {
          ...tool,
          owner: { displayName: owner?.displayName ?? "Unknown", trustedLender: owner?.trustedLender ?? false },
          isMine: tool.ownerId === ctx.viewer._id,
        };
      }),
    );
  },
});

/** Access: signed-in user, own tools only (removed ones included). */
export const mine = userQuery({
  args: {},
  handler: async (ctx) =>
    await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.viewer._id))
      .order("desc")
      .take(LIST_LIMIT),
});

/** Access: any signed-in user. The owner is always the caller. */
export const create = userMutation({
  args: toolFields,
  handler: async (ctx, args) =>
    await ctx.db.insert("tools", { ...cleanFields(args), ownerId: ctx.viewer._id, status: "active" }),
});

/** Access: the tool's owner only (admins can remove a listing, not rewrite it). */
export const update = userMutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...fields }) => {
    const tool = await getActiveTool(ctx, toolId);
    assertOwner(ctx.viewer, tool.ownerId);
    await ctx.db.patch(toolId, cleanFields(fields));
  },
});

/** Access: the owner (if the tool isn't on loan), or any admin (reason required). */
export const remove = userMutation({
  args: { toolId: v.id("tools"), reason: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const tool = await getActiveTool(ctx, args.toolId);
    const isOwner = tool.ownerId === ctx.viewer._id;
    if (ctx.viewer.role !== "admin") assertOwner(ctx.viewer, tool.ownerId);

    if (isOwner && (await approvedLoans(ctx, tool._id)).length > 0) {
      throw new ConvexError({ code: "TOOL_ON_LOAN", message: "This tool has an approved loan. Mark it returned first." });
    }

    // Optional for owners; an admin's empty reason fails validation here.
    const reason = isOwner && !args.reason?.trim() ? undefined : removalReason(args.reason ?? "");
    await ctx.db.patch(tool._id, {
      status: "removed",
      removedBy: ctx.viewer._id,
      removedAt: Date.now(),
      removalReason: reason,
    });
    await declinePendingRequests(ctx, tool._id);
  },
});

/** Not capped: every pending request must be closed, or it would be stuck on a removed tool. */
async function declinePendingRequests(ctx: MutationCtx, toolId: Id<"tools">) {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
    .collect();
  for (const loan of pending) await changeLoanStatus(ctx, loan, "declined");
}
