// 体感信号提取：把 MediaPipe 33 点骨骼转成各动作需要的归一化信号
// 所有信号输出范围约定为 [0, 1]（bilateral 动作为 [-1, 1]，符号表示左右）

export interface Landmark { x: number; y: number; z: number; visibility?: number; }

// MediaPipe Pose 关键点索引
export const LM = {
  NOSE: 0, L_EYE: 2, R_EYE: 5, L_EAR: 7, R_EAR: 8,
  L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14,
  L_WRIST: 15, R_WRIST: 16, L_HIP: 23, R_HIP: 24,
} as const;

export interface NeutralBaseline {
  noseEarDy: number;      // nose.y - midEar.y（低头时增大）
  headRoll: number;       // 耳线相对肩线的角度
  yawRatio: number;       // 鼻子相对双耳中心的水平偏移
  noseDepth: number;      // nose.z - midShoulder.z（收下巴时变化）
  shoulderW: number;      // 肩宽（归一化尺度）
  torsoLen: number;       // 肩中点到髋中点的距离
  elbowSpan: number;      // 双肘间距
  shoulderDist: number;   // 双肩距离（肩胛挤压用）
}

export function dist(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export function mid(a: Landmark, b: Landmark): Landmark {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

function vis(lm: Landmark[] | null, i: number): number {
  if (!lm || !lm[i]) return 0;
  return lm[i].visibility ?? 1;
}

/** 校准被跳过时的兜底基线：有骨架就用手头的，没有就用经验值（以肩宽为尺度的典型值）。 */
export function makeDefaultBaseline(lm: Landmark[] | null): NeutralBaseline {
  const shoulderW = lm && lm.length > LM.R_SHOULDER
    ? Math.max(dist(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]), 0.15)
    : 0.28;
  return {
    noseEarDy: -shoulderW * 0.08,
    headRoll: lm ? headRollRaw(lm) : 0,
    yawRatio: lm ? yawRaw(lm) : 0,
    noseDepth: -shoulderW * 0.9,
    shoulderW,
    torsoLen: shoulderW * 1.35,
    elbowSpan: shoulderW * 0.9,
    shoulderDist: shoulderW,
  };
}

export function captureBaseline(lm: Landmark[]): NeutralBaseline | null {
  if (!lm || lm.length < 25) return null;
  // 放宽标准：鼻子可见即可；双耳至少一边；双肩可见度 ≥0.3；髋部不强制（取不到就用经验比例）
  const earL = vis(lm, LM.L_EAR), earR = vis(lm, LM.R_EAR);
  if (vis(lm, LM.NOSE) < 0.3) return null;
  if (Math.max(earL, earR) < 0.25) return null;
  if (vis(lm, LM.L_SHOULDER) < 0.3 || vis(lm, LM.R_SHOULDER) < 0.3) return null;
  const ear = (earL >= 0.25 && earR >= 0.25)
    ? mid(lm[LM.L_EAR], lm[LM.R_EAR])
    : (earL >= earR ? lm[LM.L_EAR] : lm[LM.R_EAR]);
  const sh = mid(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]);
  const shoulderW = Math.max(dist(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]), 1e-4);
  const hipsOk = vis(lm, LM.L_HIP) >= 0.25 && vis(lm, LM.R_HIP) >= 0.25;
  const torsoLen = hipsOk ? Math.max(dist(sh, mid(lm[LM.L_HIP], lm[LM.R_HIP])), 1e-4) : shoulderW * 1.35;
  return {
    noseEarDy: lm[LM.NOSE].y - ear.y,
    headRoll: headRollRaw(lm),
    yawRatio: yawRaw(lm),
    noseDepth: lm[LM.NOSE].z - sh.z,
    shoulderW,
    torsoLen,
    elbowSpan: vis(lm, LM.L_ELBOW) >= 0.25 && vis(lm, LM.R_ELBOW) >= 0.25
      ? dist(lm[LM.L_ELBOW], lm[LM.R_ELBOW])
      : shoulderW * 0.9,
    shoulderDist: shoulderW,
  };
}

