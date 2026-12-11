import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, DEFAULT_PREFS, getKV, setKV, TABLES, type Prefs, type Profile } from '../db';
import type { Nav } from '../App';
import { Icon, NumField, toast } from '../components/ui';
import { backupNow, exportCSV, parseBackup, restore } from '../logic/backup';
import { getPrefs } from '../logic/workout';
import { fmtDate, fmtTime } from '../format';

export function Settings({ nav }: { nav: Nav }) {
  const profile = useLiveQuery(() => getKV<Profile>('profile', {}));
  const prefs = useLiveQuery(() => getPrefs());
  const lastBackupAt = useLiveQuery(() => getKV<number | null>('lastBackupAt', null));
  const machineCount = useLiveQuery(() => db.machines.count());
  const gymCount = useLiveQuery(() => db.gyms.count());
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  if (!profile || !prefs) return null;

  const setProfile = (patch: Partial<Profile>) => setKV('profile', { ...profile, ...patch });
  const setPrefs = (patch: Partial<Prefs>) => setKV('prefs', { ...prefs, ...patch });

  async function onRestore(file: File) {
    try {
      const { data, summary } = parseBackup(await file.text());
      const msg =
        `${summary.exportedAt ? fmtDate(Date.parse(summary.exportedAt)) + ' ' + fmtTime(Date.parse(summary.exportedAt)) : '日時不明'} のバックアップ\n` +
        `トレーニング ${summary.counts.sessions}回 / セット ${summary.counts.sets} / 体重 ${summary.counts.bodyWeights}件\n\n` +
        '現在のデータはすべて置き換えられます。復元しますか？';
      if (!confirm(msg)) return;
      await restore(data);
      toast('復元しました');
    } catch (e) {
      alert(`復元できませんでした: ${(e as Error).message}`);
    }
  }

  async function resetAll() {
    if (!confirm('すべてのデータを削除して初期状態に戻しますか？\n先にバックアップを取ることをおすすめします。')) return;
    if (!confirm('本当に削除しますか？元に戻せません。')) return;
    await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
      for (const t of TABLES) await db.table(t).clear();
    });
    location.reload();
  }

  return (
    <div className="page">
      <div className="page-title">設定</div>

      <div className="section-title">プロフィール・目標</div>
      <div className="card">
        <div className="grid2">
          <NumField label="身長" suffix="cm" value={profile.heightCm} onChange={(v) => setProfile({ heightCm: v })} />
          <NumField label="年齢" value={profile.age} onChange={(v) => setProfile({ age: v })} />
        </div>
        <div style={{ height: 14 }} />
        <div className="grid2">
          <NumField label="初期体重" suffix="kg" value={profile.initialWeight} onChange={(v) => setProfile({ initialWeight: v })} />
          <NumField label="目標体重" suffix="kg" value={profile.goalWeight} onChange={(v) => setProfile({ goalWeight: v })} />
        </div>
      </div>

      <div className="section-title">トレーニング</div>
      <div className="card">
        <div className="grid2">
          <NumField label="目標回数 下限" value={prefs.repMin} onChange={(v) => v && setPrefs({ repMin: Math.round(v) })} />
          <NumField label="目標回数 上限" value={prefs.repMax} onChange={(v) => v && setPrefs({ repMax: Math.round(v) })} />
        </div>
        <div style={{ height: 14 }} />
        <div className="grid2">
          <NumField label="初期セット数" value={prefs.defaultSets} onChange={(v) => v && setPrefs({ defaultSets: Math.round(v) })} />
          <NumField label="インターバル" suffix="秒" value={prefs.restSeconds} onChange={(v) => v && setPrefs({ restSeconds: Math.round(v) })} />
        </div>
        <div style={{ height: 14 }} />
        <NumField
          label="刻み未設定マシンの目安刻み"
          suffix="kg"
          value={prefs.fallbackIncrement}
          onChange={(v) => v && setPrefs({ fallbackIncrement: v })}
        />
        <button className="list-item" style={{ marginTop: 6 }} onClick={() => setPrefs({ sound: !prefs.sound })}>
          <div className="grow bold">タイマー終了音</div>
          <div className={`chip ${prefs.sound ? 'on' : ''}`} style={{ display: 'grid', placeItems: 'center' }}>{prefs.sound ? 'ON' : 'OFF'}</div>
        </button>
        <div className="tiny dim">
          最後のセットの「余力（あと何回できたか）」と回数から、次回のおすすめ重量を決めます。余力2〜3回が目安です。
          {prefs.repMin !== DEFAULT_PREFS.repMin || prefs.repMax !== DEFAULT_PREFS.repMax ? '' : ' 筋肥大目的の標準は8〜12回です。'}
        </div>
      </div>

      <div className="section-title">ジム・マシン</div>
      <button className="card row" style={{ width: '100%', textAlign: 'left' }} onClick={nav.openMachines}>
        <div className="grow">
          <div className="bold">ジムとマシンの管理</div>
          <div className="small muted">{gymCount ?? 0}ジム・{machineCount ?? 0}台 ・ 重量刻み・選択できる重量・シート位置など</div>
        </div>
        {Icon.chevron}
      </button>

      <div className="section-title">データ</div>
      <div className="card stack">
        <div className="small muted">
          最終バックアップ: {lastBackupAt ? `${fmtDate(lastBackupAt)} ${fmtTime(lastBackupAt)}` : 'なし'}
          <br />
          データはこの端末内にのみ保存されています。共有メニューから「ファイルに保存」→ iCloud Drive を選ぶと安全です。
          {persisted === false && <><br />※ ホーム画面に追加して使うと、データが消えにくくなります。</>}
        </div>
        <button
          className="btn primary block"
          onClick={async () => {
            const r = await backupNow();
            if (r !== 'cancelled') toast('バックアップを保存しました');
          }}
        >
          バックアップを保存（JSON）
        </button>
        <label className="btn block">
          バックアップから復元
          <input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onRestore(e.target.files[0])} />
        </label>
        <button className="btn block" onClick={nav.openImport}>
          記録の取り込み（ChatGPT等で作った記録）
        </button>
        <button className="btn block" onClick={() => exportCSV()}>
          セット記録をCSVで出力
        </button>
      </div>

      <div className="section-title">その他</div>
      <div className="card">
        <button className="btn danger block" onClick={resetAll}>
          すべてのデータを削除
        </button>
        <div className="row" style={{ justifyContent: 'center', marginTop: 14, gap: 10 }}>
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={36} height={36} style={{ borderRadius: 9 }} />
          <span className="tiny dim">筋トレ v{__APP_VERSION__}</span>
        </div>
      </div>
    </div>
  );
}
