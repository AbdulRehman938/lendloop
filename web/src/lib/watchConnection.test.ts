import type { ConnectionState } from "convex/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OFFLINE_AFTER_MS, watchConnection } from "./watchConnection";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A stand-in for the Convex client whose connection the test controls. Starts disconnected. */
function setup() {
  const state = (isWebSocketConnected: boolean) => ({ isWebSocketConnected }) as ConnectionState;
  let notify: (s: ConnectionState) => void = () => {};
  const onChange = vi.fn<(offline: boolean) => void>();
  const stop = watchConnection(
    {
      connectionState: () => state(false),
      subscribeToConnectionState: (cb) => {
        notify = cb;
        return () => void (notify = () => {});
      },
    },
    onChange,
  );
  return { onChange, stop, setConnected: (connected: boolean) => notify(state(connected)) };
}

test("a normal connection never reports offline", () => {
  const { onChange, setConnected } = setup();
  vi.advanceTimersByTime(OFFLINE_AFTER_MS - 1);
  setConnected(true);
  vi.advanceTimersByTime(OFFLINE_AFTER_MS * 2);
  expect(onChange).not.toHaveBeenCalledWith(true);
});

test("failed retries don't restart the countdown", () => {
  const { onChange, setConnected } = setup();
  vi.advanceTimersByTime(OFFLINE_AFTER_MS - 1);
  setConnected(false);
  vi.advanceTimersByTime(1);
  expect(onChange.mock.calls).toEqual([[true]]);
});

test("reconnecting clears the warning, and a later drop can bring it back", () => {
  const { onChange, setConnected } = setup();
  vi.advanceTimersByTime(OFFLINE_AFTER_MS);
  setConnected(true);
  setConnected(false);
  vi.advanceTimersByTime(OFFLINE_AFTER_MS);
  expect(onChange.mock.calls).toEqual([[true], [false], [true]]);
});

test("nothing is reported after cleanup", () => {
  const { onChange, stop } = setup();
  stop();
  vi.advanceTimersByTime(OFFLINE_AFTER_MS * 2);
  expect(onChange).not.toHaveBeenCalled();
});
