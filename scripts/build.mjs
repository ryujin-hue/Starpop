import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

function fail(message) {
  console.error(`Build verification failed: ${message}`);
  process.exit(1);
}

const assets = [
  "index.html",
  "styles.css",
  "core.js",
  "app.js",
  "functions/api/media.js",
  "_headers",
  "legacy-offline/index.html"
];
for (const asset of assets) {
  if (!existsSync(asset)) fail(`missing ${asset}`);
}

const html = readFileSync("index.html", "utf8");
for (const match of html.matchAll(/(?:href|src)="\/([^"?#]+)(?:\?[^"]*)?"/g)) {
  const path = match[1];
  if (path.startsWith("api/")) continue;
  if (!existsSync(path)) fail(`index.html references missing /${path}`);
}

const proxy = readFileSync("functions/api/media.js", "utf8");
if (!proxy.includes("https://kpoprs-api.mlvv.workers.dev/media")) {
  fail("Kpoprs API endpoint is missing from the Pages Function");
}
if (!proxy.includes("export async function onRequest")) {
  fail("Pages Function handler is missing");
}

for (const file of ["core.js", "app.js", "functions/api/media.js"]) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

const total = assets.reduce((sum, asset) => sum + statSync(asset).size, 0);
console.log(
  `Build verification passed: static Cloudflare Pages site ready (${(total / 1024).toFixed(1)} KB checked assets).`
);
