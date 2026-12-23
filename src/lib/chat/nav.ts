"use client";
// Conversations switch without asking the server for a page: Next keeps usePathname in step with pushState.
let before: string | null = null;

export const pathOf = (id: string) => `/c/${id}`;
export function go(path: string) {
  if (location.pathname === path) return;
  before = location.pathname;
  window.history.pushState(null, "", path);
}
export function replace(path: string) {
  before = null;
  window.history.replaceState(null, "", path);
}
/** Back to wherever we came from in here. */
export function back() {
  if (before) { before = null; window.history.back(); } else replace("/");
}
/** Back to the list. Uses the browser's own step back when that is where we came from. */
export function leave() {
  if (before === "/") { before = null; window.history.back(); } else replace("/");
}
