import { NextRequest, NextResponse } from "next/server";
import {
  checkPasscode,
  createSessionCookieValue,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const passcode = body?.passcode ?? null;

  if (!checkPasscode(passcode)) {
    return NextResponse.json({ error: "Wrong passcode" }, { status: 401 });
  }

  const cookieValue = await createSessionCookieValue();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
  });
  return response;
}
