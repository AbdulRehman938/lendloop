import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setToday, setup } from "./test.setup";

afterEach(() => vi.useRealTimers());

/** Bo's loan was due on 2026-06-16; today is 2026-06-18, so it is 2 days overdue. */
async function withOverdueLoan() {
  const s = await setup();
  const loanId = await s.bo.mutation(api.loans.request, {
    toolId: s.toolId,
    startDate: "2026-06-15",
    endDate: "2026-06-16",
  });
  await s.lena.mutation(api.loans.decide, { loanId, decision: "approved" });
  setToday("2026-06-18");

  const record = (status: "sent" | "failed", reminderDate = "2026-06-18") =>
    s.t.mutation(internal.reminders.recordStatus, { loanId, reminderDate, status });
  const reminders = () => s.t.run((ctx) => ctx.db.query("reminders").collect());
  const loan = () => s.t.run((ctx) => ctx.db.get(loanId));
  return { ...s, loanId, record, reminders, loan };
}

test("recording the same key twice leaves 1 row with attempts 2", async () => {
  const { record, reminders } = await withOverdueLoan();
  expect(await record("failed")).toEqual({ created: true });
  expect(await record("sent")).toEqual({ created: false });

  const rows = await reminders();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: "sent", attempts: 2 });
});

test("a 'failed' retry after 'sent' doesn't downgrade the reminder or the loan summary", async () => {
  const { record, reminders, loan } = await withOverdueLoan();
  await record("sent");
  await record("failed");
  expect(await reminders()).toMatchObject([{ status: "sent", attempts: 1 }]);
  expect(await loan()).toMatchObject({ lastReminderDate: "2026-06-18", lastReminderStatus: "sent" });
});

test("a late result for an older day doesn't overwrite the loan summary", async () => {
  const { record, reminders, loan } = await withOverdueLoan();
  await record("sent", "2026-06-18");
  await record("failed", "2026-06-17");
  expect(await reminders()).toHaveLength(2);
  expect(await loan()).toMatchObject({ lastReminderDate: "2026-06-18", lastReminderStatus: "sent" });
});

test("an ID that isn't a loan is refused and writes nothing", async () => {
  const { t, toolId, reminders } = await withOverdueLoan();
  for (const loanId of ["not-an-id", toolId]) {
    const result = await t.mutation(internal.reminders.recordStatus, {
      loanId,
      reminderDate: "2026-06-18",
      status: "sent",
    });
    expect(result).toBeNull();
  }
  expect(await reminders()).toEqual([]);
});

test("overdueToRemind returns only the fields the email needs", async () => {
  const { t, bo, loanId } = await withOverdueLoan();
  expect(await t.query(internal.reminders.overdueToRemind, { today: "2026-06-18" })).toEqual([
    { loanId, firstName: "Bo", email: bo.email, toolName: "Drill", endDate: "2026-06-16", daysOverdue: 2 },
  ]);
  // Due today is not overdue yet.
  expect(await t.query(internal.reminders.overdueToRemind, { today: "2026-06-16" })).toEqual([]);
});

test("overdueToRemind offers a failed reminder again the same day, until it is sent", async () => {
  const { t, record } = await withOverdueLoan();
  await record("failed");
  expect(await t.query(internal.reminders.overdueToRemind, { today: "2026-06-18" })).toHaveLength(1);
  await record("sent");
  expect(await t.query(internal.reminders.overdueToRemind, { today: "2026-06-18" })).toEqual([]);
});

test("overdueToRemind skips loans already reminded today, and includes them again tomorrow", async () => {
  const { t, record } = await withOverdueLoan();
  await record("sent");
  expect(await t.query(internal.reminders.overdueToRemind, { today: "2026-06-18" })).toEqual([]);
  expect(await t.query(internal.reminders.overdueToRemind, { today: "2026-06-19" })).toHaveLength(1);
});
