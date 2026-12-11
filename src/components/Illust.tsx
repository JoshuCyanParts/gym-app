/**
 * 基本種目ごとの参考イラスト（オリジナルのピクトグラム）。
 * 実機との完全一致ではなく「どの種目か」を直感的に識別するためのもの。
 * m: マシン（グレー） / b: 体（アクセント色） / h: 頭 [cx, cy] / a: 動きの方向（青）
 */
interface Pict {
  m: string[];
  b: string[];
  h: [number, number];
  a?: string[];
}

const arrowR = (x: number, y: number) => `M${x} ${y}h8 M${x + 5} ${y - 3}l3 3l-3 3`;
const arrowL = (x: number, y: number) => `M${x} ${y}h-8 M${x - 5} ${y - 3}l-3 3l3 3`;
const arrowU = (x: number, y: number) => `M${x} ${y}v-8 M${x - 3} ${y - 5}l3 -3l3 3`;
const arrowD = (x: number, y: number) => `M${x} ${y}v8 M${x - 3} ${y + 5}l3 3l3 -3`;
const circle = (cx: number, cy: number, r: number) => `M${cx + r} ${cy}a${r} ${r} 0 1 1 ${-2 * r} 0a${r} ${r} 0 1 1 ${2 * r} 0`;

const SEAT = ['M14 12V40', 'M12 40H34', 'M24 40V54', 'M8 54H56'];

