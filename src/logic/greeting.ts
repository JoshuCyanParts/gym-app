/**
 * ホーム画面の見出し。状況（時間帯・前回からの日数・今日実施済みか）に合わせて
 * 候補からランダムに選ぶ。無理を促す言葉は入れない。
 */
export interface GreetingContext {
  hour: number;
  active: boolean;
  /** 前回のトレーニングからの日数。記録なしは undefined */
  daysSince?: number;
  /** 目標体重までの残り(kg) */
  remainingKg?: number;
}

const COMMON = [
  '今日もいこう',
  '一歩ずつ強くなる',
  '筋肉は裏切らない',
  '継続は力なり',
  '昨日の自分を超えよう',
  '1レップずつ積み上げよう',
  'いい汗かこう',
  '今日も積み上げよう',
  '無理せず、着実に',
  'フォームは丁寧に',
  '小さな前進も前進',
  '続けている自分を褒めよう',
];
const MORNING = ['おはよう、いい朝だ', '朝から動けたら最高', '今日の予定にジムを'];
const DAYTIME = ['午後もいこう', 'すき間時間で一歩前へ'];
const NIGHT = ['今夜もいこう', '一日の締めに一汗', 'おつかれさま、今日もえらい'];
const DONE_TODAY = ['おつかれさま！', 'ナイスワーク！', '今日の自分に拍手', 'しっかり休もう', '筋肉が育つ時間', 'よく食べ、よく寝よう'];
const COMEBACK = ['おかえり！', '戻ってきたのがいちばん大事', 'ゆっくり戻していこう', '再開おめでとう'];
const ACTIVE = ['トレーニング中', 'いい調子！', 'あと少し、丁寧に'];
const FIRST = ['ようこそ', 'はじめの一歩', 'ここから始めよう'];

function pick<T>(list: T[], rnd: () => number): T {
  return list[Math.floor(rnd() * list.length) % list.length];
}

export function greeting(ctx: GreetingContext, rnd: () => number = Math.random): string {
  if (ctx.active) return pick(ACTIVE, rnd);
  if (ctx.daysSince === undefined) return pick(FIRST, rnd);
  if (ctx.daysSince === 0) return pick(DONE_TODAY, rnd);
  if (ctx.daysSince >= 14) return pick(COMEBACK, rnd);
  const pool = [...COMMON];
  if (ctx.hour >= 5 && ctx.hour < 11) pool.push(...MORNING);
  else if (ctx.hour >= 11 && ctx.hour < 17) pool.push(...DAYTIME);
  else pool.push(...NIGHT);
  if (ctx.remainingKg !== undefined && ctx.remainingKg > 0) pool.push(`目標まであと${Math.round(ctx.remainingKg * 10) / 10}kg`);
  return pick(pool, rnd);
}
