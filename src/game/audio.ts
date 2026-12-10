/**
 * audio.ts — Web Audio 合成音效 + 呼吸氛围音乐 + 静音持久化。
 * 无任何音频资源文件，全部运行时合成。
 */

export type SfxId =
  | "ui" | "countdown" | "go"
  | "inhale" | "exhale" | "hold"
  | "perfect" | "great" | "good" | "miss"
  | "complete" | "routineDone" | "alarm" | "chime" | "crane";

const MUTE_KEY = "neckgame.muted";

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}
function writeMuted(v: boolean): void {
  try { localStorage.setItem(MUTE_KEY, v ? "1" : "0"); } catch { /* ignore */ }
}

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private padNodes: OscillatorNode[] = [];
  private disposed = false;
  muted = false;

  private readonly unlock = () => { this.ensureCtx(); this.detachUnlock(); };

  constructor() {
    this.muted = readMuted();
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }

  private detachUnlock(): void {
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachUnlock();
    this.stopPad();
    this.master?.disconnect();
    this.master = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  sfx(id: SfxId): void {
    if (this.disposed || this.muted) return;
    this.ensureCtx();
    switch (id) {
      case "ui": this.tone("sine", 520, 640, 0.08, 0.15); break;
      case "countdown": this.tone("sine", 440, 440, 0.12, 0.2); break;
      case "go": this.tone("sine", 660, 990, 0.25, 0.25); break;
      // 吸气：上行柔和音；呼气：下行柔和音（引导呼吸节奏）
      case "inhale": this.tone("sine", 320, 520, 0.7, 0.10); break;
      case "exhale": this.tone("sine", 520, 320, 0.9, 0.12); break;
      case "hold": this.tone("sine", 440, 440, 0.4, 0.06); break;
      case "perfect":
        this.tone("sine", 660, 660, 0.12, 0.22);
        this.tone("sine", 880, 880, 0.14, 0.22, 0.09);
        this.tone("sine", 1320, 1320, 0.22, 0.18, 0.18);
        break;
      case "great":
        this.tone("sine", 660, 660, 0.12, 0.2);
        this.tone("sine", 990, 990, 0.2, 0.18, 0.1);
        break;
      case "good": this.tone("sine", 587, 784, 0.18, 0.16); break;
      case "miss": this.tone("triangle", 300, 220, 0.2, 0.10); break;
      case "complete":
        [523, 659, 784, 1046].forEach((f, i) => this.tone("sine", f, f, 0.25, 0.2, i * 0.12));
        break;
      case "routineDone":
        [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone("sine", f, f, 0.35, 0.2, i * 0.15));
        break;
      case "alarm":
        this.tone("square", 330, 330, 0.15, 0.12);
        this.tone("square", 330, 330, 0.15, 0.12, 0.25);
        break;
      // 风铃：灵鹤模式的正向反馈（清越、不电子化）
      case "chime":
        this.tone("sine", 1180, 1180, 0.5, 0.10);
        this.tone("sine", 1568, 1568, 0.65, 0.07, 0.08);
        this.tone("sine", 2093, 2093, 0.8, 0.04, 0.16);
        break;
      // 鹤唳：仅在化身/圆满时出现
      case "crane":
        this.tone("sine", 620, 880, 0.5, 0.12);
        this.tone("sine", 880, 660, 0.7, 0.10, 0.45);
        break;
    }
  }

  /** 舒缓垫底音：两个柔和正弦（训练时营造放松氛围） */
  startPad(): void {
    if (this.disposed || this.padNodes.length) return;
    const ctx = this.ensureCtx();
    if (!this.master) return;
    for (const [freq, g] of [[110, 0.035], [165, 0.02], [220, 0.012]] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.value = g;
      osc.connect(gain).connect(this.master);
      osc.start();
      this.padNodes.push(osc);
    }
  }

  stopPad(): void {
    for (const o of this.padNodes) { try { o.stop(); } catch { /* ignore */ } }
    this.padNodes = [];
  }
}
