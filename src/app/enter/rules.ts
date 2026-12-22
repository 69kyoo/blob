export const cleanCode = (raw: string) => raw.replace(/^.*invite=/i, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
export const formatCode = (code: string) => code.replace(/(.{4})(?=.)/g, "$1-");
export const cleanName = (raw: string) => raw.replace(/\s/g, "").toLowerCase();

/**
 * Rewrites what is in the box while keeping the caret after the same character.
 * React leaves the caret alone as long as the state it renders equals what is already there.
 */
export function rewrite(el: HTMLInputElement, clean: (s: string) => string, format: (s: string) => string = (s) => s) {
  const caret = el.selectionStart ?? el.value.length;
  const at = format(clean(el.value.slice(0, caret))).length;
  const next = format(clean(el.value));
  if (next !== el.value) {
    el.value = next;
    el.setSelectionRange(at, at);
  }
  return next;
}

export type Values = { code: string; username: string; password: string };
export type Name = keyof Values;

export function check(name: Name, v: Values, joining: boolean): string | null {
  if (name === "code") return !joining || cleanCode(v.code).length === 16 ? null : v.code ? "An invitation has 16 characters. This one is shorter." : "Enter your invitation code.";
  if (name === "username") {
    if (!v.username) return joining ? "Choose a username." : "Enter your username.";
    if (!joining) return null;
    if (/[^a-z0-9_]/.test(v.username)) return "Use only letters, numbers and underscores.";
    return v.username.length < 3 ? "Use at least 3 characters." : v.username.length > 20 ? "Use at most 20 characters." : null;
  }
  if (!v.password) return joining ? "Choose a password." : "Enter your password.";
  if (!joining) return null;
  if (v.password.length < 10) return "Use at least 10 characters.";
  return new TextEncoder().encode(v.password).length > 72 ? "That's too long. Use at most 72 characters." : null;
}

/** 0 to 1, and what to say about it. A rough guess, worded as one. */
export function strength(password: string, username: string): { level: number; text: string } {
  const n = password.length;
  if (!n) return { level: 0, text: "At least 10 characters" };
  if (n < 10) return { level: (n / 10) * 0.45, text: n === 9 ? "1 more character" : `${10 - n} more characters` };
  const low = password.toLowerCase();
  const guessable = new Set(low).size < 6 || (username.length > 2 && low.includes(username)) || /password|qwert|asdf|letmein|12345|abcde|iloveyou|blob/.test(low);
  if (guessable) return { level: 0.5, text: "Long enough, but easy to guess" };
  return n >= 15 ? { level: 1, text: "Strong" } : { level: 0.72, text: "Good. A few more words would make it stronger" };
}
