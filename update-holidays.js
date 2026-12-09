#!/usr/bin/env node
// Refreshes the England and Wales bank holiday list in src/launchevent.js from GOV.UK.
// Usage: node tools/update-holidays.js   (needs Node 18+ and internet access)
// Then re-upload src/launchevent.js to your host. No manifest change is needed.
const fs = require("fs");
const path = require("path");

(async () => {
  const res = await fetch("https://www.gov.uk/bank-holidays.json");
  if (!res.ok) throw new Error("GOV.UK returned " + res.status);
  const data = await res.json();
  const dates = data["england-and-wales"].events
    .map((e) => e.date)
    .filter((d) => d >= "2025-01-01")
    .sort();

  const byYear = {};
  dates.forEach((d) => (byYear[d.slice(0, 4)] = (byYear[d.slice(0, 4)] || []).concat(d)));
  const lines = Object.keys(byYear).map((y) => "  " + byYear[y].map((d) => JSON.stringify(d)).join(", "));
  const block =
    "// BANK_HOLIDAYS_START\nvar OOH_BANK_HOLIDAYS = [\n" + lines.join(",\n") + "\n];\n// BANK_HOLIDAYS_END";

  const file = path.join(__dirname, "..", "src", "launchevent.js");
  const src = fs.readFileSync(file, "utf8");
  const updated = src.replace(/\/\/ BANK_HOLIDAYS_START[\s\S]*?\/\/ BANK_HOLIDAYS_END/, block);
  fs.writeFileSync(file, updated);
  console.log("Updated " + dates.length + " dates, " + dates[0] + " to " + dates[dates.length - 1]);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
