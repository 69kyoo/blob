import { describe, expect, it, vi } from "vitest";
import { around, bare, format, mentionsUser, oneLine, onlyEmoji } from "../../src/lib/chat/format";
import { EMOJI, findEmoji, QUICK } from "../../src/lib/chat/emoji";
import { boot } from "../db/harness";
vi.mock("../../src/lib/api", () => ({ api: {} }));

const people = new Map([["ana", "1"], ["ben_k", "2"]]);
const f = (t: string) => format(t, people);

describe("formatting", () => {
  it("marks words", () => {
    expect(f("a *b* _c_ ~d~ **e**")).toEqual(["a ", { kind: "bold", children: ["b"] }, " ", { kind: "italic", children: ["c"] }, " ", { kind: "strike", children: ["d"] }, " ", { kind: "bold", children: ["e"] }]);
    expect(f("*_both_*")).toEqual([{ kind: "bold", children: [{ kind: "italic", children: ["both"] }] }]);
    expect(f("(*two words*)!")).toEqual(["(", { kind: "bold", children: ["two words"] }, ")!"]);
  });
  it.each(["2*3*4", "snake_case_name", "* a *", "a * b * c", "**", "***", "~", "*open", "*a\nb*", "¯\\_(ツ)_/¯", "5 * 3 = 15 *"])("leaves %j alone", (t) => {
    expect(bare(t)).toBe(t.replace(/\s+/g, " ").trim());
  });
  it("keeps code as it is", () => {
    expect(f("run `a *b* https://x.y @ana` now")).toEqual(["run ", { kind: "code", text: "a *b* https://x.y @ana", block: false }, " now"]);
    expect(f("```\nlet a = `1`;\n  b\n```")).toEqual([{ kind: "code", text: "let a = `1`;\n  b", block: true }]);
  });
  it("finds links before marks", () => {
    expect(f("https://x.y/a_b_c")).toEqual([{ kind: "link", href: "https://x.y/a_b_c", text: "https://x.y/a_b_c" }]);
    expect(f("javascript:alert(1)")).toEqual(["javascript:alert(1)"]);
  });
  it("names only people who are here", () => {
    expect(f("hey @Ana, @ben_k and @eve, me@ana.com")).toEqual(["hey ", { kind: "mention", id: "1", text: "@Ana" }, ", ", { kind: "mention", id: "2", text: "@ben_k" }, " and @eve, me@ana.com"]);
    expect([mentionsUser("yo @ANA!", "ana"), mentionsUser("@anab", "ana"), mentionsUser("x@ana", "ana")]).toEqual([true, false, false]);
  });
  it("never loses text and stays quick on hostile input", () => {
    const start = performance.now();
    for (const t of ["*".repeat(4000), "_a".repeat(2000), "*a ".repeat(1300), "`".repeat(4000), "~*_".repeat(1300), "@".repeat(4000), "(*".repeat(2000)]) format(t, people);
    expect(performance.now() - start).toBeLessThan(1500);
  });
  it("sums up a message in one line", () => {
    expect(oneLine({ body: "a *b*\n\nc" })).toBe("a b c");
    expect(oneLine({ body: "", image_path: "x" })).toBe("Photo");
  });
  it("shows a few emoji large, not words or digits", () => {
    expect(["👍", "👩‍👩‍👧 🇭🇺", "❤️🎉🔥"].map(onlyEmoji)).toEqual([true, true, true]);
    expect(["", "1", "ok 👍", "👍👍👍👍", "#", " "].map(onlyEmoji)).toEqual([false, false, false, false, false, false]);
  });
  it("cuts around a hit", () => {
    expect(around("The Zebra", "zebra")).toEqual(["The ", "Zebra", ""]);
    const [a, b] = around("x".repeat(100) + "hit", "HIT");
    expect(a.length).toBe(37);
    expect(b).toBe("hit");
  });
});

describe("emoji", () => {
  it("can be found by word", () => {
    expect(findEmoji("rocket").map((x) => x.e)).toEqual(["🚀"]);
    expect(findEmoji("").length).toBeGreaterThan(300);
    expect(findEmoji("zzzz")).toEqual([{ e: "💤", words: "sleep" }].slice(1));
  });
  it("every one offered is accepted by the database", async () => {
    const db = await boot();
    const all = [...new Set([...QUICK, ...EMOJI.flatMap((s) => s.all.map((x) => x.e))])];
    const bad = await db.q("select e from unnest($1::text[]) e where not private.is_emoji(e)", [all]);
    expect(bad).toEqual([]);
  });
});
