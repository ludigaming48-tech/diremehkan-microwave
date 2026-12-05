// Render MicrowaveShort still frames on CI (GitHub Actions, CPU/SwiftShader).
// Adapted from scripts/microwave-stills.mjs (local version: hardcoded Chrome path,
// gl:"angle" GPU — NOT usable on runners). This version mirrors
// scripts/microwave-render-cpu.mjs: Chrome via CHROME_EXECUTABLE env (set by the
// workflow after `npx remotion browser ensure`) with glob fallback, gl:"swangle".
// Usage: node scripts/microwave-stills-ci.mjs <outPrefix> <frame,frame,...> [scale]
//   e.g. node scripts/microwave-stills-ci.mjs out/stills/v3- 20,100,220 1
// Bundles ONCE, then renderStill per frame (jpegQuality 88, scale default 0.5;
// pass 1 for full 1080x1920 QA frames).
import fs from "node:fs";
if (process.env.REMOTION_TMP) { fs.mkdirSync(process.env.REMOTION_TMP, { recursive: true }); process.env.TEMP = process.env.TMP = process.env.REMOTION_TMP; }
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";

const [prefix, framesArg, scaleArg = "0.5"] = process.argv.slice(2);
if (!prefix || !framesArg) {
  console.error("usage: node scripts/microwave-stills-ci.mjs <outPrefix> <frame,frame,...> [scale]");
  process.exit(2);
}
const frames = framesArg.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
if (frames.length === 0) { console.error("no valid frames"); process.exit(2); }

const browserExecutable = (() => {
  if (process.env.CHROME_EXECUTABLE) return process.env.CHROME_EXECUTABLE;
  const cands = [
    ...fs.globSync("node_modules/.remotion/chrome-headless-shell/**/chrome-headless-shell"),
    ...fs.globSync(`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell`),
    ...fs.globSync(`${process.env.HOME}/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`),
  ];
  const hit = cands.find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } });
  if (hit) { console.log(`chrome-headless-shell (glob): ${hit}`); return hit; }
  console.error("chrome-headless-shell TIDAK ditemukan: jalankan `npx remotion browser ensure` atau set CHROME_EXECUTABLE");
  process.exit(1);
})();

// CPU render (SwiftShader) — same chromiumOptions as microwave-render-cpu.mjs.
const chromiumOptions = { gl: "swangle", flags: { "enable-unsafe-swiftshader": true } };
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts"), publicDir: path.resolve("public") });
const composition = await selectComposition({ serveUrl, id: "MicrowaveShort", browserExecutable, chromiumOptions });
const onBrowserLog = (l) => { if (l.type === "error" || l.type === "warning") console.log(`[${l.type}]`, l.text.slice(0, 300)); };
const scale = Number(scaleArg);
console.log(`Rendering ${frames.length} stills at scale ${scale} -> ${prefix}*`);
for (const f of frames) {
  const t0 = Date.now();
  await renderStill({ composition, serveUrl, frame: f, output: `${prefix}${f}.jpg`, imageFormat: "jpeg", jpegQuality: 88, scale,
    browserExecutable, chromiumOptions, timeoutInMilliseconds: 180000, onBrowserLog });
  console.log("still", f, ((Date.now() - t0) / 1000).toFixed(1) + "s");
}
console.log(`Stills done: ${frames.length} frames -> ${prefix}*`);
