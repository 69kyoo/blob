import type { Access, Permission } from "@/lib/types";

export type Section = { href: string; label: string; needs: Permission; minRank?: number };

/** In the order they appear. The database enforces every one of these again. */
export const SECTIONS = {
  overview: { href: "/control", label: "Overview", needs: "users.read" },
  members: { href: "/control/members", label: "Members", needs: "users.read" },
  invitations: { href: "/control/invitations", label: "Invitations", needs: "invitations.manage" },
  reports: { href: "/control/reports", label: "Reports", needs: "reports.review" },
  activity: { href: "/control/activity", label: "Activity", needs: "moderation.restrict" },
  roles: { href: "/control/roles", label: "Roles", needs: "roles.manage", minRank: 80 },
  settings: { href: "/control/settings", label: "Settings", needs: "settings.manage" },
  log: { href: "/control/log", label: "Log", needs: "audit.read" },
} satisfies Record<string, Section>;
export type SectionKey = keyof typeof SECTIONS;

export const allowed = (a: Access, s: Section) => a.active && a.permissions.includes(s.needs) && a.rank >= (s.minRank ?? 0);
export const openTo = (a: Access): Section[] => Object.values<Section>(SECTIONS).filter((s) => allowed(a, s));
