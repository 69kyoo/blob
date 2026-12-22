export type Piece = string | { href: string; text: string };

/** Splits text into plain parts and http(s) links. Anything the URL parser rejects stays text. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let from = 0;
  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"'`]+/gi)) {
    let raw = match[0].replace(/[.,;:!?…*_~]+$/, "");
    while (raw.endsWith(")") && raw.split(")").length > raw.split("(").length) raw = raw.slice(0, -1).replace(/[.,;:!?]+$/, "");
    let url: URL;
    try { url = new URL(raw); } catch { continue; }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) continue;
    if (match.index > from) out.push(text.slice(from, match.index));
    out.push({ href: url.href, text: raw });
    from = match.index + raw.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
