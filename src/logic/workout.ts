import { db, DEFAULT_PREFS, getKV, toKg, uid, unitOf, type Entry, type Machine, type Prefs, type SetRecord } from '../db';
import { recommend, type Recommendation } from './progression';

export const DAY = 86400000;

export async function getPrefs(): Promise<Prefs> {
  return { ...DEFAULT_PREFS, ...(await getKV<Partial<Prefs>>('prefs', {})) };
}

/** 本セット（完了・ウォームアップ以外・有酸素以外） */
export const isWorkSet = (s: SetRecord) => s.done && !s.warmup && s.minutes === undefined;

export interface MachineHistory {
  lastSets: SetRecord[];
  lastDate?: number;
}

/** 指定時刻より前で、そのマシンを使った直近のセッションの完了セット（ウォームアップ除く） */
export async function machineHistory(machineId: string, beforeTs: number, excludeSessionId?: string): Promise<MachineHistory> {
  const sets = await db.sets.where('machineId').equals(machineId).toArray();
  const sessionIds = [...new Set(sets.map((s) => s.sessionId))].filter((id) => id !== excludeSessionId);
  const sessions = (await db.sessions.bulkGet(sessionIds))
    .filter((s): s is NonNullable<typeof s> => !!s && s.startedAt < beforeTs)
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const s of sessions) {
    const done = sets.filter((x) => x.sessionId === s.id && x.done && !x.warmup).sort((a, b) => a.index - b.index);
    if (done.length) return { lastSets: done, lastDate: s.startedAt };
  }
  return { lastSets: [] };
}

export interface Reference {
  machine: Machine;
  gymName?: string;
  sets: SetRecord[];
  date: number;
}

/** 同じ種目の別マシンでの直近実績（参考表示用。推奨重量には使わない） */
export async function otherMachineReference(machine: Machine, beforeTs: number, excludeSessionId?: string): Promise<Reference | undefined> {
  const others = (await db.machines.where('exerciseId').equals(machine.exerciseId).toArray()).filter((m) => m.id !== machine.id);
  let best: Reference | undefined;
  for (const m of others) {
    const h = await machineHistory(m.id, beforeTs, excludeSessionId);
    if (h.lastDate && (!best || h.lastDate > best.date)) best = { machine: m, sets: h.lastSets, date: h.lastDate };
  }
  if (best?.machine.gymId) best.gymName = (await db.gyms.get(best.machine.gymId))?.name;
  return best;
}

export type FullRecommendation = Recommendation & { history: MachineHistory; reference?: Reference };

export async function recommendFor(machine: Machine, atTs: number, prefs: Prefs, condition?: number, excludeSessionId?: string): Promise<FullRecommendation> {
  const history = await machineHistory(machine.id, atTs, excludeSessionId);
  const lb = unitOf(machine) === 'lb';
  const rec = recommend({
    lastSets: history.lastSets.filter((s) => s.minutes === undefined),
    daysSince: history.lastDate ? Math.floor((atTs - history.lastDate) / DAY) : 0,
    repMin: prefs.repMin,
    repMax: prefs.repMax,
    increment: machine.increment,
    fallbackIncrement: lb ? 5 : prefs.fallbackIncrement,
    weightOptions: machine.weightOptions,
    minWeight: machine.minWeight,
    maxWeight: machine.maxWeight,
    condition,
  });
  const reference = history.lastSets.length ? undefined : await otherMachineReference(machine, atTs, excludeSessionId);
  return { ...rec, history, reference };
}

export async function isCardioMachine(machine?: Machine) {
  if (!machine) return false;
  return (await db.exercises.get(machine.exerciseId))?.kind === 'cardio';
}

