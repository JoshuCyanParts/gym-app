import { describe, expect, it } from 'vitest';
import type { Entry, Session, SetRecord } from '../db';
import { summarize, summaryText } from './summary';
import { memoWeightMismatch, summarizeSets } from './workout';

const set = (p: Partial<SetRecord>): SetRecord => ({ id: Math.random().toString(), entryId: 'e', sessionId: 's', machineId: 'm', index: 0, done: false, ...p });
const session: Session = { id: 's', startedAt: new Date(2026, 11, 14, 19, 0).getTime(), endedAt: new Date(2026, 11, 14, 20, 5).getTime(), status: 'done', condition: 3 };
const entry: Entry = { id: 'e', sessionId: 's', machineId: 'm', order: 0 };

describe('summary', () => {
  const items = [
    {
      entry,
      name: 'チェストプレス',
      cardio: false,
      unit: 'kg',
      sets: [set({ index: 0, weight: 31.5, reps: 12, done: true }), set({ index: 1, weight: 31.5, reps: 10, done: true, rir: 1 }), set({ index: 2, weight: 31.5, plannedReps: 12 })],
    },
  ];

  it('未完了セットは実績に含めない', () => {
    const sm = summarize(session, items);
    expect(sm.doneSets).toBe(2);
    expect(sm.plannedSets).toBe(3);
    expect(sm.volume).toBe(31.5 * 22);
    expect(sm.minutes).toBe(65);
    const t = summaryText({ session, gymName: 'ジムB', items, bodyWeight: 110.2 });
    expect(t).toContain('31.5kg×12, 31.5kg×10（最終セットの余力: 1回）');
    expect(t).toContain('［一部実施］');
    expect(t).toContain('体重: 110.2kg');
  });

  it('前回実績の短い表示', () => {
    expect(summarizeSets([set({ weight: 31.5, reps: 12 }), set({ weight: 31.5, reps: 12 })])).toBe('31.5kg×12回×2セット');
    expect(summarizeSets([set({ weight: 25, reps: 12 }), set({ weight: 31.5, reps: 12 })])).toBe('25〜31.5kg×12回×2セット');
    expect(summarizeSets([set({ weight: 23 })])).toBe('23kg×?回×1セット');
  });
});

describe('memoWeightMismatch', () => {
  const mk = (weight: number, done = true) => ({ id: String(weight), entryId: 'e', sessionId: 's', machineId: 'm', index: 0, weight, done }) as SetRecord;
  it('記録にない重量を返す', () => {
    expect(memoWeightMismatch('1回目41kgで重いため、2回目からは36kg', [mk(36), mk(36), mk(36)])).toEqual([41]);
  });
  it('一致していれば空・全角も読む', () => {
    expect(memoWeightMismatch('４１ｋｇ→36キロ', [mk(41), mk(36)])).toEqual([]);
    expect(memoWeightMismatch(undefined, [])).toEqual([]);
  });
  it('未完了セットの重量は記録扱いしない', () => {
    expect(memoWeightMismatch('41kg', [mk(41, false)])).toEqual([41]);
  });
});
