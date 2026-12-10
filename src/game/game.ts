/**
 * game.ts — 《颈间律动》主控制器：状态机、训练流程、节奏判定、评分、HP 成长、渲染。
 * 体感来源：摄像头骨骼识别（PoseTracker）或键盘模拟（无摄像头时）。
 */

import { GameLoop } from "./engine";
import { AudioSystem } from "./audio";
import { PoseTracker } from "./pose";
import { GestureNav, GESTURE_SCREENS } from "./gestures";
import { UIManager, rr, PALETTE, drawButton } from "./ui";
import { AuroraBG } from "./aurora";
import { storage } from "./storage";
import {
  EXERCISES, MAIN_ROUTINE, safetyNow,
  exName, exShort, exSteps, exKeyPoints, exBreathMove, exBreathReturn,
  type Exercise, type TrackingKind,
} from "./exercises";
import { L, getLang, toggleLang } from "./i18n";
import {
  captureBaseline, makeDefaultBaseline, sigHeadPitch, sigHeadRoll, sigHeadYaw, sigNeckPushDown, sigNeckMassage,
  sigIsometric, sigChestExpansion, sigShoulderCircle, sigChinTuck, sigScapSqueeze, sigArmRaise,
  classifyYTWL, LM,
  type Landmark, type NeutralBaseline, type TrackResult, type YTWLLetter,
} from "./tracking";
import {
  getSceneByTime, CRANE_ACTIVITIES, CraneSceneRenderer, drawCrane, drawFeather, drawBambooSlip,
  craneName, craneLine, craneDoing, featherName, sceneName,
  type CraneActivity, type CranePose, type CraneScene, type FeatherColor, type FeatherStore,
} from "./crane";

export type Screen =
  | "title" | "screening" | "mode" | "menu"
  | "intro" | "calibrate" | "countdown" | "playing" | "paused"
  | "exDone" | "routineDone" | "painExit" | "loading"
  | "craneHome" | "cranePlay" | "craneDone";

type Mode = "camera" | "sim";
type Grade = "perfect" | "great" | "good" | "miss";

interface CraneProfile {
  feathers: FeatherStore;
  days: number;        // 鹤龄（累计来访天数）
  lastDay: string;     // 上次来访日期（用于鹤龄 +1）
}

interface Profile {
  hp: number;
  screened: boolean;
  streak: number;
  lastRoutineDay: string;
  bestCombo: number;
  totalReps: number;
  routinesDone: number;
  crane?: CraneProfile;
}

interface RepStat { grade: Grade; score: number }

const GRADE_COLOR: Record<Grade, string> = {
  perfect: "#ffd166", great: "#7ee8c7", good: "#7ec8e8", miss: "rgba(255,255,255,0.3)",
};
const GRADE_LABEL: Record<Grade, string> = {
  perfect: "完美", great: "很好", good: "不错", miss: "未达标",
};
const GRADE_LABEL_EN: Record<Grade, string> = {
  perfect: "PERFECT", great: "GREAT", good: "GOOD", miss: "MISS",
};
const gradeLabel = (g: Grade): string => (getLang() === "en" ? GRADE_LABEL_EN[g] : GRADE_LABEL[g]);
const YTWL_SEQ: YTWLLetter[] = ["Y", "T", "W", "L"];

