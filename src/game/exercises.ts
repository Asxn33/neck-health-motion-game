// 内容库 C：颈椎健康操动作库 —— 游戏关卡数据
// 来源：颈椎健康体感游戏-制作总案.md 第四部分

export type TrackingKind =
  | 'headPitch'      // 头部俯仰（前后点头 / 仰卧颈屈肌）
  | 'headRoll'       // 头部侧屈（左右侧屈 / 侧屈拉伸）
  | 'headYaw'        // 头部旋转（左顾右盼）
  | 'neckMassageDown'// 双手沿颈侧向下推（推颈两侧）
  | 'neckMassageCircle' // 颈后向肩部划圈按揉（指揉肩颈）
  | 'isometricHold'  // 头手对抗：手置枕后，头不动保持发力
  | 'chestExpansion' // 扩胸：双肘后张、肩胛内收
  | 'shoulderCircle' // 旋肩：肘尖画大圈
  | 'chinTuck'       // 收下巴：头水平后移
  | 'scapSqueeze'    // 肩胛骨挤压
  | 'wallSlide'      // 靠墙滑臂 W→Y
  | 'ytwl'           // YTWL 字母操
  | 'overheadRaise'; // 双臂上举（弹力带上举，徒手替代）

export type PhaseKind = 'move' | 'hold' | 'return';

export interface ExerciseStep {
  text: string; // 分步教学文案
}

export interface ExerciseEn {
  name: string;
  shortName: string;
  breathMove: string;
  breathReturn: string;
  steps: string[];
  keyPoints: string[];
  errorHints: string[];
}

export interface Exercise {
  id: string;
  order: number;          // 排序
  section: 'main' | 'advanced';
  name: string;           // 关卡名
  shortName: string;
  tracking: TrackingKind;
  targetReps: number;     // 目标次数
  phaseSec: { move: number; hold: number; return: number }; // 每拍时长
  holdSec?: number;       // 静态保持型动作的保持时长
  bilateral?: boolean;    // 左右交替型
  breathMove: string;     // 做动作时呼吸提示
  breathReturn: string;
  steps: string[];        // 动作规范（分步）
  keyPoints: string[];    // 动作要点
  errorHints: string[];   // 常见错误判定提示
  unlockHP?: number;      // 进阶动作解锁所需健康值
  static?: boolean;       // 静态保持型（无节奏往返）
  auto?: boolean;         // 自动推进型（灵鹤吐纳：无需动作识别，跟随呼吸条即可）
  en?: ExerciseEn;        // 英文文案
}

