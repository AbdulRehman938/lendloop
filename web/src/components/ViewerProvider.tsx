"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { ViewerContext, type Viewer, type ViewerState } from "@/hooks/useViewer";
import { api } from "../../convex/_generated/api";

type Sync = { status: "pending" } | { status: "failed" } | { status: "done"; profile: Viewer };

/**
 * Runs the sign-in flow once for the whole app: token accepted by Convex -> ensureUser.
 * Components read the result with useViewer().
 */
export function ViewerProvider({ children }: { children: ReactNode }) {
  return <ViewerContext value={useViewerState()}>{children}</ViewerContext>;
}

function useViewerState(): ViewerState {
  // Convex's auth state, not Clerk's: true only once the backend has accepted the token.
  const { isLoading, isAuthenticated } = useConvexAuth();
  const ensureUser = useMutation(api.users.ensureUser);
  const [sync, setSync] = useState<Sync>({ status: "pending" });

  useEffect(() => {
    if (!isAuthenticated) return;
    let current = true;
    ensureUser().then(
      (profile) => current && setSync({ status: "done", profile }),
      (err) => {
        console.error("ensureUser failed", err);
        if (current) setSync({ status: "failed" });
      },
    );
    return () => {
      current = false;
      setSync({ status: "pending" }); // the next sign-in starts from scratch
    };
  }, [isAuthenticated, ensureUser]);

  // The users row must exist before `me` (or any other userQuery) can succeed.
  const me = useQuery(api.users.me, isAuthenticated && sync.status === "done" ? {} : "skip");

  if (isLoading) return { status: "loading", viewer: null };
  if (!isAuthenticated) return { status: "signedOut", viewer: null };
  if (sync.status === "failed") return { status: "error", viewer: null };
  if (sync.status === "pending") return { status: "loading", viewer: null };
  // ensureUser already returned the profile, so pages don't wait for `me`; it keeps the profile live after that.
  return { status: "ready", viewer: me ?? sync.profile };
}
