/** Sends the code that confirms the email address of a new account. */
import { randomBytes } from "node:crypto";
import { ApiError } from "@/lib/api";
import { accountExistsEmail, signupCodeEmail } from "@/lib/auth-emails";
import { CODE_MINUTES, createCode, hashCode } from "@/lib/email-codes";
import { mailConfigured, sendMail } from "@/lib/mailer";
import User from "@/models/User";
import { safeError } from "@/lib/safe-error";

const isDev = () => process.env.NODE_ENV === "development";

/** Password sign-up needs email. Under `npm run dev` the code is printed instead. */
export function requireEmailSetUp() {
  if (mailConfigured() || isDev()) return;
  console.error("Sign-up: EMAIL_USER or EMAIL_PASS is not set.");
  throw new ApiError(503, "Sign-up is not available right now. Please try again later.");
}

/** Gives `pending` a new code, saves it and emails it. */
export async function emailSignupCode(pending) {
  const taken = await User.exists({ email: pending.email });
  const code = createCode();
  // For an address that has an account, no code can match. The email says how to get in instead,
  // and the reply in the browser is the same as for a new address.
  pending.codeHash = hashCode(taken ? randomBytes(32).toString("hex") : code);
  pending.codeExpires = new Date(Date.now() + CODE_MINUTES * 60 * 1000);
  pending.attempts = 0;
  await pending.save();

  if (!mailConfigured()) {
    // Only reached in development, see requireEmailSetUp()
    console.log(
      taken
        ? `Sign-up: ${pending.email} already has an account, so there is no code.`
        : `Sign-up code for ${pending.email}: ${code}`,
    );
    return;
  }

  try {
    await sendMail({ to: pending.email, ...(taken ? accountExistsEmail() : signupCodeEmail(code)) });
  } catch (error) {
    console.error("Sign-up: email could not be sent:", safeError(error));
    if (isDev()) throw new ApiError(502, `Email could not be sent: ${error.message}`);
  }
}
