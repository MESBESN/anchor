"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Sidebar } from "./Sidebar";
import { ACCOUNT_NAV, PRIMARY_NAV } from "./nav";
import { NavLink } from "./NavLink";
import { IconButton } from "./Button";
import { LogoutButton } from "./LogoutButton";
import { BannerProvider } from "./Banner";
import { CloseIcon, MenuIcon, PlusIcon } from "./icons";

export function AppShell({ children }: { children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    closeButtonRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [drawerOpen]);

  function closeDrawer() {
    setDrawerOpen(false);
    menuButtonRef.current?.focus();
  }

  return (
    <BannerProvider>
    <div className="shell">
      <Sidebar />

      <div className="mobile-topbar">
        <IconButton
          ref={menuButtonRef}
          label="Open navigation"
          icon={<MenuIcon />}
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
        />
        <Link href="/lessons" className="text-brand">
          Anchor
        </Link>
        <Link href="/add" className="btn btn-primary" aria-label="New entry">
          <PlusIcon size={16} />
          New
        </Link>
      </div>

      {drawerOpen && (
        <>
          <div className="drawer-overlay" onClick={closeDrawer} />
          <div className="drawer" role="dialog" aria-modal="true" aria-label="Navigation">
            <div className="drawer-header">
              <span className="text-brand">Anchor</span>
              <IconButton ref={closeButtonRef} label="Close navigation" icon={<CloseIcon />} onClick={closeDrawer} />
            </div>

            <nav className="sidebar-nav" aria-label="Sections">
              {PRIMARY_NAV.map((entry) => (
                <NavLink key={entry.href} entry={entry} onClick={closeDrawer} />
              ))}
            </nav>

            <nav className="sidebar-nav" aria-label="Account">
              {ACCOUNT_NAV.map((entry) => (
                <NavLink key={entry.href} entry={entry} onClick={closeDrawer} />
              ))}
            </nav>

            <div className="sidebar-spacer" />

            <div className="sidebar-footer">
              <LogoutButton variant="nav" />
            </div>
          </div>
        </>
      )}

      <main className="shell-main">
        <div className="shell-main-inner">{children}</div>
      </main>
    </div>
    </BannerProvider>
  );
}