export const EXERCISES: Exercise[] = [
  // ===== 主线：每日功课 =====
  {
    id: 'warmup-push-neck', order: 0, section: 'main',
    name: '准备动作 · 推颈两侧', shortName: '推颈两侧',
    tracking: 'neckMassageDown', targetReps: 5,
    phaseSec: { move: 4, hold: 1, return: 3 },
    breathMove: '呼气 · 缓缓向下推按', breathReturn: '吸气 · 回到起始位置',
    steps: [
      '双手十指交叉，掌心贴放于枕后（后脑勺下方、发际线附近）',
      '以双手拇指指腹为着力点，置于颈部两侧上端的风池穴附近',
      '呼气时，双拇指顺着颈部两侧肌肉，由风池穴向肩井穴方向缓缓推按下去',
      '推到底后吸气，双手回到起始位置',
    ],
    keyPoints: ['力度由轻到重，以酸胀感为度，不要用指甲抠按', '头部保持中立，不随推按前俯后仰', '推按路线沿"从耳后斜向肩尖"的方向'],
    errorHints: ['头部保持不动哦', '推按再慢一些，跟着呼气节奏'],
  },
  {
    id: 'nod-flexion', order: 1, section: 'main',
    name: '第 1 节 · 前后点头', shortName: '前后点头',
    tracking: 'headPitch', targetReps: 6,
    phaseSec: { move: 4, hold: 2, return: 4 },
    breathMove: '呼气 · 缓慢低头', breathReturn: '吸气 · 抬回中立位',
    steps: [
      '站直或坐直，目视前方，轻轻收紧下颌',
      '呼气时以颈椎为轴，头部缓慢向前屈曲，下颌尽量贴近胸口上缘',
      '在最低点停留 1~2 秒，感受颈后被拉长',
      '吸气时，缓慢将头抬回中立位',
    ],
    keyPoints: ['肩膀保持下沉不动，只有头颈在动', '下颌内收与前屈同时进行，形成"低头+收下巴"的弧线', '切忌快速甩头'],
    errorHints: ['肩膀不要跟着动', '慢一点，匀速低头', '末端多停留一下'],
  },
  {
    id: 'side-flexion', order: 2, section: 'main',
    name: '第 2 节 · 左右侧屈', shortName: '左右侧屈',
    tracking: 'headRoll', targetReps: 6, bilateral: true,
    phaseSec: { move: 4, hold: 2, return: 4 },
    breathMove: '呼气 · 耳朵找肩膀', breathReturn: '吸气 · 回正',
    steps: [
      '保持基本体位，收紧下颌，目视正前方',
      '呼气时头部缓慢向一侧侧屈，让耳朵尽量靠近同侧肩膀（"耳找肩"）',
      '在末端停留 1~2 秒，感受对侧颈部牵拉',
      '吸气时回正，换另一侧重复',
    ],
    keyPoints: ['双肩保持水平下沉，不要耸肩凑耳朵', '头部只做纯侧屈，不伴随转头或低头', '两侧幅度大致对称'],
    errorHints: ['肩膀不要耸起来', '脸保持朝正前方', '左右幅度尽量对称'],
  },
  {
    id: 'neck-rotation', order: 3, section: 'main',
    name: '第 3 节 · 左顾右盼', shortName: '左顾右盼',
    tracking: 'headYaw', targetReps: 6, bilateral: true,
    phaseSec: { move: 4, hold: 2, return: 4 },
    breathMove: '呼气 · 缓慢转头', breathReturn: '吸气 · 转回正中',
    steps: [
      '基本体位，收紧下颌，头部保持中立高度',
      '呼气时头部以颈椎纵轴为中心，缓慢向一侧旋转，目视侧后方',
      '转到下巴接近对齐肩膀的幅度，停留 1~2 秒',
      '吸气时转回正中，换另一侧重复',
    ],
    keyPoints: ['只在水平面转动，头部高度不变', '身体与肩部固定不动，只有头颈在转', '动作务必缓慢，切忌甩头'],
    errorHints: ['头部高度保持不变', '肩膀不要跟着转', '慢一点，匀速旋转'],
  },
  {
    id: 'relax-massage', order: 4, section: 'main',
    name: '放松手法 · 指揉肩颈', shortName: '指揉肩颈',
    tracking: 'neckMassageCircle', targetReps: 5,
    phaseSec: { move: 4, hold: 1, return: 4 },
    breathMove: '呼气 · 向肩头划圈按揉', breathReturn: '吸气 · 揉回颈部',
    steps: [
      '双手抬起，四指并拢，以四指指腹按于颈后根部',
      '呼气时，四指沿着由颈部向肩部的方向做划圈式按揉，边揉边向肩头移动',
      '揉至肩部最高点后，原路揉回颈部，如此往返',
    ],
    keyPoints: ['用指腹按揉，不是指尖掐捏', '划圈小而深，约每秒 1 圈', '保持沉肩，不要耸肩'],
    errorHints: ['肩膀放松下沉', '按揉范围从颈后到肩头'],
  },
  {
    id: 'isometric-press', order: 5, section: 'main',
    name: '第 4 节 · 头手对抗', shortName: '头手对抗',
    tracking: 'isometricHold', targetReps: 5, static: true,
    phaseSec: { move: 1, hold: 4, return: 3 }, holdSec: 4,
    breathMove: '准备 · 双手交叉置于枕后', breathReturn: '吸气 · 放松休息',
    steps: [
      '双手十指交叉，掌心贴于枕后（后脑勺）',
      '呼气时双手向前用力拉头，同时头颈向后用力顶手——两股力量方向相反',
      '头部应基本保持不动，持续发力 3~5 秒，感受颈后深层肌肉绷紧',
      '吸气时放松回正，休息 2~3 秒',
    ],
    keyPoints: ['用约七成力对抗，不要憋气', '下颌始终微收，防止仰头挺下巴', '头部基本保持不动'],
    errorHints: ['头部保持不动，是对抗发力', '别憋气，保持呼吸', '双手放到后脑勺'],
  },
  {
    id: 'chest-expansion', order: 6, section: 'main',
    name: '第 5 节 · 扩胸运动', shortName: '扩胸运动',
    tracking: 'chestExpansion', targetReps: 8,
    phaseSec: { move: 3, hold: 2, return: 3 },
    breathMove: '呼气 · 双肘向后张开', breathReturn: '吸气 · 回到胸前',
    steps: [
      '双臂屈肘抬起至胸前，双手虚握拳，拳心相对',
      '呼气时双肘用力向后张开做扩胸，感受两侧肩胛骨向脊柱中线收紧',
      '在末端停留 1~2 秒，体会背部发紧、胸前被拉开',
      '吸气时放松，双臂回到胸前起始位',
    ],
    keyPoints: ['发力的主角是背部，不是手臂往后甩', '全程不要挺腰、不要仰头', '肩胛骨先下沉再内收，避免耸肩'],
    errorHints: ['手肘抬到胸前高度', '不要仰头', '感受肩胛骨向内夹紧'],
  },
  {
    id: 'shoulder-circle', order: 7, section: 'main',
    name: '第 6 节 · 旋肩舒颈', shortName: '旋肩舒颈',
    tracking: 'shoulderCircle', targetReps: 6,
    phaseSec: { move: 5, hold: 0.5, return: 2 },
    breathMove: '前上抬肘吸气 · 后下回旋呼气', breathReturn: '换方向再来',
    steps: [
      '双手扶于同侧肩部，指尖搭在肩峰上，双肘朝外打开',
      '以肩关节为轴，用双肘带动肩部做由前向后的大画圈',
      '向前向上时吸气，向后向下时呼气',
      '动作缓慢连贯，圆圈尽量画得大而圆',
    ],
    keyPoints: ['圈是用肘尖画出来的，手指始终搭在肩上', '向后向下时主动让肩胛骨下沉内收', '头颈保持中立放松，不要跟着晃'],
    errorHints: ['手指搭在肩膀上', '圈画大一点', '头颈不要跟着晃'],
  },
  // ===== 进阶 7 式 =====
  {
    id: 'adv-chin-tuck', order: 8, section: 'advanced',
    name: '进阶 · 收下巴训练', shortName: '收下巴',
    tracking: 'chinTuck', targetReps: 6, unlockHP: 30,
    phaseSec: { move: 3, hold: 3, return: 3 },
    breathMove: '呼气 · 下巴水平后移', breathReturn: '吸气 · 放松回位',
    steps: [
      '坐或站直，目视前方',
      '把下巴水平向后平移（像做出"双下巴"的动作）',
      '保持 5 秒后放松',
    ],
    keyPoints: ['是"水平后移"而不是"低头"', '视线始终朝前'],
    errorHints: ['不要低头，视线朝前', '下巴水平向后推'],
  },
  {
    id: 'adv-side-stretch', order: 9, section: 'advanced',
    name: '进阶 · 颈部侧屈拉伸', shortName: '侧屈拉伸',
    tracking: 'headRoll', targetReps: 2, bilateral: true, static: true, unlockHP: 30,
    phaseSec: { move: 3, hold: 10, return: 3 }, holdSec: 10,
    breathMove: '呼气 · 缓慢侧屈到位', breathReturn: '吸气 · 回正换侧',
    steps: [
      '一手经头顶轻扶对侧耳上方，缓慢将头向同侧侧屈',
      '对侧手臂同时向地面方向伸展下沉',
      '在牵拉感明显的位置静态保持，然后换侧',
    ],
    keyPoints: ['手只是"轻扶引导"，不要用力掰头', '对侧肩必须下沉'],
    errorHints: ['肩膀下沉', '保持住，感受牵拉'],
  },
  {
    id: 'adv-scap-squeeze', order: 10, section: 'advanced',
    name: '进阶 · 肩胛骨挤压', shortName: '肩胛挤压',
    tracking: 'scapSqueeze', targetReps: 6, static: true, unlockHP: 60,
    phaseSec: { move: 2, hold: 4, return: 3 }, holdSec: 4,
    breathMove: '呼气 · 肩胛向中线挤压', breathReturn: '吸气 · 放松',
    steps: [
      '坐直，双臂自然下垂',
      '双肩胛骨用力向脊柱中线挤压靠拢并稍向下沉',
      '保持 5~10 秒后放松',
    ],
    keyPoints: ['肩胛先下沉再内收，避免耸肩'],
    errorHints: ['不要耸肩', '想象用肩胛骨夹住一支笔'],
  },
  {
    id: 'adv-wall-slide', order: 11, section: 'advanced',
    name: '进阶 · 靠墙滑臂', shortName: '靠墙滑臂',
    tracking: 'wallSlide', targetReps: 6, unlockHP: 60,
    phaseSec: { move: 4, hold: 1, return: 4 },
    breathMove: '呼气 · 沿墙向上滑臂', breathReturn: '吸气 · 缓慢滑回',
    steps: [
      '背靠墙站立，头、上背、臀部贴墙',
      '双臂屈肘贴墙呈"W"形',
      '沿墙缓慢向上滑动手臂至"Y"形，再缓慢滑回',
    ],
    keyPoints: ['全程腰背不要离开墙面', '动作越慢越好'],
    errorHints: ['手臂贴着墙滑', '慢一点'],
  },
  {
    id: 'adv-ytwl', order: 12, section: 'advanced',
    name: '进阶 · YTWL 字母操', shortName: 'YTWL',
    tracking: 'ytwl', targetReps: 4, unlockHP: 90,
    phaseSec: { move: 2, hold: 3, return: 2 }, holdSec: 3,
    breathMove: '摆姿势呼气 · 保持', breathReturn: '吸气 · 换下一个字母',
    steps: [
      '站立微屈膝、躯干略前倾',
      '双臂依次摆出 Y（斜上举）、T（侧平举）、W（屈肘后收）、L（屈肘 90° 外旋）四个姿势',
      '每个姿势保持 3~5 秒',
    ],
    keyPoints: ['颈部保持中立、收下巴'],
    errorHints: ['颈部保持中立', '手臂到位'],
  },
  {
    id: 'adv-overhead-raise', order: 13, section: 'advanced',
    name: '进阶 · 肩部上举', shortName: '肩部上举',
    tracking: 'overheadRaise', targetReps: 6, unlockHP: 90,
    phaseSec: { move: 4, hold: 1, return: 4 },
    breathMove: '呼气 · 双臂上举过头', breathReturn: '吸气 · 缓慢放回',
    steps: [
      '双手从体侧缓慢上举过头顶（可用弹力带或水瓶增加负荷）',
      '再缓慢放回体侧',
    ],
    keyPoints: ['速度均匀缓慢', '肩部有伤者请先咨询医生'],
    errorHints: ['慢一点', '双臂对称上举'],
  },
  {
    id: 'adv-deep-neck-flexor', order: 14, section: 'advanced',
    name: '进阶 · 深层颈屈肌激活', shortName: '颈屈肌激活',
    tracking: 'chinTuck', targetReps: 5, static: true, unlockHP: 120,
    phaseSec: { move: 2, hold: 5, return: 3 }, holdSec: 5,
    breathMove: '收下巴 · 头微微抬起', breathReturn: '放松 · 放下休息',
    steps: [
      '仰卧，膝下可垫枕，先做一次收下巴（颈后轻压床面）',
      '仅将头部微微抬离床面 1~2 厘米（像轻轻点头）',
      '保持 5~10 秒后放下',
    ],
    keyPoints: ['抬起幅度极小，靠颈前深层肌肉发力', '不要用胸锁乳突肌猛抬'],
    errorHints: ['幅度小一点', '轻柔发力'],
  },
];

