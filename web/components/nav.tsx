import type { ReactNode } from "react";
import { BookIcon, ProfileIcon, QuoteIcon, SettingsIcon } from "./icons";

export type NavEntry = {
  href: string;
  label: string;
  icon: (props: { size?: number }) => ReactNode;
};

/** Real, working destinations only — see redesign notes on why Review/Schedule aren't here yet. */
export const PRIMARY_NAV: NavEntry[] = [
  { href: "/quotes", label: "Quotes", icon: (p) => <QuoteIcon {...p} /> },
  { href: "/lessons", label: "Lessons", icon: (p) => <BookIcon {...p} /> },
];

export const ACCOUNT_NAV: NavEntry[] = [
  { href: "/profile", label: "Profile", icon: (p) => <ProfileIcon {...p} /> },
  { href: "/settings", label: "Settings", icon: (p) => <SettingsIcon {...p} /> },
];
