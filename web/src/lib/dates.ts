const format = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC", // ISO days are parsed as UTC; formatting in local time could show the day before
});

/** "2026-06-15", "2026-06-20" -> "Jun 15 – 20, 2026" */
export function formatDateRange(startDate: string, endDate: string): string {
  return format.formatRange(new Date(startDate), new Date(endDate));
}
