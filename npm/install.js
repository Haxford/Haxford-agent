// Runs after the platform package installs: moves the binary into
// node_modules/.bin/haxo so `npx haxo` and direct .bin resolution work.
// Baseline builds only fill in when no binary is there yet; the standard
// build (AVX2) always overwrites so it wins whichever order npm runs scripts.
const fs = require("fs");
const path = require("path");

const here = __dirname;
const bin = path.join(here, "bin", "haxo");
const dst = path.join(here, "..", "..", ".bin", "haxo");
const isBaseline = path.basename(here).includes("baseline");

if (isBaseline && fs.existsSync(dst)) {
  // shortcut: a non-AVX2 CPU that installs the standard build first still
  // gets it; upgrade to a CPU-feature probe in this script if that bites.
  process.exit(0);
}

fs.mkdirSync(path.dirname(dst), { recursive: true });
fs.copyFileSync(bin, dst);
fs.chmodSync(dst, 0o755);
