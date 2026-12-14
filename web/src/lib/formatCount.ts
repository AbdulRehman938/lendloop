import { LIST_LIMIT } from "../../convex/lib/limits";

/** The server stops counting at LIST_LIMIT, so a full count is shown as "200+". */
export function formatCount(count: number): string {
  return count >= LIST_LIMIT ? `${LIST_LIMIT}+` : String(count);
}
