import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { BODY_PART_LABEL, db, unitOf } from '../db';
import type { Nav } from '../App';
import { Icon } from '../components/ui';
import { LineChart } from '../components/LineChart';
import { fmtKg, fmtShortDate, fmtDate } from '../format';
import { volume } from '../logic/workout';

export function History({ nav }: { nav: Nav }) {
  const [seg, setSeg] = useState<'log' | 'machine'>('log');
  const data = useLiveQuery(async () => {
    const [sessions, entries, sets, machines, exercises] = await Promise.all([
      db.sessions.orderBy('startedAt').reverse().toArray(),
      db.entries.toArray(),
      db.sets.toArray(),
      db.machines.toArray(),
      db.exercises.toArray(),
    ]);
    const gyms = await db.gyms.toArray();
    return { sessions, entries, sets, machines, exercises, gyms };
  });
  if (!data) return null;
  const { sessions, entries, sets, machines, exercises, gyms } = data;
  const gMap = new Map(gyms.map((g) => [g.id, g]));
  const mMap = new Map(machines.map((m) => [m.id, m]));
  const xMap = new Map(exercises.map((x) => [x.id, x]));

  return (
    <div className="page">
      <div className="page-title">履歴</div>
      <div className="chips" style={{ marginBottom: 12 }}>
        <button className={`chip ${seg === 'log' ? 'on' : ''}`} onClick={() => setSeg('log')}>トレーニング</button>
        <button className={`chip ${seg === 'machine' ? 'on' : ''}`} onClick={() => setSeg('machine')}>種目別の推移</button>
      </div>

      {seg === 'log' && (
        <>
          {sessions.length === 0 && <div className="empty">まだ記録がありません</div>}
          {sessions.map((s) => {
            const es = entries.filter((e) => e.sessionId === s.id).sort((a, b) => a.order - b.order);
            const ss = sets.filter((x) => x.sessionId === s.id);
            const parts = [...new Set(es.map((e) => xMap.get(mMap.get(e.machineId)?.exerciseId ?? '')?.bodyPart).filter(Boolean))];
            return (
              <button key={s.id} className="card" style={{ width: '100%', textAlign: 'left', display: 'block' }} onClick={() => nav.openSession(s.id)}>
                <div className="row between">
                  <div className="bold">
                    {fmtShortDate(s.startedAt)}
                    {s.status === 'active' && <span className="badge increase" style={{ marginLeft: 8 }}>実施中</span>}
                  </div>
                  <div className="row small muted">
                    <span className="num">{ss.filter((x) => x.done).length}セット</span>
                    {Icon.chevron}
                  </div>
                </div>
                <div className="tiny muted" style={{ marginTop: 2 }}>📍 {gMap.get(s.gymId ?? '')?.name ?? s.store ?? 'ジム未設定'}</div>
                <div className="small muted ellipsis" style={{ marginTop: 4 }}>
                  {es.map((e) => (e.status === 'skipped' ? `(${mMap.get(e.machineId)?.name ?? '?'}・スキップ)` : mMap.get(e.machineId)?.name ?? '?')).join('・') || '種目なし'}
                </div>
                <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  {parts.map((p) => (
                    <span key={p} className="badge">{BODY_PART_LABEL[p!]}</span>
                  ))}
                  <span className="tiny dim" style={{ marginLeft: 'auto' }}>総負荷 {Math.round(volume(ss)).toLocaleString()}kg</span>
                </div>
              </button>
            );
          })}
        </>
      )}

      {seg === 'machine' && (
        <>
          {machines.length === 0 && <div className="empty">まだ記録がありません</div>}
          {machines
            .map((m) => {
              const ms = sets.filter((x) => x.machineId === m.id && x.done && x.weight && !x.warmup);
              const bySession = new Map<string, number>();
              for (const x of ms) bySession.set(x.sessionId, Math.max(bySession.get(x.sessionId) ?? 0, x.weight!));
              const points = [...bySession.entries()]
                .map(([sid, w]) => ({ t: sessions.find((s) => s.id === sid)?.startedAt ?? 0, v: w }))
                .sort((a, b) => a.t - b.t);
              const best = ms.reduce((a, x) => Math.max(a, x.weight!), 0);
              return { m, points, best, lastT: points[points.length - 1]?.t ?? 0 };
            })
            .sort((a, b) => b.lastT - a.lastT)
            .map(({ m, points, best }) => {
              const x = xMap.get(m.exerciseId);
              return (
                <div key={m.id} className="card">
                  <div className="row between">
                    <div className="grow">
                      <div className="bold ellipsis">{m.name}</div>
                      <div className="tiny muted">
                        {x ? BODY_PART_LABEL[x.bodyPart] : ''} ・ {gMap.get(m.gymId ?? '')?.name ?? 'ジム未設定'}
                        {m.maker ? ` ・ ${m.maker}` : ''}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="tiny muted">最高重量</div>
                      <div className="bold num">{best ? `${fmtKg(best)}${unitOf(m)}` : '—'}</div>
                    </div>
                  </div>
                  {points.length >= 2 ? (
                    <LineChart points={points} height={90} unit="kg" />
                  ) : (
                    <div className="tiny dim" style={{ marginTop: 6 }}>
                      {points.length === 1 ? `${fmtDate(points[0].t)} ${fmtKg(points[0].v)}${unitOf(m)}（2回以上でグラフ表示）` : '記録なし'}
                    </div>
                  )}
                </div>
              );
            })}
        </>
      )}
    </div>
  );
}
