import { db, uid, type BodyWeight, type Entry, type Exercise, type Gym, type Machine, type Session, type SetRecord } from '../db';
import { dayToTs } from '../format';

/**
 * 記録の取り込み（ChatGPT等で作成した記録・AI提案の下地）。
 * 取り込み前に内容を検証し、プレビューを利用者が確認してから登録する。
 *
 * 形式:
 * {
 *   "type": "gym-app-records", "version": 1,
 *   "bodyWeights": [{ "date": "2026-12-10", "weight": 110.15, "place": "...", "time": "19:00", "timing": "before" }],
 *   "sessions": [{
 *     "id": "一意なID（重複登録防止）", "date": "2026-12-10", "time": "19:00"(任意), "gym": "ジム名", "gymUnconfirmed": true,
 *     "notes": "...",
 *     "exercises": [{
 *       "exercise": "leg-press（種目IDまたは種目名）", "machine": "マシン名(任意)",
 *       "planned": "予定していた種目・マシン名(任意)", "reason": "変更理由(任意)",
 *       "status": "skipped|aborted(任意)", "note": "...",
 *       "sets": [{ "weight": 58.5, "unit": "kg", "reps": 12, "rir": 2, "warmup": false, "minutes": 10, "note": "..." }]
 *     }]
 *   }]
 * }
 */

export interface ImportSet {
  weight?: number;
  unit?: 'kg' | 'lb';
  reps?: number;
  rir?: number;
  warmup?: boolean;
  minutes?: number;
  distanceKm?: number;
  note?: string;
}
export interface ImportExercise {
  exercise: string;
  machine?: string;
  planned?: string;
  reason?: string;
  status?: 'skipped' | 'aborted';
  note?: string;
  sets?: ImportSet[];
}
export interface ImportSession {
  id?: string;
  date: string;
  time?: string;
  gym: string;
  gymUnconfirmed?: boolean;
  condition?: number;
  notes?: string;
  exercises: ImportExercise[];
}
export interface ImportFile {
  type: 'gym-app-records';
  version: number;
  bodyWeights?: { date: string; weight: number; place?: string; time?: string; timing?: 'before' | 'after' | 'other'; note?: string }[];
  sessions?: ImportSession[];
}

