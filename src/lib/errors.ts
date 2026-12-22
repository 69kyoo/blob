export class BlobError extends Error {
  constructor(public code: string, public detail = "") { super(code); }
}

/** What went wrong and what to do about it, in plain words. */
export function explain(error: unknown): string {
  const { code, detail } = error instanceof BlobError ? error : new BlobError("unknown");
  switch (code) {
    case "rate_limited": return `That's a lot at once. Try again in ${wait(Number(detail) || 10)}.`;
    case "duplicate": return "You've sent that three times in a minute. Change it, or wait a moment.";
    case "muted": return "You're muted, so you can read but not write right now.";
    case "forbidden": return "You don't have permission to do that.";
    case "outranked": return "That's reserved for someone with a higher role than yours.";
    case "not_found": return "That's no longer there.";
    case "invalid_body": return "Messages can be up to 4,000 characters.";
    case "invalid_group": return "Groups need a name of up to 60 characters.";
    case "group_full": return `Groups can hold up to ${detail} people.`;
    case "vip_only": return "Prism and Eclipse are VIP auras.";
    case "already_reported": return "You've already reported this. A moderator will look at it.";
    case "system_role": return "Built-in roles can't be deleted.";
    case "invalid": return "Check the values and try again.";
    case "offline": return "You're offline. Reconnect and try again.";
    default: return "That didn't go through. Try again.";
  }
}
export const wait = (s: number) => (s < 60 ? `${s} seconds` : s < 120 ? "a minute" : `${Math.ceil(s / 60)} minutes`);
