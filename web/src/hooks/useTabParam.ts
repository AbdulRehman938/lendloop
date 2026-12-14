"use client";

import { useSearchParams } from "next/navigation";

/**
 * Keeps the selected tab in ?tab= so it survives a refresh. Unknown values fall back to the first tab.
 * Components using this must be inside <Suspense>, because the URL is unknown while prerendering.
 */
export function useTabParam<T extends string>(tabs: readonly [T, ...T[]]): [T, (tab: T) => void] {
  const params = useSearchParams();
  const requested = params.get("tab");
  const tab = tabs.find((name) => name === requested) ?? tabs[0];

  // replaceState updates useSearchParams without a server round trip or extra history entries.
  return [tab, (next) => window.history.replaceState(null, "", `?tab=${next}`)];
}
