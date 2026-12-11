/**
 * 推奨重量ロジック
 *
 * 最終セットの「余力（あと何回できたか / RIR）」を主な判断材料にする。
 *   0〜1回: 据え置き（下限回数に届かなければ1段階下げる）
 *   2〜3回: 適正。上限回数に届いていれば1段階アップ、届いていなければ回数を伸ばす
 *   4〜5回: 1段階アップ
 *   6〜9回: 2段階アップ（+15%まで）
 *   10回以上: 3段階アップ（+20%まで）＋見直しを促す
 * 余力が未入力なら回数だけで判断（全セット上限回数で1段階アップ）。
 * 間隔が空いた・体調不良のときは増量しない。セット数は増やさない（重量と同時に増やさない）。
 * 余力は本人の主観なので、あくまで目安として扱う。
 */

export interface PastSet {
  weight?: number;
  reps?: number;
  rir?: number;
}

export interface ProgressionInput {
  /** 前回そのマシンで完了した本セット（ウォームアップ除く、順番どおり） */
  lastSets: PastSet[];
  /** 前回からの経過日数 */
  daysSince: number;
  repMin: number;
  repMax: number;
  /** マシンの重量刻み。未設定なら undefined */
  increment?: number;
  fallbackIncrement: number;
  /** 選択可能重量の一覧（あれば優先） */
  weightOptions?: number[];
  minWeight?: number;
  maxWeight?: number;
  /** 当日の体調 1〜5 */
  condition?: number;
}

export type Decision = 'increase' | 'keep' | 'decrease' | 'calibrate' | 'new';

export interface Recommendation {
  decision: Decision;
  weight?: number;
  reps: number;
  /** 推奨セット数（前回と同じ。自動では増やさない） */
  sets?: number;
  reason: string;
  /** 刻み未設定で目安の刻みを使ったか */
  estimatedStep: boolean;
}

export function roundToStep(w: number, step: number, base = 0): number {
  const n = Math.round((w - base) / step);
  return Math.round((base + n * step) * 100) / 100;
}

/** 余力の表示（6 = 6〜9回、10 = 10回以上） */
export function rirLabel(r?: number): string {
  if (r === undefined) return '—';
  if (r <= 0) return '限界';
  if (r >= 10) return '10回以上';
  if (r >= 6) return '6〜9回';
  return `${r}回`;
}

function clamp(w: number, min?: number, max?: number) {
  if (min !== undefined && w < min) return min;
  if (max !== undefined && w > max) return max;
  return w;
}

