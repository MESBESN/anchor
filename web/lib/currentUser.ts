import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { bearerToken, SESSION_COOKIE_NAME, verifyToken } from "@/lib/auth";

/** For Server Components / Server Actions — reads the session cookie via next/headers. */
export async function getCurrentUserId(): Promise<number | null> {
  const value = cookies().get(SESSION_COOKIE_NAME)?.value;
  return verifyToken(value);
}

/**
 * For Route Handlers — accepts either the browser's session cookie or a
 * phone's long-lived `Authorization: Bearer <token>` credential. Both are
 * the same signed-token format (see lib/auth.ts), just different lifetimes.
 */
export async function resolveUserId(request: NextRequest): Promise<number | null> {
  const cookieValue = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const fromCookie = await verifyToken(cookieValue);
  if (fromCookie) return fromCookie;

  const token = bearerToken(request.headers.get("authorization"));
  return verifyToken(token);
}
