import type { Theme } from "./types";

/** Applies a theme now and remembers it for the server's next first paint. */
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = `blob_theme=${theme}; path=/; max-age=31536000; samesite=lax`;
}
