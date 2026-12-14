# リリース前・保守監査メモ (2026/12/14)

`docs/release-checklist-20261120.md` 作成以降のコード変更に伴う乖離と、静的監査で確認した事項をまとめています。

---

## 1. チェックリストとの乖離（実測値）

### 音声容量（8MB基準の超過）
- `docs/release-checklist-20261120.md` 時点: 「合計 約78MB / 1曲最大 5.2MB / 8MB以下」
- **2026/12/14 実測**: `audio/` 配下 **292ファイル・合計 約129.4MB**
  - 未使用ファイルは **0件**（全ファイルがコード・`sw.js`・HTMLから参照済み）。
  - ただし以下の上位曲でサイズが増大しており、`boss103.bin` は **8MB上限を超過**しています：
    - `boss103.bin`: **8.33 MB**
    - `stage9.bin`: **7.29 MB**
    - `sail_area4.bin`: **6.90 MB**
    - `stage105.bin`: **5.03 MB**
    - `final_battle.bin`: **4.51 MB**
- **推奨対応**: モバイル回線でのロード遅延を防ぐため、上記6〜8MB台の曲からビットレート削減（96〜128kbps程度）やループ調整を検討してください。

### 機能フラグ（`FEATURE_FLAGS`）
- `docs/release-checklist-20261120.md` では `eventStages = false` と記載されていましたが、現在の `js/config.ts` では以下の設定になっています：
  - `exStages: true` / `eventStages: true` / `allEventStages: false` / `sailing: true`
- 公開前に「イベントステージを含めるか」を最終確認してください。

---

## 2. 静的監査で確認した健全性

- **テスト登録漏れ**: `test/test_*.js` で `package.json` の `scripts.test` に未登録のファイルは **0件**。
- **DOM ID 参照**: `js/` 内の `document.getElementById(...)` について、HTML・動的生成IDとの突き合わせで死んだ参照は **0件**。
- **`localStorage` キー**: 意図しないキー衝突は検出されず（全8キー）。
- **境界値パターン**: `Math.round(Math.random())` や `<= arr.length` によるオフバイワンバグは検出されず。
- **セーブ相乗りフラグ（`openedChestIds`）**: 全60箇所の `add`/`has` 呼び出しのうち、`:` や `-joined` を欠くキー混入は **0件**。
- **データ定義整合性**: `FRESHNESS_TABLE`（83件）・`ALLY_SKILL_PROFILES`（70件）・`STAGE_BOSS_TYPE_IDX`（20件）と `ENEMY_TYPES` の間で未定義・範囲外参照は **0件**。

---

## 3. 今後の保守向け推奨ステップ

1. **テスト実行**: 個別確認や絞り込みには `npm run test:runner -- --filter=<語句>` または `--continue` を活用してください（`scripts/run-tests.mjs`）。
2. **依存関係導入環境での確認**:
   - `npm install` 後に `npm run test:runner -- --continue`（`rolldown` / `jsdom` 依存テスト含む407件全実行）
   - `npm run typecheck`（`PROGRESS.md` 記録上の既存エラー128件の段階的削減）
3. **長期開発を続ける場合**:
   - `js/maze-generate.ts`（12,776行）、`js/sailing.ts`（10,400行）、`js/battle-effects.ts`（8,091行）、`js/battle-ui.ts`（6,799行）の責務分割
   - `js/save.ts` / `js/island-todo.ts` の `openedChestIds` 相乗りフラグのマイグレーション分離
