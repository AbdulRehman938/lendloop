"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";

/**
 * Makes sure the signed-in user has a Convex row before rendering children,
 * so anything below can safely call userQuery/userMutation functions.
 */
export function EnsureUser({ children }: { children: ReactNode }) {
  // Convex's auth state, not Clerk's: true only once the backend has accepted the token.
  const { isLoading, isAuthenticated } = useConvexAuth();

  if (isLoading) return <p>Loading…</p>;
  if (!isAuthenticated) return <p role="alert">We couldn’t verify your session. Please reload the page.</p>;
  return <SyncUser>{children}</SyncUser>;
}

/** Mounted once per sign-in, so ensureUser runs once (twice in dev Strict Mode; it is idempotent). */
function SyncUser({ children }: { children: ReactNode }) {
  const ensureUser = useMutation(api.users.ensureUser);
  const [status, setStatus] = useState<"syncing" | "ready" | "failed">("syncing");

  useEffect(() => {
    ensureUser().then(
      () => setStatus("ready"),
      (error) => {
        console.error("ensureUser failed", error);
        setStatus("failed");
      },
    );
  }, [ensureUser]);

  if (status === "syncing") return <p>Setting up your account…</p>;
  if (status === "failed") return <p role="alert">We couldn’t set up your account. Please reload the page.</p>;
  return children;
}