export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private ui = new UIManager();
  private audio = new AudioSystem();
  private loop: GameLoop;
  private pose: PoseTracker | null = null;
  private gnav = new GestureNav();
  /** 测试钩子：无摄像头时注入合成骨架验证手势导航 */
  private gestureTestMode = false;
  private bootCamError = "";
  private userChoseMode = false;
  private isDisposed = false;

  screen: Screen = "title";
  private mode: Mode = "sim";
  private profile: Profile;
  private t = 0; // 全局动画时钟
  private screenT = 0; // 当前屏幕经过时间

  // ---- 训练会话 ----
  private queue: Exercise[] = [];
  private exIndex = 0;
  private isRoutine = false;
  private ex: Exercise | null = null;
  private baseline: NeutralBaseline | null = null;
  private landmarks: Landmark[] | null = null;
  private camError = "";

  // ---- 灵鹤境会话 ----
  private craneMode = false;                 // 当前训练是否为灵鹤活动（复用 calibrate/countdown/判定）
  private craneSceneR = new CraneSceneRenderer();
  private craneScene: CraneScene = getSceneByTime();
  private craneActivity: CraneActivity | null = null;
  private craneSession: { elapsed: number; done: Set<string>; feathersEarned: FeatherColor[]; note: string } | null = null;
  private craneIdlePose: CranePose = { bend: 0, tilt: 0, turn: 0, wings: 0, tuck: 0 };

  // ---- 关卡进行状态 ----
  private phase: "move" | "hold" | "return" | "rest" = "move";
  private phaseT = 0;
  private rep = 0;
  private dirSign: 1 | -1 = 1; // 左右交替
  private signal = 0;          // 平滑后主信号（含方向）
  private signalAbs = 0;       // |signal|
  private repPeak = 0;
  private holdOk = 0;
  private holdTotal = 0;
  private staticOk = 0;        // 静态保持累计
  private present = true;
  private absentT = 0;
  private hint = "";
  private countdownN = 3;
  private calibT = 0;
  private calibElapsed = 0;
  private calibFail = false;
  private combo = 0;
  private sessionComboMax = 0;
  private stats: RepStat[] = [];
  private hpEarned = 0;
  private gradeFlash: { text: string; color: string; t: number } | null = null;
  private floatTexts: Array<{ text: string; x: number; y: number; t: number; color: string }> = [];
  private newUnlocks: string[] = [];

  // ---- 键盘模拟 ----
  private simAmp = 0;
  private simX = 0; // 探针用
  private keys = new Set<string>();

  // ---- 粒子背景 ----
  private motes: Array<{ x: number; y: number; r: number; s: number; p: number }> = [];
  private aurora = new AuroraBG();

  private loadingMsg = "";
  private disposeFns: Array<() => void> = [];
  /** 测试加速：?fast=1 时节奏时长 ×0.25（自动化用，不影响正常玩家） */
  private timeScale = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    this.ctx = ctx;
    try {
      if (new URLSearchParams(window.location.search).get("fast") === "1") this.timeScale = 0.25;
    } catch { /* ignore */ }
    this.profile = storage.get<Profile>("neck.profile", {
      hp: 0, screened: false, streak: 0, lastRoutineDay: "", bestCombo: 0, totalReps: 0, routinesDone: 0,
    });
    if (!this.profile.crane) {
      this.profile.crane = { feathers: { 青: 0, 白: 0, 黛: 0, 金: 0 }, days: 0, lastDay: "" };
    }
    for (let i = 0; i < 42; i++) {
      this.motes.push({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, s: 0.008 + Math.random() * 0.02, p: Math.random() * Math.PI * 2 });
    }
    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: () => this.render(),
    });
    this.bindInput();
    this.resize();
    this.tryBootPose(); // 启动即请求摄像头：手势光标从标题页就可用
    this.loop.start();
  }

  /** 启动时在后台初始化摄像头与姿态模型；成功后默认进入摄像头体感模式（用户仍可在模式页改键盘）。 */
  private tryBootPose(): void {
    const pt = new PoseTracker();
    pt.init().then((res) => {
      if (this.isDisposed) { pt.dispose(); return; }
      if (res.ok) {
        this.pose = pt;
        if (!this.userChoseMode) this.mode = "camera";
        this.bootCamError = "";
      } else {
        pt.dispose();
        this.bootCamError = res.error ?? "摄像头不可用";
      }
    }).catch(() => { pt.dispose(); });
  }

  // ================= 输入 =================

  private bindInput(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.handleKey(e.code, e);
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };
    const onBlur = () => { this.keys.clear(); };
    const toLocal = (cx: number, cy: number) => {
      // 逻辑坐标系高度固定为 720（渲染变换 scale = canvas.height/720），
      // 必须用 rect.height 换算 —— 直接用 canvas.width 会在高倍屏（dpr≠1）下错位。
      const r = this.canvas.getBoundingClientRect();
      const k = 720 / r.height;
      return { x: (cx - r.left) * k, y: (cy - r.top) * k };
    };
    const onMove = (e: MouseEvent) => { const p = toLocal(e.clientX, e.clientY); this.ui.move(p.x, p.y); };
    const onClick = (e: MouseEvent) => { const p = toLocal(e.clientX, e.clientY); this.ui.click(p.x, p.y); };
    const onTouch = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      const p = toLocal(t.clientX, t.clientY);
      if (this.ui.click(p.x, p.y)) e.preventDefault();
    };
    const onResize = () => this.resize();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onBlur);
    window.addEventListener("mousemove", onMove);
    this.canvas.addEventListener("click", onClick);
    this.canvas.addEventListener("touchstart", onTouch, { passive: false });
    window.addEventListener("resize", onResize);
    this.disposeFns.push(() => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onBlur);
      window.removeEventListener("mousemove", onMove);
      this.canvas.removeEventListener("click", onClick);
      this.canvas.removeEventListener("touchstart", onTouch);
      window.removeEventListener("resize", onResize);
    });
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.canvas.style.width = window.innerWidth + "px";
    this.canvas.style.height = window.innerHeight + "px";
    // 以 720p 逻辑高度为基准缩放
    this.ctx.setTransform(this.canvas.height / 720, 0, 0, this.canvas.height / 720, 0, 0);
  }

  private get vw(): number { return this.canvas.width / (this.canvas.height / 720); }
  private get vh(): number { return 720; }

  private goto(s: Screen): void {
    this.screen = s;
    this.screenT = 0;
    this.ui.focusIndex = -1;
  }

  private handleKey(code: string, e?: KeyboardEvent): void {
    // 全局
    if (code === "KeyM") { this.audio.toggleMute(); return; }
    // 语言切换（菜单类界面）
    if (code === "KeyL" && (this.screen === "title" || this.screen === "menu" || this.screen === "craneHome" || this.screen === "mode")) {
      toggleLang();
      this.audio.sfx("ui");
      return;
    }

    switch (this.screen) {
      case "title":
        if (code === "Space" || code === "Enter") {
          this.audio.sfx("ui");
          this.goto(this.profile.screened ? "mode" : "screening");
        }
        break;
      case "screening":
        if (code === "Enter") { this.confirmScreening(); }
        if (code === "Escape") this.goto("title");
        break;
      case "mode":
        if (code === "Digit1") this.chooseMode("camera");
        if (code === "Digit2") this.chooseMode("sim");
        if (code === "Escape") this.goto("title");
        break;
      case "menu":
        if (code === "Tab") { this.ui.focusNext(1); break; }
        if (code === "Enter" || code === "Space") {
          const focused = this.ui.focused();
          if (focused && focused.id !== "daily" && this.ui.focusIndex >= 0) focused.onClick();
          else this.startRoutine();
        }
        if (code === "Escape") this.goto("title");
        break;
      case "intro":
        if (code === "Enter" || code === "Space") this.beginExercise();
        if (code === "Escape") this.goto("menu");
        break;
      case "calibrate":
        if (code === "Escape") { this.craneMode ? this.exitCraneActivity() : this.goto("intro"); }
        if (code === "KeyS") { this.skipCalibration(); }
        break;
      case "countdown": break;
      case "playing":
        if (code === "Escape" || code === "KeyP") this.pauseGame();
        if (code === "KeyX") this.painExit();
        break;
      case "paused":
        if (code === "Escape" || code === "Enter" || code === "KeyP") this.resumeGame();
        if (code === "KeyQ") this.quitToMenu();
        if (code === "KeyX") this.painExit();
        break;
      case "exDone":
        if (code === "Enter" || code === "Space") this.nextExercise();
        if (code === "Escape") this.quitToMenu();
        break;
      case "routineDone":
        if (code === "Enter" || code === "Space" || code === "Escape") this.goto("menu");
        break;
      case "painExit":
        if (code === "Enter" || code === "Escape") this.quitToTitle();
        break;
      case "craneHome":
        if (code === "Escape") this.leaveCrane();
        break;
      case "cranePlay":
        if (code === "Escape" || code === "KeyP") this.exitCraneActivity();
        if (code === "KeyX") this.painExit();
        break;
      case "craneDone":
        if (code === "Enter" || code === "Space" || code === "Escape") this.quitToMenu();
        break;
      case "loading": break;
    }
  }

  // ================= 流程 =================

  private confirmScreening(): void {
    this.profile.screened = true;
    this.saveProfile();
    this.audio.sfx("ui");
    this.goto("mode");
  }

  private chooseMode(m: Mode): void {
    this.audio.sfx("ui");
    this.mode = m;
    this.userChoseMode = true;
    if (m === "sim") { this.goto("menu"); return; }
    if (this.pose) { this.goto("menu"); return; } // 启动时已就绪，直接进入
    // 摄像头模式：初始化（启动时未成功或用户授权后才到这里）
    this.loadingMsg = "正在加载姿态识别模型并开启摄像头…";
    this.goto("loading");
    this.pose = new PoseTracker();
    this.pose.init().then((res) => {
      if (res.ok) { this.goto("menu"); }
      else {
        this.camError = res.error ?? "未知错误";
        this.pose?.dispose();
        this.pose = null;
        this.mode = "sim";
        this.goto("menu");
      }
    });
  }

  private startRoutine(): void {
    this.audio.sfx("ui");
    this.queue = [...MAIN_ROUTINE];
    this.isRoutine = true;
    this.exIndex = 0;
    this.openIntro();
  }

  startSingle(id: string): void {
    const ex = EXERCISES.find(e => e.id === id);
    if (!ex) return;
    if (ex.unlockHP && this.profile.hp < ex.unlockHP) { this.audio.sfx("miss"); return; }
    this.audio.sfx("ui");
    this.queue = [ex];
    this.isRoutine = false;
    this.exIndex = 0;
    this.openIntro();
  }

  private openIntro(): void {
    this.ex = this.queue[this.exIndex];
    this.resetPlayState();
    this.goto("intro");
  }

  private beginExercise(): void {
    if (!this.ex) return;
    this.audio.sfx("ui");
    if (this.mode === "camera" && this.pose) {
      this.calibT = 0;
      this.calibElapsed = 0;
      this.calibFail = false;
      this.goto("calibrate");
    } else {
      this.startCountdown();
    }
  }

  private startCountdown(): void {
    this.countdownN = 3;
    this.goto("countdown");
    this.audio.sfx("countdown");
  }

  private resetPlayState(): void {
    this.phase = "move";
    this.phaseT = 0;
    this.rep = 0;
    this.dirSign = 1;
    this.signal = 0;
    this.signalAbs = 0;
    this.repPeak = 0;
    this.holdOk = 0;
    this.holdTotal = 0;
    this.staticOk = 0;
    this.combo = 0;
    this.sessionComboMax = 0;
    this.stats = [];
    this.hpEarned = 0;
    this.gradeFlash = null;
    this.floatTexts = [];
    this.hint = "";
    this.absentT = 0;
    this.simAmp = 0;
  }

  private pauseGame(): void {
    this.goto("paused");
    this.audio.sfx("ui");
  }
  private resumeGame(): void {
    this.goto("playing");
    this.audio.sfx("ui");
  }
  private quitToMenu(): void {
    this.audio.sfx("ui");
    this.craneMode = false;
    this.craneActivity = null;
    this.craneSession = null;
    this.goto("menu");
  }
  private quitToTitle(): void {
    this.goto("title");
  }

  private painExit(): void {
    this.audio.stopPad();
    this.audio.sfx("alarm");
    this.goto("painExit");
  }

  private nextExercise(): void {
    if (this.isRoutine && this.exIndex + 1 < this.queue.length) {
      this.exIndex++;
      this.openIntro();
    } else if (this.isRoutine) {
      this.finishRoutine();
    } else {
      this.goto("menu");
    }
  }

  private finishRoutine(): void {
    const today = new Date().toISOString().slice(0, 10);
    if (this.profile.lastRoutineDay !== today) {
      this.profile.streak += 1;
      this.profile.lastRoutineDay = today;
    }
    this.profile.routinesDone += 1;
    this.saveProfile();
    this.audio.sfx("routineDone");
    this.goto("routineDone");
  }

  private saveProfile(): void {
    storage.set("neck.profile", this.profile);
  }

  // ================= 灵鹤境 =================

  private enterCrane(): void {
    this.audio.sfx("crane");
    this.craneScene = getSceneByTime();
    this.craneSession = { elapsed: 0, done: new Set(), feathersEarned: [], note: "" };
    const today = new Date().toISOString().slice(0, 10);
    const cp = this.profile.crane!;
    if (cp.lastDay !== today) {
      cp.days += 1;
      cp.lastDay = today;
      this.saveProfile();
    }
    this.goto("craneHome");
  }

  /** 归巢：结束本次山中时光，查看山间小札 */
  private leaveCrane(note = ""): void {
    this.audio.sfx("ui");
    if (this.craneSession && note) this.craneSession.note = note;
    this.craneMode = false;
    this.craneActivity = null;
    this.goto("craneDone");
  }

  private startCraneActivity(a: CraneActivity): void {
    this.audio.sfx("ui");
    this.craneMode = true;
    this.craneActivity = a;
    this.queue = [a.exercise];
    this.isRoutine = false;
    this.exIndex = 0;
    this.ex = a.exercise;
    this.resetPlayState();
    if (this.mode === "camera" && this.pose && !a.exercise.auto) {
      this.calibT = 0;
      this.calibElapsed = 0;
      this.calibFail = false;
      this.goto("calibrate");
    } else {
      this.startCountdown();
    }
  }

  private exitCraneActivity(): void {
    this.audio.stopPad();
    this.audio.sfx("ui");
    this.craneMode = false;
    this.craneActivity = null;
    this.goto("craneHome");
  }

  private completeCraneActivity(): void {
    const a = this.craneActivity;
    this.audio.stopPad();
    if (a && this.craneSession) {
      this.craneSession.done.add(a.id);
      this.craneSession.feathersEarned.push(a.feather);
      this.profile.crane!.feathers[a.feather] += 1;
      this.saveProfile();
      this.floatTexts.push({ text: L(`拾得一枚${a.feather}羽`, `Found a ${featherName(a.feather)} feather`), x: 0.5, y: 0.3, t: 0, color: PALETTE.gold });
    }
    this.audio.sfx("chime");
    this.craneMode = false;
    this.craneActivity = null;
    this.goto("craneHome");
  }

  /** 把当前追踪信号映射为灵鹤姿态 */
  private cranePoseNow(): CranePose {
    const p: CranePose = { ...this.craneIdlePose };
    const ex = this.ex;
    if (!ex || this.screen !== "cranePlay") return p;
    const s = Math.max(-1, Math.min(1, this.signal));
    const a = ex.auto ? Math.max(0, Math.min(1, this.expectedSignal())) : this.signalAbs;
    switch (ex.tracking) {
      case "headPitch": p.bend = a; break;
      case "headRoll": p.tilt = s; break;
      case "headYaw": p.turn = s; break;
      case "chestExpansion": case "scapSqueeze": p.wings = a; break;
      case "shoulderCircle": p.wings = 0.25 + a * 0.75; break;
      case "chinTuck": p.tuck = a; p.bend = a * 0.3; break;
      case "neckMassageDown": case "neckMassageCircle": p.bend = 0.7; p.tuck = 0.35; break;
      case "isometricHold": p.tuck = a * 0.6; p.bend = a * 0.15; break;
      default: p.bend = a * 0.6; break;
    }
    return p;
  }

  // ================= 信号采集 =================

  private readSignal(dt: number): TrackResult {
    // 灵鹤吐纳等自动推进活动：无需识别，跟着呼吸条即可
    if (this.ex?.auto) return { value: 1, present: true };
    if (this.mode === "sim" || !this.pose || !this.ex) {
      // 键盘模拟：按住 W/↑ 做动作，松开回落
      const up = this.keys.has("KeyW") || this.keys.has("ArrowUp");
      const down = this.keys.has("KeyS") || this.keys.has("ArrowDown");
      if (up) this.simAmp = Math.min(1, this.simAmp + dt * 0.85);
      else if (down) this.simAmp = Math.max(0, this.simAmp - dt * 1.2);
      else this.simAmp = Math.max(0, this.simAmp - dt * 0.7);
      this.simX += ((this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0) - (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0)) * dt * 2;
      return { value: this.simAmp, present: true };
    }
    const frame = this.pose.detect();
    if (frame.landmarks) this.landmarks = frame.landmarks;
    const lm = this.landmarks;
    if (!lm || !this.baseline) return { value: 0, present: false, hint: L("请站入画面，让摄像头看到上半身", "Step into frame so the camera sees your upper body") };
    const tr = this.ex.tracking;
    switch (tr) {
      case "headPitch": return sigHeadPitch(lm, this.baseline);
      case "headRoll": return sigHeadRoll(lm, this.baseline);
      case "headYaw": return sigHeadYaw(lm, this.baseline);
      case "neckMassageDown": return sigNeckPushDown(lm, this.baseline);
      case "neckMassageCircle": return sigNeckMassage(lm, this.baseline);
      case "isometricHold": return sigIsometric(lm, this.baseline);
      case "chestExpansion": return sigChestExpansion(lm, this.baseline);
      case "shoulderCircle": return sigShoulderCircle(lm, this.baseline);
      case "chinTuck": return sigChinTuck(lm, this.baseline);
      case "scapSqueeze": return sigScapSqueeze(lm, this.baseline);
      case "wallSlide": return sigArmRaise(lm, this.baseline);
      case "overheadRaise": return sigArmRaise(lm, this.baseline);
      case "ytwl": {
        const c = classifyYTWL(lm, this.baseline);
        const want = YTWL_SEQ[this.rep % 4];
        return { value: c.letter === want ? 1 : 0, present: c.present, hint: c.letter === "none" ? `摆出字母 ${want} 的姿势` : undefined };
      }
    }
  }

  // ================= 主更新 =================

  private update(dt: number): void {
    this.t += dt;
    this.screenT += dt;
    for (const m of this.motes) {
      m.y -= m.s * dt * 10;
      m.p += dt;
      if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
    }
    this.floatTexts = this.floatTexts.filter(f => (f.t += dt) < 1.4);
    if (this.gradeFlash && (this.gradeFlash.t += dt) > 1.1) this.gradeFlash = null;

    switch (this.screen) {
      case "calibrate": this.updateCalibrate(dt); break;
      case "countdown": this.updateCountdown(dt); break;
      case "playing": this.updatePlaying(dt); break;
      case "cranePlay": this.updatePlaying(dt); break;
      default: break;
    }

    // 灵鹤境：山中计时 + 20 分钟自动归巢
    if (this.craneSession && (this.screen === "craneHome" || this.screen === "cranePlay" || this.screen === "calibrate" || this.screen === "countdown")) {
      this.craneSession.elapsed += dt;
      if (this.craneSession.elapsed >= 20 * 60 && this.screen === "craneHome") {
        this.leaveCrane(L("今天山里待得够久啦，灵鹤送你到山口。", "That's enough mountain time for today — the crane walks you to the pass."));
      }
    }

    // 摄像头手势导航（菜单类界面）：抬手移动光标、停留选择、双手举过头顶返回
    // 与 gameplay 模式无关 —— 只要摄像头可用，从标题页起即可用手势（鼠标/键盘同样有效）
    if ((this.pose || this.gestureTestMode) && GESTURE_SCREENS.has(this.screen)) {
      if (this.pose) {
        const f = this.pose.detect();
        if (f.landmarks) this.landmarks = f.landmarks;
      }
      this.gnav.update(dt, this.landmarks, this.ui, this.vw, this.vh, () => this.audio.sfx("ui"));
      if (this.gnav.backRequested) this.handleKey("Escape");
    } else {
      this.gnav.visible = false;
    }

    // 自检探针
    window.__gameProbe = () => ({
      x: this.mode === "sim" ? this.simX : this.signal,
      y: 0,
      z: this.mode === "sim" ? -this.simAmp : -Math.abs(this.signal),
    });
    window.__gameState = () => ({
      screen: this.screen, phase: this.phase, rep: this.rep,
      hp: this.profile.hp, combo: this.combo, signal: this.signal,
      exercise: this.ex?.id ?? null, stats: this.stats.map(s => s.grade),
      gesture: { x: this.gnav.x, y: this.gnav.y, visible: this.gnav.visible, dwell: this.gnav.dwellProgress },
    });
    // 手势导航测试钩子
    window.__enableGestureTest = () => { this.gestureTestMode = true; this.mode = "camera"; };
    window.__setLm = (lm: Landmark[]) => { this.landmarks = lm; };
  }

  private updateCalibrate(dt: number): void {
    if (!this.pose) { this.goto("intro"); return; }
    this.calibElapsed += dt;
    const frame = this.pose.detect();
    if (frame.landmarks) this.landmarks = frame.landmarks;
    if (this.landmarks) {
      this.calibT += dt;
      if (this.calibT >= 1.0) {
        const b = captureBaseline(this.landmarks);
        if (b) {
          this.baseline = b;
          this.calibFail = false;
          this.audio.sfx("go");
          this.startCountdown();
          return;
        }
        this.calibFail = true; // 关键点不全：提示正对摄像头
        this.calibT = 0.4;
      }
    } else {
      this.calibT = Math.max(0, this.calibT - dt * 2);
    }
  }

  /** 跳过校准：用当前骨架或经验值生成兜底基线 */
  private skipCalibration(): void {
    this.baseline = makeDefaultBaseline(this.landmarks);
    this.audio.sfx("ui");
    this.startCountdown();
  }

  private updateCountdown(dt: number): void {
    const prev = Math.ceil(3 - this.screenT);
    if (prev !== this.countdownN && prev > 0) { this.countdownN = prev; this.audio.sfx("countdown"); }
    if (this.screenT >= (this.timeScale < 1 ? 1.2 : 3.2)) {
      this.resetPlayState();
      this.goto(this.craneMode ? "cranePlay" : "playing");
      this.audio.sfx("go");
      this.audio.startPad();
      this.enterPhase("move");
    }
  }

  private phaseDuration(): number {
    const ex = this.ex!;
    const base = (() => {
      if (ex.static) {
        return this.phase === "hold" ? (ex.holdSec ?? 4) : this.phase === "rest" ? ex.phaseSec.return : ex.phaseSec.move;
      }
      if (this.phase === "move") return ex.phaseSec.move;
      if (this.phase === "hold") return ex.phaseSec.hold;
      return ex.phaseSec.return;
    })();
    // 灵鹤境夜间：山里的时间走得慢一点
    const craneScale = this.craneMode && this.craneScene.night ? 1.2 : 1;
    return base * this.timeScale * craneScale;
  }

  private enterPhase(p: "move" | "hold" | "return" | "rest"): void {
    this.phase = p;
    this.phaseT = 0;
    if (p === "move") {
      this.repPeak = 0;
      if (this.ex && !this.ex.static) this.audio.sfx("exhale");
    }
    if (p === "hold") {
      this.holdOk = 0;
      this.holdTotal = 0;
      this.staticOk = 0;
      this.audio.sfx("hold");
    }
    if (p === "return" || p === "rest") this.audio.sfx("inhale");
  }

  private updatePlaying(dt: number): void {
    const ex = this.ex;
    if (!ex) { this.goto("menu"); return; }

    const res = this.readSignal(dt);
    this.present = res.present;
    if (!res.present) {
      this.absentT += dt;
      this.hint = res.hint ?? L("未识别到动作，请调整位置", "Movement not detected — adjust your position");
      // 识别丢失时暂停计时，不惩罚
      if (this.absentT > 1.2) return;
    } else {
      this.absentT = 0;
      this.hint = res.hint ?? "";
    }

    // 平滑信号
    const raw = res.value;
    const k = ex.tracking === "ytwl" ? 10 : 6;
    this.signal += (raw - this.signal) * Math.min(1, k * dt);
    this.signalAbs = Math.abs(this.signal);

    this.phaseT += dt;
    const dur = this.phaseDuration();

    if (ex.static) {
      this.updateStaticRep(ex, dt, dur);
    } else {
      this.updateDynamicRep(ex, dur);
    }
  }

  private updateDynamicRep(ex: Exercise, dur: number): void {
    if (this.phase === "move") {
      this.repPeak = Math.max(this.repPeak, this.signalAbs);
      if (this.phaseT >= dur) this.enterPhase("hold");
    } else if (this.phase === "hold") {
      this.holdTotal++;
      if (this.signalAbs >= 0.55) this.holdOk++;
      this.repPeak = Math.max(this.repPeak, this.signalAbs);
      if (this.phaseT >= dur) this.enterPhase("return");
    } else { // return
      if (this.phaseT >= dur) {
        const returned = this.signalAbs < 0.35;
        this.finishRep(this.repPeak, this.holdTotal ? this.holdOk / this.holdTotal : 0, returned);
        this.advanceRep();
        if (this.rep < ex.targetReps) this.enterPhase("move");
      }
    }
  }

  private updateStaticRep(ex: Exercise, dt: number, dur: number): void {
    if (this.phase === "move") {
      // 到位准备期
      if (this.phaseT >= dur) this.enterPhase("hold");
    } else if (this.phase === "hold") {
      if (this.signalAbs >= 0.55) {
        this.staticOk += dt;
        this.holdOk++;
      }
      this.holdTotal++;
      this.repPeak = Math.max(this.repPeak, this.signalAbs);
      if (this.phaseT >= dur) {
        this.finishRep(this.repPeak, this.holdTotal ? this.holdOk / this.holdTotal : 0, true);
        this.advanceRep();
        if (this.rep < ex.targetReps) this.enterPhase("rest");
      }
    } else { // rest
      if (this.phaseT >= dur) this.enterPhase("move");
    }
  }

  private advanceRep(): void {
    this.rep++;
    if (this.ex?.bilateral) this.dirSign = this.dirSign === 1 ? -1 : 1;
  }

  private finishRep(peak: number, holdFrac: number, returned: boolean): void {
    const ex = this.ex!;
    // 灵鹤境：无评分、无失败，光影反馈即可
    if (this.craneMode) {
      this.audio.sfx("chime");
      if (this.rep + 1 >= ex.targetReps) this.completeCraneActivity();
      return;
    }
    const fitScore = Math.min(1, peak / 0.85);
    const score = ex.static
      ? 0.45 * fitScore + 0.55 * holdFrac
      : 0.5 * fitScore + 0.35 * holdFrac + 0.15 * (returned ? 1 : 0.4);
    let grade: Grade;
    if (score >= 0.92) grade = "perfect";
    else if (score >= 0.78) grade = "great";
    else if (score >= 0.6) grade = "good";
    else grade = "miss";

    if (grade === "perfect" || grade === "great") this.combo++;
    else if (grade === "miss") this.combo = 0;
    this.sessionComboMax = Math.max(this.sessionComboMax, this.combo);
    this.profile.bestCombo = Math.max(this.profile.bestCombo, this.combo);

    const comboBonus = Math.min(2, Math.floor(this.combo / 5));
    const hpGain = grade === "perfect" ? 3 + comboBonus : grade === "great" ? 2 : grade === "good" ? 1 : 0;
    this.hpEarned += hpGain;
    this.profile.hp += hpGain;
    this.profile.totalReps += 1;
    this.checkUnlocks();
    this.saveProfile();

    this.stats.push({ grade, score });
    this.audio.sfx(grade);
    this.gradeFlash = { text: gradeLabel(grade) + (this.combo >= 3 ? `  ${this.combo} 连击!` : ""), color: GRADE_COLOR[grade], t: 0 };
    if (hpGain > 0) {
      this.floatTexts.push({ text: `+${hpGain} HP`, x: 0.82, y: 0.3, t: 0, color: PALETTE.jade });
    }

    // 若这是最后一次重复，进入结算
    if (this.rep + 1 >= ex.targetReps) {
      this.audio.stopPad();
      this.audio.sfx("complete");
      this.goto("exDone");
    }
  }

  private checkUnlocks(): void {
    for (const e of EXERCISES) {
      if (e.unlockHP && this.profile.hp >= e.unlockHP && !this.newUnlocks.includes(e.id) && this.profile.hp - 3 < e.unlockHP) {
        this.newUnlocks.push(e.id);
        this.floatTexts.push({ text: `解锁新关卡：${exShort(e)}`, x: 0.5, y: 0.2, t: 0, color: PALETTE.gold });
      }
    }
  }

  // ================= 渲染 =================

  private render(): void {
    const { ctx, vw, vh } = this;
    this.ui.begin();

    // 背景：流动极光渐变
    this.aurora.draw(ctx, vw, vh, this.t);

    switch (this.screen) {
      case "title": this.renderTitle(ctx, vw, vh); break;
      case "screening": this.renderScreening(ctx, vw, vh); break;
      case "mode": this.renderMode(ctx, vw, vh); break;
      case "loading": this.renderLoading(ctx, vw, vh); break;
      case "menu": this.renderMenu(ctx, vw, vh); break;
      case "craneHome": this.renderCraneHome(ctx, vw, vh); break;
      case "cranePlay": this.renderCranePlay(ctx, vw, vh); break;
      case "craneDone": this.renderCraneDone(ctx, vw, vh); break;
      case "intro": this.renderIntro(ctx, vw, vh); break;
      case "calibrate": this.renderCalibrate(ctx, vw, vh); break;
      case "countdown":
        if (this.craneMode) { this.renderCranePlay(ctx, vw, vh); this.renderCountdown(ctx, vw, vh); }
        else { this.renderPlayingScene(ctx, vw, vh); this.renderCountdown(ctx, vw, vh); }
        break;
      case "playing": this.renderPlayingScene(ctx, vw, vh); break;
      case "paused": this.renderPlayingScene(ctx, vw, vh); this.renderPaused(ctx, vw, vh); break;
      case "exDone": this.renderExDone(ctx, vw, vh); break;
      case "routineDone": this.renderRoutineDone(ctx, vw, vh); break;
      case "painExit": this.renderPainExit(ctx, vw, vh); break;
    }

    // 浮动文字
    for (const f of this.floatTexts) {
      const a = 1 - f.t / 1.4;
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.font = `700 22px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(f.text, f.x * vw, f.y * vh - f.t * 40);
      ctx.globalAlpha = 1;
    }

    // 静音提示
    ctx.font = `400 12px "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = PALETTE.textFaint;
    ctx.textAlign = "left";
    ctx.fillText(this.audio.muted ? L("M 取消静音", "M unmute") : L("M 静音", "M mute"), 14, vh - 14);

    // 按钮（最后绘制；custom 按钮由各自界面自绘）
    const focused = this.ui.focused();
    for (const b of this.ui.buttons) {
      if (b.custom) continue;
      drawButton(ctx, b, this.ui.hoverId === b.id, focused?.id === b.id);
    }

    // 手势导航：画中画摄像头 + 手势光标
    this.renderGestureOverlay(ctx, vw, vh);

    window.__GAME_READY__ = true;
  }

  private drawMotes(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    ctx.save();
    for (const m of this.motes) {
      const a = 0.05 + 0.05 * Math.sin(m.p);
      ctx.globalAlpha = a;
      ctx.fillStyle = PALETTE.jade;
      ctx.beginPath();
      ctx.arc(m.x * vw, m.y * vh, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = PALETTE.text, align: CanvasTextAlign = "center", weight = 400): void {
    ctx.font = `${weight} ${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(s, x, y);
  }

  // ---- 手势导航覆盖层：画中画摄像头 + 光标 + 返回手势进度 ----
  private renderGestureOverlay(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const active = (this.pose || this.gestureTestMode) && GESTURE_SCREENS.has(this.screen);
    if (!active) return;

    // 画中画摄像头（右下角）
    const video = this.pose?.getVideo() ?? null;
    if (video && video.videoWidth > 0) {
      const pw = 168, ph = 126, px = vw - pw - 18, py = vh - ph - 18;
      ctx.save();
      rr(ctx, px, py, pw, ph, 10);
      ctx.clip();
      ctx.translate(px + pw, py);
      ctx.scale(-1, 1);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(video, 0, 0, pw, ph);
      ctx.restore();
      rr(ctx, px, py, pw, ph, 10);
      ctx.strokeStyle = PALETTE.panelBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      this.text(ctx, L("手势控制中", "GESTURE"), px + pw / 2, py - 10, 11.5, PALETTE.jade);
    }

    // 返回手势进度（双手举过头顶）
    if (this.gnav.backProgress > 0) {
      const bw2 = 260;
      rr(ctx, vw / 2 - bw2 / 2, 16, bw2, 30, 15);
      ctx.fillStyle = "rgba(255,209,102,0.2)";
      ctx.fill();
      rr(ctx, vw / 2 - bw2 / 2, 16, bw2 * this.gnav.backProgress, 30, 15);
      ctx.fillStyle = "rgba(255,209,102,0.55)";
      ctx.fill();
      this.text(ctx, L("保持举手 → 返回", "Hold hands up → Back"), vw / 2, 31, 14, PALETTE.text, "center", 600);
    }

    // 手势光标
    if (this.gnav.visible) {
      const cx = this.gnav.x * vw, cy = this.gnav.y * vh;
      ctx.save();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2); ctx.stroke();
      if (this.gnav.dwellProgress > 0) {
        ctx.strokeStyle = PALETTE.jade;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(cx, cy, 19, -Math.PI / 2, -Math.PI / 2 + this.gnav.dwellProgress * Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,209,102,0.9)";
      ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // ---- 标题 ----
  private renderTitle(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const cx = vw / 2;
    // 呼吸光环
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 1.4);
    const R = 130 + pulse * 26;
    const grad = ctx.createRadialGradient(cx, vh * 0.36, 10, cx, vh * 0.36, R);
    grad.addColorStop(0, "rgba(185,163,255,0.30)");
    grad.addColorStop(1, "rgba(185,163,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, vh * 0.36, R, 0, Math.PI * 2); ctx.fill();
    // 颈椎曲线装饰
    ctx.strokeStyle = `rgba(255,255,255,${0.45 + pulse * 0.3})`;
    ctx.lineWidth = 3;
    ctx.shadowColor = "rgba(185,163,255,0.7)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const yy = vh * 0.24 + (i / 60) * vh * 0.24;
      const xx = cx + Math.sin(i / 60 * Math.PI * 2 + this.t) * 26 * Math.sin(i / 60 * Math.PI);
      i === 0 ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    for (let i = 1; i <= 7; i++) {
      const f = i / 8;
      const yy = vh * 0.24 + f * vh * 0.24;
      const xx = cx + Math.sin(f * Math.PI * 2 + this.t) * 26 * Math.sin(f * Math.PI);
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath(); ctx.arc(xx, yy, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    this.text(ctx, L("颈间律动", "Neck Rhythm"), cx, vh * 0.58, 64, PALETTE.text, "center", 700);
    this.text(ctx, L("颈椎健康操 · 体感训练游戏", "Motion-Tracked Cervical Exercise Game"), cx, vh * 0.66, 22, PALETTE.jade);
    this.text(ctx, L("缓慢 · 匀速 · 有控制 —— 呼气做动作，吸气回正", "Slow · Steady · Controlled — exhale on effort, inhale on return"), cx, vh * 0.72, 15, PALETTE.textDim);

    const bw = 260, bh = 56;
    this.ui.add({
      id: "start", x: cx - bw / 2, y: vh * 0.78, w: bw, h: bh,
      label: L("开始训练", "Start"), sub: L("按 空格 / 回车", "Space / Enter"),
      onClick: () => { this.audio.sfx("ui"); this.goto(this.profile.screened ? "mode" : "screening"); },
    });
    this.addLangButton(vw);
    const d = safetyNow().disclaimer;
    this.text(ctx, getLang() === "zh" ? d.slice(0, 38) + "…" : d.slice(0, 76) + "…", cx, vh * 0.94, 12, PALETTE.textFaint);
  }

  /** 右上角语言切换胶囊按钮 */
  private addLangButton(vw: number): void {
    this.ui.add({
      id: "lang", x: vw - 108, y: 16, w: 88, h: 36,
      label: "EN/ZH", small: true,
      onClick: () => { toggleLang(); this.audio.sfx("ui"); },
    });
  }

  // ---- 禁忌筛查 ----
  private renderScreening(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const cx = vw / 2;
    this.text(ctx, L("安全确认", "Safety Check"), cx, vh * 0.14, 34, PALETTE.gold, "center", 700);
    this.text(ctx, L("为保护您的安全，请确认您不存在以下情况：", "For your safety, please confirm that NONE of the following applies to you:"), cx, vh * 0.21, 17, PALETTE.textDim);
    const pw = 560, ph = 46;
    let y = vh * 0.27;
    for (const s of safetyNow().screening) {
      rr(ctx, cx - pw / 2, y, pw, ph, 10);
      ctx.fillStyle = "rgba(255,209,102,0.08)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,209,102,0.3)";
      ctx.lineWidth = 1;
      ctx.stroke();
      this.text(ctx, s, cx, y + ph / 2, getLang() === "en" ? 13.5 : 16, PALETTE.text);
      y += ph + 10;
    }
    this.text(ctx, L("如存在以上任一情况，请先咨询医生再进行训练。", "If any of these applies, please consult a doctor before training."), cx, y + 12, 14, PALETTE.red);
    this.ui.add({
      id: "ok", x: cx - 280, y: y + 34, w: 260, h: 52, label: L("我没有以上情况", "None of these"), sub: L("回车确认", "Enter"),
      onClick: () => this.confirmScreening(),
    });
    this.ui.add({
      id: "back", x: cx + 20, y: y + 34, w: 260, h: 52, label: L("返回", "Back"), danger: true,
      onClick: () => { this.audio.sfx("ui"); this.goto("title"); },
    });
  }

  // ---- 模式选择 ----
  private renderMode(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const cx = vw / 2;
    this.text(ctx, L("选择体感方式", "Choose Tracking Mode"), cx, vh * 0.2, 34, PALETTE.text, "center", 700);
    this.text(ctx, L("摄像头模式通过骨骼识别追踪您的动作；没有摄像头也可以用键盘模拟体验。", "Camera mode tracks your movement with pose detection; keyboard simulation works without a camera."), cx, vh * 0.27, 16, PALETTE.textDim);
    const bw = 320, bh = 120;
    this.ui.add({
      id: "cam", x: cx - bw - 24, y: vh * 0.38, w: bw, h: bh,
      label: L("📷 摄像头体感", "📷 Camera Tracking"),
      sub: this.pose
        ? L("按 1 · 摄像头已就绪，抬手即可用手势光标操作", "Press 1 · Camera ready — raise a hand for gesture cursor")
        : (this.bootCamError ? L("按 1 · 重试开启摄像头（识别动作 + 手势光标）", "Press 1 · Retry camera (tracking + gesture cursor)") : L("按 1 · 正在后台准备摄像头…", "Press 1 · Preparing camera in background…")),
      onClick: () => this.chooseMode("camera"),
    });
    this.ui.add({
      id: "sim", x: cx + 24, y: vh * 0.38, w: bw, h: bh,
      label: L("⌨ 键盘模拟", "⌨ Keyboard Sim"), sub: L("按 2 · 按住 W 做动作、松开回正，跟随节奏即可", "Press 2 · hold W for the effort, release to return"),
      onClick: () => this.chooseMode("sim"),
    });
    if (this.bootCamError && !this.pose) {
      this.text(ctx, L("摄像头启动失败：", "Camera failed: ") + this.bootCamError.slice(0, 42) + L("（可选键盘模拟，或点摄像头重试）", " (use keyboard, or tap camera to retry)"), cx, vh * 0.62, 13, PALETTE.gold);
    }
    this.text(ctx, L("Esc 返回", "Esc to go back"), cx, vh * 0.9, 13, PALETTE.textFaint);
  }

  private renderLoading(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const cx = vw / 2;
    const a = 0.4 + 0.3 * Math.sin(this.t * 3);
    this.text(ctx, "◌", cx, vh * 0.42, 60, `rgba(185,163,255,${a})`);
    this.text(ctx, this.loadingMsg, cx, vh * 0.55, 18, PALETTE.text);
  }

  // ---- 主菜单 ----
  private renderMenu(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const cx = vw / 2;
    this.text(ctx, L("颈间律动", "Neck Rhythm"), cx, vh * 0.09, 40, PALETTE.text, "center", 700);
    this.text(ctx, this.mode === "camera" ? L("摄像头体感模式", "Camera tracking mode") : L("键盘模拟模式（按住 W 做动作，松开回正）", "Keyboard sim (hold W for effort, release to return)"), cx, vh * 0.145, 15, PALETTE.jade);
    this.addLangButton(vw);

    // HP 与连续天数
    const hw = 420;
    rr(ctx, cx - hw / 2, vh * 0.18, hw, 46, 12);
    ctx.fillStyle = PALETTE.panel; ctx.fill();
    ctx.strokeStyle = PALETTE.panelBorder; ctx.lineWidth = 1; ctx.stroke();
    this.text(ctx, L(`♥ 颈椎健康值 ${this.profile.hp}`, `♥ Neck HP ${this.profile.hp}`), cx - hw / 2 + 18, vh * 0.18 + 23, 17, PALETTE.jade, "left", 600);
    this.text(ctx, L(`🔥 连续打卡 ${this.profile.streak} 天 · 已完成 ${this.profile.routinesDone} 次完整功课`, `🔥 ${this.profile.streak}-day streak · ${this.profile.routinesDone} full routines`), cx + hw / 2 - 18, vh * 0.18 + 23, 13, PALETTE.textDim, "right");

    if (this.camError) {
      this.text(ctx, L("摄像头初始化失败，已切换键盘模拟：", "Camera init failed; switched to keyboard sim: ") + this.camError.slice(0, 40), cx, vh * 0.265, 13, PALETTE.red);
      this.camError = "";
    }

    // 每日功课按钮 + 灵鹤境入口
    const bw = 440, bh = 64;
    this.ui.add({
      id: "daily", x: cx - bw - 14, y: vh * 0.29, w: bw, h: bh,
      label: L("☀ 每日功课（完整颈椎操）", "☀ Daily Routine (Full Set)"),
      sub: L("准备动作 + 6 节正操 + 放松手法 · 约 7~8 分钟 · 回车开始", "Warm-up + 6 sets + relaxation · ~8 min · Enter"),
      onClick: () => this.startRoutine(),
    });
    this.ui.add({
      id: "crane", x: cx + 14, y: vh * 0.29, w: bw, h: bh,
      label: L("🕊 灵鹤境 · 沉浸模式", "🕊 Crane Realm · Immersion"),
      sub: L("不闯关的时候，来山里待一会儿。", "No levels, no scores — just rest in the mountains."),
      onClick: () => this.enterCrane(),
    });

    // 自由练习关卡网格（图标化按钮）
    this.text(ctx, L("自由练习", "Free Practice"), cx - bw / 2 - 14, vh * 0.42, 17, PALETTE.textDim, "left", 600);
    const cols = 5;
    const cw = 132, ch = 86, gap = 12;
    const gridW = cols * cw + (cols - 1) * gap;
    const gx = cx - gridW / 2, gy = vh * 0.45;
    EXERCISES.forEach((e, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const locked = !!(e.unlockHP && this.profile.hp < e.unlockHP);
      const bx = gx + col * (cw + gap), by = gy + row * (ch + gap);
      this.ui.add({
        id: "lv-" + e.id,
        x: bx, y: by, w: cw, h: ch,
        label: exShort(e),
        disabled: locked,
        small: true,
        custom: true,
        onClick: () => this.startSingle(e.id),
      });
      this.drawLevelButton(ctx, e, bx, by, cw, ch, locked);
    });
    if (this.pose) {
      this.text(ctx, L("🖐 抬手移动光标 · 停留片刻选择 · 双手举过头顶返回（鼠标 / 键盘同样可用）", "🖐 Raise a hand to move the cursor · dwell to select · both hands overhead to go back (mouse/keyboard also work)"), cx, vh * 0.88, 13, PALETTE.jade);
    }
    this.text(ctx, L("疼痛红线：", "Red line: ") + safetyNow().redLine, cx, vh * 0.93, 13, PALETTE.textDim);
  }

  /** 图标化关卡按钮：动作姿态小图标 + 名称 */
  private drawLevelButton(ctx: CanvasRenderingContext2D, e: Exercise, x: number, y: number, w: number, h: number, locked: boolean): void {
    const hover = this.ui.hoverId === "lv-" + e.id;
    const focused = this.ui.focused()?.id === "lv-" + e.id;
    ctx.save();
    ctx.globalAlpha = locked ? 0.42 : 1;
    rr(ctx, x, y, w, h, 12);
    ctx.fillStyle = hover && !locked ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.06)";
    ctx.fill();
    if (hover && !locked) {
      ctx.shadowColor = "rgba(255,255,255,0.45)";
      ctx.shadowBlur = 16;
    }
    ctx.strokeStyle = hover && !locked ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.30)";
    ctx.lineWidth = focused && !locked ? 2.2 : 1.2;
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (focused && !locked) {
      rr(ctx, x - 3, y - 3, w + 6, h + 6, 15);
      ctx.strokeStyle = "rgba(255,209,102,0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (locked) {
      this.text(ctx, "🔒", x + w / 2, y + h * 0.36, 20, PALETTE.textDim);
      this.text(ctx, L(`HP ${e.unlockHP} 解锁`, `Unlock at HP ${e.unlockHP}`), x + w / 2, y + h * 0.68, 11.5, PALETTE.textDim);
    } else {
      // 动作姿态图标
      ctx.save();
      const icx = x + w / 2, icy = y + h * 0.30;
      this.drawLevelIcon(ctx, e.tracking, icx, icy, h * 0.20, hover, e.id);
      ctx.restore();
      this.text(ctx, exShort(e), x + w / 2, y + h * 0.74, getLang() === "en" ? 11.5 : 13.5, PALETTE.text, "center", 600);
      this.text(ctx, e.section === "advanced" ? L("进阶", "ADV") : L(`第 ${e.order + 1} 关`, `LV ${e.order + 1}`), x + w / 2, y + h * 0.90, 10.5, PALETTE.textFaint);
    }
    ctx.restore();
  }

  /** 关卡图标：该动作的代表姿态（静态小人） */
  private drawLevelIcon(ctx: CanvasRenderingContext2D, kind: TrackingKind, cx: number, cy: number, s: number, active: boolean, exId?: string): void {
    const ICON_DEMO: Partial<Record<TrackingKind, number>> = {
      headPitch: 0.85, headRoll: 0.85, headYaw: 0.85,
      neckMassageDown: 0.85, neckMassageCircle: 0.8, isometricHold: 1,
      chestExpansion: 0.9, shoulderCircle: 0.85, chinTuck: 0.9,
      scapSqueeze: 0.9, wallSlide: 0.9, overheadRaise: 0.9, ytwl: 0.85,
    };
    ctx.save();
    if (active) {
      ctx.shadowColor = "rgba(255,255,255,0.8)";
      ctx.shadowBlur = 12;
    }
    this.drawDemoFigure(ctx, cx, cy, s, kind, ICON_DEMO[kind] ?? 0.8, true, exId);
    ctx.restore();
  }

  // ================= 灵鹤境渲染 =================

  /** 灵鹤境主页：四时山水 + 灵鹤待机 + 竹简灵事 */
  private renderCraneHome(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const scene = this.craneScene;
    this.craneSceneR.draw(ctx, vw, vh, scene, this.t, 0.24, 0.30);

    // 灵鹤待机（水边，轻轻起伏）
    const idlePose: CranePose = {
      bend: 0.06 + 0.04 * Math.sin(this.t * 0.8),
      tilt: 0, turn: Math.sin(this.t * 0.3) * 0.15,
      wings: 0, tuck: 0.05,
    };
    drawCrane(ctx, vw * 0.24, vh * 0.62, Math.min(vw, vh) * 0.42, idlePose, scene, this.t);

    // 标题与来访信息
    const inkText = "#f2eefc";
    const inkDim = "rgba(242,238,252,0.66)";
    this.text(ctx, L("灵鹤境", "Crane Realm"), vw * 0.24, vh * 0.12, 46, inkText, "center", 700);
    this.text(ctx, L(`${sceneName(scene)} · 鹤龄 ${this.profile.crane!.days} 天`, `${sceneName(scene)} · day ${this.profile.crane!.days} together`), vw * 0.24, vh * 0.175, 16, inkDim);
    const f = this.profile.crane!.feathers;
    this.text(ctx, L(`灵羽 · 青${f.青} 白${f.白} 黛${f.黛} 金${f.金}`, `Feathers · T${f.青} W${f.白} I${f.黛} G${f.金}`), vw * 0.24, vh * 0.215, 14, inkDim);

    // 竹简灵事（右侧 2×4）
    const bw = Math.min(300, vw * 0.26), bh = 108, gap = 14;
    const gx = vw * 0.48, gy = vh * 0.13;
    CRANE_ACTIVITIES.forEach((a, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const bx = gx + col * (bw + gap), by = gy + row * (bh + gap);
      const hover = this.ui.hoverId === "crane-a-" + a.id;
      const done = this.craneSession?.done.has(a.id) ?? false;
      const rec = a.recommended.includes(scene.key);
      this.ui.add({
        id: "crane-a-" + a.id, x: bx, y: by, w: bw, h: bh,
        label: craneName(a), custom: true,
        onClick: () => this.startCraneActivity(a),
      });
      drawBambooSlip(ctx, bx, by, bw, bh, scene.night, hover);
      drawFeather(ctx, bx + 26, by + bh / 2, 16, a.feather, done ? 1 : 0.55);
      this.text(ctx, craneName(a) + (rec ? " ✦" : ""), bx + 48, by + 26, getLang() === "en" ? 15 : 17, inkText, "left", 700);
      const rawLine = craneLine(a);
      const line = rawLine.length > 19 ? rawLine.slice(0, 19) + "…" : rawLine;
      this.text(ctx, line, bx + 48, by + 52, getLang() === "en" ? 10 : 12, inkDim, "left");
      this.text(ctx, done ? L("今日已做 · 可再做", "Done today · again?") : L(`${a.exercise.targetReps} 次 · 约${Math.round((a.exercise.targetReps * (a.exercise.phaseSec.move + a.exercise.phaseSec.hold + a.exercise.phaseSec.return)) / 60 * 10) / 10 || 1} 分钟`, `${a.exercise.targetReps} reps · ~${Math.round((a.exercise.targetReps * (a.exercise.phaseSec.move + a.exercise.phaseSec.hold + a.exercise.phaseSec.return)) / 60 * 10) / 10 || 1} min`),
        bx + 48, by + 76, 11.5, inkDim, "left");
    });
    this.text(ctx, L("✦ 此时辰正相宜", "✦ suits this hour"), gx, gy + 4 * (bh + gap) + 6, 12, inkDim, "left");

    // 底部按钮
    const bbw = 220, bbh = 50;
    this.ui.add({
      id: "crane-leave", x: vw - bbw - 30, y: vh - bbh - 24, w: bbw, h: bbh,
      label: L("归巢（结束今日）", "Roost (finish)"), small: true,
      onClick: () => this.leaveCrane(),
    });
    this.ui.add({
      id: "pain", x: 30, y: vh - bbh - 24, w: 150, h: bbh,
      label: L("我不舒服", "Unwell"), small: true, danger: true,
      onClick: () => this.painExit(),
    });
    this.text(ctx, L("Esc 归巢 · 山中没有失败，做到哪里都算数", "Esc to roost · no failure here — every bit counts"), vw / 2, vh - 16, 12.5, inkDim);
    this.addLangButton(vw);
  }

  /** 灵事进行中：全屏山水 + 灵鹤动作 + 活动专属意象 */
  private renderCranePlay(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const scene = this.craneScene;
    const a = this.craneActivity;
    const ex = this.ex;
    this.craneSceneR.draw(ctx, vw, vh, scene, this.t);
    const inkText = "#f2eefc";
    const inkDim = "rgba(242,238,252,0.72)";

    const pose = this.cranePoseNow();
    const craneX = vw * 0.42, craneY = vh * 0.60, craneS = Math.min(vw, vh) * 0.46;

    // ---- 活动专属视觉层（在灵鹤前后）----
    const t = this.t;
    if (a) {
      switch (a.id) {
        case "crane-dew": { // 饮露：叶片露珠，低头时被啜饮
          const lx = craneX + craneS * 0.62, ly = craneY - craneS * 0.28;
          ctx.strokeStyle = "rgba(150,190,160,0.85)";
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(lx - 60, ly + 30); ctx.quadraticCurveTo(lx, ly - 12, lx + 66, ly + 26); ctx.stroke();
          for (let i = 0; i < 3; i++) {
            const dx = lx - 34 + i * 34, dy = ly + 8 + Math.sin(t + i) * 2;
            const glow = pose.bend > 0.5 && i === 1 ? 0.9 : 0.45;
            ctx.fillStyle = `rgba(220,240,235,${glow})`;
            ctx.beginPath(); ctx.arc(dx, dy, i === 1 ? 7 : 4.5, 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
        case "crane-moon": { // 观月：月光落在侧倾一侧
          const side = pose.tilt >= 0 ? 1 : -1;
          const ga = 0.12 + Math.abs(pose.tilt) * 0.25;
          const lg = ctx.createRadialGradient(craneX + side * craneS * 0.5, craneY - craneS * 0.5, 4, craneX + side * craneS * 0.5, craneY - craneS * 0.5, craneS * 0.6);
          lg.addColorStop(0, `rgba(240,236,210,${ga})`);
          lg.addColorStop(1, "rgba(240,236,210,0)");
          ctx.fillStyle = lg;
          ctx.fillRect(0, 0, vw, vh);
          break;
        }
        case "crane-lantern": { // 回眸：身后灯笼，转头点亮
          const side = this.dirSign === 1 ? 1 : -1;
          const lx = craneX - side * craneS * 0.85, ly = craneY - craneS * 0.55;
          const lit = Math.min(1, this.signalAbs * 1.2);
          ctx.strokeStyle = "rgba(90,70,50,0.7)";
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(lx, ly - 40); ctx.lineTo(lx, ly - 16); ctx.stroke();
          ctx.fillStyle = `rgba(232,180,110,${0.25 + lit * 0.6})`;
          ctx.beginPath(); ctx.ellipse(lx, ly, 20, 26, 0, 0, Math.PI * 2); ctx.fill();
          if (lit > 0.3) {
            const rg = ctx.createRadialGradient(lx, ly, 4, lx, ly, 90);
            rg.addColorStop(0, `rgba(240,200,130,${lit * 0.35})`);
            rg.addColorStop(1, "rgba(240,200,130,0)");
            ctx.fillStyle = rg;
            ctx.beginPath(); ctx.arc(lx, ly, 90, 0, Math.PI * 2); ctx.fill();
          }
          this.text(ctx, L("慢一点，灯笼怕风", "Slowly — the lantern fears the wind"), lx, ly + 46, 12, inkDim);
          break;
        }
        case "crane-pine": { // 听松：松枝横斜
          ctx.strokeStyle = "rgba(80,130,108,0.9)";
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(vw * 0.72, vh * 0.16); ctx.quadraticCurveTo(vw * 0.6, vh * 0.2, vw * 0.5, vh * 0.17); ctx.stroke();
          for (let i = 0; i < 8; i++) {
            const px = vw * (0.52 + i * 0.024), py = vh * 0.175 + Math.sin(i) * 4;
            ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 10, py + 22 + Math.sin(t * 0.8 + i) * 2); ctx.stroke();
          }
          break;
        }
        case "crane-wing": { // 晾翅：展翼时光绽
          if (pose.wings > 0.15) {
            const rg = ctx.createRadialGradient(craneX, craneY - craneS * 0.25, 8, craneX, craneY - craneS * 0.25, craneS * (0.5 + pose.wings * 0.5));
            rg.addColorStop(0, `rgba(246,230,180,${pose.wings * 0.30})`);
            rg.addColorStop(1, "rgba(246,230,180,0)");
            ctx.fillStyle = rg;
            ctx.fillRect(0, 0, vw, vh);
          }
          break;
        }
        case "crane-cloud": { // 穿云：流云弧
          ctx.strokeStyle = scene.night ? "rgba(200,214,208,0.25)" : "rgba(255,255,255,0.55)";
          ctx.lineWidth = 3;
          for (let i = 0; i < 3; i++) {
            const cx2 = ((t * 0.05 + i / 3) % 1.3 - 0.15) * vw;
            const cy2 = vh * (0.2 + i * 0.1);
            ctx.beginPath(); ctx.arc(cx2, cy2, 46 + i * 14, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke();
          }
          break;
        }
        case "crane-preen": { // 梳羽：水面涟漪
          ctx.strokeStyle = scene.night ? "rgba(220,232,224,0.22)" : "rgba(255,255,255,0.35)";
          ctx.lineWidth = 1.5;
          for (let i = 0; i < 3; i++) {
            const rr2 = ((t * 30 + i * 40) % 120);
            ctx.globalAlpha = 1 - rr2 / 120;
            ctx.beginPath(); ctx.ellipse(craneX, craneY + craneS * 0.42, rr2 * 1.6, rr2 * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
          }
          ctx.globalAlpha = 1;
          break;
        }
        case "crane-breath": { // 吐纳：呼吸雾环
          const breath = this.phase === "hold" ? 1 : this.expectedSignal();
          const R = craneS * (0.5 + breath * 0.35);
          ctx.strokeStyle = scene.night ? `rgba(220,232,224,${0.12 + breath * 0.18})` : `rgba(255,255,255,${0.15 + breath * 0.25})`;
          ctx.lineWidth = 10 + breath * 14;
          ctx.beginPath(); ctx.arc(craneX, craneY - craneS * 0.3, R, 0, Math.PI * 2); ctx.stroke();
          break;
        }
      }
    }

    // 灵鹤
    drawCrane(ctx, craneX, craneY, craneS, pose, scene, t);

    // 顶部文案
    if (a && ex) {
      this.text(ctx, craneName(a), vw / 2, 42, 30, inkText, "center", 700);
      const doing = this.screen === "countdown" ? craneLine(a) : craneDoing(a);
      this.text(ctx, doing, vw / 2, 78, getLang() === "en" ? 13 : 16, inkDim);
      // 进度羽点
      const dw = ex.targetReps * 30;
      for (let i = 0; i < ex.targetReps; i++) {
        const x = vw / 2 - dw / 2 + i * 30 + 15;
        drawFeather(ctx, x, 112, 11, a.feather, i < this.rep ? 1 : 0.28);
      }
    }

    // 节奏提示（底部）
    if (ex && this.screen === "cranePlay") {
      const pt = this.phaseText(ex);
      this.text(ctx, pt.main, vw / 2, vh - 92, 20, inkText, "center", 600);
      if (pt.sub) this.text(ctx, pt.sub, vw / 2, vh - 64, 13.5, inkDim);
    }
    this.text(ctx, L("Esc 回山腰 · 山中没有评分", "Esc back · no scores in the mountains"), vw / 2, vh - 24, 12.5, inkDim);

    // 疼痛按钮（始终可达）
    this.ui.add({
      id: "pain", x: vw - 150, y: 12, w: 138, h: 40, label: L("我不舒服", "Unwell"), small: true, danger: true,
      onClick: () => this.painExit(),
    });

    // 摄像头小画面（右上角，供用户自查姿势）
    const video = this.pose?.getVideo() ?? null;
    if (this.mode === "camera" && video && video.videoWidth > 0) {
      const pw = 150, ph = 112, px = vw - pw - 18, py = 64;
      ctx.save();
      rr(ctx, px, py, pw, ph, 10);
      ctx.clip();
      ctx.translate(px + pw, py);
      ctx.scale(-1, 1);
      ctx.globalAlpha = 0.8;
      ctx.drawImage(video, 0, 0, pw, ph);
      ctx.restore();
      rr(ctx, px, py, pw, ph, 10);
      ctx.strokeStyle = "rgba(232,236,218,0.4)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  /** 山间小札：本次山中时光的总结 */
  private renderCraneDone(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const scene = this.craneScene;
    this.craneSceneR.draw(ctx, vw, vh, scene, this.t, 0.20, 0.22);
    const inkText = "#f2eefc";
    const inkDim = "rgba(242,238,252,0.7)";
    const cx = vw / 2;

    drawCrane(ctx, vw * 0.22, vh * 0.66, Math.min(vw, vh) * 0.34, { bend: 0.1, tilt: 0, turn: 0.2, wings: 0, tuck: 0.1 }, scene, this.t);

    // 小札面板
    const pw = Math.min(560, vw * 0.46), ph = 430, px = cx + vw * 0.06 - pw / 2 + 100, py = vh * 0.15;
    drawBambooSlip(ctx, px, py, pw, ph, scene.night, false);
    this.text(ctx, L("山间小札", "A Note from the Mountains"), px + pw / 2, py + 42, getLang() === "en" ? 24 : 30, inkText, "center", 700);

    const s = this.craneSession;
    const mins = s ? Math.max(1, Math.round(s.elapsed / 60)) : 0;
    let y = py + 92;
    if (s && s.done.size > 0) {
      this.text(ctx, L(`今日在山中待了 ${mins} 分钟`, `${mins} min in the mountains today`), px + pw / 2, y, 16, inkText); y += 34;
      const names = CRANE_ACTIVITIES.filter(a => s.done.has(a.id)).map(a => craneName(a)).join(L("、", ", "));
      y = this.wrapText(ctx, L(`做了：${names}`, `Did: ${names}`), px + 40, y, pw - 80, getLang() === "en" ? 13 : 15, inkDim, 24) + 8;
      const counts: Partial<Record<FeatherColor, number>> = {};
      for (const fc of s.feathersEarned) counts[fc] = (counts[fc] ?? 0) + 1;
      const fx = px + pw / 2 - (Object.keys(counts).length - 1) * 34;
      (Object.entries(counts) as Array<[FeatherColor, number]>).forEach(([fc, n], i) => {
        drawFeather(ctx, fx + i * 68, y + 12, 15, fc);
        this.text(ctx, `×${n}`, fx + i * 68 + 20, y + 14, 13, inkDim, "left");
      });
      y += 52;
    } else {
      this.text(ctx, L("今天只是来坐了坐，也很好。", "You just sat a while today. That counts too."), px + pw / 2, y, getLang() === "en" ? 14 : 16, inkText); y += 40;
    }
    if (s?.note) { this.text(ctx, s.note, px + pw / 2, y, getLang() === "en" ? 12.5 : 14, inkDim); y += 30; }
    this.text(ctx, L("山里的时间走得慢，颈椎也喜欢慢。", "Time moves slowly here — and necks like slow."), px + pw / 2, y, getLang() === "en" ? 12.5 : 14, inkDim); y += 30;
    if (new Date().getHours() >= 21 || new Date().getHours() < 6) {
      this.text(ctx, L("夜了——手机放远一点再睡，枕头约一拳高。", "It's late — keep the phone away from the bed; a fist-high pillow is about right."), px + pw / 2, y, getLang() === "en" ? 11.5 : 14, "#e8c979"); y += 30;
    }

    this.ui.add({
      id: "crane-back", x: px + pw / 2 - 130, y: py + ph - 74, w: 260, h: 52,
      label: L("回到练功场", "Back to Training"), sub: L("回车", "Enter"),
      onClick: () => this.quitToMenu(),
    });
  }

  // ---- 动作教学 ----
  private renderIntro(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const ex = this.ex!;
    const cx = vw / 2;
    this.text(ctx, exName(ex), cx, vh * 0.09, getLang() === "en" ? 30 : 34, PALETTE.text, "center", 700);
    this.text(ctx, L(`目标 ${ex.targetReps} ${ex.static ? "次保持" : "次"} · 跟着呼吸节奏做`, `Target ${ex.targetReps} ${ex.static ? "holds" : "reps"} · follow the breath`), cx, vh * 0.145, 15, PALETTE.jade);

    // 左侧：教学要点
    const lx = vw * 0.06, lw = vw * 0.42;
    rr(ctx, lx, vh * 0.2, lw, vh * 0.56, 14);
    ctx.fillStyle = PALETTE.panel; ctx.fill();
    ctx.strokeStyle = PALETTE.panelBorder; ctx.lineWidth = 1; ctx.stroke();
    this.text(ctx, L("动作规范", "How to Perform"), lx + 20, vh * 0.235, 17, PALETTE.jade, "left", 600);
    let y = vh * 0.275;
    exSteps(ex).forEach((s, i) => {
      y = this.wrapText(ctx, `${i + 1}. ${s}`, lx + 20, y, lw - 40, getLang() === "en" ? 13 : 15, PALETTE.text, 22);
      y += 8;
    });
    this.text(ctx, L("要点", "Key Points"), lx + 20, y + 10, 17, PALETTE.gold, "left", 600);
    y += 32;
    for (const s of exKeyPoints(ex)) {
      y = this.wrapText(ctx, "· " + s, lx + 20, y, lw - 40, getLang() === "en" ? 12.5 : 14, PALETTE.textDim, 20);
      y += 6;
    }

    // 右侧：动画引导
    const rx = vw * 0.52, rw = vw * 0.42;
    rr(ctx, rx, vh * 0.2, rw, vh * 0.44, 14);
    ctx.fillStyle = "rgba(13,10,22,0.6)"; ctx.fill();
    ctx.strokeStyle = PALETTE.panelBorder; ctx.lineWidth = 1; ctx.stroke();
    this.drawDemoFigure(ctx, rx + rw / 2, vh * 0.38, Math.min(rw, vh * 0.44) * 0.42, ex.tracking);
    // 呼吸节奏指示条
    const breath = 0.5 + 0.5 * Math.sin(this.t * (Math.PI * 2 / 5) - Math.PI / 2);
    const bbx = rx + rw * 0.15, bbw = rw * 0.7, bby = vh * 0.615;
    rr(ctx, bbx, bby, bbw, 8, 4);
    ctx.fillStyle = "rgba(255,255,255,0.1)"; ctx.fill();
    rr(ctx, bbx, bby, bbw * breath, 8, 4);
    ctx.fillStyle = breath > 0.5 ? PALETTE.gold : PALETTE.blue; ctx.fill();
    this.text(ctx, breath > 0.5 ? L("呼气 · 做动作", "Exhale · effort") : L("吸气 · 回正", "Inhale · return"), rx + rw / 2, bby + 24, 13, PALETTE.textDim);
    this.text(ctx, this.mode === "camera" ? L("动画引导 · 摄像头将追踪您的动作", "Guided demo · camera will track you") : L("动画引导 · 键盘模拟：按住 W 做动作，松开回正", "Guided demo · keyboard: hold W for effort, release to return"), rx + rw / 2, vh * 0.685, 14, PALETTE.textDim);

    const bw = 280, bh = 56;
    this.ui.add({
      id: "go", x: cx - bw / 2, y: vh * 0.82, w: bw, h: bh,
      label: L("开始本节", "Start"), sub: this.mode === "camera" ? L("回车 · 先校准中立位", "Enter · calibrate first") : L("回车开始", "Enter to start"),
      onClick: () => this.beginExercise(),
    });
    this.text(ctx, L("Esc 返回菜单", "Esc back to menu"), cx, vh * 0.94, 13, PALETTE.textFaint);
  }

  private wrapText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, size: number, color: string, lh: number): number {
    ctx.font = `400 ${size}px "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    let line = "";
    let yy = y;
    for (const ch of s) {
      if (ctx.measureText(line + ch).width > maxW && line) {
        ctx.fillText(line, x, yy);
        yy += lh;
        line = ch;
      } else line += ch;
    }
    if (line) { ctx.fillText(line, x, yy); yy += lh; }
    return yy;
  }

  // ---- 校准 ----
  private renderCalibrate(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    this.drawCameraPanel(ctx, vw, vh);
    const cx = vw / 2;
    this.text(ctx, L("校准中立位", "Calibrating Neutral Pose"), cx, vh * 0.12, 32, PALETTE.text, "center", 700);
    this.text(ctx, L("坐直 / 站直，目视前方，轻轻收紧下颌 —— 保持 1 秒即可", "Sit or stand tall, eyes forward, chin lightly tucked — hold for 1 second"), cx, vh * 0.18, 17, PALETTE.textDim);

    // 进度环（置于摄像头画面右侧，避免遮挡）
    const p = Math.min(1, this.calibT / 1.0);
    const rcx = vw * 0.68;
    ctx.strokeStyle = "rgba(126,232,199,0.2)";
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(rcx, vh * 0.62, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = PALETTE.jade;
    ctx.beginPath(); ctx.arc(rcx, vh * 0.62, 46, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.stroke();
    const status = !this.landmarks
      ? { t: L("未检测到人体", "No person detected"), c: PALETTE.red }
      : this.calibFail
        ? { t: L("关键点不完整", "Key points incomplete"), c: PALETTE.gold }
        : { t: L("很好，保持住", "Great, hold still"), c: PALETTE.jade };
    this.text(ctx, status.t, rcx, vh * 0.62, 15, status.c, "center", 600);

    // 分情况的排障提示（随等待时间逐步出现）
    if (this.calibElapsed > 2.5 && !this.landmarks) {
      this.text(ctx, L("请后退半步，让肩膀以上完整进入画面，并确认摄像头未被遮挡", "Step back so your shoulders are fully in frame, and make sure the camera is not covered"), cx, vh * 0.76, 14, PALETTE.gold);
    } else if (this.calibFail) {
      this.text(ctx, L("请正对摄像头，完整露出面部、双耳与双肩，避免侧脸或低头", "Face the camera directly with your face, both ears and shoulders visible; avoid looking away or down"), cx, vh * 0.76, 14, PALETTE.gold);
    }
    if (this.calibElapsed > 5) {
      this.text(ctx, L("小贴士：光线充足、距离屏幕 0.5~1 米、背景简洁时识别最稳定", "Tip: tracking works best with good lighting, 0.5–1 m from the screen, and a plain background"), cx, vh * 0.81, 13, PALETTE.textDim);
    }
    if (this.calibElapsed > 4) {
      this.text(ctx, L("校准似乎不太顺利？可以跳过校准，用默认参数直接开始", "Calibration trouble? You can skip it and start with default parameters"), cx, vh * 0.85, 14, PALETTE.text);
      this.ui.add({
        id: "skipcal", x: cx - 160, y: vh * 0.89, w: 320, h: 48,
        label: L("跳过校准，直接开始", "Skip calibration"), sub: L("或按 S 键", "or press S"), small: true,
        onClick: () => this.skipCalibration(),
      });
    }
    this.text(ctx, L("Esc 返回 · S 跳过校准", "Esc back · S to skip"), cx, vh * 0.97, 13, PALETTE.textFaint);
  }

  // ---- 倒计时 ----
  private renderCountdown(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    ctx.fillStyle = "rgba(13,10,22,0.55)";
    ctx.fillRect(0, 0, vw, vh);
    const n = Math.max(1, Math.ceil(3 - this.screenT));
    const frac = 1 - (this.screenT % 1);
    this.text(ctx, String(n), vw / 2, vh / 2, 120 + frac * 30, PALETTE.jade, "center", 700);
    this.text(ctx, L("准备…", "Ready…"), vw / 2, vh / 2 + 110, 20, PALETTE.textDim);
  }

  // ---- 训练场景 ----
  private renderPlayingScene(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const ex = this.ex;
    if (!ex) return;
    this.drawCameraPanel(ctx, vw, vh);

    // 顶部：节名 + HP + 疼痛按钮
    this.text(ctx, exName(ex), vw * 0.5, 34, 24, PALETTE.text, "center", 700);
    this.text(ctx, `♥ ${this.profile.hp}`, vw * 0.06, 34, 20, PALETTE.jade, "left", 700);
    this.ui.add({
      id: "pain", x: vw - 150, y: 12, w: 138, h: 40, label: L("我不舒服", "Unwell"), small: true, danger: true,
      onClick: () => this.painExit(),
    });

    const panelR = this.cameraRect(vw, vh);
    const rx = panelR.x + panelR.w + 28;
    const rw = vw - rx - 36;

    // ===== 左列：呼吸圆环 + 数据读数 =====
    const ccx = rx + rw * 0.26, ccy = vh * 0.36;
    const expected = this.expectedSignal();
    const R0 = 74;
    // HUD 旋转刻度盘
    this.drawHudDial(ctx, ccx, ccy, R0 + 40);
    // 外圈 = 目标幅度呼吸动画
    ctx.strokeStyle = "rgba(126,232,199,0.25)";
    ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(ccx, ccy, R0 + expected * 26, 0, Math.PI * 2); ctx.stroke();
    // 内圈 = 实际信号
    const sigColor = this.signalAbs >= 0.85 ? PALETTE.gold : this.signalAbs >= 0.55 ? PALETTE.jade : PALETTE.blue;
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(ccx, ccy, R0 - 16 + this.signalAbs * 26, 0, Math.PI * 2); ctx.stroke();
    // 圆心：当前次数
    this.text(ctx, `${Math.min(this.rep + 1, ex.targetReps)} / ${ex.targetReps}`, ccx, ccy - 6, 26, PALETTE.text, "center", 700);
    this.text(ctx, L("次数", "REPS"), ccx, ccy + 20, 12, PALETTE.textFaint);

    // 阶段文案（圆环上方）
    const phaseText = this.phaseText(ex);
    this.text(ctx, phaseText.main, ccx, ccy - R0 - 40, 23, sigColor, "center", 700);
    // 连击
    if (this.combo >= 2) {
      this.text(ctx, L(`🔥 ${this.combo} 连击`, `🔥 ${this.combo} COMBO`), ccx, ccy - R0 - 70, 20, PALETTE.gold, "center", 700);
    }

    // HUD 数据读数（环下方）
    const dur = this.phaseDuration();
    const remain = Math.max(0, dur - this.phaseT);
    this.hudReadout(ctx, ccx - 92, ccy + R0 + 44, "SIG", `${Math.round(this.signalAbs * 100)}%`, this.signalAbs, sigColor);
    this.hudReadout(ctx, ccx - 92, ccy + R0 + 74, L("阶段", "PHASE"), `${remain.toFixed(1)}s`, Math.min(1, this.phaseT / dur), PALETTE.blue);

    // 次数点
    const dots = ex.targetReps;
    const dw = Math.min(210, dots * 30);
    const dx0 = ccx - dw / 2;
    for (let i = 0; i < dots; i++) {
      const x = dx0 + (i + 0.5) * (dw / dots);
      const y = ccy + R0 + 118;
      ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2);
      if (i < this.stats.length) {
        ctx.fillStyle = GRADE_COLOR[this.stats[i].grade];
        ctx.fill();
      } else if (i === this.rep) {
        ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = "rgba(255,209,102,0.25)"; ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
    // 呼吸副文案（次数点下方）
    this.text(ctx, phaseText.sub, ccx, ccy + R0 + 148, 13, PALETTE.textDim);

    // ===== 右列：全息标准示范（HUD 面板）=====
    const demoX = rx + rw * 0.50, demoY = vh * 0.13, demoW = rw * 0.50, demoH = vh * 0.52;
    this.drawHudDemoPanel(ctx, ex, demoX, demoY, demoW, demoH, expected);

    // 本节要点卡（示范面板下方）
    const tipY = demoY + demoH + 14;
    const tipH = Math.min(110, vh - 150 - tipY);
    if (tipH > 52) {
      rr(ctx, demoX, tipY, demoW, tipH, 12);
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.fill();
      this.hudBrackets(ctx, demoX, tipY, demoW, tipH, "rgba(255,255,255,0.2)", 10, 1.2);
      this.text(ctx, L("本节要点", "KEY POINTS"), demoX + 14, tipY + 18, 12, PALETTE.gold, "left", 600);
      exKeyPoints(ex).slice(0, 2).forEach((kp, i) => {
        const s = kp.length > 20 ? kp.slice(0, 20) + "…" : kp;
        this.text(ctx, "· " + s, demoX + 14, tipY + 40 + i * 22, getLang() === "en" ? 10.5 : 12, PALETTE.textDim, "left");
      });
    }

    // 呼吸波形（HUD，摄像头面板下方）
    this.drawBreathWave(ctx, panelR.x, panelR.y + panelR.h + 22, panelR.w, 34, expected);

    // 节奏条（底部）
    this.drawRhythmBar(ctx, vw, vh, ex);

    // 幅度标尺（相机面板右侧竖条）
    this.drawGauge(ctx, panelR.x + panelR.w + 8, panelR.y + 20, 12, panelR.h - 40);

    // 提示与评级闪现
    if (this.hint) this.text(ctx, "💡 " + this.hint, vw * 0.5, vh * 0.66, 16, PALETTE.gold);
    if (this.gradeFlash) {
      const a = 1 - this.gradeFlash.t / 1.1;
      ctx.globalAlpha = a;
      this.text(ctx, this.gradeFlash.text, vw * 0.5, vh * 0.18, 40 + (1 - a) * 10, this.gradeFlash.color, "center", 700);
      ctx.globalAlpha = 1;
    }

    // 左右方向提示（交替动作）
    if (ex.bilateral && !ex.static) {
      this.text(ctx, this.dirSign === 1 ? L("→ 本次：右侧", "→ This rep: RIGHT") : L("← 本次：左侧", "← This rep: LEFT"), ccx, vh * 0.12, 16, PALETTE.blue, "center", 600);
    }
    if (this.mode === "sim") {
      this.text(ctx, L("键盘模拟：按住 W 做动作 · 松开回正", "Keyboard: hold W for effort · release to return"), vw * 0.5, vh - 96, 13, PALETTE.textFaint);
    }
  }

  // ================= HUD 组件 =================

  /** HUD 角框（四角 L 形瞄准线） */
  private hudBrackets(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, len = 14, lw = 2): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    const corner = (px: number, py: number, dx: number, dy: number) => {
      ctx.beginPath();
      ctx.moveTo(px + dx * len, py);
      ctx.lineTo(px, py);
      ctx.lineTo(px, py + dy * len);
      ctx.stroke();
    };
    corner(x, y, 1, 1); corner(x + w, y, -1, 1); corner(x, y + h, 1, -1); corner(x + w, y + h, -1, -1);
    ctx.restore();
  }

  /** 旋转刻度盘 + 反向扫描弧（环外 HUD 装饰） */
  private drawHudDial(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.t * 0.25);
    ctx.strokeStyle = "rgba(126,232,199,0.35)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const l = i % 6 === 0 ? 9 : 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a) * (r + l), Math.sin(a) * (r + l));
      ctx.stroke();
    }
    ctx.rotate(-this.t * 0.9);
    ctx.strokeStyle = "rgba(255,209,102,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, 0.6); ctx.stroke();
    ctx.restore();
  }

  /** HUD 数据读数：标签 + 值 + 细进度条 */
  private hudReadout(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, value: string, frac: number, color: string): void {
    const w = 184;
    this.text(ctx, label, x, y, 10.5, PALETTE.textFaint, "left", 600);
    this.text(ctx, value, x + w, y, 13, color, "right", 700);
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(x, y + 8, w, 3);
    ctx.fillStyle = color;
    ctx.fillRect(x, y + 8, w * Math.max(0.02, Math.min(1, frac)), 3);
  }

  /** 呼吸波形（ECG 风格，随期望幅度起伏） */
  private drawBreathWave(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, expected: number): void {
    ctx.save();
    this.text(ctx, L("呼吸波形", "BREATH"), x, y - 8, 10, PALETTE.textFaint, "left", 600);
    // 基线
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
    // 波形
    ctx.strokeStyle = "rgba(126,232,199,0.85)";
    ctx.lineWidth = 1.8;
    ctx.shadowColor = "rgba(126,232,199,0.5)";
    ctx.shadowBlur = 6;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const f = i / 80;
      const px = x + f * w;
      const py = y + h / 2 - Math.sin((f * 2.2 - this.t * 0.55) * Math.PI * 2) * (h * 0.34) * (0.3 + expected * 0.7);
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
    // 扫描游标
    const cxr = x + ((this.t * 0.55 / 2.2) % 1) * w;
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,209,102,0.9)";
    ctx.fillRect(cxr - 1, y, 2, h);
    ctx.restore();
  }

  /** 全息标准示范面板：角框 + 扫描线 + 线框示范小人 + HUD 方向箭头 */
  private drawHudDemoPanel(ctx: CanvasRenderingContext2D, ex: Exercise, x: number, y: number, w: number, h: number, expected: number): void {
    ctx.save();
    rr(ctx, x, y, w, h, 12);
    ctx.fillStyle = "rgba(126,232,199,0.05)";
    ctx.fill();
    this.hudBrackets(ctx, x, y, w, h, "rgba(126,232,199,0.7)", 16, 2);
    // 扫描线
    const sy = y + ((this.t * 36) % h);
    ctx.fillStyle = "rgba(126,232,199,0.05)";
    ctx.fillRect(x + 2, sy, w - 4, 16);
    // 标签 + REC 点
    this.text(ctx, L("标准示范", "DEMO"), x + 16, y + 18, 11.5, PALETTE.jade, "left", 700);
    const blink = 0.5 + 0.5 * Math.sin(this.t * 4);
    ctx.fillStyle = `rgba(126,232,199,${0.4 + blink * 0.6})`;
    ctx.beginPath(); ctx.arc(x + w - 18, y + 18, 4, 0, Math.PI * 2); ctx.fill();
    // 全息示范人偶（柔和珠光风格，自带柔光）
    const fcx = x + w / 2, fcy = y + h * 0.58, fs = h * 0.34;
    this.drawDemoFigure(ctx, fcx, fcy, fs, ex.tracking, expected, true);
    // HUD 方向引导箭头（随节奏脉动）
    this.drawHudArrows(ctx, ex, fcx, fcy, fs, expected);
    ctx.restore();
  }

  /** HUD 方向箭头：按动作类型在示范小人周围绘制脉动箭头，回正阶段自动反向 */
  private drawHudArrows(ctx: CanvasRenderingContext2D, ex: Exercise, cx: number, cy: number, s: number, expected: number): void {
    const back = this.phase === "return" || this.phase === "rest";
    const dir = back ? -1 : 1;
    const pulse = 0.45 + 0.5 * expected;
    ctx.save();
    ctx.strokeStyle = `rgba(255,178,105,${pulse})`;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = `rgba(255,170,100,${pulse * 0.9})`;
    ctx.shadowBlur = 7;
    // 双联圆角柔光箭头（朝向 dx,dy）
    const chev = (px: number, py: number, dx: number, dy: number, size = 11) => {
      const n = Math.hypot(dx, dy) || 1;
      dx /= n; dy /= n;
      const ox = -dy, oy = dx;
      for (let k = 0; k < 2; k++) {
        const bx = px - dx * k * size * 0.95, by = py - dy * k * size * 0.95;
        ctx.beginPath();
        ctx.moveTo(bx - dx * size * 0.55 + ox * size * 0.7, by - dy * size * 0.55 + oy * size * 0.7);
        ctx.lineTo(bx + dx * size * 0.55, by + dy * size * 0.55);
        ctx.lineTo(bx - dx * size * 0.55 - ox * size * 0.7, by - dy * size * 0.55 - oy * size * 0.7);
        ctx.stroke();
      }
    };
    const side = this.dirSign; // 交替动作当前侧
    switch (ex.tracking) {
      case "headPitch":
        chev(cx + s * 1.0, cy - s * 0.55 - dir * s * 0.12, 0, dir, 12);
        break;
      case "headRoll":
        chev(cx + side * dir * s * 1.05, cy - s * 0.5, side * dir * 0.85, dir * 0.5, 11);
        break;
      case "headYaw":
        chev(cx + side * dir * s * 1.05, cy - s * 0.55, side * dir, 0, 11);
        break;
      case "chinTuck":
        chev(cx + s * 0.95, cy - s * 0.55, -dir, 0, 10);
        break;
      case "neckMassageDown":
        chev(cx - s * 0.8, cy - s * 0.45, -dir * 0.45, dir, 9);
        chev(cx + s * 0.8, cy - s * 0.45, dir * 0.45, dir, 9);
        break;
      case "neckMassageCircle":
        chev(cx - s * 0.85, cy - s * 0.6, -dir * 0.7, dir * 0.7, 9);
        chev(cx + s * 0.85, cy - s * 0.6, dir * 0.7, dir * 0.7, 9);
        break;
      case "isometricHold":
        chev(cx - s * 1.0, cy - s * 0.55, 1, 0, 10);
        chev(cx + s * 1.0, cy - s * 0.55, -1, 0, 10);
        break;
      case "chestExpansion":
      case "scapSqueeze":
        chev(cx - s * 1.05, cy + s * 0.35, -dir, 0, 10);
        chev(cx + s * 1.05, cy + s * 0.35, dir, 0, 10);
        break;
      case "shoulderCircle": {
        // 环形箭头
        ctx.beginPath();
        ctx.arc(cx + s * 0.55, cy - s * 0.15, s * 0.5, Math.PI * (back ? 0.2 : 0.9), Math.PI * (back ? 1.1 : 2.0));
        ctx.stroke();
        const ea = Math.PI * (back ? 1.1 : 2.0);
        chev(cx + s * 0.55 + Math.cos(ea) * s * 0.5, cy - s * 0.15 + Math.sin(ea) * s * 0.5, Math.cos(ea + 1.2), Math.sin(ea + 1.2), 8);
        break;
      }
      case "wallSlide":
      case "overheadRaise":
      case "ytwl":
        chev(cx - s * 0.85, cy - s * 0.3, 0, -dir, 10);
        chev(cx + s * 0.85, cy - s * 0.3, 0, -dir, 10);
        break;
    }
    ctx.restore();
  }

  private phaseText(ex: Exercise): { main: string; sub: string } {
    if (ex.static) {
      if (this.phase === "move") return { main: L("到位准备", "GET IN POSITION"), sub: exBreathMove(ex) };
      if (this.phase === "hold") {
        const remain = Math.max(0, (this.phaseDuration() - this.phaseT)).toFixed(0);
        return { main: L(`保持发力 ${remain}s`, `HOLD ${remain}s`), sub: L("稳住，不要憋气", "Hold steady, keep breathing") };
      }
      return { main: L("放松休息", "REST"), sub: exBreathReturn(ex) };
    }
    if (this.phase === "move") return { main: L("呼气 · 做动作", "EXHALE · MOVE"), sub: exBreathMove(ex) };
    if (this.phase === "hold") return { main: L("停留保持", "HOLD"), sub: L("末端停留 1~2 秒，感受牵拉", "Hold 1–2 s at the end range") };
    return { main: L("吸气 · 回正", "INHALE · RETURN"), sub: exBreathReturn(ex) };
  }

  /** 期望信号曲线：move 段 0→1，hold 段 1，return 段 1→0（用于呼吸环动画） */
  private expectedSignal(): number {
    const dur = this.phaseDuration();
    const f = Math.min(1, this.phaseT / Math.max(dur, 0.01));
    if (this.phase === "move") return f;
    if (this.phase === "hold") return 1;
    return 1 - f;
  }

  private drawRhythmBar(ctx: CanvasRenderingContext2D, vw: number, vh: number, ex: Exercise): void {
    const bw = Math.min(vw * 0.6, 640), bh = 26;
    const bx = vw / 2 - bw / 2, by = vh - 78;
    const segs = ex.static
      ? [["move", ex.phaseSec.move, PALETTE.blue, L("到位", "SET")], ["hold", ex.holdSec ?? 4, PALETTE.gold, L("保持", "HOLD")], ["rest", ex.phaseSec.return, PALETTE.jade, L("休息", "REST")]] as const
      : [["move", ex.phaseSec.move, PALETTE.gold, L("呼气·做", "MOVE")], ["hold", ex.phaseSec.hold, PALETTE.jade, L("停留", "HOLD")], ["return", ex.phaseSec.return, PALETTE.blue, L("吸气·回", "RETURN")]] as const;
    const total = segs.reduce((a, s) => a + s[1], 0);
    let x = bx;
    rr(ctx, bx - 4, by - 4, bw + 8, bh + 8, 9);
    ctx.fillStyle = "rgba(13,10,22,0.7)"; ctx.fill();
    let cursorX = bx;
    for (const [kind, dur, color, label] of segs) {
      const w = (dur / total) * bw;
      ctx.fillStyle = this.phase === kind ? color : "rgba(255,255,255,0.08)";
      ctx.globalAlpha = this.phase === kind ? 0.85 : 1;
      ctx.fillRect(x, by, w - 2, bh);
      ctx.globalAlpha = 1;
      this.text(ctx, label, x + w / 2, by + bh / 2, 12, this.phase === kind ? "#0a211d" : PALETTE.textFaint, "center", 600);
      if (this.phase === kind) cursorX = x + (Math.min(1, this.phaseT / dur)) * w;
      x += w;
    }
    // 游标
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(cursorX, by - 10);
    ctx.lineTo(cursorX - 6, by - 2);
    ctx.lineTo(cursorX + 6, by - 2);
    ctx.closePath();
    ctx.fill();
  }

  private drawGauge(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    rr(ctx, x, y, w, h, 6);
    ctx.fillStyle = "rgba(13,10,22,0.7)"; ctx.fill();
    // 目标区
    const zoneY = y + h * (1 - 0.85);
    ctx.fillStyle = "rgba(255,209,102,0.3)";
    ctx.fillRect(x, zoneY - h * 0.08, w, h * 0.16);
    // 实际信号
    const sy = y + h * (1 - this.signalAbs);
    ctx.fillStyle = this.signalAbs >= 0.55 ? PALETTE.jade : PALETTE.blue;
    ctx.beginPath(); ctx.arc(x + w / 2, sy, w * 0.9, 0, Math.PI * 2); ctx.fill();
  }

  private cameraRect(vw: number, vh: number): { x: number; y: number; w: number; h: number } {
    const w = Math.min(vw * 0.44, 580);
    const h = w * 0.75;
    return { x: 36, y: vh * 0.15, w, h };
  }

  private drawCameraPanel(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const r = this.cameraRect(vw, vh);
    rr(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.save();
    ctx.clip();
    const video = this.pose?.getVideo() ?? null;
    if (this.mode === "camera" && video && video.videoWidth > 0) {
      // 镜像绘制
      ctx.save();
      ctx.translate(r.x + r.w, r.y);
      ctx.scale(-1, 1);
      // 覆盖式裁切
      const va = video.videoWidth / video.videoHeight;
      const pa = r.w / r.h;
      let sw = video.videoWidth, sh = video.videoHeight, sx = 0, sy = 0;
      if (va > pa) { sw = sh * pa; sx = (video.videoWidth - sw) / 2; } else { sh = sw / pa; sy = (video.videoHeight - sh) / 2; }
      ctx.globalAlpha = 0.9;
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, r.w, r.h);
      ctx.restore();
      ctx.fillStyle = "rgba(13,10,22,0.18)";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      this.drawSkeleton(ctx, r);
    } else {
      ctx.fillStyle = "rgba(13,10,22,0.85)";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      // 模拟模式：画一个跟随信号呼吸的示意人偶
      this.drawDemoFigure(ctx, r.x + r.w / 2, r.y + r.h * 0.50, r.h * 0.30, this.ex?.tracking ?? "headPitch", this.signalAbs);
      this.text(ctx, this.mode === "sim" ? L("键盘模拟画面", "KEYBOARD SIM") : L("摄像头未开启", "CAMERA OFF"), r.x + r.w / 2, r.y + r.h - 22, 13, PALETTE.textFaint);
    }
    ctx.restore();
    rr(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // HUD 角框 + 扫描线 + 频道标签
    this.hudBrackets(ctx, r.x - 5, r.y - 5, r.w + 10, r.h + 10, "rgba(126,232,199,0.55)", 18, 2);
    const scanY = r.y + ((this.t * 30) % r.h);
    ctx.fillStyle = "rgba(126,232,199,0.05)";
    ctx.fillRect(r.x, scanY, r.w, 12);
    this.text(ctx, "CAM-01 · LIVE", r.x + r.w - 12, r.y + 16, 10.5, "rgba(126,232,199,0.7)", "right", 600);
    // 识别状态灯
    const ok = this.mode === "sim" || this.present;
    ctx.fillStyle = ok ? PALETTE.jade : PALETTE.red;
    ctx.beginPath(); ctx.arc(r.x + 16, r.y + 16, 6, 0, Math.PI * 2); ctx.fill();
    this.text(ctx, ok ? L("追踪中", "TRACKING") : L("未识别", "NO SIGNAL"), r.x + 28, r.y + 16, 12, PALETTE.textDim, "left");
  }

  private drawSkeleton(ctx: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }): void {
    const lm = this.landmarks;
    if (!lm) return;
    const px = (p: Landmark) => ({ x: r.x + (1 - p.x) * r.w, y: r.y + p.y * r.h }); // 镜像
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(126,232,199,0.9)";
    ctx.fillStyle = "rgba(255,209,102,0.95)";
    const line = (a: number, b: number) => {
      if ((lm[a].visibility ?? 1) < 0.3 || (lm[b].visibility ?? 1) < 0.3) return;
      const pa = px(lm[a]), pb = px(lm[b]);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    };
    const dot = (a: number, rad = 4) => {
      if ((lm[a].visibility ?? 1) < 0.3) return;
      const p = px(lm[a]);
      ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill();
    };
    // 头部
    const nose = px(lm[LM.NOSE]);
    const earL = px(lm[LM.L_EAR]), earR = px(lm[LM.R_EAR]);
    const headR = Math.max(14, Math.hypot(earL.x - earR.x, earL.y - earR.y) * 0.75);
    ctx.beginPath(); ctx.arc(nose.x, (earL.y + earR.y) / 2, headR, 0, Math.PI * 2); ctx.stroke();
    // 颈 + 肩 + 手臂
    line(LM.L_EAR, LM.L_SHOULDER); line(LM.R_EAR, LM.R_SHOULDER);
    line(LM.L_SHOULDER, LM.R_SHOULDER);
    line(LM.L_SHOULDER, LM.L_ELBOW); line(LM.L_ELBOW, LM.L_WRIST);
    line(LM.R_SHOULDER, LM.R_ELBOW); line(LM.R_ELBOW, LM.R_WRIST);
    dot(LM.L_WRIST, 6); dot(LM.R_WRIST, 6);
    dot(LM.L_ELBOW); dot(LM.R_ELBOW);
    dot(LM.L_SHOULDER); dot(LM.R_SHOULDER);
    ctx.restore();
  }

  // ---- 教学/示范人形：柔和珠光人偶（暖桃→粉→雾蓝渐变、圆润胶囊肢体、柔光），iconMode 用于菜单小图标 ----
  private drawDemoFigure(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, kind: TrackingKind, signalOverride?: number, iconMode = false, variantId?: string): void {
    const t = this.t;
    // 教学演示按 5 秒呼吸节奏循环（呼气做动作 → 吸气回正）
    const demo = signalOverride ?? (0.5 + 0.5 * Math.sin(t * (Math.PI * 2 / 5) - Math.PI / 2));
    ctx.save();
    ctx.translate(cx, cy);

    const headR = s * 0.30;
    const shoulderW = s * 1.15;
    const neckLen = s * 0.28;
    const shW = shoulderW / 2;
    const nk = s * 0.14;                 // 颈部半宽
    const bust = s * 0.62;               // 半身下缘（胸口/腰际）
    const neckTop = -neckLen - s * 0.06; // 颈顶（没入头部）

    // 侧屈方向：教学自动演示每个呼吸循环换侧；训练面板跟随当前交替侧
    const rollDir = signalOverride === undefined || iconMode
      ? (Math.floor(t / 5) % 2 === 0 ? 1 : -1)
      : (this.ex?.bilateral ? this.dirSign : 1);
    const sideStretch = (variantId ?? this.ex?.id) === "adv-side-stretch";

    let headDX = 0, headDY = 0, headTilt = 0, squash = 1;
    let armSpread = 0.3, armUp = 0, handOnHead = false, handOnShoulder = false, handOnNeck = false;
    switch (kind) {
      case "headPitch": headDY = demo * s * 0.42; break;
      case "headRoll":
        headTilt = demo * 0.55 * rollDir;       // 头向一侧倾
        headDX = demo * s * 0.15 * rollDir;     // 头随侧屈平移（球形头旋转不可见，必须位移）
        headDY = demo * s * 0.10;
        break;
      case "headYaw": squash = 1 - demo * 0.6; break;
      case "chinTuck": headDX = -demo * s * 0.12; headDY = demo * s * 0.06; squash = 1 - demo * 0.14; break;
      case "neckMassageDown": handOnNeck = true; armUp = demo * 0.5; break;
      case "neckMassageCircle": handOnNeck = true; armSpread = 0.3 + demo * 0.55; break;
      case "isometricHold": handOnHead = true; break;
      case "chestExpansion": armSpread = 0.2 + demo * 0.85; armUp = 0.55; break;
      case "shoulderCircle": handOnShoulder = true; armUp = demo; break;
      case "scapSqueeze": armSpread = 0.42 - demo * 0.22; break;
      case "wallSlide": case "overheadRaise": armUp = demo; armSpread = 0.35 + demo * 0.7; break;
      case "ytwl": armUp = demo; armSpread = 0.45 + demo * 0.75; break;
    }

    // 呼吸般的轻微起伏，让人偶有生命感
    if (!iconMode) ctx.translate(0, Math.sin(t * 1.2) * s * 0.012);

    // 柔和珠光材质：暖桃 → 粉 → 雾紫 → 雾蓝
    const bodyGrad = ctx.createLinearGradient(-s * 0.9, -s * 1.3, s * 0.9, s * 1.2);
    bodyGrad.addColorStop(0, "#ffedd6");
    bodyGrad.addColorStop(0.38, "#ffd2ba");
    bodyGrad.addColorStop(0.7, "#d9bcee");
    bodyGrad.addColorStop(1, "#accaf3");

    const glow = s >= 30 ? Math.min(14, s * 0.1) : 0;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = bodyGrad;
    ctx.fillStyle = bodyGrad;
    if (glow) { ctx.shadowColor = "rgba(255,200,165,0.55)"; ctx.shadowBlur = glow; }

    // 流畅的上半身轮廓：颈 → 肩 → 胸腰一体成型（贝塞尔曲线，无拼接胶囊）
    ctx.beginPath();
    ctx.moveTo(-nk, neckTop);
    ctx.bezierCurveTo(-nk * 1.05, -neckLen * 0.42, -shW * 0.6, -s * 0.1, -shW, s * 0.05);
    ctx.bezierCurveTo(-shW * 1.0, s * 0.18, -s * 0.37, s * 0.3, -s * 0.34, bust * 0.96);
    ctx.quadraticCurveTo(0, bust + s * 0.12, s * 0.34, bust * 0.96);
    ctx.bezierCurveTo(s * 0.37, s * 0.3, shW * 1.0, s * 0.18, shW, s * 0.05);
    ctx.bezierCurveTo(shW * 0.6, -s * 0.1, nk * 1.05, -neckLen * 0.42, nk, neckTop);
    ctx.quadraticCurveTo(0, neckTop - s * 0.04, -nk, neckTop);
    ctx.closePath();
    ctx.fill();
    // 胸口柔和高光，增加体积感
    if (glow) {
      const hl = ctx.createRadialGradient(-s * 0.16, s * 0.05, s * 0.02, -s * 0.16, s * 0.05, s * 0.5);
      hl.addColorStop(0, "rgba(255,252,245,0.20)");
      hl.addColorStop(1, "rgba(255,252,245,0)");
      ctx.fillStyle = hl;
      ctx.beginPath(); ctx.ellipse(-s * 0.1, s * 0.22, s * 0.34, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bodyGrad;
    }

    // 头（球体 + 径向高光，无五官）
    ctx.save();
    ctx.translate(headDX, -neckLen - headR * 0.8 + headDY);
    ctx.rotate(headTilt);
    ctx.scale(squash, 1);
    const headGrad = ctx.createRadialGradient(-headR * 0.35, -headR * 0.4, headR * 0.1, 0, 0, headR * 1.15);
    headGrad.addColorStop(0, "#fff4e2");
    headGrad.addColorStop(0.55, "#ffd9be");
    headGrad.addColorStop(1, "#e5b1c6");
    ctx.fillStyle = headGrad;
    ctx.beginPath(); ctx.arc(0, 0, headR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 手臂（双节胶囊 + 圆关节；同一渐变，与躯干无缝融合）
    ctx.lineWidth = s * 0.13;
    const elbowY = s * 0.4 - armUp * s * 0.5;
    const elbowX = shW * (0.5 + armSpread * 0.7);
    const drawArm = (sx0: number, sy0: number, ex1: number, ey1: number, wx1: number, wy1: number) => {
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(ex1, ey1);
      ctx.lineTo(wx1, wy1);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(ex1, ey1, s * 0.065, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(wx1, wy1, s * 0.08, 0, Math.PI * 2); ctx.fill();
    };
    if (sideStretch) {
      // 侧屈拉伸：同侧手经头顶轻扶对侧耳，对侧手臂向地面伸展下沉
      const as = rollDir;
      drawArm(as * shW * 0.82, s * 0.05,
        as * shW * 0.72, -s * 0.30,
        -as * headR * 1.05 + headDX, -neckLen - headR * 1.1 + headDY);
      const ds = -rollDir;
      drawArm(ds * shW * 0.82, s * 0.05,
        ds * shW * 0.95, s * 0.52,
        ds * shW * 1.18, s * 0.88);
    } else {
      for (const side of [-1, 1]) {
        const exX = side * elbowX;
        let wx = side * elbowX * 1.12, wy = elbowY + s * 0.42 - armUp * s * 0.55;
        if (handOnHead) { wx = side * headR * 0.75 + headDX; wy = -neckLen - headR * 0.7 + headDY; }
        if (handOnShoulder) { wx = side * shoulderW * 0.42; wy = -s * 0.03; }
        if (handOnNeck) { wx = side * headR * (0.6 + armSpread * 0.5) + headDX; wy = -neckLen * 0.5 + armUp * s * 0.25 + headDY; }
        drawArm(side * shW * 0.82, s * 0.05, exX, elbowY, wx, wy);
      }
    }
    ctx.shadowBlur = 0;

    // 柔光引导箭头（与人形同风格的暖色渐变 + 圆角），iconMode 不绘制
    if (!iconMode) {
      const pulseA = 0.55 + 0.45 * demo;
      ctx.lineWidth = Math.max(3, s * 0.07);
      ctx.shadowColor = `rgba(255,175,100,${pulseA})`;
      ctx.shadowBlur = 9;
      const headAt = (x: number, y: number, ang: number) => {
        const ah = Math.max(9, s * 0.17);
        ctx.beginPath();
        ctx.moveTo(x - ah * Math.cos(ang - 0.52), y - ah * Math.sin(ang - 0.52));
        ctx.lineTo(x, y);
        ctx.lineTo(x - ah * Math.cos(ang + 0.52), y - ah * Math.sin(ang + 0.52));
        ctx.stroke();
      };
      const arrow = (x1: number, y1: number, x2: number, y2: number) => {
        const g = ctx.createLinearGradient(x1, y1, x2, y2);
        g.addColorStop(0, `rgba(255,224,150,${pulseA * 0.45})`);
        g.addColorStop(1, `rgba(255,150,92,${pulseA})`);
        ctx.strokeStyle = g;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        headAt(x2, y2, Math.atan2(y2 - y1, x2 - x1));
      };
      const arcArrow = (ax: number, ay: number, ar: number, a0: number, a1: number) => {
        ctx.strokeStyle = `rgba(255,180,110,${pulseA * 0.85})`;
        ctx.beginPath(); ctx.arc(ax, ay, ar, a0, a1); ctx.stroke();
        headAt(ax + ar * Math.cos(a1), ay + ar * Math.sin(a1), Math.atan2(Math.cos(a1), -Math.sin(a1)));
      };
      const hy = -neckLen - headR * 0.8 + headDY; // 头中心高度
      switch (kind) {
        case "headPitch": arrow(headR + s * 0.26, hy - s * 0.34, headR + s * 0.26, hy + s * 0.36); break;
        case "headRoll": arrow(rollDir * (headR + s * 0.16), hy - s * 0.26, rollDir * (headR + s * 0.5), hy + s * 0.3); break;
        case "headYaw": arrow(headR + s * 0.18, hy + s * 0.08, headR + s * 0.58, hy + s * 0.08); break;
        case "chinTuck": arrow(headR + s * 0.52, hy, headR + s * 0.12, hy); break;
        case "neckMassageDown":
          arrow(-headR - s * 0.14, -neckLen - s * 0.14, -shoulderW * 0.54, s * 0.12);
          arrow(headR + s * 0.14, -neckLen - s * 0.14, shoulderW * 0.54, s * 0.12);
          break;
        case "neckMassageCircle":
          arcArrow(-shoulderW * 0.32, -neckLen * 0.55, s * 0.24, Math.PI * 0.8, Math.PI * 2.0);
          arcArrow(shoulderW * 0.32, -neckLen * 0.55, s * 0.24, Math.PI * 0.8, Math.PI * 2.0);
          break;
        case "isometricHold":
          arrow(-headR - s * 0.54, hy, -headR - s * 0.14, hy);
          arrow(headR + s * 0.54, hy, headR + s * 0.14, hy);
          break;
        case "chestExpansion":
          arrow(-elbowX * 0.55, elbowY, -elbowX - s * 0.32, elbowY - s * 0.05);
          arrow(elbowX * 0.55, elbowY, elbowX + s * 0.32, elbowY - s * 0.05);
          break;
        case "shoulderCircle":
          arcArrow(shoulderW * 0.52, -s * 0.05, s * 0.3, Math.PI * 0.85, Math.PI * 2.15);
          break;
        case "scapSqueeze":
          arrow(-shoulderW * 0.9, -s * 0.06, -shoulderW * 0.52, -s * 0.06);
          arrow(shoulderW * 0.9, -s * 0.06, shoulderW * 0.52, -s * 0.06);
          break;
        case "wallSlide": case "overheadRaise":
          arrow(-shoulderW * 0.72, s * 0.38, -shoulderW * 0.72, -s * 0.52);
          arrow(shoulderW * 0.72, s * 0.38, shoulderW * 0.72, -s * 0.52);
          break;
        case "ytwl": {
          arrow(-shoulderW * 0.72, s * 0.3, -shoulderW * 0.72, -s * 0.42);
          arrow(shoulderW * 0.72, s * 0.3, shoulderW * 0.72, -s * 0.42);
          const letter = "YTWL"[Math.floor(t / 1.25) % 4];
          ctx.font = `700 ${Math.round(s * 0.42)}px "Microsoft YaHei", sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = `rgba(255,190,120,${pulseA})`;
          ctx.fillText(letter, 0, hy - headR - s * 0.24);
          break;
        }
      }
    }
    ctx.restore();
  }

  // ---- 暂停 ----
  private renderPaused(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    ctx.fillStyle = "rgba(13,10,22,0.72)";
    ctx.fillRect(0, 0, vw, vh);
    const cx = vw / 2;
    this.text(ctx, L("已暂停", "Paused"), cx, vh * 0.3, 44, PALETTE.text, "center", 700);
    this.text(ctx, L("休息一下，喝口水，放松颈肩", "Take a break, have some water, relax your neck and shoulders"), cx, vh * 0.38, 16, PALETTE.textDim);
    const bw = 240, bh = 52;
    this.ui.add({ id: "resume", x: cx - bw - 16, y: vh * 0.5, w: bw, h: bh, label: L("继续训练", "Resume"), sub: "Esc / " + L("回车", "Enter"), onClick: () => this.resumeGame() });
    this.ui.add({ id: "quit", x: cx + 16, y: vh * 0.5, w: bw, h: bh, label: L("返回菜单", "Menu"), sub: "Q", danger: true, onClick: () => this.quitToMenu() });
    this.ui.add({ id: "pain2", x: cx - bw / 2, y: vh * 0.62, w: bw, h: bh, label: L("我不舒服", "I feel unwell"), sub: L("X · 退出并查看就医建议", "X · exit and see advice"), danger: true, onClick: () => this.painExit() });
  }

  // ---- 本节结算 ----
  private renderExDone(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const ex = this.ex!;
    const cx = vw / 2;
    this.text(ctx, `${exShort(ex)} · ${L("完成！", "Done!")}`, cx, vh * 0.14, 38, PALETTE.jade, "center", 700);
    // 评级统计
    const counts: Record<Grade, number> = { perfect: 0, great: 0, good: 0, miss: 0 };
    for (const s of this.stats) counts[s.grade]++;
    const labels: Grade[] = ["perfect", "great", "good", "miss"];
    labels.forEach((gname, i) => {
      const y = vh * 0.26 + i * 44;
      this.text(ctx, gradeLabel(gname), cx - 140, y, 18, GRADE_COLOR[gname], "right", 600);
      this.text(ctx, L(`${counts[gname]} 次`, `×${counts[gname]}`), cx + 40, y, 18, PALETTE.text, "left");
      // 小圆点
      ctx.fillStyle = GRADE_COLOR[gname];
      ctx.beginPath(); ctx.arc(cx - 110, y, 6, 0, Math.PI * 2); ctx.fill();
    });
    this.text(ctx, L(`本节获得 ♥ ${this.hpEarned} 健康值 · 最高连击 ${this.sessionComboMax}`, `+♥ ${this.hpEarned} HP · best combo ${this.sessionComboMax}`), cx, vh * 0.48, 18, PALETTE.gold);
    this.text(ctx, L("动作不达标不扣分 —— 只要动起来就是进步", "No penalty for imperfect reps — every move is progress"), cx, vh * 0.54, 14, PALETTE.textDim);

    const bw = 240, bh = 54;
    const last = !this.isRoutine || this.exIndex + 1 >= this.queue.length;
    if (this.isRoutine) {
      this.ui.add({
        id: "next", x: cx - bw - 16, y: vh * 0.64, w: bw, h: bh,
        label: last ? L("查看今日总结", "Today's Summary") : L(`下一节：${exShort(this.queue[this.exIndex + 1])}`, `Next: ${exShort(this.queue[this.exIndex + 1])}`), sub: L("回车继续", "Enter"),
        onClick: () => this.nextExercise(),
      });
      this.ui.add({ id: "menu", x: cx + 16, y: vh * 0.64, w: bw, h: bh, label: L("返回菜单", "Menu"), danger: true, onClick: () => this.quitToMenu() });
    } else {
      this.ui.add({ id: "retry", x: cx - bw - 16, y: vh * 0.64, w: bw, h: bh, label: L("再练一次", "Retry"), onClick: () => { this.openIntro(); } });
      this.ui.add({ id: "menu", x: cx + 16, y: vh * 0.64, w: bw, h: bh, label: L("返回菜单", "Menu"), sub: L("回车", "Enter"), onClick: () => this.quitToMenu() });
    }
    // 流程进度
    if (this.isRoutine) {
      const total = this.queue.length;
      for (let i = 0; i < total; i++) {
        const x = cx + (i - (total - 1) / 2) * 26;
        ctx.beginPath(); ctx.arc(x, vh * 0.78, 6, 0, Math.PI * 2);
        ctx.fillStyle = i <= this.exIndex ? PALETTE.jade : "rgba(255,255,255,0.2)";
        ctx.fill();
      }
    }
  }

  // ---- 每日功课总结 ----
  private renderRoutineDone(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const cx = vw / 2;
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 2);
    this.text(ctx, "🎉", cx, vh * 0.2, 60);
    this.text(ctx, L("今日功课完成！", "Daily Routine Complete!"), cx, vh * 0.3, 44, PALETTE.jade, "center", 700);
    this.text(ctx, L(`连续打卡 ${this.profile.streak} 天`, `${this.profile.streak}-day streak`), cx, vh * 0.38, 20, PALETTE.gold);
    this.text(ctx, L(`当前颈椎健康值 ♥ ${this.profile.hp}`, `Neck HP ♥ ${this.profile.hp}`), cx, vh * 0.45, 22, PALETTE.text, "center", 600);
    this.text(ctx, L("整套颈椎操让颈肩得到了完整放松 —— 明天也记得来打卡", "A full set of neck exercises, done — see you again tomorrow"), cx, vh * 0.52, 15, PALETTE.textDim);
    if (this.newUnlocks.length) {
      this.text(ctx, L(`新解锁：${this.newUnlocks.map(id => { const f = EXERCISES.find(e => e.id === id); return f ? exShort(f) : undefined; }).filter(Boolean).join("、")}`, `Unlocked: ${this.newUnlocks.map(id => { const f = EXERCISES.find(e => e.id === id); return f ? exShort(f) : undefined; }).filter(Boolean).join(", ")}`), cx, vh * 0.58, 15, `rgba(255,209,102,${0.6 + pulse * 0.4})`);
    }
    const bw = 260, bh = 54;
    this.ui.add({ id: "back", x: cx - bw / 2, y: vh * 0.68, w: bw, h: bh, label: L("返回菜单", "Back to Menu"), sub: L("回车", "Enter"), onClick: () => this.goto("menu") });
  }

  // ---- 疼痛退出 ----
  private renderPainExit(ctx: CanvasRenderingContext2D, vw: number, vh: number): void {
    const cx = vw / 2;
    this.text(ctx, L("已为您停止训练", "Training Stopped"), cx, vh * 0.18, 38, PALETTE.red, "center", 700);
    this.text(ctx, safetyNow().redLine, cx, vh * 0.27, getLang() === "en" ? 14 : 17, PALETTE.text);
    const pw = 560;
    rr(ctx, cx - pw / 2, vh * 0.34, pw, 150, 14);
    ctx.fillStyle = "rgba(255,107,107,0.08)"; ctx.fill();
    ctx.strokeStyle = "rgba(255,107,107,0.35)"; ctx.lineWidth = 1; ctx.stroke();
    const lines = getLang() === "en" ? [
      "If symptoms persist after rest, please visit a licensed hospital",
      "(orthopedics / rehabilitation / spine surgery).",
      "If you notice warning signs such as numb hands, dizziness,",
      "or unsteady walking, do not continue on your own — see a doctor first.",
    ] : [
      "如果休息后症状不缓解，请及时前往正规医院就诊",
      "（骨科 / 康复科 / 脊柱外科）。",
      "出现手麻、头晕、走路不稳等警示症状时，",
      "不建议自行继续锻炼，请先咨询医生。",
    ];
    lines.forEach((l, i) => this.text(ctx, l, cx, vh * 0.385 + i * 30, getLang() === "en" ? 13.5 : 16, PALETTE.textDim));
    this.text(ctx, safetyNow().disclaimer, cx, vh * 0.62, getLang() === "en" ? 10.5 : 13, PALETTE.textFaint);
    const bw = 260, bh = 54;
    this.ui.add({ id: "home", x: cx - bw / 2, y: vh * 0.72, w: bw, h: bh, label: L("我知道了", "Got It"), sub: L("回车返回首页", "Enter to go home"), onClick: () => this.quitToTitle() });
  }

  dispose(): void {
    this.isDisposed = true;
    this.loop.stop();
    this.pose?.dispose();
    this.audio.dispose();
    for (const f of this.disposeFns) f();
    delete window.__gameProbe;
    window.__GAME_READY__ = false;
  }
}
