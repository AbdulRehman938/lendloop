"use client";

import type { FunctionReturnType } from "convex/server";
import { createContext, useContext } from "react";
import type { api } from "../../convex/_generated/api";

export type Viewer = FunctionReturnType<typeof api.users.me>;

export type ViewerState =
  | { status: "loading" | "signedOut" | "error"; viewer: null }
  | { status: "ready"; viewer: Viewer };

export const ViewerContext = createContext<ViewerState | null>(null);

/**
 * The signed-in user's state. Signed-in queries must wait for "ready", or the server rejects them:
 *   const { status } = useViewer();
 *   const tools = useQuery(api.tools.list, status === "ready" ? {} : "skip");
 */
export function useViewer(): ViewerState {
  const state = useContext(ViewerContext);
  if (!state) throw new Error("useViewer must be used inside <ViewerProvider>");
  return state;
}
