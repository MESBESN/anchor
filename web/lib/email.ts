import { Resend } from "resend";

function client(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  return new Resend(key);
}

export async function sendVerificationCode(email: string, code: string): Promise<void> {
  const from = process.env.RESEND_FROM_EMAIL ?? "Anchor <onboarding@resend.dev>";
  const { error } = await client().emails.send({
    from,
    to: email,
    subject: `${code} is your Anchor code`,
    text: `Your verification code is ${code}. It expires in 10 minutes.\n\nIf you didn't request this, you can ignore this email.`,
    html: `
      <div style="font-family: -apple-system, sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
        <p style="font-size: 14px; color: #444;">Your Anchor verification code:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 0.08em; margin: 12px 0;">${code}</p>
        <p style="font-size: 13px; color: #888;">This code expires in 10 minutes. If you didn't request it, you can ignore this email.</p>
      </div>
    `,
  });
  if (error) {
    throw new Error(`Resend failed to send: ${error.message}`);
  }
}
