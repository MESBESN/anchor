"use client";

import { useRouter } from "next/navigation";
import { LogOutIcon } from "./icons";
import { Button } from "./Button";

export function LogoutButton({ variant = "button" }: { variant?: "button" | "nav" }) {
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  if (variant === "nav") {
    return (
      <button className="nav-item" onClick={logout} type="button">
        <LogOutIcon size={18} />
        <span>Sign out</span>
      </button>
    );
  }

  return (
    <Button variant="ghost" onClick={logout} icon={<LogOutIcon size={16} />}>
      Sign out
    </Button>
  );
}
