import nodemailer from "nodemailer";
import { safeError } from "@/lib/safe-error";

export function mailConfigured() {
  return Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);
}

/** Sends one email. Throws if it could not be sent. */
export async function sendMail(mail) {
  if (!mailConfigured()) throw new Error("EMAIL_USER or EMAIL_PASS is not set");
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });
  await transporter.sendMail({ from: `"PersonaAI Support" <${process.env.EMAIL_USER}>`, ...mail });
}

export function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}

/** A simple branded email. `lines` are plain text and are escaped here. */
export function simpleEmail(heading, lines, footer = "You can change these emails in Settings in PersonaAI.") {
  return `
    <div style="font-family: 'Segoe UI', Tahoma, sans-serif; background: #f3f4f6; padding: 40px 0;">
      <div style="max-width: 500px; margin: 0 auto; background: #fff; border-radius: 16px; overflow: hidden;">
        <div style="background: #9067c6; padding: 24px; text-align: center; color: #fff; font-size: 24px; font-weight: 800;">PersonaAI</div>
        <div style="padding: 30px; color: #374151; font-size: 16px; line-height: 1.6;">
          <h2 style="margin-top: 0; color: #111827;">${escapeHtml(heading)}</h2>
          ${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}
        </div>
        <div style="padding: 20px; text-align: center; color: #9ca3af; font-size: 12px;">${escapeHtml(footer)}</div>
      </div>
    </div>`;
}

/** Emails the user about a change to their account, if they want that. Never throws. */
export async function sendAccountAlert(user, heading, lines) {
  if (user.settings?.accountEmails === false || !mailConfigured()) return;
  try {
    await sendMail({ to: user.email, subject: `PersonaAI: ${heading}`, html: simpleEmail(heading, lines) });
  } catch (error) {
    console.error("Account alert could not be sent:", safeError(error));
  }
}
