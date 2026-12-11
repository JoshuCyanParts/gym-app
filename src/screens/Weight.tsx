import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, getKV, uid, type Profile } from '../db';
import { Stepper, toast } from '../components/ui';
import { LineChart } from '../components/LineChart';
import { dayToTs, fmtKg, fmtShortDate, isoDay } from '../format';

export function Weight() {
  const data = useLiveQuery(async () => {
    const [weights, profile] = await Promise.all([db.bodyWeights.orderBy('date').toArray(), getKV<Profile>('profile', {})]);
    return { weights, profile };
  });
  const [day, setDay] = useState(isoDay(Date.now()));
  const [w, setW] = useState<number | undefined>(undefined);
  const [range, setRange] = useState<30 | 90 | 0>(90);

  const latest = data?.weights[data.weights.length - 1];
  useEffect(() => {
    if (w === undefined && latest) setW(latest.weight);
  }, [latest, w]);

  if (!data) return null;
  const { weights, profile } = data;
  const start = profile.initialWeight ?? weights[0]?.weight;
  const goal = profile.goalWeight;

  async function save() {
    if (!w || w < 20 || w > 400) return alert('体重を入力してください');
    const existing = await db.bodyWeights.where('date').equals(day).first();
    if (existing) await db.bodyWeights.update(existing.id, { weight: w });
    else await db.bodyWeights.add({ id: uid(), date: day, weight: w, createdAt: Date.now() });
    toast(existing ? '上書きしました' : '記録しました');
  }

  const now = Date.now();
  const changeSince = (days: number) => {
    if (!latest) return undefined;
    const target = dayToTs(latest.date) - days * 86400000;
    const past = [...weights].reverse().find((x) => dayToTs(x.date) <= target);
    return past ? latest.weight - past.weight : undefined;
  };
  const pts = weights
    .map((x) => ({ t: dayToTs(x.date), v: x.weight }))
    .filter((p) => !range || p.t >= now - range * 86400000);
  const fmtDiff = (d?: number) => (d === undefined ? '—' : `${d > 0 ? '+' : ''}${fmtKg(Math.round(d * 100) / 100)}`);

  return (
    <div className="page">
      <div className="page-title">体重</div>

      <div className="card">
        <div className="grid2" style={{ alignItems: 'end' }}>
          <label className="field">
            <span>日付</span>
            <input type="date" value={day} max={isoDay(now)} onChange={(e) => setDay(e.target.value)} />
          </label>
          <div className="field">
            <span>体重 kg</span>
            <Stepper value={w} step={0.1} decimal onChange={setW} />
          </div>
        </div>
        <button className="btn primary block" style={{ marginTop: 14 }} onClick={save}>
          記録する
        </button>
      </div>

      <div className="stats" style={{ marginTop: 12 }}>
        <div className="stat">
          <div className="v num">{fmtDiff(latest && start !== undefined ? latest.weight - start : undefined)}</div>
          <div className="l">初期から</div>
        </div>
        <div className="stat">
          <div className="v num">{fmtDiff(changeSince(7))}</div>
          <div className="l">7日間</div>
        </div>
        <div className="stat">
          <div className="v num">{fmtDiff(changeSince(30))}</div>
          <div className="l">30日間</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="row between" style={{ marginBottom: 6 }}>
          <div className="bold">推移</div>
          <div className="chips">
            {([30, 90, 0] as const).map((r) => (
              <button key={r} className={`chip ${range === r ? 'on' : ''}`} style={{ minHeight: 30, fontSize: 12, padding: '0 10px' }} onClick={() => setRange(r)}>
                {r ? `${r}日` : '全期間'}
              </button>
            ))}
          </div>
        </div>
        {pts.length ? <LineChart points={pts} goal={goal} /> : <div className="empty small">記録がありません</div>}
      </div>

      <div className="section-title">記録一覧</div>
      <div className="card" style={{ padding: '0 14px' }}>
        {[...weights].reverse().map((x, i, arr) => {
          const prev = arr[i + 1];
          return (
            <div key={x.id} className="list-item">
              <div className="grow">
                <div className="bold">{fmtShortDate(dayToTs(x.date))}</div>
              </div>
              <div className="num bold">{fmtKg(x.weight)}kg</div>
              <div className="num small" style={{ width: 56, textAlign: 'right', color: prev && x.weight < prev.weight ? 'var(--accent)' : 'var(--sub)' }}>
                {prev ? fmtDiff(x.weight - prev.weight) : ''}
              </div>
              <button
                className="btn ghost sm"
                style={{ color: 'var(--dim)' }}
                onClick={() => confirm(`${x.date} の記録を削除しますか？`) && db.bodyWeights.delete(x.id)}
              >
                ×
              </button>
            </div>
          );
        })}
        {weights.length === 0 && <div className="empty small">まだ記録がありません</div>}
      </div>
    </div>
  );
}
