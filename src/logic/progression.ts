/**
 * 推奨重量ロジック（ダブルプログレッション）
 *
 * - 目標回数レンジ（例: 8〜12回）内で回数を伸ばし、
 *   全セットが上限回数に届いたら重量をマシンの刻み1段階分上げる。
 * - RIR（あと何回できたか）が大きいほど余裕ありと判断する。
 * - 間隔が空いた場合は増量しない／重量を下げて復帰する。
 * - 無理な増量はしない（最大2段階まで）。
 */

export interface PastSet {
  weight?: number;
  reps?: number;
  rir?: number;
}

export interface ProgressionInput {
  /** 前回そのマシンで完了したセット（順番どおり） */
  lastSets: PastSet[];
  /** 前回からの経過日数 */
  daysSince: number;
  repMin: number;
  repMax: number;
  /** マシンの重量刻み。未設定なら undefined */
  increment?: number;
  fallbackIncrement: number;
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
  reason: string;
  /** 刻み未設定で目安の刻みを使ったか */
  estimatedStep: boolean;
}

export function roundToStep(w: number, step: number, base = 0): number {
  const n = Math.round((w - base) / step);
  return Math.round((base + n * step) * 100) / 100;
}

function clamp(w: number, min?: number, max?: number) {
  if (min !== undefined && w < min) return min;
  if (max !== undefined && w > max) return max;
  return w;
}

export function recommend(input: ProgressionInput): Recommendation {
  const { repMin, repMax } = input;
  const step = input.increment ?? input.fallbackIncrement;
  const estimatedStep = input.increment === undefined;
  const base = input.minWeight ?? 0;
  const done = input.lastSets.filter((s) => s.weight !== undefined && s.weight > 0);

  if (done.length === 0) {
    return { decision: 'new', reps: repMax, reason: '初めてのマシン。軽めから始めて、RIR 2〜3 になる重量を探しましょう', estimatedStep };
  }

  const topWeight = Math.max(...done.map((s) => s.weight!));
  const atTop = done.filter((s) => s.weight === topWeight);
  const withReps = atTop.filter((s) => s.reps !== undefined);
  const fin = (w: number) => clamp(roundToStep(w, step, base), input.minWeight, input.maxWeight);

  // 長期間空いた → 復帰
  if (input.daysSince > 28) {
    return {
      decision: 'decrease',
      weight: fin(topWeight * 0.85),
      reps: repMin + 2,
      reason: `前回から${input.daysSince}日空いたため、約85%で復帰。フォーム確認を優先`,
      estimatedStep,
    };
  }

  // 回数が未記録 → 調整
  if (withReps.length === 0) {
    return {
      decision: 'calibrate',
      weight: topWeight,
      reps: repMax,
      reason: '前回の回数が未記録。前回重量から始め、余裕があればセットごとに1段階ずつ上げて RIR 2〜3 になる重量を探しましょう',
      estimatedStep,
    };
  }

  const poorCondition = input.condition !== undefined && input.condition <= 2;
  const longGap = input.daysSince > 14;
  const minReps = Math.min(...withReps.map((s) => s.reps!));
  const firstReps = withReps[0].reps!;
  const rirs = withReps.map((s) => s.rir).filter((r): r is number => r !== undefined);
  const minRir = rirs.length ? Math.min(...rirs) : undefined;

  if (poorCondition) {
    return {
      decision: 'keep',
      weight: topWeight,
      reps: Math.max(repMin, Math.min(firstReps, repMax)),
      reason: '体調が良くないため増量はせず、前回重量で無理のない回数に',
      estimatedStep,
    };
  }

  if (minReps >= repMax && !longGap) {
    if (minRir !== undefined && minRir === 0) {
      return {
        decision: 'keep',
        weight: topWeight,
        reps: repMax,
        reason: `上限${repMax}回に届いたが限界（RIR 0）だったので、もう一度同じ重量で余裕を作る`,
        estimatedStep,
      };
    }
    const steps = minRir !== undefined && minRir >= 5 && minReps >= repMax ? 2 : 1;
    const next = fin(topWeight + step * steps);
    if (next <= topWeight) {
      return { decision: 'keep', weight: topWeight, reps: repMax, reason: 'マシンの最大重量に達しています。回数・テンポで負荷を上げましょう', estimatedStep };
    }
    return {
      decision: 'increase',
      weight: next,
      reps: repMin,
      reason:
        `全セット${repMax}回以上を達成` +
        (steps === 2 ? `、RIR ${minRir}以上と余裕が大きいため2段階アップ` : 'したため1段階アップ') +
        (estimatedStep ? `（刻み未設定のため+${step * steps}kgを目安）` : ''),
      estimatedStep,
    };
  }

  if (firstReps < repMin && (minRir === undefined || minRir <= 1)) {
    const next = fin(topWeight - step);
    return {
      decision: 'decrease',
      weight: next < topWeight ? next : topWeight,
      reps: repMin,
      reason: `1セット目が${repMin}回に届かなかったため1段階下げて回数を確保`,
      estimatedStep,
    };
  }

  return {
    decision: 'keep',
    weight: topWeight,
    reps: Math.min(repMax, Math.max(repMin, firstReps + 1)),
    reason: longGap
      ? `前回から${input.daysSince}日空いたため重量は維持`
      : `同じ重量で回数を伸ばす（全セット${repMax}回で増量）`,
    estimatedStep,
  };
}

export const DECISION_LABEL: Record<Decision, string> = {
  increase: '増量',
  keep: '維持',
  decrease: '減量',
  calibrate: '調整',
  new: '初回',
};
