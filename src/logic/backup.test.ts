import { describe, expect, it } from 'vitest';
import { parseBackup } from './backup';

const ok = { app: 'gym-app', format: 1, exportedAt: '2026-12-11T00:00:00Z', tables: { sessions: [{ id: 'a' }], kv: [{ key: 'profile', value: {} }] } };

describe('parseBackup', () => {
  it('正しいバックアップを読み込める', () => {
    const r = parseBackup(JSON.stringify(ok));
    expect(r.summary.counts.sessions).toBe(1);
    expect(r.data.sets).toEqual([]);
  });
  it('他アプリのファイルを拒否', () => {
    expect(() => parseBackup(JSON.stringify({ ...ok, app: 'x' }))).toThrow();
  });
  it('壊れたJSONを拒否', () => {
    expect(() => parseBackup('{')).toThrow();
  });
  it('id のない行を拒否', () => {
    expect(() => parseBackup(JSON.stringify({ ...ok, tables: { sets: [{}] } }))).toThrow();
  });
});
