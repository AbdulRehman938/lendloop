"use client";

import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export function ViewerSummary() {
  const me = useQuery(api.users.me);
  if (!me) return <p>Loading…</p>;
  return (
    <p>
      Signed in as {me.displayName} ({me.role})
    </p>
  );
}
