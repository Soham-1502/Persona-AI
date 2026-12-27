// When the bell rings. It needs no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { whatIsNew } from "../lib/bell.js";

const at = (minute, read = false) => ({ _id: `n${minute}`, createdAt: `2026-01-01T10:0${minute}:00.000Z`, read });

// Plays a series of checks the way one browser would, and returns what rang at each
function browser(announced = null) {
  return (...list) => {
    const { latest, newest } = whatIsNew(list, announced);
    announced = newest;
    return latest?._id ?? null;
  };
}

test("the first visit remembers without ringing, and a reload stays quiet", () => {
  const check = browser();
  assert.equal(check(at(2), at(1)), null);
  assert.equal(check(at(2), at(1)), null);
});

test("each new notification rings once", () => {
  const check = browser();
  assert.equal(check(), null);
  assert.equal(check(at(1)), "n1");
  assert.equal(check(at(1)), null);
  assert.equal(check(at(2), at(1)), "n2");
});

test("reading or deleting one while another arrives still rings for the new one", () => {
  const check = browser();
  check(at(2), at(1));
  assert.equal(check(at(3), at(2, true), at(1)), "n3");
  assert.equal(check(at(4), at(2, true), at(1)), "n4");
});

test("deleting one makes nothing ring, and neither does one already read", () => {
  const check = browser();
  check(at(2), at(1));
  assert.equal(check(at(1)), null);
  assert.equal(check(at(2), at(1)), null);
  assert.equal(check(at(3, true), at(1)), null);
});
