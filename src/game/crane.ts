/**
 * crane.ts — 「灵鹤境」沉浸模式：四时场景、水墨灵鹤、灵事活动定义。
 * 医学判定完全复用 tracking.ts 的信号体系，表现层替换为鹤的意象（无评分、无失败）。
 */

import type { Exercise, TrackingKind } from "./exercises";
import { rr } from "./ui";

// ============ 四时场景 ============

export type SceneKey = "dawn" | "day" | "dusk" | "night";

export interface CraneScene {
  key: SceneKey;
  name: string;
  nameEn: string;
  skyTop: string;
  skyBot: string;
  ridge: string;      // 远山
  ridge2: string;     // 近山
  water: string;
  glow: string;       // 日/月光
  mistAlpha: number;
  night: boolean;
}

export function getSceneByTime(d = new Date()): CraneScene {
  const h = d.getHours();
  if (h >= 6 && h < 11) return {
    key: "dawn", name: "云泽 · 晨", nameEn: "Cloudmere · Dawn",
    skyTop: "#3b2456", skyBot: "#241a38", ridge: "rgba(24,14,40,0.72)", ridge2: "rgba(16,10,30,0.85)",
    water: "#1c1430", glow: "#f2c9d8", mistAlpha: 0.5, night: false,
  };
  if (h >= 11 && h < 17) return {
    key: "day", name: "松崖", nameEn: "Pine Cliff",
    skyTop: "#123c34", skyBot: "#0c2426", ridge: "rgba(8,26,24,0.72)", ridge2: "rgba(5,18,18,0.85)",
    water: "#0d2224", glow: "#d8f2e2", mistAlpha: 0.32, night: false,
  };
  if (h >= 17 && h < 21) return {
    key: "dusk", name: "镜湖 · 暮", nameEn: "Mirror Lake · Dusk",
    skyTop: "#45204f", skyBot: "#221231", ridge: "rgba(30,14,38,0.72)", ridge2: "rgba(20,9,28,0.85)",
    water: "#221331", glow: "#f6b98a", mistAlpha: 0.36, night: false,
  };
  return {
    key: "night", name: "月溪 · 夜", nameEn: "Moonbrook · Night",
    skyTop: "#141a2e", skyBot: "#0a0d18", ridge: "rgba(9,12,24,0.8)", ridge2: "rgba(6,8,18,0.9)",
    water: "#0b1020", glow: "#e8ecda", mistAlpha: 0.22, night: true,
  };
}

// ============ 灵事活动（8 项）============

export type FeatherColor = "青" | "白" | "黛" | "金";

export interface CraneActivity {
  id: string;
  name: string;
  line: string;           // 双轨话术（引导）
  doing: string;          // 进行中的话术
  feather: FeatherColor;
  recommended: SceneKey[]; // 推荐时段
  exercise: Exercise;      // 复用判定机
  en?: { name: string; line: string; doing: string };
}

function cx(partial: Partial<Exercise> & Pick<Exercise, "id" | "name" | "shortName" | "tracking" | "targetReps">): Exercise {
  return {
    order: 99, section: "main",
    phaseSec: { move: 4, hold: 2, return: 4 },
    breathMove: "", breathReturn: "",
    steps: [], keyPoints: [], errorHints: [],
    ...partial,
  } as Exercise;
}

