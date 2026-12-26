#!/usr/bin/env python3
"""رندر ریل «تا جوانترینی» — تصویربرداری با Playwright پایتون

هر فریم از تابع `window.seek(t)` صفحه گرفته می‌شود و مستقیم به ffmpeg می‌رود؛
هیچ ضبط صفحه یا انتظار زمانی وجود ندارد، پس خروجی قطعی و قابل تکرار است.

استفاده:
    python render.py                     # نسخه نهایی 1080x1920 60fps
    python render.py --preview           # پیش‌نمایش 30fps
    python render.py --stills 2,12,30    # عکس PNG برای بازبینی
    python render.py --from 0 --to 15 --silent --out part_a
    python render.py --chromium /path/to/chrome   # اگر مرورگر دلخواه داری

پیش‌نیاز: pip install playwright && playwright install chromium
(یا استفاده از کروم نصب‌شده‌ی سیستم با --channel chrome)
"""
import argparse
import base64
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def load(name):
    return json.loads((ROOT / "data" / name).read_text(encoding="utf8"))


def build_ffmpeg(fps, crf, preview, out_file):
    preset = "veryfast" if preview else "medium"
    return [
        "ffmpeg", "-y", "-v", "error",
        "-f", "image2pipe", "-framerate", str(fps), "-vcodec", "mjpeg", "-i", "-",
        "-vf", "scale=in_range=full:out_range=tv,format=yuv420p",
        "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-r", str(fps),
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-movflags", "+faststart", str(out_file),
    ]


def mux_audio(video, audio, out_file):
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(video), "-i", str(audio),
            "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
            "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
            "-shortest", "-movflags", "+faststart", str(out_file),
        ],
        check=True,
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--silent", action="store_true", help="بدون میکس صدا (برای رندر تکه‌تکه)")
    ap.add_argument("--out", default=None, help="نام فایل خروجی بدون .mp4")
    ap.add_argument("--from", dest="t_from", type=float, default=0.0)
    ap.add_argument("--to", dest="t_to", type=float, default=None)
    ap.add_argument("--stills", default=None, help="مثلاً 2,12,30")
    ap.add_argument("--chromium", default=None, help="مسیر اجرایی مرورگر")
    ap.add_argument("--channel", default=None, help="مثلاً chrome یا msedge")
    ap.add_argument("--ffmpeg", default=None, help="مسیر ffmpeg (پیش‌فرض: PATH)")
    args = ap.parse_args()

    if args.ffmpeg:
        os.environ["PATH"] = str(Path(args.ffmpeg).parent) + os.pathsep + os.environ.get("PATH", "")

    config = json.loads((ROOT / "config.json").read_text(encoding="utf8"))
    lyrics = load("lyrics.json")
    W, H = config["width"], config["height"]
    duration = float(lyrics["grid"]["duration"])
    fps = min(config.get("previewFps", 30), config["fps"]) if args.preview else config["fps"]
    crf = 26 if args.preview else config["crf"]
    quality = config.get("screenshotQuality", 94)

    t_from = max(0.0, min(args.t_from, duration))
    t_to = duration if args.t_to is None else min(args.t_to, duration)
    span = max(0.05, t_to - t_from)

    out_dir = ROOT / "output"
    out_dir.mkdir(exist_ok=True)

    from playwright.sync_api import sync_playwright

    launch = {
        "args": [
            "--allow-file-access-from-files",
            "--font-render-hinting=none",
            "--force-color-profile=srgb",
            "--disable-dev-shm-usage",
        ]
    }
    if args.chromium:
        launch["executable_path"] = args.chromium
    if args.channel:
        launch["channel"] = args.channel

    with sync_playwright() as pw:
        browser = pw.chromium.launch(**launch)
        page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        page.on("pageerror", lambda e: print("[page]", e, file=sys.stderr))
        page.add_init_script(
            "window.project = " + json.dumps({"lyrics": lyrics}, ensure_ascii=False) + ";"
            "window.__renderMode = true;"
        )
        page.goto((ROOT / "src" / "index.html").as_uri())
        page.evaluate("() => window.__ready")
        page.evaluate("() => window.relayout()")
        cdp = page.context.new_cdp_session(page)

        def shot(t):
            page.evaluate("t => window.seek(t)", t)
            data = cdp.send(
                "Page.captureScreenshot",
                {
                    "format": "jpeg",
                    "quality": quality,
                    "optimizeForSpeed": True,
                    "fromSurface": False,
                },
            )
            return base64.b64decode(data["data"])

        if args.stills:
            stills_dir = out_dir / "stills"
            stills_dir.mkdir(exist_ok=True)
            for spec in args.stills.split(","):
                t = float(spec)
                page.evaluate("t => window.seek(t)", t)
                png = cdp.send("Page.captureScreenshot", {"format": "png", "fromSurface": False})
                (stills_dir / f"t{t:05.2f}.png").write_bytes(base64.b64decode(png["data"]))
                print("still:", (stills_dir / f"t{t:05.2f}.png").relative_to(ROOT))
            browser.close()
            return 0

        tag = args.out or ("preview" if args.preview else "final")
        out_file = out_dir / f"{tag}.mp4"
        total = max(1, round(fps * span))
        enc = subprocess.Popen(build_ffmpeg(fps, crf, args.preview, out_file), stdin=subprocess.PIPE)
        t0 = time.time()
        for i in range(total):
            enc.stdin.write(shot(t_from + i / fps))
            if i % 300 == 0 or i == total - 1:
                elapsed = time.time() - t0
                eta = elapsed / (i + 1) * (total - i - 1)
                print(f"frame {i + 1}/{total}  {elapsed:.0f}s  ETA {eta:.0f}s", flush=True)
        enc.stdin.close()
        if enc.wait():
            raise SystemExit("ffmpeg exit " + str(enc.returncode))
        browser.close()

    print("ویدیوی بی‌صدا:", out_file.relative_to(ROOT))
    if args.silent:
        return 0

    mix = out_dir / "mix.wav"
    if not mix.exists():
        print("output/mix.wav نیست → خروجی بی‌صدا می‌مانَد (tools/audio_mix.py را اجرا کن).")
        return 0
    final = out_dir / f"{tag}-final.mp4"
    mux_audio(out_file, mix, final)
    print("خروجی نهایی:", final.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
