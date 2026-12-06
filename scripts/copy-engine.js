const fs = require("fs");
const path = require("path");

const srcDir = path.join(__dirname, "..", "node_modules", "stockfish", "bin");
const destDir = path.join(__dirname, "..", "extension", "engine");

fs.mkdirSync(destDir, { recursive: true });

const files = [
  "stockfish-19-lite-single.js",
  "stockfish-19-lite-single.wasm"
];

for (const file of files) {
  const src = path.join(srcDir, file);
  const dest = path.join(destDir, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing Stockfish asset: ${src}`);
  }
  fs.copyFileSync(src, dest);
  console.log(`Copied ${file} -> ${dest}`);
}

const vendorDir = path.join(__dirname, "..", "extension", "vendor");
fs.mkdirSync(vendorDir, { recursive: true });
const chessSrc = path.join(__dirname, "..", "node_modules", "chess.js", "dist", "esm", "chess.js");
const chessDest = path.join(vendorDir, "chess.mjs");
if (!fs.existsSync(chessSrc)) {
  throw new Error(`Missing chess.js asset: ${chessSrc}`);
}
fs.copyFileSync(chessSrc, chessDest);
console.log(`Copied chess.js -> ${chessDest}`);
