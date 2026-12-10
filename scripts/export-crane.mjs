/** export-crane.mjs — 把 drawCrane 渲染到透明画布并导出 PNG（无游戏背景） */
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TMP = join(ROOT, ".tmp-crane-export");
const OUT = process.argv[2] ?? join(ROOT, "..", "crane-transparent.png");
await mkdir(TMP, { recursive: true });

// 1) 打包 crane.ts（含 rr/getLang 依赖）为浏览器 IIFE
await build({
  entryPoints: [join(ROOT, "src/game/crane.ts")],
  bundle: true,
  format: "iife",
  globalName: "CraneMod",
  platform: "browser",
  outfile: join(TMP, "crane.bundle.js"),
  logLevel: "silent",
});

// 2) 导出页：透明画布上绘制灵鹤（可在此调整姿态参数）
const html = `<!doctype html><html><body style="margin:0">
<canvas id="c" width="960" height="960"></canvas>
<script src="./crane.bundle.js"></script>
<script>
  const c = document.getElementById("c");
  const ctx = c.getContext("2d");
  const scene = { key: "day", night: false }; // drawCrane 只读取 scene.night
  // 优雅的静立姿态：微收颈、略转头
  CraneMod.drawCrane(ctx, 470, 400, 560, { bend: 0.04, tilt: 0, turn: 0.12, wings: 0, tuck: 0.06 }, scene, 1.2, false);
  window.__DONE__ = true;
</script></body></html>`;
await writeFile(join(TMP, "index.html"), html);

// 3) 静态服务 + Playwright 截图（omitBackground 保留透明）
const MIME = { ".html": "text/html", ".js": "text/javascript" };
const server = createServer(async (req, res) => {
  try {
    const raw = req.url === "/" ? "/index.html" : req.url.split("?")[0];
    const file = resolve(TMP, "." + decodeURIComponent(raw));
    if (file !== TMP && !file.startsWith(TMP + sep)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 960, height: 960 } });
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__DONE__ === true, null, { timeout: 8000 });
await page.locator("#c").screenshot({ omitBackground: true, path: OUT });
await browser.close();
server.close();
await rm(TMP, { recursive: true, force: true });
console.log("EXPORTED:", OUT);
process.exit(0);
