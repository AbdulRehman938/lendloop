"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { usePendingAction } from "@/hooks/usePendingAction";

type Props = Omit<ComponentProps<typeof Button>, "onClick" | "disabled"> & {
  action: () => Promise<unknown>;
  successMessage: string;
  pendingLabel: string;
};

/** A button that runs one server action, with a pending label, double-click guard and toasts. */
export function ActionButton({ action, successMessage, pendingLabel, children, ...props }: Props) {
  const { pending, run } = usePendingAction();
  return (
    <Button {...props} disabled={pending} onClick={() => run(action, successMessage)}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
