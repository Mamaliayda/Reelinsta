/* تا جوانترینی — Aryas Javan
   موتور صحنه: هر حالت از t (زمان ویدیو) به‌صورت قطعی ساخته می‌شود.
   هیچ انیمیشن CSS یا ساعت سیستمی در خروجی دخالت ندارد؛ رندر فریم‌به‌فریم است. */

const TINTS = ["#f3d692", "#86e2d2", "#f6a8c6", "#b9a8ff"];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, k) => a + (b - a) * k;
const easeOutCubic = (k) => 1 - Math.pow(1 - k, 3);
const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const smooth = (a, b, v) => easeInOutCubic(clamp01((v - a) / (b - a)));

/* ---------- تصادفی قطعی ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const S = {
  ready: false,
  stmts: [],
  times: [],
  centers: [],
  vpCenter: 0,
};

function esc(str) {
  return str.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

/* ---------- ساخت صحنه ---------- */
function boot(project) {
  const L = project.lyrics;
  S.data = L;
  S.grid = L.grid;
  S.sections = L.sections;
  S.lines = L.lines;

  const canvas = document.getElementById("canvas");
  canvas.innerHTML = "";

  S.stmts = L.lines.map((line, i) => {
    const tint = TINTS[line.tint % TINTS.length];
    const el = document.createElement("div");
    el.className = "stmt";
    el.style.setProperty("--tint", tint);
    el.innerHTML =
      '<span class="ln">' + String(i + 1).padStart(2, "0") + "</span>" +
      '<span class="kw">' + esc(line.kw) + "</span>" +
      '<span class="body"><span class="ghost">' + esc(line.text) + "</span>" +
      '<span class="overlay"><span class="typed"></span><span class="caret"></span></span></span>';
    canvas.appendChild(el);
    return {
      el,
      typed: el.querySelector(".typed"),
      caret: el.querySelector(".caret"),
      kw: el.querySelector(".kw"),
      ln: el.querySelector(".ln"),
      chars: Array.from(line.text),
      text: line.text,
      last: -1,
    };
  });

  S.times = computeTimes(L.grid, L.lines);
  S.ends = L.lines.map((l, i) =>
    typeof l.end === "number" ? l.end : (i + 1 < L.lines.length ? L.lines[i + 1].at : l.at + L.grid.bar)
  );
  drawBackground();
  drawPulse();
  drawFade();
}

async function relayout() {
  const vp = document.querySelector(".viewport");
  S.vpCenter = vp.clientHeight * 0.5;
  // ارتفاع‌ها را پس از لود فونت دوباره بخوان
  S.centers = S.stmts.map((s) => s.el.offsetTop + s.el.offsetHeight / 2);
  S.docH = document.getElementById("canvas").scrollHeight;
  S.vpH = vp.clientHeight;
  const th = document.getElementById("thumb");
  S.track = th ? S.vpH * 0.88 - th.offsetHeight : 1;
  S.ready = true;
}

