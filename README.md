# IRON LOG（gym-app）

自分専用の筋トレ管理・トレーニング支援 PWA（iPhone 向け）。

- 公開URL: https://joshucyanparts.github.io/gym-app/
- データは端末内（IndexedDB）にのみ保存。設定 → バックアップで JSON を書き出せます。

## 使い方（iPhone）
1. Safari で公開URLを開く
2. 共有ボタン →「ホーム画面に追加」
3. ホーム画面のアイコンから起動（オフラインでも動作）

## 開発
```
npm install
npm run dev     # 開発サーバー
npm test        # ユニットテスト
npm run build   # 本番ビルド
```
main ブランチに push すると GitHub Actions で GitHub Pages に自動デプロイされます。
