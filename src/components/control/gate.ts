import "server-only";
import { redirect } from "next/navigation";
import { getBootstrap } from "@/lib/server/bootstrap";
import { SECTIONS, allowed, openTo, type SectionKey } from "./sections";

/** Lets the request through, or sends it to the first section this person may open, or home. */
export async function gate(key?: SectionKey) {
  const b = await getBootstrap();
  if (!b) redirect("/enter");
  const first = openTo(b.access)[0];
  if (!first) redirect("/");
  if (key && !allowed(b.access, SECTIONS[key])) redirect(first.href);
}
