// Uploaded profile photos live in their own collection, not in the user record.
import assert from "node:assert/strict";
import { test } from "node:test";
import { api, load, model, newUser, User } from "./helpers/app.mjs";

const ProfilePhoto = await model("ProfilePhoto");
const { moveOldPhotos } = await load("lib/profile-photos.js");
const { GET } = await load("app/api/photos/[id]/route.js");

const jpeg = (size = 100) => {
  const data = Buffer.alloc(size, 7);
  data.set([0xff, 0xd8, 0xff]);
  return data;
};
const dataUrl = (data = jpeg()) => `data:image/jpeg;base64,${data.toString("base64")}`;

const put = (user, picture) => api("PUT", "auth/profile", { token: user.token, body: { picture } });
const see = (address, user) => {
  const headers = user ? { cookie: `persona_session=${user.token}` } : {};
  const id = address.split("/").pop();
  return GET(new Request(`http://test${address}`, { headers }), { params: Promise.resolve({ id }) });
};
const record = (user) => User.findById(user.id).lean();
const photos = (user) => ProfilePhoto.countDocuments({ userId: user.id });

test("the user record holds only the photo's address", async () => {
  const user = await newUser();
  await User.updateOne({ _id: user.id }, { "profile.avatar": dataUrl() });
  const { user: profile } = await put(user, dataUrl());
  assert.match(profile.picture, /^\/api\/photos\/[\w-]{36}$/);
  assert.ok(!JSON.stringify(await record(user)).includes("data:"));

  const image = await see(profile.picture, user);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/jpeg");
  assert.equal(image.headers.get("cache-control"), "private, max-age=86400");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), jpeg());
});

test("others see a photo only while the public profile is on", async () => {
  const user = await newUser();
  const other = await newUser();
  const { picture } = (await put(user, dataUrl())).user;
  assert.equal((await see(picture, other)).status, 404);
  assert.equal((await see(picture)).status, 404);
  assert.equal((await see("/api/photos/unknown", user)).status, 404);

  await User.updateOne({ _id: user.id }, { "settings.publicProfile": true });
  assert.equal((await see(picture, other)).status, 200);
  assert.equal((await see(picture)).status, 200);
});

test("large files, wrong bytes and other addresses are refused", async () => {
  const user = await newUser();
  const other = await newUser();
  const theirs = (await put(other, dataUrl())).user.picture;
  const mine = (await put(user, dataUrl())).user.picture;

  for (const picture of [
    dataUrl(jpeg(300 * 1024 + 1)),
    dataUrl(Buffer.from("<svg onload=alert(1)>")),
    theirs,
    "/api/photos/anything",
    "http://example.com/a.jpg",
  ]) {
    assert.equal((await put(user, picture)).status, 400, picture.slice(0, 60));
  }
  assert.equal((await put(user, dataUrl(jpeg(300 * 1024)))).status, 200);
  assert.equal((await record(other)).picture, theirs);
  assert.notEqual((await record(user)).picture, mine);
});

test("replacing, removing and deleting the account leave no photo behind", async () => {
  const user = await newUser();
  const first = (await put(user, dataUrl())).user.picture;
  assert.equal((await put(user, first)).user.picture, first, "sending it back changes nothing");
  assert.equal(await photos(user), 1);

  await put(user, dataUrl(jpeg(200)));
  assert.equal(await photos(user), 1);
  assert.equal((await see(first, user)).status, 404);

  assert.equal((await put(user, "https://example.com/a.jpg")).user.picture, "https://example.com/a.jpg");
  assert.equal(await photos(user), 0);

  await put(user, dataUrl());
  assert.equal((await put(user, "")).user.picture, "");
  assert.equal(await photos(user), 0);

  await put(user, dataUrl());
  const body = { email: user.email, password: "original1" };
  assert.equal((await api("DELETE", "auth/account", { token: user.token, body })).status, 200);
  assert.equal(await photos(user), 0);
});

const oldUser = async (picture) => {
  const user = await newUser();
  await User.updateOne({ _id: user.id }, { picture, "profile.avatar": picture });
  return user;
};
const daily = () => api("GET", "cron/daily", { headers: { authorization: "Bearer cron-secret" } });

test("the daily job moves old photos once, and leaves what it can't read", async () => {
  const broken = await oldUser("data:image/png;base64,AAAA");
  const old = await oldUser(dataUrl());

  assert.equal(await moveOldPhotos({ limit: 1 }), 1, "the unreadable one doesn't count");
  const { picture, profile } = await record(old);
  assert.match(picture, /^\/api\/photos\//);
  assert.equal(profile.avatar, undefined);
  assert.equal((await see(picture, old)).status, 200);
  assert.equal((await record(broken)).picture, "data:image/png;base64,AAAA");

  assert.equal((await daily()).status, 200);
  assert.equal((await record(old)).picture, picture);
  assert.equal(await photos(old), 1);
  assert.equal(await photos(broken), 0);
});

test("a photo uploaded while the job runs is not overwritten", async () => {
  const user = await oldUser(dataUrl());
  const create = ProfilePhoto.create;
  let uploaded;
  // The upload happens just before the job stores the old photo
  ProfilePhoto.create = async (...args) => {
    ProfilePhoto.create = create;
    uploaded = (await put(user, dataUrl(jpeg(200)))).user.picture;
    return ProfilePhoto.create(...args);
  };
  await moveOldPhotos();
  assert.equal((await record(user)).picture, uploaded);
  assert.equal((await see(uploaded, user)).status, 200);
  assert.equal(await photos(user), 1);
});

test("a photo left behind by a run that stopped halfway is replaced", async () => {
  const user = await oldUser(dataUrl());
  await ProfilePhoto.create({ userId: user.id, publicId: "left-behind", data: jpeg(), type: "image/jpeg" });
  await moveOldPhotos();
  assert.match((await record(user)).picture, /^\/api\/photos\/[\w-]{36}$/);
  assert.equal(await photos(user), 1);
});
