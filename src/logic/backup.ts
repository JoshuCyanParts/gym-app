import { db, setKV, TABLES } from '../db';
import { fmtDate } from '../format';

const APP_ID = 'gym-app';
const FORMAT_VERSION = 2;

export async function exportJSON(): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES) tables[t] = await db.table(t).toArray();
  return JSON.stringify({ app: APP_ID, format: FORMAT_VERSION, exportedAt: new Date().toISOString(), tables });
}

export interface ImportSummary {
  exportedAt?: string;
  counts: Record<string, number>;
}

export function parseBackup(text: string): { data: Record<string, unknown[]>; summary: ImportSummary } {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('JSONとして読み込めませんでした');
  }
  if (!obj || typeof obj !== 'object') throw new Error('形式が不正です');
  const o = obj as { app?: unknown; format?: unknown; exportedAt?: unknown; tables?: unknown };
  if (o.app !== APP_ID) throw new Error('このアプリのバックアップファイルではありません');
  if (typeof o.format !== 'number' || o.format > FORMAT_VERSION) throw new Error('新しいバージョンのバックアップです。アプリを更新してください');
  if (!o.tables || typeof o.tables !== 'object') throw new Error('データが含まれていません');
  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    const rows = (o.tables as Record<string, unknown>)[t] ?? [];
    if (!Array.isArray(rows)) throw new Error(`${t} の形式が不正です`);
    const key = t === 'kv' ? 'key' : 'id';
    for (const r of rows) {
      if (!r || typeof r !== 'object' || typeof (r as Record<string, unknown>)[key] !== 'string') throw new Error(`${t} に不正な行があります`);
    }
    data[t] = rows;
    counts[t] = rows.length;
  }
  return { data, summary: { exportedAt: typeof o.exportedAt === 'string' ? o.exportedAt : undefined, counts } };
}

/** 全データを置き換えて復元 */
export async function restore(data: Record<string, unknown[]>) {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      await db.table(t).bulkAdd(data[t]);
    }
  });
}

/** ファイルとして保存（iPhoneでは共有シート→「ファイルに保存」） */
export async function saveFile(filename: string, content: string, mime: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([content], filename, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

export async function backupNow() {
  const json = await exportJSON();
  const r = await saveFile(`gym-backup-${fmtDate(Date.now()).replaceAll('/', '')}.json`, json, 'application/json');
  if (r !== 'cancelled') await setKV('lastBackupAt', Date.now());
  return r;
}

function csvCell(v: unknown) {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export async function exportCSV() {
  const [gyms, sessions, entries, sets, machines, exercises] = await Promise.all([
    db.gyms.toArray(),
    db.sessions.toArray(),
    db.entries.toArray(),
    db.sets.toArray(),
    db.machines.toArray(),
    db.exercises.toArray(),
  ]);
  const sMap = new Map(sessions.map((s) => [s.id, s]));
  const eMap = new Map(entries.map((e) => [e.id, e]));
  const mMap = new Map(machines.map((m) => [m.id, m]));
  const xMap = new Map(exercises.map((x) => [x.id, x]));
  const gMap = new Map(gyms.map((g) => [g.id, g]));
  const rows = [['日付', 'ジム', '種目', 'マシン', 'メーカー', '種目順', '種目の状態', 'セット', 'ウォームアップ', '重量', '単位', '回数', '余力', '時間(分)', '完了', '予定重量', '予定回数', 'メモ']];
  const sorted = [...sets].sort((a, b) => {
    const sa = sMap.get(a.sessionId)?.startedAt ?? 0;
    const sb = sMap.get(b.sessionId)?.startedAt ?? 0;
    return sa - sb || (eMap.get(a.entryId)?.order ?? 0) - (eMap.get(b.entryId)?.order ?? 0) || a.index - b.index;
  });
  for (const s of sorted) {
    const m = mMap.get(s.machineId);
    rows.push([
      fmtDate(sMap.get(s.sessionId)?.startedAt ?? 0),
      gMap.get(sMap.get(s.sessionId)?.gymId ?? '')?.name ?? '',
      xMap.get(m?.exerciseId ?? '')?.name ?? '',
      m?.name ?? '',
      m?.maker ?? '',
      String((eMap.get(s.entryId)?.order ?? 0) + 1),
      eMap.get(s.entryId)?.status === 'skipped' ? 'スキップ' : eMap.get(s.entryId)?.status === 'aborted' ? '中止' : '',
      String(s.index + 1),
      s.warmup ? '1' : '',
      String(s.weight ?? ''),
      s.weight !== undefined ? (s.unit ?? 'kg') : '',
      String(s.reps ?? ''),
      String(s.rir ?? ''),
      String(s.minutes ?? ''),
      s.done ? '1' : '0',
      String(s.plannedWeight ?? ''),
      String(s.plannedReps ?? ''),
      s.note ?? '',
    ]);
  }
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n');
  return saveFile(`gym-sets-${fmtDate(Date.now()).replaceAll('/', '')}.csv`, csv, 'text/csv');
}
