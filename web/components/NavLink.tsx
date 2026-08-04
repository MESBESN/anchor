"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavEntry } from "./nav";

export function NavLink({ entry, onClick }: { entry: NavEntry; onClick?: () => void }) {
  const pathname = usePathname();
  const active = pathname === entry.href || pathname.startsWith(`${entry.href}/`);

  return (
    <Link
      href={entry.href}
      onClick={onClick}
      className={`nav-item${active ? " active" : ""}`}
      aria-current={active ? "page" : undefined}
    >
      {entry.icon({ size: 18 })}
      <span>{entry.label}</span>
    </Link>
  );
}
