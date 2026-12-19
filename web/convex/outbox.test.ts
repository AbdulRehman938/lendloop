import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { verifySignature } from "./lib/hmac";
import { expectCode, setup } from "./test.setup";

const SECRET = "convex-to-n8n-test-secret";
const URL = "https://n8n.example.com/webhook/notify";
const SECOND = 1000;
const MINUTE = 60 * SECOND;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("CONVEX_TO_N8N_SECRET", SECRET);
  vi.stubEnv("N8N_NOTIFY_WEBHOOK_URL", URL);
  respondWith(200);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
  fetchMock.mockReset();
});

/** By default n8n answers like its Accept node: {"ok": true}. */
const respondWith = (status: number, body = '{"ok": true}', contentType = "application/json") =>
  fetchMock.mockImplementation(async () => new Response(body, { status, headers: { "Content-Type": contentType } }));

/** Bo has asked to borrow Lena's drill, so one "loan.created" event is queued but not delivered yet. */
async function withEvent() {
  const s = await setup();
  const loanId = await s.bo.mutation(api.loans.request, {
    toolId: s.toolId,
    startDate: "2026-06-20",
    endDate: "2026-06-25",
  });
  const rows = () => s.t.run((ctx) => ctx.db.query("outbox").collect());
  /** Moves the clock and lets every delivery that became due finish. */
  const advance = async (ms: number) => {
    vi.advanceTimersByTime(ms);
    await s.t.finishInProgressScheduledFunctions();
  };
  const deliverNow = () => advance(1); // a delay of 0 fires on the next millisecond
  const runAll = () => s.t.finishAllScheduledFunctions(vi.runAllTimers);
  return { ...s, loanId, rows, advance, deliverNow, runAll };
}

/** The request n8n received in the nth fetch call. */
function sentRequest(index: number) {
  const [url, init] = fetchMock.mock.calls[index];
  const rawBody = String(init?.body);
  return { url, headers: new Headers(init?.headers), rawBody, payload: JSON.parse(rawBody) };
}

test("a 2xx response marks the event sent", async () => {
  const { rows, runAll } = await withEvent();
  await runAll();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(await rows()).toMatchObject([{ state: "sent", attempts: 0 }]);
});

test.each([
  ["an HTML page", "<!DOCTYPE html><html><body>You are about to visit…</body></html>", "text/html"],
  ["JSON without ok", '{"message": "Workflow was started"}', "application/json"],
  ["JSON with ok other than true", '{"ok": "true"}', "application/json"],
])("a 200 with %s is a failed attempt, retried later", async (_, body, contentType) => {
  respondWith(200, body, contentType);
  const { rows, advance, deliverNow } = await withEvent();
  await deliverNow();
  expect(await rows()).toMatchObject([{ state: "pending", attempts: 1, lastError: "unexpected response from n8n" }]);

  respondWith(200);
  await advance(30 * SECOND);
  expect(await rows()).toMatchObject([{ state: "sent" }]);
});

test("a 500 counts an attempt and schedules a retry 30 seconds later", async () => {
  respondWith(500);
  const { rows, advance, deliverNow } = await withEvent();
  await deliverNow();
  expect(await rows()).toMatchObject([{ state: "pending", attempts: 1, lastError: "n8n answered HTTP 500" }]);

  await advance(29 * SECOND);
  expect(fetchMock).toHaveBeenCalledTimes(1);

  respondWith(200);
  await advance(1 * SECOND);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const [row] = await rows();
  expect(row).toMatchObject({ state: "sent", attempts: 1 });
  expect(row.lastError).toBeUndefined();
});

test("after 5 failed attempts with backoff the event is failed", async () => {
  respondWith(500);
  const { rows, advance, deliverNow, runAll } = await withEvent();
  await deliverNow();
  for (const delay of [30 * SECOND, 2 * MINUTE, 10 * MINUTE]) await advance(delay);
  expect(await rows()).toMatchObject([{ state: "pending", attempts: 4 }]);

  await advance(60 * MINUTE);
  expect(await rows()).toMatchObject([{ state: "failed", attempts: 5 }]);

  await runAll(); // nothing more is scheduled
  expect(fetchMock).toHaveBeenCalledTimes(5);
});

test("the request is signed over the exact body and carries the event id", async () => {
  const { rows, runAll } = await withEvent();
  await runAll();
  const { url, headers, rawBody } = sentRequest(0);
  const [{ eventId }] = await rows();

  expect(url).toBe(URL);
  expect(headers.get("Content-Type")).toBe("application/json");
  expect(headers.get("X-LendLoop-Event-Id")).toBe(eventId);
  expect(headers.get("ngrok-skip-browser-warning")).toBe("1");
  const signature = headers.get("X-LendLoop-Signature");
  expect(await verifySignature(SECRET, signature, rawBody)).toBe(true);
  expect(await verifySignature("another-secret", signature, rawBody)).toBe(false);
});

