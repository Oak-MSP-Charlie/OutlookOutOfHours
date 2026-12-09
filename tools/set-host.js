#!/usr/bin/env node
// Usage: node tools/set-host.js https://oak-ooh.azurestaticapps.net
// Writes manifest.deploy.xml with YOUR-HOST replaced by your hosting address.
const fs = require("fs");
const path = require("path");

const host = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https:\/\/[^/]+$/.test(host)) {
  console.error("Give the HTTPS address only, e.g. https://oak-ooh.azurestaticapps.net");
  process.exit(1);
}
const root = path.join(__dirname, "..");
const xml = fs.readFileSync(path.join(root, "manifest.xml"), "utf8").split("https://YOUR-HOST").join(host);
fs.writeFileSync(path.join(root, "manifest.deploy.xml"), xml);
console.log("Wrote manifest.deploy.xml for " + host);