export const CRANE_ACTIVITIES: CraneActivity[] = [
  {
    id: "crane-preen", name: "梳羽", feather: "青", recommended: ["dawn"],
    line: "天亮了，先把颈后的羽毛梳顺——从耳后，慢慢推向肩尖。",
    doing: "双手沿颈侧，缓缓向下梳……",
    exercise: cx({ id: "crane-preen", name: "梳羽", shortName: "梳羽", tracking: "neckMassageDown", targetReps: 5, phaseSec: { move: 4, hold: 1, return: 3 } }),
  },
  {
    id: "crane-dew", name: "点头饮露", feather: "青", recommended: ["dawn"],
    line: "下巴轻轻收回来，去够那颗最近的露珠——够到了，真好。",
    doing: "慢慢低头，去啜那颗露珠……",
    exercise: cx({ id: "crane-dew", name: "点头饮露", shortName: "饮露", tracking: "headPitch", targetReps: 5, phaseSec: { move: 4, hold: 2, return: 4 } }),
  },
  {
    id: "crane-moon", name: "引颈观月", feather: "黛", recommended: ["dusk", "night"],
    line: "月亮走到那边了，慢慢侧过颈去看它，让这一侧的羽毛被月光晒一晒。",
    doing: "侧过颈，追随月光……",
    exercise: cx({ id: "crane-moon", name: "引颈观月", shortName: "观月", tracking: "headRoll", targetReps: 5, bilateral: true, phaseSec: { move: 4, hold: 2, return: 4 } }),
  },
  {
    id: "crane-lantern", name: "回眸照影", feather: "黛", recommended: ["dusk"],
    line: "身后有铃声，慢慢回头看一眼——灯笼亮了，再慢慢回来。",
    doing: "慢慢回眸，点亮身后的灯笼……",
    exercise: cx({ id: "crane-lantern", name: "回眸照影", shortName: "回眸", tracking: "headYaw", targetReps: 5, bilateral: true, phaseSec: { move: 4, hold: 2, return: 4 } }),
  },
  {
    id: "crane-pine", name: "砥项听松", feather: "白", recommended: ["day"],
    line: "松枝落下来了，用颈项轻轻抵住它——不动，就是最稳的力量。",
    doing: "以颈相砥，静立如松……",
    exercise: cx({ id: "crane-pine", name: "砥项听松", shortName: "听松", tracking: "isometricHold", targetReps: 5, static: true, holdSec: 4, phaseSec: { move: 1, hold: 4, return: 3 } }),
  },
  {
    id: "crane-wing", name: "晾翅", feather: "白", recommended: ["day"],
    line: "把翅膀晾开——两个肩胛骨轻轻靠拢，像夹住一片竹叶。",
    doing: "双翼缓缓展开，晒一晒阳光……",
    exercise: cx({ id: "crane-wing", name: "晾翅", shortName: "晾翅", tracking: "chestExpansion", targetReps: 8, phaseSec: { move: 3, hold: 2, return: 3 } }),
  },
  {
    id: "crane-cloud", name: "穿云", feather: "白", recommended: ["dawn", "day"],
    line: "翅膀画一个大大的圆，把云推开——前面一圈，后面一圈。",
    doing: "以肘带肩，画一个大大的圆……",
    exercise: cx({ id: "crane-cloud", name: "穿云", shortName: "穿云", tracking: "shoulderCircle", targetReps: 6, phaseSec: { move: 5, hold: 0.5, return: 2 } }),
  },
  {
    id: "crane-breath", name: "归巢吐纳", feather: "金", recommended: ["dusk", "night"],
    line: "归巢了。吸——山间清气；呼——一身疲惫。",
    doing: "跟着云雾的起伏，深深呼吸……",
    exercise: cx({ id: "crane-breath", name: "归巢吐纳", shortName: "吐纳", tracking: "chinTuck", targetReps: 5, static: true, holdSec: 4, phaseSec: { move: 0.5, hold: 4, return: 6 }, auto: true }),
  },
];

// ============ 水墨场景渲染 ============

export class CraneSceneRenderer {
  private mist: Array<{ x: number; y: number; r: number; vx: number; a: number }> = [];
  private stars: Array<{ x: number; y: number; r: number; p: number }> = [];

  constructor() {
    for (let i = 0; i < 26; i++) {
      this.mist.push({ x: Math.random(), y: 0.35 + Math.random() * 0.55, r: 40 + Math.random() * 120, vx: 0.004 + Math.random() * 0.01, a: 0.05 + Math.random() * 0.08 });
    }
    for (let i = 0; i < 60; i++) {
      this.stars.push({ x: Math.random(), y: Math.random() * 0.5, r: 0.6 + Math.random() * 1.4, p: Math.random() * Math.PI * 2 });
    }
  }

