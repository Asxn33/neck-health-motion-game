/**
 * boot.ts — 《颈间律动》启动引导：把游戏挂到 Home.tsx 的 <canvas id="game-canvas"> 上。
 * startGame 可重复调用（React StrictMode 双挂载安全）：先停掉旧会话再开新的。
 */

import { Game } from "./game";

declare global {
  interface Window {
    /** 自检探针：x=左右方向信号，z=-动作幅度（W 做动作时 z 减小）。 */
    __gameProbe?: () => { x: number; y: number; z: number };
    /** 测试用只读状态快照。 */
    __gameState?: () => Record<string, unknown>;
    /** 手势导航测试钩子。 */
    __enableGestureTest?: () => void;
    __setLm?: (lm: Array<{ x: number; y: number; z: number; visibility?: number }>) => void;
    __GAME_READY__?: boolean;
  }
}

let session: Game | null = null;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();
  session = new Game(canvas);
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}
