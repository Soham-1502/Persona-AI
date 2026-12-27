import assert from "node:assert/strict";
import { test } from "node:test";
import { api, db, googleTokens, load, logs, mails, newNetwork, newUser, setMailError, timing, together, User } from "./helpers/app.mjs";

const login = (email, password, extra = {}, headers = {}) =>
  api("POST", "auth/login", { body: { email, password, ...extra }, headers });
const google = (credential) => api("POST", "auth/google", { body: { credential } });
const askForCode = (email, headers = newNetwork()) => api("POST", "auth/forgot-password", { body: { email }, headers });
const reset = (email, otp, newPassword, headers = newNetwork()) =>
  api("POST", "auth/verify-reset-otp", { body: { email, otp, newPassword }, headers });
const lastCode = () => mails.at(-1).subject.match(/\d{6}/)[0];
const signUp = (username, extra = {}, headers = newNetwork()) =>
  api("POST", "auth/register", {
    body: { username, email: `${username}@example.com`, password: "password1", firstName: "Si", lastName: "Gnup", ...extra },
    headers,
  });
const confirm = (signupId, code, extra = {}) =>
  api("POST", "auth/verify-signup", { body: { signupId, code, ...extra }, headers: newNetwork() });
const resend = (signupId) => api("POST", "auth/resend-signup", { body: { signupId }, headers: newNetwork() });
const not = (code) => (code === "111111" ? "222222" : "111111");
const tokenIn = (answer) => answer.cookie.match(/^persona_session=([^;]*)/)[1];
const stillWorks = async (token) => (await api("GET", "settings", { token })).status === 200;

test("Google sign-in accepts only tokens that Google made for this app", async () => {
  const { email } = await newUser();
  assert.equal((await api("POST", "auth/google", { body: { email, googleId: "x" } })).status, 401);
  assert.equal((await google("forged")).status, 401);
  assert.equal((await api("POST", "auth/google", { body: { accessToken: "other-app" } })).status, 401);
  googleTokens.set("unverified", { sub: "u", email, email_verified: false });
  assert.equal((await google("unverified")).status, 401);
});

test("a stranger who registered someone's email loses access when the owner uses Google", async () => {
  // Accounts made before email addresses were confirmed
  const stranger = await newUser({ email: "owner@example.com", password: "stranger1" });

  googleTokens.set("owner", { sub: "owner", email: "Owner@example.com", email_verified: true, name: "Real Owner" });
  const owner = await google("owner");
  assert.equal(owner.user.name, "Real Owner");
  assert.ok(await stillWorks(tokenIn(owner)));
  assert.ok(!(await stillWorks(stranger.token)));
  assert.equal((await login("owner@example.com", "stranger1")).status, 401);
});

test("linking Google keeps the password of a user who proved the email", async () => {
  const user = await newUser({ isVerified: true });
  googleTokens.set("link", { sub: "link", email: user.email, email_verified: true, name: "Li Nk" });
  assert.equal((await google("link")).status, 200);
  assert.equal((await login(user.email, "original1")).status, 200);
});

test("a Google name with one word is fine", async () => {
  googleTokens.set("one", { sub: "one", email: "one@example.com", email_verified: true, name: "Madonna" });
  assert.equal((await google("one")).user.name, "Madonna");
});

test("resetting the password works once and logs out every device", async () => {
  const user = await newUser();
  await askForCode(user.email);
  const code = lastCode();
  assert.equal((await reset(user.email, code, "brandnew1")).status, 200);

  assert.ok(!(await stillWorks(user.token)));
  assert.equal((await login(user.email, "original1")).status, 401);
  assert.equal((await login(user.email, "brandnew1")).status, 200);
  assert.equal((await reset(user.email, code, "another12")).status, 400);
  assert.match((await User.findById(user.id)).password, /^\$2[aby]\$12\$/);
  assert.ok(!logs.join("\n").includes(code));
});

