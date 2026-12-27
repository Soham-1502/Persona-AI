/** The emails about signing up and getting back into an account. */
import { CODE_MINUTES } from "@/lib/email-codes";
import { escapeHtml, simpleEmail } from "@/lib/mailer";

const FOOTER = "You received this because this address was entered on PersonaAI.";

const codeHtml = ({ heading, intro, code, ignore }) => `
    <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f3f4f6; padding: 40px 0;">
      <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);">
        <div style="background: linear-gradient(135deg, #9067c6 0%, #df58cd 100%); padding: 35px; text-align: center;">
           <h1 style="color: #ffffff; margin: 0; font-size: 28px; font-weight: 800; letter-spacing: -0.5px;">PersonaAI</h1>
        </div>
        <div style="padding: 40px 30px; text-align: center;">
          <h2 style="color: #111827; margin-top: 0; font-size: 22px; font-weight: 700;">${escapeHtml(heading)}</h2>
          <p style="color: #4b5563; font-size: 16px; line-height: 1.6; margin-bottom: 30px;">
            Hello,<br>${escapeHtml(intro)}
          </p>

          <div style="background: linear-gradient(135deg, rgba(144, 103, 198, 0.05) 0%, rgba(223, 88, 205, 0.05) 100%); border: 2px dashed #9067c6; border-radius: 12px; padding: 30px; margin-bottom: 30px;">
            <span style="font-family: 'Courier New', Courier, monospace; font-size: 42px; font-weight: 800; letter-spacing: 12px; color: #9067c6; display: block;">${code}</span>
          </div>

          <p style="color: #6b7280; font-size: 14px; margin-bottom: 0;">
            This code is valid for <strong>${CODE_MINUTES} minutes</strong>.
            <br>For security, please do not share this code with anyone.
          </p>
        </div>
        <div style="background-color: #f9fafb; padding: 25px; text-align: center; border-top: 1px solid #f3f4f6;">
          <p style="color: #9ca3af; font-size: 12px; margin: 0;">
            ${escapeHtml(ignore)}
          </p>
          <div style="margin-top: 15px; border-top: 1px solid #f3f4f6; padding-top: 15px;">
            <p style="color: #9ca3af; font-size: 11px; margin: 0;">
              © ${new Date().getFullYear()} PersonaAI Platform. All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </div>
`;

export const resetCodeEmail = (code) => ({
  subject: `Reset your PersonaAI password: ${code}`,
  html: codeHtml({
    heading: "Account Recovery",
    intro: "We received a request to reset your password. Use the verification code below to complete the process.",
    code,
    ignore: "If you didn't request this reset, you can safely ignore this email.",
  }),
});

/** Sent in place of a reset code to an account that has no password. */
export const googleAccountEmail = () => ({
  subject: "Sign in to PersonaAI with Google",
  html: simpleEmail(
    "Your account uses Google",
    [
      "Someone asked to reset the password of your PersonaAI account. It has no password, because you sign in with Google.",
      "To get in, open PersonaAI and choose Continue with Google.",
      "If this wasn't you, you can ignore this email.",
    ],
    FOOTER,
  ),
});

export const signupCodeEmail = (code) => ({
  subject: `Your PersonaAI sign-up code: ${code}`,
  html: codeHtml({
    heading: "Confirm your email",
    intro: "Enter this code on PersonaAI to create your account.",
    code,
    ignore: "If you didn't sign up, ignore this email. No account is created without the code.",
  }),
});

/** Sent in place of a sign-up code when the address already has an account. */
export const accountExistsEmail = () => ({
  subject: "You already have a PersonaAI account",
  html: simpleEmail(
    "You already have an account",
    [
      "Someone started a new sign-up with this email address, which already has a PersonaAI account.",
      "To get in, open PersonaAI and choose Sign In. If you forgot your password, choose Forgot Password there.",
      "If this wasn't you, you can ignore this email. Nothing about your account has changed.",
    ],
    FOOTER,
  ),
});
