import type { ReactNode } from "react";
import {
  BookIcon,
  CalendarIcon,
  CheckIcon,
  PeopleIcon,
  ProfileIcon,
  RepeatIcon,
  SettingsIcon,
  TargetIcon,
  WalletIcon,
  WardrobeIcon,
} from "./icons";

export type NavEntry = {
  href: string;
  label: string;
  icon: (props: { size?: number }) => ReactNode;
};

/** Real, working destinations only. */
export const PRIMARY_NAV: NavEntry[] = [
  { href: "/review", label: "Review", icon: (p) => <RepeatIcon {...p} /> },
  { href: "/lessons", label: "Lessons", icon: (p) => <BookIcon {...p} /> },
  { href: "/habits", label: "Habits", icon: (p) => <CheckIcon {...p} /> },
  // Goals is one tab now: themes, each a roadmap with its books, videos and
  // tests. Ideas, Books, Work and Ladders were folded into it (their URLs
  // redirect here; see next.config.mjs).
  { href: "/goals", label: "Goals", icon: (p) => <TargetIcon {...p} /> },
  { href: "/calendar", label: "Calendar", icon: (p) => <CalendarIcon {...p} /> },
  // People looks sideways, at the people the rest of it happens among.
  { href: "/people", label: "People", icon: (p) => <PeopleIcon {...p} /> },
  // Money is the phone's third tab, shown here too.
  { href: "/money", label: "Money", icon: (p) => <WalletIcon {...p} /> },
  // Wardrobe: your private 3D Twin and real garments.
  { href: "/wardrobe", label: "Wardrobe", icon: (p) => <WardrobeIcon {...p} /> },
];

export const ACCOUNT_NAV: NavEntry[] = [
  { href: "/profile", label: "Profile", icon: (p) => <ProfileIcon {...p} /> },
  { href: "/settings", label: "Settings", icon: (p) => <SettingsIcon {...p} /> },
];
