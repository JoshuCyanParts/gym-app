import { describe, expect, it } from 'vitest';
import { greeting } from './greeting';

describe('greeting', () => {
  it('状況ごとに候補から選ぶ', () => {
    expect(greeting({ hour: 10, active: false }, () => 0)).toBe('ようこそ');
    expect(greeting({ hour: 10, active: false, daysSince: 0 }, () => 0)).toBe('おつかれさま！');
    expect(greeting({ hour: 10, active: false, daysSince: 30 }, () => 0)).toBe('おかえり！');
    expect(greeting({ hour: 10, active: true, daysSince: 3 }, () => 0)).toBe('トレーニング中');
  });
  it('目標体重の残りを含められる', () => {
    expect(greeting({ hour: 23, active: false, daysSince: 3, remainingKg: 10.25 }, () => 0.9999)).toBe('目標まであと10.3kg');
  });
});
