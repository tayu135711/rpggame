# 進捗メモ（feat/online-battle-polish）

## A担当（協力戦闘統合）

### 終わったこと
- 指示書Aと現状コードの調査（coop-battle / battle-ui / battle-commands / battle-scene / party / online-hub）

### 次
- A-1: party.ts getAllFighters への協力注入、スナップショット拡張（coop/online共通形）
- A-3: ボス敵構築＋battle-scene coopParty分岐、戦闘画面への入口
- A-4: コマンド入力の協力分岐（coopIntent）
- A-5: CoopEvent拡張と通常戦闘演出での再生、結果パネル
- A-6/7: スタンプバー、協力情報バー、CSS
- テスト追加と実行

### 詰まっていること
- なし

### F担当への引き継ぎ（2026-12-08 ユーザー確認済み）
- 「ローカル系はステージ5らへんで解放」は、部屋コード対戦・アリーナ・協力ボスを
  ステージ5解放時点で開く解釈で確定。お知らせ・プレゼント・ご意見箱は対象外
  （最初から使える）。指示書Fの通り。
