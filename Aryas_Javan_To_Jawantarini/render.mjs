/* رندر فریم‌به‌فریم با Chromium هدلس + ffmpeg
  استفاده:
    node render.mjs                 → ویدیوی نهایی (1080x1920, 60fps, با صدا)
    node render.mjs --preview       → پیش‌نمایش (540x960, 30fps)
    node render.mjs --stills 3,12   → چند فریم PNG برای بازبینی
    node render.mjs --from 0 --to 6 → رندر یک بازه (برای آزمون سریع)

   نیازمندی‌ها: node >= 20، پکیج‌های playwright-core و @sparticuz/chromium، و ffmpeg در PATH
   (یا متغیر محیطی FFMPEG=/path/to/ffmpeg)
*/
import { chromium } from "playwright-core";
import sparticuz from "@sparticuz/chromium";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { ensureChromiumLibs } from "./tools/chromium-libs.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const config = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const lyrics = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "lyrics.json"), "utf8"));
const FFMPEG = process.env.FFMPEG || "ffmpeg";

const preview = has("--preview");
const silent = has("--silent"); // بدون میکس صدا (برای رندر تکه‌تکه)
const stills = val("--stills", null);
const fps = preview ? Math.min(config.previewFps || 30, config.fps) : config.fps;
const scale = preview ? config.previewScale || 0.5 : 1;
const crf = preview ? 26 : config.crf;
const tFrom = Number(val("--from", 0));
const tTo = Number(val("--to", config.duration));
const duration = Math.max(0.1, Math.min(config.duration, tTo) - tFrom);

fs.mkdirSync(path.join(ROOT, "output"), { recursive: true });

/* ---------- مرورگر ---------- */
const env = { ...process.env };
const libs = await ensureChromiumLibs();
if (libs) env.LD_LIBRARY_PATH = [libs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");

const browser = await chromium.launch({
  args: [...sparticuz.args, "--allow-file-access-from-files", "--font-render-hinting=none"],
  executablePath: await sparticuz.executablePath(),
  env,
});

const page = await browser.newPage({
  viewport: { width: config.width, height: config.height },
  deviceScaleFactor: scale,
});
page.on("pageerror", (e) => console.error("[page]", e.message));
page.on("console", (m) => {
  if (m.type() === "error") console.error("[console]", m.text());
});

await page.addInitScript((payload) => {
  window.project = payload;
  window.__renderMode = true;
}, { lyrics });
await page.goto("file://" + path.join(ROOT, "src", "index.html"));
await page.evaluate(() => window.__ready);
await page.evaluate(() => window.relayout());

const seek = (t) => page.evaluate((tt) => window.seek(tt), t);

/* ---------- حالت عکس‌های بازبینی ---------- */
if (stills) {
  const dir = path.join(ROOT, "output", "stills");
  fs.mkdirSync(dir, { recursive: true });
  for (const spec of stills.split(",")) {
    const t = Number(spec);
    await seek(t);
    const file = path.join(dir, `t${String(t.toFixed(2)).padStart(5, "0")}.png`);
    await page.screenshot({ path: file });
    console.log("still:", path.relative(ROOT, file));
  }
  await browser.close();
  process.exit(0);
}

/* ---------- رندر ---------- */
const total = Math.round(fps * duration);
const tag = val("--out", preview ? "preview_silent" : "final_silent");
const outFile = path.join(ROOT, "output", tag + ".mp4");

const ffArgs = [
  "-y", "-v", "error",
  "-f", "image2pipe", "-framerate", String(fps),
  config.screenshotFormat === "jpeg" ? "-vcodec" : "-c:v",
  config.screenshotFormat === "jpeg" ? "mjpeg" : "png",
  "-i", "-",
  "-vf", "scale=in_range=full:out_range=tv,format=yuv420p",
  "-c:v", "libx264", "-preset", preview ? "veryfast" : "medium",
  "-crf", String(crf),
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-r", String(fps), "-movflags", "+faststart",
  outFile,
];

const enc = spawn(FFMPEG, ffArgs, { stdio: ["pipe", "inherit", "inherit"] });
const done = once(enc, "exit");
const cdp = await page.context().newCDPSession(page);

const t0 = Date.now();
for (let i = 0; i < total; i++) {
  const t = tFrom + i / fps;
  await seek(t);
  const shot = await cdp.send("Page.captureScreenshot", {
    format: config.screenshotFormat || "jpeg",
    quality: config.screenshotQuality || 94,
    optimizeForSpeed: true,
    fromSurface: false,
  });
  const buf = Buffer.from(shot.data, "base64");
  if (!enc.stdin.write(buf)) await once(enc.stdin, "drain");
  if (i % 300 === 0 || i === total - 1) {
    const el = (Date.now() - t0) / 1000;
    const eta = (el / (i + 1)) * (total - i - 1);
    console.log(`frame ${i + 1}/${total}  ${el.toFixed(0)}s  ETA ${eta.toFixed(0)}s`);
  }
}
enc.stdin.end();
const [code] = await done;
await browser.close();
if (code) throw new Error("ffmpeg exit " + code);
console.log("ویدیوی بی‌صدا:", path.relative(ROOT, outFile));

/* ---------- صدا ---------- */
if (silent) {
  console.log("تکهٔ بی‌صدا آماده شد:", path.relative(ROOT, outFile));
  process.exit(0);
}
const mix = path.join(ROOT, "output", "mix.wav");
const finalFile = path.join(ROOT, "output", preview ? "preview.mp4" : "final.mp4");
if (!fs.existsSync(mix)) {
  console.log("output/mix.wav نیست → خروجی بی‌صدا می‌مانَد. اول tools/audio_mix.py را اجرا کن.");
  fs.copyFileSync(outFile, finalFile);
} else {
  const mux = spawn(
    FFMPEG,
    [
      "-y", "-v", "error",
      "-i", outFile, "-i", mix,
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy",
      "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
      "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
      "-shortest", "-movflags", "+faststart",
      finalFile,
    ],
    { stdio: ["ignore", "inherit", "inherit"] }
  );
  const [mcode] = await once(mux, "exit");
  if (mcode) throw new Error("ffmpeg mux exit " + mcode);
  console.log("خروجی نهایی:", path.relative(ROOT, finalFile));
}
