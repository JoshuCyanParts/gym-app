import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { BODY_PART_LABEL, db, getKV, uid, type Profile } from '../db';
import { Illust } from '../components/Illust';
import type { Nav } from '../App';
import { Sheet, toast } from '../components/ui';
import { daysBetween, fmtKg, fmtShortDate } from '../format';
import { backupNow } from '../logic/backup';
import { startSession, suggestExerciseIds } from '../logic/workout';
import { greeting } from '../logic/greeting';

export const CONDITIONS = [
  { v: 1, label: '最悪' },
  { v: 2, label: '不調' },
  { v: 3, label: '普通' },
  { v: 4, label: '良い' },
  { v: 5, label: '絶好調' },
];

export function Home({ nav }: { nav: Nav }) {
  const [starting, setStarting] = useState(false);
  const data = useLiveQuery(async () => {
    const [profile, weights, sessions, lastBackupAt] = await Promise.all([
      getKV<Profile>('profile', {}),
      db.bodyWeights.orderBy('date').toArray(),
      db.sessions.orderBy('startedAt').toArray(),
      getKV<number | null>('lastBackupAt', null),
    ]);
    return { profile, weights, sessions, lastBackupAt };
  });
  if (!data) return null;
  const { profile, weights, sessions, lastBackupAt } = data;
  const active = sessions.find((s) => s.status === 'active');
  const done = sessions.filter((s) => s.status === 'done');
  const last = done[done.length - 1];
  const now = Date.now();
  const weekAgo = now - 7 * 86400000;
  const thisWeek = done.filter((s) => s.startedAt >= weekAgo).length;

  const latest = weights[weights.length - 1];
  const start = profile.initialWeight ?? weights[0]?.weight;
  const goal = profile.goalWeight;
  const lost = start !== undefined && latest ? start - latest.weight : undefined;
  const need = start !== undefined && goal !== undefined ? start - goal : undefined;
  const pct = lost !== undefined && need ? Math.max(0, Math.min(100, (lost / need) * 100)) : 0;

  const backupStale = done.length > 0 && (!lastBackupAt || now - lastBackupAt > 7 * 86400000);

  return (
    <div className="page">
      <div className="muted small bold" style={{ marginTop: 8 }}>{fmtShortDate(now)}</div>
      <div className="page-title" style={{ marginTop: 0 }}>
        <Greeting active={!!active} daysSince={last ? daysBetween(last.startedAt, now) : undefined} remainingKg={latest && goal !== undefined ? latest.weight - goal : undefined} />
      </div>

      {active ? (
        <button className="hero" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav.openSession(active.id)}>
          <div className="small muted bold">{fmtShortDate(active.startedAt)} 開始</div>
          <div className="big-num" style={{ fontSize: 28, margin: '4px 0 12px' }}>続きから再開</div>
          <div className="btn primary block lg">トレーニングを開く</div>
        </button>
      ) : (
        <div className="hero">
          <div className="small muted bold">
            {last ? `前回: ${fmtShortDate(last.startedAt)}（${daysBetween(last.startedAt, now)}日前）` : 'まだ記録がありません'}
          </div>
          <div className="big-num" style={{ fontSize: 28, margin: '4px 0 14px' }}>今日のトレーニング</div>
          <button className="btn primary block lg" onClick={() => setStarting(true)}>
            はじめる
          </button>
        </div>
      )}

      {backupStale && (
        <div className="card notice" style={{ marginTop: 12 }}>
          <div className="bold">バックアップしましょう</div>
          <div className="small muted" style={{ margin: '4px 0 10px' }}>
            {lastBackupAt ? `最終バックアップから${daysBetween(lastBackupAt, now)}日経過` : 'まだバックアップがありません'}。アプリ削除や機種変更でデータが消えるのを防ぎます。
          </div>
          <button
            className="btn sm"
            onClick={async () => {
              const r = await backupNow();
              if (r !== 'cancelled') toast('バックアップを保存しました');
            }}
          >
            今すぐバックアップ
          </button>
        </div>
      )}

      <div className="section-title">体重</div>
      <button className="card" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav.setTab('weight')}>
        <div className="row between">
          <div>
            <span className="big-num num">{latest ? fmtKg(latest.weight) : '—'}</span>
            <span className="unit">kg</span>
          </div>
          {goal !== undefined && (
            <div className="right small muted" style={{ textAlign: 'right' }}>
              目標 <b className="num" style={{ color: 'var(--text)' }}>{fmtKg(goal)}</b>kg
              <br />
              あと <b className="num" style={{ color: 'var(--accent)' }}>{latest ? fmtKg(Math.max(0, latest.weight - goal)) : '—'}</b>kg
            </div>
          )}
        </div>
        {need !== undefined && (
          <>
            <div className="progress" style={{ marginTop: 12 }}>
              <div style={{ width: `${pct}%` }} />
            </div>
            <div className="tiny muted" style={{ marginTop: 6 }}>
              達成率 {pct.toFixed(0)}%（{fmtKg(lost)} / {fmtKg(need)}kg）
            </div>
          </>
        )}
      </button>

      <div className="section-title">トレーニング</div>
      <div className="stats">
        <div className="stat">
          <div className="v num">{thisWeek}</div>
          <div className="l">直近7日</div>
        </div>
        <div className="stat">
          <div className="v num">{done.length}</div>
          <div className="l">累計回数</div>
        </div>
        <div className="stat">
          <div className="v num">{last ? daysBetween(last.startedAt, now) : '—'}</div>
          <div className="l">前回から(日)</div>
        </div>
      </div>

      {starting && <StartSheet onClose={() => setStarting(false)} onStarted={(id) => nav.openSession(id)} />}
    </div>
  );
}

