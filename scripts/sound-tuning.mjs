#!/usr/bin/env node
// 開発用の音量調整: 音声ファイルの取得、ローカル配信、Web 開発サーバーの起動を一度に行う。
// 配信サーバーは localhost からの要求を拒否するので、ファイルを dist-sounds/ に一度だけ取得してここから配る。
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const DIR = path.join(ROOT, "dist-sounds");
const SOURCE = "https://api.jace-s.com/hush-garden/sounds/";
const WEB_PORT = Number(process.env.WEB_PORT ?? 8095);
const SOUND_PORT = Number(process.env.SOUND_PORT ?? 8790);

/** 不足しているファイルだけを取得する。ビルド済みの dist-sounds/ があればそのまま使う。 */
async function fetchMissing() {
  const manifestFile = path.join(DIR, "manifest.json");
  let manifest;
  if (fs.existsSync(manifestFile)) manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  else {
    const response = await fetch(SOURCE + "manifest.json");
    if (!response.ok) throw new Error("manifest: HTTP " + response.status);
    manifest = await response.json();
  }
  const missing = manifest.recordings.flatMap((r) => r.files).filter((file) => {
    const target = path.join(DIR, file.path);
    return !fs.existsSync(target) || fs.statSync(target).size !== file.bytes;
  });
  if (missing.length) console.log(`downloading ${missing.length} sound files (${(missing.reduce((s, f) => s + f.bytes, 0) / 1e6).toFixed(0)} MB) into dist-sounds/`);
  for (let i = 0; i < missing.length; i += 3) {
    await Promise.all(missing.slice(i, i + 3).map(async (file) => {
      const response = await fetch(SOURCE + file.path);
      if (!response.ok) throw new Error(file.path + ": HTTP " + response.status);
      const target = path.join(DIR, file.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(await response.arrayBuffer()));
    }));
    if (i % 30 === 0) console.log(`  ${i}/${missing.length}`);
  }
  // 取得がすべて終わってから manifest を置く。
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
}

function serve() {
  http.createServer((req, res) => {
    const file = path.resolve(DIR, "." + decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname));
    if (!file.startsWith(DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { "Access-Control-Allow-Origin": "*" });
      return res.end();
    }
    const type = { ".json": "application/json", ".mp3": "audio/mpeg", ".wav": "audio/wav" }[path.extname(file)] ?? "application/octet-stream";
    res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": type, "Content-Length": fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  }).listen(SOUND_PORT, "127.0.0.1");
}

await fetchMissing();
serve();
if (!process.argv.includes("--sounds-only")) {
  console.log(`\nSound tuning screen: http://localhost:${WEB_PORT}/?sound-tuning\n`);
  const expo = path.join(ROOT, "node_modules", "expo", "bin", "cli");
  spawn(process.execPath, [expo, "start", "--web", "--port", String(WEB_PORT)], { cwd: ROOT, stdio: "inherit", env: { ...process.env, EXPO_PUBLIC_HG_SOUNDS_URL: `http://localhost:${SOUND_PORT}` } }).on("exit", (code) => process.exit(code ?? 0));
}
