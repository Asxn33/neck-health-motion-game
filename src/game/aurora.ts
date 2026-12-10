/**
 * aurora.ts — 流动极光渐变背景（参考 Spotify Song Psychic 的视觉语言）：
 * 深色底上，紫罗兰 / 品红 / 青绿 / 深绿的柔光团缓缓漂移、呼吸，叠加成网格式渐变。
 */

interface Blob {
  color: string;
  x: number; y: number;      // 中心（归一化）
  r: number;                 // 半径（相对短边）
  ax: number; ay: number;    // 漂移幅度
  sx: number; sy: number;    // 漂移速度
  px: number; py: number;    // 相位
  alpha: number;
}

export class AuroraBG {
  private blobs: Blob[] = [
    { color: "#7b4fd4", x: 0.22, y: 0.28, r: 0.55, ax: 0.10, ay: 0.08, sx: 0.11, sy: 0.07, px: 0.0, py: 1.2, alpha: 0.50 }, // 紫罗兰
    { color: "#b04fc8", x: 0.78, y: 0.20, r: 0.48, ax: 0.08, ay: 0.10, sx: 0.07, sy: 0.09, px: 2.1, py: 0.4, alpha: 0.42 }, // 品红紫
    { color: "#2fd4a7", x: 0.85, y: 0.75, r: 0.52, ax: 0.09, ay: 0.07, sx: 0.08, sy: 0.06, px: 4.0, py: 2.6, alpha: 0.40 }, // 青绿
    { color: "#1f7a5e", x: 0.15, y: 0.80, r: 0.58, ax: 0.07, ay: 0.09, sx: 0.06, sy: 0.08, px: 1.5, py: 3.8, alpha: 0.46 }, // 深绿
    { color: "#4a2f8f", x: 0.50, y: 0.50, r: 0.62, ax: 0.12, ay: 0.10, sx: 0.05, sy: 0.045, px: 5.2, py: 0.9, alpha: 0.38 }, // 深紫（中）
    { color: "#d45f9e", x: 0.55, y: 0.10, r: 0.34, ax: 0.10, ay: 0.05, sx: 0.09, sy: 0.05, px: 3.0, py: 5.1, alpha: 0.26 }, // 粉（点缀）
  ];
  private specks: Array<{ x: number; y: number; r: number; p: number }> = [];

  constructor() {
    for (let i = 0; i < 70; i++) {
      this.specks.push({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 1.3, p: Math.random() * Math.PI * 2 });
    }
  }

  draw(ctx: CanvasRenderingContext2D, vw: number, vh: number, t: number): void {
    // 深空底
    ctx.fillStyle = "#0b0912";
    ctx.fillRect(0, 0, vw, vh);

    const base = Math.min(vw, vh);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const b of this.blobs) {
      const bx = (b.x + Math.sin(t * b.sx + b.px) * b.ax) * vw;
      const by = (b.y + Math.cos(t * b.sy + b.py) * b.ay) * vh;
      const br = b.r * base * (1 + 0.06 * Math.sin(t * 0.18 + b.px));
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, b.color + Math.round(b.alpha * 255).toString(16).padStart(2, "0"));
      g.addColorStop(0.55, b.color + Math.round(b.alpha * 0.35 * 255).toString(16).padStart(2, "0"));
      g.addColorStop(1, b.color + "00");
      ctx.fillStyle = g;
      ctx.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    ctx.restore();

    // 微光星尘
    ctx.save();
    for (const s of this.specks) {
      ctx.globalAlpha = 0.05 + 0.05 * Math.sin(t * 0.7 + s.p);
      ctx.fillStyle = "#efeaff";
      ctx.beginPath();
      ctx.arc(s.x * vw, s.y * vh, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
