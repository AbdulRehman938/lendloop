import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { signatureHeader } from "./lib/hmac";
import { setup } from "./test.setup";

const SECRET = "test-secret";

beforeEach(() => vi.stubEnv("N8N_TO_CONVEX_SECRET", SECRET));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function post(path: string, body: unknown, secret = SECRET) {
  const { t } = await setup();
  const raw = JSON.stringify(body);
  return await t.fetch(path, {
    method: "POST",
    body: raw,
    headers: { "X-LendLoop-Signature": await signatureHeader(secret, raw) },
  });
}

test("a correctly signed request is accepted", async () => {
  const response = await post("/n8n/overdue", { today: "2026-06-15" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ items: [] });
});

test("a request signed with the wrong secret gets 401", async () => {
  expect((await post("/n8n/overdue", { today: "2026-06-15" }, "wrong")).status).toBe(401);
});

test("fails closed with 500 when the secret is not configured", async () => {
  vi.stubEnv("N8N_TO_CONVEX_SECRET", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await post("/n8n/overdue", { today: "2026-06-15" })).status).toBe(500);
});

const valid = { loanId: "not-a-real-loan", reminderDate: "2026-06-15", status: "sent" };

test.each([
  ["/n8n/overdue", null],
  ["/n8n/overdue", {}],
  ["/n8n/overdue", { today: "2026-02-30" }],
  ["/n8n/reminder-status", { ...valid, loanId: 42 }],
  ["/n8n/reminder-status", { ...valid, reminderDate: "today" }],
  ["/n8n/reminder-status", { ...valid, status: "maybe" }],
  ["/n8n/reminder-status", { ...valid, executionId: 7 }],
  ["/n8n/reminder-status", valid], // right shape, but the loan doesn't exist
])("%s answers 400 to %j", async (path, body) => {
  expect((await post(path, body)).status).toBe(400);
});
