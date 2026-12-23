import assert from "node:assert/strict";
import test from "node:test";
import { refusalOf, rowLimitMessage } from "./refusal";

test("a database from before the codes is still understood by its words", () => {
  for (const [code, message, refusal] of [
    ["P0001", "This shift exceeds your global weekly limit.", "global-limit"],
    ["P0001", "This shift exceeds the job weekly limit.", "job-limit"],
    ["P0001", "A shift must be longer than zero and no more than 24 hours.", "bad-span"],
    ["P0001", "A shift must belong to one of your jobs.", "not-your-job"],
    ["P0001", "Tax and deductions together cannot exceed 100%.", "over-100-percent"],
    ["23514", "You can keep up to 100 jobs.", "row-limit"],
    ["23514", "A job can have up to 20 deductions.", "row-limit"],
  ]) assert.equal(refusalOf({ code, message }), refusal, message);
});

test("anything else is no rule, however its words read", () => {
  for (const error of [
    null, undefined, "SH001", new Error("This shift exceeds your global weekly limit."),
    { code: "", message: "TypeError: fetch failed" },
    { code: "57014", message: "canceling statement: global weekly limit" },
    { code: "23514", message: 'new row for relation "shifts" violates check constraint "shifts_date_range"' },
    { code: "P0001", message: "User profile not found." },
    { code: "toString", message: "" },
  ]) assert.equal(refusalOf(error), null);
});

test("only a row limit passes its own words on", () => {
  assert.equal(rowLimitMessage({ code: "SH010", message: "You can keep up to 100 jobs." }), "You can keep up to 100 jobs.");
  assert.equal(rowLimitMessage({ code: "SH001", message: "This shift exceeds your global weekly limit." }), null);
  assert.equal(rowLimitMessage(null), null);
});
