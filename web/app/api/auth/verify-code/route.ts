import { NextRequest, NextResponse } from "next/server";
import {
  CODE_MAX_ATTEMPT_COUNT,
  codeMatches,
  createPhoneToken,
  createWebSessionToken,
  isValidEmail,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";
import {
  consumeCode,
  getOrCreateUserByEmail,
  incrementCodeAttempts,
  latestActiveCode,
  markEmailVerified,
} from "@/lib/db";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  // The phone app passes this so it gets a long-lived token back instead of
  // (only) a cookie — same verification, different credential lifetime.
  const forPhone = body?.client === "phone";

  if (!isValidEmail(email) || !code) {
    return NextResponse.json({ error: "Enter the code you were emailed." }, { status: 400 });
  }

  const record = await latestActiveCode(email);
  if (!record) {
    return NextResponse.json({ error: "That code has expired. Request a new one." }, { status: 400 });
  }
  if (record.attempts >= CODE_MAX_ATTEMPT_COUNT) {
    return NextResponse.json({ error: "Too many attempts. Request a new code." }, { status: 429 });
  }

  const matches = await codeMatches(email, code, record.code_hash);
  if (!matches) {
    await incrementCodeAttempts(record.id);
    return NextResponse.json({ error: "That code doesn't match." }, { status: 401 });
  }

  await consumeCode(record.id);
  const user = await getOrCreateUserByEmail(email);
  if (!user.email_verified) {
    await markEmailVerified(user.id);
  }

  const response = NextResponse.json({
    ok: true,
    user: { email: user.email },
    ...(forPhone ? { token: await createPhoneToken(user.id) } : {}),
  });

  const sessionToken = await createWebSessionToken(user.id);
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
  });
  return response;
}