const P: Record<string, Pict> = {
  press: { m: [...SEAT, 'M46 18V32', 'M46 25H54V54'], b: ['M20 20V38', 'M20 38H34', 'M34 38L36 52', 'M20 25H44'], h: [20, 15], a: [arrowR(46, 40)] },
  shoulder: { m: [...SEAT, 'M24 6H34', 'M38 4V54'], b: ['M20 20V38', 'M20 38H34', 'M34 38L36 52', 'M20 24L28 20L29 8'], h: [20, 15], a: [arrowU(48, 24)] },
  flyIn: { m: ['M24 40H40', 'M32 40V54', 'M16 54H48', 'M12 14V26', 'M52 14V26'], b: ['M32 19V38', 'M32 24L18 24L14 18', 'M32 24L46 24L50 18', 'M32 38L26 50', 'M32 38L38 50'], h: [32, 14], a: [arrowR(6, 34), arrowL(58, 34)] },
  flyOut: { m: ['M24 40H40', 'M32 40V54', 'M16 54H48', 'M22 10V20', 'M42 10V20'], b: ['M32 19V38', 'M32 24L22 22L18 16', 'M32 24L42 22L46 16', 'M32 38L26 50', 'M32 38L38 50'], h: [32, 14], a: [arrowL(14, 32), arrowR(50, 32)] },
  lateral: { m: ['M24 42H40', 'M32 42V54', 'M16 54H48'], b: ['M32 19V40', 'M32 24L18 30', 'M32 24L46 30', 'M32 40L26 52', 'M32 40L38 52'], h: [32, 14], a: ['M12 26l-2 -8 M8 21l2 -3l3 2', 'M52 26l2 -8 M56 21l-2 -3l-3 2'] },
  pulldown: { m: ['M12 8H52', 'M32 8V2', 'M24 48H40', 'M32 48V56', 'M16 56H48', 'M24 40H40'], b: ['M32 27V44', 'M32 30L22 20L20 9', 'M32 30L42 20L44 9', 'M32 44L26 54', 'M32 44L38 54'], h: [32, 22], a: [arrowD(57, 12)] },
  chin: { m: ['M14 6H50', 'M14 6V56', 'M50 6V56', 'M22 50H42'], b: ['M32 23V40', 'M32 25L24 14L24 7', 'M32 25L40 14L40 7', 'M32 40L28 48', 'M32 40L36 48'], h: [32, 19], a: [arrowU(57, 36)] },
  row: { m: ['M12 42H30', 'M22 42V54', 'M8 54H58', 'M46 36V48', 'M52 10V54', 'M36 30H52', 'M36 26V34'], b: ['M18 23L20 40', 'M20 40H34', 'M34 40L44 44', 'M19 28L28 31H36'], h: [17, 18], a: [arrowL(44, 20)] },
  dip: { m: ['M14 36H24', 'M40 36H50', 'M14 36V56', 'M50 36V56', 'M8 56H56'], b: ['M32 19V36', 'M32 22L22 26L20 36', 'M32 22L42 26L44 36', 'M32 36L28 50', 'M32 36L36 50'], h: [32, 14], a: [arrowD(57, 20)] },
  curl: { m: ['M20 30L36 42', 'M10 44H26', 'M18 44V56', 'M6 56H44'], b: ['M17 21L18 42', 'M18 42H28', 'M28 42L28 54', 'M19 26L33 36', 'M33 36L40 22'], h: [16, 16], a: ['M48 34Q50 24 44 18 M44 23v-5h5'] },
  triceps: { m: ['M20 30L36 42', 'M10 44H26', 'M18 44V56', 'M6 56H44'], b: ['M17 21L18 42', 'M18 42H28', 'M28 42L28 54', 'M19 26L33 36', 'M33 36L46 44'], h: [16, 16], a: ['M42 22Q52 26 52 36 M49 33l3 3l3 -3'] },
  backExt: { m: ['M24 44L36 36', 'M10 54L16 48', 'M6 56H50', 'M20 56L30 40'], b: ['M14 50L30 38', 'M30 38L46 26', 'M44 27L40 32'], h: [50, 22], a: ['M52 38Q58 30 54 20 M51 22l3 -2l2 3'] },
  crunch: { m: ['M16 8V40', 'M14 40H38', 'M26 40V54', 'M8 54H52'], b: ['M22 40Q24 26 32 20', 'M30 22L38 26', 'M22 40H36', 'M36 40L38 52'], h: [35, 16], a: ['M42 10Q50 14 48 24 M45 22l3 2l2 -3'] },
  legPress: { m: ['M8 20L14 44', 'M14 44H28', 'M48 26V50', 'M8 54H58', 'M54 30V54'], b: ['M14 21L20 40', 'M20 40L34 32', 'M34 32L46 38'], h: [12, 16], a: [arrowR(40, 20)] },
  legExt: { m: [...SEAT, 'M38 32L46 26'], b: ['M20 20V38', 'M20 38H34', 'M34 38L48 32', 'M20 26L28 34', circle(48, 35, 3)], h: [20, 15], a: ['M42 50Q52 48 54 38 M51 39l3 -2l2 3'] },
  legCurl: { m: [...SEAT, 'M24 33H42'], b: ['M20 20V38', 'M20 38H36', 'M36 38L40 52', 'M20 26L28 34', circle(42, 50, 3)], h: [20, 15], a: ['M50 34Q54 46 46 52 M48 49l-2 3l3 2'] },
  hack: { m: ['M12 8L24 50', 'M26 54L50 50', 'M8 56H56', 'M44 50L50 30'], b: ['M21 17L28 34', 'M28 34L40 36', 'M40 36L36 50'], h: [19, 12], a: ['M50 22l-6 -10 M44 16v-4h4'] },
  hipIn: { m: ['M22 32H42', 'M32 32V56', 'M16 56H48', 'M12 40V52', 'M52 40V52'], b: ['M32 15V32', 'M32 32L20 42', 'M32 32L44 42', 'M20 42L18 54', 'M44 42L46 54', 'M32 20L24 30', 'M32 20L40 30'], h: [32, 10], a: [arrowR(4, 30), arrowL(60, 30)] },
  hipOut: { m: ['M22 32H42', 'M32 32V56', 'M16 56H48', 'M20 40V52', 'M44 40V52'], b: ['M32 15V32', 'M32 32L24 42', 'M32 32L40 42', 'M24 42L22 54', 'M40 42L42 54', 'M32 20L24 30', 'M32 20L40 30'], h: [32, 10], a: [arrowL(12, 30), arrowR(52, 30)] },
  thrust: { m: ['M6 30H20', 'M13 30V54', 'M4 56H60', 'M28 20H38'], b: ['M14 28L32 24', 'M32 24L44 32', 'M44 32L46 50'], h: [9, 24], a: [arrowU(33, 16)] },
  kickback: { m: ['M40 34H54', 'M48 34V56', 'M24 56H58'], b: ['M28 30L44 24', 'M28 30L30 52', 'M28 30L14 24L8 30', 'M42 25L46 33'], h: [48, 21], a: [arrowL(20, 14)] },
  calf: { m: ['M26 54H44', 'M22 14H42', 'M48 10V56', 'M20 58H56'], b: ['M32 13V32', 'M32 32V50', 'M32 50L38 52', 'M32 17L26 22', 'M32 17L38 22'], h: [32, 8], a: [arrowU(14, 40)] },
  treadmill: { m: ['M6 52L52 48', 'M50 48L54 22H60'], b: ['M28 17L30 32', 'M30 32L22 44', 'M30 32L38 46', 'M29 22L22 28', 'M29 22L36 26'], h: [27, 12], a: [arrowL(22, 58)] },
  bike: { m: [circle(44, 46, 8), 'M20 24H28', 'M24 24V56', 'M12 56H56', 'M44 38L50 18H56'], b: ['M24 22L30 10', 'M30 10L48 18', 'M24 22L36 34', 'M36 34L44 46'], h: [32, 6], a: ['M54 50Q56 58 46 58 M49 55l-3 3l3 3'] },
  jog: { m: ['M8 56H56'], b: ['M30 17L32 32', 'M32 32L24 42L26 52', 'M32 32L40 42L46 46', 'M31 22L24 28L26 34', 'M31 22L38 26L44 22'], h: [29, 12], a: [arrowR(46, 12)] },
  heart: { m: [], b: ['M32 50C14 38 10 28 16 20C22 13 30 16 32 22C34 16 42 13 48 20C54 28 50 38 32 50Z', 'M14 34H24L28 28L34 40L38 34H50'], h: [-10, -10] },
  generic: { m: ['M10 26V38', 'M16 22V42', 'M48 22V42', 'M54 26V38', 'M16 32H48'], b: [], h: [-10, -10] },
};