/** 推奨値で予定セットを作る */
async function plannedSets(machine: Machine, entryId: string, sessionId: string, startedAt: number, condition: number | undefined): Promise<SetRecord[]> {
  const prefs = await getPrefs();
  const common = { entryId, sessionId, machineId: machine.id, unit: unitOf(machine), done: false };
  if (await isCardioMachine(machine)) {
    const h = await machineHistory(machine.id, startedAt, sessionId);
    return [{ id: uid(), ...common, index: 0, minutes: h.lastSets[0]?.minutes ?? 10 }];
  }
  const rec = await recommendFor(machine, startedAt, prefs, condition, sessionId);
  const n = rec.sets ? Math.min(Math.max(rec.sets, 2), 5) : prefs.defaultSets;
  return Array.from({ length: n }, (_, i) => ({
    id: uid(),
    ...common,
    index: i,
    plannedWeight: rec.weight,
    plannedReps: rec.reps,
    weight: rec.weight,
  }));
}

/** セッションに種目を追加。planned=true ならメニュー（予定）として記録 */
export async function addEntry(sessionId: string, machineId: string, opts: { planned?: boolean; afterOrder?: number; plannedMachineId?: string; changeReason?: string } = {}) {
  const session = await db.sessions.get(sessionId);
  const machine = await db.machines.get(machineId);
  if (!session || !machine) return;
  const entries = await db.entries.where('sessionId').equals(sessionId).toArray();
  let order = entries.length ? Math.max(...entries.map((e) => e.order)) + 1 : 0;
  if (opts.afterOrder !== undefined) {
    order = opts.afterOrder + 1;
    for (const e of entries) if (e.order >= order) await db.entries.update(e.id, { order: e.order + 1 });
  }
  const entryId = uid();
  const sets = await plannedSets(machine, entryId, sessionId, session.startedAt, session.condition);
  await db.transaction('rw', db.entries, db.sets, async () => {
    await db.entries.add({
      id: entryId,
      sessionId,
      machineId,
      order,
      plannedMachineId: opts.plannedMachineId ?? (opts.planned ? machineId : undefined),
      changeReason: opts.changeReason,
    });
    await db.sets.bulkAdd(sets);
  });
  return entryId;
}

/** ジム内でその種目のマシンを探す（なければ作成） */
export async function machineForExercise(gymId: string, exerciseId: string): Promise<string> {
  const candidates = (await db.machines.where('exerciseId').equals(exerciseId).toArray()).filter((m) => m.gymId === gymId);
  if (candidates.length) {
    // 最近使ったもの・有効なものを優先
    const used = await Promise.all(candidates.map(async (m) => (await machineHistory(m.id, Date.now())).lastDate ?? 0));
    const idx = candidates.map((m, i) => ({ m, t: used[i] })).sort((a, b) => Number(b.m.active) - Number(a.m.active) || b.t - a.t)[0];
    return idx.m.id;
  }
  const ex = await db.exercises.get(exerciseId);
  const id = uid();
  await db.machines.add({ id, exerciseId, name: ex?.name ?? exerciseId, gymId, unit: 'kg', active: true, createdAt: Date.now() });
  return id;
}

/** 種目の候補（直近のセッションの種目。ジムが違っても種目単位で引き継ぐ） */
export async function suggestExerciseIds(): Promise<string[]> {
  const sessions = await db.sessions.where('status').equals('done').reverse().sortBy('startedAt');
  const ids: string[] = [];
  for (const s of sessions.slice(0, 2)) {
    const entries = (await db.entries.where('sessionId').equals(s.id).toArray()).sort((a, b) => a.order - b.order);
    for (const e of entries) {
      if (e.status === 'skipped') continue;
      const m = await db.machines.get(e.machineId);
      if (m && m.active && !ids.includes(m.exerciseId)) ids.push(m.exerciseId);
    }
  }
  return ids;
}

export async function startSession(opts: { condition?: number; availableMinutes?: number; exerciseIds: string[]; gymId: string }) {
  const id = uid();
  const gym = await db.gyms.get(opts.gymId);
  await db.sessions.add({
    id,
    startedAt: Date.now(),
    status: 'active',
    condition: opts.condition,
    availableMinutes: opts.availableMinutes,
    gymId: opts.gymId,
    store: gym?.name,
  });
  for (const ex of opts.exerciseIds) {
    const machineId = await machineForExercise(opts.gymId, ex);
    await addEntry(id, machineId, { planned: true });
  }
  return id;
}

