// Input rules that Convex's type validators can't express.
// Messages are shown to users as-is, so keep them friendly and free of internals.
// The forms call these same functions for inline errors, so UI and server can't disagree.
import { ConvexError } from "convex/values";
import { MAX_LOAN_DAYS, TEXT_LIMITS } from "./limits";

const DAY_MS = 24 * 60 * 60 * 1000;

function invalid(message: string): never {
  throw new ConvexError({ code: "INVALID_INPUT", message });
}

/** Trims, then checks the length of what is left. Returns the trimmed text to store. */
function checkText(label: string, value: string, { min, max }: { min: number; max: number }): string {
  const text = value.trim();
  if (text.length < min) {
    invalid(text.length === 0 ? `${label} is required.` : `${label} must be at least ${min} characters.`);
  }
  if (text.length > max) invalid(`${label} must be ${max} characters or fewer.`);
  return text;
}

export const toolName = (value: string) => checkText("Tool name", value, TEXT_LIMITS.toolName);
export const toolDescription = (value: string) => checkText("Description", value, TEXT_LIMITS.description);
export const removalReason = (value: string) => checkText("Removal reason", value, TEXT_LIMITS.removalReason);

/** Optional field: blank is stored as "no note". */
export const loanNote = (value: string | undefined) => checkText("Note", value ?? "", TEXT_LIMITS.note) || undefined;

/** Today's calendar day in UTC. One shared clock for server rules and the n8n reminders. */
export function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

/** True for real "YYYY-MM-DD" days; false for impossible ones such as 2026-02-30 (which Date would roll over). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Whole days from one ISO date to another. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

/** today <= start <= end, and at most 30 days counting both the first and last day. */
export function loanDates(startDate: string, endDate: string) {
  if (!isIsoDate(startDate)) invalid("Start date must be a valid date.");
  if (!isIsoDate(endDate)) invalid("End date must be a valid date.");
  if (startDate < todayUTC()) invalid("Start date can't be in the past.");
  if (endDate < startDate) invalid("End date must be on or after the start date.");
  if (daysBetween(startDate, endDate) + 1 > MAX_LOAN_DAYS) invalid(`Loans can be at most ${MAX_LOAN_DAYS} days.`);
}
