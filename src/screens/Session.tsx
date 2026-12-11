import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { BODY_PART_LABEL, db, unitOf, type BodyPart, type Entry, type Exercise, type Machine, type Prefs, type Session, type SetRecord } from '../db';
import type { Nav } from '../App';
import { Icon, Sheet, Stepper, TopBar, toast } from '../components/ui';
import { Illust } from '../components/Illust';
import { MachineForm } from '../components/MachineForm';
import { fmtKg, fmtShortDate, fmtTime } from '../format';
import { DECISION_LABEL, rirLabel } from '../logic/progression';
import {
  addEntry,
  addSet,
  deleteEntry,
  deleteSession,
  ENTRY_STATE_LABEL,
  entryState,
  getPrefs,
  isSubstituted,
  machineForExercise,
  moveEntry,
  recommendFor,
  substituteEntry,
  volume,
  weightCandidates,
  type EntryState,
} from '../logic/workout';
import { setTimerSound, startRest, stopRest } from '../logic/timer';
import { CONDITIONS } from './Home';

const RIR_CHOICES: [number, string][] = [
  [0, '限界'],
  [1, '1'],
  [2, '2'],
  [3, '3'],
  [4, '4'],
  [5, '5'],
  [6, '6〜9'],
  [10, '10+'],
];

const REASONS = ['混雑', '設備がない', '体調・痛み', '重さが合わない', 'その他'];

