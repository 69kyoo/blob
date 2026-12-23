import { pieces } from "./links";

export type Node =
  | string
  | { kind: "link"; href: string; text: string }
  | { kind: "bold" | "italic" | "strike"; children: Node[] }
  | { kind: "code"; text: string; block: boolean }
  | { kind: "mention"; id: string; text: string };

const MARKS = { "**": "bold", "*": "bold", _: "italic", "~~": "strike", "~": "strike" } as const;
// a mark opens at the start of a word and closes at the end of one, so 2*3*4 and snake_case_names stay as they are
const EMPHASIS = /(^|[\s([{"'“,.;:!?*_~-])(\*\*|~~|[*_~])(?=\S)(?!\2)([^\n]*?\S)(?<!\2)\2(?=$|[\s)\]}"'”,.;:!?*_~-])/u;

/** Text as a tree: code, links, *bold*, _italic_, ~struck~ and @names of people who are here. Never HTML. */
export function format(text: string, people: ReadonlyMap<string, string> = new Map()): Node[] {
  const out: Node[] = [];
  let from = 0;
  for (const m of text.matchAll(/```\n?([\s\S]+?)\n?```|`([^`\n]+)`/g)) {
    if (m.index > from) out.push(...plain(text.slice(from, m.index), people));
    out.push({ kind: "code", text: m[1] ?? m[2]!, block: m[1] !== undefined });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push(...plain(text.slice(from), people));
  return out;
}
function plain(text: string, people: ReadonlyMap<string, string>): Node[] {
  return pieces(text).flatMap((p): Node[] => (typeof p === "string" ? emphasis(p, people) : [{ kind: "link", ...p }]));
}
function emphasis(text: string, people: ReadonlyMap<string, string>, depth = 0): Node[] {
  const out: Node[] = [];
  let rest = text;
  for (let m = depth < 3 ? EMPHASIS.exec(rest) : null; m; m = EMPHASIS.exec(rest)) {
    const before = rest.slice(0, m.index) + m[1];
    if (before) out.push(...mentions(before, people));
    out.push({ kind: MARKS[m[2] as keyof typeof MARKS], children: emphasis(m[3]!, people, depth + 1) });
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) out.push(...mentions(rest, people));
  return out;
}
function mentions(text: string, people: ReadonlyMap<string, string>): Node[] {
  if (!people.size || !text.includes("@")) return [text];
  const out: Node[] = [];
  let from = 0;
  for (const m of text.matchAll(/(?<![\w@])@([a-z0-9_]+)/gi)) {
    const id = people.get(m[1]!.toLowerCase());
    if (!id) continue;
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push({ kind: "mention", id, text: m[0] });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
export const mentionsUser = (body: string, username: string) => new RegExp(`(?<![\\w@])@${username}(?![a-z0-9_])`, "i").test(body);

/** The same text without its marks, for one-line previews. */
export function bare(text: string): string {
  const walk = (nodes: Node[]): string => nodes.map((n) => typeof n === "string" ? n : "children" in n ? walk(n.children) : n.text).join("");
  return walk(format(text)).replace(/\s+/g, " ").trim();
}
/** What a message says in one line, a photo without words included. */
export const oneLine = (m: { body: string; image_path?: string | null; image_width?: number | null }, max = 160) =>
  bare(m.body.slice(0, max * 2)).slice(0, max) || (m.image_path || m.image_width ? "Photo" : "");

const splitter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter() : null;
/** One to three emoji and nothing else are shown large. */
export function onlyEmoji(text: string): boolean {
  if (!splitter || !text || text.length > 40 || !/^[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f\u20e3\u{E0020}-\u{E007F}\s]+$/u.test(text)) return false;
  const n = [...splitter.segment(text.replace(/\s/g, ""))].length;
  return n > 0 && n <= 3;
}

/** The part of a long message around what was searched for. */
export function around(body: string, term: string): [string, string, string] {
  const line = body.replace(/\s+/g, " "), at = line.toLowerCase().indexOf(term.toLowerCase().replace(/\s+/g, " "));
  if (at < 0) return [line.slice(0, 120), "", ""];
  const from = Math.max(0, at - 36);
  return [(from ? "…" : "") + line.slice(from, at), line.slice(at, at + term.length), line.slice(at + term.length, at + term.length + 110)];
}
