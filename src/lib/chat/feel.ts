import type { Mood } from "@/components/casino/figure";

const SAYS: [Mood, RegExp][] = [
  ["laugh", /[😂🤣😹😆😄😁]|(?:^|\s)(?:ha(?:ha)+|lol|lmao|xd+)(?=$|[\s!.?])/iu], ["heart", /[❤💜💖💕🥰😍😘🫶💗💙💚🧡💛🖤]|<3/u], ["cry", /[😢😭😿🥲💔☹🙁]|(?:^|\s):'?\((?=$|\s)/u],
  ["party", /[🎉🥳🪩🎊🍾🎂]/u], ["wow", /[😮😱🤯😲🙀👀]|(?:^|\s)(?:wow|omg)(?=$|[\s!.?])/iu], ["cheer", /[👍🙌👏🔥💪🏆✨⭐]|(?:^|\s)(?:yes+|nice|great|thanks?|thank you)(?=$|[\s!.?])/iu],
  ["wave", /👋|^\s*(?:hi|hey|hello|yo|bye|good (?:morning|night|evening))(?=$|[\s!.?,])/iu],
];
/** What a message would look like on somebody's face, if anything. */
export const feelOf = (text: string): Mood | null => SAYS.find(([, r]) => r.test(text))?.[0] ?? null;