function headRollRaw(lm: Landmark[]): number {
  const earAng = Math.atan2(lm[LM.R_EAR].y - lm[LM.L_EAR].y, lm[LM.R_EAR].x - lm[LM.L_EAR].x);
  const shAng = Math.atan2(lm[LM.R_SHOULDER].y - lm[LM.L_SHOULDER].y, lm[LM.R_SHOULDER].x - lm[LM.L_SHOULDER].x);
  return earAng - shAng;
}
function yawRaw(lm: Landmark[]): number {
  const earCx = (lm[LM.L_EAR].x + lm[LM.R_EAR].x) / 2;
  const faceW = Math.max(dist(lm[LM.L_EAR], lm[LM.R_EAR]), 1e-4);
  return (lm[LM.NOSE].x - earCx) / faceW;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const clamp11 = (v: number) => Math.max(-1, Math.min(1, v));

export interface TrackResult {
  value: number;          // 主信号
  present: boolean;       // 所需关键点是否可见
  hint?: string;          // 需要提示玩家时给出（如"手抬起来"）
  aux?: Record<string, number>; // 附加调试信息
}

// ============ 各动作信号 ============

// 第1节 前后点头：低头时 nose.y 下移（降低幅度要求：0.35 即满幅）
export function sigHeadPitch(lm: Landmark[], b: NeutralBaseline): TrackResult {
  if (vis(lm, LM.NOSE) < 0.5) return { value: 0, present: false, hint: '请让摄像头看到面部' };
  const ear = mid(lm[LM.L_EAR], lm[LM.R_EAR]);
  const dy = (lm[LM.NOSE].y - ear.y - b.noseEarDy) / b.shoulderW;
  return { value: clamp01(dy / 0.35), present: true };
}

// 第2节 左右侧屈 / 侧屈拉伸：耳线相对肩线倾斜（提高增益，改善单侧不灵敏）
export function sigHeadRoll(lm: Landmark[], b: NeutralBaseline): TrackResult {
  if (vis(lm, LM.L_EAR) < 0.4 && vis(lm, LM.R_EAR) < 0.4) return { value: 0, present: false, hint: '请让摄像头看到头部' };
  const roll = (headRollRaw(lm) - b.headRoll) / (Math.PI / 4); // 45° 为满幅
  return { value: clamp11(roll * 3.2), present: true };
}

// 第3节 左顾右盼：鼻子相对双耳中心的水平偏移（提高增益）
export function sigHeadYaw(lm: Landmark[], b: NeutralBaseline): TrackResult {
  if (vis(lm, LM.NOSE) < 0.5) return { value: 0, present: false, hint: '请让摄像头看到面部' };
  const yaw = (yawRaw(lm) - b.yawRatio) * 2.8;
  return { value: clamp11(yaw), present: true };
}

// 双手是否在颈部区域（推颈/指揉共用）—— 区域收紧到"脖子"：耳下到肩上，居中于颈
function handsNearNeck(lm: Landmark[], b: NeutralBaseline): { ok: boolean; lY: number; rY: number; neckTop: number; neckBot: number } {
  const ear = mid(lm[LM.L_EAR], lm[LM.R_EAR]);
  const sh = mid(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]);
  const faceH = Math.max(Math.hypot(lm[LM.NOSE].x - ear.x, lm[LM.NOSE].y - ear.y), 1e-4);
  const neckTop = ear.y + faceH * 0.35;            // 从下颌/耳垂以下才算"颈"
  const neckBot = sh.y + b.shoulderW * 0.28;       // 到肩峰略下
  const cx = sh.x;
  const lw = lm[LM.L_WRIST], rw = lm[LM.R_WRIST];
  const inZone = (w: Landmark, v: number) =>
    v > 0.35 && w.y > neckTop - 0.05 && w.y < neckBot + 0.06 && Math.abs(w.x - cx) < b.shoulderW * 1.1;
  const okL = inZone(lw, vis(lm, LM.L_WRIST));
  const okR = inZone(rw, vis(lm, LM.R_WRIST));
  return { ok: okL && okR, lY: lw.y, rY: rw.y, neckTop, neckBot };
}

