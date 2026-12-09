#!/usr/bin/env node
// Usage: node tools/set-host.js <base address where src/ and assets/ are hosted>
//   e.g. node tools/set-host.js https://oakoohsend.z33.web.core.windows.net
//        node tools/set-host.js https://oak-msp.github.io/oak-out-of-hours-send
// Writes manifest.deploy.xml with YOUR-HOST replaced by your hosting address.
const fs = require("fs");
const path = require("path");

const base = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https:\/\/[^/\s]+(\/[^\s]*)?$/.test(base)) {
  console.error("Give the HTTPS base address, e.g. https://oak-msp.github.io/oak-out-of-hours-send");
  process.exit(1);
}
const origin = new URL(base).origin; // AppDomain must be the site only, without a path

const root = path.join(__dirname, "..");
let xml = fs.readFileSync(path.join(root, "manifest.xml"), "utf8");
xml = xml.split("<AppDomain>https://YOUR-HOST</AppDomain>").join("<AppDomain>" + origin + "</AppDomain>");
xml = xml.split("https://YOUR-HOST").join(base);
fs.writeFileSync(path.join(root, "manifest.deploy.xml"), xml);
console.log("Wrote manifest.deploy.xml for " + base);
