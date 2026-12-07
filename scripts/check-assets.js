#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
// Team logos are not bundled: the node helper downloads and caches them from
// https://github.com/mrjrask/images (see logo-cache.js), so only the font is checked.
const requiredPaths = [
  'fonts/TimesSquare-m105.ttf'
];

let failures = 0;
function check(condition, message) {
  if (condition) console.log(`✅ ${message}`);
  else { console.error(`❌ ${message}`); failures += 1; }
}

for (const rel of requiredPaths) {
  check(fs.existsSync(path.join(ROOT, rel)), `${rel} exists`);
}

if (failures > 0) process.exitCode = 1;
else console.log('All asset checks passed.');