export const MAIN_ROUTINE = EXERCISES.filter(e => e.section === 'main').sort((a, b) => a.order - b.order);
export const ADVANCED = EXERCISES.filter(e => e.section === 'advanced').sort((a, b) => a.order - b.order);

export const SAFETY = {
  screening: [
    '确诊脊髓型或椎动脉型颈椎病',
    '有颈椎骨折 / 脱位史',
    '颈部肿瘤或感染',
    '严重骨质疏松',
    '颈椎术后早期',
  ],
  redLine: '训练中出现锐痛、放射至手臂的麻痛、头晕、恶心、视物模糊，请立即停止。',
  disclaimer: '本游戏内容整理自公开医学资料与专业医疗机构教学材料，仅用于健康保健参考，不构成医疗诊断、治疗或康复建议。如出现颈部不适或警示症状，请及时前往正规医疗机构就诊。',
  principle: '缓慢、匀速、有控制；呼气时做动作，吸气时回正；末端停留 1~2 秒；轻微酸胀为宜，疼痛即停。',
};

// ============ 英文文案（按 id 合并） ============

import { getLang } from "./i18n";

const EXERCISES_EN: Record<string, ExerciseEn> = {
  'warmup-push-neck': {
    name: 'Warm-up · Neck Side Press', shortName: 'Neck Press',
    breathMove: 'Exhale · press down slowly', breathReturn: 'Inhale · return to start',
    steps: [
      'Interlock your fingers and place your palms behind the occiput (just below the hairline)',
      'Use the pads of both thumbs as contact points, near the Fengchi points at the upper sides of the neck',
      'As you exhale, slowly press along both sides of the neck from Fengchi toward the shoulder (Jianjing)',
      'At the bottom, inhale and return your hands to the start',
    ],
    keyPoints: ['Press from light to firm — a mild sore-distension feel is enough; never dig with nails', 'Keep the head neutral; do not nod with the pressing', 'Follow the line from behind the ear down toward the shoulder tip'],
    errorHints: ['Keep your head still', 'Press more slowly, follow the breath'],
  },
  'nod-flexion': {
    name: 'Set 1 · Slow Nodding', shortName: 'Nodding',
    breathMove: 'Exhale · lower your head slowly', breathReturn: 'Inhale · lift back to neutral',
    steps: [
      'Sit or stand tall, eyes forward, chin gently tucked',
      'As you exhale, rotate around the cervical spine and slowly flex the head forward, chin toward the upper chest',
      'Pause 1–2 seconds at the lowest point and feel the back of the neck lengthen',
      'As you inhale, slowly lift the head back to neutral',
    ],
    keyPoints: ['Shoulders stay down and still — only the head and neck move', 'Tuck the chin as you flex, forming a smooth arc', 'Never swing the head quickly'],
    errorHints: ['Keep shoulders still', 'Slower — lower the head evenly', 'Hold a moment at the end'],
  },
  'side-flexion': {
    name: 'Set 2 · Side Bending', shortName: 'Side Bend',
    breathMove: 'Exhale · ear toward shoulder', breathReturn: 'Inhale · back to center',
    steps: [
      'Keep the basic posture, chin tucked, eyes straight ahead',
      'As you exhale, slowly bend the head to one side, bringing the ear toward the same-side shoulder',
      'Pause 1–2 seconds at the end and feel the stretch on the opposite side of the neck',
      'Inhale back to center, then repeat on the other side',
    ],
    keyPoints: ['Keep both shoulders level and down — do not shrug up to meet the ear', 'Pure side bending only: no turning or nodding', 'Keep both sides roughly symmetrical'],
    errorHints: ['Relax your shoulders down', 'Keep your face pointing forward', 'Try to keep both sides even'],
  },
  'neck-rotation': {
    name: 'Set 3 · Looking Around', shortName: 'Rotation',
    breathMove: 'Exhale · turn slowly', breathReturn: 'Inhale · back to center',
    steps: [
      'Basic posture, chin tucked, head at neutral height',
      'As you exhale, slowly rotate the head around its vertical axis, looking toward the side-back',
      'Turn until the chin nearly aligns with the shoulder, then pause 1–2 seconds',
      'Inhale back to center, then repeat on the other side',
    ],
    keyPoints: ['Rotate only in the horizontal plane — head height stays the same', 'Body and shoulders stay fixed; only the head and neck turn', 'Move slowly — never whip the head'],
    errorHints: ['Keep your head height unchanged', 'Do not turn your shoulders', 'Slower — rotate evenly'],
  },
  'relax-massage': {
    name: 'Relaxation · Neck & Shoulder Kneading', shortName: 'Kneading',
    breathMove: 'Exhale · circle toward the shoulder', breathReturn: 'Inhale · knead back to the neck',
    steps: [
      'Raise both hands, keep the four fingers together, and place the finger pads at the base of the back of the neck',
      'As you exhale, knead in small circles from the neck toward the shoulder, moving outward as you go',
      'After reaching the top of the shoulder, knead back along the same path, and repeat',
    ],
    keyPoints: ['Knead with finger pads, not fingertip pinching', 'Small, deep circles — about one per second', 'Keep shoulders sunk and relaxed'],
    errorHints: ['Relax your shoulders down', 'Knead from the back of the neck to the shoulder'],
  },
  'isometric-press': {
    name: 'Set 4 · Head-Hand Resistance', shortName: 'Resistance',
    breathMove: 'Ready · hands clasped behind head', breathReturn: 'Inhale · relax and rest',
    steps: [
      'Interlock your fingers and place your palms behind the occiput',
      'As you exhale, pull the head forward with your hands while pushing the head back against them — two opposing forces',
      'The head should barely move; hold the effort 3–5 seconds and feel the deep neck muscles engage',
      'Inhale, relax, and rest 2–3 seconds',
    ],
    keyPoints: ['Use about 70% effort — do not hold your breath', 'Keep the chin slightly tucked to avoid tilting the head up', 'The head stays essentially still'],
    errorHints: ['Keep the head still — it is resistance, not movement', 'Do not hold your breath', 'Place hands behind your head'],
  },
  'chest-expansion': {
    name: 'Set 5 · Chest Expansion', shortName: 'Chest Expand',
    breathMove: 'Exhale · open elbows back', breathReturn: 'Inhale · return to chest',
    steps: [
      'Raise both arms with bent elbows in front of the chest, fists loosely clenched, knuckles facing each other',
      'As you exhale, drive both elbows backward to expand the chest, feeling the shoulder blades draw toward the spine',
      'Pause 1–2 seconds at the end — back tight, chest opened',
      'Inhale and relax the arms back in front of the chest',
    ],
    keyPoints: ['The back does the work — do not just swing the arms', 'No arching the lower back, no tilting the head up', 'Sink the shoulder blades first, then squeeze — avoid shrugging'],
    errorHints: ['Keep elbows at chest height', 'Do not tilt your head up', 'Feel the shoulder blades squeeze together'],
  },
  'shoulder-circle': {
    name: 'Set 6 · Shoulder Circles', shortName: 'Shoulder Circle',
    breathMove: 'Inhale up-forward · exhale back-down', breathReturn: 'Switch direction',
    steps: [
      'Place your fingers on the same-side shoulders, elbows pointing outward',
      'Using the shoulder joints as pivots, draw big circles with your elbows from front to back',
      'Inhale going forward and up; exhale going backward and down',
      'Move slowly and smoothly, drawing the circle as large and round as possible',
    ],
    keyPoints: ['The circle is drawn by the elbow tips; fingers stay on the shoulders', 'Actively sink and retract the shoulder blades going back-down', 'Keep the head and neck neutral and relaxed'],
    errorHints: ['Keep fingers on your shoulders', 'Draw a bigger circle', 'Do not let your head sway'],
  },
  'adv-chin-tuck': {
    name: 'Advanced · Chin Tuck', shortName: 'Chin Tuck',
    breathMove: 'Exhale · glide chin straight back', breathReturn: 'Inhale · release forward',
    steps: [
      'Sit or stand tall, eyes forward',
      'Glide the chin straight backward horizontally (as if making a "double chin")',
      'Hold 5 seconds, then relax',
    ],
    keyPoints: ['It is a horizontal glide back — not a nod down', 'Keep your gaze forward'],
    errorHints: ['Do not nod down — eyes forward', 'Push the chin straight back'],
  },
  'adv-side-stretch': {
    name: 'Advanced · Side-Bend Stretch', shortName: 'Side Stretch',
    breathMove: 'Exhale · ease into the stretch', breathReturn: 'Inhale · center and switch',
    steps: [
      'Reach one hand over the head to rest gently above the opposite ear, and slowly side-bend the head toward that hand',
      'Reach the opposite arm down toward the floor',
      'Hold where the stretch is clear, then switch sides',
    ],
    keyPoints: ['The hand only guides gently — never pull the head', 'The opposite shoulder must stay down'],
    errorHints: ['Sink the shoulder down', 'Hold it — feel the stretch'],
  },
  'adv-scap-squeeze': {
    name: 'Advanced · Scapular Squeeze', shortName: 'Scap Squeeze',
    breathMove: 'Exhale · squeeze blades together', breathReturn: 'Inhale · relax',
    steps: [
      'Sit tall with arms hanging naturally',
      'Squeeze both shoulder blades firmly toward the spine and slightly downward',
      'Hold 5–10 seconds, then relax',
    ],
    keyPoints: ['Sink the blades first, then squeeze — avoid shrugging'],
    errorHints: ['Do not shrug', 'Imagine pinching a pen between your shoulder blades'],
  },
  'adv-wall-slide': {
    name: 'Advanced · Wall Slide', shortName: 'Wall Slide',
    breathMove: 'Exhale · slide arms up the wall', breathReturn: 'Inhale · slide back down',
    steps: [
      'Stand with your back against a wall — head, upper back and hips touching it',
      'Bend your elbows against the wall in a "W" shape',
      'Slowly slide the arms up the wall into a "Y", then slowly back down',
    ],
    keyPoints: ['Keep your lower back on the wall throughout', 'The slower the better'],
    errorHints: ['Keep arms sliding on the wall', 'Slow down'],
  },
  'adv-ytwl': {
    name: 'Advanced · YTWL Letters', shortName: 'YTWL',
    breathMove: 'Exhale into the pose · hold', breathReturn: 'Inhale · next letter',
    steps: [
      'Stand with knees slightly bent and trunk leaning slightly forward',
      'Form the four letters in turn: Y (diagonal raise), T (side raise), W (elbows back), L (elbows at 90°, rotated out)',
      'Hold each pose 3–5 seconds',
    ],
    keyPoints: ['Keep the neck neutral with the chin tucked'],
    errorHints: ['Keep your neck neutral', 'Get the arms fully into position'],
  },
  'adv-overhead-raise': {
    name: 'Advanced · Overhead Raise', shortName: 'Overhead',
    breathMove: 'Exhale · raise arms overhead', breathReturn: 'Inhale · lower slowly',
    steps: [
      'Slowly raise both hands from your sides to overhead (a resistance band or water bottle can add load)',
      'Slowly lower them back to your sides',
    ],
    keyPoints: ['Even, slow speed throughout', 'Consult a doctor first if you have a shoulder injury'],
    errorHints: ['Slow down', 'Raise both arms symmetrically'],
  },
  'adv-deep-neck-flexor': {
    name: 'Advanced · Deep Neck Flexor', shortName: 'Deep Flexor',
    breathMove: 'Chin tuck · lift head slightly', breathReturn: 'Relax · lower and rest',
    steps: [
      'Lie on your back (a pillow under the knees is fine); first do a chin tuck, pressing the back of the neck lightly into the bed',
      'Lift the head only 1–2 cm off the bed (like a tiny nod)',
      'Hold 5–10 seconds, then lower',
    ],
    keyPoints: ['The lift is tiny — powered by the deep front neck muscles', 'Do not heave up with the superficial neck muscles'],
    errorHints: ['Smaller movement', 'Apply force gently'],
  },
};

