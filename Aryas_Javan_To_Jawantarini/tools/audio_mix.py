#!/usr/bin/env python3
"""میکس صدا برای ریل «تا جوانترینی».

موسیقی از assets/music بریده می‌شود و افکت‌های کوتاه (کلیک تایپ، بیس بخش‌ها، ووش گذار)
روی همان شبکه‌ی ضربی که تصویر استفاده می‌کند نشسته‌اند. همه‌چیز از data/lyrics.json
خوانده می‌شود، پس اگر زمان شروع شعر را تغییر بدهی، صدا هم خودش هم‌زمان می‌شود.

خروجی: output/mix.wav  (48kHz، استریو، 16bit، دقیقاً به طول ویدیو)

اجرا:  python tools/audio_mix.py [--ffmpeg PATH]
"""
import argparse
import json
import subprocess
import sys
import wave
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SR = 48000


def compute_times(grid, lines):
    """همان قاعدهٔ app.js: at دستی، وگرنه یک میزان بعد از سطر قبلی"""
    times = []
    prev = grid["lyricStart"]
    for i, line in enumerate(lines):
        if isinstance(line.get("at"), (int, float)):
            t = float(line["at"])
        elif i == 0:
            t = float(grid["lyricStart"])
        else:
            t = prev + grid["bar"] * float(lines[i - 1].get("bars", 1) or 1)
        times.append(t)
        prev = t
    return times


def read_wav_mono(path):
    with wave.open(str(path), "rb") as w:
        n, ch, sw, sr = w.getnframes(), w.getnchannels(), w.getsampwidth(), w.getframerate()
        raw = w.readframes(n)
    if sw != 2:
        raise SystemExit(f"{path}: فقط 16bit پشتیبانی می‌شود")
    data = array("h")
    data.frombytes(raw)
    if ch > 1:
        data = array("h", data[::ch])
    if sr != SR:
        raise SystemExit(f"{path}: نرخ نمونه باید {SR} باشد")
    return data


def decode_song(ffmpeg, song, start, dur):
    tmp = ROOT / "output" / "_song_win.wav"
    tmp.parent.mkdir(exist_ok=True)
    cmd = [
        ffmpeg, "-y", "-v", "error",
        "-ss", f"{start:.3f}", "-t", f"{dur:.3f}",
        "-i", str(song), "-vn", "-ac", "2", "-ar", str(SR),
        "-c:a", "pcm_s16le", str(tmp),
    ]
    subprocess.run(cmd, check=True)
    with wave.open(str(tmp), "rb") as w:
        if w.getnchannels() != 2:
            raise SystemExit("decode: خروجی باید استریو باشد")
        raw = w.readframes(w.getnframes())
    inter = array("h")
    inter.frombytes(raw)  # نمونه‌های درهم‌بافته: L R L R ...
    tmp.unlink(missing_ok=True)
    return inter


def add_clip(buf, clip, at_sec, gain):
    start = int(at_sec * SR) * 2  # استریو
    n = len(clip)
    for i in range(n):
        j = start + i * 2
        if 0 <= j < len(buf):
            v = buf[j] + int(clip[i] * gain)
            buf[j] = 32767 if v > 32767 else (-32768 if v < -32768 else v)
            buf[j + 1] = buf[j]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", default="ffmpeg")
    args = ap.parse_args()

    lyrics = json.loads((ROOT / "data" / "lyrics.json").read_text(encoding="utf8"))
    grid = lyrics["grid"]
    lines = lyrics["lines"]
    dur = grid["duration"]
    times = compute_times(grid, lines)

    song = ROOT / "assets" / "music" / "aryas_javan_to_jawantarini.mp3"
    if not song.exists():
        # نسخهٔ ریشهٔ ریپو (کپی داخل پروژه در git نگه داشته نمی‌شود)
        alt = ROOT.parent / "aryas_javan_to_jawantarini.mp3"
        if alt.exists():
            song = alt
    if not song.exists():
        raise SystemExit("فایل موسیقی پیدا نشد: " + str(song))

    mix = decode_song(args.ffmpeg, song, grid["windowStart"], dur)

    # موسیقی: کمی پایین می‌آید تا فضای افکت‌ها باز شود (مستر اصلی تا ۰dB رفته بود)
    for i in range(len(mix)):
        mix[i] = int(mix[i] * 0.86)

    click = read_wav_mono(ROOT / "assets" / "sfx" / "click.wav")
    bass = read_wav_mono(ROOT / "assets" / "sfx" / "bass.wav")
    whoosh = read_wav_mono(ROOT / "assets" / "sfx" / "whoosh.wav")

    events = []

    # خط شروع هر سطر: کلیک خیلی آرام، یک‌درمیان بلندتر (حس ریتم)
    for i in range(len(lines)):
        at = times[i] - grid["windowStart"]
        if 0 <= at < dur:
            g = 0.032 if i % 2 == 0 else 0.024
            events.append(("click", at, g))

    # شروع هر بخش: بیس نرم + ووش
    section_starts = [s["lines"][0] for s in lyrics["sections"]]
    for n, line_no in enumerate(section_starts):
        i = line_no - 1
        at = times[i] - grid["windowStart"]
        if 0 <= at < dur:
            events.append(("bass", at, 0.115 if n else 0.09))
            if n:
                events.append(("whoosh", max(0.0, at - 0.31), 0.075))

    # پایان: نفس آخر، یک ووش کوتاه روی ورود CTA
    cta_at = dur - 3.9
    if cta_at < dur:
        events.append(("whoosh", cta_at - 0.28, 0.05))

    clips = {"click": click, "bass": bass, "whoosh": whoosh}
    events.sort(key=lambda e: e[1])
    for name, at, gain in events:
        add_clip(mix, clips[name], at, gain)

    # فید ورود/خروج تا لبه‌ها کلیک نکنند و تصویر با فید سیاه هم‌خوان باشد
    fin = int(0.35 * SR)
    fout = int(1.15 * SR)
    total = len(mix) // 2
    for i in range(min(fin, total)):
        k = i / fin
        mix[i * 2] = int(mix[i * 2] * k)
        mix[i * 2 + 1] = int(mix[i * 2 + 1] * k)
    for i in range(min(fout, total)):
        k = i / fout
        j = (total - 1 - i) * 2
        mix[j] = int(mix[j] * k)
        mix[j + 1] = int(mix[j + 1] * k)

    out = ROOT / "output" / "mix.wav"
    out.parent.mkdir(exist_ok=True)
    with wave.open(str(out), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(mix.tobytes())

    print(f"نوشته شد: {out}  ({len(mix)//2/SR:.2f}s، {len(events)} رویداد افکت)")


if __name__ == "__main__":
    sys.exit(main())
