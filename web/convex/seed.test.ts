import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setup } from "./test.setup";

afterEach(() => void vi.useRealTimers());

const TABLES = ["users", "tools", "loans", "reminders", "outbox"] as const;

/** Today is 2026-06-15. The setup users stand in for real people whose data must survive. */
async function withRows() {
  const s = await setup();
  const rows = () =>
    s.t.run(async (ctx) => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await ctx.db.query(t).collect()]))));
  const loans = () => s.t.run((ctx) => ctx.db.query("loans").collect());
  return { ...s, rows, loans };
}

test("seeds every loan state, with dates relative to today", async () => {
  const { t, loans } = await withRows();
  expect(await t.mutation(internal.seed.run, {})).toEqual({ skipped: false, users: 3, tools: 8, loans: 5 });
  expect((await loans()).map(({ status, startDate, endDate }) => [status, startDate, endDate])).toEqual([
    ["pending", "2026-06-17", "2026-06-20"],
    ["approved", "2026-06-14", "2026-06-19"],
    ["approved", "2026-06-05", "2026-06-12"], // overdue by 3 days
    ["declined", "2026-06-22", "2026-06-25"],
    ["returned", "2026-05-26", "2026-05-31"],
  ]);
});

test("running twice adds nothing the second time", async () => {
  const { t, rows } = await withRows();
  await t.mutation(internal.seed.run, {});
  const afterFirst = await rows();
  expect(await t.mutation(internal.seed.run, {})).toEqual({ skipped: true });
  expect(await rows()).toEqual(afterFirst);
});

test("seeded loans create no outbox events", async () => {
  const { t, rows } = await withRows();
  await t.mutation(internal.seed.run, {});
  expect((await rows()).outbox).toEqual([]);
});

test("clear removes only seed data", async () => {
  const { t, bo, toolId, rows, loans } = await withRows();
  const dates = { startDate: "2026-06-20", endDate: "2026-06-22" };
  const remind = (loanId: string) =>
    t.mutation(internal.reminders.recordStatus, { loanId, reminderDate: "2026-06-15", status: "sent" });

  // A real loan with its event and reminder: everything here must survive.
  await remind(await bo.mutation(api.loans.request, { toolId, ...dates }));
  const before = await rows();
  expect(before.outbox).toHaveLength(1);
  expect(before.reminders).toHaveLength(1);

  await t.mutation(internal.seed.run, {});
  const overdue = (await loans()).find((loan) => loan.endDate === "2026-06-12")!;
  await remind(overdue._id);
  // A real user asks for a seeded tool, which also queues an event.
  const tent = (await bo.query(api.tools.list, { category: "camping" }))[0];
  await bo.mutation(api.loans.request, { toolId: tent._id, ...dates });

  expect(await t.mutation(internal.seed.clear, {})).toEqual({ users: 3, tools: 8, loans: 6, reminders: 1, outbox: 1 });
  expect(await rows()).toEqual(before);
});
