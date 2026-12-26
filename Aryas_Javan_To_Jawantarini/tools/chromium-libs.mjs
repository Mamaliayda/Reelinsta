/* کتابخانه‌های مشترک Chromium

   بعضی سیستم‌ها (کانتینرهای سبک، Amazon Linux و ...) libnss3/libnspr4 ندارند و
   اجرای Chromium با خطای «error while loading shared libraries: libnspr4.so» می‌شکند.
   بستهٔ @sparticuz/chromium همین کتابخانه‌ها را در bin/al2023.tar.br دارد؛
   این ماژول در صورت نیاز آن‌ها را در .cache/chromium-libs باز می‌کند و مسیر را برمی‌گرداند
   تا LD_LIBRARY_PATH ست شود. اگر سیستم خودش کتابخانه را داشته باشد هیچ کاری نمی‌کند.
*/
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function systemHasNss() {
  const dirs = ["/usr/lib/x86_64-linux-gnu", "/usr/lib64", "/usr/lib", "/lib/x86_64-linux-gnu", "/lib64"];
  return dirs.some((d) => {
    try {
      return fs.readdirSync(d).some((f) => f.startsWith("libnss3.so"));
    } catch {
      return false;
    }
  });
}

export async function ensureChromiumLibs() {
  if (process.platform !== "linux") return null;
  if (systemHasNss()) return null;

  const require = createRequire(import.meta.url);
  // package.json در exports بسته نیست، پس از مسیر ورودی بالا می‌رویم
  let pkgDir = null;
  try {
    let dir = path.dirname(require.resolve("@sparticuz/chromium"));
    for (let i = 0; i < 6 && dir !== path.dirname(dir); i++) {
      if (fs.existsSync(path.join(dir, "package.json"))) {
        pkgDir = dir;
        break;
      }
      dir = path.dirname(dir);
    }
  } catch {
    return null;
  }
  if (!pkgDir) return null;
  const br = path.join(pkgDir, "bin", "al2023.tar.br");
  if (!fs.existsSync(br)) return null;

  const cacheDir = path.join(ROOT, ".cache", "chromium-libs");
  const libDir = path.join(cacheDir, "lib");
  if (fs.existsSync(path.join(libDir, "libnss3.so"))) return libDir;

  fs.mkdirSync(cacheDir, { recursive: true });
  const tarPath = path.join(cacheDir, "al2023.tar");
  fs.writeFileSync(tarPath, zlib.brotliDecompressSync(fs.readFileSync(br)));
  const r = spawnSync("tar", ["-xf", tarPath, "-C", cacheDir], { stdio: "inherit" });
  fs.rmSync(tarPath, { force: true });
  if (r.status !== 0) return null;
  return fs.existsSync(path.join(libDir, "libnss3.so")) ? libDir : null;
}
