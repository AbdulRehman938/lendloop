import { expect, test } from "vitest";
import { signatureHeader, verifySignature } from "./hmac";

const SECRET = "correct-secret";
const BODY = '{"today":"2026-06-15"}';
const NOW = Date.parse("2026-06-15T12:00:00Z");
const TOLERANCE_SEC = 300;

const sign = () => signatureHeader(SECRET, BODY, NOW);
const verify = (header: string | null, { secret = SECRET, body = BODY, now = NOW } = {}) =>
  verifySignature(secret, header, body, TOLERANCE_SEC, now);

test("accepts a valid signature", async () => {
  expect(await verify(await sign())).toBe(true);
});

test("rejects a tampered body", async () => {
  expect(await verify(await sign(), { body: BODY.replace("15", "16") })).toBe(false);
});

test("rejects the wrong secret", async () => {
  expect(await verify(await sign(), { secret: "wrong-secret" })).toBe(false);
});

test("rejects timestamps outside the tolerance, past or future", async () => {
  const header = await sign();
  expect(await verify(header, { now: NOW + TOLERANCE_SEC * 1000 })).toBe(true);
  expect(await verify(header, { now: NOW + (TOLERANCE_SEC + 1) * 1000 })).toBe(false);
  expect(await verify(header, { now: NOW - (TOLERANCE_SEC + 1) * 1000 })).toBe(false);
});

test("rejects a refreshed timestamp on an old signature", async () => {
  const later = NOW + 3_600_000;
  const forged = (await sign()).replace(/t=\d+/, `t=${later / 1000}`);
  expect(await verify(forged, { now: later })).toBe(false);
});

const t = NOW / 1000;
test.each([null, "", "garbage", `t=${t}`, "v1=abcd", `t=${t},v1=`, `t=${t},v1=xyz`, `t=${t},v1=abc`, "t=soon,v1=abcd"])(
  "rejects the malformed header %j",
  async (header) => {
    expect(await verify(header)).toBe(false);
  },
);
