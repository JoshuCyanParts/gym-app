# gym-app 開発メモ

個人用の筋トレ管理PWA（iPhone専用、日本語UI）。React + TypeScript + Vite + Dexie(IndexedDB) + vite-plugin-pwa。GitHub Pages（/gym-app/）で配信。

## 構成
- `src/db.ts` — スキーマ(v2)。ジム(gyms)→店舗別マシン(machines.gymId)。基本種目(exercises)と個別マシンを分離。実績はセット単位(sets: 単位・ウォームアップ・有酸素の分数)。予定値は planned*、種目の予定は entries.plannedMachineId/plannedName、状態は entries.status(skipped/aborted)＋セット完了状況から判定。
- `src/seed.ts` — 組み込み種目マスター（名称揺れは aliases に統合）。起動時に bulkPut。
- `src/logic/progression.ts` — 推奨重量（ダブルプログレッション）。純粋関数・テストあり。
- `src/logic/workout.ts` — セッション/種目/セット操作、メニュー候補生成。一度完了したセット(wasDone)と準備セット(warmup)は一括変更の対象外。
- `src/logic/backup.ts` — JSON バックアップ/復元、CSV 出力。
- `src/logic/importer.ts` — 記録の取り込み（gym-app-records形式。検証→プレビュー→登録、importIdで重複防止）。
- `src/components/Illust.tsx` — 基本種目ごとのオリジナルSVGイラスト。
- `src/logic/timer.ts` — インターバルタイマー（終了時刻ベース + Wake Lock）。
- `src/screens/*` — 画面。ルーターは使わず App.tsx の state で切替。

## 方針
- 月額0円・外部API不使用。データは端末内のみ。
- スキーマ変更時は Dexie の version を上げ、バックアップ形式(FORMAT_VERSION)との互換に注意。
- ゲーム要素（XP/レベル）は保存せず、実績から都度計算する設計にする（重複取得・修正時の整合性対策）。
- 不明な情報は推測で埋めず未入力(undefined)として扱う。
- UIでは「RIR」と書かず「余力（あと何回できたか）」と表記する。余力の値 6=6〜9回、10=10回以上。
- 別マシンの重量は推奨に使わず「参考」表示のみ。
- 変更後は `npm test && npm run build` を通す。
