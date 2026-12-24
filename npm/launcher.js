#!/usr/bin/env node
// Meta-package launcher: finds the platform binary npm installed and execs it.
const { spawnSync } = require("child_process");
const targets = [
  "@haxo/darwin-arm64",
  "@haxo/darwin-x64",
  "@haxo/linux-x64",
  "@haxo/linux-arm64",
  "@haxo/linux-arm64-musl",
  "@haxo/linux-x64-musl",
  "@haxo/darwin-x64-baseline",
  "@haxo/linux-x64-baseline",
  "@haxo/linux-x64-musl-baseline",
];

for (const name of targets) {
  try {
    const bin = require.resolve(`${name}/bin/haxo`);
    const r = spawnSync(bin, process.argv.slice(2), { stdio: "inherit" });
    process.exit(r.status ?? 1);
  } catch {
    // package not installed for this platform; try the next
  }
}
console.error("haxo: no binary for this platform was installed");
process.exit(1);
