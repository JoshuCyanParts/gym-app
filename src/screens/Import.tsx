import { useState } from 'react';
import type { Nav } from '../App';
import { TopBar, toast } from '../components/ui';
import { applyImportPlan, buildImportPlan, parseImportText, type ImportPlan } from '../logic/importer';

const FORMAT_GUIDE = `以下のJSON形式でトレーニング記録を出力してください（コードブロック1つ、説明文なし）。
- 不明な値は項目ごと省略し、推測で埋めないこと
- 余力（あと何回できたか）は記録したセットにだけ入れる（6〜9回は6、10回以上は10）
- 予定と違う種目を行った場合は planned に予定の名前、reason に理由
- 実施しなかった種目は status: "skipped"
{
  "type": "gym-app-records",
  "version": 1,
  "bodyWeights": [{ "date": "YYYY-MM-DD", "weight": 110.15, "place": "測定場所" }],
  "sessions": [{
    "id": "YYYY-MM-DD-ジム名",
    "date": "YYYY-MM-DD",
    "gym": "ジム名",
    "notes": "全体メモ",
    "exercises": [
      { "exercise": "レッグプレス", "planned": "シーテッドレッグプレス", "reason": "設備がない",
        "sets": [{ "weight": 58.5, "reps": 12 }, { "weight": 58.5, "reps": 12, "rir": 2, "note": "余力2〜3" }] },
      { "exercise": "ウォーミングアップ", "sets": [{ "minutes": 10, "warmup": true }] },
      { "exercise": "有酸素運動（種類未指定）", "status": "skipped" }
    ]
  }]
}`;

export function ImportScreen({ nav }: { nav: Nav }) {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check(src = text) {
    setError(null);
    setPlan(null);
    try {
      setPlan(await buildImportPlan(parseImportText(src)));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function apply() {
    if (!plan) return;
    setBusy(true);
    try {
      await applyImportPlan(plan);
      toast('取り込みました');
      nav.back();
    } catch (e) {
      alert(`取り込みに失敗しました: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const nothing = plan && plan.sessions.length === 0 && plan.bodyWeights.length === 0;

  return (
    <div>
      <TopBar title="記録の取り込み" onBack={nav.back} />
      <div className="page" style={{ paddingTop: 12 }}>
        <div className="small muted">
          ChatGPTなどで作ったトレーニング記録を貼り付けて取り込みます。登録前に内容を確認できます（予定やAI提案は実績として登録されません）。
        </div>
        <button
          className="btn sm"
          style={{ marginTop: 10 }}
          onClick={async () => {
            await navigator.clipboard.writeText(FORMAT_GUIDE);
            toast('AIへの依頼文をコピーしました');
          }}
        >
          AIに渡す「記録の書き方」をコピー
        </button>

        <label className="field" style={{ marginTop: 16 }}>
          <span>記録データ（JSON）</span>
          <textarea
            className="mono"
            style={{ minHeight: 180 }}
            value={text}
            placeholder='{"type": "gym-app-records", ...}'
            onChange={(e) => {
              setText(e.target.value);
              setPlan(null);
            }}
          />
        </label>
        <div className="row" style={{ marginTop: 10 }}>
          <button
            className="btn grow"
            onClick={async () => {
              try {
                const t = await navigator.clipboard.readText();
                setText(t);
                await check(t);
              } catch {
                toast('貼り付けできませんでした。入力欄を長押しして貼り付けてください');
              }
            }}
          >
            クリップボードから貼り付け
          </button>
          <label className="btn grow">
            ファイルを選択
            <input
              type="file"
              accept="application/json,.json,.txt"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const t = await f.text();
                setText(t);
                await check(t);
              }}
            />
          </label>
        </div>
        <button className="btn primary block" style={{ marginTop: 10 }} disabled={!text.trim()} onClick={() => check()}>
          内容を確認する
        </button>

        {error && <div className="card notice" style={{ marginTop: 16 }}>{error}</div>}

        {plan && (
          <div style={{ marginTop: 16 }}>
            {plan.errors.length > 0 && (
              <div className="card" style={{ borderColor: 'var(--danger)' }}>
                <div className="bold" style={{ color: 'var(--danger)' }}>取り込めない内容があります（{plan.errors.length}件）</div>
                <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {plan.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
                <div className="tiny muted" style={{ marginTop: 6 }}>エラーのあるトレーニングは登録されません。</div>
              </div>
            )}
            {plan.warnings.length > 0 && (
              <div className="card notice">
                <div className="bold">確認してください</div>
                <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {plan.warnings.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            {plan.summary.map((s, i) => (
              <div key={i} className="card">
                <div className="bold">{s.label}</div>
                {s.lines.map((l, j) => (
                  <div key={j} className="small muted num" style={{ marginTop: 4 }}>
                    {l}
                  </div>
                ))}
              </div>
            ))}
            {!nothing && (
              <div className="small muted" style={{ margin: '12px 4px' }}>
                追加されるもの: トレーニング{plan.sessions.length}回・{plan.sets.length}セット・体重{plan.bodyWeights.length}件
                {plan.gyms.length ? `・ジム${plan.gyms.length}件` : ''}
                {plan.machines.length ? `・マシン${plan.machines.length}台` : ''}
              </div>
            )}
            <button className="btn primary lg block" disabled={!!nothing || busy} onClick={apply}>
              {nothing ? '登録できる内容がありません' : 'この内容で登録する'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