test("a reset code can be guessed 5 times at most, even at the same moment", async () => {
  const user = await newUser();
  await askForCode(user.email);
  const code = lastCode();
  const wrong = code === "111111" ? "222222" : "111111";
  await together(30, () => reset(user.email, wrong, "newpass12"));
  assert.equal((await reset(user.email, code, "newpass12")).status, 400);
});

test("5 codes an hour for an address, whether or not it has an account", async () => {
  for (const email of [(await newUser()).email, "no-such-person@example.com"]) {
    const answers = await together(12, () => askForCode(email));
    assert.equal(answers.filter((a) => a.status === 200).length, 5, email);
    assert.equal(answers.filter((a) => a.status === 429).length, 7, email);
  }
});

test("20 codes an hour for a network, which doesn't use up anyone's allowance after that", async () => {
  const network = newNetwork();
  const answers = await together(30, (i) => askForCode(`crowd${i}@example.com`, network));
  assert.equal(answers.filter((a) => a.status === 200).length, 20);

  const user = await newUser();
  for (let i = 0; i < 8; i++) assert.equal((await askForCode(user.email, network)).status, 429);
  assert.equal((await askForCode(user.email)).status, 200);
});

test("code guesses are limited for a network too", async () => {
  const network = newNetwork();
  const answers = await together(40, (i) => reset(`guess${i}@example.com`, "123456", "newpass12", network));
  assert.equal(answers.filter((a) => a.status === 429).length, 10);
});

