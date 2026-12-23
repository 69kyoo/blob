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
    case "casino_poor": return "You don't have enough coins for that.";
    case "casino_break": return `You're taking a break until ${new Date(Number(detail)).toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" })}.`;
    case "casino_limit": return Number(detail) > 0 ? `That would go past your daily limit. You can still lose ${Number(detail).toLocaleString("en")} coins today.` : "You've reached your limit for today. Come back tomorrow.";
    case "casino_closed": return "Bets are closed for this round.";
    case "casino_table_limit": return `The most this table takes is ${Number(detail).toLocaleString("en")} coins.`;
    case "casino_wait": return "A round is being played. You're in for the next one.";
    case "casino_late": return "Too late, the table has moved on.";
    case "casino_early": return "Your next prize isn't ready yet.";
    case "casino_open": return "Finish your game in the crystal cave first.";
    case "casino_full": return "All five seats are taken this round.";
    case "casino_taken": return "Every place here is taken. Wait a moment or try another.";
    case "casino_gone": return "That offer is no longer there.";
    case "casino_blocked": return "You can't play or trade with this person.";
    case "casino_sold_out": return "Sold out. Someone who has one may trade it.";
    case "casino_dry": return "The fountain has nothing for you right now.";
    case "casino_many_trades": return "You have ten offers out already. Take one back first.";
    case "offline": return "You're offline. Reconnect and try again.";
    default: return "That didn't go through. Try again.";
  }
}
export const wait = (s: number) => (s < 60 ? `${s} seconds` : s < 120 ? "a minute" : `${Math.ceil(s / 60)} minutes`);
