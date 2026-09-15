import Link from "next/link";
import { ACCOUNT_NAV, PRIMARY_NAV } from "./nav";
import { NavLink } from "./NavLink";
import { PlusIcon } from "./icons";
import { LogoutButton } from "./LogoutButton";

export function Sidebar() {
  return (
    <aside className="sidebar shell-sidebar" aria-label="Primary">
      <Link href="/lessons" className="sidebar-brand">
        <span className="sidebar-brand-mark" aria-hidden="true">
          A
        </span>
        <span className="text-brand">Anchor</span>
      </Link>

      <Link href="/add" className="btn btn-primary btn-block">
        <PlusIcon size={16} />
        New entry
      </Link>

      <nav className="sidebar-nav" aria-label="Sections">
        {PRIMARY_NAV.map((entry) => (
          <NavLink key={entry.href} entry={entry} />
        ))}
      </nav>

      <div className="sidebar-spacer" />

      <nav className="sidebar-nav" aria-label="Account">
        {ACCOUNT_NAV.map((entry) => (
          <NavLink key={entry.href} entry={entry} />
        ))}
      </nav>

      <div className="sidebar-footer">
        <LogoutButton variant="nav" />
      </div>
    </aside>
  );
}
