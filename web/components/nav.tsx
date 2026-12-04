import type { ReactNode } from "react";
import {
  BookIcon,
  CalendarIcon,
  CheckIcon,
  GoalIcon,
  IdeaIcon,
  LibraryIcon,
  NoteIcon,
  PeopleIcon,
  ProfileIcon,
  RepeatIcon,
  SettingsIcon,
  TargetIcon,
  WalletIcon,
  WardrobeIcon,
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
  { href: "/lessons", label: "Lessons", icon: (p) => <BookIcon {...p} /> },
  { href: "/habits", label: "Habits", icon: (p) => <CheckIcon {...p} /> },
  { href: "/ideas", label: "Ideas", icon: (p) => <IdeaIcon {...p} /> },
  // Books sits beside Ideas rather than among Review and Lessons:
  // those are surfaces Anchor brings back to you, and these two are where
  // material comes in.
  { href: "/books", label: "Books", icon: (p) => <LibraryIcon {...p} /> },
  // Notes is where your own thoughts on any field live, checked against
  // three AI perspectives and linked out to YouTube topics.
  { href: "/notes", label: "Notes", icon: (p) => <NoteIcon {...p} /> },
  { href: "/work", label: "Work", icon: (p) => <WorkIcon {...p} /> },
  // The calendar sits beside Work: Work says what the week is for, the
  // calendar says which hour each piece of it goes in.
  { href: "/calendar", label: "Calendar", icon: (p) => <CalendarIcon {...p} /> },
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
  // Money is the phone's third tab, shown here too: the same records, edited
  // from either side.
  { href: "/money", label: "Money", icon: (p) => <WalletIcon {...p} /> },
  // Wardrobe sits last: your private 3D Twin and real garments, connected to
  // the Jar when you want to test something before buying.
  { href: "/wardrobe", label: "Wardrobe", icon: (p) => <WardrobeIcon {...p} /> },
];

export const ACCOUNT_NAV: NavEntry[] = [
  { href: "/profile", label: "Profile", icon: (p) => <ProfileIcon {...p} /> },
  { href: "/settings", label: "Settings", icon: (p) => <SettingsIcon {...p} /> },
];