for (const e of EXERCISES) {
  const en = EXERCISES_EN[e.id];
  if (en) e.en = en;
}

// ============ 按当前语言取关卡文案 ============

export const exName = (e: Exercise): string => (getLang() === "en" && e.en ? e.en.name : e.name);
export const exShort = (e: Exercise): string => (getLang() === "en" && e.en ? e.en.shortName : e.shortName);
export const exSteps = (e: Exercise): string[] => (getLang() === "en" && e.en ? e.en.steps : e.steps);
export const exKeyPoints = (e: Exercise): string[] => (getLang() === "en" && e.en ? e.en.keyPoints : e.keyPoints);
export const exErrorHints = (e: Exercise): string[] => (getLang() === "en" && e.en ? e.en.errorHints : e.errorHints);
export const exBreathMove = (e: Exercise): string => (getLang() === "en" && e.en ? e.en.breathMove : e.breathMove);
export const exBreathReturn = (e: Exercise): string => (getLang() === "en" && e.en ? e.en.breathReturn : e.breathReturn);

export const SAFETY_EN = {
  screening: [
    'Diagnosed myelopathic or vertebral-artery cervical spondylosis',
    'History of cervical fracture or dislocation',
    'Tumor or infection of the neck',
    'Severe osteoporosis',
    'Early post-operative period after cervical spine surgery',
  ],
  redLine: 'Stop immediately if you feel sharp pain, radiating numbness into the arm, dizziness, nausea, or blurred vision.',
  disclaimer: 'This game is compiled from public medical materials for general wellness reference only. It is not medical advice. If you feel unwell, please consult a licensed medical provider.',
  principle: 'Slow, even, controlled. Exhale on the effort, inhale on the return. Pause 1–2 s at the end range. Mild soreness is fine; pain means stop.',
};

export function safetyNow(): typeof SAFETY {
  return getLang() === "en" ? SAFETY_EN : SAFETY;
}