test("the payload has exactly the allowed fields", async () => {
  const { lena, bo, loanId, rows, runAll } = await withEvent();
  await runAll();
  await lena.mutation(api.loans.decide, { loanId, decision: "approved" });
  await runAll();

  const [created, approved] = await rows();
  const common = { tool: { name: "Drill" } };
  const dates = { startDate: "2026-06-20", endDate: "2026-06-25" };
  // toEqual fails on any extra field, so a new one can't slip in unnoticed.
  expect(sentRequest(0).payload).toEqual({
    ...common,
    eventId: created.eventId,
    type: "loan.created",
    occurredAt: expect.stringMatching(/^2026-06-15T.*Z$/),
    loan: { id: loanId, status: "pending", ...dates },
    recipient: { firstName: "Lena", email: lena.email },
  });
  expect(sentRequest(1).payload).toEqual({
    ...common,
    eventId: approved.eventId,
    type: "loan.status_changed",
    occurredAt: expect.any(String),
    loan: { id: loanId, status: "approved", ...dates },
    recipient: { firstName: "Bo", email: bo.email },
  });
  expect(sentRequest(0).rawBody).not.toContain(bo.email);
  expect(sentRequest(1).rawBody).not.toContain(lena.email);
});

test("each event goes to the person who didn't act", async () => {
  const { lena, bo, cy, toolId, loanId, runAll } = await withEvent();
  const other = await cy.mutation(api.loans.request, { toolId, startDate: "2026-07-01", endDate: "2026-07-02" });
  await bo.mutation(api.loans.cancel, { loanId });
  await lena.mutation(api.loans.decide, { loanId: other, decision: "declined" });
  const again = await bo.mutation(api.loans.request, { toolId, startDate: "2026-06-20", endDate: "2026-06-25" });
  await lena.mutation(api.loans.decide, { loanId: again, decision: "approved" });
  await lena.mutation(api.loans.markReturned, { loanId: again });
  await runAll();

  const received = fetchMock.mock.calls.map((_, i) => {
    const { loan, recipient } = sentRequest(i).payload;
    return `${loan.status} -> ${recipient.firstName}`;
  });
  expect(received.sort()).toEqual([
    "approved -> Bo",
    "cancelled -> Lena",
    "declined -> Cy",
    "pending -> Lena",
    "pending -> Lena",
    "pending -> Lena",
    "returned -> Bo",
  ]);
});

test.each(["CONVEX_TO_N8N_SECRET", "N8N_NOTIFY_WEBHOOK_URL"])("without %s the event stays pending", async (name) => {
  vi.stubEnv(name, "");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { rows, runAll } = await withEvent();
  await runAll();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledOnce();
  expect(await rows()).toMatchObject([{ state: "pending", attempts: 0 }]);
});

test("stored errors never contain details of the network error", async () => {
  fetchMock.mockRejectedValue(new Error(`connect failed: ${URL}?token=${SECRET}`));
  const { rows, deliverNow } = await withEvent();
  await deliverNow();
  expect((await rows())[0].lastError).toBe("Could not reach n8n");
});

test("a request with no answer is aborted after 10 seconds", async () => {
  fetchMock.mockImplementation(
    (_url, init) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
  );
  const { t, rows } = await withEvent();
  vi.advanceTimersByTime(1);
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
  vi.advanceTimersByTime(10 * SECOND);
  await t.finishInProgressScheduledFunctions();
  expect(await rows()).toMatchObject([{ attempts: 1, lastError: "No answer within 10 seconds" }]);
});

test("the cron re-sends a lost event, but not one that is new or waiting for its retry", async () => {
  const { t, rows, runAll } = await withEvent();
  const requeue = () => t.mutation(internal.outbox.requeueStuck, {});
  vi.clearAllTimers(); // the scheduled delivery is lost

  await requeue();
  await runAll();
  expect(fetchMock).not.toHaveBeenCalled(); // too new

  vi.setSystemTime(Date.now() + 6 * MINUTE);
  const [{ _id }] = await rows();
  await t.run((ctx) => ctx.db.patch(_id, { nextAttemptAt: Date.now() + 10 * MINUTE }));
  await requeue();
  await runAll();
  expect(fetchMock).not.toHaveBeenCalled(); // waiting for its backoff

  await t.run((ctx) => ctx.db.patch(_id, { nextAttemptAt: undefined }));
  await requeue();
  await runAll();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(await rows()).toMatchObject([{ state: "sent" }]);
});

test("only an admin can see the counts and retry failed events", async () => {
  respondWith(500);
  const { bo, ada, rows, runAll } = await withEvent();
  await runAll();
  expect(await ada.query(api.outbox.stats, {})).toEqual({ pending: 0, sent: 0, failed: 1 });
  await expectCode(bo.query(api.outbox.stats, {}), "FORBIDDEN");
  await expectCode(bo.mutation(api.outbox.retryFailed, {}), "FORBIDDEN");

  respondWith(200);
  await ada.mutation(api.outbox.retryFailed, {});
  expect(await rows()).toMatchObject([{ state: "pending", attempts: 0 }]);
  await runAll();
  expect(await ada.query(api.outbox.stats, {})).toEqual({ pending: 0, sent: 1, failed: 0 });
});
