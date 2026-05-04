// scripts/postbuild.js
// Copies the correct manifest into dist/ after webpack.
// Usage: node scripts/postbuild.js [chrome|firefox]

const fs   = require("fs");
const path = require("path");

const target = process.argv[2] || "chrome";
const src    = target === "firefox" ? "manifest.firefox.json" : "manifest.json";
const dest   = path.join(__dirname, "../dist/manifest.json");
const srcAbs = path.join(__dirname, "..", src);

fs.copyFileSync(srcAbs, dest);
console.log(`[postbuild] Copied ${src} → dist/manifest.json (${target})`);
