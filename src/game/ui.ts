/**
 * ui.ts — Canvas 内的按钮/热区管理：注册矩形热区、命中检测、悬停态、键盘焦点。
 * 每帧由游戏渲染层清空重建（声明式），点击事件由 boot 转发。
 */

export interface Button {
  id: string;
  x: number; y: number; w: number; h: number;
  label: string;
  sub?: string;
  disabled?: boolean;
  danger?: boolean;
  small?: boolean;
  /** true 时由游戏界面自行绘制（drawButton 跳过），仅提供热区。 */
  custom?: boolean;
  onClick: () => void;
}

export class UIManager {
  buttons: Button[] = [];
  hoverId: string | null = null;
  focusIndex = -1;

  begin(): void { this.buttons = []; }

  add(b: Button): void {
    this.buttons.push(b);
    if (this.focusIndex >= this.buttons.length) this.focusIndex = this.buttons.length - 1;
  }

  hit(px: number, py: number): Button | null {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (!b.disabled && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
    }
    return null;
  }

  move(px: number, py: number): void {
    const b = this.hit(px, py);
    this.hoverId = b ? b.id : null;
  }

  click(px: number, py: number): boolean {
    const b = this.hit(px, py);
    if (b) { b.onClick(); return true; }
    return false;
  }

  /** 键盘 Tab/方向键移动焦点，Enter/Space 触发 */
  focusNext(dir: 1 | -1): void {
    const enabled = this.buttons.filter(b => !b.disabled);
    if (!enabled.length) return;
    this.focusIndex = ((this.focusIndex + dir) % enabled.length + enabled.length) % enabled.length;
  }

  activateFocus(): boolean {
    const enabled = this.buttons.filter(b => !b.disabled);
    const b = enabled[this.focusIndex];
    if (b) { b.onClick(); return true; }
    return false;
  }

  focused(): Button | null {
    const enabled = this.buttons.filter(b => !b.disabled);
    return enabled[this.focusIndex] ?? null;
  }
}

// ============ Canvas 绘制辅助 ============

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export const PALETTE = {
  bg0: "#0b0912",
  bg1: "#171130",
  panel: "rgba(255, 255, 255, 0.07)",
  panelBorder: "rgba(255, 255, 255, 0.26)",
  jade: "#7ee8c7",
  jadeDim: "#4fbf9f",
  gold: "#ffd166",
  blue: "#8ecfff",
  red: "#ff6b6b",
  text: "#ffffff",
  textDim: "rgba(255, 255, 255, 0.66)",
  textFaint: "rgba(255, 255, 255, 0.40)",
  violet: "#b9a3ff",
};

export function drawButton(ctx: CanvasRenderingContext2D, b: Button, hover: boolean, focused: boolean): void {
  ctx.save();
  const rad = b.h / 2; // 胶囊形
  const bg = b.danger
    ? (hover ? "rgba(255,107,107,0.26)" : "rgba(255,107,107,0.12)")
    : (hover ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.08)");
  const border = b.danger
    ? (hover ? "#ff9d9d" : "rgba(255,107,107,0.6)")
    : (hover ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.38)");
  ctx.globalAlpha = b.disabled ? 0.38 : 1;
  if (hover && !b.disabled) {
    ctx.shadowColor = b.danger ? "rgba(255,107,107,0.55)" : "rgba(185,163,255,0.55)";
    ctx.shadowBlur = 18;
  }
  rr(ctx, b.x, b.y, b.w, b.h, rad);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = border;
  ctx.lineWidth = focused ? 2.2 : 1.3;
  ctx.stroke();
  if (focused && !b.disabled) {
    rr(ctx, b.x - 4, b.y - 4, b.w + 8, b.h + 8, rad + 4);
    ctx.strokeStyle = "rgba(255,209,102,0.6)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = b.danger ? "#ffc9c9" : PALETTE.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontSize = b.small ? 15 : 19;
  ctx.font = `600 ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  const cy = b.sub ? b.y + b.h / 2 - 9 : b.y + b.h / 2;
  ctx.fillText(b.label, b.x + b.w / 2, cy);
  if (b.sub) {
    ctx.font = `400 12.5px "Microsoft YaHei", "PingFang SC", sans-serif`;
    ctx.fillStyle = PALETTE.textDim;
    ctx.fillText(b.sub, b.x + b.w / 2, b.y + b.h / 2 + 14);
  }
  ctx.restore();
}
