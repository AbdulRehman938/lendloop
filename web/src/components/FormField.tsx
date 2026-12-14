import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Spread onto the input so screen readers announce its hint and error. */
export type ControlProps = { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined };

type Props = {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  /** Shows "used/max" and turns red when over the limit. */
  count?: { used: number; max: number };
  children: (control: ControlProps) => ReactNode;
};

/** Label + control + hint, counter and error, wired together for accessibility. */
export function FormField({ id, label, error, hint, count, children }: Props) {
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`, count && `${id}-count`].filter(Boolean).join(" ");

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": describedBy || undefined })}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {count && (
        <p
          id={`${id}-count`}
          className={cn("text-right text-xs text-muted-foreground", count.used > count.max && "text-destructive")}
        >
          {count.used}/{count.max}
        </p>
      )}
    </div>
  );
}
