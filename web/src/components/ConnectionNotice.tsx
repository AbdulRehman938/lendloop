"use client";

import { useConvex } from "convex/react";
import { useEffect, useState } from "react";
import { watchConnection } from "@/lib/watchConnection";

/** Explains endless skeletons: without a connection to Convex no query can load. */
export function ConnectionNotice() {
  const convex = useConvex();
  const [offline, setOffline] = useState(false);

  // An effect rather than useConvexConnectionState(), which would open a connection during server rendering.
  useEffect(() => watchConnection(convex, setOffline), [convex]);

  // The live region stays mounted so screen readers announce the text when it appears.
  return (
    <div role="status">
      {offline && (
        <p className="border-b bg-muted px-4 py-3 text-center text-sm">
          Can’t reach the server. Retrying… If this continues, check your internet connection or try another network.
        </p>
      )}
    </div>
  );
}