/**
 * 種目を別のマシンに変更（代替）。予定していたマシンは plannedMachineId に残る。
 * 完了済みセットがある場合は元の種目を「中止」にして、代替種目を直後に追加する。
 */
export async function substituteEntry(entryId: string, newMachineId: string, reason?: string) {
  const entry = await db.entries.get(entryId);
  if (!entry || entry.machineId === newMachineId) return;
  const sets = await db.sets.where('entryId').equals(entryId).toArray();
  const planned = entry.plannedMachineId ?? entry.machineId;
  if (sets.some((s) => s.done)) {
    await db.entries.update(entryId, { status: 'aborted', changeReason: reason });
    await db.sets.where('entryId').equals(entryId).and((s) => !s.done).delete();
    return addEntry(entry.sessionId, newMachineId, { afterOrder: entry.order, plannedMachineId: planned, changeReason: reason });
  }
  const session = await db.sessions.get(entry.sessionId);
  const machine = await db.machines.get(newMachineId);
  if (!session || !machine) return;
  const newSets = await plannedSets(machine, entryId, entry.sessionId, session.startedAt, session.condition);
  await db.transaction('rw', db.entries, db.sets, async () => {
    await db.sets.where('entryId').equals(entryId).delete();
    await db.sets.bulkAdd(newSets);
    await db.entries.update(entryId, { machineId: newMachineId, plannedMachineId: entry.plannedMachineId ?? (entry.plannedName ? undefined : entry.machineId), changeReason: reason, status: undefined });
  });
  return entryId;
}

export type EntryState = 'pending' | 'active' | 'done' | 'partial' | 'skipped' | 'aborted';

export const ENTRY_STATE_LABEL: Record<EntryState, string> = {
  pending: '未実施',
  active: '実施中',
  done: '完了',
  partial: '一部実施',
  skipped: 'スキップ',
  aborted: '中止',
};

/** 種目の状態。手動設定（スキップ・中止）以外はセットの完了状況から判定 */
export function entryState(entry: Entry, sets: SetRecord[], sessionActive: boolean): EntryState {
  if (entry.status) return entry.status;
  const done = sets.filter((s) => s.done).length;
  if (done === 0) return 'pending';
  if (done === sets.length) return 'done';
  return sessionActive ? 'active' : 'partial';
}

/** 予定と違うマシンで実施したか */
export const isSubstituted = (e: Entry) => (e.plannedMachineId !== undefined && e.plannedMachineId !== e.machineId) || e.plannedName !== undefined;

export async function deleteSession(sessionId: string) {
  await db.transaction('rw', db.sessions, db.entries, db.sets, async () => {
    await db.sets.where('sessionId').equals(sessionId).delete();
    await db.entries.where('sessionId').equals(sessionId).delete();
    await db.sessions.delete(sessionId);
  });
}

export async function deleteEntry(entryId: string) {
  await db.transaction('rw', db.entries, db.sets, async () => {
    await db.sets.where('entryId').equals(entryId).delete();
    await db.entries.delete(entryId);
  });
}

/** 前のセットの重量・回数をコピーしてセットを追加 */
export async function addSet(entryId: string) {
  const sets = (await db.sets.where('entryId').equals(entryId).toArray()).sort((a, b) => a.index - b.index);
  const lastWork = [...sets].reverse().find((s) => !s.warmup);
  const last = lastWork ?? sets[sets.length - 1];
  const entry = await db.entries.get(entryId);
  if (!entry) return;
  const machine = await db.machines.get(entry.machineId);
  await db.sets.add({
    id: uid(),
    entryId,
    sessionId: entry.sessionId,
    machineId: entry.machineId,
    index: sets.length ? sets[sets.length - 1].index + 1 : 0,
    plannedWeight: last?.plannedWeight,
    plannedReps: last?.plannedReps,
    weight: last?.weight ?? last?.plannedWeight,
    reps: last?.reps,
    minutes: last?.minutes,
    unit: unitOf(machine),
    done: false,
  });
}

