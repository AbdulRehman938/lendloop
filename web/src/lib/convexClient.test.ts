import { ConvexReactClient } from "convex/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LendLoopConvexClient } from "./convexClient";

// Records the calls that reach Convex's own client, without opening a connection.
let events: string[];
beforeEach(() => {
  events = [];
  vi.spyOn(ConvexReactClient.prototype, "clearAuth").mockImplementation(() => void events.push("clearAuth"));
  vi.spyOn(ConvexReactClient.prototype, "setAuth").mockImplementation(() => void events.push("setAuth"));
});
afterEach(() => vi.restoreAllMocks());

const client = () => new LendLoopConvexClient("https://example.convex.cloud");

test("on sign-out, skipped queries unsubscribe before auth is cleared", async () => {
  client().clearAuth(); // effect cleanup
  events.push("unsubscribe"); // useQuery's effect, later in the same tick
  await Promise.resolve();
  expect(events).toEqual(["unsubscribe", "clearAuth"]);
});

test("switching sessions doesn't wipe the new session's token", async () => {
  const convex = client();
  convex.clearAuth();
  convex.setAuth(async () => "new-token");
  await Promise.resolve();
  expect(events).toEqual(["setAuth"]);
});