const MAP: Record<string, string> = {
  'chest-press': 'press',
  'pec-fly': 'flyIn',
  dip: 'dip',
  'lat-pulldown': 'pulldown',
  pullover: 'pulldown',
  'chin-assist': 'chin',
  'seated-row': 'row',
  't-bar-row': 'row',
  'shoulder-press': 'shoulder',
  'lateral-raise': 'lateral',
  'rear-delt': 'flyOut',
  'biceps-curl': 'curl',
  'triceps-ext': 'triceps',
  'back-ext': 'backExt',
  'ab-crunch': 'crunch',
  'leg-press': 'legPress',
  'leg-ext': 'legExt',
  'leg-curl': 'legCurl',
  'hack-squat': 'hack',
  'hip-adduction': 'hipIn',
  'hip-abduction': 'hipOut',
  'hip-thrust': 'thrust',
  'glute-kickback': 'kickback',
  'calf-raise': 'calf',
  treadmill: 'treadmill',
  bike: 'bike',
  warmup: 'jog',
  'cardio-other': 'heart',
};

export function Illust({ exerciseId, size = 56 }: { exerciseId?: string; size?: number }) {
  const p = P[MAP[exerciseId ?? ''] ?? 'generic'];
  return (
    <svg className="illust" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g stroke="var(--illust-m)" strokeWidth="3">{p.m.map((d, i) => <path key={i} d={d} />)}</g>
      <g stroke="var(--accent)" strokeWidth="3.5">{p.b.map((d, i) => <path key={i} d={d} />)}</g>
      {p.h[0] >= 0 && <circle cx={p.h[0]} cy={p.h[1]} r="4.5" fill="var(--accent)" />}
      {p.a && <g stroke="var(--keep)" strokeWidth="2.5">{p.a.map((d, i) => <path key={i} d={d} />)}</g>}
    </svg>
  );
}