// 准备动作 推颈两侧：双手从耳后向肩部下移
export function sigNeckPushDown(lm: Landmark[], b: NeutralBaseline): TrackResult {
  const h = handsNearNeck(lm, b);
  if (!h.ok) return { value: 0, present: false, hint: '双手放到颈后（耳垂下方），拇指抵住风池穴' };
  const prog = ((h.lY + h.rY) / 2 - h.neckTop) / Math.max(h.neckBot - h.neckTop, 1e-4);
  return { value: clamp01(prog), present: true };
}

// 放松手法 指揉肩颈：手腕从颈中线向肩头横向移动
export function sigNeckMassage(lm: Landmark[], b: NeutralBaseline): TrackResult {
  const h = handsNearNeck(lm, b);
  if (!h.ok) return { value: 0, present: false, hint: '四指并拢，按在脖子上（颈后根部），不要举在头两侧' };
  const cx = (lm[LM.L_SHOULDER].x + lm[LM.R_SHOULDER].x) / 2;
  const lw = lm[LM.L_WRIST], rw = lm[LM.R_WRIST];
  const half = b.shoulderW / 2;
  // 双手离颈中线的横向距离（向外推揉到肩头为满幅）
  const spread = (Math.abs(lw.x - cx) + Math.abs(rw.x - cx)) / 2;
  const v = clamp01((spread - half * 0.35) / (half * 0.85));
  return { value: v, present: true };
}

// 第4节 头手对抗：双手在枕后 + 头部稳定
export function sigIsometric(lm: Landmark[], b: NeutralBaseline): TrackResult {
  const ear = mid(lm[LM.L_EAR], lm[LM.R_EAR]);
  const lw = lm[LM.L_WRIST], rw = lm[LM.R_WRIST];
  const near = (w: Landmark) => vis(lm, 0) >= 0 && Math.hypot(w.x - ear.x, w.y - ear.y) < b.shoulderW * 0.9 && w.y < ear.y + b.shoulderW * 0.6;
  const handsOk = vis(lm, LM.L_WRIST) > 0.35 && vis(lm, LM.R_WRIST) > 0.35 && near(lw) && near(rw);
  if (!handsOk) return { value: 0, present: false, hint: '双手交叉贴于后脑勺' };
  // 头越稳，信号越高（用鼻耳距离变化衡量头动）
  const dyNow = Math.abs((lm[LM.NOSE].y - ear.y) - b.noseEarDy);
  const stability = clamp01(1 - dyNow / (b.shoulderW * 0.35));
  return { value: 0.4 + 0.6 * stability, present: true };
}

// 第5节 扩胸：双肘外张（肘间距增大）—— 手的目标位置在胸腹部，不在头部
export function sigChestExpansion(lm: Landmark[], b: NeutralBaseline): TrackResult {
  if (vis(lm, LM.L_ELBOW) < 0.4 || vis(lm, LM.R_ELBOW) < 0.4) return { value: 0, present: false, hint: '双臂屈肘抬到胸前' };
  const sh = mid(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]);
  const elb = mid(lm[LM.L_ELBOW], lm[LM.R_ELBOW]);
  const dy = elb.y - sh.y; // >0 肘在肩以下
  if (dy < -b.shoulderW * 0.15) return { value: 0, present: true, hint: '手肘太高了，下放到胸前（乳头连线）高度' };
  if (dy > b.shoulderW * 1.0) return { value: 0, present: true, hint: '手肘抬到胸前高度，不要垂在腰侧' };
  const span = dist(lm[LM.L_ELBOW], lm[LM.R_ELBOW]);
  const v = (span - b.elbowSpan) / (b.shoulderW * 0.9);
  return { value: clamp01(v + 0.15), present: true };
}