export interface ImportPlan {
  errors: string[];
  warnings: string[];
  gyms: Gym[];
  machines: Machine[];
  sessions: Session[];
  entries: Entry[];
  sets: SetRecord[];
  bodyWeights: BodyWeight[];
  /** 表示用のまとめ */
  summary: { label: string; lines: string[] }[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{1,2}:\d{2}$/;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

export function findExercise(exercises: Exercise[], key: string): Exercise | undefined {
  const k = key.trim().toLowerCase();
  return (
    exercises.find((x) => x.id === k) ??
    exercises.find((x) => x.name.toLowerCase() === k) ??
    exercises.find((x) => x.aliases.some((a) => a.toLowerCase() === k))
  );
}

export function parseImportText(text: string): ImportFile {
  // ```json ... ``` で囲まれていても読めるようにする
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  let obj: unknown;
  try {
    obj = JSON.parse(t);
  } catch {
    throw new Error('JSONとして読み込めませんでした。コピーした内容が途中で切れていないか確認してください');
  }
  const o = obj as Partial<ImportFile>;
  if (!o || o.type !== 'gym-app-records') throw new Error('取り込み用の形式ではありません（"type": "gym-app-records" が必要です）');
  if (o.version !== 1) throw new Error('対応していないバージョンです');
  return o as ImportFile;
}

/** DBの現状と照合して、登録内容を組み立てる（まだ書き込まない） */
export async function buildImportPlan(file: ImportFile): Promise<ImportPlan> {
  const [exercises, gymsDb, machinesDb, sessionsDb, weightsDb] = await Promise.all([
    db.exercises.toArray(),
    db.gyms.toArray(),
    db.machines.toArray(),
    db.sessions.toArray(),
    db.bodyWeights.toArray(),
  ]);
  const plan: ImportPlan = { errors: [], warnings: [], gyms: [], machines: [], sessions: [], entries: [], sets: [], bodyWeights: [], summary: [] };
  const now = Date.now();

  // 体重
  for (const [i, w] of (file.bodyWeights ?? []).entries()) {
    const where = `体重${i + 1}件目`;
    if (!DATE_RE.test(w.date ?? '')) {
      plan.errors.push(`${where}: 日付の形式が不正です（YYYY-MM-DD）`);
      continue;
    }
    if (!num(w.weight) || w.weight < 20 || w.weight > 400) {
      plan.errors.push(`${where}: 体重の値が不正です`);
      continue;
    }
    const existing = weightsDb.find((x) => x.date === w.date);
    if (existing) {
      plan.warnings.push(`${w.date} の体重はすでに記録済み（${existing.weight}kg）のため取り込みません`);
      continue;
    }
    plan.bodyWeights.push({
      id: uid(),
      date: w.date,
      weight: w.weight,
      place: w.place,
      time: w.time && TIME_RE.test(w.time) ? w.time : undefined,
      timing: w.timing,
      note: w.note,
      createdAt: now,
    });
    plan.summary.push({ label: `体重 ${w.date}`, lines: [`${w.weight}kg${w.place ? `（${w.place}）` : ''}`] });
  }

  const gymByName = new Map(gymsDb.map((g) => [g.name, g]));
  const machinePool = [...machinesDb];

  for (const [si, s] of (file.sessions ?? []).entries()) {
    const where = `トレーニング${si + 1}件目`;
    if (!DATE_RE.test(s.date ?? '')) {
      plan.errors.push(`${where}: 日付の形式が不正です（YYYY-MM-DD）`);
      continue;
    }
    if (!s.gym?.trim()) {
      plan.errors.push(`${where}: ジム名がありません`);
      continue;
    }
    const importId = s.id?.trim() || `${s.date}|${s.gym.trim()}`;
    if (sessionsDb.some((x) => x.importId === importId)) {
      plan.warnings.push(`${s.date} のトレーニング（${s.gym}）はすでに取り込み済みのためスキップします`);
      continue;
    }
    if (sessionsDb.some((x) => x.status === 'done' && new Date(x.startedAt).toISOString().slice(0, 10) === s.date && !x.importId)) {
      plan.warnings.push(`${s.date} にはすでに別のトレーニング記録があります（重複していないか確認してください）`);
    }
    let gym = gymByName.get(s.gym.trim());
    if (!gym) {
      gym = { id: uid(), name: s.gym.trim(), unconfirmed: s.gymUnconfirmed || undefined, createdAt: now };
      gymByName.set(gym.name, gym);
      plan.gyms.push(gym);
    }
    const timeKnown = !!s.time && TIME_RE.test(s.time);
    const [hh, mm] = timeKnown ? s.time!.split(':').map(Number) : [12, 0];
    const startedAt = dayToTs(s.date) + (hh * 60 + mm) * 60000;
    const sessionId = uid();
    const session: Session = {
      id: sessionId,
      startedAt,
      status: 'done',
      gymId: gym.id,
      store: gym.name,
      importId,
      timeUnknown: !timeKnown || undefined,
      condition: num(s.condition) && s.condition! >= 1 && s.condition! <= 5 ? s.condition : undefined,
      notes: s.notes,
    };
    const lines: string[] = [];
    let ok = true;
    for (const [ei, e] of (s.exercises ?? []).entries()) {
      const ew = `${where}・種目${ei + 1}（${e.exercise}）`;
      const ex = findExercise(exercises, e.exercise ?? '');
      if (!ex) {
        plan.errors.push(`${ew}: 種目マスターにない種目です`);
        ok = false;
        continue;
      }
      const mName = e.machine?.trim() || ex.name;
      let machine = machinePool.find((m) => m.gymId === gym!.id && m.exerciseId === ex.id && m.name === mName);
      if (!machine) {
        machine = { id: uid(), exerciseId: ex.id, name: mName, gymId: gym.id, unit: e.sets?.find((x) => x.unit)?.unit ?? 'kg', active: true, createdAt: now };
        machinePool.push(machine);
        plan.machines.push(machine);
      }
      const entryId = uid();
      plan.entries.push({
        id: entryId,
        sessionId,
        machineId: machine.id,
        order: ei,
        note: e.note,
        plannedName: e.planned && e.planned !== mName ? e.planned : undefined,
        plannedMachineId: e.planned && e.planned !== mName ? undefined : machine.id,
        changeReason: e.reason,
        status: e.status === 'skipped' || e.status === 'aborted' ? e.status : undefined,
      });
      const setTexts: string[] = [];
      for (const [k, x] of (e.sets ?? []).entries()) {
        const sw = `${ew}・${k + 1}セット目`;
        if (x.weight !== undefined && (!num(x.weight) || x.weight < 0 || x.weight > 1000)) {
          plan.errors.push(`${sw}: 重量が不正です`);
          ok = false;
        }
        if (x.reps !== undefined && (!Number.isInteger(x.reps) || x.reps < 0 || x.reps > 200)) {
          plan.errors.push(`${sw}: 回数が不正です`);
          ok = false;
        }
        if (x.rir !== undefined && (!Number.isInteger(x.rir) || x.rir < 0 || x.rir > 30)) {
          plan.errors.push(`${sw}: 余力が不正です`);
          ok = false;
        }
        if (x.minutes !== undefined && (!num(x.minutes) || x.minutes <= 0 || x.minutes > 600)) {
          plan.errors.push(`${sw}: 時間が不正です`);
          ok = false;
        }
        const rir = x.rir === undefined ? undefined : x.rir >= 10 ? 10 : x.rir >= 6 ? 6 : x.rir;
        plan.sets.push({
          id: uid(),
          entryId,
          sessionId,
          machineId: machine.id,
          index: k,
          weight: x.weight,
          unit: x.weight !== undefined ? (x.unit ?? machine.unit ?? 'kg') : undefined,
          reps: x.reps,
          rir,
          warmup: x.warmup || undefined,
          minutes: x.minutes,
          distanceKm: x.distanceKm,
          note: x.note,
          done: e.status !== 'skipped',
          doneAt: e.status !== 'skipped' ? startedAt : undefined,
        });
        setTexts.push(x.minutes !== undefined ? `${x.minutes}分` : `${x.weight ?? '?'}×${x.reps ?? '?'}${rir !== undefined ? `（余力${rir}）` : ''}`);
      }
      const head = e.status === 'skipped' ? '［スキップ］' : e.status === 'aborted' ? '［中止］' : '';
      const plannedTxt = e.planned && e.planned !== mName ? `（予定: ${e.planned}）` : '';
      lines.push(`${head}${mName}${plannedTxt}: ${setTexts.join(' / ') || 'セットなし'}`);
    }
    if (!ok) continue;
    plan.sessions.push(session);
    plan.summary.push({ label: `トレーニング ${s.date}・${gym.name}${plan.gyms.includes(gym) ? '（新しいジム）' : ''}`, lines });
  }

  // エラーのあるセッションの種目・セットは除外
  const okSessions = new Set(plan.sessions.map((s) => s.id));
  plan.entries = plan.entries.filter((e) => okSessions.has(e.sessionId));
  plan.sets = plan.sets.filter((s) => okSessions.has(s.sessionId));
  const usedMachines = new Set(plan.entries.map((e) => e.machineId));
  plan.machines = plan.machines.filter((m) => usedMachines.has(m.id));
  const usedGyms = new Set(plan.sessions.map((s) => s.gymId));
  plan.gyms = plan.gyms.filter((g) => usedGyms.has(g.id));
  return plan;
}

export async function applyImportPlan(plan: ImportPlan) {
  await db.transaction('rw', [db.gyms, db.machines, db.sessions, db.entries, db.sets, db.bodyWeights], async () => {
    await db.gyms.bulkAdd(plan.gyms);
    await db.machines.bulkAdd(plan.machines);
    await db.sessions.bulkAdd(plan.sessions);
    await db.entries.bulkAdd(plan.entries);
    await db.sets.bulkAdd(plan.sets);
    await db.bodyWeights.bulkAdd(plan.bodyWeights);
  });
}