/** 開くたびに変わる見出し（表示中は固定。状況が変わったときだけ選び直す） */
function Greeting(props: { active: boolean; daysSince?: number; remainingKg?: number }) {
  const key = `${props.active}|${props.daysSince === 0 ? 0 : props.daysSince === undefined ? 'n' : props.daysSince >= 14 ? 'c' : 'x'}`;
  const [state, setState] = useState<{ key: string; text: string } | null>(null);
  useEffect(() => {
    if (state?.key !== key) setState({ key, text: greeting({ hour: new Date().getHours(), ...props }) });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{state?.text ?? '\u00a0'}</>;
}

function StartSheet(props: { onClose: () => void; onStarted: (id: string) => void }) {
  const [condition, setCondition] = useState<number | undefined>(3);
  const [minutes, setMinutes] = useState<number | undefined>(undefined);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [gymId, setGymId] = useState<string | undefined>(undefined);
  const [newGym, setNewGym] = useState<string | null>(null);
  const gyms = useLiveQuery(() => db.gyms.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const [candidates, setCandidates] = useState<string[]>([]);

  useEffect(() => {
    suggestExerciseIds().then(setCandidates);
    // 前回のジムを初期選択
    db.sessions
      .orderBy('startedAt')
      .last()
      .then((s) => setGymId((g) => g ?? s?.gymId));
  }, []);
  useEffect(() => {
    if (!gymId && gyms?.length === 1) setGymId(gyms[0].id);
  }, [gyms, gymId]);
  useEffect(() => {
    // 利用可能時間に応じて選択数を調整（1種目≒8分）
    const limit = minutes ? Math.max(1, Math.floor(minutes / 8)) : candidates.length;
    setSelected(candidates.slice(0, limit));
  }, [candidates, minutes]);

  const xMap = new Map(exercises?.map((x) => [x.id, x]));

  async function addGym() {
    const name = newGym?.trim();
    if (!name) return;
    const id = uid();
    await db.gyms.add({ id, name, createdAt: Date.now() });
    setGymId(id);
    setNewGym(null);
  }

  async function go() {
    if (!gymId) return alert('ジムを選んでください');
    const ordered = candidates.filter((c) => selected?.includes(c));
    const id = await startSession({ condition, availableMinutes: minutes, exerciseIds: ordered, gymId });
    props.onClose();
    props.onStarted(id);
  }

  return (
    <Sheet title="今日のトレーニング" onClose={props.onClose}>
      <div className="section-title" style={{ marginTop: 0 }}>ジム</div>
      <div className="chips">
        {gyms?.map((g) => (
          <button key={g.id} className={`chip ${gymId === g.id ? 'on' : ''}`} onClick={() => setGymId(g.id)}>
            {g.name}
          </button>
        ))}
        {newGym === null && (
          <button className="chip" onClick={() => setNewGym('')}>
            ＋ 新しいジム
          </button>
        )}
      </div>
      {newGym !== null && (
        <div className="row" style={{ marginTop: 8 }}>
          <input autoFocus placeholder="ジム名（例: ○○ジム、わからなければ「ジムB」）" value={newGym} onChange={(e) => setNewGym(e.target.value)} />
          <button className="btn primary" onClick={addGym}>追加</button>
        </div>
      )}
      <div className="section-title" style={{ marginTop: 18 }}>コンディション</div>
      <div className="chips">
        {CONDITIONS.map((c) => (
          <button key={c.v} className={`chip ${condition === c.v ? 'on' : ''}`} onClick={() => setCondition(c.v)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="section-title" style={{ marginTop: 18 }}>使える時間</div>
      <div className="chips">
        {[undefined, 30, 45, 60, 90].map((m) => (
          <button key={m ?? 0} className={`chip ${minutes === m ? 'on' : ''}`} onClick={() => setMinutes(m)}>
            {m ? `${m}分` : '指定なし'}
          </button>
        ))}
      </div>
      <div className="section-title" style={{ marginTop: 18 }}>メニュー（前回までの種目から）</div>
      {candidates.length === 0 ? (
        <div className="small muted" style={{ padding: '4px 4px 8px' }}>まだ種目がありません。開始後に「＋ 種目」から選んでください。</div>
      ) : (
        <div className="card" style={{ padding: '0 12px' }}>
          {candidates.map((id) => {
            const x = xMap.get(id);
            const on = selected?.includes(id);
            return (
              <button key={id} className="list-item" onClick={() => setSelected((s) => (on ? (s ?? []).filter((v) => v !== id) : [...(s ?? []), id]))}>
                <div className={`check ${on ? 'on' : ''}`} style={{ width: 32, height: 32, borderRadius: 10 }}>
                  {on && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" style={{ width: 18 }}><path d="M5 12.5 10 17.5 19 7" /></svg>}
                </div>
                <Illust exerciseId={id} size={36} />
                <div className="grow">
                  <div className="bold">{x?.name}</div>
                  <div className="tiny muted">{x ? BODY_PART_LABEL[x.bodyPart] : ''}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
      <div className="tiny dim" style={{ marginTop: 8 }}>選んだジムにその種目のマシンがなければ自動で登録します（重量はマシンごとに別管理）。</div>
      <button className="btn primary lg block" style={{ marginTop: 14 }} onClick={go} disabled={!gymId}>
        スタート{selected?.length ? `（${selected.length}種目）` : ''}
      </button>
    </Sheet>
  );
}
