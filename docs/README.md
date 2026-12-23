# ドキュメント案内

## 現行仕様

- [部屋コード対戦仕様](./pvp-spec.md): 対戦通信、ターン計算、現行の制限を定義する正本。
- [3Dダンジョン探索 現行仕様・ロードマップ](./dungeon-exploration-spec.md): 実装済みの迷路・固有ステージと今後の案。
- [バックエンド連携仕様書・ロードマップ](./backend-spec.md): 2026-12-01時点の設計記録。現行APIの正本はバックエンドの docs/cloud-save-api.md。

## リリース確認

- [リリース前チェックリスト (2026/12/14 最新版)](./release-checklist-20261214.md): ステージ17・ボスラッシュ・無限の島・オンライン機能を含む最新の確認表。
- [リリース前・保守監査メモ (2026/12/14)](./release-audit-20261214.md): 音声容量の実測や静的監査の結果まとめ。
- [完成前チェックリスト (2026/11/20 旧版)](./release-checklist-20261120.md): 11/20時点の自動確認・手動確認項目。

## 設計・作業記録

以下は作成時点の設計や実装確認の記録で、現行の仕様は上記の仕様書を正とする。

- [UI改修メモ](./kuutabi-ui-refresh-20261117.md)
- [ステージ4〜8 キャラクター造形](./kuutabi-character-sculpt-stage6-8-20261117.md)
- [ステージ9・11・12・14〜16 キャラクター造形](./late-stage-character-sculpt-pass-20261117.md)
- [総攻撃パネルのUI記録](./ui-allout-panel-persona-20261125.md)
- [UI整理 フェーズ1](./ui-refactor-phase1.md)
- [UI整理 フェーズ2](./ui-refactor-phase2.md)

## 補足ノート

- バックエンドの学習ノートは `kuutabi-backend/docs/room-battle-notes.md`。対戦の仕様はこのリポジトリの `pvp-spec.md` を正とし、学習ノートは実装の読み方・注意点を補足する。
