import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { drill, expectCode, setToday, setup } from "./test.setup";

afterEach(() => vi.useRealTimers());

const dates = { startDate: "2026-06-20", endDate: "2026-06-25" };

describe("signed-out visitors", () => {
  test("can't call any userQuery function", async () => {
    const { t } = await setup();
    await expectCode(t.query(api.users.me, {}), "UNAUTHENTICATED");
    await expectCode(t.query(api.tools.list, {}), "UNAUTHENTICATED");
    await expectCode(t.query(api.tools.mine, {}), "UNAUTHENTICATED");
    await expectCode(t.query(api.loans.myRequests, {}), "UNAUTHENTICATED");
    await expectCode(t.query(api.loans.incoming, {}), "UNAUTHENTICATED");
  });

  test("see only the id, name and category in listPublic", async () => {
    const { t, toolId } = await setup();
    expect(await t.query(api.tools.listPublic, {})).toEqual([
      { _id: toolId, name: "Drill", category: "power_tools" },
    ]);
  });
});

describe("requesting a loan", () => {
  test("you can't request your own tool", async () => {
    const { lena, toolId } = await setup();
    await expectCode(lena.mutation(api.loans.request, { toolId, ...dates }), "OWN_TOOL");
  });

  test.each([
    ["starts in the past", "2026-06-14", "2026-06-16"],
    ["ends before it starts", "2026-06-20", "2026-06-19"],
    ["is longer than 30 days", "2026-06-15", "2026-07-15"],
    ["uses an impossible day", "2027-02-28", "2027-02-30"],
    ["is not a date", "tomorrow", "2026-06-20"],
  ])("rejects a loan that %s", async (_case, startDate, endDate) => {
    const { bo, toolId } = await setup();
    await expectCode(bo.mutation(api.loans.request, { toolId, startDate, endDate }), "INVALID_INPUT");
  });

  test("accepts exactly 30 days starting today", async () => {
    const { bo, toolId } = await setup();
    await bo.mutation(api.loans.request, { toolId, startDate: "2026-06-15", endDate: "2026-07-14" });
  });

  test("rejects dates that overlap an approved loan, even by one day", async () => {
    const { lena, bo, cy, toolId } = await setup();
    const loanId = await bo.mutation(api.loans.request, { toolId, ...dates });
    await lena.mutation(api.loans.decide, { loanId, decision: "approved" });

    const overlapping = { toolId, startDate: "2026-06-25", endDate: "2026-06-27" };
    await expectCode(cy.mutation(api.loans.request, overlapping), "DATES_UNAVAILABLE");
    await cy.mutation(api.loans.request, { ...overlapping, startDate: "2026-06-26" });
  });
});

describe("deciding a loan", () => {
  async function withRequest() {
    const s = await setup();
    const loanId = await s.bo.mutation(api.loans.request, { toolId: s.toolId, ...dates });
    return { ...s, loanId };
  }

  test("a non-lender can't approve, decline or mark returned, not even an admin", async () => {
    const { lena, cy, ada, loanId } = await withRequest();
    for (const user of [cy, ada]) {
      await expectCode(user.mutation(api.loans.decide, { loanId, decision: "approved" }), "FORBIDDEN");
      await expectCode(user.mutation(api.loans.decide, { loanId, decision: "declined" }), "FORBIDDEN");
    }
    await lena.mutation(api.loans.decide, { loanId, decision: "approved" });
    for (const user of [cy, ada]) {
      await expectCode(user.mutation(api.loans.markReturned, { loanId }), "FORBIDDEN");
    }
  });

  test("a borrower can't approve their own request", async () => {
    const { bo, loanId } = await withRequest();
    await expectCode(bo.mutation(api.loans.decide, { loanId, decision: "approved" }), "FORBIDDEN");
  });

  test("declined -> returned is rejected", async () => {
    const { lena, loanId } = await withRequest();
    await lena.mutation(api.loans.decide, { loanId, decision: "declined" });
    await expectCode(lena.mutation(api.loans.markReturned, { loanId }), "INVALID_TRANSITION");
  });

  test("returned -> approved is rejected", async () => {
    const { lena, loanId } = await withRequest();
    await lena.mutation(api.loans.decide, { loanId, decision: "approved" });
    await lena.mutation(api.loans.markReturned, { loanId });
    await expectCode(lena.mutation(api.loans.decide, { loanId, decision: "approved" }), "INVALID_TRANSITION");
  });

  test("approval is blocked while the tool is overdue, until it is marked returned", async () => {
    const { lena, bo, cy, toolId } = await setup();
    const first = await bo.mutation(api.loans.request, { toolId, startDate: "2026-06-15", endDate: "2026-06-16" });
    const next = await cy.mutation(api.loans.request, { toolId, ...dates });
    await lena.mutation(api.loans.decide, { loanId: first, decision: "approved" });

    setToday("2026-06-17"); // Bo's loan is now overdue; Cy's dates don't overlap it
    await expectCode(lena.mutation(api.loans.decide, { loanId: next, decision: "approved" }), "TOOL_OVERDUE");

    await lena.mutation(api.loans.markReturned, { loanId: first });
    await lena.mutation(api.loans.decide, { loanId: next, decision: "approved" });
    expect((await cy.query(api.loans.myRequests, {}))[0].status).toBe("approved");
  });
});

describe("admin powers", () => {
  test("a non-admin can't remove someone else's tool, list all loans or set Trusted", async () => {
    const { bo, toolId } = await setup();
    await expectCode(bo.mutation(api.tools.remove, { toolId, reason: "I want it gone" }), "FORBIDDEN");
    await expectCode(bo.query(api.loans.listAll, {}), "FORBIDDEN");
    await expectCode(bo.mutation(api.users.setTrusted, { userId: bo.id, trusted: true }), "FORBIDDEN");
  });

  test("an admin can do all three", async () => {
    const { lena, bo, ada, toolId } = await setup();
    await bo.mutation(api.loans.request, { toolId, ...dates });

    await ada.mutation(api.users.setTrusted, { userId: lena.id, trusted: true });
    expect((await lena.query(api.users.me, {})).trustedLender).toBe(true);

    await ada.mutation(api.tools.remove, { toolId, reason: "Unsafe" });
    expect(await lena.query(api.tools.mine, {})).toMatchObject([{ status: "removed", removalReason: "Unsafe" }]);

    // Removing the tool also declined Bo's pending request.
    expect(await ada.query(api.loans.listAll, {})).toMatchObject([{ status: "declined" }]);
  });
});

test("lists never contain an email", async () => {
  const { t, lena, bo, ada, toolId } = await setup();
  await bo.mutation(api.tools.create, { ...drill, name: "Saw" });
  await bo.mutation(api.loans.request, { toolId, ...dates });

  const lists = {
    listPublic: await t.query(api.tools.listPublic, {}),
    list: await bo.query(api.tools.list, {}),
    mine: await bo.query(api.tools.mine, {}),
    myRequests: await bo.query(api.loans.myRequests, {}),
    incoming: await lena.query(api.loans.incoming, {}),
    listAll: await ada.query(api.loans.listAll, {}),
    listForAdmin: await ada.query(api.users.listForAdmin, {}),
  };
  for (const [name, rows] of Object.entries(lists)) {
    expect(rows.length, `${name} should have rows to check`).toBeGreaterThan(0);
    // Searches the whole output, so nested fields and email-like values are caught too.
    expect(JSON.stringify(rows), name).not.toMatch(/email|@example\.com/i);
  }
});