// 第6节 旋肩：手搭肩，肘尖高度上下画圈（信号=肘部抬升）
export function sigShoulderCircle(lm: Landmark[], b: NeutralBaseline): TrackResult {
  if (vis(lm, LM.L_ELBOW) < 0.4 || vis(lm, LM.R_ELBOW) < 0.4) return { value: 0, present: false, hint: '双手搭在肩膀上，双肘朝外' };
  const shY = (lm[LM.L_SHOULDER].y + lm[LM.R_SHOULDER].y) / 2;
  const elbY = (lm[LM.L_ELBOW].y + lm[LM.R_ELBOW].y) / 2;
  // 肘尖从下垂(肩下)抬到与肩平甚至更高
  const v = (shY + b.shoulderW * 0.45 - elbY) / (b.shoulderW * 0.9);
  return { value: clamp01(v), present: true };
}

// 进阶 收下巴 / 颈屈肌：鼻子 z 相对肩部后移（只需微微后移即可达标）
export function sigChinTuck(lm: Landmark[], b: NeutralBaseline): TrackResult {
  if (vis(lm, LM.NOSE) < 0.5) return { value: 0, present: false, hint: '请让摄像头看到面部' };
  const sh = mid(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]);
  const dz = (lm[LM.NOSE].z - sh.z) - b.noseDepth;
  return { value: clamp01(dz / (b.shoulderW * 0.30)), present: true };
}

// 进阶 肩胛挤压：双肩内收下沉
export function sigScapSqueeze(lm: Landmark[], b: NeutralBaseline): TrackResult {
  const d = dist(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]);
  const inward = (b.shoulderDist - d) / (b.shoulderDist * 0.2);
  return { value: clamp01(inward * 1.4), present: true };
}

// 进阶 靠墙滑臂 / 肩部上举：手腕高度
export function sigArmRaise(lm: Landmark[], b: NeutralBaseline): TrackResult {
  if (vis(lm, LM.L_WRIST) < 0.4 && vis(lm, LM.R_WRIST) < 0.4) return { value: 0, present: false, hint: '双臂进入画面' };
  const shY = (lm[LM.L_SHOULDER].y + lm[LM.R_SHOULDER].y) / 2;
  const hipY = (lm[LM.L_HIP].y + lm[LM.R_HIP].y) / 2;
  const wY = (lm[LM.L_WRIST].y + lm[LM.R_WRIST].y) / 2;
  const range = Math.max(hipY - shY + b.shoulderW, 1e-4);
  const v = (hipY - wY) / range; // 0=手在髋部, 1≈手高过头顶
  return { value: clamp01(v), present: true };
}

// 进阶 YTWL：分类当前字母
export type YTWLLetter = 'Y' | 'T' | 'W' | 'L' | 'none';
export function classifyYTWL(lm: Landmark[], b: NeutralBaseline): { letter: YTWLLetter; present: boolean } {
  if (vis(lm, LM.L_WRIST) < 0.35 || vis(lm, LM.R_WRIST) < 0.35) return { letter: 'none', present: false };
  const shY = (lm[LM.L_SHOULDER].y + lm[LM.R_SHOULDER].y) / 2;
  const cx = (lm[LM.L_SHOULDER].x + lm[LM.R_SHOULDER].x) / 2;
  const half = b.shoulderW / 2;
  const wY = (lm[LM.L_WRIST].y + lm[LM.R_WRIST].y) / 2;
  const eY = (lm[LM.L_ELBOW].y + lm[LM.R_ELBOW].y) / 2;
  const spread = (Math.abs(lm[LM.L_WRIST].x - cx) + Math.abs(lm[LM.R_WRIST].x - cx)) / 2 / half;
  const above = shY - wY; // >0 手腕高于肩
  if (above > b.shoulderW * 0.5 && spread > 1.4) return { letter: 'Y', present: true };
  if (Math.abs(above) < b.shoulderW * 0.35 && spread > 1.8) return { letter: 'T', present: true };
  if (wY > eY + b.shoulderW * 0.2 && spread < 1.2 && above > 0) return { letter: 'L', present: true };
  if (spread < 1.4 && Math.abs(wY - eY) < b.shoulderW * 0.4 && above > -b.shoulderW * 0.3) return { letter: 'W', present: true };
  return { letter: 'none', present: true };
}
