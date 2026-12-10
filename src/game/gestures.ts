/**
 * gestures.ts — 摄像头手势导航：手腕控制屏幕光标、停留 0.8 秒选择、双手举过头顶 0.6 秒返回。
 * 仅在菜单类界面启用（训练界面中手势本身就是玩法输入）。
 */

import { LM, type Landmark } from "./tracking";
import type { UIManager, Button } from "./ui";

export class GestureNav {
  x = 0.5; y = 0.5;          // 屏幕归一化光标
  visible = false;
  private dwellId: string | null = null;
  private dwellT = 0;
  dwellProgress = 0;          // 0..1 停留进度（画圈用）
  private cooldown = 0;
  private raiseT = 0;         // 双手举过头顶累计
  /** 本帧请求"返回"（等价 Esc） */
  backRequested = false;

  update(dt: number, lm: Landmark[] | null, ui: UIManager, vw: number, vh: number, onBackHint: () => void): void {
    this.backRequested = false;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (!lm || lm.length < 17) {
      this.visible = false;
      this.dwellId = null;
      this.dwellT = 0;
      this.dwellProgress = 0;
      this.raiseT = 0;
      return;
    }
    const vis = (i: number) => lm[i].visibility ?? 1;
    // 选手：优先右手腕，其次左手腕
    let wi = -1;
    if (vis(LM.R_WRIST) > 0.4) wi = LM.R_WRIST;
    else if (vis(LM.L_WRIST) > 0.4) wi = LM.L_WRIST;

    // 返回手势：双手都举过头顶（手腕 y 高于鼻子）累计 0.6s
    const nose = lm[LM.NOSE];
    const bothUp = vis(LM.L_WRIST) > 0.4 && vis(LM.R_WRIST) > 0.4
      && lm[LM.L_WRIST].y < nose.y - 0.02 && lm[LM.R_WRIST].y < nose.y - 0.02;
    if (bothUp) {
      this.raiseT += dt;
      if (this.raiseT >= 0.6) {
        this.backRequested = true;
        this.raiseT = -1.2; // 防抖：触发后需先放下手
        onBackHint();
      }
    } else {
      if (this.raiseT < 0) { if (this.raiseT < -0.1) this.raiseT = Math.min(0, this.raiseT + dt); }
      else this.raiseT = 0;
    }

    if (wi < 0) { this.visible = false; return; }
    this.visible = true;
    const w = lm[wi];
    // 镜像 + 放大中心区域灵敏度
    const nx = 1 - w.x, ny = w.y;
    const gx = Math.max(0, Math.min(1, (nx - 0.5) * 1.7 + 0.5));
    const gy = Math.max(0, Math.min(1, (ny - 0.5) * 1.5 + 0.5));
    const k = Math.min(1, dt * 12);
    this.x += (gx - this.x) * k;
    this.y += (gy - this.y) * k;

    // 停留选择
    if (this.cooldown > 0) { this.dwellProgress = 0; return; }
    const hit = ui.hit(this.x * vw, this.y * vh) as Button | null;
    if (hit) {
      if (this.dwellId === hit.id) {
        this.dwellT += dt;
      } else {
        this.dwellId = hit.id;
        this.dwellT = 0;
      }
      this.dwellProgress = Math.min(1, this.dwellT / 0.8);
      if (this.dwellProgress >= 1) {
        hit.onClick();
        this.cooldown = 0.6;
        this.dwellId = null;
        this.dwellT = 0;
        this.dwellProgress = 0;
      }
    } else {
      this.dwellId = null;
      this.dwellT = 0;
      this.dwellProgress = 0;
    }
  }

  /** 双手举过头顶的返回进度（0..1，用于提示圈） */
  get backProgress(): number {
    return Math.max(0, Math.min(1, this.raiseT / 0.6));
  }
}

/** 启用手势导航的界面 */
export const GESTURE_SCREENS = new Set([
  "title", "screening", "mode", "menu", "intro", "exDone", "routineDone", "paused", "painExit",
  "craneHome", "craneDone",
]);
