import { ConvexError } from "convex/values";
import { toast } from "sonner";

const FALLBACK = "Something went wrong";

/** Only ConvexError messages are written for users; any other error may contain internals. */
export function errorMessage(err: unknown): string {
  if (!(err instanceof ConvexError)) return FALLBACK;
  const data: unknown = err.data;
  if (typeof data !== "object" || data === null || !("message" in data)) return FALLBACK;
  return typeof data.message === "string" ? data.message : FALLBACK;
}

export function toastError(err: unknown) {
  toast.error(errorMessage(err));
}

/** Runs one of the server's validators (convex/lib/validate.ts) and returns its message, if any. */
export function validationError(validate: () => unknown): string | undefined {
  try {
    validate();
    return undefined;
  } catch (err) {
    return errorMessage(err);
  }
}
