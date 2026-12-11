import { db, DEFAULT_PREFS, getKV, uid, type Machine, type Prefs, type SetRecord } from '../db';
import { recommend, type Recommendation } from './progression';

export const DAY = 86400000;

export async function getPrefs(): Promise<Prefs> {
  return { ...DEFAULT_PREFS, ...(await getKV<Partial<Prefs>>('prefs', {})) };
}

export interface MachineHistory {
  lastSets: SetRecord[];
  lastDate?: number;
}

/** 指定セッションより前で、そのマシンを使った直近のセッションの完了セット */
export async function machineHistory(machineId: string, beforeTs: number, excludeSessionId?: string): Promise<MachineHistory> {
  const sets = await db.sets.where('machineId').equals(machineId).toArray();
  const sessionIds = [...new Set(sets.map((s) => s.sessionId))].filter((id) => id !== excludeSessionId);
  const sessions = (await db.sessions.bulkGet(sessionIds))
    .filter((s): s is NonNullable<typeof s> => !!s && s.startedAt < beforeTs)
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const s of sessions) {
    const done = sets.filter((x) => x.sessionId === s.id && x.done).sort((a, b) => a.index - b.index);
    if (done.length) return { lastSets: done, lastDate: s.startedAt };
  }
  return { lastSets: [] };
}

export async function recommendFor(machine: Machine, atTs: number, prefs: Prefs, condition?: number, excludeSessionId?: string): Promise<Recommendation & { history: MachineHistory }> {
  const history = await machineHistory(machine.id, atTs, excludeSessionId);
  const rec = recommend({
    lastSets: history.lastSets,
    daysSince: history.lastDate ? Math.floor((atTs - history.lastDate) / DAY) : 0,
    repMin: prefs.repMin,
    repMax: prefs.repMax,
    increment: machine.increment,
    fallbackIncrement: prefs.fallbackIncrement,
    minWeight: machine.minWeight,
    maxWeight: machine.maxWeight,
    condition,
  });
  return { ...rec, history };
}

/** セッションに種目を追加し、推奨値で予定セットを作る */
export async function addEntry(sessionId: string, machineId: string) {
  const session = await db.sessions.get(sessionId);
  const machine = await db.machines.get(machineId);
  if (!session || !machine) return;
  const prefs = await getPrefs();
  const entries = await db.entries.where('sessionId').equals(sessionId).toArray();
  const order = entries.length ? Math.max(...entries.map((e) => e.order)) + 1 : 0;
  const rec = await recommendFor(machine, session.startedAt, prefs, session.condition, sessionId);
  const entryId = uid();
  // 前回の回数が記録されていればそのセット数、なければ初期セット数
  const known = rec.history.lastSets.filter((x) => x.reps !== undefined).length;
  const nSets = known ? Math.min(Math.max(known, 2), 5) : prefs.defaultSets;
  await db.transaction('rw', db.entries, db.sets, async () => {
    await db.entries.add({ id: entryId, sessionId, machineId, order });
    await db.sets.bulkAdd(
      Array.from({ length: nSets }, (_, i) => ({
        id: uid(),
        entryId,
        sessionId,
        machineId,
        index: i,
        plannedWeight: rec.weight,
        plannedReps: rec.reps,
        weight: rec.weight,
        reps: undefined,
        done: false,
      })),
    );
  });
}

/** 前回のメニューをもとに今日のメニューを生成（利用可能時間でざっくり件数を調整） */
export async function suggestMachineIds(availableMinutes?: number): Promise<string[]> {
  const sessions = await db.sessions.where('status').equals('done').reverse().sortBy('startedAt');
  const ids: string[] = [];
  for (const s of sessions.slice(0, 3)) {
    const entries = (await db.entries.where('sessionId').equals(s.id).toArray()).sort((a, b) => a.order - b.order);
    for (const e of entries) if (!ids.includes(e.machineId)) ids.push(e.machineId);
  }
  const machines = await db.machines.bulkGet(ids);
  const active = ids.filter((_, i) => machines[i]?.active);
  // 1種目あたり約10分で見積もり
  const limit = availableMinutes ? Math.max(1, Math.floor(availableMinutes / 10)) : active.length;
  return active.slice(0, limit);
}

export async function startSession(opts: { condition?: number; availableMinutes?: number; machineIds: string[]; store?: string }) {
  const id = uid();
  await db.sessions.add({
    id,
    startedAt: Date.now(),
    status: 'active',
    condition: opts.condition,
    availableMinutes: opts.availableMinutes,
    store: opts.store,
  });
  for (const m of opts.machineIds) await addEntry(id, m);
  return id;
}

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

export async function addSet(entryId: string) {
  const sets = (await db.sets.where('entryId').equals(entryId).toArray()).sort((a, b) => a.index - b.index);
  const last = sets[sets.length - 1];
  const entry = await db.entries.get(entryId);
  if (!entry) return;
  await db.sets.add({
    id: uid(),
    entryId,
    sessionId: entry.sessionId,
    machineId: entry.machineId,
    index: last ? last.index + 1 : 0,
    plannedWeight: last?.plannedWeight,
    plannedReps: last?.plannedReps,
    weight: last?.weight ?? last?.plannedWeight,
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

/** 総負荷量(kg) = Σ 重量×回数（完了セットのみ） */
export function volume(sets: SetRecord[]) {
  return sets.reduce((a, s) => a + (s.done && s.weight && s.reps ? s.weight * s.reps : 0), 0);
}
