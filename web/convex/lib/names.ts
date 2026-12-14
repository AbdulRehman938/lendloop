/** Emails greet people by first name only, so full names aren't sent to n8n. */
export function firstName(displayName: string): string {
  return displayName.split(" ")[0];
}
