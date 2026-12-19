#!/usr/bin/env node
/**
 * Rasterizes preview.svg into a crisp wide 3x2 preview.png (2400x800, 3:1 ratio)
 * using a local headless Chromium/Chrome/Edge binary with an isolated temp profile.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const SVG_PATH = path.join(ROOT_DIR, "preview.svg");
const PNG_PATH = path.join(ROOT_DIR, "preview.png");

const WIDTH = 2400;
const HEIGHT = 800;

function findBrowser() {
  const pf = process.env.PROGRAMFILES || "";
  const pf86 = process.env["PROGRAMFILES(X86)"] || "";
  const candidates =
    process.platform === "win32"
      ? [
          process.env.CHROME_PATH,
          pf && path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
          pf86 && path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
          pf && path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
          pf86 && path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
        ]
      : process.platform === "darwin"
        ? [
            process.env.CHROME_PATH,
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
          ]
        : [
            process.env.CHROME_PATH,
            "/usr/bin/google-chrome",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
          ];

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function main() {
  if (!fs.existsSync(SVG_PATH)) {
    throw new Error("preview.svg not found — run `node scripts/generate.mjs` first.");
  }

  const browser = findBrowser();
  if (!browser) {
    throw new Error(
      "No headless Chrome/Chromium/Edge binary found. Set CHROME_PATH and retry.",
    );
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "excalidraw-paymos-"));
  const htmlPath = path.join(tmpDir, "render.html");
  const profileDir = path.join(tmpDir, "profile");
  const svgContent = fs.readFileSync(SVG_PATH, "utf8");

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #FAF8F5; }
  svg { display: block; width: ${WIDTH}px; height: ${HEIGHT}px; }
</style>
</head>
<body>${svgContent}</body>
</html>`;

  try {
    fs.writeFileSync(htmlPath, html, "utf8");
    const url = pathToFileURL(htmlPath).href;
    execFileSync(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        `--user-data-dir=${profileDir}`,
        `--window-size=${WIDTH},${HEIGHT}`,
        `--screenshot=${PNG_PATH}`,
        url,
      ],
      { stdio: "pipe", timeout: 30000 },
    );

    const buf = fs.readFileSync(PNG_PATH);
    const pngW = buf.readUInt32BE(16);
    const pngH = buf.readUInt32BE(20);
    if (pngW !== WIDTH || pngH !== HEIGHT) {
      throw new Error(`Unexpected PNG dimensions ${pngW}x${pngH}, expected ${WIDTH}x${HEIGHT}`);
    }
    console.log(
      `Rendered preview.png (${pngW}x${pngH}, ${buf.length} bytes) via ${path.basename(browser)}.`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
