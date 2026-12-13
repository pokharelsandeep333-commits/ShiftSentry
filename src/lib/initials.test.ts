import assert from "node:assert/strict";
import test from "node:test";
import { accountInitials } from "./initials";

test("initials take the first and last names, else one letter", () => {
  assert.equal(accountInitials("Sandeep Pokharel", "x@example.com"), "SP");
  assert.equal(accountInitials("  ana  maria   lópez ", "x@example.com"), "AL");
  assert.equal(accountInitials("Cher", "x@example.com"), "C");
  assert.equal(accountInitials("", "zed@example.com"), "Z");
  assert.equal(accountInitials(null, " "), "");
  assert.equal(accountInitials("𝒜da Byron", ""), "𝒜B");
});
