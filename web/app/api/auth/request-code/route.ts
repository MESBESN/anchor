import { NextRequest, NextResponse } from "next/server";
import {
  CODE_REQUEST_LIMIT_PER_HOUR,
  CODE_TTL_MILLIS,
  generateCode,
  hashCode,
  isValidEmail,
} from "@/lib/auth";
import { countRecentCodeRequests, createVerificationCode, getOrCreateUserByEmail } from "@/lib/db";
import { sendVerificationCode } from "@/lib/email";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim() : "";

  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const recentRequests = await countRecentCodeRequests(email, 60 * 60 * 1000);
  if (recentRequests >= CODE_REQUEST_LIMIT_PER_HOUR) {
    return NextResponse.json(
      { error: "Too many codes requested. Try again in a while." },
      { status: 429 },
    );
  }

  await getOrCreateUserByEmail(email);

  const code = generateCode();
  await createVerificationCode({
    email,
    codeHash: await hashCode(email, code),
    expiresAt: new Date(Date.now() + CODE_TTL_MILLIS),
  });

  try {
    await sendVerificationCode(email, code);
  } catch {
    return NextResponse.json(
      { error: "Couldn't send the email. Check RESEND_API_KEY is configured, then try again." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
