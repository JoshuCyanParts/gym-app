import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { BODY_PART_LABEL, db, uid, unitOf, type BodyPart, type Entry, type Exercise, type Machine, type Prefs, type Session, type SetRecord } from '../db';
import type { Nav } from '../App';
import { Icon, Sheet, Stepper, TopBar, toast } from '../components/ui';
import { Illust } from '../components/Illust';
import { resizeImage, Thumb } from '../components/Thumb';
import { MachineForm } from '../components/MachineForm';
import { fmtKg, fmtShortDate, fmtTime, isoDay } from '../format';
import { DECISION_LABEL, rirLabel } from '../logic/progression';
import {
  addEntry,
  addSet,
  completeNextSet,
  deleteEntry,
  deleteSession,
  ENTRY_STATE_LABEL,
  entryState,
  getPrefs,
  isSubstituted,
  machineForExercise,
  moveEntry,
  recommendFor,
  addWarmupSet,
  memoWeightMismatch,
  setBulk,
  setDone,
  setPlannedCount,
  substituteEntry,
  summarizeSets,
  weightCandidates,
  type EntryState,
} from '../logic/workout';
import { FATIGUE, summarize, summaryText, type SummaryEntry } from '../logic/summary';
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
  const day = session ? isoDay(session.startedAt) : '';
  const bodyWeight = useLiveQuery(() => (day ? db.bodyWeights.where('date').equals(day).first() : undefined), [day]);
  const [adding, setAdding] = useState(false);
  const [menuFor, setMenuFor] = useState<Entry | null>(null);
  const [substituting, setSubstituting] = useState<Entry | null>(null);
  const [gymPick, setGymPick] = useState(false);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    if (prefs) setTimerSound(prefs.sound);
  }, [prefs]);

  const mMap = useMemo(() => new Map(machines?.map((m) => [m.id, m])), [machines]);
  const xMap = useMemo(() => new Map(exercises?.map((x) => [x.id, x])), [exercises]);

  if (session === undefined || !entries || !sets || !prefs || !machines || !exercises) return null;
  if (session === null) {
    nav.back();
    return null;
  }

  const isActive = session.status === 'active';
  const doneSets = sets.filter((s) => s.done);
  const gym = gyms?.find((g) => g.id === session.gymId);
  const states = entries.map((e) => entryState(e, sets.filter((s) => s.entryId === e.id), isActive));
  const finishedEntries = states.filter((s) => s === 'done').length;

  const items: SummaryEntry[] = entries.map((e) => {
    const m = mMap.get(e.machineId);
    return {
      entry: e,
      name: m?.name ?? '?',
      plannedName: e.plannedName ?? (e.plannedMachineId ? mMap.get(e.plannedMachineId)?.name : undefined),
      cardio: xMap.get(m?.exerciseId ?? '')?.kind === 'cardio',
      unit: unitOf(m),
      sets: sets.filter((s) => s.entryId === e.id).sort((a, b) => a.index - b.index),
    };
  });

  async function remove() {
    if (!confirm('このトレーニング記録を削除しますか？この操作は元に戻せません。')) return;
    await deleteSession(id);
    nav.back();
  }

  async function setStatus(e: Entry, status: Entry['status']) {
    if (status) {
      const reason = prompt(status === 'skipped' ? 'スキップの理由（空欄可）' : '中止の理由（空欄可）', '') ?? undefined;
      await db.entries.update(e.id, { status, changeReason: reason || e.changeReason });
    } else await db.entries.update(e.id, { status: undefined });
    setMenuFor(null);
  }

  async function saveBodyWeight(v?: number) {
    if (v === undefined) return;
    if (v < 20 || v > 400) return toast('体重の値を確認してください');
    if (bodyWeight) await db.bodyWeights.update(bodyWeight.id, { weight: v });
    else await db.bodyWeights.add({ id: uid(), date: day, weight: v, place: gym?.name, createdAt: Date.now() });
    toast('体重を記録しました');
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
      <div className="page session-page">
        <div className="card session-head">
          <div className="row between">
            <button className="row small bold ellipsis" style={{ color: 'var(--accent)', maxWidth: '62%' }} onClick={() => setGymPick(true)}>
              📍 {gym?.name ?? 'ジム未設定'}
            </button>
            <div className="small muted">{session.timeUnknown ? '時刻不明' : `${fmtTime(session.startedAt)}〜${session.endedAt ? fmtTime(session.endedAt) : ''}`}</div>
          </div>
          <div className="head-grid">
            <label className="bw-field">
              <span className="tiny muted">今日の体重</span>
              <span className="row" style={{ gap: 4 }}>
                <BodyWeightInput value={bodyWeight?.weight} onSave={saveBodyWeight} />
                <span className="tiny muted">kg</span>
              </span>
            </label>
            <div>
              <div className="tiny muted">完了</div>
              <div className="bold num">
                {finishedEntries}/{entries.length}<span className="tiny muted">種目</span>　{doneSets.length}/{sets.length}
                <span className="tiny muted">セット</span>
              </div>
            </div>
          </div>
          <div className="progress" style={{ marginTop: 8 }}>
            <div style={{ width: `${sets.length ? (doneSets.length / sets.length) * 100 : 0}%` }} />
          </div>
          <div className="chips cond-chips">
            {CONDITIONS.map((c) => (
              <button
                key={c.v}
                className={`chip ${session.condition === c.v ? 'on' : ''}`}
                onClick={() => db.sessions.update(session.id, { condition: session.condition === c.v ? undefined : c.v })}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {entries.length === 0 && <div className="empty">「＋ 種目」から追加しましょう</div>}

        <div className="stack" style={{ marginTop: 10 }}>
          {entries.map((e, i) => {
            const machine = mMap.get(e.machineId);
            return (
              <EntryCard
                key={e.id}
                entry={e}
                state={states[i]}
                session={session}
                machine={machine}
                exercise={xMap.get(machine?.exerciseId ?? '')}
                plannedLabel={items[i].plannedName}
                sets={items[i].sets}
                prefs={prefs}
                onMenu={() => setMenuFor(e)}
                onEntryDone={() => {
                  // 次の未完了の種目へスクロール
                  const next = entries.slice(i + 1).find((x) => !x.status && sets.some((s) => s.entryId === x.id && !s.done));
                  if (next) setTimeout(() => document.getElementById(`entry-${next.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
                }}
              />
            );
          })}
        </div>

        <label className="field" style={{ marginTop: 16 }}>
          <span>今日のメモ</span>
          <textarea
            defaultValue={session.notes ?? ''}
            placeholder="気づいたこと・混雑・痛みなど"
            onBlur={(e) => db.sessions.update(id, { notes: e.target.value || undefined })}
          />
        </label>
      </div>

      <div className="bottom-actions compact">
        <div className="inner">
          <button className="btn grow" onClick={() => setAdding(true)}>
            ＋ 種目
          </button>
          <button className="btn primary grow" onClick={() => setFinishing(true)}>
            {isActive ? '終了する' : 'まとめ・コピー'}
          </button>
        </div>
      </div>

      {finishing && (
        <FinishSheet
          session={session}
          gymName={gym?.name}
          items={items}
          bodyWeight={bodyWeight?.weight}
          machines={mMap}
          prefs={prefs}
          onClose={() => setFinishing(false)}
          onFinished={() => {
            setFinishing(false);
            stopRest();
            nav.back();
          }}
        />
      )}
      {adding && (
        <AddEntrySheet
          session={session}
          used={entries.map((e) => e.machineId)}
          onClose={() => setAdding(false)}
          onAdded={(eid) => {
            setAdding(false);
            if (eid) setTimeout(() => document.getElementById(`entry-${eid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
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
          onDone={() => {
            setSubstituting(null);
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

function BodyWeightInput(props: { value?: number; onSave: (v?: number) => void }) {
  const [text, setText] = useState(props.value === undefined ? '' : String(props.value));
  useEffect(() => {
    setText(props.value === undefined ? '' : String(props.value));
  }, [props.value]);
  return (
    <input
      className="bw-input num"
      inputMode="decimal"
      placeholder="未入力"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const n = Number(text.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
        if (text.trim() && Number.isFinite(n) && n !== props.value) props.onSave(n);
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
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

/** 小さな − 値 + 入力（回数・セット数・分） */
function Mini(props: { label: string; value?: number; suffix: string; min?: number; onChange: (v: number) => void; disabled?: boolean }) {
  const v = props.value;
  const min = props.min ?? 0;
  return (
    <div className="mini">
      <div className="mini-label">{props.label}</div>
      <div className="mini-row">
        <button aria-label={`${props.label}を減らす`} disabled={props.disabled || v === undefined || v <= min} onClick={() => props.onChange(Math.max(min, (v ?? min) - 1))}>
          −
        </button>
        <div className="mini-val num">
          {v ?? '—'}
          <span className="tiny muted">{props.suffix}</span>
        </div>
        <button aria-label={`${props.label}を増やす`} disabled={props.disabled} onClick={() => props.onChange((v ?? min) + 1)}>
          ＋
        </button>
      </div>
    </div>
  );
}

function EntryCard(props: {
  entry: Entry;
  state: EntryState;
  session: Session;
  machine?: Machine;
  exercise?: Exercise;
  plannedLabel?: string;
  sets: SetRecord[];
  prefs: Prefs;
  onMenu: () => void;
  onEntryDone: () => void;
}) {
  const { machine, sets, prefs, session, entry, state, exercise } = props;
  const [detail, setDetail] = useState(false);
  const [showReason, setShowReason] = useState(false);
  const [weightFor, setWeightFor] = useState<SetRecord | 'bulk' | null>(null);
  const [photo, setPhoto] = useState(false);
  const [editing, setEditing] = useState<SetRecord | null>(null);
  const rec = useLiveQuery(
    () => (machine ? recommendFor(machine, session.startedAt, prefs, session.condition, session.id) : undefined),
    [machine, session.startedAt, session.condition, session.id, prefs],
  );
  const usedWeights = useLiveQuery(
    async () => (machine ? [...new Set((await db.sets.where('machineId').equals(machine.id).toArray()).filter((s) => s.done && s.weight).map((s) => s.weight!))] : []),
    [machine?.id],
  );
  const cardio = exercise?.kind === 'cardio';
  const doneSets = sets.filter((s) => s.done);
  const pending = sets.filter((s) => !s.done);
  const unit = unitOf(machine);
  const closed = state === 'skipped' || state === 'aborted';
  const complete = sets.length > 0 && pending.length === 0;

  // まとめ表示する値（未完了セット、なければ最後のセット）
  const work = sets.filter((s) => !s.warmup);
  const warm = sets.filter((s) => s.warmup);
  const workPending = work.filter((s) => !s.done);
  const basis = workPending.length ? workPending : work.length ? work.slice(-1) : sets.slice(-1);
  const workNo = (s: SetRecord) => work.indexOf(s) + 1;
  const weights = [...new Set(basis.map((s) => s.weight))];
  const bulkWeight = weights.length === 1 ? weights[0] : undefined;
  const mixedWeight = weights.length > 1;
  const repsOf = (s: SetRecord) => s.reps ?? s.plannedReps;
  const reps = [...new Set(basis.map(repsOf))];
  const bulkReps = reps.length === 1 ? reps[0] : undefined;
  const lastDone = [...doneSets].reverse().find((s) => !s.warmup);

  async function afterComplete(remainingAfter: number) {
    if (remainingAfter === 0) props.onEntryDone();
    if (!cardio) startRest(prefs.restSeconds);
  }

  async function completeNext() {
    const s = await completeNextSet(entry.id);
    if (s) await afterComplete(pending.length - 1);
  }

  async function togglePill(s: SetRecord) {
    // 完了済みは確認シートを開く（誤タップで取り消さない）
    if (s.done) return setEditing(s);
    await setDone(s.id, true);
    await afterComplete(pending.length - 1);
  }

  async function toggleAll() {
    if (complete) {
      if (!confirm('この種目のセットをすべて未完了に戻しますか？')) return;
      for (const s of sets) await setDone(s.id, false);
      return;
    }
    if (!confirm(`残り${pending.length}セットを、表示中の${cardio ? '時間' : '重量・回数'}で完了にしますか？`)) return;
    for (const s of pending) await setDone(s.id, true);
    props.onEntryDone();
  }

  const last = rec?.history.lastSets ?? [];
  const lastSummary = summarizeSets(last, unit);
  const muscles = exercise ? [BODY_PART_LABEL[exercise.bodyPart], ...exercise.primaryMuscles].join('・') : '';
  const next = pending[0];
  const nextLabel = !next ? '完了' : next.warmup ? '準備セット 完了' : `${workNo(next)}セット目 完了`;
  const setLabel = (x: SetRecord) => (x.warmup ? `準備セット${warm.length > 1 ? warm.indexOf(x) + 1 : ''}` : `${workNo(x)}セット目`);

  async function addWarmup() {
    const id = await addWarmupSet(entry.id);
    const ns = id ? await db.sets.get(id) : undefined;
    if (ns) setWeightFor(ns);
  }

  return (
    <div id={`entry-${entry.id}`} className={`card entry2 ${complete ? 'complete' : ''} ${closed ? 'closed' : ''}`}>
      <div className="e2-head">
        <button className="photo-box" aria-label="マシンの写真" onClick={() => setPhoto(true)}>
          <Thumb machine={machine} size={84} />
          {!machine?.image && <span className="photo-add">📷</span>}
        </button>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="entry-name ellipsis">{machine?.name ?? '（削除されたマシン）'}</div>
          <div className="tiny muted ellipsis">{muscles}</div>
          <div className="tiny e2-last">
            前回{rec?.history.lastDate ? `(${fmtShortDate(rec.history.lastDate)})` : ''}: <b className="num">{lastSummary || 'なし'}</b>
          </div>
        </div>
        <div className="col-center">
          <button className={`check sm ${complete ? 'on' : ''}`} aria-label="この種目を完了" onClick={toggleAll} disabled={closed || sets.length === 0}>
            {Icon.check}
          </button>
          <button className="btn ghost" aria-label="メニュー" onClick={props.onMenu} style={{ color: 'var(--sub)', fontSize: 20, minHeight: 26 }}>
            ⋯
          </button>
        </div>
      </div>

      {(isSubstituted(entry) || entry.changeReason || closed) && (
        <div className="tiny e2-note">
          {closed && <span className={`badge ${STATE_BADGE[state]}`} style={{ marginRight: 6 }}>{ENTRY_STATE_LABEL[state]}</span>}
          {isSubstituted(entry) && props.plannedLabel ? `予定: ${props.plannedLabel} → 変更` : ''}
          {entry.changeReason ? `（理由: ${entry.changeReason}）` : ''}
        </div>
      )}

      {!closed && !cardio && (
        <>
          <div className="e2-inputs">
            <button className="w-cell" onClick={() => setWeightFor('bulk')} disabled={complete}>
              <div className="mini-label">重量</div>
              <div className="w-val num">
                {mixedWeight ? '個別' : bulkWeight !== undefined ? fmtKg(bulkWeight) : '—'}
                <span className="tiny muted">{mixedWeight ? '' : unit}</span>
              </div>
            </button>
            <Mini label="回数" value={bulkReps} suffix="回" min={1} disabled={complete} onChange={(v) => setBulk(entry.id, { reps: v })} />
            <Mini label="セット" value={work.length} suffix="" min={Math.max(1, work.filter((x) => x.done || x.wasDone).length)} onChange={(v) => setPlannedCount(entry.id, v)} />
          </div>

          {rec && rec.decision !== 'calibrate' && !complete && (
            <button className="e2-rec tiny" onClick={() => setShowReason((v) => !v)}>
              <span className={`badge ${rec.decision}`}>{DECISION_LABEL[rec.decision]}</span>
              <span>
                おすすめ <b className="num">{rec.weight !== undefined ? `${fmtKg(rec.weight)}${unit}` : '—'}×{rec.reps}回{rec.sets ? `×${rec.sets}セット` : ''}</b>
              </span>
              <span className="dim">{showReason ? '▴' : 'ⓘ'}</span>
            </button>
          )}
          {rec?.decision === 'calibrate' && !complete && (
            <button className="e2-rec tiny" onClick={() => setShowReason((v) => !v)}>
              <span className="badge calibrate">調整</span>
              <span>前回の回数が未記録。前回重量から様子を見て調整</span>
            </button>
          )}
          {showReason && rec && (
            <div className="rec tiny" style={{ margin: '0 12px 8px' }}>
              {rec.reason}
              {rec.reference && (
                <div style={{ marginTop: 4, color: 'var(--dim)' }}>
                  参考（別マシン: {rec.reference.machine.name}
                  {rec.reference.gymName ? `・${rec.reference.gymName}` : ''}）: {summarizeSets(rec.reference.sets, unitOf(rec.reference.machine))}
                  ※マシンが違うため、おすすめには使っていません
                </div>
              )}
              {machine?.seatNotes && <div style={{ marginTop: 4 }}>シート: {machine.seatNotes}</div>}
            </div>
          )}

          <div className="e2-progress">
            <div className="pills">
              {sets.map((s) => (
                <button key={s.id} className={`pill num ${s.done ? 'on' : ''} ${s.warmup ? 'warm' : ''}`} onClick={() => togglePill(s)} aria-label={setLabel(s)}>
                  {s.warmup ? (s.done ? 'W✓' : 'W') : s.done ? '✓' : workNo(s)}
                </button>
              ))}
              {!complete && (
                <button className="pill add-w" onClick={addWarmup} aria-label="準備セットを追加">
                  ＋W
                </button>
              )}
            </div>
            <button className="btn primary done-btn" disabled={complete} onClick={completeNext}>
              {nextLabel}
            </button>
          </div>
          <div className="tiny muted e2-count num">
            {warm.length ? `本番 ${work.filter((x) => x.done).length}/${work.length} ・ 準備 ${warm.filter((x) => x.done).length}/${warm.length}` : `${doneSets.length}/${sets.length}セット完了`}
            {doneSets.length > 0 && <span className="dim">　完了済みはタップで確認・修正</span>}
          </div>

          {lastDone && (
            <div className="rir-row compact">
              <span className="lbl">余力</span>
              {RIR_CHOICES.map(([v, label]) => (
                <button key={v} className={`rir ${lastDone.rir === v ? 'on' : ''}`} onClick={() => db.sets.update(lastDone.id, { rir: lastDone.rir === v ? undefined : v })}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {lastDone && <div className="tiny dim" style={{ padding: '0 12px 4px' }}>↑ {workNo(lastDone)}セット目が終わった時点で、あと何回できそうだったか</div>}
        </>
      )}

      {!closed && cardio && (
        <div className="e2-cardio">
          <Mini
            label="時間"
            value={(pending[0] ?? sets[sets.length - 1])?.minutes}
            suffix="分"
            min={1}
            disabled={complete}
            onChange={(v) => {
              const s = pending[0];
              if (s) void db.sets.update(s.id, { minutes: v });
            }}
          />
          <button className={`btn ${complete ? '' : 'primary'} done-btn`} onClick={() => (complete ? toggleAll() : completeNext())}>
            {complete ? '✓ 完了（取消）' : '完了'}
          </button>
        </div>
      )}

      {!closed && (
        <button className="e2-detail-toggle tiny" onClick={() => setDetail((v) => !v)}>
          {detail ? '▴ 閉じる' : cardio ? '▾ 距離・速度・メモ' : '▾ セットごとに編集・メモ'}
        </button>
      )}

      {detail && !closed && (
        <div className="entry-body">
          {cardio ? (
            sets.map((s) => (
              <div key={s.id} className="cardio-detail">
                <div className="tiny muted">{s.index + 1}回目{s.done ? '（完了）' : ''}</div>
                <div className="grid3">
                  <CardioField label="距離 km" value={s.distanceKm} onChange={(v) => db.sets.update(s.id, { distanceKm: v })} />
                  <CardioField label="速度 km/h" value={s.speedKmh} onChange={(v) => db.sets.update(s.id, { speedKmh: v })} />
                  <CardioField label="傾斜 %" value={s.incline} onChange={(v) => db.sets.update(s.id, { incline: v })} />
                </div>
              </div>
            ))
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
                    <button className="set-idx" aria-label="ウォームアップ切替" onClick={() => db.sets.update(s.id, { warmup: !s.warmup })}>
                      {s.warmup ? 'W' : workNo(s)}
                    </button>
                    <button className="weight-btn num" onClick={() => setWeightFor(s)}>
                      {s.weight !== undefined ? fmtKg(s.weight) : '—'}
                      <span className="tiny dim">{unit}</span>
                    </button>
                    <Stepper value={s.reps ?? (s.done ? undefined : s.plannedReps)} step={1} onChange={(v) => db.sets.update(s.id, { reps: v })} />
                    <button className={`check ${s.done ? 'on' : ''}`} aria-label="セット完了" onClick={() => togglePill(s)}>
                      {Icon.check}
                    </button>
                  </div>
                  {s.done && !s.warmup && (
                    <div className="rir-row">
                      <span className="lbl">余力</span>
                      {RIR_CHOICES.map(([v, label]) => (
                        <button key={v} className={`rir ${s.rir === v ? 'on' : ''}`} onClick={() => db.sets.update(s.id, { rir: s.rir === v ? undefined : v })}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn sm grow" onClick={() => addSet(entry.id)}>＋ セット追加</button>
              </div>
              {last.length > 1 && (
                <div className="tiny muted" style={{ marginTop: 8 }}>
                  前回の詳細: {last.map((s) => `${fmtKg(s.weight)}${unit}×${s.reps ?? '?'}${s.rir !== undefined ? `(余力${rirLabel(s.rir)})` : ''}`).join(' / ')}
                </div>
              )}
              <div className="tiny dim" style={{ marginTop: 6 }}>番号をタップするとウォームアップ（W）になり、集計から外れます。</div>
            </>
          )}
          <input
            className="note-input"
            defaultValue={entry.note ?? ''}
            placeholder="この種目のメモ（フォーム・痛みなど）"
            onBlur={(e) => db.entries.update(entry.id, { note: e.target.value || undefined })}
          />
        </div>
      )}

      {editing && <SetSheet set={sets.find((x) => x.id === editing.id) ?? editing} label={setLabel(editing)} machine={machine} prefs={prefs} cardio={cardio} onClose={() => setEditing(null)} />}
      {photo && machine && <PhotoSheet machine={machine} onClose={() => setPhoto(false)} />}
      {weightFor && (
        <WeightSheet
          title={weightFor === 'bulk' ? `重量（${unit}・未完了の本番セット）` : `${setLabel(weightFor)}の重量（${unit}）`}
          value={weightFor === 'bulk' ? bulkWeight ?? pending[0]?.weight : weightFor.weight}
          lastWeight={last.length ? Math.max(...last.map((s) => s.weight ?? 0)) || undefined : undefined}
          recWeight={rec?.weight}
          step={machine?.increment ?? (unit === 'lb' ? 5 : prefs.fallbackIncrement)}
          candidates={weightCandidates(machine, weightFor === 'bulk' ? bulkWeight ?? pending[0]?.weight : weightFor.weight, prefs.fallbackIncrement, usedWeights ?? [])}
          forwardOption={weightFor !== 'bulk' && !weightFor.warmup}
          onClose={() => setWeightFor(null)}
          onPick={async (w, forward) => {
            if (weightFor === 'bulk') await setBulk(entry.id, { weight: w });
            else {
              await db.sets.update(weightFor.id, { weight: w });
              if (forward && !weightFor.warmup) for (const x of sets) if (x.index > weightFor.index && !x.done && !x.wasDone && !x.warmup) await db.sets.update(x.id, { weight: w });
            }
            setWeightFor(null);
          }}
        />
      )}
    </div>
  );
}

/** 1セットの確認・修正（完了の取り消しもここから） */
function SetSheet(props: { set: SetRecord; label: string; machine?: Machine; prefs: Prefs; cardio: boolean; onClose: () => void }) {
  const { set: s, machine, prefs } = props;
  const unit = unitOf(machine);
  const [weightOpen, setWeightOpen] = useState(false);
  const desc = props.cardio ? `${s.minutes ?? '?'}分` : `${s.weight !== undefined ? fmtKg(s.weight) : '?'}${unit}×${s.reps ?? s.plannedReps ?? '?'}回`;
  return (
    <Sheet title={`${machine?.name ?? ''} ${props.label}`} onClose={props.onClose}>
      <div className="row between" style={{ marginBottom: 10 }}>
        <div className="bold num" style={{ fontSize: 20 }}>{desc}</div>
        <span className={`badge ${s.done ? 'increase' : ''}`}>{s.done ? '完了' : '未完了'}</span>
      </div>
      {props.cardio ? (
        <div className="row between">
          <span className="small muted">時間（分）</span>
          <Stepper value={s.minutes} step={1} onChange={(v) => db.sets.update(s.id, { minutes: v })} />
        </div>
      ) : (
        <>
          <div className="set-edit-grid">
            <div>
              <div className="tiny muted">重量（{unit}）</div>
              <button className="weight-btn num" style={{ width: '100%', minHeight: 48 }} onClick={() => setWeightOpen(true)}>
                {s.weight !== undefined ? fmtKg(s.weight) : '—'}
              </button>
            </div>
            <div>
              <div className="tiny muted">回数</div>
              <Stepper value={s.reps ?? s.plannedReps} step={1} onChange={(v) => db.sets.update(s.id, { reps: v })} />
            </div>
          </div>
          {!s.warmup && (
            <div className="rir-row" style={{ marginTop: 10 }}>
              <span className="lbl">余力</span>
              {RIR_CHOICES.map(([v, label]) => (
                <button key={v} className={`rir ${s.rir === v ? 'on' : ''}`} onClick={() => db.sets.update(s.id, { rir: s.rir === v ? undefined : v })}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="chips" style={{ marginTop: 12 }}>
            <button className={`chip ${!s.warmup ? 'on' : ''}`} onClick={() => db.sets.update(s.id, { warmup: false })}>
              本番セット
            </button>
            <button className={`chip ${s.warmup ? 'on' : ''}`} onClick={() => db.sets.update(s.id, { warmup: true, rir: undefined })}>
              準備セット（W）
            </button>
          </div>
          <div className="tiny dim" style={{ marginTop: 4 }}>準備セットは集計・おすすめ重量の計算に使いません。</div>
        </>
      )}
      {s.done ? (
        <button
          className="btn block"
          style={{ marginTop: 16 }}
          onClick={async () => {
            if (!confirm(`${props.label}（${desc}）を未完了に戻しますか？\n重量・回数はそのまま残ります。`)) return;
            await setDone(s.id, false);
            props.onClose();
          }}
        >
          未完了に戻す
        </button>
      ) : (
        <button
          className="btn primary block"
          style={{ marginTop: 16 }}
          onClick={async () => {
            await setDone(s.id, true);
            props.onClose();
          }}
        >
          完了にする
        </button>
      )}
      <button className="btn ghost block" style={{ marginTop: 6 }} onClick={props.onClose}>
        閉じる
      </button>
      {weightOpen && (
        <WeightSheet
          title={`${props.label}の重量（${unit}）`}
          value={s.weight}
          step={machine?.increment ?? (unit === 'lb' ? 5 : prefs.fallbackIncrement)}
          candidates={weightCandidates(machine, s.weight, prefs.fallbackIncrement, [])}
          forwardOption={false}
          onClose={() => setWeightOpen(false)}
          onPick={async (w) => {
            await db.sets.update(s.id, { weight: w });
            setWeightOpen(false);
          }}
        />
      )}
    </Sheet>
  );
}

function PhotoSheet({ machine, onClose }: { machine: Machine; onClose: () => void }) {
  async function pick(f?: File) {
    if (!f) return;
    try {
      await db.machines.update(machine.id, { image: await resizeImage(f, 480) });
      toast('写真を登録しました');
      onClose();
    } catch {
      toast('画像を読み込めませんでした');
    }
  }
  return (
    <Sheet title={machine.name} onClose={onClose}>
      <div className="photo-large">
        <Thumb machine={machine} size={240} />
      </div>
      <label className="btn primary block" style={{ marginTop: 14 }}>
        {machine.image ? '写真を変更（撮影・アルバム）' : '写真を登録（撮影・アルバム）'}
        <input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      {machine.image && (
        <button
          className="btn block"
          style={{ marginTop: 10 }}
          onClick={async () => {
            if (!confirm('写真を削除してイラストに戻しますか？')) return;
            await db.machines.update(machine.id, { image: undefined });
            onClose();
          }}
        >
          イラストに戻す
        </button>
      )}
      <div className="tiny dim" style={{ marginTop: 10 }}>
        このマシン（{machine.name}）の写真として保存され、次回以降も表示されます。ジムで撮った写真や、ChatGPTなどで作った画像も使えます。写真は端末内とバックアップにだけ保存されます。
      </div>
    </Sheet>
  );
}

function CardioField(props: { label: string; value?: number; onChange: (v?: number) => void }) {
  return (
    <label className="field">
      <span className="tiny">{props.label}</span>
      <input
        className="num"
        inputMode="decimal"
        defaultValue={props.value ?? ''}
        placeholder="—"
        onBlur={(e) => {
          const n = Number(e.target.value);
          props.onChange(e.target.value.trim() && Number.isFinite(n) ? n : undefined);
        }}
      />
    </label>
  );
}

function FinishSheet(props: {
  session: Session;
  gymName?: string;
  items: SummaryEntry[];
  bodyWeight?: number;
  machines: Map<string, Machine>;
  prefs: Prefs;
  onClose: () => void;
  onFinished: () => void;
}) {
  const { session, items } = props;
  const [editing, setEditing] = useState<{ setId: string; label: string; item: SummaryEntry } | null>(null);
  const warnings = items.map((i) => memoWeightMismatch(i.entry.note, i.sets));
  const editingSet = editing ? editing.item.sets.find((x) => x.id === editing.setId) : undefined;
  const isActive = session.status === 'active';
  const sm = summarize(session, items);
  const pendingSets = sm.plannedSets - sm.doneSets;

  async function finish() {
    await db.sessions.update(session.id, { status: 'done', endedAt: Date.now() });
    toast(`おつかれさま！ ${sm.doneSets}セット・${Math.round(sm.volume).toLocaleString()}kg`);
    props.onFinished();
  }

  async function copy() {
    const text = summaryText({ session, gymName: props.gymName, items, bodyWeight: props.bodyWeight });
    try {
      await navigator.clipboard.writeText(text);
      toast('コピーしました。ChatGPT・Claudeに貼り付けて相談できます');
    } catch {
      alert(text);
    }
  }

  return (
    <Sheet title={isActive ? 'トレーニングを終了' : 'トレーニングのまとめ'} onClose={props.onClose}>
      <div className="stats">
        <div className="stat">
          <div className="v num">{sm.doneEntries}/{sm.totalEntries}</div>
          <div className="l">完了種目</div>
        </div>
        <div className="stat">
          <div className="v num">{sm.doneSets}/{sm.plannedSets}</div>
          <div className="l">完了セット</div>
        </div>
        <div className="stat">
          <div className="v num">{sm.minutes ?? '—'}</div>
          <div className="l">時間(分)</div>
        </div>
      </div>
      <div className="tiny muted" style={{ margin: '8px 2px' }}>
        総負荷 {Math.round(sm.volume).toLocaleString()}kg ・ 体重 {props.bodyWeight !== undefined ? `${fmtKg(props.bodyWeight)}kg` : '未入力'}
      </div>
      <div className="section-title" style={{ marginTop: 14 }}>実績の確認（タップで修正）</div>
      <div className="card" style={{ padding: '4px 12px' }}>
        {items.map((i, n) => {
          const touched = i.sets.some((x) => x.done);
          const workSets = i.sets.filter((x) => !x.warmup);
          return (
            <div key={i.entry.id} className="sum-line">
              <div className="row between">
                <div className="small bold ellipsis">{i.name}</div>
                {!touched && <div className="tiny muted">{entryLineShort(i)}</div>}
              </div>
              {touched &&
                i.sets.map((x) => {
                  const label = x.warmup ? '準備' : `${workSets.indexOf(x) + 1}`;
                  const full = x.warmup ? '準備セット' : `${label}セット目`;
                  return (
                    <button key={x.id} className={`review-row num ${x.done ? '' : 'undone'}`} onClick={() => setEditing({ setId: x.id, label: full, item: i })}>
                      <span className={`review-idx ${x.warmup ? 'warm' : ''}`}>{x.warmup ? 'W' : label}</span>
                      <span className="grow">
                        {i.cardio
                          ? `${x.minutes ?? '?'}分`
                          : `${x.weight !== undefined ? fmtKg(x.weight) : '?'}${i.unit} × ${x.reps ?? x.plannedReps ?? '?'}回`}
                        {x.rir !== undefined && !x.warmup && <span className="tiny muted">　余力{rirLabel(x.rir)}</span>}
                      </span>
                      <span className="tiny">{x.done ? '✓' : '未完了（記録しない）'}</span>
                    </button>
                  );
                })}
              {warnings[n].length > 0 && (
                <div className="tiny warn-line">
                  ⚠ メモの「{warnings[n].map((w) => `${fmtKg(w)}kg`).join('・')}」が記録にありません。必要なら上の行をタップして直してください。
                </div>
              )}
            </div>
          );
        })}
      </div>
      {editing && editingSet && (
        <SetSheet
          set={editingSet}
          label={editing.label}
          machine={props.machines.get(editing.item.entry.machineId)}
          prefs={props.prefs}
          cardio={editing.item.cardio}
          onClose={() => setEditing(null)}
        />
      )}
      {pendingSets > 0 && isActive && <div className="tiny" style={{ color: 'var(--down)', margin: '8px 2px' }}>未完了の{pendingSets}セットは実績に含まれません（予定として残ります）。</div>}
      <div className="section-title">終わってみて疲労感は？</div>
      <div className="chips">
        {FATIGUE.map((f) => (
          <button key={f.v} className={`chip ${session.fatigue === f.v ? 'on' : ''}`} onClick={() => db.sessions.update(session.id, { fatigue: session.fatigue === f.v ? undefined : f.v })}>
            {f.label}
          </button>
        ))}
      </div>
      <label className="field" style={{ marginTop: 14 }}>
        <span>感想・メモ</span>
        <textarea defaultValue={session.notes ?? ''} placeholder="例: 種目を増やしたい、肩が少し痛い" onBlur={(e) => db.sessions.update(session.id, { notes: e.target.value || undefined })} />
      </label>
      <button className="btn block" style={{ marginTop: 14 }} onClick={copy}>
        AI相談用にコピー
      </button>
      {isActive && (
        <button className="btn primary lg block" style={{ marginTop: 10 }} onClick={finish}>
          保存して終了
        </button>
      )}
    </Sheet>
  );
}

function entryLineShort(i: SummaryEntry) {
  const st = entryState(i.entry, i.sets, false);
  if (st === 'skipped') return 'スキップ';
  const done = i.sets.filter((s) => s.done);
  if (!done.length) return '未実施';
  const base = summarizeSets(done, i.unit) || done.map((s) => `${s.minutes}分`).join('/');
  return st === 'done' ? base : `${base}（${ENTRY_STATE_LABEL[st]}）`;
}

function WeightSheet(props: {
  title: string;
  value?: number;
  lastWeight?: number;
  recWeight?: number;
  step: number;
  candidates: number[];
  forwardOption: boolean;
  onClose: () => void;
  onPick: (w: number | undefined, forward: boolean) => void;
}) {
  const [w, setW] = useState<number | undefined>(props.value);
  const [text, setText] = useState(props.value === undefined ? '' : String(props.value));
  const [forward, setForward] = useState(true);
  const commitText = () => {
    const n = Number(text.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
    return text.trim() && Number.isFinite(n) && n >= 0 ? n : w;
  };
  return (
    <Sheet title={props.title} onClose={props.onClose}>
      <div className="row">
        <input
          className="w-input num"
          inputMode="decimal"
          value={text}
          placeholder="重量を入力"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (Number.isFinite(n)) setW(n);
          }}
        />
        <button className="btn primary" style={{ minWidth: 88 }} onClick={() => props.onPick(commitText(), forward)}>
          決定
        </button>
      </div>
      <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
        {props.lastWeight !== undefined && (
          <button className="chip" onClick={() => props.onPick(props.lastWeight, forward)}>
            前回 {fmtKg(props.lastWeight)}
          </button>
        )}
        {props.recWeight !== undefined && (
          <button className="chip" onClick={() => props.onPick(props.recWeight, forward)}>
            おすすめ {fmtKg(props.recWeight)}
          </button>
        )}
      </div>
      <div className="weight-grid">
        {props.candidates.map((c) => (
          <button key={c} className={`chip num ${w !== undefined && Math.abs(c - w) < 1e-6 ? 'on' : ''}`} onClick={() => props.onPick(c, forward)}>
            {fmtKg(c)}
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <span className="tiny dim">微調整</span>
        <button
          className="btn sm"
          onClick={() => {
            const v = Math.max(0, Math.round(((w ?? 0) - props.step) * 100) / 100);
            setW(v);
            setText(String(v));
          }}
        >
          −{fmtKg(props.step)}
        </button>
        <button
          className="btn sm"
          onClick={() => {
            const v = Math.round(((w ?? 0) + props.step) * 100) / 100;
            setW(v);
            setText(String(v));
          }}
        >
          ＋{fmtKg(props.step)}
        </button>
      </div>
      {props.forwardOption && (
        <button className="list-item" onClick={() => setForward((v) => !v)}>
          <div className="grow small">このあとの未完了セットにも反映</div>
          <div className={`chip ${forward ? 'on' : ''}`} style={{ display: 'grid', placeItems: 'center' }}>{forward ? 'ON' : 'OFF'}</div>
        </button>
      )}
      <div className="tiny dim" style={{ marginTop: 6 }}>完了済みのセットの重量は変わりません。</div>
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
            <Thumb machine={m} size={40} />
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
