"use client";

import type { ReactNode } from "react";
import { SignInCta } from "@/components/SignInCta";
import { useViewer } from "@/hooks/useViewer";

/**
 * Explains a missing or broken session instead of showing skeletons forever.
 * Display only: the proxy redirects signed-out visitors, and Convex enforces access.
 */
export function ViewerGate({ children }: { children: ReactNode }) {
  const { status } = useViewer();

  if (status === "signedOut") {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p>Please sign in to continue.</p>
        <SignInCta />
      </div>
    );
  }
  if (status === "error") {
    return (
      <p role="alert" className="py-16 text-center">
        We couldn’t set up your account. Please reload the page, or sign out and back in.
      </p>
    );
  }
  return children;
}