export async function moveEntry(sessionId: string, entryId: string, dir: -1 | 1) {
  const entries = (await db.entries.where('sessionId').equals(sessionId).toArray()).sort((a, b) => a.order - b.order);
  const i = entries.findIndex((e) => e.id === entryId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= entries.length) return;
  [entries[i], entries[j]] = [entries[j], entries[i]];
  await db.transaction('rw', db.entries, async () => {
    for (let k = 0; k < entries.length; k++) await db.entries.update(entries[k].id, { order: k });
  });
}

/** 総負荷量(kg) = Σ 重量×回数（完了した本セットのみ。lbはkg換算） */
export function volume(sets: SetRecord[]) {
  return sets.reduce((a, s) => a + (isWorkSet(s) && s.weight && s.reps ? toKg(s.weight, s.unit) * s.reps : 0), 0);
}

/** 重量の候補（選択可能重量 → 刻みから生成）＋過去に使った重量 */
export function weightCandidates(machine: Machine | undefined, current: number | undefined, fallbackStep: number, used: number[] = []): number[] {
  let list: number[];
  if (machine?.weightOptions?.length) list = [...machine.weightOptions];
  else {
    const step = machine?.increment ?? (unitOf(machine) === 'lb' ? 5 : fallbackStep);
    const center0 = current ?? used[used.length - 1];
    // 刻みが不明なら目盛りの基準もわからないので、現在の重量を基準に並べる
    const base = machine?.increment === undefined && center0 !== undefined ? center0 : machine?.minWeight ?? 0;
    const center = center0 ?? base + step * 8;
    const c = Math.round((center - base) / step);
    list = [];
    for (let i = c - 6; i <= c + 6; i++) {
      const w = Math.round((base + i * step) * 100) / 100;
      if (w > 0 && (machine?.maxWeight === undefined || w <= machine.maxWeight) && w >= (machine?.minWeight ?? 0)) list.push(w);
    }
  }
  for (const u of used) if (!list.some((x) => Math.abs(x - u) < 1e-6)) list.push(u);
  if (current !== undefined && !list.some((x) => Math.abs(x - current) < 1e-6)) list.push(current);
  return list.sort((a, b) => a - b);
}

/* ---------- まとめ入力（内部はセット単位で保存） ---------- */

/** 未完了セットの重量・回数をまとめて変更（完了済みセットは変更しない） */
export async function setBulk(entryId: string, patch: { weight?: number; reps?: number }) {
  const sets = await db.sets.where('entryId').equals(entryId).toArray();
  await db.transaction('rw', db.sets, async () => {
    for (const s of sets) if (!s.done && !s.wasDone && !s.warmup) await db.sets.update(s.id, patch);
  });
}

/** 本番セット数を変更（増やす時は直前の本番セットをコピー、減らす時は未完了の本番セットを後ろから削除。準備セットは数えない） */
export async function setPlannedCount(entryId: string, n: number) {
  const sets = (await db.sets.where('entryId').equals(entryId).toArray()).sort((a, b) => a.index - b.index).filter((s) => !s.warmup);
  const kept = (s: SetRecord) => s.done || s.wasDone;
  const done = sets.filter(kept).length;
  const target = Math.max(n, done, 1);
  if (target > sets.length) {
    for (let i = sets.length; i < target; i++) await addSet(entryId);
  } else if (target < sets.length) {
    const removable = sets.filter((s) => !kept(s)).reverse().slice(0, sets.length - target);
    await db.sets.bulkDelete(removable.map((s) => s.id));
  }
}

