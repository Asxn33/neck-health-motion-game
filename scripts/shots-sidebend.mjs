/** shots-sidebend.mjs — 侧屈/侧屈拉伸 教学人偶动画目检截图（临时脚本） */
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
// 预置 HP 解锁进阶关卡
await page.addInitScript(() => {
  localStorage.setItem("game.neck.profile", JSON.stringify({ hp: 200, screened: true, streak: 0, lastRoutineDay: "", bestCombo: 0, totalReps: 0, routinesDone: 0 }));
  localStorage.setItem("game.neck.lang", "zh");
});
await page.goto(`http://127.0.0.1:${port}/?fast=1`, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 8000 });
await page.waitForTimeout(800);
await page.keyboard.press("Space"); await page.waitForTimeout(250); // 标题→模式
await page.keyboard.press("Digit2"); await page.waitForTimeout(400); // 键盘模拟→菜单

// LV3 左右侧屈（第 3 个图标，row0 col2）
await page.mouse.click(640, 367); await page.waitForTimeout(1400);
await page.screenshot({ path: join(SHOTS, "sb1-intro-sidebend-a.png") });
await page.waitForTimeout(2500); // 呼吸循环半程，动作到位
await page.screenshot({ path: join(SHOTS, "sb2-intro-sidebend-b.png") });
// 进入游玩页（HUD 示范面板）
await page.keyboard.press("Enter"); await page.waitForTimeout(1600);
await page.keyboard.down("KeyW"); await page.waitForTimeout(900);
await page.screenshot({ path: join(SHOTS, "sb3-playing-sidebend.png") });
await page.keyboard.up("KeyW");
await page.keyboard.press("Escape"); await page.waitForTimeout(250);
await page.keyboard.press("KeyQ"); await page.waitForTimeout(400);

// 进阶·侧屈拉伸（index 9 → row1 col4）
await page.mouse.click(928, 465); await page.waitForTimeout(1400);
await page.screenshot({ path: join(SHOTS, "sb4-intro-sidestretch-a.png") });
await page.waitForTimeout(2500);
await page.screenshot({ path: join(SHOTS, "sb5-intro-sidestretch-b.png") });
await browser.close(); server.close(); process.exit(0);
