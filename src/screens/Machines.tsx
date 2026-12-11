import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { BODY_PART_LABEL, db, getKV, type Machine, type Profile } from '../db';
import type { Nav } from '../App';
import { Icon, Sheet, TopBar, toast } from '../components/ui';
import { MachineForm } from '../components/MachineForm';
import { fmtKg } from '../format';

export function Machines({ nav }: { nav: Nav }) {
  const machines = useLiveQuery(() => db.machines.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const profile = useLiveQuery(() => getKV<Profile>('profile', {}));
  const [editing, setEditing] = useState<Machine | 'new' | null>(null);
  const xMap = new Map(exercises?.map((x) => [x.id, x]));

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

  const sorted = [...(machines ?? [])].sort((a, b) => {
    const pa = xMap.get(a.exerciseId)?.bodyPart ?? '';
    const pb = xMap.get(b.exerciseId)?.bodyPart ?? '';
    return Number(b.active) - Number(a.active) || pa.localeCompare(pb) || a.name.localeCompare(b.name, 'ja');
  });

  return (
    <div>
      <TopBar title="マシン管理" onBack={nav.back} right={<button className="btn ghost" onClick={() => setEditing('new')}>追加</button>} />
      <div className="page" style={{ paddingTop: 12 }}>
        <div className="small muted" style={{ marginBottom: 12 }}>
          同じ種目でもメーカーや構造で負荷が違うため、重量はマシンごとに記録します。重量刻みを登録すると推奨重量が正確になります。
        </div>
        <div className="card" style={{ padding: '0 14px' }}>
          {sorted.map((m) => {
            const x = xMap.get(m.exerciseId);
            return (
              <button key={m.id} className="list-item" onClick={() => setEditing(m)} style={{ opacity: m.active ? 1 : 0.5 }}>
                <div className="part-dot">{x ? BODY_PART_LABEL[x.bodyPart] : ''}</div>
                <div className="grow">
                  <div className="bold ellipsis">{m.name}</div>
                  <div className="tiny muted ellipsis">
                    {[m.maker, m.series].filter(Boolean).join(' ') || 'メーカー未登録'} ・ 刻み {m.increment ? `${fmtKg(m.increment)}kg` : '未設定'}
                  </div>
                </div>
                {Icon.chevron}
              </button>
            );
          })}
          {sorted.length === 0 && <div className="empty small">マシンが登録されていません</div>}
        </div>
      </div>
      {editing && (
        <Sheet title={editing === 'new' ? 'マシンを登録' : 'マシンを編集'} onClose={() => setEditing(null)}>
          <MachineForm
            machine={editing === 'new' ? undefined : editing}
            defaultStore={profile?.store}
            onSaved={() => {
              setEditing(null);
              toast('保存しました');
            }}
            onDelete={editing === 'new' ? undefined : () => remove(editing)}
          />
        </Sheet>
      )}
    </div>
  );
}
