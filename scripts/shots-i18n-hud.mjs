/** shots-i18n-hud.mjs — i18n + HUD 目检截图（临时脚本，验证后删除） */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIST = join(ROOT, "dist");
const SHOTS = join(ROOT, "verification-shots");
mkdirSync(SHOTS, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  try {
    const raw0 = req.url.split("?")[0];
    const raw = raw0 === "/" ? "/index.html" : raw0;
    let path; try { path = decodeURIComponent(raw); } catch { path = raw; }
    const file = resolve(DIST, "." + path);
    if (file !== DIST && !file.startsWith(DIST + sep)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--use-gl=swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`http://127.0.0.1:${port}/?fast=1`, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 8000 });
await page.waitForTimeout(1000);

// 中文 HUD 训练页
await page.keyboard.press("Space"); await page.waitForTimeout(250);
await page.keyboard.press("Enter"); await page.waitForTimeout(250);
await page.keyboard.press("Digit2"); await page.waitForTimeout(300);
await page.keyboard.press("Enter"); await page.waitForTimeout(300);
await page.keyboard.press("Enter"); await page.waitForTimeout(1800);
await page.keyboard.down("KeyW"); await page.waitForTimeout(900); // 抬信号让波形/HUD 有读数
await page.screenshot({ path: join(SHOTS, "h1-playing-zh.png") });
await page.keyboard.up("KeyW");
await page.keyboard.press("Escape"); await page.waitForTimeout(250);
await page.keyboard.press("KeyQ"); await page.waitForTimeout(350);

// 切英文（菜单右上角 EN 按钮）
await page.mouse.click(1216, 34); await page.waitForTimeout(400);
await page.screenshot({ path: join(SHOTS, "h2-menu-en.png") });
await page.keyboard.press("Enter"); await page.waitForTimeout(350);
await page.screenshot({ path: join(SHOTS, "h3-intro-en.png") });
await page.keyboard.press("Enter"); await page.waitForTimeout(1800);
await page.keyboard.down("KeyW"); await page.waitForTimeout(900);
await page.screenshot({ path: join(SHOTS, "h4-playing-en.png") });
await page.keyboard.up("KeyW");
await page.keyboard.press("Escape"); await page.waitForTimeout(250);
await page.keyboard.press("KeyQ"); await page.waitForTimeout(350);
// 灵鹤境（英文）
await page.mouse.click(874, 241); await page.waitForTimeout(700);
await page.screenshot({ path: join(SHOTS, "h5-crane-en.png") });
await browser.close(); server.close(); process.exit(0);
