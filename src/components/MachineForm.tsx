import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { BODY_PART_LABEL, db, uid, type BodyPart, type Machine } from '../db';
import { NumField } from './ui';

export const MAKERS = ['MATRIX', 'Life Fitness', 'Hammer Strength', 'Technogym', 'CYBEX', 'HOIST', 'BULL', 'RealLeader'];

/** マシンの新規登録・編集フォーム */
export function MachineForm(props: { machine?: Machine; defaultStore?: string; onSaved: (m: Machine) => void; onDelete?: () => void }) {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const [m, setM] = useState<Machine>(
    props.machine ?? { id: uid(), exerciseId: '', name: '', active: true, createdAt: Date.now(), store: props.defaultStore || undefined },
  );
  const [part, setPart] = useState<BodyPart | null>(null);
  const set = <K extends keyof Machine>(k: K, v: Machine[K]) => setM((x) => ({ ...x, [k]: v }));
  const ex = exercises?.find((x) => x.id === m.exerciseId);

  async function save() {
    const name = m.name.trim() || ex?.name || '';
    if (!m.exerciseId) return alert('種目を選んでください');
    const saved = { ...m, name, maker: m.maker?.trim() || undefined, series: m.series?.trim() || undefined };
    await db.machines.put(saved);
    props.onSaved(saved);
  }

  if (!m.exerciseId) {
    const parts = Object.keys(BODY_PART_LABEL) as BodyPart[];
    const list = exercises?.filter((x) => !part || x.bodyPart === part) ?? [];
    return (
      <div>
        <div className="small muted" style={{ marginBottom: 8 }}>どの種目のマシンですか？</div>
        <div className="chips" style={{ marginBottom: 8 }}>
          <button className={`chip ${part === null ? 'on' : ''}`} onClick={() => setPart(null)}>すべて</button>
          {parts.map((p) => (
            <button key={p} className={`chip ${part === p ? 'on' : ''}`} onClick={() => setPart(p)}>
              {BODY_PART_LABEL[p]}
            </button>
          ))}
        </div>
        {list.map((x) => (
          <button key={x.id} className="list-item" onClick={() => setM((v) => ({ ...v, exerciseId: x.id, name: v.name || x.name }))}>
            <div className="part-dot">{BODY_PART_LABEL[x.bodyPart]}</div>
            <div className="grow">
              <div className="bold">{x.name}</div>
              {x.aliases.length > 0 && <div className="tiny dim ellipsis">{x.aliases.join('・')}</div>}
            </div>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div>
      <button className="card row" style={{ width: '100%', textAlign: 'left', marginBottom: 14 }} onClick={() => set('exerciseId', '')}>
        <div className="part-dot">{ex ? BODY_PART_LABEL[ex.bodyPart] : ''}</div>
        <div className="grow">
          <div className="tiny muted">種目</div>
          <div className="bold">{ex?.name}</div>
        </div>
        <span className="small" style={{ color: 'var(--accent)' }}>変更</span>
      </button>
      <label className="field">
        <span>マシン名（公式アプリ上の名称など）</span>
        <input value={m.name} placeholder={ex?.name} onChange={(e) => set('name', e.target.value)} />
      </label>
      <label className="field">
        <span>メーカー</span>
        <input list="makers" value={m.maker ?? ''} placeholder="不明なら空欄" onChange={(e) => set('maker', e.target.value)} />
        <datalist id="makers">
          {MAKERS.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      <label className="field">
        <span>シリーズ</span>
        <input value={m.series ?? ''} placeholder="例: G7、EAGLE（不明なら空欄）" onChange={(e) => set('series', e.target.value)} />
      </label>
      <div style={{ height: 14 }} />
      <div className="grid2">
        <NumField label="重量刻み" suffix="kg" value={m.increment} onChange={(v) => set('increment', v && v > 0 ? v : undefined)} />
        <NumField label="最小重量" suffix="kg" value={m.minWeight} onChange={(v) => set('minWeight', v)} />
      </div>
      <div style={{ height: 14 }} />
      <div className="grid2">
        <NumField label="最大重量" suffix="kg" value={m.maxWeight} onChange={(v) => set('maxWeight', v)} />
        <label className="field">
          <span>設置店舗</span>
          <input value={m.store ?? ''} onChange={(e) => set('store', e.target.value || undefined)} />
        </label>
      </div>
      <div style={{ height: 14 }} />
      <label className="field">
        <span>シート位置・調整メモ</span>
        <input value={m.seatNotes ?? ''} placeholder="例: シート4 / 背もたれ3" onChange={(e) => set('seatNotes', e.target.value || undefined)} />
      </label>
      <label className="field">
        <span>メモ・注意事項</span>
        <textarea value={m.notes ?? ''} onChange={(e) => set('notes', e.target.value || undefined)} />
      </label>
      {props.machine && (
        <button className="list-item" style={{ marginTop: 8 }} onClick={() => set('active', !m.active)}>
          <div className="grow">
            <div className="bold">メニュー候補に使う</div>
            <div className="tiny muted">オフにすると自動メニューから外れます（記録は残ります）</div>
          </div>
          <div className={`chip ${m.active ? 'on' : ''}`} style={{ display: 'grid', placeItems: 'center' }}>{m.active ? 'ON' : 'OFF'}</div>
        </button>
      )}
      <button className="btn primary lg block" style={{ marginTop: 18 }} onClick={save}>
        保存
      </button>
      {props.onDelete && (
        <button className="btn danger block" style={{ marginTop: 10 }} onClick={props.onDelete}>
          削除
        </button>
      )}
    </div>
  );
}
