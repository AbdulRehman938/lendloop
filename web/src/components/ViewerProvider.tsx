"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { ViewerContext, type ViewerState } from "@/hooks/useViewer";
import { api } from "../../convex/_generated/api";

/**
 * Runs the sign-in flow once for the whole app: token accepted by Convex -> ensureUser -> me.
 * Components read the result with useViewer().
 */
export function ViewerProvider({ children }: { children: ReactNode }) {
  return <ViewerContext value={useViewerState()}>{children}</ViewerContext>;
}

function useViewerState(): ViewerState {
  // Convex's auth state, not Clerk's: true only once the backend has accepted the token.
  const { isLoading, isAuthenticated } = useConvexAuth();
  const ensureUser = useMutation(api.users.ensureUser);
  const [sync, setSync] = useState<"pending" | "done" | "failed">("pending");

  useEffect(() => {
    if (!isAuthenticated) return;
    let current = true;
    ensureUser().then(
      () => current && setSync("done"),
      (err) => {
        console.error("ensureUser failed", err);
        if (current) setSync("failed");
      },
    );
    return () => {
      current = false;
      setSync("pending"); // the next sign-in starts from scratch
    };
  }, [isAuthenticated, ensureUser]);

  // The users row must exist before `me` (or any other userQuery) can succeed.
  const me = useQuery(api.users.me, isAuthenticated && sync === "done" ? {} : "skip");

  if (isLoading) return { status: "loading", viewer: null };
  if (!isAuthenticated) return { status: "signedOut", viewer: null };
  if (sync === "failed") return { status: "error", viewer: null };
  return me ? { status: "ready", viewer: me } : { status: "loading", viewer: null };
}
