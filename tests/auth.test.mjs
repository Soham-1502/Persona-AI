import assert from "node:assert/strict";
import { test } from "node:test";
import { api, googleTokens, load, logs, mails, newUser, setMailError, together, User } from "./helpers/app.mjs";

const login = (email, password, extra = {}, headers = {}) =>
  api("POST", "auth/login", { body: { email, password, ...extra }, headers });
const google = (credential) => api("POST", "auth/google", { body: { credential } });
const askForCode = (email) => api("POST", "auth/forgot-password", { body: { email } });
const reset = (email, otp, newPassword) =>
  api("POST", "auth/verify-reset-otp", { body: { email, otp, newPassword } });
const lastCode = () => mails.at(-1).subject.match(/\d{6}/)[0];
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
  const stranger = await api("POST", "auth/register", {
    body: { username: "stranger", email: "owner@example.com", password: "stranger1", firstName: "St", lastName: "Ranger" },
  });
  assert.equal(stranger.status, 201);

  googleTokens.set("owner", { sub: "owner", email: "Owner@example.com", email_verified: true, name: "Real Owner" });
  const owner = await google("owner");
  assert.equal(owner.user.name, "Real Owner");
  assert.ok(await stillWorks(owner.data));
  assert.ok(!(await stillWorks(stranger.token)));
  assert.equal((await login("owner@example.com", "stranger1")).code, "GOOGLE_ACCOUNT");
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

test("5 reset codes per hour at most", async () => {
  const user = await newUser();
  const answers = await together(12, () => askForCode(user.email));
  assert.equal(answers.filter((a) => a.status === 200).length, 5);
  assert.equal(answers.filter((a) => a.status === 429).length, 7);
});

test("forgot password doesn't reveal whether an account exists", async () => {
  const user = await newUser();
  assert.deepEqual(await askForCode("nobody@example.com"), await askForCode(user.email));
});

test("a mail problem stays general in production and is explained in development", async () => {
  const user = await newUser();
  setMailError("535 bad password");
  assert.doesNotMatch((await askForCode(user.email)).message, /535/);
  process.env.NODE_ENV = "development";
  assert.match((await askForCode(user.email)).message, /535/);
  delete process.env.NODE_ENV;
  setMailError(null);
});

test("password guessing stops after 10 tries, but not for the owner somewhere else", async () => {
  const user = await newUser();
  const from = (ip) => ({ "x-forwarded-for": ip });
  const answers = await together(25, (i) => login(user.email, `wrong${i}`, {}, from("9.9.9.9")));
  assert.equal(answers.filter((a) => a.status === 401).length, 10);
  assert.equal((await login(user.email, "original1", {}, from("9.9.9.9"))).status, 429);
  assert.equal((await login(user.email, "original1", {}, from("8.8.8.8"))).status, 200);
});

test('"Keep me logged in" decides how long the login lasts', async () => {
  const user = await newUser();
  const days = async (rememberMe) => {
    const { data } = await login(user.email, "original1", { rememberMe });
    const { iat, exp } = JSON.parse(Buffer.from(data.split(".")[1], "base64url"));
    return (exp - iat) / 86400;
  };
  assert.equal(await days(true), 30);
  assert.equal(await days(false), 1);
});

test("new passwords need 8 characters and at most 72 bytes", async () => {
  const register = (password) =>
    api("POST", "auth/register", {
      body: { username: "shorty", email: "shorty@example.com", password, firstName: "Sh", lastName: "Ort" },
    });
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