test("forgot password and login answer the same for every address", async () => {
  const user = await newUser();
  const googleUser = await newUser({ password: undefined, fromGoogle: true, googleId: "only-google" });
  const addresses = [user.email, googleUser.email, "nobody@example.com"];

  const before = mails.length;
  const resets = [];
  for (const email of addresses) resets.push(await askForCode(email));
  assert.equal(resets[0].status, 200);
  for (const answer of resets) assert.deepEqual(answer, resets[0]);
  // What differs goes to the inbox
  const sent = mails.slice(before);
  assert.deepEqual(sent.map((mail) => mail.to), [user.email, googleUser.email]);
  assert.match(sent[0].subject, /\d{6}/);
  assert.match(sent[1].html, /Continue with Google/);
  assert.doesNotMatch(sent[1].subject + sent[1].html, /(?<![#\d])\d{6}(?!\d)/); // colours aside

  const logins = [];
  for (const email of addresses) logins.push(await login(email, "wrong-password"));
  assert.equal(logins[0].status, 401);
  for (const answer of logins) assert.deepEqual(answer, logins[0]);
});

test("the reply about a code is held back, with or without an account", async () => {
  const { email } = await newUser();
  timing.minReplyMs = 400;
  for (const address of [email, "nobody-at-all@example.com"]) {
    const started = Date.now();
    await askForCode(address);
    assert.ok(Date.now() - started >= 390, address);
  }
  timing.minReplyMs = 0;
});

test("a code is not stored as it is", async () => {
  const user = await newUser();
  await askForCode(user.email);
  const { resetOTP } = await User.findById(user.id);
  assert.match(resetOTP, /^[0-9a-f]{64}$/);
  assert.ok(!resetOTP.includes(lastCode()));
});

test("a mail problem stays in the log in production and is explained in development", async () => {
  const user = await newUser();
  const normal = await askForCode("nobody@example.com");
  setMailError("535 bad password");
  assert.deepEqual(await askForCode(user.email), normal);
  assert.match(logs.join("\n"), /535 bad password/);
  process.env.NODE_ENV = "development";
  assert.match((await askForCode(user.email)).message, /535/);
  delete process.env.NODE_ENV;
  setMailError(null);
});

test("without email set up, every address gets the same answer", async () => {
  const user = await newUser();
  const password = process.env.EMAIL_PASS;
  delete process.env.EMAIL_PASS;
  const answer = await askForCode(user.email);
  assert.equal(answer.status, 503);
  assert.deepEqual(await askForCode("nobody@example.com"), answer);
  process.env.EMAIL_PASS = password;
});

test("password guessing stops after 10 tries, but not for the owner somewhere else", async () => {
  const user = await newUser();
  const from = (ip) => ({ "x-forwarded-for": ip });
  const answers = await together(25, (i) => login(user.email, `wrong${i}`, {}, from("9.9.9.9")));
  assert.equal(answers.filter((a) => a.status === 401).length, 10);
  assert.equal((await login(user.email, "original1", {}, from("9.9.9.9"))).status, 429);
  assert.equal((await login(user.email, "original1", {}, from("8.8.8.8"))).status, 200);
});

test('the login is a cookie that scripts can\'t read, and "Keep me logged in" decides how long', async () => {
  const user = await newUser();
  for (const [rememberMe, days] of [[true, 30], [false, 1]]) {
    const answer = await login(user.email, "original1", { rememberMe });
    assert.match(answer.cookie, /; Path=\/;/);
    assert.match(answer.cookie, /HttpOnly/);
    assert.match(answer.cookie, /SameSite=lax/i);
    assert.doesNotMatch(answer.cookie, /Secure/);
    assert.match(answer.cookie, new RegExp(`Max-Age=${days * 86400}(;|$)`));
    assert.ok(Math.abs(answer.expiresAt - Date.now() - days * 86400000) < 5000);
    const { iat, exp } = JSON.parse(Buffer.from(tokenIn(answer).split(".")[1], "base64url"));
    assert.equal(exp - iat, days * 86400);
    const { cookie, ...body } = answer;
    assert.ok(!JSON.stringify(body).includes(tokenIn(answer)));
    assert.equal(body.data, undefined);
  }
  const https = await login(user.email, "original1", {}, { "x-forwarded-proto": "https" });
  assert.match(https.cookie, /Secure/);
});

test("Google sign-in and sign-up send no token in the reply either, and last 7 days", async () => {
  googleTokens.set("cookie", { sub: "cookie", email: "cookie@example.com", email_verified: true, name: "Coo Kie" });
  const { signupId } = await signUp("cookiejar");
  for (const answer of [await google("cookie"), await confirm(signupId, lastCode())]) {
    assert.match(answer.cookie, /HttpOnly/);
    assert.match(answer.cookie, /Max-Age=604800/);
    const { cookie, ...body } = answer;
    assert.ok(!JSON.stringify(body).includes(tokenIn(answer)));
  }
});

test("logging out and deleting the account remove the cookie", async () => {
  const removed = /^persona_session=;.*Max-Age=0/;
  assert.match((await api("POST", "auth/logout")).cookie, removed);
  const user = await newUser();
  const gone = await api("DELETE", "auth/account", { token: user.token, body: { email: user.email, password: "original1" } });
  assert.match(gone.cookie, removed);
});

test("a login in the Authorization header, as before, is refused", async () => {
  const user = await newUser();
  assert.equal((await api("GET", "settings", { headers: { authorization: `Bearer ${user.token}` } })).status, 401);
  assert.equal((await api("GET", "settings", { headers: { cookie: `theme=dark; persona_session=${user.token}` } })).status, 200);
});

test("changes sent from another website are refused", async () => {
  const user = await newUser();
  const change = (headers) => api("PATCH", "settings", { token: user.token, body: { analytics: true }, headers });
  for (const headers of [{ origin: "https://evil.example" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }]) {
    assert.equal((await change(headers)).status, 403, JSON.stringify(headers));
    assert.equal((await api("POST", "auth/logout", { headers })).status, 403);
    assert.equal((await login(user.email, "original1", {}, headers)).status, 403);
  }
  assert.equal((await User.findById(user.id)).settings.analytics, false);
  assert.equal((await change({ origin: "http://test", "sec-fetch-site": "same-origin" })).status, 200);
  const vercel = { origin: "https://persona.example", "x-forwarded-host": "persona.example" };
  assert.equal((await change(vercel)).status, 200);
});

test("an ended login counts as a guest on the contact page", async () => {
  const user = await newUser();
  await User.updateOne({ _id: user.id }, { $inc: { tokenVersion: 1 } });
  const send = (body) => api("POST", "feedback", { token: user.token, body, headers: newNetwork() });
  const message = { subject: "Hi", message: "Hello" };
  assert.equal((await send({ ...message, name: "Guest", email: "guest@example.com" })).status, 200);
  assert.equal((await send(message)).status, 401); // the window for logged-in users
});

test("new passwords need 8 characters and at most 72 bytes", async () => {
  const register = (password) => signUp("shorty", { password });
  for (const password of ["1", "1234567", "a".repeat(73), "é".repeat(37)]) {
    assert.equal((await register(password)).status, 400, password);
  }

  const user = await newUser();
  await askForCode(user.email);
  const code = lastCode();
  for (let i = 0; i < 6; i++) assert.equal((await reset(user.email, code, "1")).status, 400);
  assert.equal((await reset(user.email, code, "é".repeat(37))).status, 400);
  // None of those used up an attempt
  assert.equal((await User.findById(user.id)).resetOTPAttempts, 0);
  assert.equal((await reset(user.email, code, "é".repeat(36))).status, 200);
});

test("an older, shorter password still logs in", async () => {
  const user = await newUser({ password: "abc123" });
  assert.equal((await login(user.email, "abc123")).status, 200);
});

test("an account exists only after the emailed code is entered", async () => {
  const { signupId, status, data } = await signUp("newperson", { email: "NewPerson@example.com" });
  assert.equal(status, 201);
  assert.equal(data, undefined);
  assert.equal(mails.at(-1).to, "newperson@example.com");
  assert.equal(await User.countDocuments({ username: "newperson" }), 0);

  const code = lastCode();
  const pending = await db.collection("pendingsignups").findOne({ _id: signupId });
  assert.ok(!JSON.stringify(pending).includes(code));
  assert.ok(!JSON.stringify(pending).includes("password1"));
  assert.ok(pending.expiresAt - Date.now() <= 60 * 60 * 1000);

  assert.equal((await confirm(signupId, not(code))).status, 400);
  const made = await confirm(signupId, code);
  assert.equal(made.status, 201);
  assert.ok(await stillWorks(tokenIn(made)));
  assert.ok((await User.findOne({ username: "newperson" })).isVerified);
  assert.equal((await login("newperson@example.com", "password1")).status, 200);
  assert.equal((await confirm(signupId, code)).status, 400); // used up
});

test("a sign-up code expires, and allows 5 guesses even at the same moment", async () => {
  const first = await signUp("expiring");
  const code = lastCode();
  await db.collection("pendingsignups").updateOne({ _id: first.signupId }, { $set: { codeExpires: new Date(0) } });
  assert.equal((await confirm(first.signupId, code)).status, 400);

  assert.equal((await resend(first.signupId)).status, 200);
  const next = lastCode();
  await together(20, () => confirm(first.signupId, not(next)));
  assert.equal((await confirm(first.signupId, next)).status, 400);
  await resend(first.signupId);
  assert.equal((await confirm(first.signupId, lastCode())).status, 201);
});

test("a code belongs to one sign-up, so a stranger's can't be mixed with the owner's", async () => {
  const stranger = await signUp("intruder", { email: "victim@example.com", password: "stranger1" });
  const strangersCode = lastCode();
  const owner = await signUp("victim", { email: "victim@example.com" });
  const ownersCode = lastCode();
  if (ownersCode !== strangersCode) assert.equal((await confirm(stranger.signupId, ownersCode)).status, 400);
  assert.equal((await confirm(owner.signupId, ownersCode)).status, 201);
  assert.equal((await login("victim@example.com", "stranger1")).status, 401);
  assert.equal((await confirm(stranger.signupId, strangersCode)).status, 409);
  assert.equal(await User.countDocuments({ email: "victim@example.com" }), 1);
});

test("signing up with an email that has an account looks the same, and tells only the inbox", async () => {
  const user = await newUser();
  const googleUser = await newUser({ password: undefined, fromGoogle: true, googleId: "taken-google" });
  for (const [i, email] of [user.email, googleUser.email, "unused@example.com"].entries()) {
    const answer = await signUp(`looker${i}`, { email });
    const { signupId, ...rest } = answer;
    assert.deepEqual(rest, { success: true, message: "We sent a code to your email.", status: 201 });
    assert.match(signupId, /^[\w-]{32}$/);
    assert.equal(mails.at(-1).to, email);
    assert.equal(/already have/.test(mails.at(-1).subject), i < 2);
    assert.deepEqual(await confirm(signupId, "123456"), {
      success: false, status: 400, message: "The code is wrong or has expired.", error: "The code is wrong or has expired.",
    });
    assert.equal((await resend(signupId)).status, 200);
    assert.equal(/already have/.test(mails.at(-1).subject), i < 2);
  }
  assert.equal((await login(user.email, "original1")).status, 200);
  assert.equal(await User.countDocuments({ email: user.email }), 1);
});

test("sign-up emails have the same limits as reset codes", async () => {
  const answers = await together(9, (i) => signUp(`many${i}`, { email: "many@example.com" }));
  assert.equal(answers.filter((a) => a.status === 201).length, 5);
  assert.equal((await resend(answers.find((a) => a.status === 201).signupId)).status, 429);
  assert.equal((await askForCode("many@example.com")).status, 429);

  const network = newNetwork();
  const crowd = await together(25, (i) => signUp(`crowded${i}`, {}, network));
  assert.equal(crowd.filter((a) => a.status === 201).length, 20);
});

test("two people can't take the same username", async () => {
  const first = await signUp("wanted", { email: "first@example.com" });
  const firstCode = lastCode();
  const second = await signUp("wanted", { email: "second@example.com" });
  const secondCode = lastCode();
  assert.equal((await confirm(first.signupId, firstCode)).status, 201);
  for (let i = 0; i < 6; i++) assert.equal((await confirm(second.signupId, secondCode)).code, "USERNAME_TAKEN");
  assert.equal((await confirm(second.signupId, secondCode, { username: "no spaces" })).status, 400);
  assert.equal((await confirm(second.signupId, secondCode, { username: "Wanted2" })).status, 201);
  assert.ok(await User.exists({ username: "wanted2", email: "second@example.com" }));
  assert.equal((await signUp("wanted")).status, 409);
});

test("without email, sign-up is closed, except that development prints the code", async () => {
  const password = process.env.EMAIL_PASS;
  delete process.env.EMAIL_PASS;
  assert.equal((await signUp("noemail")).status, 503);
  process.env.NODE_ENV = "development";
  const { signupId } = await signUp("noemail");
  const code = logs.join("\n").match(/Sign-up code for noemail@example.com: (\d{6})/)[1];
  delete process.env.NODE_ENV;
  process.env.EMAIL_PASS = password;
  assert.equal((await confirm(signupId, code)).status, 201);
});

test("query operators are refused where text is expected", async () => {
  assert.equal((await askForCode({ $ne: null })).status, 400);
  assert.equal((await reset({ $ne: null }, "1", "x")).status, 400);
  assert.equal((await login({ $ne: null }, "x")).status, 400);
});

test("logs never contain an AI key", async () => {
  const { markKeyRateLimited } = await load("lib/ai-handler.js");
  markKeyRateLimited("gsk_very_secret", "model", "try again in 5s");
  assert.ok(!logs.join("\n").includes("gsk_very_secret"));
});
