import type { ReactNode } from "react";
import {
  BookIcon,
  CheckIcon,
  GoalIcon,
  IdeaIcon,
  LibraryIcon,
  PeopleIcon,
  PileIcon,
  ProfileIcon,
  QuoteIcon,
  RepeatIcon,
  SettingsIcon,
  TargetIcon,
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
  // Books sits beside Ideas rather than among Review, Quotes and Lessons:
  // those are surfaces Anchor brings back to you, and these two are where
  // material comes in.
  { href: "/books", label: "Books", icon: (p) => <LibraryIcon {...p} /> },
  { href: "/work", label: "Work", icon: (p) => <WorkIcon {...p} /> },
  // Goals sits after Work: Work is the week's jobs, Goals is the long road
  // those weeks are spent on.
  { href: "/goals", label: "Goals", icon: (p) => <TargetIcon {...p} /> },
  // Ladders are the earlier shape of goals: fifty ranked steps, no total.
  // They kept their own page when roadmaps took /goals.
  { href: "/ladders", label: "Ladders", icon: (p) => <GoalIcon {...p} /> },
  // People sits last among the writing surfaces. Entries look backward,
  // Habits and Work look forward, and this one looks sideways -- at the
  // people the rest of it happens among.
  { href: "/people", label: "People", icon: (p) => <PeopleIcon {...p} /> },
];

export const ACCOUNT_NAV: NavEntry[] = [
  { href: "/profile", label: "Profile", icon: (p) => <ProfileIcon {...p} /> },
  { href: "/settings", label: "Settings", icon: (p) => <SettingsIcon {...p} /> },
];
