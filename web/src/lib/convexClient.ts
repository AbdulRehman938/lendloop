import { ConvexReactClient } from "convex/react";

/**
 * Fixes the order of events on sign-out.
 *
 * Convex clears auth in a React effect cleanup, but useQuery(..., "skip") only unsubscribes in the
 * effects that run right after it. In between, the server re-runs the open queries with no user, and
 * each one fails with UNAUTHENTICATED. Waiting one microtask lets those queries unsubscribe first.
 */
export class LendLoopConvexClient extends ConvexReactClient {
  private clearPending = false;

  override clearAuth() {
    this.clearPending = true;
    queueMicrotask(() => {
      if (!this.clearPending) return;
      this.clearPending = false;
      super.clearAuth();
    });
  }

  override setAuth(...args: Parameters<ConvexReactClient["setAuth"]>) {
    // Switching sessions clears and sets in the same tick; don't wipe the new session's token.
    this.clearPending = false;
    super.setAuth(...args);
  }
}