/** 次の未完了セットを完了にする。完了したセットを返す */
export async function completeNextSet(entryId: string): Promise<SetRecord | undefined> {
  const sets = (await db.sets.where('entryId').equals(entryId).toArray()).sort((a, b) => a.index - b.index);
  const next = sets.find((s) => !s.done);
  if (!next) return undefined;
  const patch: Partial<SetRecord> = { done: true, doneAt: Date.now(), wasDone: true };
  if (next.minutes === undefined && next.reps === undefined) patch.reps = next.plannedReps;
  await db.sets.update(next.id, patch);
  return { ...next, ...patch };
}

export async function setDone(setId: string, done: boolean) {
  const s = await db.sets.get(setId);
  if (!s) return;
  if (!done) return db.sets.update(setId, { done: false, doneAt: undefined, wasDone: true });
  const patch: Partial<SetRecord> = { done: true, doneAt: Date.now(), wasDone: true };
  if (s.minutes === undefined && s.reps === undefined) patch.reps = s.plannedReps;
  return db.sets.update(setId, patch);
}

/** 本番セットの前に準備セット(W)を差し込む。重量は本番の約半分を目安に入れる（あとで変更可） */
export async function addWarmupSet(entryId: string): Promise<string | undefined> {
  const sets = (await db.sets.where('entryId').equals(entryId).toArray()).sort((a, b) => a.index - b.index);
  const entry = await db.entries.get(entryId);
  if (!entry) return;
  const machine = await db.machines.get(entry.machineId);
  // 完了済みセットの後ろ、最初の未完了セットの前に入れる
  const pos = sets.findIndex((s) => !s.done);
  const at = pos < 0 ? sets.length : pos;
  const ref = sets.find((s) => !s.done && !s.warmup) ?? sets.find((s) => !s.warmup);
  const step = machine?.increment;
  let weight = ref?.weight !== undefined ? ref.weight / 2 : undefined;
  if (weight !== undefined && step) weight = Math.max(machine?.minWeight ?? 0, Math.round(weight / step) * step);
  if (weight !== undefined) weight = Math.round(weight * 10) / 10;
  const id = uid();
  await db.transaction('rw', db.sets, async () => {
    for (const s of sets.slice(at)) await db.sets.update(s.id, { index: s.index + 1 });
    await db.sets.add({
      id,
      entryId,
      sessionId: entry.sessionId,
      machineId: entry.machineId,
      index: at < sets.length ? sets[at].index : (sets[sets.length - 1]?.index ?? -1) + 1,
      weight,
      reps: ref?.reps ?? ref?.plannedReps,
      unit: unitOf(machine),
      warmup: true,
      done: false,
    });
  });
  return id;
}

/** メモに書かれた重量（例: 41kg）が記録にない場合に返す */
export function memoWeightMismatch(note: string | undefined, sets: SetRecord[]): number[] {
  if (!note) return [];
  const norm = note.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  const found = [...norm.matchAll(/(\d+(?:\.\d+)?)\s*(?:kg|ｋｇ|キロ|lb)/gi)].map((m) => Number(m[1]));
  const recorded = sets.filter((s) => s.done && s.weight !== undefined).map((s) => s.weight!);
  return [...new Set(found)].filter((w) => !recorded.some((r) => Math.abs(r - w) < 0.05));
}

/** 前回の実績を短く表示（例: 31.5kg×12回×3セット / 25〜31.5kg×12回×2セット） */
export function summarizeSets(sets: SetRecord[], unit = 'kg'): string {
  const work = sets.filter((s) => !s.warmup);
  if (!work.length) return '';
  if (work.every((s) => s.minutes !== undefined)) return work.map((s) => `${s.minutes}分`).join(' / ');
  const ws = work.map((s) => s.weight).filter((w): w is number => w !== undefined);
  const rs = work.map((s) => s.reps).filter((r): r is number => r !== undefined);
  const range = (a: number[], f = (x: number) => `${Math.round(x * 100) / 100}`) => {
    if (!a.length) return '?';
    const mn = Math.min(...a), mx = Math.max(...a);
    return mn === mx ? f(mn) : `${f(mn)}〜${f(mx)}`;
  };
  return `${range(ws)}${unit}×${range(rs)}回×${work.length}セット`;
}
