import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const jsFiles = [
  "core.js",
  "app.js",
  "functions/api/media.js",
  "scripts/lint.mjs",
  "scripts/build.mjs",
  "tests/core.test.mjs"
];

for (const file of jsFiles) {
  if (!existsSync(file)) {
    console.error(`Lint failed: missing ${file}`);
    process.exit(1);
  }
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

const html = readFileSync("index.html", "utf8");
const requiredTokens = [
  '<html lang="en"',
  'name="viewport"',
  "<title>",
  "styles.css",
  "core.js",
  "app.js",
  'id="heroCards"',
  "data-gacha-room",
  'id="collectionGrid"',
  'id="historyList"',
  'id="cardDialog"',
  'id="revealDialog"',
  'id="confirmDialog"'
];
for (const token of requiredTokens) {
  if (!html.includes(token)) {
    console.error(`Lint failed: index.html is missing ${token}`);
    process.exit(1);
  }
}

const css = readFileSync("styles.css", "utf8");
if (!css.includes("prefers-reduced-motion")) {
  console.error("Lint failed: styles.css must respect prefers-reduced-motion");
  process.exit(1);
}
if (!css.includes("aspect-ratio")) {
  console.error("Lint failed: styles.css must reserve card space to avoid layout shift");
  process.exit(1);
}

const app = readFileSync("app.js", "utf8");
const combined = `${html}\n${app}\n${readFileSync("core.js", "utf8")}`;
if (combined.includes("data/cards.json")) {
  console.error("Lint failed: mock card data must not be referenced");
  process.exit(1);
}
if (!app.includes("/api/media")) {
  console.error("Lint failed: app.js must load cards from /api/media");
  process.exit(1);
}

console.log(`Lint passed: ${jsFiles.length} JS files parsed, HTML/CSS structure verified.`);
