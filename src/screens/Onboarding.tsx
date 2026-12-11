import { useState } from 'react';
import { db, setKV, uid, type Profile } from '../db';
import { NumField } from '../components/ui';
import { dayToTs } from '../format';
import { parseBackup, restore } from '../logic/backup';

const FIRST_SESSION = [
  { exerciseId: 'chest-press', name: 'チェストプレス', weight: 23 },
  { exerciseId: 'leg-ext', name: 'レッグエクステンション', weight: 27 },
  { exerciseId: 'leg-press', name: 'レッグプレス', weight: 45 },
];

export function Onboarding() {
  const [p, setP] = useState<Profile>({
    heightCm: 180,
    age: 37,
    initialWeight: 109.55,
    initialDate: '2026-11-30',
    goalWeight: 99.9,
    store: '',
  });
  const [importFirst, setImportFirst] = useState(true);
  const [busy, setBusy] = useState(false);

  async function finish() {
    setBusy(true);
    await db.transaction('rw', [db.kv, db.gyms, db.bodyWeights, db.machines, db.sessions, db.entries, db.sets], async () => {
      await setKV('profile', p);
      const gymId = uid();
      await db.gyms.add({ id: gymId, name: p.store || 'FIT365（店舗未確定）', unconfirmed: !p.store || undefined, createdAt: Date.now() });
      if (p.initialWeight && p.initialDate) {
        await db.bodyWeights.add({ id: uid(), date: p.initialDate, weight: p.initialWeight, createdAt: Date.now() });
      }
      if (importFirst) {
        const sessionId = uid();
        const ts = dayToTs('2026-11-30') + 12 * 3600000;
        await db.sessions.add({ id: sessionId, startedAt: ts, endedAt: ts + 3600000, status: 'done', gymId, timeUnknown: true, store: p.store || 'FIT365（店舗未確定）', notes: '初回。全体的に軽すぎた（あと10回程度できる余力）' });
        for (const [i, f] of FIRST_SESSION.entries()) {
          const machineId = uid();
          const entryId = uid();
          await db.machines.add({ id: machineId, exerciseId: f.exerciseId, name: f.name, gymId, unit: 'kg', active: true, createdAt: Date.now() });
          await db.entries.add({ id: entryId, sessionId, machineId, order: i, note: 'セット数・回数・余力は未記録' });
          // 回数・セット数・余力は不明のため未入力（使用重量のみ）
          await db.sets.add({ id: uid(), entryId, sessionId, machineId, index: 0, weight: f.weight, unit: 'kg', done: true, doneAt: ts, note: '使用重量のみ記録（回数・セット数不明）' });
        }
      }
      await setKV('onboarded', true);
    });
  }

  async function restoreFile(file: File) {
    try {
      const { data, summary } = parseBackup(await file.text());
      if (!confirm(`バックアップ（${summary.exportedAt ?? '日時不明'}）から復元しますか？`)) return;
      await restore(data);
    } catch (e) {
      alert((e as Error).message);
    }
  }

  const set = <K extends keyof Profile>(k: K) => (v: Profile[K]) => setP((x) => ({ ...x, [k]: v }));

  return (
    <div className="page" style={{ paddingBottom: 48 }}>
      <div className="hero" style={{ marginTop: 16 }}>
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={72} height={72} style={{ borderRadius: 18, display: 'block' }} />
        <div className="big-num" style={{ fontSize: 30, marginTop: 6 }}>はじめましょう</div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          あなた専用のトレーニング記録とパーソナルトレーナー。データはこの端末の中だけに保存されます。
        </p>
      </div>

      <div className="section-title">プロフィール（あとで変更できます）</div>
      <div className="card">
        <div className="grid2">
          <NumField label="身長" suffix="cm" value={p.heightCm} onChange={set('heightCm')} />
          <NumField label="年齢" value={p.age} onChange={set('age')} />
        </div>
        <div style={{ height: 14 }} />
        <div className="grid2">
          <NumField label="初期体重" suffix="kg" value={p.initialWeight} onChange={set('initialWeight')} />
          <label className="field">
            <span>測定日</span>
            <input type="date" value={p.initialDate} onChange={(e) => set('initialDate')(e.target.value)} />
          </label>
        </div>
        <div style={{ height: 14 }} />
        <NumField label="目標体重" suffix="kg" value={p.goalWeight} onChange={set('goalWeight')} />
        <label className="field">
          <span>よく使うジム</span>
          <input value={p.store} placeholder="例: FIT365 ○○店（未定なら空欄）" onChange={(e) => set('store')(e.target.value)} />
        </label>
      </div>

      <div className="section-title">初回トレーニング</div>
      <button className="card row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setImportFirst((v) => !v)}>
        <div className={`check ${importFirst ? 'on' : ''}`} style={{ width: 40, height: 40, borderRadius: 12 }}>
          {importFirst && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12.5 10 17.5 19 7" /></svg>}
        </div>
        <div className="grow">
          <div className="bold">2026/11/30 の実績を登録</div>
          <div className="small muted">チェストプレス 23kg・レッグエクステンション 27kg・レッグプレス 45kg（回数・セット数・余力は未入力）</div>
        </div>
      </button>

      <button className="btn primary lg block" style={{ marginTop: 24 }} disabled={busy} onClick={finish}>
        はじめる
      </button>

      <label className="btn ghost block" style={{ marginTop: 12 }}>
        バックアップから復元
        <input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && restoreFile(e.target.files[0])} />
      </label>
    </div>
  );
}
