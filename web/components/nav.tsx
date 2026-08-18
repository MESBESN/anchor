import type { ReactNode } from "react";
import {
  BookIcon,
  CheckIcon,
  IdeaIcon,
  PileIcon,
  ProfileIcon,
  QuoteIcon,
  RepeatIcon,
  SettingsIcon,
  WorkIcon,
} from "./icons";

export type NavEntry = {
  href: string;
  label: string;
  icon: (props: { size?: number }) => ReactNode;
};

/** Real, working destinations only. */
export const PRIMARY_NAV: NavEntry[] = [
  { href: "/review", label: "Review", icon: (p) => <RepeatIcon {...p} /> },
  { href: "/quotes", label: "Quotes", icon: (p) => <QuoteIcon {...p} /> },
  { href: "/lessons", label: "Lessons", icon: (p) => <BookIcon {...p} /> },
  { href: "/pile", label: "Pile", icon: (p) => <PileIcon {...p} /> },
  { href: "/habits", label: "Habits", icon: (p) => <CheckIcon {...p} /> },
  { href: "/ideas", label: "Ideas", icon: (p) => <IdeaIcon {...p} /> },
  { href: "/work", label: "Work", icon: (p) => <WorkIcon {...p} /> },
];

export const ACCOUNT_NAV: NavEntry[] = [
  { href: "/profile", label: "Profile", icon: (p) => <ProfileIcon {...p} /> },
  { href: "/settings", label: "Settings", icon: (p) => <SettingsIcon {...p} /> },
];
