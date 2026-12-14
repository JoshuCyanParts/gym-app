import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { BODY_PART_LABEL, db, uid, type BodyPart, type Machine } from '../db';
import { NumField } from './ui';
import { Illust } from './Illust';
import { Thumb, resizeImage } from './Thumb';
import { fmtKg } from '../format';

export const MAKERS = ['MATRIX', 'Life Fitness', 'Hammer Strength', 'Technogym', 'CYBEX', 'HOIST', 'BULL', 'RealLeader'];

/** マシンの新規登録・編集フォーム */
export function MachineForm(props: { machine?: Machine; defaultGymId?: string; onSaved: (m: Machine) => void; onDelete?: () => void }) {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const gyms = useLiveQuery(() => db.gyms.toArray(), []);
  const [m, setM] = useState<Machine>(
    props.machine ?? { id: uid(), exerciseId: '', name: '', active: true, createdAt: Date.now(), gymId: props.defaultGymId, unit: 'kg' },
  );
  const [optText, setOptText] = useState((props.machine?.weightOptions ?? []).join(', '));
  const [part, setPart] = useState<BodyPart | null>(null);
  const set = <K extends keyof Machine>(k: K, v: Machine[K]) => setM((x) => ({ ...x, [k]: v }));
  const ex = exercises?.find((x) => x.id === m.exerciseId);

  async function save() {
    const name = m.name.trim() || ex?.name || '';
    if (!m.exerciseId) return alert('種目を選んでください');
    const opts = parseOptions(optText);
    const saved = { ...m, name, maker: m.maker?.trim() || undefined, series: m.series?.trim() || undefined, weightOptions: opts.length ? opts : undefined };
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
            <Illust exerciseId={x.id} size={40} />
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
        <Illust exerciseId={ex?.id} size={48} />
        <div className="grow">
          <div className="tiny muted">種目{ex ? `（${BODY_PART_LABEL[ex.bodyPart]}）` : ''}</div>
          <div className="bold">{ex?.name}</div>
        </div>
        <span className="small" style={{ color: 'var(--accent)' }}>変更</span>
      </button>
      <div className="field">
        <span>参考画像（なければ種目のイラストを表示）</span>
        <div className="row">
          <Thumb machine={m} size={72} />
          <label className="btn sm">
            {m.image ? '画像を変更' : '画像を選ぶ'}
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) set('image', await resizeImage(f));
              }}
            />
          </label>
          {m.image && (
            <button type="button" className="btn sm" onClick={() => set('image', undefined)}>
              イラストに戻す
            </button>
          )}
        </div>
        <div className="tiny dim" style={{ marginTop: 6 }}>画像はこの端末内だけに保存されます（バックアップには含まれます）。</div>
      </div>
      <div style={{ height: 14 }} />
      <label className="field">
        <span>マシン名（公式アプリ上の名称など）</span>
        <input value={m.name} placeholder={ex?.name} onChange={(e) => set('name', e.target.value)} />
      </label>
      <label className="field">
        <span>ジム</span>
        <select value={m.gymId ?? ''} onChange={(e) => set('gymId', e.target.value || undefined)}>
          <option value="">（ジム未設定）</option>
          {gyms?.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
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
      <div className="field">
        <span>重量の単位</span>
        <div className="chips">
          {(['kg', 'lb'] as const).map((u) => (
            <button key={u} type="button" className={`chip ${(m.unit ?? 'kg') === u ? 'on' : ''}`} onClick={() => set('unit', u)}>
              {u}
            </button>
          ))}
        </div>
      </div>
      <div style={{ height: 14 }} />
      <div className="grid2">
        <NumField label="重量刻み" suffix={m.unit ?? 'kg'} value={m.increment} onChange={(v) => set('increment', v && v > 0 ? v : undefined)} />
        <NumField label="最小重量" suffix={m.unit ?? 'kg'} value={m.minWeight} onChange={(v) => set('minWeight', v)} />
      </div>
      <div style={{ height: 14 }} />
      <div className="grid2">
        <NumField label="最大重量" suffix={m.unit ?? 'kg'} value={m.maxWeight} onChange={(v) => set('maxWeight', v)} />
        <div />
      </div>
      <div style={{ height: 14 }} />
      <label className="field">
        <span>選択できる重量（わかる場合。カンマ区切り）</span>
        <input value={optText} placeholder="例: 4.5, 9, 13.5, 18, 22.3" onChange={(e) => setOptText(e.target.value)} />
      </label>
      {m.increment && m.minWeight !== undefined && m.maxWeight !== undefined && (
        <button
          type="button"
          className="btn sm"
          style={{ marginTop: 8 }}
          onClick={() => {
            const list: number[] = [];
            for (let w = m.minWeight!; w <= m.maxWeight! + 1e-9 && list.length < 80; w += m.increment!) list.push(Math.round(w * 100) / 100);
            setOptText(list.map(fmtKg).join(', '));
          }}
        >
          最小〜最大と刻みから作成
        </button>
      )}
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

function parseOptions(text: string): number[] {
  const nums = text
    .replace(/[０-９．，、]/g, (c) => (c === '，' || c === '、' ? ',' : String.fromCharCode(c.charCodeAt(0) - 0xfee0)))
    .split(/[,\s]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  return [...new Set(nums)].sort((a, b) => a - b);
}
