import type { ConvexReactClient } from "convex/react";

/** Long enough that a normal page load or a brief drop never shows a warning. */
export const OFFLINE_AFTER_MS = 5000;

type Client = Pick<ConvexReactClient, "connectionState" | "subscribeToConnectionState">;

/**
 * Calls `onChange(true)` once Convex has been unreachable for 5 seconds, and `onChange(false)` as soon
 * as it connects. Failed retries in between don't restart the countdown. Returns a cleanup function.
 */
export function watchConnection(client: Client, onChange: (offline: boolean) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  function update({ isWebSocketConnected }: { isWebSocketConnected: boolean }) {
    if (!isWebSocketConnected) {
      timer ??= setTimeout(() => onChange(true), OFFLINE_AFTER_MS);
      return;
    }
    clearTimeout(timer);
    timer = undefined;
    onChange(false);
  }

  const unsubscribe = client.subscribeToConnectionState(update);
  update(client.connectionState());
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
