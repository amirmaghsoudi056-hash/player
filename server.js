import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { spawn } from "node:child_process";
import { mkdtemp, stat, rm, readdir } from "node:fs/promises";
import { createReadStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

const app = express();
const PORT = Number(process.env.PORT || 8080);
const MAX_BYTES = 100 * 1024 * 1024;
const TIMEOUT_MS = 90_000;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ||
  "https://amirmaghsoudi056-hash.github.io")
  .split(",").map(x => x.trim().replace(/\/$/, "")).filter(Boolean);
// Render این متغیر را خودش تنظیم می‌کند (آدرس خود سرویس)
if (process.env.RENDER_EXTERNAL_URL) ALLOWED_ORIGINS.push(process.env.RENDER_EXTERNAL_URL);

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false // اسکریپت داخل reels.html اجرا شود
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed"));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type"]
}));
app.use(express.json({ limit: "8kb" }));

app.use("/api/reels/download", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کن." }
}));

function validateInstagramUrl(raw) {
  if (typeof raw !== "string" || raw.length > 2048) {
    throw new Error("لینک معتبر نیست.");
  }
  let url;
  try { url = new URL(raw.trim()); }
  catch { throw new Error("ساختار لینک صحیح نیست."); }

  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" ||
      !(host === "instagram.com" || host.endsWith(".instagram.com"))) {
    throw new Error("فقط لینک‌های رسمی Instagram پذیرفته می‌شوند.");
  }
  if (!/^\/(reel|reels)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
    throw new Error("لینک باید مربوط به یک Instagram Reel باشد.");
  }
  url.search = "";
  url.hash = "";
  return url.toString();
}

function runYtDlp(url, outputTemplate) {
  return new Promise((resolve, reject) => {
    const args = [
      "--no-warnings", "--no-playlist", "--no-progress",
      "--restrict-filenames", "--max-filesize", String(MAX_BYTES),
      "-f", "bv*+ba/b", "-S", "vcodec:h264,ext:mp4:m4a",
      "--merge-output-format", "mp4",
      "-o", outputTemplate, url
    ];
    const child = spawn("yt-dlp", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(reject, new Error("زمان پردازش تمام شد. دوباره تلاش کن."));
    }, TIMEOUT_MS);

    child.stderr.on("data", chunk => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    child.on("error", err => finish(reject, err));
    child.on("close", code => {
      if (code === 0) return finish(resolve);
      console.error("yt-dlp failed:", stderr);
      const lower = stderr.toLowerCase();
      if (lower.includes("private") || lower.includes("login") || lower.includes("sign in")) {
        return finish(reject, new Error("این محتوا عمومی نیست یا Instagram برای مشاهده آن ورود می‌خواهد."));
      }
      if (lower.includes("max-filesize") || lower.includes("file is larger")) {
        return finish(reject, new Error("حجم ویدئو از سقف ۱۰۰ مگابایت بیشتر است."));
      }
      finish(reject, new Error("دریافت ویدئو ناموفق بود. ممکن است لینک حذف شده یا Instagram دسترسی را محدود کرده باشد."));
    });
  });
}

app.get("/", (_req, res) => {
  res.sendFile(path.join(import.meta.dirname, "reels.html"));
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "ARKA Reels API" });
});

app.post("/api/reels/download", async (req, res) => {
  let tempDir;
  try {
    const reelUrl = validateInstagramUrl(req.body?.url);
    tempDir = await mkdtemp(path.join(os.tmpdir(), "arka-reel-"));
    const outputTemplate = path.join(tempDir, `reel-${randomUUID()}.%(ext)s`);
    await runYtDlp(reelUrl, outputTemplate);

    const files = await readdir(tempDir);
    const videoName = files.find(name => /\.(mp4|mkv|webm)$/i.test(name));
    if (!videoName) throw new Error("فایل ویدئو از سرور دریافت نشد.");

    const videoPath = path.join(tempDir, videoName);
    const info = await stat(videoPath);
    if (!info.isFile() || info.size <= 0 || info.size > MAX_BYTES) {
      throw new Error("حجم فایل مجاز نیست.");
    }

    res.setHeader("Content-Type",
      videoName.toLowerCase().endsWith(".mp4") ? "video/mp4" : "application/octet-stream");
    res.setHeader("Content-Disposition", 'attachment; filename="arka-instagram-reel.mp4"');
    res.setHeader("Content-Length", String(info.size));
    res.setHeader("Cache-Control", "no-store");

    res.on("close", () => {
      if (tempDir) rm(tempDir, { recursive: true, force: true }).catch(() => {});
    });
    createReadStream(videoPath).pipe(res);
  } catch (error) {
    if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    if (!res.headersSent) res.status(400).json({
      error: error.message || "خطای نامشخص سرور."
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`ARKA Reels API listening on ${PORT}`);
});