/* ---------- پس‌زمینه (یک‌بار کشیده می‌شود، بعد فقط کامپوزیت) ---------- */
function drawBackground() {
  const c = document.getElementById("bgcanvas");
  const ctx = c.getContext("2d");
  const W = 1080, H = 1920;
  ctx.clearRect(0, 0, W, H);

  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#101830");
  base.addColorStop(0.34, "#080d1c");
  base.addColorStop(0.72, "#050810");
  base.addColorStop(1, "#03040a");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  /* هاله‌ها */
  ctx.globalCompositeOperation = "lighter";
  const g1 = ctx.createRadialGradient(920, 140, 0, 920, 140, 620);
  g1.addColorStop(0, "rgba(243,214,146,0.16)");
  g1.addColorStop(0.5, "rgba(243,214,146,0.06)");
  g1.addColorStop(1, "rgba(243,214,146,0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(150, 1700, 0, 150, 1700, 720);
  g2.addColorStop(0, "rgba(134,226,210,0.15)");
  g2.addColorStop(0.55, "rgba(134,226,210,0.045)");
  g2.addColorStop(1, "rgba(134,226,210,0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";

  /* ستاره‌ها */
  const r = rng(20241226);
  for (let i = 0; i < 300; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = 0.5 + Math.pow(r(), 3) * 2.0;
    const a = 0.08 + Math.pow(r(), 2) * 0.5;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(222,233,255," + a.toFixed(3) + ")";
    ctx.fill();
  }
  for (let i = 0; i < 16; i++) {
    const x = r() * W;
    const y = r() * H;
    const rr = 12 + r() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    g.addColorStop(0, "rgba(238,245,255,0.42)");
    g.addColorStop(1, "rgba(238,245,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  }

  /* بوکه‌ی محو */
  for (let i = 0; i < 7; i++) {
    const x = r() * W;
    const y = r() * H;
    const rr = 40 + r() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    g.addColorStop(0, "rgba(226,236,255,0.10)");
    g.addColorStop(0.6, "rgba(226,236,255,0.03)");
    g.addColorStop(1, "rgba(226,236,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  }

  /* وینیت */
  const v = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.18, W / 2, H * 0.46, H * 0.72);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.58)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  const edge = ctx.createLinearGradient(0, 0, 0, H);
  edge.addColorStop(0, "rgba(4,5,12,0.62)");
  edge.addColorStop(0.2, "rgba(4,5,12,0)");
  edge.addColorStop(0.76, "rgba(4,5,12,0)");
  edge.addColorStop(1, "rgba(4,5,12,0.72)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);
}

function drawPulse() {
  const c = document.getElementById("pulsecanvas");
  const ctx = c.getContext("2d");
  const W = 1080, H = 1920;
  ctx.clearRect(0, 0, W, H);
  const g1 = ctx.createRadialGradient(800, 300, 0, 800, 300, 640);
  g1.addColorStop(0, "rgba(243,214,146,0.30)");
  g1.addColorStop(0.55, "rgba(243,214,146,0.08)");
  g1.addColorStop(1, "rgba(243,214,146,0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);
  const g2 = ctx.createRadialGradient(240, 1660, 0, 240, 1660, 700);
  g2.addColorStop(0, "rgba(134,226,210,0.22)");
  g2.addColorStop(0.6, "rgba(134,226,210,0.05)");
  g2.addColorStop(1, "rgba(134,226,210,0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);
}

/* فید بالا/پایین ناحیهٔ کد: پیکسل‌های همان پس‌زمینه با آلفای نزولی
   تا لبه هیچ اختلاف رنگی دیده نشود */
function drawFade() {
  const f = document.getElementById("fadecanvas");
  const ctx = f.getContext("2d");
  const bg = document.getElementById("bgcanvas");
  const W = 1080;
  const vp = document.querySelector(".viewport");
  const top = vp.offsetTop;
  const h = vp.offsetHeight;
  const band = 190;
  ctx.clearRect(0, 0, W, 1920);

  const drawBand = (y, height, fromTop) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, W, height);
    ctx.clip();
    ctx.drawImage(bg, 0, y, W, height, 0, y, W, height);
    const g = ctx.createLinearGradient(0, y, 0, y + height);
    if (fromTop) {
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(0.45, "rgba(0,0,0,0.55)");
      g.addColorStop(1, "rgba(0,0,0,0)");
    } else {
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(0.55, "rgba(0,0,0,0.55)");
      g.addColorStop(1, "rgba(0,0,0,1)");
    }
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, height);
    ctx.restore();
  };

  drawBand(top - 6, band, true);
  drawBand(top + h - band + 6, band, false);
}

/* زمان شروع هر سطر (ثانیه در آهنگ اصلی)
   اولویت: lines[i].at → وگرنه یک میزان بعد از سطر قبلی (یا یک میزان × bars) */
function computeTimes(grid, lines) {
  const times = [];
  let prev = grid.lyricStart;
  lines.forEach((l, i) => {
    if (typeof l.at === "number") times[i] = l.at;
    else if (i === 0) times[i] = grid.lyricStart;
    else times[i] = prev + grid.bar * (typeof l.bars === "number" ? l.bars : 1);
    prev = times[i];
  });
  return times;
}

/* ---------- کمکی ---------- */
function sectionIndexFor(lineNo) {
  let k = 0;
  S.sections.forEach((s, i) => {
    if (lineNo >= s.lines[0]) k = i;
  });
  return k;
}

function cameraAt(song, lineNo) {
  const si = sectionIndexFor(lineNo);
  const cur = S.sections[si].camera;
  const prev = si > 0 ? S.sections[si - 1].camera : cur;
  const start = S.times[S.sections[si].lines[0] - 1];
  const e = easeInOutCubic(clamp01((song - start) / 1.4));
  return {
    scale: lerp(prev.scale, cur.scale, e),
    x: lerp(prev.x, cur.x, e),
    rot: lerp(prev.rot, cur.rot, e),
    t: e,
    si,
    start,
  };
}

/* پانچ‌زوم: روی سطرهایی که در lyrics.json مقدار punch دارند */
function punchAt(song, idx) {
  if (idx < 0) return { k: 1 };
  const line = S.lines[idx];
  const amp = line.punch;
  if (!amp || amp <= 1) return { k: 1 };
  const start = S.times[idx];
  const end = S.ends[idx];
  const span = end - start;
  const inAt = start + span * 0.52;
  const hold = Math.min(1.15, span * 0.22);
  const ramp = 0.42;
  if (song < inAt - ramp || song > inAt + hold + ramp) return { k: 1 };
  let e;
  if (song < inAt) e = easeInOutCubic((song - (inAt - ramp)) / ramp);
  else if (song <= inAt + hold) e = 1;
  else e = 1 - easeInOutCubic((song - (inAt + hold)) / ramp);
  // سقف زوم: خط‌های فارسی بلندند و زوم زیاد متن را از کادر بیرون می‌برد
  return { k: 1 + (amp - 1) * 0.34 * e };
}

/* ---------- قلب رندر ---------- */
function seek(t) {
  if (!S.ready) return;
  const g = S.grid;
  const dur = g.duration;
  t = Math.max(0, Math.min(t, dur));
  const song = g.windowStart + t;
  const beat = g.beatInterval;
  const pulse = Math.pow(1 - (((song - g.beat0) % beat) / beat), 3);

  /* خط فعال */
  let idx = -1;
  for (let i = 0; i < S.times.length; i++) if (song >= S.times[i] - 0.02) idx = i;

  /* اسکرول عمودی */
  const center = S.vpCenter;
  let y;
  if (idx < 0) {
    y = center - S.centers[0];
  } else {
    const u = easeOutCubic(clamp01((song - S.times[idx]) / 0.92));
    const prev = idx > 0 ? S.centers[idx - 1] : S.centers[0];
    y = center - lerp(prev, S.centers[idx], u);
  }

  /* دوربین + پانچ‌زوم روی سطر کلیدی */
  const cam = cameraAt(song, idx < 0 ? 1 : idx + 1);
  const canvas = document.getElementById("canvas");
  const punch = punchAt(song, idx);
  const scale = cam.scale * punch.k;
  if (idx >= 0) canvas.style.transformOrigin = "47% " + S.centers[idx].toFixed(1) + "px";
  canvas.style.transform =
    "translate3d(" + cam.x.toFixed(2) + "px," + y.toFixed(2) + "px,0) scale(" +
    scale.toFixed(4) + ") rotate(" + cam.rot.toFixed(3) + "deg)";

  /* سطرها */
  S.stmts.forEach((st, i) => {
    const start = S.times[i];
    const has = song >= start;
    const isActive = i === idx;

    /* تایپ */
    let k = 0;
    if (has) {
      const span = Math.max(0.7, S.ends[i] - start);
      const typeWin = Math.min(2.9, Math.max(0.9, span * 0.68));
      const p = clamp01((song - start) / typeWin);
      k = Math.round(p * st.chars.length);
      if (!isActive) k = st.chars.length;
    }
    const shown = has ? k : st.chars.length;
    if (shown !== st.last) {
      st.typed.textContent = st.chars.slice(0, shown).join("");
      st.last = shown;
    }

    /* روشنایی */
    let op = 0;
    if (has) {
      // عمق: سطرهای قدیمی‌تر محوتر
      op = isActive ? 1 : Math.max(0.1, 0.40 * Math.pow(0.78, idx - i - 1));
    } else op = 0.05;
    st.el.style.opacity = op.toFixed(3);
    st.el.classList.toggle("on", isActive);
    st.kw.style.opacity = (isActive ? 0.72 : 0.3).toFixed(2);

    /* مکان‌نما */
    let caretOp = 0;
    if (isActive) {
      const typing = k < st.chars.length;
      if (typing) caretOp = 0.95;
      else caretOp = Math.sin(2 * Math.PI * 1.05 * t) > -0.2 ? 0.9 : 0.06;
    }
    st.caret.style.opacity = caretOp.toFixed(2);
  });

  /* اسکرول‌بار سند */
  const thumb = S.thumbEl || (S.thumbEl = document.getElementById("thumb"));
  if (thumb) {
    const ratio = clamp01(-y / Math.max(1, S.docH - S.vpH));
    thumb.style.transform = "translateY(" + (ratio * S.track).toFixed(1) + "px)";
  }

  /* کروم و پاورقی */
  const chrome = document.getElementById("chrome");
  const ci = smooth(0.0, 0.85, t);
  chrome.style.opacity = ci.toFixed(3);
  chrome.style.transform = "translateY(" + ((1 - ci) * -18).toFixed(2) + "px)";

  const vp = document.querySelector(".viewport");
  vp.style.opacity = smooth(0.15, 1.0, t).toFixed(3);

  const footOp = smooth(0.9, 2.4, t).toFixed(3);
  const footer = document.getElementById("footer");
  footer.style.opacity = footOp;
  const status = document.getElementById("status");
  if (status) status.style.opacity = footOp;

  /* ضربِ نور */
  const pulseEl = S.pulseEl || (S.pulseEl = document.getElementById("pulsecanvas"));
  pulseEl.style.opacity = (0.12 + 0.30 * pulse).toFixed(3);

  /* نوار نورِ گذار بخش‌ها */
  const sweep = document.getElementById("sweep");
  if (cam.si > 0) {
    const u = clamp01((song - cam.start) / 1.25);
    if (u > 0 && u < 1) {
      sweep.style.opacity = (Math.sin(Math.PI * u) * 0.85).toFixed(3);
      sweep.style.transform =
        "rotate(9deg) translateX(" + lerp(-1500, 2100, easeInOutCubic(u)).toFixed(1) + "px)";
    } else {
      sweep.style.opacity = "0";
    }
  } else {
    sweep.style.opacity = "0";
  }

  /* CTA و پایان */
  const cta = document.getElementById("cta");
  cta.style.opacity = smooth(dur - 3.9, dur - 2.3, t).toFixed(3);

  const st = document.getElementById("status");
  if (st) {
    const ln = document.getElementById("stLn");
    const col = document.getElementById("stCol");
    const pct = document.getElementById("stPct");
    ln.textContent = "Ln " + (idx < 0 ? 1 : idx + 1) + ", Col " + (idx < 0 ? 0 : S.stmts[idx].last || 0);
    col.textContent = "UTF-8";
    pct.textContent = Math.round((t / dur) * 100) + "%";
  }

  document.getElementById("pbar").style.width = ((t / dur) * 100).toFixed(3) + "%";
  document.getElementById("fade").style.opacity = smooth(dur - 0.9, dur - 0.02, t).toFixed(3);
}

/* ---------- راه‌اندازی ---------- */
window.seek = seek;
window.boot = boot;
window.relayout = relayout;

window.__ready = (async function () {
  if (!window.project) {
    const res = await fetch("../data/lyrics.json");
    window.project = { lyrics: await res.json() };
  }
  boot(window.project);
  await document.fonts.ready;
  await document.fonts.load('500 84px Vazir');
  await document.fonts.load('400 26px Mono');
  await relayout();
  return true;
})();

window.__ready.then(() => {
  if (window.__renderMode) return;
  const loop = () => {
    seek((performance.now() / 1000) % window.project.lyrics.grid.duration);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