export function SessionScreen({ id, nav }: { id: string; nav: Nav }) {
  const session = useLiveQuery(() => db.sessions.get(id), [id]);
  const entries = useLiveQuery(() => db.entries.where('sessionId').equals(id).sortBy('order'), [id]);
  const sets = useLiveQuery(() => db.sets.where('sessionId').equals(id).toArray(), [id]);
  const machines = useLiveQuery(() => db.machines.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const gyms = useLiveQuery(() => db.gyms.toArray(), []);
  const prefs = useLiveQuery(() => getPrefs(), []);
  const [open, setOpen] = useState<Set<string> | undefined>(undefined);
  const toggle = (eid: string, on?: boolean) =>
    setOpen((o) => {
      const n = new Set(o);
      if (on ?? !n.has(eid)) n.add(eid);
      else n.delete(eid);
      return n;
    });
  const [adding, setAdding] = useState(false);
  const [menuFor, setMenuFor] = useState<Entry | null>(null);
  const [substituting, setSubstituting] = useState<Entry | null>(null);
  const [gymPick, setGymPick] = useState(false);

  useEffect(() => {
    if (prefs) setTimerSound(prefs.sound);
  }, [prefs]);

  // 最初の未完了種目を開く
  useEffect(() => {
    if (open !== undefined || !entries || !sets) return;
    const first = entries.find((e) => !e.status && sets.some((s) => s.entryId === e.id && !s.done));
    const id0 = first?.id ?? entries[0]?.id;
    setOpen(new Set(id0 ? [id0] : []));
  }, [entries, sets, open]);

  const mMap = useMemo(() => new Map(machines?.map((m) => [m.id, m])), [machines]);
  const xMap = useMemo(() => new Map(exercises?.map((x) => [x.id, x])), [exercises]);

  if (session === undefined || !entries || !sets || !prefs || !machines || !exercises) return null;
  if (session === null) {
    nav.back();
    return null;
  }

  const isActive = session.status === 'active';
  const doneSets = sets.filter((s) => s.done);
  const vol = volume(sets);
  const gym = gyms?.find((g) => g.id === session.gymId);
  const states = entries.map((e) => entryState(e, sets.filter((s) => s.entryId === e.id), isActive));
  const finishedEntries = states.filter((s) => s === 'done' || s === 'skipped' || s === 'aborted' || s === 'partial').length;

  async function finish() {
    const pending = states.filter((s) => s === 'pending').length;
    const msg = pending ? `未実施の種目が${pending}件あります。トレーニングを終了しますか？\n（未実施の予定は実績に含まれません）` : 'トレーニングを終了しますか？';
    if (!confirm(msg)) return;
    await db.sessions.update(id, { status: 'done', endedAt: Date.now() });
    stopRest();
    toast(`おつかれさま！ ${doneSets.length}セット・${Math.round(vol).toLocaleString()}kg`);
    nav.back();
  }

  async function remove() {
    if (!confirm('このトレーニング記録を削除しますか？この操作は元に戻せません。')) return;
    await deleteSession(id);
    nav.back();
  }

  async function setStatus(e: Entry, status: Entry['status']) {
    if (status) {
      const reason = prompt(status === 'skipped' ? 'スキップの理由（空欄可）' : '中止の理由（空欄可）', '') ?? undefined;
      await db.entries.update(e.id, { status, changeReason: reason || e.changeReason });
      toggle(e.id, false);
    } else await db.entries.update(e.id, { status: undefined });
    setMenuFor(null);
  }

  return (
    <div>
      <TopBar
        title={`${fmtShortDate(session.startedAt)}${isActive ? '' : ' の記録'}`}
        onBack={nav.back}
        right={
          <button className="btn ghost small" onClick={remove}>
            削除
          </button>
        }
      />
      <div className="page" style={{ paddingTop: 12 }}>
        <div className="card">
          <div className="row between">
            <button className="row small bold" style={{ color: 'var(--accent)' }} onClick={() => setGymPick(true)}>
              📍 {gym?.name ?? 'ジム未設定'}
            </button>
            <div className="small muted">
              {session.timeUnknown ? '時刻不明' : `${fmtTime(session.startedAt)}〜${session.endedAt ? fmtTime(session.endedAt) : ''}`}
            </div>
          </div>
          <div className="row between" style={{ marginTop: 10 }}>
            <div className="small muted">
              種目 <b className="num" style={{ color: 'var(--text)' }}>{finishedEntries}/{entries.length}</b>
              {'　'}セット <b className="num" style={{ color: 'var(--text)' }}>{doneSets.length}/{sets.length}</b>
            </div>
            <div className="small muted">
              総負荷 <b className="num" style={{ color: 'var(--text)' }}>{Math.round(vol).toLocaleString()}</b>kg
            </div>
          </div>
          <div className="progress" style={{ marginTop: 8 }}>
            <div style={{ width: `${sets.length ? (doneSets.length / sets.length) * 100 : 0}%` }} />
          </div>
          <div className="chips" style={{ marginTop: 10 }}>
            {CONDITIONS.map((c) => (
              <button
                key={c.v}
                className={`chip ${session.condition === c.v ? 'on' : ''}`}
                style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                onClick={() => db.sessions.update(session.id, { condition: session.condition === c.v ? undefined : c.v })}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {entries.length === 0 && <div className="empty">「＋ 種目」から追加しましょう</div>}

        <div className="stack" style={{ marginTop: 12 }}>
          {entries.map((e, i) => {
            const machine = mMap.get(e.machineId);
            return (
              <EntryCard
                key={e.id}
                index={i}
                entry={e}
                state={states[i]}
                session={session}
                machine={machine}
                exercise={xMap.get(machine?.exerciseId ?? '')}
                plannedLabel={e.plannedName ?? (e.plannedMachineId ? mMap.get(e.plannedMachineId)?.name : undefined)}
                sets={sets.filter((s) => s.entryId === e.id).sort((a, b) => a.index - b.index)}
                prefs={prefs}
                open={!!open?.has(e.id)}
                onToggle={() => toggle(e.id)}
                onMenu={() => setMenuFor(e)}
                onEntryDone={() => {
                  // 完了した種目は余力入力のため開いたまま、次の種目も開く
                  const next = entries.slice(i + 1).find((x) => !x.status && sets.some((s) => s.entryId === x.id && !s.done));
                  if (next) toggle(next.id, true);
                }}
              />
            );
          })}
        </div>

        <label className="field" style={{ marginTop: 20 }}>
          <span>今日のメモ</span>
          <textarea
            defaultValue={session.notes ?? ''}
            placeholder="気づいたこと・混雑・痛みなど"
            onBlur={(e) => db.sessions.update(id, { notes: e.target.value || undefined })}
          />
        </label>
      </div>

      <div className="bottom-actions">
        <div className="inner">
          <button className="btn lg grow" onClick={() => setAdding(true)}>
            ＋ 種目
          </button>
          {isActive ? (
            <button className="btn primary lg grow" onClick={finish}>
              終了する
            </button>
          ) : (
            <button className="btn primary lg grow" onClick={nav.back}>
              閉じる
            </button>
          )}
        </div>
      </div>

      {adding && (
        <AddEntrySheet
          session={session}
          used={entries.map((e) => e.machineId)}
          onClose={() => setAdding(false)}
          onAdded={(eid) => {
            if (eid) toggle(eid, true);
            setAdding(false);
          }}
        />
      )}
      {menuFor && (
        <Sheet title={mMap.get(menuFor.machineId)?.name} onClose={() => setMenuFor(null)}>
          <div className="stack">
            <button
              className="btn block"
              onClick={() => {
                setSubstituting(menuFor);
                setMenuFor(null);
              }}
            >
              🔁 別のマシン・種目に変更
            </button>
            <div className="row">
              <button className="btn grow" onClick={() => moveEntry(id, menuFor.id, -1)}>↑ 上へ</button>
              <button className="btn grow" onClick={() => moveEntry(id, menuFor.id, 1)}>↓ 下へ</button>
            </div>
            {menuFor.status ? (
              <button className="btn block" onClick={() => setStatus(menuFor, undefined)}>
                「{ENTRY_STATE_LABEL[menuFor.status]}」を取り消す
              </button>
            ) : (
              <div className="row">
                <button className="btn grow" onClick={() => setStatus(menuFor, 'skipped')}>スキップ</button>
                <button className="btn grow" onClick={() => setStatus(menuFor, 'aborted')}>途中で中止</button>
              </div>
            )}
            <button
              className="btn block danger"
              onClick={async () => {
                if (!confirm('この種目と記録したセットを削除しますか？\n（予定を残したい場合は「スキップ」を使ってください）')) return;
                await deleteEntry(menuFor.id);
                setMenuFor(null);
              }}
            >
              この種目を削除
            </button>
          </div>
        </Sheet>
      )}
      {substituting && (
        <SubstituteSheet
          entry={substituting}
          session={session}
          onClose={() => setSubstituting(null)}
          onDone={(eid) => {
            setSubstituting(null);
            if (eid) toggle(eid, true);
            toast('変更しました（元の予定は記録に残ります）');
          }}
        />
      )}
      {gymPick && (
        <Sheet title="ジムを変更" onClose={() => setGymPick(false)}>
          {gyms?.map((g) => (
            <button
              key={g.id}
              className="list-item"
              onClick={async () => {
                await db.sessions.update(id, { gymId: g.id, store: g.name });
                setGymPick(false);
              }}
            >
              <div className="grow bold">{g.name}</div>
              {g.id === session.gymId && <span className="badge increase">選択中</span>}
            </button>
          ))}
          <div className="tiny dim" style={{ marginTop: 8 }}>登録済みの種目のマシンは変わりません。マシンを変える場合は各種目の「⋯」→「変更」から。</div>
        </Sheet>
      )}
    </div>
  );
}

const STATE_BADGE: Record<EntryState, string> = {
  pending: '',
  active: 'keep',
  done: 'increase',
  partial: 'decrease',
  skipped: '',
  aborted: 'decrease',
};

function EntryCard(props: {
  index: number;
  entry: Entry;
  state: EntryState;
  session: Session;
  machine?: Machine;
  exercise?: Exercise;
  plannedLabel?: string;
  sets: SetRecord[];
  prefs: Prefs;
  open: boolean;
  onToggle: () => void;
  onMenu: () => void;
  onEntryDone: () => void;
}) {
  const { machine, sets, prefs, session, entry, state, exercise } = props;
  const [weightFor, setWeightFor] = useState<SetRecord | null>(null);
  const rec = useLiveQuery(
    () => (machine ? recommendFor(machine, session.startedAt, prefs, session.condition, session.id) : undefined),
    [machine, session.startedAt, session.condition, session.id, prefs],
  );
  const usedWeights = useLiveQuery(
    async () => (machine ? [...new Set((await db.sets.where('machineId').equals(machine.id).toArray()).filter((s) => s.done && s.weight).map((s) => s.weight!))] : []),
    [machine?.id],
  );
  const cardio = exercise?.kind === 'cardio';
  const done = sets.filter((s) => s.done).length;
  const unit = unitOf(machine);
  const closed = state === 'skipped' || state === 'aborted';

  async function update(s: SetRecord, patch: Partial<SetRecord>) {
    await db.sets.update(s.id, patch);
  }

  async function toggleDone(s: SetRecord) {
    if (s.done) return update(s, { done: false, doneAt: undefined });
    const patch: Partial<SetRecord> = { done: true, doneAt: Date.now() };
    if (!cardio && s.reps === undefined) patch.reps = s.plannedReps;
    await update(s, patch);
    // 次のセットに重量・回数を引き継ぐ（未変更の場合）
    const next = sets.find((x) => x.index > s.index && !x.done);
    if (next && !cardio) {
      const p: Partial<SetRecord> = {};
      if (next.weight === next.plannedWeight && s.weight !== undefined && next.weight !== s.weight) p.weight = s.weight;
      const reps = s.reps ?? s.plannedReps;
      if (next.reps === undefined && reps !== undefined && reps !== next.plannedReps) p.reps = reps;
      if (Object.keys(p).length) await update(next, p);
    }
    const remaining = sets.filter((x) => !x.done && x.id !== s.id).length;
    if (remaining === 0) props.onEntryDone();
    if (!cardio) startRest(prefs.restSeconds);
  }

  async function completeAll() {
    const rest = sets.filter((s) => !s.done);
    if (rest.length === 0) return;
    if (!confirm(`残り${rest.length}セットを、表示中の${cardio ? '時間' : '重量・回数'}で完了にしますか？`)) return;
    for (const s of rest) await update(s, { done: true, doneAt: Date.now(), reps: cardio ? undefined : s.reps ?? s.plannedReps });
    props.onEntryDone();
  }

  const last = rec?.history.lastSets ?? [];
  const fmtSets = (list: SetRecord[], u = unit) =>
    list.map((s) => (s.minutes !== undefined ? `${s.minutes}分` : `${fmtKg(s.weight)}${u}×${s.reps ?? '?'}${s.rir !== undefined ? `（余力${rirLabel(s.rir)}）` : ''}`)).join(' / ');
  const muscles = exercise ? [BODY_PART_LABEL[exercise.bodyPart], ...exercise.primaryMuscles].join('・') : '';

  return (
    <div className={`card entry ${state === 'done' ? 'complete' : ''}`} style={{ opacity: closed ? 0.6 : 1 }}>
      <div className="row" style={{ paddingRight: 10 }}>
        <button className="entry-head grow" onClick={props.onToggle}>
          <div className="illust-box">
            <Illust exerciseId={machine?.exerciseId} size={52} />
          </div>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="entry-name ellipsis">{machine?.name ?? '（削除されたマシン）'}</div>
            <div className="tiny muted ellipsis">{muscles}</div>
            <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
              {state !== 'pending' && <span className={`badge ${STATE_BADGE[state]}`}>{ENTRY_STATE_LABEL[state]}</span>}
              {rec && !cardio && !closed && state !== 'done' && <span className={`badge ${rec.decision}`}>{DECISION_LABEL[rec.decision]}</span>}
              <span className="tiny dim num">{done}/{sets.length}セット</span>
            </div>
          </div>
        </button>
        <div className="col-center">
          <button className={`check sm ${state === 'done' ? 'on' : ''}`} aria-label="この種目を完了" onClick={completeAll} disabled={closed}>
            {Icon.check}
          </button>
          <button className="btn ghost" aria-label="メニュー" onClick={props.onMenu} style={{ color: 'var(--sub)', fontSize: 20, minHeight: 28 }}>
            ⋯
          </button>
        </div>
      </div>

      {(isSubstituted(entry) || entry.changeReason) && (
        <div className="tiny" style={{ padding: '0 14px 8px', color: 'var(--down)' }}>
          {isSubstituted(entry) && props.plannedLabel ? `予定: ${props.plannedLabel} → 変更` : ''}
          {entry.changeReason ? `（理由: ${entry.changeReason}）` : ''}
        </div>
      )}

      {props.open && !closed && (
        <div className="entry-body">
          <div className="rec">
            <div>
              前回{rec?.history.lastDate ? `（${fmtShortDate(rec.history.lastDate)}）` : ''}: <b className="num">{last.length ? fmtSets(last) : 'なし'}</b>
            </div>
            {rec && !cardio && (
              <div style={{ marginTop: 4 }}>
                今回のおすすめ:{' '}
                <b className="num">
                  {rec.weight !== undefined ? `${fmtKg(rec.weight)}${unit}` : '—'} × {rec.reps}回{rec.sets ? ` × ${rec.sets}セット` : ''}
                </b>
                <div className="tiny" style={{ marginTop: 2 }}>{rec.reason}</div>
              </div>
            )}
            {rec?.reference && (
              <div className="tiny" style={{ marginTop: 6, color: 'var(--dim)' }}>
                参考（別マシン: {rec.reference.machine.name}
                {rec.reference.gymName ? `・${rec.reference.gymName}` : ''} {fmtShortDate(rec.reference.date)}）: {fmtSets(rec.reference.sets, unitOf(rec.reference.machine))}
                <br />
                ※マシンが違うと重さの感じ方も変わるため、おすすめ重量には使っていません
              </div>
            )}
            {machine?.seatNotes && <div style={{ marginTop: 4 }}>シート: <b>{machine.seatNotes}</b></div>}
          </div>

          {cardio ? (
            <>
              <div className="set-head tiny dim">
                <span />
                <span className="center" style={{ gridColumn: 'span 2' }}>時間（分）</span>
                <span className="center">完了</span>
              </div>
              {sets.map((s) => (
                <div key={s.id} className={`set ${s.done ? 'done' : ''}`}>
                  <div className="set-idx">{s.index + 1}</div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <Stepper value={s.minutes} step={1} onChange={(v) => update(s, { minutes: v })} />
                  </div>
                  <button className={`check ${s.done ? 'on' : ''}`} aria-label="完了" onClick={() => toggleDone(s)}>
                    {Icon.check}
                  </button>
                </div>
              ))}
            </>
          ) : (
            <>
              <div className="set-head tiny dim">
                <span />
                <span className="center">重量 {unit}</span>
                <span className="center">回数</span>
                <span className="center">完了</span>
              </div>
              {sets.map((s) => (
                <div key={s.id}>
                  <div className={`set ${s.done ? 'done' : ''} ${s.warmup ? 'warm' : ''}`}>
                    <button className="set-idx" aria-label="ウォームアップ切替" onClick={() => update(s, { warmup: !s.warmup })}>
                      {s.warmup ? 'W' : s.index + 1}
                    </button>
                    <button className="weight-btn num" onClick={() => setWeightFor(s)}>
                      {s.weight !== undefined ? fmtKg(s.weight) : '—'}
                      <span className="tiny dim">{unit}</span>
                    </button>
                    <Stepper value={s.reps ?? (s.done ? undefined : s.plannedReps)} step={1} onChange={(v) => update(s, { reps: v })} />
                    <button className={`check ${s.done ? 'on' : ''}`} aria-label="セット完了" onClick={() => toggleDone(s)}>
                      {Icon.check}
                    </button>
                  </div>
                  {s.done && !s.warmup && (
                    <div className="rir-row">
                      <span className="lbl">余力</span>
                      {RIR_CHOICES.map(([v, label]) => (
                        <button key={v} className={`rir ${s.rir === v ? 'on' : ''}`} onClick={() => update(s, { rir: s.rir === v ? undefined : v })}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn sm grow" onClick={() => addSet(entry.id)}>
              ＋ セット追加
            </button>
            {sets.length > 0 && (
              <button
                className="btn sm"
                onClick={() => {
                  const lastSet = sets[sets.length - 1];
                  if (lastSet.done && !confirm('完了済みのセットを削除しますか？')) return;
                  void db.sets.delete(lastSet.id);
                }}
              >
                − 最後のセット
              </button>
            )}
          </div>
          <input
            className="note-input"
            defaultValue={entry.note ?? ''}
            placeholder="この種目のメモ（フォーム・痛みなど）"
            onBlur={(e) => db.entries.update(entry.id, { note: e.target.value || undefined })}
          />
          {!cardio && (
            <div className="tiny dim" style={{ marginTop: 8 }}>
              余力＝セット終了時に「あと何回できたか」（限界＝もう1回もできない）。2〜3回が目安です。番号をタップするとウォームアップ（W）になります。
              {!machine?.increment && !machine?.weightOptions?.length && ' 重量刻みが未設定です（設定 → マシン管理）。'}
            </div>
          )}
        </div>
      )}

      {weightFor && (
        <WeightSheet
          set={weightFor}
          unit={unit}
          step={machine?.increment ?? (unit === 'lb' ? 5 : prefs.fallbackIncrement)}
          candidates={weightCandidates(machine, weightFor.weight, prefs.fallbackIncrement, usedWeights ?? [])}
          onClose={() => setWeightFor(null)}
          onPick={async (w, forward) => {
            await update(weightFor, { weight: w });
            if (forward) for (const x of sets) if (x.index > weightFor.index && !x.done) await update(x, { weight: w });
            setWeightFor(null);
          }}
        />
      )}
    </div>
  );
}

function WeightSheet(props: {
  set: SetRecord;
  unit: string;
  step: number;
  candidates: number[];
  onClose: () => void;
  onPick: (w: number | undefined, forward: boolean) => void;
}) {
  const [w, setW] = useState<number | undefined>(props.set.weight);
  const [forward, setForward] = useState(true);
  return (
    <Sheet title={`${props.set.index + 1}セット目の重量（${props.unit}）`} onClose={props.onClose}>
      <Stepper value={w} step={props.step} decimal onChange={setW} />
      <div className="weight-grid">
        {props.candidates.map((c) => (
          <button key={c} className={`chip num ${w !== undefined && Math.abs(c - w) < 1e-6 ? 'on' : ''}`} onClick={() => props.onPick(c, forward)}>
            {fmtKg(c)}
          </button>
        ))}
      </div>
      <button className="list-item" onClick={() => setForward((v) => !v)}>
        <div className="grow small">このあとの未完了セットにも反映</div>
        <div className={`chip ${forward ? 'on' : ''}`} style={{ display: 'grid', placeItems: 'center' }}>{forward ? 'ON' : 'OFF'}</div>
      </button>
      <button className="btn primary lg block" style={{ marginTop: 12 }} onClick={() => props.onPick(w, forward)}>
        決定
      </button>
    </Sheet>
  );
}

function MachineList(props: { machines: Machine[]; exMap: Map<string, Exercise>; used?: string[]; onPick: (m: Machine) => void }) {
  return (
    <>
      {props.machines.map((m) => {
        const x = props.exMap.get(m.exerciseId);
        return (
          <button key={m.id} className="list-item" onClick={() => props.onPick(m)}>
            <Illust exerciseId={m.exerciseId} size={40} />
            <div className="grow">
              <div className="bold">{m.name}</div>
              <div className="tiny muted">
                {x ? BODY_PART_LABEL[x.bodyPart] : ''}
                {m.maker ? ` ・ ${[m.maker, m.series].filter(Boolean).join(' ')}` : ''}
                {props.used?.includes(m.id) ? ' ・ 追加済み' : ''}
              </div>
            </div>
            {Icon.chevron}
          </button>
        );
      })}
    </>
  );
}

function ExercisePicker(props: { onPick: (x: Exercise) => void; query: string }) {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const [part, setPart] = useState<BodyPart | null>(null);
  const q = props.query.trim().toLowerCase();
  const list = (exercises ?? []).filter(
    (x) => (!part || x.bodyPart === part) && (!q || [x.name, ...x.aliases].some((t) => t.toLowerCase().includes(q))),
  );
  return (
    <>
      <div className="chips" style={{ margin: '4px 0 6px' }}>
        <button className={`chip ${part === null ? 'on' : ''}`} onClick={() => setPart(null)}>すべて</button>
        {(Object.keys(BODY_PART_LABEL) as BodyPart[]).map((p) => (
          <button key={p} className={`chip ${part === p ? 'on' : ''}`} onClick={() => setPart(p)}>
            {BODY_PART_LABEL[p]}
          </button>
        ))}
      </div>
      {list.map((x) => (
        <button key={x.id} className="list-item" onClick={() => props.onPick(x)}>
          <Illust exerciseId={x.id} size={40} />
          <div className="grow">
            <div className="bold">{x.name}</div>
            {x.aliases.length > 0 && <div className="tiny dim ellipsis">{x.aliases.join('・')}</div>}
          </div>
        </button>
      ))}
    </>
  );
}

function AddEntrySheet(props: { session: Session; used: string[]; onClose: () => void; onAdded: (entryId?: string) => void }) {
  const machines = useLiveQuery(() => db.machines.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const exMap = new Map(exercises?.map((x) => [x.id, x]));
  const gymId = props.session.gymId;

  async function pick(machineId: string) {
    props.onAdded(await addEntry(props.session.id, machineId));
  }

  if (creating) {
    return (
      <Sheet title="新しいマシンを登録" onClose={props.onClose}>
        <MachineForm defaultGymId={gymId} onSaved={(m) => pick(m.id)} />
      </Sheet>
    );
  }

  const ql = q.trim().toLowerCase();
  const list = (machines ?? [])
    .filter((m) => m.gymId === gymId && m.active)
    .filter((m) => {
      if (!ql) return true;
      const x = exMap.get(m.exerciseId);
      return [m.name, m.maker, m.series, x?.name, ...(x?.aliases ?? [])].some((t) => t?.toLowerCase().includes(ql));
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ja'));

  return (
    <Sheet title="種目を追加" onClose={props.onClose}>
      <input placeholder="検索（種目名・マシン名・メーカー）" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.length > 0 && (
        <>
          <div className="section-title">このジムのマシン</div>
          <MachineList machines={list} exMap={exMap} used={props.used} onPick={(m) => pick(m.id)} />
        </>
      )}
      <div className="section-title">種目から追加（このジムのマシンとして自動登録）</div>
      <ExercisePicker
        query={q}
        onPick={async (x) => {
          if (!gymId) return alert('先にジムを選んでください');
          pick(await machineForExercise(gymId, x.id));
        }}
      />
      <button className="btn block" style={{ marginTop: 12 }} onClick={() => setCreating(true)}>
        メーカーなどを指定して登録
      </button>
    </Sheet>
  );
}

function SubstituteSheet(props: { entry: Entry; session: Session; onClose: () => void; onDone: (entryId?: string) => void }) {
  const machines = useLiveQuery(() => db.machines.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const [reason, setReason] = useState<string | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);
  const exMap = new Map(exercises?.map((x) => [x.id, x]));
  const current = machines?.find((m) => m.id === props.entry.machineId);
  const gymMachines = (machines ?? []).filter((m) => m.gymId === props.session.gymId && m.id !== props.entry.machineId && m.active);
  const same = gymMachines.filter((m) => m.exerciseId === current?.exerciseId);
  const cur = exMap.get(current?.exerciseId ?? '');
  const sameParts = gymMachines.filter((m) => m.exerciseId !== current?.exerciseId && exMap.get(m.exerciseId)?.bodyPart === cur?.bodyPart);

  async function go(machineId: string) {
    props.onDone(await substituteEntry(props.entry.id, machineId, reason));
  }

  return (
    <Sheet title="別のマシン・種目に変更" onClose={props.onClose}>
      <div className="small muted">変更理由</div>
      <div className="chips" style={{ margin: '6px 0 4px' }}>
        {REASONS.map((r) => (
          <button key={r} className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(reason === r ? undefined : r)}>
            {r}
          </button>
        ))}
      </div>
      {same.length > 0 && (
        <>
          <div className="section-title">同じ種目の別マシン</div>
          <MachineList machines={same} exMap={exMap} onPick={(m) => go(m.id)} />
        </>
      )}
      {sameParts.length > 0 && (
        <>
          <div className="section-title">同じ部位の種目（{cur ? BODY_PART_LABEL[cur.bodyPart] : ''}）</div>
          <MachineList machines={sameParts} exMap={exMap} onPick={(m) => go(m.id)} />
        </>
      )}
      <div className="section-title">種目から選ぶ（このジムに自動登録）</div>
      {showAll ? (
        <ExercisePicker
          query=""
          onPick={async (x) => {
            if (!props.session.gymId) return;
            go(await machineForExercise(props.session.gymId, x.id));
          }}
        />
      ) : (
        <button className="btn block" onClick={() => setShowAll(true)}>
          種目一覧を表示
        </button>
      )}
    </Sheet>
  );
}
