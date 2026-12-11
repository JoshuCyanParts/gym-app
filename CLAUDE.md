# gym-app 開発メモ

個人用の筋トレ管理PWA（iPhone専用、日本語UI）。React + TypeScript + Vite + Dexie(IndexedDB) + vite-plugin-pwa。GitHub Pages（/gym-app/）で配信。

## 構成
- `src/db.ts` — スキーマ。基本種目(exercises)と個別マシン(machines)を分離。実績はセット単位(sets)。予定値は planned*、実績は weight/reps/rir。
- `src/seed.ts` — 組み込み種目マスター（名称揺れは aliases に統合）。起動時に bulkPut。
- `src/logic/progression.ts` — 推奨重量（ダブルプログレッション）。純粋関数・テストあり。
- `src/logic/workout.ts` — セッション/種目/セット操作、メニュー候補生成。
- `src/logic/backup.ts` — JSON バックアップ/復元、CSV 出力。
- `src/logic/timer.ts` — インターバルタイマー（終了時刻ベース + Wake Lock）。
- `src/screens/*` — 画面。ルーターは使わず App.tsx の state で切替。

## 方針
- 月額0円・外部API不使用。データは端末内のみ。
- スキーマ変更時は Dexie の version を上げ、バックアップ形式(FORMAT_VERSION)との互換に注意。
- ゲーム要素（XP/レベル）は保存せず、実績から都度計算する設計にする（重複取得・修正時の整合性対策）。
- 不明な情報は推測で埋めず未入力(undefined)として扱う。
- 変更後は `npm test && npm run build` を通す。
