"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { toastError } from "@/lib/errors";

/**
 * Runs one server action at a time: shows a toast for the result and exposes `pending` for the button.
 * `run` resolves to true on success, and to false on failure or if an action is already running.
 */
export function usePendingAction() {
  const [pending, setPending] = useState(false);
  // State only disables the button after a re-render; the ref also blocks a second click before that.
  const running = useRef(false);

  async function run(action: () => Promise<unknown>, successMessage: string): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    try {
      await action();
      toast.success(successMessage);
      return true;
    } catch (err) {
      toastError(err);
      return false;
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { pending, run };
}
