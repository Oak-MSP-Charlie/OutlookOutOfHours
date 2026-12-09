#!/usr/bin/env node
// Checks the scheduling rules. Usage: node tools/test.js
const assert = require("assert");
const s = require("../src/launchevent.js");

// Helper: input and expected values are UTC ISO strings; expected null = send now.
const cases = [
  // [description, sentAtUtc, expectedDeliveryUtc]
  ["Wed 09:58 GMT - working hours", "2026-12-09T09:58:00Z", null],
  ["Wed 07:00 GMT - start of day", "2026-12-09T07:00:00Z", null],
  ["Wed 17:59 GMT - last minute", "2026-12-09T17:59:00Z", null],
  ["Wed 18:00 GMT - out of hours", "2026-12-09T18:00:00Z", "2026-12-10T07:00:00Z"],
  ["Wed 23:30 GMT", "2026-12-09T23:30:00Z", "2026-12-10T07:00:00Z"],
  ["Thu 05:15 GMT - before 7, same day", "2026-12-10T05:15:00Z", "2026-12-10T07:00:00Z"],
  ["Fri 19:00 GMT - to Monday", "2026-12-11T19:00:00Z", "2026-12-14T07:00:00Z"],
  ["Sat 11:00 GMT - to Monday", "2026-12-12T11:00:00Z", "2026-12-14T07:00:00Z"],
  ["Sun 22:00 GMT - to Monday", "2026-12-13T22:00:00Z", "2026-12-14T07:00:00Z"],
  ["Thu 24 Dec 20:00 - skip Christmas, weekend, Boxing Day sub", "2026-12-24T20:00:00Z", "2026-12-29T07:00:00Z"],
  ["Fri 25 Dec 10:00 (bank holiday daytime)", "2026-12-25T10:00:00Z", "2026-12-29T07:00:00Z"],
  ["Thu 31 Dec 18:30 - skip New Year's Day + weekend", "2026-12-31T18:30:00Z", "2027-01-04T07:00:00Z"],
  // Summer time (BST = UTC+1): 07:00 BST = 06:00 UTC
  ["Tue 9 Jun 2026 10:00 BST - working", "2026-06-09T09:00:00Z", null],
  ["Tue 9 Jun 2026 06:30 BST - before 7", "2026-06-09T05:30:00Z", "2026-06-09T06:00:00Z"],
  ["Tue 9 Jun 2026 18:10 BST", "2026-06-09T17:10:00Z", "2026-06-10T06:00:00Z"],
  ["Tue 9 Jun 2026 17:30 BST (16:30 UTC) - working", "2026-06-09T16:30:00Z", null],
  // Easter 2027: Good Friday 26 Mar, Easter Monday 29 Mar; clocks go forward Sun 28 Mar
  ["Thu 25 Mar 2027 21:00 GMT - across Easter + clock change", "2027-03-25T21:00:00Z", "2027-03-30T06:00:00Z"],
  // Clocks go back Sun 25 Oct 2026
  ["Fri 23 Oct 2026 20:00 BST - across clock change", "2026-10-23T19:00:00Z", "2026-10-26T07:00:00Z"],
  // Early May bank holiday Mon 3 May 2027
  ["Fri 30 Apr 2027 18:05 BST", "2027-04-30T17:05:00Z", "2027-05-04T06:00:00Z"],
  // UK midnight in summer is 23:xx UTC the previous day
  ["Mon 8 Jun 2026 00:30 BST (Sun 23:30 UTC)", "2026-06-07T23:30:00Z", "2026-06-08T06:00:00Z"],
];

let pass = 0;
for (const [name, sent, expected] of cases) {
  const got = s.oohGetScheduledTime(new Date(sent));
  const gotIso = got ? got.toISOString().replace(".000", "") : null;
  try {
    assert.strictEqual(gotIso, expected);
    pass++;
    console.log("PASS  " + name + "  ->  " + (got ? s.oohDescribe(got) + " UK" : "send now"));
  } catch (e) {
    console.log("FAIL  " + name + "  expected " + expected + " got " + gotIso);
  }
}

assert.strictEqual(s.oohHolidayListRunningOut(new Date("2026-12-09T10:00:00Z")), false);
assert.strictEqual(s.oohHolidayListRunningOut(new Date("2029-11-01T10:00:00Z")), true);
console.log("PASS  bank holiday list expiry warning");

console.log("\n" + pass + "/" + cases.length + " scheduling cases passed");
process.exit(pass === cases.length ? 0 : 1);
