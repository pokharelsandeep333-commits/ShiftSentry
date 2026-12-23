import assert from "node:assert/strict";
import test from "node:test";
import { searchOptions } from "../components/ui/premium-select";
import { timeZoneOptions } from "./time-zones";

const now = new Date("2026-12-23T12:00:00Z");
const find = (query: string) => searchOptions(timeZoneOptions(undefined, now), query).map((option) => option.value);
const has = (query: string, ...zones: string[]) => assert.ok(zones.includes(find(query)[0]), `${query}: ${find(query).slice(0, 3)}`);

test("a time zone is found by its city, old or new spelling, and by places that share it", () => {
  has("salt lake", "America/Denver");
  has("kathmandu", "Asia/Katmandu", "Asia/Kathmandu");
  has("katmandu", "Asia/Katmandu", "Asia/Kathmandu");
  has("kolkata", "Asia/Calcutta", "Asia/Kolkata");
  has("kyiv", "Europe/Kiev", "Europe/Kyiv");
  has("ho chi minh", "Asia/Saigon", "Asia/Ho_Chi_Minh");
  has("port of spain", "America/Port_of_Spain");
  has("st. john's", "America/St_Johns");
  has("new york", "America/New_York");
  has("sao paulo", "America/Sao_Paulo");
  has("São Paulo", "America/Sao_Paulo");
  has("utc", "UTC");
  assert.ok(find("mountain time").includes("America/Denver"));
  assert.deepEqual(find("nowhere at all"), []);
  assert.equal(find("  ").length, timeZoneOptions(undefined, now).length);
});

test("a zone is listed once, whichever spelling was saved", () => {
  for (const saved of ["Asia/Kathmandu", "Asia/Katmandu", "America/Chicago", "UTC"]) {
    const options = timeZoneOptions(saved, now);
    assert.equal(options.filter((option) => option.value === saved).length, 1, saved);
    assert.equal(new Set(options.map((option) => option.label)).size, options.length, "no two rows read the same");
  }
  assert.ok(timeZoneOptions("Asia/Kathmandu", now).find((option) => option.value === "Asia/Kathmandu")!.label.startsWith("Asia/Kathmandu · GMT+5:45"));
  assert.equal(timeZoneOptions("Etc/GMT+3", now)[0].value, "Etc/GMT+3", "one this list does not know stays selectable");
});
