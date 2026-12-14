import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { identityMutation, userQuery } from "./lib/access";

/** What a user may see about THEMSELVES. Contains their email, so never use it for other users. */
function toOwnProfile(user: Doc<"users">) {
  const { _id, displayName, email, role, trustedLender } = user;
  return { _id, displayName, email, role, trustedLender };
}

/**
 * Creates the caller's row on first sign-in and keeps name/email in step with Clerk.
 * Takes no args: everything comes from the verified JWT, so a client cannot
 * choose whose row is written or give itself a role.
 */
export const ensureUser = identityMutation({
  args: {},
  handler: async (ctx) => {
    const { tokenIdentifier, name, givenName, email, emailVerified } = ctx.identity;

    // Notifications and promoteToAdmin rely on this address, so it must belong to the caller.
    if (!email) {
      // Setup problem, not user error: the Clerk session token must carry an "email" claim.
      throw new ConvexError({ code: "EMAIL_CLAIM_MISSING", message: "Clerk token has no email claim" });
    }
    if (emailVerified === false) {
      throw new ConvexError({ code: "EMAIL_UNVERIFIED", message: "Please verify your email address" });
    }
    const profile = {
      // Other users see this name, so never fall back to the email address.
      displayName: name?.trim() || givenName?.trim() || "Neighbor",
      email: email.toLowerCase(),
    };

    const existing = ctx.viewer;
    if (!existing) {
      const newUser = { tokenIdentifier, ...profile, role: "user" as const, trustedLender: false };
      const id = await ctx.db.insert("users", newUser);
      return toOwnProfile((await ctx.db.get(id))!);
    }

    // Only name/email are synced; role and trustedLender are never touched here.
    if (existing.displayName !== profile.displayName || existing.email !== profile.email) {
      await ctx.db.patch(existing._id, profile);
    }
    return toOwnProfile({ ...existing, ...profile });
  },
});

export const me = userQuery({
  args: {},
  handler: async (ctx) => toOwnProfile(ctx.viewer),
});

/**
 * CLI only: npx convex run users:promoteToAdmin '{"email":"you@example.com"}'
 * Internal, so no client can reach it; running it requires access to the Convex deployment.
 */
export const promoteToAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    // A table scan is fine for a rare manual command. unique() refuses to guess between duplicates.
    const user = await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("email"), email))
      .unique();
    if (!user) throw new ConvexError({ code: "NOT_FOUND", message: "No user with that email has signed in" });
    await ctx.db.patch(user._id, { role: "admin" });
    return { userId: user._id, role: "admin" as const };
  },
});
