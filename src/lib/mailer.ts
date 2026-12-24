/**
 * Transactional email. Providers are configured through env vars:
 *   EMAIL_PROVIDER=resend  + RESEND_API_KEY
 *   EMAIL_PROVIDER=smtp    + SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD
 * When no provider credential exists the message is written to the
 * `email_outbox` table (status=simulated) and surfaced in the Admin Command
 * Center -> Communication -> Email outbox, so flows stay fully testable and we
 * never pretend an integration succeeded.
 */
import { db } from "@/db";
import { emailOutbox } from "@/db/schema";
import { config } from "./config";

export type MailMessage = {
  to: string;
  subject: string;
  body: string;
  template: string;
  userId?: string | null;
};

export async function sendEmail(message: MailMessage): Promise<{ status: string; provider: string }> {
  const provider = config.email.provider;
  let status: "sent" | "failed" | "simulated" = "simulated";
  let error: string | null = null;

  if (provider === "resend" && config.email.resendApiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.email.resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: config.email.from,
          to: [message.to],
          subject: message.subject,
          html: wrapHtml(message.subject, message.body),
        }),
      });
      if (!res.ok) throw new Error(`Resend responded ${res.status}`);
      status = "sent";
    } catch (e) {
      status = "failed";
      error = e instanceof Error ? e.message : String(e);
    }
  } else if (provider === "smtp" && config.email.smtp.host) {
    // SMTP transport is documented in DEPLOYMENT.md; wire `nodemailer` here.
    status = "failed";
    error = "SMTP transport not installed in this runtime; set EMAIL_PROVIDER=resend or install nodemailer.";
  }

  await db.insert(emailOutbox).values({
    toEmail: message.to,
    subject: message.subject,
    body: message.body,
    template: message.template,
    userId: message.userId ?? null,
    status,
    provider: status === "simulated" ? "outbox" : provider,
    error,
    sentAt: status === "sent" ? new Date() : null,
  });

  if (status !== "sent") {
    console.info(`[rjnx:mail] ${message.template} -> ${message.to} (${status})`);
  }
  return { status, provider: status === "simulated" ? "outbox" : provider };
}

function wrapHtml(subject: string, body: string) {
  const paragraphs = body
    .split("\n")
    .filter(Boolean)
    .map((line) =>
      line.startsWith("http")
        ? `<p><a href="${line}" style="color:#9b55ff">${line}</a></p>`
        : `<p style="color:#e6e8ef">${line}</p>`,
    )
    .join("");
  return `<div style="background:#05060a;padding:32px;font-family:Inter,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#0b0d14;border:1px solid #1c2130;border-radius:16px;padding:28px">
    <p style="letter-spacing:.2em;color:#9b55ff;font-size:12px;margin:0">RJNX GAMING ESPORTS</p>
    <h1 style="color:#fff;font-size:22px;margin:12px 0 16px">${subject}</h1>
    ${paragraphs}
    <p style="color:#6b7280;font-size:12px;margin-top:24px">PLAY. COMPETE. CONQUER. — BE SAVAGE. NOT AVERAGE.</p>
  </div></div>`;
}

export const mailTemplates = {
  verifyEmail: (username: string, link: string) => ({
    subject: "Verify your RJNX GAMING ESPORTS account",
    body: [
      `Welcome ${username} — your arena account is almost ready.`,
      `Confirm your email address to unlock tournament registration and ranked matches.`,
      link,
      `This link expires in 24 hours. If you did not create an account, ignore this message.`,
    ].join("\n"),
  }),
  resetPassword: (username: string, link: string) => ({
    subject: "Reset your RJNX GAMING ESPORTS password",
    body: [
      `Hi ${username}, we received a password reset request.`,
      link,
      `The link expires in 60 minutes. Never share it with anyone — RJNX staff will never ask for it.`,
    ].join("\n"),
  }),
  accountSuspended: (username: string, reason: string) => ({
    subject: "Your RJNX GAMING ESPORTS account was suspended",
    body: [
      `Hi ${username}, your account has been suspended by the competition integrity team.`,
      `Reason: ${reason}`,
      `You can appeal by replying to this email or contacting ${config.brand.supportEmail}.`,
    ].join("\n"),
  }),
  announcement: (title: string, body: string) => ({
    subject: `RJNX Announcement: ${title}`,
    body,
  }),
};