  draw(ctx: CanvasRenderingContext2D, vw: number, vh: number, scene: CraneScene, t: number, glowX = 0.78, glowY = 0.18): void {
    // 天空
    const g = ctx.createLinearGradient(0, 0, 0, vh * 0.72);
    g.addColorStop(0, scene.skyTop);
    g.addColorStop(1, scene.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);

    // 日 / 月
    const glowXPx = glowX * vw, glowYPx = glowY * vh, glowR = scene.night ? 34 : 44;
    const rg = ctx.createRadialGradient(glowXPx, glowYPx, 4, glowXPx, glowYPx, glowR * 3.2);
    rg.addColorStop(0, scene.glow);
    rg.addColorStop(0.25, scene.glow + "cc");
    rg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(glowXPx, glowYPx, glowR * 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = scene.glow;
    ctx.beginPath(); ctx.arc(glowXPx, glowYPx, glowR, 0, Math.PI * 2); ctx.fill();

    // 夜空星子
    if (scene.night) {
      for (const s of this.stars) {
        ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 0.8 + s.p);
        ctx.fillStyle = "#dfe8e2";
        ctx.beginPath(); ctx.arc(s.x * vw, s.y * vh, s.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 远近视山脉（水墨层叠）
    this.ridge(ctx, vw, vh, vh * 0.52, 0.10, scene.ridge, t * 0.03);
    this.ridge(ctx, vw, vh, vh * 0.62, 0.14, scene.ridge2, t * 0.05 + 40);

    // 水面
    const wg = ctx.createLinearGradient(0, vh * 0.68, 0, vh);
    wg.addColorStop(0, scene.water);
    wg.addColorStop(1, scene.skyBot);
    ctx.fillStyle = wg;
    ctx.fillRect(0, vh * 0.68, vw, vh * 0.32);
    // 水纹
    ctx.strokeStyle = scene.night ? "rgba(220,232,224,0.10)" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      const wy = vh * (0.72 + i * 0.04);
      ctx.beginPath();
      for (let x = 0; x <= vw; x += 24) {
        const yy = wy + Math.sin(x / 70 + t * 0.7 + i) * 3;
        x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    // 月光倒影
    if (scene.night) {
      const lg = ctx.createLinearGradient(0, vh * 0.68, 0, vh);
      lg.addColorStop(0, "rgba(232,236,218,0.35)");
      lg.addColorStop(1, "rgba(232,236,218,0)");
      ctx.fillStyle = lg;
      ctx.fillRect(glowXPx - 14, vh * 0.68, 28, vh * 0.3);
    }

    // 云雾粒子
    for (const m of this.mist) {
      m.x += m.vx * 0.016 * 10;
      if (m.x > 1.3) m.x = -0.3;
      ctx.globalAlpha = m.a * scene.mistAlpha * 2;
      const mg = ctx.createRadialGradient(m.x * vw, m.y * vh, 2, m.x * vw, m.y * vh, m.r);
      mg.addColorStop(0, scene.night ? "rgba(200,214,208,0.5)" : "rgba(255,255,255,0.8)");
      mg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(m.x * vw, m.y * vh, m.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private ridge(ctx: CanvasRenderingContext2D, vw: number, vh: number, baseY: number, amp: number, color: string, phase: number): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, vh);
    for (let x = 0; x <= vw; x += 8) {
      const f = x / vw;
      const y = baseY
        - Math.sin(f * Math.PI * 2.2 + phase) * vh * amp * 0.6
        - Math.sin(f * Math.PI * 5.1 + phase * 1.7) * vh * amp * 0.35
        - Math.sin(f * Math.PI * 0.9 + phase * 0.6) * vh * amp * 0.8;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(vw, vh);
    ctx.closePath();
    ctx.fill();
  }
}

// ============ 灵鹤姿态与渲染 ============

export interface CranePose {
  bend: number;   // 0..1 低头/前屈程度
  tilt: number;   // -1..1 侧屈
  turn: number;   // -1..1 转头
  wings: number;  // 0..1 展翼
  tuck: number;   // 0..1 收颈
}

/** 灵鹤（侧立，面向右）：卡通水墨风 —— 丹顶、黑颈、扇形黑飞羽、弧形指状翼羽、鳞状覆羽、关节腿、眨眼 */
export function drawCrane(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, s: number,
  pose: CranePose,
  scene: CraneScene,
  t: number,
  reflection = true,
): void {
  const idle = Math.sin(t * 1.2) * 0.02;
  const sway = Math.sin(t * 0.9) * s * 0.006;
  const blink = (t % 4.6) < 0.14 ? 0.15 : 1; // 周期性眨眼

  const ink = scene.night ? "rgba(14,10,24,0.92)" : "rgba(26,18,38,0.9)";
  const feather = scene.night ? "#e9e5d8" : "#faf7ec";
  const featherDim = scene.night ? "#d5d0c2" : "#e9e4d4";
  const featherDark = scene.night ? "#221a2e" : "#241b30";  // 黑颈 / 黑飞羽
  const featherDark2 = scene.night ? "#2e2440" : "#332847"; // 飞羽层次色
  const crownC = scene.night ? "#a2493f" : "#d4503f";       // 丹顶
  const beakUp = scene.night ? "#3a352a" : "#46402e";       // 上喙（深）
  const beakLo = scene.night ? "#57503c" : "#6b6248";       // 下喙（浅）

  const cubic = (ax: number, ay: number, bx: number, by: number, cx2: number, cy2: number, dx: number, dy: number, u: number) => {
    const v = 1 - u;
    return {
      x: v * v * v * ax + 3 * v * v * u * bx + 3 * v * u * u * cx2 + u * u * u * dx,
      y: v * v * v * ay + 3 * v * v * u * by + 3 * v * u * u * cy2 + u * u * u * dy,
    };
  };

  /** 展开的翅膀：局部镜像坐标系绘制（翼展恒向 +x），饱满翼膜 + 大覆羽盖羽片根部 + 宽叶状飞羽层叠（外侧黑尖） */
  const drawSpreadWing = (dir: 1 | -1, alphaMul: number): void => {
    const w = pose.wings;
    const flap = Math.sin(t * 2.1) * 0.05 * w; // 展翼时的轻微扇动
    const lift = Math.min(1.1, w + flap);
    ctx.save();
    ctx.globalAlpha *= alphaMul;
    ctx.scale(dir, 1); // 镜像：以下坐标恒为"向右展开"的近翼
    const sx = s * 0.06, sy = -s * 0.06;                                    // 翅根（肩）
    const elbX = s * (0.15 + lift * 0.07), elbY = -s * (0.15 + lift * 0.11); // 腕关节（前缘拐点）
    const tipX = s * (0.26 + lift * 0.27), tipY = -s * (0.36 + lift * 0.37); // 翼尖
    const bkX = s * 0.10, bkY = s * 0.09;                                   // 后缘内点（贴近身体）

    // ---- 飞羽（先画，垫在覆羽下）：宽叶状羽片自后缘扇形层叠，由内向外交叠 ----
    const edgeAng = Math.atan2(tipY - elbY, tipX - elbX); // 翼展主轴方向
    const NF = 7;
    for (let i = NF - 1; i >= 0; i--) {
      const f = i / (NF - 1);
      // 羽根：从翼尖附近沿后缘向内侧排列
      const bx = tipX + (bkX - tipX) * (0.10 + f * 0.62);
      const by = tipY + (bkY - tipY) * (0.10 + f * 0.62) - s * 0.01;
      const ang = edgeAng + f * 0.78 - 0.05;              // 外侧贴近主轴，内侧向后下方展开
      const len = s * (0.26 + lift * 0.22) * (1.04 - f * 0.26);
      const hw = s * 0.050 * (1 - f * 0.18);              // 叶片半宽（宽叶，非细条）
      const curve = s * 0.05 * (1 - f * 0.35);            // 羽片微弯
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const px = -Math.sin(ang), py = Math.cos(ang);
      const mx = bx + ux * len * 0.55 + px * curve, my = by + uy * len * 0.55 + py * curve;
      const tX = bx + ux * len + px * curve * 1.3, tY = by + uy * len + py * curve * 1.3;
      // 白色羽片（尖叶形）
      ctx.fillStyle = f >= 0.72 ? featherDim : feather;
      ctx.strokeStyle = ink;
      ctx.lineWidth = s * 0.010;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(bx + px * hw, by + py * hw);
      ctx.quadraticCurveTo(mx + px * hw * 0.75, my + py * hw * 0.75, tX, tY);
      ctx.quadraticCurveTo(mx - px * hw * 0.75, my - py * hw * 0.75, bx - px * hw, by - py * hw);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 羽轴细纹
      ctx.strokeStyle = "rgba(60,50,70,0.25)";
      ctx.lineWidth = s * 0.006;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(mx, my, tX - ux * s * 0.02, tY - uy * s * 0.02);
      ctx.stroke();
      // 黑色羽尖（外侧 4 枚，丹顶鹤标志）
      if (f <= 0.5) {
        const k = 1 - f / 0.5; // 越靠外越黑越长
        const sxk = 0.60 - k * 0.08;
        const b0x = bx + ux * len * sxk + px * curve * sxk * 1.1, b0y = by + uy * len * sxk + py * curve * sxk * 1.1;
        ctx.fillStyle = f <= 0.17 ? featherDark : featherDark2;
        ctx.beginPath();
        ctx.moveTo(b0x + px * hw * 0.75, b0y + py * hw * 0.75);
        ctx.quadraticCurveTo(mx + px * hw * 0.55, my + py * hw * 0.55, tX, tY);
        ctx.quadraticCurveTo(mx - px * hw * 0.55, my - py * hw * 0.55, b0x - px * hw * 0.75, b0y - py * hw * 0.75);
        ctx.closePath();
        ctx.fill();
      }
    }

    // ---- 翼膜（覆羽面）：盖住飞羽根部，前缘肩→腕→尖圆润，后缘大弧收回 ----
    const memG = ctx.createLinearGradient(sx, sy, tipX, tipY);
    memG.addColorStop(0, feather);
    memG.addColorStop(1, featherDim);
    ctx.fillStyle = memG;
    ctx.strokeStyle = ink;
    ctx.lineWidth = s * 0.016;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(sx, sy + s * 0.11);
    ctx.quadraticCurveTo(sx - s * 0.03, sy - s * 0.04, elbX, elbY);                          // 肩 → 腕
    ctx.quadraticCurveTo(elbX + s * 0.09, elbY - s * 0.11, tipX - s * 0.03, tipY + s * 0.05); // 腕 → 尖前
    ctx.quadraticCurveTo(tipX - s * 0.10, tipY + s * 0.13, elbX + s * 0.02, elbY + s * 0.13); // 尖 → 腕下（覆羽外缘）
    ctx.quadraticCurveTo((elbX + bkX) / 2, (elbY + bkY) / 2 + s * 0.10, bkX, bkY + s * 0.02); // 后缘外弧
    ctx.quadraticCurveTo(bkX - s * 0.02, bkY + s * 0.04, sx, sy + s * 0.11);                  // 后缘内弧
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // ---- 大覆羽：两排叠瓦状圆鳞，盖住羽根衔接处（自腕关节向外排布，避免被颈遮挡） ----
    for (let row = 0; row < 2; row++) {
      const n = 4 - row;
      for (let i = 0; i < n; i++) {
        const g = 0.30 + i * (0.62 / n) + row * 0.08;
        const bx = sx + (elbX + s * 0.02 - sx) * g;
        const by = sy + (elbY + s * 0.11 - sy) * g + s * (0.055 + row * 0.062) * (1 - g * 0.55);
        const rr0 = s * (0.052 - row * 0.006);
        ctx.fillStyle = row === 0 ? feather : featherDim;
        ctx.strokeStyle = "rgba(60,50,70,0.30)";
        ctx.lineWidth = s * 0.008;
        ctx.beginPath();
        ctx.moveTo(bx - rr0, by);
        ctx.quadraticCurveTo(bx, by - rr0 * 0.9, bx + rr0, by);
        ctx.quadraticCurveTo(bx, by + rr0 * 0.5, bx - rr0, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  const render = (alpha: number, flip: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    if (flip) { ctx.translate(0, s * 0.1); ctx.scale(1, -0.55); }
    ctx.globalAlpha = alpha;

    // ---------- 腿（关节后弯 + 关节结 + 三趾） ----------
    ctx.strokeStyle = featherDark;
    ctx.lineCap = "round";
    for (const [lx, shade] of [[-s * 0.07, 0.6], [s * 0.07, 1]] as const) {
      ctx.globalAlpha = alpha * shade;
      ctx.lineWidth = s * 0.020;
      ctx.beginPath();
      ctx.moveTo(lx, s * 0.24);
      ctx.lineTo(lx - s * 0.02, s * 0.42); // 跗跖关节（似"后弯的膝"）
      ctx.lineTo(lx + s * 0.01, s * 0.60);
      ctx.stroke();
      ctx.fillStyle = featherDark;
      ctx.beginPath(); ctx.arc(lx - s * 0.02, s * 0.42, s * 0.020, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = s * 0.013;
      ctx.beginPath();
      ctx.moveTo(lx + s * 0.01, s * 0.60); ctx.lineTo(lx + s * 0.075, s * 0.618);
      ctx.moveTo(lx + s * 0.01, s * 0.60); ctx.lineTo(lx - s * 0.05, s * 0.618);
      ctx.moveTo(lx + s * 0.01, s * 0.60); ctx.lineTo(lx + s * 0.035, s * 0.618);
      ctx.stroke();
    }
    ctx.globalAlpha = alpha;

    // ---------- 身体联动：低头时前身下俯、展翼时胸廓微抬（绕下腹旋转） ----------
    const bodyPitch = pose.bend * 0.10 - pose.wings * 0.05;
    ctx.translate(0, s * 0.26);
    ctx.rotate(bodyPitch);
    ctx.translate(0, -s * 0.26);

    // ---------- 颈-头运动学（大幅度姿态参数驱动） ----------
    const baseX = s * 0.20, baseY = -s * 0.02;
    const neckLen = s * (0.54 - pose.tuck * 0.20);
    const headX = baseX + s * 0.10 + pose.bend * s * 0.34 - pose.tuck * s * 0.10 + pose.tilt * s * 0.13 + pose.turn * s * 0.10 + sway;
    const headY = baseY - neckLen + pose.bend * s * 0.70 + pose.tuck * s * 0.08;
    const c1x = baseX + s * 0.18 + pose.tilt * s * 0.08, c1y = baseY - neckLen * 0.48;
    const c2x = headX - s * 0.12 + pose.tilt * s * 0.10, c2y = headY + neckLen * 0.28;

    // ---------- 远翼（展开时，在身体后方） ----------
    if (pose.wings > 0.03) drawSpreadWing(-1, 0.62);

    // ---------- 身体（泪滴形 + 渐变 + 鳞状覆羽） ----------
    const bodyG = ctx.createLinearGradient(0, -s * 0.15, 0, s * 0.32);
    bodyG.addColorStop(0, feather);
    bodyG.addColorStop(1, featherDim);
    ctx.fillStyle = bodyG;
    ctx.strokeStyle = ink;
    ctx.lineWidth = s * 0.02;
    ctx.beginPath();
    ctx.moveTo(s * 0.30, s * 0.02);
    ctx.bezierCurveTo(s * 0.34, s * 0.16, s * 0.20, s * 0.30 + idle * s * 0.5, s * 0.02, s * 0.30 + idle * s * 0.5);
    ctx.bezierCurveTo(-s * 0.18, s * 0.30, -s * 0.30, s * 0.22, -s * 0.31, s * 0.08);
    ctx.bezierCurveTo(-s * 0.28, -s * 0.06, -s * 0.12, -s * 0.13, s * 0.05, -s * 0.12);
    ctx.bezierCurveTo(s * 0.18, -s * 0.115, s * 0.28, -s * 0.06, s * 0.30, s * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 鳞状体羽（三排小弧）
    ctx.strokeStyle = "rgba(60,50,70,0.16)";
    ctx.lineWidth = s * 0.011;
    for (let row = 0; row < 3; row++) {
      const yy = s * (0.04 + row * 0.07);
      for (let i = 0; i < 4; i++) {
        const xx = s * (0.14 - i * 0.10 - row * 0.02);
        ctx.beginPath();
        ctx.arc(xx, yy, s * 0.038, Math.PI * 0.15, Math.PI * 0.9);
        ctx.stroke();
      }
    }

    // ---------- 折叠翼（未展开时贴于体侧，鳞羽 + 弧形羽缘） ----------
    if (pose.wings <= 0.03) {
      ctx.fillStyle = featherDim;
      ctx.strokeStyle = ink;
      ctx.lineWidth = s * 0.015;
      ctx.beginPath();
      ctx.moveTo(s * 0.16, -s * 0.06);
      ctx.quadraticCurveTo(-s * 0.02, -s * 0.11, -s * 0.20, -s * 0.02);
      ctx.quadraticCurveTo(-s * 0.24, s * 0.10, -s * 0.06, s * 0.17);
      ctx.quadraticCurveTo(s * 0.10, s * 0.12, s * 0.16, -s * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 翼面鳞羽
      ctx.strokeStyle = "rgba(60,50,70,0.22)";
      ctx.lineWidth = s * 0.010;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(s * (0.09 - i * 0.075), s * (0.03 + i * 0.045), s * 0.05, Math.PI * 0.05, Math.PI * 1.0);
        ctx.stroke();
      }
      // 折叠翼后缘叠羽
      ctx.beginPath();
      ctx.moveTo(s * 0.12, -s * 0.045);
      ctx.quadraticCurveTo(-s * 0.04, -s * 0.06, -s * 0.17, s * 0.005);
      ctx.stroke();
    }

    // ---------- 黑色飞羽（标志性"黑尾"，扇形层叠、低头时翘起保持平衡） ----------
    const tailSway = idle * s * 1.6;
    const tailLift = pose.bend * s * 0.16;
    for (let i = 0; i < 4; i++) {
      const f = i / 3;
      const bx = -s * (0.24 + f * 0.05), by = s * (0.06 - f * 0.05);
      const tipX = -s * (0.50 + f * 0.14) + tailSway * (0.4 + f);
      const tipY = s * (0.02 - f * 0.16) - tailLift * (0.5 + f * 0.5);
      ctx.fillStyle = i % 2 ? featherDark : featherDark2;
      ctx.strokeStyle = ink;
      ctx.lineWidth = s * 0.011;
      ctx.beginPath();
      ctx.moveTo(bx + s * 0.06, by + s * 0.05);
      ctx.quadraticCurveTo(bx - s * 0.10, by - s * 0.06, tipX, tipY);
      ctx.quadraticCurveTo(tipX + s * 0.05, tipY + s * 0.045, bx + s * 0.02, by + s * 0.11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 羽轴细纹
      ctx.strokeStyle = "rgba(240,238,250,0.14)";
      ctx.lineWidth = s * 0.006;
      ctx.beginPath();
      ctx.moveTo(bx + s * 0.03, by + s * 0.06);
      ctx.quadraticCurveTo(bx - s * 0.08, by - s * 0.03, tipX + s * 0.03, tipY + s * 0.02);
      ctx.stroke();
    }

    // ---------- 近翼（展开时，在身体前方） ----------
    if (pose.wings > 0.03) drawSpreadWing(1, 1);

    // ---------- 黑颈（渐细 S 曲线 + 一条平滑高光 + 颈后白羽斑） ----------
    const segs = 20;
    ctx.lineCap = "round";
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs;
      const p0 = cubic(baseX, baseY, c1x, c1y, c2x, c2y, headX, headY, u0);
      const p1 = cubic(baseX, baseY, c1x, c1y, c2x, c2y, headX, headY, u1);
      ctx.strokeStyle = featherDark;
      ctx.lineWidth = s * (0.088 - 0.040 * u0);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    // 颈后白羽斑（丹顶鹤特征：白色延至眼后）
    for (let i = Math.floor(segs * 0.7); i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs;
      const p0 = cubic(baseX, baseY, c1x, c1y, c2x, c2y, headX, headY, u0);
      const p1 = cubic(baseX, baseY, c1x, c1y, c2x, c2y, headX, headY, u1);
      const wNow = s * (0.088 - 0.040 * u0);
      ctx.strokeStyle = feather;
      ctx.lineWidth = wNow * 0.42;
      ctx.beginPath();
      ctx.moveTo(p0.x - wNow * 0.26, p0.y);
      ctx.lineTo(p1.x - wNow * 0.26, p1.y);
      ctx.stroke();
    }
    // 顶缘高光（整段平滑描边，避免颗粒感）
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = s * 0.018;
    ctx.beginPath();
    ctx.moveTo(baseX - s * 0.01, baseY - s * 0.012);
    ctx.bezierCurveTo(c1x - s * 0.018, c1y, c2x - s * 0.018, c2y, headX - s * 0.015, headY - s * 0.01);
    ctx.stroke();

    // ---------- 头（白颊 + 黑顶纹 + 丹顶 + 黑颊纹 + 双段长喙 + 眼睑 + 眨眼） ----------
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(pose.tilt * 0.75 + pose.turn * 0.12);
    const turnScale = 1 - Math.abs(pose.turn) * 0.4;
    ctx.scale(turnScale, 1);
    // 白色头部
    ctx.fillStyle = feather;
    ctx.strokeStyle = ink;
    ctx.lineWidth = s * 0.017;
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.088, s * 0.080, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 黑色顶纹（自后颈延至丹顶）
    ctx.fillStyle = featherDark;
    ctx.beginPath();
    ctx.ellipse(-s * 0.038, -s * 0.060, s * 0.052, s * 0.030, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // 丹顶（红色裸皮 + 细羽点）
    ctx.fillStyle = crownC;
    ctx.beginPath();
    ctx.arc(s * 0.005, -s * 0.078, s * 0.030, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(-s * 0.012 + i * s * 0.012, -s * 0.098, s * 0.008, 0, Math.PI * 2);
      ctx.fill();
    }
    // 上喙（深）+ 下喙（浅）+ 喙缝 + 鼻孔
    ctx.fillStyle = beakUp;
    ctx.beginPath();
    ctx.moveTo(s * 0.075, -s * 0.018);
    ctx.quadraticCurveTo(s * 0.16, -s * 0.016, s * 0.225 * turnScale, s * 0.010);
    ctx.quadraticCurveTo(s * 0.15, s * 0.006, s * 0.078, s * 0.004);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = beakLo;
    ctx.beginPath();
    ctx.moveTo(s * 0.078, s * 0.004);
    ctx.quadraticCurveTo(s * 0.15, s * 0.008, s * 0.212 * turnScale, s * 0.012);
    ctx.quadraticCurveTo(s * 0.15, s * 0.026, s * 0.075, s * 0.030);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = s * 0.008;
    ctx.beginPath();
    ctx.moveTo(s * 0.078, s * 0.005);
    ctx.quadraticCurveTo(s * 0.14, s * 0.007, s * 0.210 * turnScale, s * 0.011);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(s * 0.10, -s * 0.004, s * 0.004, 0, Math.PI * 2);
    ctx.fill();
    // 上眼睑弧线
    ctx.strokeStyle = ink;
    ctx.lineWidth = s * 0.008;
    ctx.beginPath();
    ctx.arc(s * 0.028, -s * 0.022, s * 0.021, Math.PI * 1.15, Math.PI * 1.9);
    ctx.stroke();
    // 眼（黑亮 + 高光，周期性眨眼）
    ctx.save();
    ctx.translate(s * 0.028, -s * 0.022);
    ctx.scale(1, blink);
    ctx.fillStyle = "#171120";
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.015, 0, Math.PI * 2);
    ctx.fill();
    if (blink > 0.5) {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(s * 0.005, -s * 0.005, s * 0.005, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // 黑色颊纹（眼后没入黑颈）
    ctx.fillStyle = featherDark;
    ctx.beginPath();
    ctx.moveTo(-s * 0.02, -s * 0.03);
    ctx.quadraticCurveTo(-s * 0.075, -s * 0.01, -s * 0.085, s * 0.05);
    ctx.quadraticCurveTo(-s * 0.05, s * 0.03, -s * 0.028, s * 0.005);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  };

  if (reflection) render(scene.night ? 0.10 : 0.16, true); // 水中倒影
  render(1, false);
}

// ============ 灵羽 ============

export interface FeatherStore {
  青: number; 白: number; 黛: number; 金: number;
}

export function drawFeather(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: FeatherColor, alpha = 1): void {
  const colors: Record<FeatherColor, string> = {
    青: "#8fd8c8", 白: "#f2efe4", 黛: "#7d93a8", 金: "#e8c979",
  };
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(-0.4);
  ctx.fillStyle = colors[color];
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.quadraticCurveTo(s * 0.5, -s * 0.3, s * 0.15, s * 0.9);
  ctx.quadraticCurveTo(0, s * 0.4, -s * 0.15, s * 0.9);
  ctx.quadraticCurveTo(-s * 0.5, -s * 0.3, 0, -s);
  ctx.fill();
  ctx.strokeStyle = "rgba(60,70,66,0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, -s * 0.9); ctx.lineTo(0, s * 0.95); ctx.stroke();
  ctx.restore();
}

/** 竹简式按钮底板（暗色玻璃卡片：半透明 + 细白描边） */
export function drawBambooSlip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, night: boolean, hover: boolean): void {
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = hover ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)";
  ctx.fill();
  if (hover) {
    ctx.shadowColor = "rgba(185,163,255,0.5)";
    ctx.shadowBlur = 14;
  }
  ctx.strokeStyle = hover ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // 两端编绳（简化为细线装饰）
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y); ctx.lineTo(x + w * 0.12, y + h);
  ctx.moveTo(x + w * 0.88, y); ctx.lineTo(x + w * 0.88, y + h);
  ctx.stroke();
}

// ============ 灵事英文话术与取值 ============

import { getLang } from "./i18n";

const CRANE_EN: Record<string, { name: string; line: string; doing: string }> = {
  "crane-preen": {
    name: "Preening",
    line: "Dawn is here. Smooth the feathers behind your neck — from behind the ear, slowly down to the shoulder tip.",
    doing: "Glide both hands down the sides of your neck, slowly…",
  },
  "crane-dew": {
    name: "Sipping Dew",
    line: "Tuck your chin gently and reach for the nearest drop of dew — there, you caught it.",
    doing: "Lower your head slowly, toward the drop of dew…",
  },
  "crane-moon": {
    name: "Moon Gazing",
    line: "The moon has drifted over there. Bend your neck slowly to watch it, and let moonlight dry the feathers on this side.",
    doing: "Bend your neck to the side, following the moonlight…",
  },
  "crane-lantern": {
    name: "Looking Back",
    line: "A bell rings behind you. Turn slowly to look — the lantern lights up — then slowly come back.",
    doing: "Turn back slowly, lighting the lantern behind you…",
  },
  "crane-pine": {
    name: "Still as Pine",
    line: "A pine branch settles onto your neck. Hold it there, gently — stillness is the steadiest strength.",
    doing: "Press gently back, standing still as a pine…",
  },
  "crane-wing": {
    name: "Wing Drying",
    line: "Spread your wings to dry — draw the shoulder blades together, as if holding a bamboo leaf between them.",
    doing: "Open your wings slowly, and let the sunlight in…",
  },
  "crane-cloud": {
    name: "Through Clouds",
    line: "Draw a big circle with your wings and push the clouds apart — one circle forward, one circle back.",
    doing: "Lead with the elbows, drawing one big circle…",
  },
  "crane-breath": {
    name: "Homeward Breath",
    line: "Time to roost. Breathe in — the clear mountain air. Breathe out — the day's weariness.",
    doing: "Follow the rising and falling mist, breathing deeply…",
  },
};

for (const a of CRANE_ACTIVITIES) {
  a.en = CRANE_EN[a.id];
}

export const craneName = (a: CraneActivity): string => (getLang() === "en" && a.en ? a.en.name : a.name);
export const sceneName = (s: CraneScene): string => (getLang() === "en" ? s.nameEn : s.name);
export const craneLine = (a: CraneActivity): string => (getLang() === "en" && a.en ? a.en.line : a.line);
export const craneDoing = (a: CraneActivity): string => (getLang() === "en" && a.en ? a.en.doing : a.doing);

/** 灵羽颜色名（按语言） */
export function featherName(c: FeatherColor): string {
  if (getLang() === "en") return { 青: "Teal", 白: "White", 黛: "Indigo", 金: "Gold" }[c];
  return c;
}
