/// <reference types="vite/client" />
// Shared test helpers. Convex does not deploy files with more than one dot in their name.
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { expect, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.{js,ts}", "!./**/*.d.ts", "!./**/*.{test,setup}.ts"]);

/**
 * Freezes the date so tests can use plain calendar days. setTimeout is faked too, so scheduled
 * deliveries stay queued unless a test runs them.
 */
export function setToday(day: string) {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: new Date(`${day}T12:00:00Z`) });
}

export const drill = {
  name: "Drill",
  category: "power_tools" as const,
  condition: "good" as const,
  description: "18V cordless",
};

/** Today is 2026-06-15. Lena owns a drill; Bo and Cy are borrowers; Ada is an admin. */
export async function setup() {
  setToday("2026-06-15");
  const t = convexTest(schema, modules);

  async function signIn(name: string) {
    const email = `${name.toLowerCase()}@example.com`;
    const client = t.withIdentity({ name: `${name} Smith`, email, tokenIdentifier: `test|${name}` });
    const { _id } = await client.mutation(api.users.ensureUser, {});
    return { id: _id, email, query: client.query, mutation: client.mutation };
  }

  const lena = await signIn("Lena");
  const bo = await signIn("Bo");
  const cy = await signIn("Cy");
  const ada = await signIn("Ada");
  await t.mutation(internal.users.promoteToAdmin, { email: ada.email });
  const toolId = await lena.mutation(api.tools.create, drill);

  return { t, lena, bo, cy, ada, toolId };
}

/** Asserts that a call fails with this ConvexError code, and not for some unrelated reason. */
export async function expectCode(call: Promise<unknown>, code: string) {
  const error = await call.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error, `expected ${code}, but the call succeeded`).toBeInstanceOf(ConvexError);
  const { data } = error as ConvexError<string | { code: string }>;
  expect(typeof data === "string" ? JSON.parse(data) : data).toMatchObject({ code });
}
