// Demo data for reviewers. Internal only: needs command-line access to the deployment, no client can call it.
//   npm run seed        npm run seed:clear
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { todayUTC } from "./lib/validate";

// Clerk tokens always start with the issuer URL, so nobody can sign in as these users.
const SEED_USERS = [
  { tokenIdentifier: "seed|alice", displayName: "Alice Demo", email: "alice@example.test", trustedLender: false },
  { tokenIdentifier: "seed|bob", displayName: "Bob Demo", email: "bob@example.test", trustedLender: false },
  { tokenIdentifier: "seed|carol", displayName: "Carol Demo", email: "carol@example.test", trustedLender: true },
];

type NewTool = Pick<Doc<"tools">, "name" | "category" | "condition" | "description">;
type NewLoan = Pick<Doc<"loans">, "startDate" | "endDate" | "status" | "note" | "decidedAt" | "returnedAt">;

/** The ISO day this many days from today (negative = past). */
function day(offset: number): string {
  const date = new Date(todayUTC());
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** A timestamp on that day, for decidedAt and returnedAt. */
const at = (offset: number) => Date.parse(day(offset));

/**
 * Writes rows directly and skips the checks in tools.create and loans.request on purpose: those reject
 * past dates, which the overdue and returned loans need. It also skips enqueueEvent, so no loan event
 * is ever sent to these made-up users.
 */
export const run = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (await findUser(ctx, "seed|alice")) return { skipped: true };

    const [alice, bob, carol] = await Promise.all(
      SEED_USERS.map((user) =>
        ctx.db.insert("users", { ...user, role: "user", trustedAt: user.trustedLender ? Date.now() : undefined }),
      ),
    );
    const addTool = (ownerId: Id<"users">, tool: NewTool) =>
      ctx.db.insert("tools", { ...tool, ownerId, status: "active" });
    const addLoan = (toolId: Id<"tools">, lenderId: Id<"users">, borrowerId: Id<"users">, loan: NewLoan) =>
      ctx.db.insert("loans", { toolId, lenderId, borrowerId, ...loan });

    const drill = await addTool(alice, {
      name: "Cordless drill",
      category: "power_tools",
      condition: "good",
      description: "18V, with two batteries and a set of bits.",
    });
    const mower = await addTool(alice, {
      name: "Push lawn mower",
      category: "garden",
      condition: "fair",
      description: "Manual reel mower. Best for small lawns.",
    });
    await addTool(alice, {
      name: "Socket set",
      category: "hand_tools",
      condition: "new",
      description: "Metric and imperial, 40 pieces.",
    });
    const ladder = await addTool(bob, {
      name: "Extension ladder",
      category: "ladders",
      condition: "good",
      description: "Reaches 6 m. Needs two people to carry.",
    });
    await addTool(bob, {
      name: "Hedge trimmer",
      category: "garden",
      condition: "worn",
      description: "Electric. Bring your own extension cord.",
    });
    const washer = await addTool(carol, {
      name: "Pressure washer",
      category: "cleaning",
      condition: "good",
      description: "Great for patios and driveways.",
    });
    const tent = await addTool(carol, {
      name: "Four-person tent",
      category: "camping",
      condition: "good",
      description: "Waterproof. Includes pegs and a groundsheet.",
    });
    await addTool(carol, {
      name: "Folding work table",
      category: "other",
      condition: "fair",
      description: "Holds up to 100 kg.",
    });

    await addLoan(drill, alice, bob, {
      status: "pending",
      startDate: day(2),
      endDate: day(5),
      note: "Putting up some shelves.",
    });
    await addLoan(ladder, bob, carol, {
      status: "approved",
      startDate: day(-1),
      endDate: day(4),
      decidedAt: at(-2),
    });
    // Overdue is derived from the dates, never stored.
    await addLoan(mower, alice, carol, {
      status: "approved",
      startDate: day(-10),
      endDate: day(-3),
      decidedAt: at(-11),
    });
    await addLoan(tent, carol, alice, {
      status: "declined",
      startDate: day(7),
      endDate: day(10),
      decidedAt: at(-1),
    });
    await addLoan(washer, carol, bob, {
      status: "returned",
      startDate: day(-20),
      endDate: day(-15),
      decidedAt: at(-21),
      returnedAt: at(-15),
    });

    return { skipped: false, users: 3, tools: 8, loans: 5 };
  },
});

/**
 * Deletes the seeded users, their tools, and every loan they are part of, with its reminders and events.
 * That includes requests real users made on seeded tools, which would otherwise point at deleted rows.
 */
export const clear = internalMutation({
  args: {},
  handler: async (ctx) => {
    const found = await Promise.all(SEED_USERS.map((user) => findUser(ctx, user.tokenIdentifier)));
    const userIds = new Set(found.filter((user) => user !== null).map((user) => user._id));
    const deleted = { users: 0, tools: 0, loans: 0, reminders: 0, outbox: 0 };
    if (userIds.size === 0) return deleted;

    // Full table scans: fine for a rare manual command on a small demo database.
    const loanIds = new Set<Id<"loans">>();
    for (const loan of await ctx.db.query("loans").collect()) {
      if (!userIds.has(loan.lenderId) && !userIds.has(loan.borrowerId)) continue;
      loanIds.add(loan._id);
      await ctx.db.delete(loan._id);
      deleted.loans++;
    }
    for (const table of ["reminders", "outbox"] as const) {
      for (const row of await ctx.db.query(table).collect()) {
        if (!loanIds.has(row.loanId)) continue;
        await ctx.db.delete(row._id);
        deleted[table]++;
      }
    }
    for (const tool of await ctx.db.query("tools").collect()) {
      if (!userIds.has(tool.ownerId)) continue;
      await ctx.db.delete(tool._id);
      deleted.tools++;
    }
    for (const userId of userIds) {
      await ctx.db.delete(userId);
      deleted.users++;
    }
    return deleted;
  },
});

function findUser(ctx: MutationCtx, tokenIdentifier: string) {
  return ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();
}
