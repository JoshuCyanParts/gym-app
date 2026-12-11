import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { BODY_PART_LABEL, db, uid, unitOf, type Gym, type Machine } from '../db';
import type { Nav } from '../App';
import { Icon, Sheet, TopBar, toast } from '../components/ui';
import { MachineForm } from '../components/MachineForm';
import { Illust } from '../components/Illust';
import { fmtKg } from '../format';

/** ジムと店舗別のマシン管理 */
export function Machines({ nav }: { nav: Nav }) {
  const machines = useLiveQuery(() => db.machines.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const gyms = useLiveQuery(() => db.gyms.toArray(), []);
  const [gymId, setGymId] = useState<string | 'none' | null>(null);
  const [editing, setEditing] = useState<Machine | 'new' | null>(null);
  const [gymEdit, setGymEdit] = useState<Gym | 'new' | null>(null);
  const xMap = new Map(exercises?.map((x) => [x.id, x]));
  const currentGym = gymId ?? gyms?.[0]?.id ?? 'none';

  async function remove(m: Machine) {
    const used = await db.sets.where('machineId').equals(m.id).count();
    if (used > 0) {
      alert(`このマシンには${used}セットの記録があるため削除できません。「メニュー候補に使う」をOFFにしてください。`);
      return;
    }
    if (!confirm(`${m.name} を削除しますか？`)) return;
    await db.machines.delete(m.id);
    setEditing(null);
    toast('削除しました');
  }

  const list = [...(machines ?? [])]
    .filter((m) => (currentGym === 'none' ? !m.gymId : m.gymId === currentGym))
    .sort((a, b) => {
      const pa = xMap.get(a.exerciseId)?.bodyPart ?? '';
      const pb = xMap.get(b.exerciseId)?.bodyPart ?? '';
      return Number(b.active) - Number(a.active) || pa.localeCompare(pb) || a.name.localeCompare(b.name, 'ja');
    });
  const noGymCount = machines?.filter((m) => !m.gymId).length ?? 0;
  const gym = gyms?.find((g) => g.id === currentGym);

  return (
    <div>
      <TopBar title="ジムとマシン" onBack={nav.back} right={<button className="btn ghost" onClick={() => setEditing('new')}>追加</button>} />
      <div className="page" style={{ paddingTop: 12 }}>
        <div className="chips" style={{ marginBottom: 10 }}>
          {gyms?.map((g) => (
            <button key={g.id} className={`chip ${currentGym === g.id ? 'on' : ''}`} onClick={() => setGymId(g.id)}>
              {g.name}
            </button>
          ))}
          {noGymCount > 0 && (
            <button className={`chip ${currentGym === 'none' ? 'on' : ''}`} onClick={() => setGymId('none')}>
              ジム未設定
            </button>
          )}
          <button className="chip" onClick={() => setGymEdit('new')}>＋ ジム</button>
        </div>
        {gym && (
          <button className="card row" style={{ width: '100%', textAlign: 'left', marginBottom: 12 }} onClick={() => setGymEdit(gym)}>
            <div className="grow">
              <div className="bold">📍 {gym.name}</div>
              <div className="tiny muted">{gym.unconfirmed ? '施設名未確認 ・ ' : ''}{list.length}台 ・ タップで名前を編集</div>
            </div>
            {Icon.chevron}
          </button>
        )}
        <div className="small muted" style={{ marginBottom: 12 }}>
          同じ種目でもメーカーや構造で重さの感じ方が違うため、重量はマシンごとに記録します。重量刻みや選択できる重量を登録すると、おすすめ重量が正確になります。
        </div>
        <div className="card" style={{ padding: '0 14px' }}>
          {list.map((m) => {
            const x = xMap.get(m.exerciseId);
            return (
              <button key={m.id} className="list-item" onClick={() => setEditing(m)} style={{ opacity: m.active ? 1 : 0.5 }}>
                <Illust exerciseId={m.exerciseId} size={40} />
                <div className="grow">
                  <div className="bold ellipsis">{m.name}</div>
                  <div className="tiny muted ellipsis">
                    {x ? BODY_PART_LABEL[x.bodyPart] : ''} ・ {[m.maker, m.series].filter(Boolean).join(' ') || 'メーカー未登録'} ・{' '}
                    {m.weightOptions?.length ? `重量${m.weightOptions.length}段階` : m.increment ? `刻み${fmtKg(m.increment)}${unitOf(m)}` : '刻み未設定'}
                  </div>
                </div>
                {Icon.chevron}
              </button>
            );
          })}
          {list.length === 0 && <div className="empty small">マシンが登録されていません</div>}
        </div>
      </div>
      {editing && (
        <Sheet title={editing === 'new' ? 'マシンを登録' : 'マシンを編集'} onClose={() => setEditing(null)}>
          <MachineForm
            machine={editing === 'new' ? undefined : editing}
            defaultGymId={currentGym === 'none' ? undefined : currentGym}
            onSaved={() => {
              setEditing(null);
              toast('保存しました');
            }}
            onDelete={editing === 'new' ? undefined : () => remove(editing)}
          />
        </Sheet>
      )}
      {gymEdit && <GymSheet gym={gymEdit === 'new' ? undefined : gymEdit} onClose={() => setGymEdit(null)} onSaved={(id) => setGymId(id)} />}
    </div>
  );
}

function GymSheet(props: { gym?: Gym; onClose: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState(props.gym?.name ?? '');
  const [unconfirmed, setUnconfirmed] = useState(props.gym?.unconfirmed ?? false);
  const [notes, setNotes] = useState(props.gym?.notes ?? '');

  async function save() {
    if (!name.trim()) return alert('ジム名を入力してください');
    const id = props.gym?.id ?? uid();
    await db.gyms.put({ id, name: name.trim(), unconfirmed: unconfirmed || undefined, notes: notes || undefined, createdAt: props.gym?.createdAt ?? Date.now() });
    // セッションに保存している表示名も更新
    await db.sessions.where('gymId').equals(id).modify({ store: name.trim() });
    props.onSaved(id);
    props.onClose();
  }

  async function remove() {
    if (!props.gym) return;
    const [m, s] = await Promise.all([db.machines.where('gymId').equals(props.gym.id).count(), db.sessions.where('gymId').equals(props.gym.id).count()]);
    if (m || s) return alert(`このジムにはマシン${m}台・トレーニング${s}回の記録があるため削除できません。`);
    if (!confirm(`${props.gym.name} を削除しますか？`)) return;
    await db.gyms.delete(props.gym.id);
    props.onClose();
  }

  return (
    <Sheet title={props.gym ? 'ジムを編集' : 'ジムを追加'} onClose={props.onClose}>
      <label className="field">
        <span>ジム名・店舗名</span>
        <input value={name} placeholder="例: FIT365 ○○店" onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="list-item" onClick={() => setUnconfirmed((v) => !v)}>
        <div className="grow">施設名が未確認</div>
        <div className={`chip ${unconfirmed ? 'on' : ''}`} style={{ display: 'grid', placeItems: 'center' }}>{unconfirmed ? 'ON' : 'OFF'}</div>
      </button>
      <label className="field" style={{ marginTop: 8 }}>
        <span>メモ</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <button className="btn primary lg block" style={{ marginTop: 16 }} onClick={save}>
        保存
      </button>
      {props.gym && (
        <button className="btn danger block" style={{ marginTop: 10 }} onClick={remove}>
          削除
        </button>
      )}
    </Sheet>
  );
}
