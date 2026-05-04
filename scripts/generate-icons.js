#!/usr/bin/env node
// scripts/generate-icons.js
// Generates simple placeholder SVG icons and saves as data URIs.
// In production, replace icons/ with real PNGs.
// Run: node scripts/generate-icons.js

const fs   = require("fs");
const path = require("path");

const sizes = [16, 48, 128];
const iconsDir = path.join(__dirname, "../icons");

if (!fs.existsSync(iconsDir)) fs.mkdirSync(iconsDir);

// Minimal SVG — a circuit-like dot grid on dark bg
// For real icons, export PNGs from your design tool and drop them in icons/
sizes.forEach(size => {
  const r = Math.max(2, size / 8);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${size * 0.15}" fill="#0d0d0d"/>
  <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="#00ff88"/>
  <circle cx="${size/2}" cy="${size/2}" r="${r * 2.2}" fill="none" stroke="#00ff88" stroke-width="${Math.max(1, size/24)}"/>
</svg>`;
  // Write as SVG — rename to .png if your toolchain converts them
  fs.writeFileSync(path.join(iconsDir, `icon${size}.svg`), svg);
  console.log(`Created icons/icon${size}.svg`);
});

console.log("⚠ Replace .svg with real .png files before publishing!");
