import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// ---- Shared validators (import these in functions so args and schema never drift) ----

export const category = v.union(
  v.literal("power_tools"),
  v.literal("hand_tools"),
  v.literal("garden"),
  v.literal("ladders"),
  v.literal("cleaning"),
  v.literal("camping"),
  v.literal("other"),
);

export const condition = v.union(
  v.literal("new"),
  v.literal("good"),
  v.literal("fair"),
  v.literal("worn"),
);

// A "request" and a "loan" are the same row at different stages.
// "overdue" is NOT stored: it is derived (status === "approved" && endDate < today).
export const loanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const deliveryState = v.union(
  v.literal("pending"),
  v.literal("sent"),
  v.literal("failed"),
);

// Dates are ISO calendar days ("YYYY-MM-DD"): no timezone bugs, and they sort correctly as strings.

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(), // from Clerk JWT via ctx.auth; never taken from client args
    displayName: v.string(),
    email: v.string(), // only used to address notifications; never returned to other users
    role: v.union(v.literal("user"), v.literal("admin")), // admin set by CLI-only internal mutation
    trustedLender: v.boolean(),
    trustedAt: v.optional(v.number()),
    trustedBy: v.optional(v.id("users")),
  }).index("by_token", ["tokenIdentifier"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    status: v.union(v.literal("active"), v.literal("removed")), // soft delete keeps loan history intact
    removedBy: v.optional(v.id("users")),
    removedAt: v.optional(v.number()),
    removalReason: v.optional(v.string()),
  })
    .index("by_status_category", ["status", "category"]) // public list + category filter
    .index("by_owner", ["ownerId"]), // My listings

  loans: defineTable({
    toolId: v.id("tools"),
    lenderId: v.id("users"), // copied from tool.ownerId at request time -> cheap "Incoming" query
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()), // short, length-capped
    status: loanStatus,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    // Denormalised summary of the latest reminder (full history lives in `reminders`)
    lastReminderDate: v.optional(v.string()),
    lastReminderStatus: v.optional(v.union(v.literal("sent"), v.literal("failed"))),
  })
    .index("by_borrower", ["borrowerId"]) // My requests
    .index("by_lender_status", ["lenderId", "status"]) // Incoming requests
    .index("by_tool_status", ["toolId", "status"]) // overlap checks
    .index("by_status_endDate", ["status", "endDate"]), // overdue scan

  // Transactional outbox: written in the SAME mutation as the loan change, delivered by an action.
  // Stores IDs only; recipient details are resolved at send time (data minimisation).
  outbox: defineTable({
    eventId: v.string(), // UUID, sent to n8n as the idempotency key
    type: v.union(v.literal("loan.created"), v.literal("loan.status_changed")),
    loanId: v.id("loans"),
    status: loanStatus, // status at the time of the event
    state: deliveryState,
    attempts: v.number(),
    nextAttemptAt: v.optional(v.number()), // when a retry is due, so the cron doesn't cut the backoff short
    lastError: v.optional(v.string()),
  })
    .index("by_eventId", ["eventId"])
    .index("by_state", ["state"]),

  // Write-back target for the n8n overdue workflow. One row per loan per day, enforced by idempotencyKey.
  reminders: defineTable({
    idempotencyKey: v.string(), // `${loanId}:${reminderDate}`
    loanId: v.id("loans"),
    reminderDate: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    attempts: v.number(),
    n8nExecutionId: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"]),
});
