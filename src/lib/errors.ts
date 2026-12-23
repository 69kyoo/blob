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
    case "blocked": return "You can't message this person.";
    case "too_many_reactions": return "That's as many reactions as fit here.";
    case "too_many_pins": return "30 messages are pinned already. Unpin one first.";
    case "bad_image": return "That file can't be used. Choose a picture of up to 25 MB.";
    case "upload_failed": return "The photo didn't upload. You can send 40 photos a day.";
    case "invalid": return "Check the values and try again.";
    case "offline": return "You're offline. Reconnect and try again.";
    default: return "That didn't go through. Try again.";
  }
}
export const wait = (s: number) => (s < 60 ? `${s} seconds` : s < 120 ? "a minute" : `${Math.ceil(s / 60)} minutes`);
