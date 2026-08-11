import { getUserById } from "@/lib/db";

/**
 * Who may see the diagnostics.
 *
 * The admin surface reads one account's own schedule state, so this is a
 * visibility gate rather than a privilege boundary: nothing behind it can
 * write, and nothing behind it can read another account. It is checked on the
 * server on every request rather than hidden in the nav, because a hidden link
 * is not a check.
 */
const DEFAULT_ADMIN_EMAILS = ["emin.sari1505@gmail.com"];

function adminEmails(): string[] {
  const configured = process.env.ANCHOR_ADMIN_EMAILS;
  const list = configured ? configured.split(",") : DEFAULT_ADMIN_EMAILS;
  return list.map((email) => email.trim().toLowerCase()).filter(Boolean);
}

export async function isAdmin(userId: number): Promise<boolean> {
  const user = await getUserById(userId);
  if (!user?.email) return false;
  return adminEmails().includes(user.email.toLowerCase());
}
