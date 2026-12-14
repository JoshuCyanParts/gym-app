import type { Entry, Session, SetRecord } from '../db';
import { fmtDate, fmtKg, fmtTime } from '../format';
import { rirLabel } from './progression';
import { ENTRY_STATE_LABEL, entryState, volume } from './workout';

export const FATIGUE = [
  { v: 1, label: '余裕' },
  { v: 2, label: 'ちょうど' },
  { v: 3, label: 'きつい' },
  { v: 4, label: '限界' },
];
const CONDITION_LABEL = ['', '最悪', '不調', '普通', '良い', '絶好調'];

export interface SummaryEntry {
  entry: Entry;
  name: string;
  plannedName?: string;
  cardio: boolean;
  unit: string;
  sets: SetRecord[];
}

export interface SessionSummary {
  minutes?: number;
  doneEntries: number;
  totalEntries: number;
  doneSets: number;
  plannedSets: number;
  volume: number;
}

export function summarize(session: Session, items: SummaryEntry[], now = Date.now()): SessionSummary {
  const all = items.flatMap((i) => i.sets);
  const end = session.endedAt ?? now;
  return {
    minutes: session.timeUnknown ? undefined : Math.max(0, Math.round((end - session.startedAt) / 60000)),
    doneEntries: items.filter((i) => entryState(i.entry, i.sets, false) === 'done').length,
    totalEntries: items.length,
    doneSets: all.filter((s) => s.done).length,
    plannedSets: all.length,
    volume: volume(all),
  };
}

/** 1種目の実績を1行で（未完了セットは含めない） */
export function entryLine(i: SummaryEntry): string {
  const done = i.sets.filter((s) => s.done);
  if (i.cardio) return done.map((s) => `${s.minutes ?? '?'}分${s.distanceKm ? ` ${s.distanceKm}km` : ''}`).join(' / ') || '—';
  const parts = done.map((s) => `${s.warmup ? '(W)' : ''}${fmtKg(s.weight)}${i.unit}×${s.reps ?? '?'}`);
  const lastRir = [...done].reverse().find((s) => s.rir !== undefined && !s.warmup)?.rir;
  return (parts.join(', ') || '—') + (lastRir !== undefined ? `（最終セットの余力: ${rirLabel(lastRir)}）` : '');
}

/** ChatGPT・Claude への相談用テキスト（未完了の予定は実績に含めない） */
export function summaryText(opts: { session: Session; gymName?: string; items: SummaryEntry[]; bodyWeight?: number; now?: number }): string {
  const { session, items } = opts;
  const sm = summarize(session, items, opts.now);
  const lines: string[] = [];
  lines.push(`# トレーニング記録 ${fmtDate(session.startedAt)}${opts.gymName ? `（${opts.gymName}）` : ''}`);
  const info: string[] = [];
  if (!session.timeUnknown) info.push(`時間: ${fmtTime(session.startedAt)}〜${session.endedAt ? fmtTime(session.endedAt) : ''}${sm.minutes !== undefined ? `（${sm.minutes}分）` : ''}`);
  if (opts.bodyWeight !== undefined) info.push(`体重: ${fmtKg(opts.bodyWeight)}kg`);
  if (session.condition) info.push(`体調: ${CONDITION_LABEL[session.condition]}`);
  if (session.fatigue) info.push(`終了時の疲労感: ${FATIGUE.find((f) => f.v === session.fatigue)?.label}`);
  if (info.length) lines.push(info.join(' / '));
  lines.push(`完了: ${sm.doneEntries}/${sm.totalEntries}種目・${sm.doneSets}/${sm.plannedSets}セット・総負荷${Math.round(sm.volume).toLocaleString()}kg（表示重量×回数の参考値）`);
  lines.push('');
  lines.push('## 種目（重量×回数。未完了セットは含まない）');
  items.forEach((i, k) => {
    const st = entryState(i.entry, i.sets, false);
    const tag = st === 'done' ? '' : `［${ENTRY_STATE_LABEL[st]}］`;
    const planned = i.plannedName && i.plannedName !== i.name ? `（予定: ${i.plannedName}${i.entry.changeReason ? `、理由: ${i.entry.changeReason}` : ''}）` : '';
    lines.push(`${k + 1}. ${tag}${i.name}${planned}: ${entryLine(i)}`);
    if (i.entry.note) lines.push(`   メモ: ${i.entry.note}`);
  });
  if (session.notes) {
    lines.push('');
    lines.push(`## 感想・メモ\n${session.notes}`);
  }
  lines.push('');
  lines.push('※余力＝セット終了時に「あと何回できたか」（本人の主観）。');
  return lines.join('\n');
}