export function recommend(input: ProgressionInput): Recommendation {
  const { repMin, repMax } = input;
  const opts = input.weightOptions?.length ? [...input.weightOptions].sort((a, b) => a - b) : undefined;
  const step = input.increment ?? input.fallbackIncrement;
  const estimatedStep = !opts && input.increment === undefined;
  const base = input.minWeight ?? 0;
  const done = input.lastSets.filter((s) => s.weight !== undefined && s.weight > 0);

  if (done.length === 0) {
    return { decision: 'new', reps: repMax, reason: 'このマシンは初めて。軽めから始めて、余力2〜3回になる重量を探しましょう', estimatedStep };
  }

  const topWeight = Math.max(...done.map((s) => s.weight!));
  const nSets = done.length;

  /** topWeight から n 段階動かした重量（選択可能重量があればその中から） */
  const move = (n: number, capRatio?: number): number => {
    let target: number;
    if (opts) {
      const i = opts.findIndex((o) => o >= topWeight - 1e-9);
      const cur = i < 0 ? opts.length - 1 : i;
      target = opts[Math.max(0, Math.min(opts.length - 1, cur + n))];
    } else if (input.increment !== undefined) {
      target = clamp(roundToStep(topWeight + step * n, step, base), input.minWeight, input.maxWeight);
    } else {
      // 刻み不明: 目盛りがわからないので前回重量からの加減のみ（丸めない）
      target = clamp(Math.round((topWeight + step * n) * 100) / 100, input.minWeight, input.maxWeight);
    }
    if (capRatio && n > 1) {
      const cap = topWeight * (1 + capRatio);
      // 上限を超える場合は段数を減らす（最低1段階は上げる）
      if (target > cap) return move(n - 1, capRatio);
    }
    return target;
  };

  const steps = (n: number) => (estimatedStep ? `（刻み未設定のため+${Math.round(step * n * 100) / 100}を目安）` : '');

  // 長期間空いた → 復帰
  if (input.daysSince > 28) {
    const target = topWeight * 0.85;
    const w = opts
      ? opts.reduce((a, o) => (Math.abs(o - target) < Math.abs(a - target) ? o : a), opts[0])
      : clamp(input.increment !== undefined ? roundToStep(target, step, base) : Math.round(target * 10) / 10, input.minWeight, input.maxWeight);
    return { decision: 'decrease', weight: w, reps: repMin + 2, sets: nSets, reason: `前回から${input.daysSince}日空いたため、約85%で復帰。フォーム確認を優先`, estimatedStep };
  }

  const atTop = done.filter((s) => s.weight === topWeight);
  const withReps = atTop.filter((s) => s.reps !== undefined);

  if (withReps.length === 0) {
    return {
      decision: 'calibrate',
      weight: topWeight,
      reps: repMax,
      reason: '前回の回数が未記録。前回重量から始め、余裕があればセットごとに1段階ずつ上げて、余力2〜3回の重量を探しましょう',
      estimatedStep,
    };
  }

  const minReps = Math.min(...withReps.map((s) => s.reps!));
  const firstReps = withReps[0].reps!;
  // 最終セット（記録順で最後）の余力。なければ記録されている最後の余力
  const lastRir = [...done].reverse().find((s) => s.rir !== undefined)?.rir;
  const keepReps = Math.min(repMax, Math.max(repMin, firstReps + 1));

  const up = (n: number, why: string, cap?: number): Recommendation => {
    const w = move(n, cap);
    if (w <= topWeight) {
      return { decision: 'keep', weight: topWeight, reps: repMax, sets: nSets, reason: 'マシンの最大重量です。回数やゆっくり動かすことで負荷を上げましょう', estimatedStep };
    }
    const actual = opts ? '' : steps(Math.round((w - topWeight) / step));
    return { decision: 'increase', weight: w, reps: repMin + 2 <= repMax ? repMin + 2 : repMin, sets: nSets, reason: why + actual, estimatedStep };
  };
  const keep = (why: string, reps = keepReps): Recommendation => ({ decision: 'keep', weight: topWeight, reps, sets: nSets, reason: why, estimatedStep });

  if (input.condition !== undefined && input.condition <= 2) {
    return keep('体調が良くないため増量はせず、前回重量で無理のない回数に', Math.max(repMin, Math.min(firstReps, repMax)));
  }
  if (input.daysSince > 14) {
    return keep(`前回から${input.daysSince}日空いたため重量は維持`);
  }

  if (lastRir === undefined) {
    if (minReps >= repMax) return up(1, `全セット${repMax}回を達成したので1段階アップ`);
    if (firstReps < repMin) {
      const w = move(-1);
      return { decision: 'decrease', weight: w, reps: repMin, sets: nSets, reason: `${repMin}回に届かなかったため1段階下げて回数を確保`, estimatedStep };
    }
    return keep(`同じ重量で回数を伸ばす（全セット${repMax}回で増量）。終了後に余力も入力すると精度が上がります`);
  }

  if (lastRir <= 1) {
    if (firstReps < repMin) {
      const w = move(-1);
      return { decision: 'decrease', weight: w, reps: repMin, sets: nSets, reason: `余力がほぼなく${repMin}回に届かなかったため1段階下げる`, estimatedStep };
    }
    return keep(`余力がほぼない（${rirLabel(lastRir)}）ので重量は据え置き。余力2〜3回を目指す`, Math.min(firstReps, repMax));
  }
  if (lastRir <= 3) {
    if (minReps >= repMax) return up(1, `全セット${repMax}回・余力${rirLabel(lastRir)}で適正。1段階アップ`);
    return keep(`余力${rirLabel(lastRir)}で適正。同じ重量で回数を伸ばす`);
  }
  if (lastRir <= 5) return up(1, `余力${rirLabel(lastRir)}でやや軽いため1段階アップ`);
  if (lastRir < 10) return up(2, `余力${rirLabel(lastRir)}で負荷不足のため2段階アップ（+15%まで）`, 0.15);
  return up(3, `余力${rirLabel(lastRir)}でかなり軽いため3段階アップ（+20%まで）。重量設定を見直しましょう`, 0.2);
}

export const DECISION_LABEL: Record<Decision, string> = {
  increase: '増量',
  keep: '維持',
  decrease: '減量',
  calibrate: '調整',
  new: '初回',
};
