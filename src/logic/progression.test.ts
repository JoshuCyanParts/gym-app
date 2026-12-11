import { describe, expect, it } from 'vitest';
import { recommend, roundToStep } from './progression';

const base = { repMin: 8, repMax: 12, fallbackIncrement: 2.5, daysSince: 7 };

describe('recommend', () => {
  it('新規マシン', () => {
    expect(recommend({ ...base, lastSets: [] }).decision).toBe('new');
  });

  it('回数未記録なら調整', () => {
    const r = recommend({ ...base, lastSets: [{ weight: 23 }] });
    expect(r.decision).toBe('calibrate');
    expect(r.weight).toBe(23);
  });

  it('全セット上限達成で1段階アップ（刻み設定あり）', () => {
    const r = recommend({ ...base, increment: 5, lastSets: [{ weight: 40, reps: 12, rir: 2 }, { weight: 40, reps: 12, rir: 1 }] });
    expect(r.decision).toBe('increase');
    expect(r.weight).toBe(45);
    expect(r.estimatedStep).toBe(false);
  });

  it('余裕が大きいと2段階アップ', () => {
    const r = recommend({ ...base, increment: 5, lastSets: [{ weight: 40, reps: 12, rir: 6 }, { weight: 40, reps: 12, rir: 5 }] });
    expect(r.weight).toBe(50);
  });

  it('上限達成でもRIR0なら維持', () => {
    const r = recommend({ ...base, lastSets: [{ weight: 40, reps: 12, rir: 0 }] });
    expect(r.decision).toBe('keep');
  });

  it('回数が伸び途中なら維持', () => {
    const r = recommend({ ...base, lastSets: [{ weight: 40, reps: 10, rir: 2 }, { weight: 40, reps: 9, rir: 1 }] });
    expect(r.decision).toBe('keep');
    expect(r.reps).toBe(11);
  });

  it('下限未達で限界なら減量', () => {
    const r = recommend({ ...base, increment: 5, lastSets: [{ weight: 40, reps: 6, rir: 0 }] });
    expect(r.decision).toBe('decrease');
    expect(r.weight).toBe(35);
  });

  it('長期ブランク後は復帰重量', () => {
    const r = recommend({ ...base, daysSince: 60, increment: 5, lastSets: [{ weight: 40, reps: 12, rir: 2 }] });
    expect(r.decision).toBe('decrease');
    expect(r.weight).toBe(35);
  });

  it('体調不良なら増量しない', () => {
    const r = recommend({ ...base, condition: 2, lastSets: [{ weight: 40, reps: 12, rir: 3 }] });
    expect(r.decision).toBe('keep');
  });

  it('最大重量でクランプ', () => {
    const r = recommend({ ...base, increment: 5, maxWeight: 40, lastSets: [{ weight: 40, reps: 12, rir: 3 }] });
    expect(r.decision).toBe('keep');
  });
});

describe('roundToStep', () => {
  it('最小重量を基準に丸める', () => {
    expect(roundToStep(24, 4.5, 4.5)).toBe(22.5);
    expect(roundToStep(26, 2.5)).toBe(25);
  });
});
