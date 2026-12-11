import { describe, expect, it } from 'vitest';
import { recommend, rirLabel, roundToStep } from './progression';

const base = { repMin: 8, repMax: 12, fallbackIncrement: 2.5, daysSince: 7 };
const sets = (w: number, reps: number, n: number, lastRir?: number) =>
  Array.from({ length: n }, (_, i) => ({ weight: w, reps, rir: i === n - 1 ? lastRir : undefined }));

describe('recommend', () => {
  it('新規マシン', () => {
    expect(recommend({ ...base, lastSets: [] }).decision).toBe('new');
  });

  it('回数未記録なら調整', () => {
    const r = recommend({ ...base, lastSets: [{ weight: 23 }] });
    expect(r.decision).toBe('calibrate');
    expect(r.weight).toBe(23);
  });

  it('余力0〜1で上限回数なら据え置き', () => {
    const r = recommend({ ...base, increment: 4.5, lastSets: sets(31.5, 12, 3, 1) });
    expect(r.decision).toBe('keep');
    expect(r.weight).toBe(31.5);
  });

  it('余力0で下限未達なら1段階ダウン', () => {
    const r = recommend({ ...base, increment: 5, lastSets: sets(40, 6, 2, 0) });
    expect(r.decision).toBe('decrease');
    expect(r.weight).toBe(35);
  });

  it('余力2〜3で全セット上限なら1段階アップ', () => {
    const r = recommend({ ...base, increment: 4.5, minWeight: 4.5, lastSets: sets(58.5, 12, 3, 2) });
    expect(r.decision).toBe('increase');
    expect(r.weight).toBe(63);
    expect(r.sets).toBe(3);
  });

  it('余力2〜3で上限未達なら維持して回数を伸ばす', () => {
    const r = recommend({ ...base, lastSets: sets(40, 10, 3, 2) });
    expect(r.decision).toBe('keep');
    expect(r.reps).toBe(11);
  });

  it('余力4〜5で1段階アップ', () => {
    const r = recommend({ ...base, increment: 2.5, lastSets: sets(25, 12, 2, 4) });
    expect(r.weight).toBe(27.5);
  });

  it('余力6〜9で2段階アップ（15%上限）', () => {
    const r = recommend({ ...base, increment: 2.5, lastSets: sets(25, 12, 3, 6) });
    expect(r.decision).toBe('increase');
    expect(r.weight).toBe(27.5); // 30 は +20% なので 1段階に抑える
    const r2 = recommend({ ...base, increment: 2.5, lastSets: sets(40, 12, 3, 6) });
    expect(r2.weight).toBe(45);
  });

  it('選択可能重量があればその中から選ぶ', () => {
    const r = recommend({ ...base, weightOptions: [18, 22.3, 26.6, 30.9, 35.2], lastSets: sets(22.3, 12, 3, 6) });
    expect(r.weight).toBe(26.6); // 2段階(30.9)は+38%なので1段階
    expect(r.estimatedStep).toBe(false);
  });

  it('余力10以上で大きめに増量', () => {
    const r = recommend({ ...base, increment: 5, lastSets: sets(45, 10, 1, 10) });
    expect(r.decision).toBe('increase');
    expect(r.weight).toBe(50); // +20%上限 → 1段階
  });

  it('余力未入力・全セット上限で1段階アップ', () => {
    const r = recommend({ ...base, increment: 5, lastSets: sets(40, 12, 2) });
    expect(r.weight).toBe(45);
  });

  it('長期ブランク後は復帰重量', () => {
    const r = recommend({ ...base, daysSince: 60, increment: 5, lastSets: sets(40, 12, 1, 2) });
    expect(r.decision).toBe('decrease');
    expect(r.weight).toBe(35);
  });

  it('2週間以上空いたら増量しない', () => {
    const r = recommend({ ...base, daysSince: 20, lastSets: sets(40, 12, 1, 6) });
    expect(r.decision).toBe('keep');
  });

  it('体調不良なら増量しない', () => {
    const r = recommend({ ...base, condition: 2, lastSets: sets(40, 12, 1, 6) });
    expect(r.decision).toBe('keep');
  });

  it('最大重量でクランプ', () => {
    const r = recommend({ ...base, increment: 5, maxWeight: 40, lastSets: sets(40, 12, 1, 4) });
    expect(r.decision).toBe('keep');
  });
});

describe('刻み未設定', () => {
  it('前回重量に目安の刻みを足す（目盛りに丸めない）', () => {
    const r = recommend({ ...base, lastSets: sets(58.5, 12, 3, 2) });
    expect(r.weight).toBe(61);
    expect(r.estimatedStep).toBe(true);
  });
});

describe('helpers', () => {
  it('roundToStep は最小重量を基準に丸める', () => {
    expect(roundToStep(24, 4.5, 4.5)).toBe(22.5);
    expect(roundToStep(26, 2.5)).toBe(25);
  });
  it('rirLabel', () => {
    expect(rirLabel(0)).toBe('限界');
    expect(rirLabel(6)).toBe('6〜9回');
    expect(rirLabel(10)).toBe('10回以上');
  });
});
