import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { BODY_PART_LABEL, db, type Entry, type Machine, type Prefs, type Session, type SetRecord } from '../db';
import type { Nav } from '../App';
import { Icon, Sheet, Stepper, TopBar, toast } from '../components/ui';
import { MachineForm } from '../components/MachineForm';
import { fmtKg, fmtShortDate, fmtTime } from '../format';
import { DECISION_LABEL } from '../logic/progression';
import { addEntry, addSet, deleteEntry, deleteSession, getPrefs, moveEntry, recommendFor, volume } from '../logic/workout';
import { setTimerSound, startRest, stopRest } from '../logic/timer';
import { CONDITIONS } from './Home';

export function SessionScreen({ id, nav }: { id: string; nav: Nav }) {
  const session = useLiveQuery(() => db.sessions.get(id), [id]);
  const entries = useLiveQuery(() => db.entries.where('sessionId').equals(id).sortBy('order'), [id]);
  const sets = useLiveQuery(() => db.sets.where('sessionId').equals(id).toArray(), [id]);
  const machines = useLiveQuery(() => db.machines.toArray(), []);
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

  useEffect(() => {
    if (prefs) setTimerSound(prefs.sound);
  }, [prefs]);

  // 最初の未完了種目を開く
  useEffect(() => {
    if (open !== undefined || !entries || !sets) return;
    const first = entries.find((e) => sets.some((s) => s.entryId === e.id && !s.done));
    const id0 = first?.id ?? entries[0]?.id;
    setOpen(new Set(id0 ? [id0] : []));
  }, [entries, sets, open]);

  const mMap = useMemo(() => new Map(machines?.map((m) => [m.id, m])), [machines]);

  if (session === undefined || !entries || !sets || !prefs) return null;
  if (session === null) {
    nav.back();
    return null;
  }

  const isActive = session.status === 'active';
  const doneSets = sets.filter((s) => s.done);
  const vol = volume(sets);

  async function finish() {
    if (!confirm('トレーニングを終了しますか？')) return;
    // 未完了のまま残った空セットは予定として残す（実績には含めない）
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
        <SessionMeta session={session} doneSets={doneSets.length} totalSets={sets.length} vol={vol} />

        {entries.length === 0 && <div className="empty">「種目を追加」からマシンを選びましょう</div>}

        <div className="stack" style={{ marginTop: 12 }}>
          {entries.map((e, i) => (
            <EntryCard
              key={e.id}
              index={i}
              entry={e}
              session={session}
              machine={mMap.get(e.machineId)}
              sets={sets.filter((s) => s.entryId === e.id).sort((a, b) => a.index - b.index)}
              prefs={prefs}
              open={!!open?.has(e.id)}
              onToggle={() => toggle(e.id)}
              onMenu={() => setMenuFor(e)}
              onEntryDone={() => {
                const next = entries.slice(i + 1).find((x) => sets.some((s) => s.entryId === x.id && !s.done));
                // 完了した種目はRIR入力のため開いたまま、次の種目も開く
                if (next) toggle(next.id, true);
              }}
            />
          ))}
        </div>

        <label className="field" style={{ marginTop: 20 }}>
          <span>メモ</span>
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
          sessionId={id}
          used={entries.map((e) => e.machineId)}
          store={session.store}
          onClose={() => setAdding(false)}
          onAdded={async () => {
            const list = await db.entries.where('sessionId').equals(id).sortBy('order');
            const lastId = list[list.length - 1]?.id;
            if (lastId) toggle(lastId, true);
            setAdding(false);
          }}
        />
      )}
      {menuFor && (
        <Sheet title={mMap.get(menuFor.machineId)?.name} onClose={() => setMenuFor(null)}>
          <div className="stack">
            <div className="row">
              <button className="btn grow" onClick={() => moveEntry(id, menuFor.id, -1)}>↑ 上へ</button>
              <button className="btn grow" onClick={() => moveEntry(id, menuFor.id, 1)}>↓ 下へ</button>
            </div>
            <button
              className="btn block danger"
              onClick={async () => {
                if (!confirm('この種目と記録したセットを削除しますか？')) return;
                await deleteEntry(menuFor.id);
                setMenuFor(null);
              }}
            >
              この種目を削除
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function SessionMeta(props: { session: Session; doneSets: number; totalSets: number; vol: number }) {
  const { session } = props;
  return (
    <div className="card">
      <div className="row between">
        <div className="small muted">
          {fmtTime(session.startedAt)} 開始{session.endedAt ? ` 〜 ${fmtTime(session.endedAt)}` : ''}
          {session.store ? ` ・ ${session.store}` : ''}
        </div>
        <div className="small bold num">
          {props.doneSets}/{props.totalSets} セット
        </div>
      </div>
      <div className="progress" style={{ marginTop: 10 }}>
        <div style={{ width: `${props.totalSets ? (props.doneSets / props.totalSets) * 100 : 0}%` }} />
      </div>
      <div className="row between" style={{ marginTop: 10 }}>
        <div className="chips">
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
      <div className="tiny muted" style={{ marginTop: 8 }}>総負荷量 <b className="num" style={{ color: 'var(--text)' }}>{Math.round(props.vol).toLocaleString()}</b> kg</div>
    </div>
  );
}

function EntryCard(props: {
  index: number;
  entry: Entry;
  session: Session;
  machine?: Machine;
  sets: SetRecord[];
  prefs: Prefs;
  open: boolean;
  onToggle: () => void;
  onMenu: () => void;
  onEntryDone: () => void;
}) {
  const { machine, sets, prefs, session } = props;
  const exercise = useLiveQuery(() => (machine ? db.exercises.get(machine.exerciseId) : undefined), [machine?.exerciseId]);
  const rec = useLiveQuery(
    () => (machine ? recommendFor(machine, session.startedAt, prefs, session.condition, session.id) : undefined),
    [machine, session.startedAt, session.condition, session.id, prefs],
  );
  const done = sets.filter((s) => s.done).length;
  const complete = sets.length > 0 && done === sets.length;
  const step = machine?.increment ?? prefs.fallbackIncrement;

  async function update(s: SetRecord, patch: Partial<SetRecord>) {
    await db.sets.update(s.id, patch);
  }

  async function toggleDone(s: SetRecord) {
    if (s.done) return update(s, { done: false, doneAt: undefined });
    const reps = s.reps ?? s.plannedReps;
    await update(s, { done: true, doneAt: Date.now(), reps });
    // 次のセットの重量を、未変更なら今回の重量に合わせる
    const next = sets.find((x) => x.index > s.index && !x.done);
    if (next && next.weight === next.plannedWeight && s.weight !== undefined && next.weight !== s.weight) {
      await update(next, { weight: s.weight });
    }
    const remaining = sets.filter((x) => !x.done && x.id !== s.id).length;
    if (remaining === 0) props.onEntryDone();
    startRest(prefs.restSeconds);
  }

  const last = rec?.history.lastSets ?? [];
  const lastText = last.length
    ? last.map((s) => `${fmtKg(s.weight)}kg×${s.reps ?? '?'}${s.rir !== undefined ? `(${s.rir})` : ''}`).join(' / ')
    : 'なし';

  return (
    <div className={`card entry ${complete ? 'complete' : ''}`}>
      <div className="row" style={{ paddingRight: 6 }}>
        <button className="entry-head grow" onClick={props.onToggle}>
          <div className="entry-num">{complete ? <span style={{ width: 16, display: 'inline-block' }}>{Icon.check}</span> : props.index + 1}</div>
          <div className="grow">
            <div className="entry-name ellipsis">{machine?.name ?? '（削除されたマシン）'}</div>
            <div className="tiny muted ellipsis">
              {exercise ? BODY_PART_LABEL[exercise.bodyPart] : ''}
              {machine?.maker ? ` ・ ${machine.maker}${machine.series ? ` ${machine.series}` : ''}` : ''}
              {` ・ ${done}/${sets.length}セット`}
            </div>
          </div>
          {rec && <span className={`badge ${rec.decision}`}>{DECISION_LABEL[rec.decision]}</span>}
        </button>
        <button className="btn ghost" aria-label="メニュー" onClick={props.onMenu} style={{ color: 'var(--sub)', fontSize: 20 }}>
          ⋯
        </button>
      </div>

      {props.open && (
        <div className="entry-body">
          <div className="rec">
            <div>
              前回{rec?.history.lastDate ? `（${fmtShortDate(rec.history.lastDate)}）` : ''}: <b className="num">{lastText}</b>
            </div>
            {rec && (
              <div style={{ marginTop: 4 }}>
                推奨: <b className="num">{rec.weight !== undefined ? `${fmtKg(rec.weight)}kg` : '—'} × {rec.reps}回</b>
                <div className="tiny" style={{ marginTop: 2 }}>{rec.reason}</div>
              </div>
            )}
            {machine?.seatNotes && <div style={{ marginTop: 4 }}>シート: <b>{machine.seatNotes}</b></div>}
          </div>

          <div className="row tiny dim" style={{ padding: '10px 0 2px', display: 'grid', gridTemplateColumns: '22px 1fr 1fr 56px', gap: 8 }}>
            <span />
            <span className="center">重量 kg</span>
            <span className="center">回数</span>
            <span className="center">完了</span>
          </div>
          {sets.map((s) => (
            <div key={s.id}>
              <div className={`set ${s.done ? 'done' : ''}`}>
                <div className="set-idx">{s.index + 1}</div>
                <Stepper value={s.weight} step={step} decimal onChange={(v) => update(s, { weight: v })} />
                <Stepper
                  value={s.reps ?? (s.done ? undefined : s.plannedReps)}
                  step={1}
                  onChange={(v) => update(s, { reps: v })}
                />
                <button className={`check ${s.done ? 'on' : ''}`} aria-label="セット完了" onClick={() => toggleDone(s)}>
                  {Icon.check}
                </button>
              </div>
              {s.done && (
                <div className="rir-row">
                  <span className="lbl">RIR</span>
                  {[0, 1, 2, 3, 4, 5].map((r) => (
                    <button key={r} className={`rir ${s.rir === r ? 'on' : ''}`} onClick={() => update(s, { rir: s.rir === r ? undefined : r })}>
                      {r === 5 ? '5+' : r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn sm grow" onClick={() => addSet(props.entry.id)}>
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
          <div className="tiny dim" style={{ marginTop: 8 }}>
            RIR = あと何回できたか（0 = 限界）。完了後に入力すると推奨重量の精度が上がります。
            {!machine?.increment && ' 重量刻みが未設定です（設定 → マシン管理）。'}
          </div>
        </div>
      )}
    </div>
  );
}

function AddEntrySheet(props: { sessionId: string; used: string[]; store?: string; onClose: () => void; onAdded: () => void }) {
  const machines = useLiveQuery(() => db.machines.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const xMap = new Map(exercises?.map((x) => [x.id, x]));

  async function pick(machineId: string) {
    await addEntry(props.sessionId, machineId);
    props.onAdded();
  }

  if (creating) {
    return (
      <Sheet title="新しいマシンを登録" onClose={props.onClose}>
        <MachineForm defaultStore={props.store} onSaved={(m) => pick(m.id)} />
      </Sheet>
    );
  }

  const ql = q.trim().toLowerCase();
  const list = (machines ?? [])
    .filter((m) => {
      if (!ql) return true;
      const x = xMap.get(m.exerciseId);
      return [m.name, m.maker, m.series, x?.name, ...(x?.aliases ?? [])].some((t) => t?.toLowerCase().includes(ql));
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'ja'));

  return (
    <Sheet title="種目を追加" onClose={props.onClose}>
      <input placeholder="検索（種目名・マシン名・メーカー）" value={q} onChange={(e) => setQ(e.target.value)} />
      <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => setCreating(true)}>
        ＋ 新しいマシンを登録
      </button>
      <div style={{ marginTop: 8 }}>
        {list.map((m) => {
          const x = xMap.get(m.exerciseId);
          const used = props.used.includes(m.id);
          return (
            <button key={m.id} className="list-item" onClick={() => pick(m.id)}>
              <div className="part-dot">{x ? BODY_PART_LABEL[x.bodyPart] : ''}</div>
              <div className="grow">
                <div className="bold">{m.name}</div>
                <div className="tiny muted">
                  {[m.maker, m.series].filter(Boolean).join(' ') || 'メーカー未登録'}
                  {used ? ' ・ 追加済み' : ''}
                  {!m.active ? ' ・ 候補OFF' : ''}
                </div>
              </div>
              {Icon.chevron}
            </button>
          );
        })}
        {list.length === 0 && <div className="empty small">登録済みのマシンがありません</div>}
      </div>
    </Sheet>
  );
}
