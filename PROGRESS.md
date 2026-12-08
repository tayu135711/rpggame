# 進捗メモ（feat/online-battle-polish）

## A担当（協力戦闘統合）

### 終わったこと（A完了）
- A-1: party.ts getAllFighters が協力戦闘中だけ window.coopBattleFighters を返す注入。
  実パーティHP/MP/アイテムには触らない。戦闘終了・放棄で必ず注入を外す。
- A-2: スナップショット拡張。coop/online 共通の buildSharedFighterSnapshot
  （isTrainer, appearance, gender, form, formColor, skin, evolved, element, spd,
  skill完全情報, drawn）。旧形式は coopNormalizeSnapshot で既定値を補う。
  onlineFighterSnapshot（online-hub.ts）は共通形へ委譲済み。
- A-3: COOP_BOSSES build を使うボス敵構築＋battle-scene.ts coopParty分岐。
  通常 startBattle 経路で入場（ボス登場SE・登場演出・BGMは通常ボス戦に寄せた。
  BGM: easy=boss1 / normal=boss3 / hard=boss5 / strongest=finalBattle）。
- A-4: コマンド入力は通常戦闘UI。queueAction に coopIntent {action,targetRef}、
  resolveRound 協力分岐が意図を集めてホストへ送る。turnQueue はローカル所有
  Fighter のみ（coopLocalFighters）。undo可。協力で無効化: 総攻撃・栄養コンボ・
  弁当につめる・アイテム・にげる・魔法のフォーク。選択状況と60秒残り時間は
  協力情報バーに表示。
- A-5: coopResolveTurn は維持し、CoopEvent に再生用情報（actor/target/skill/
  crit/召喚/ため/phase2/シールド等）を追加。全クライアントが通常戦闘の演出部品
  で再生し、再生後に権威stateで同期して次 startRound へ。しもべ召喚・撃破、
  シールドゲージ、弱点チップ、ため予告、phase2演出、戦闘不能/復活に対応。
  通常勝利処理（経験値・コイン・ドロップ・解放・図鑑）は通さない
  （handleEnemyDefeated を呼ばず、報酬倍率0・図鑑登録スキップ）。
  勝利/敗北パネル: coopGrantRewards の結果表示＋「ロビーへ戻る」「島へ戻る」。
- A-6: スタンプバー（既存8種）を戦闘画面内に統合。
- A-7: 協力情報バー（ターン数・弱点・シールド・ため・phase2・指名・しもべ数・
  選択状況・残り時間）。CSSは css/style.css に機能クラス追加（G担当で磨く前提）。
- A-8: solo（1人挑戦）も同経路。member_left のホスト引き継ぎは維持
  （再生中の引き継ぎは再生完了後にホストとして次ターンを開始する）。
- ホスト再生後に次ターンのコマンド選択が開かないバグを修正
  （coopPlayEvents のホスト分岐で needsRoundStart を立ててから coopHostBeginTurn）。
- 新規テスト test/test_coop_battle_screen.js（34件）追加、package.json の
  test 連鎖末尾にも追加。

### テスト結果（A完了時点）
- test_coop_battle_screen.js: 34 passed, 0 failed
  （意図キャプチャ→解決→再生でHP/MP/ボスHP/しもべが権威stateと一致、
  実パーティ無汚染、召喚・撃破再生、ホスト次ターン開始、無効化ボタン、H-1〜H-3）
- test_online_features.js: 41 passed, 0 failed
- test_coop_lockon.js: all passed
- test_coop_attack.js: 124件合格
- test_battle_arena.js: 95 passed, 0 failed
- test_pvp_battle.js: passed
- test_battle_actions.js: 36 passed, 1 failed
  （失敗は js/story.ts を読む既存チェックで、origin/main と差分なしの既存失敗）
- npm run typecheck: 101件（着手前と同数。変更ファイルに新規エラーなし）
- npm run build: 成功

### 未確認（実機・実通信）
- 実機での見え方・操作感（PC広画面／スマホ横持ち）は未確認
- 2台実機での協力戦闘（WebSocket往復・ホスト引き継ぎ）は未確認
- solo で勝利まで通す実ブラウザ確認は未確認
- iPhone Safari は未確認

### 詰まっていること
- なし

### H関連でやった分（A担当範囲）
- H-1 coop側: coopCreateRoom の生成コードを6文字化
  （COOP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', COOP_CODE_LENGTH = 6）
- H-2 coop側: coopValidateRoomCode（大文字化・文字種・長さ4〜6、理由付き）。
  ロビー入力は大文字化＋文字種フィルタ＋送信前検証。WS切断コード1007は
  「部屋コードが正しくありません」と表示。
- H-3 スナップショット生成側ガード: drawn の imageDataUrl/iconUrl が
  20,000文字超なら落とす。coopApplySnapshotBudget（30KB超で画像から落とす）を
  追加し、coopSetReady の送信前に適用。

### B担当への引き継ぎ
- ロビーUI作り直しの際は、入力検証に COOP_CODE_ALPHABET /
  coopGenerateRoomCode() / coopValidateRoomCode() を再利用すること。
  現行入力欄は maxLength=6・大文字化・文字種フィルタ済み。WS1007表示も実装済み。
- ロビーのボスプレビュー用 coopRenderBossModel() と coopBossImageCache は
  残してある（戦闘側では使っていない）。
- 方向修正（「全部オンラインってまとめない」）対応: Aの協力入口・戻り先は
  もともと協力ロビー専用画面前提で、結果パネルは「ロビーへ戻る」「島へ戻る」
  のみ。オンラインハブへの導線はないため、A側の作り直しは不要だった。
  協力ボスの入口は島メニュー「あそぶ・つくる」の対戦系に置く前提でよい。

### C担当への引き継ぎ
- アリーナ登録は buildSharedFighterSnapshot（onlineFighterSnapshot 経由）で
  拡張済みスナップショットが取れる。登録前に coopApplySnapshotBudget を
  適用すること（生成側でも20,000文字超の画像は落としてある）。
- H-3 のアリーナ側本実装（400 invalid_party の errorCode 別表示、
  validateParty 制約への適合確認）はC担当。Aでは未実装。

### F担当への引き継ぎ（2026-12-08 ユーザー確認済み）
- 「ローカル系はステージ5らへんで解放」は、部屋コード対戦・アリーナ・協力ボスを
  ステージ5解放時点で開く解釈で確定。お知らせ・プレゼント・ご意見箱は対象外
  （最初から使える）。指示書Fの通り。
- 方向修正により、ステージ5ゲートは各入口（協力ボス／アリーナ／部屋コード対戦）
  に個別に効かせること。協力ボス入口は「あそぶ・つくる」の対戦系。
