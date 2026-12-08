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

## B担当（協力ロビー作り直し）

### 終わったこと（B完了）
- js/coop-battle.ts の coopRenderLobby 系をカード型UIに作り直し。
  入口画面（coopRenderLobbyEntry）と部屋内ロビー（coopRenderLobbyRoom）に分割。
  - ボス選択カード（coopBossCard）: coopRenderBossModel＋coopBossImageCache の
    3Dプレビュー、名前、属性チップ（属性色）、難易度の星（1〜4段階）、
    ギミックチップ（SVGアイコン＋1行説明: ためて全体大技／しもべを呼ぶ／
    弱点属性が変わる／弱点で割れるシールド／1人を狙い続ける／HP半分で本気になる）、
    報酬コイン、初回クリア仲間、クリア済みバッジ。未解放（カビの皇帝）は
    グレースケール＋「むずかしいクリアで解放」表示で選択不可。
  - 形式はセグメント切替（1体戦／パーティ戦）。ホストのみ変更可、ゲストは
    選択状態が見えるだけ（disabled）。形式変更時は自分の準備を取り消して
    ready(空) を送る（coopClearMyReady。settings受信側も同処理）。
  - 部屋コードは大きな読み取り専用入力（選択可能）＋コピーボタン。
    navigator.clipboard 不可時は選択＋execCommand('copy')、それも不可なら
    「長押しでコピー」の案内表示（coopCopyRoomCode）。
  - メンバー一覧: アイコン（自分は実Fighter、他メンバーはスナップショットから
    coopBuildBattleFighter→getFighterIconUrl。お絵かきは drawn.iconUrl 優先、
    メンバー+種族でキャッシュ）＋名前＋ホストバッジ＋参加キャラ名＋準備状態
    （準備OK／準備中）。
  - 参加キャラ選択はカード（アイコン・名前・Lv・HP/MP・とくぎ名）。
    1体戦はカードを押すとその場で準備OK、パーティ戦は全員表示＋準備OKボタン。
  - 開始ボタンは全員準備（coopAllReady: readyFighters が非空）で .ready
    クラス（plum＋金リング＋脈動）になり、待ち中は「全員の準備待ち（n/m）」。
  - 1人挑戦は入口画面の専用カード＋ボスカード選択を引き継ぐ
    （coopStartSolo(bossKey, format)。部屋作成の初期難易度にも入口選択を反映）。
- 入力検証は A 実装の coopValidateRoomCode / COOP_CODE_ALPHABET /
  coopGenerateRoomCode を再利用（大文字化・文字種フィルタ・送信前検証を維持し、
  理由はトーストに加えて入力欄下にも表示）。Enterキーでも参加可。WS1007表示は維持。
- インラインスタイルを廃止し css/style.css に .coop-lobby-* / .coop-boss-* 等を追加。
  PC広画面は2列（左:形式+ボス、右:メンバー+参加キャラ+開始）、スマホ横持ち
  （max-width:900px / 横向き高さ540px以下）は1列スクロール。色は --plum 等の
  既存トークンと tag-panel の見た目言語に合わせ、ギミックアイコンは絵文字でなくSVG。
- モーダルの表示切替を style.display から hidden 属性へ変更
  （coopEnsureEl/coopClose/coopEnterBattleScreen/coopAbandonBattle）。
- 結果パネル「ロビーへ戻る」: solo はボス・形式を引き継いで再描画
  （従来は easy/party にリセットされていた）。非soloは readyFighters を空にして再描画。
- 見出しは「協力ボスバトル」のみで「オンライン」は使っていない。
  オンラインハブへの導線は作っていない（coopOpenLobby が専用画面として単体で動く）。

### テスト結果（B完了時点）
- test/test_coop_lobby.js（新規60件）: 全合格
  （ボスカード描画・星/報酬/ギミック・未解放表示と解放後の選択・コード検証の
  再利用と理由表示・1人挑戦引き継ぎ・形式切替で準備取消・開始ボタンの準備状態・
  他メンバー準備とアイコン・コピー成功/フォールバック・ロビー再描画・CSSクラス）
  package.json の test 連鎖末尾に追加済み。
- test_coop_battle_screen.js: 34 passed, 0 failed（Aの戦闘統合は無傷）
- test_online_features.js: 41 passed, 0 failed
- test_coop_attack.js: 124件合格
- npm run typecheck: 101件（着手前と同数。coop-battle.ts に新規エラーなし）
- npm run build: 成功。vite preview で配信200と dist CSS への新クラス反映を確認。

### 未確認（実機・実ブラウザ）
- 実ブラウザでの見え方（PC広画面／スマホ横持ちの実レイアウト・3Dプレビューの
  実際の描画・スクロール感）は未確認。jsdom のDOMテストと preview 配信確認まで。
  後段のまとめてブラウザ確認で見ること。
- 2台実機でのロビー往復（参加・準備・開始の実通信）は未確認（Aから継続）。
- iPhone Safari は未確認。

### 詰まっていること
- なし

### C/D/Fへの引き継ぎ
- C（アリーナ）: ロビー側で作ったカード作法（.coop-boss-card / .coop-fighter-card /
  .coop-segment / .coop-member-row のCSS）はアリーナ画面の編成・VS表示に流用できる。
  参加キャラカードの情報構成は「アイコン・名前・Lv・HP/MP・とくぎ名」。
  スナップショットからのアイコン生成は coopMemberIconUrl の方式
  （drawn.iconUrl優先→coopBuildBattleFighter→getFighterIconUrl、キャッシュ付き）が使える。
- D（機能別画面）: 協力ボスの入口は coopOpenLobby（window.CoopBattle.openLobby）。
  専用画面として単体で開く形を保ってあるので、島メニュー「あそぶ・つくる」の
  対戦系ボタンからそのまま呼べる。見出し・画面内に「オンライン」表記なし。
  クラウドセーブ未開始時は従来どおりトーストで案内して開かない。
- F（ステージ5ゲート）: Bではゲートを入れていない（指示どおり）。
  入口側（島メニューの協力ボスボタンと coopOpenLobby 呼び出し側）で効かせること。
  coopOpenLobby 自体にゲートを足す場合は、直接開かれた場合のロック表示も
  ロビー内に出す形がよい（未解放ボスカードの見せ方と揃えられる）。
- 形式変更で ready(空) を送るようになった。ホスト側の allReady 判定は
  「readyFighters が非空配列」で見ること（空配列は未準備）。

## C担当: アリーナ作り直し（C-1〜C-5）＋H-3＋PvP H-1/H-2（2026-12-08）

### 終わったこと
- コミット a3e344f「アリーナC-1/H-3: 専用画面・VS・結果パネルと登録検証適合」、
  caa5733「アリーナC-2〜C-5: 相手の技・敵MP・速さ再現、コマンド無効化、
  戦闘後HP/MP復元、ボス系BGM」、
  a49dfc1「PvP H-1/H-2: 部屋コード6文字化、手入力検証、1007表示確認」。
- アリーナ専用画面（js/online-hub.ts の onlineOpenArena、#arena-modal）。
  ホーム（戦績・登録編成カード・「編成を登録する」・「対戦相手を探す」・
  ランキング最小表示）→VS画面（相手名・相手編成カード・自分の編成・
  自分の勝敗）→戦闘→結果パネル（勝敗・獲得コイン・更新後勝敗・
  「もう一度対戦」「アリーナへ戻る」「島へ戻る」）。見出しは「アリーナ」のみ。
  オンラインハブのアリーナ節は専用画面へのランチャー（「アリーナへ」）に変更。
- 相手構築 onlineBuildArenaEnemy: coopNormalizeSnapshot で正規化し、
  種族は ENEMY_TYPES（進化は evolvedBuild、進化名でも引ける）、お絵かきは
  drawnVisual から buildDrawnAllyModel、主人公は buildHeroModel→
  buildTrainerModel→ブロブ。不明種族は types[0] に化けず属性色ブロブ＋
  相手の名前。種族のボス級ギミックは外し、属性・技・速さ・HP・攻撃力・
  敵MP（arenaMp/arenaMaxMp）をスナップショット通り再現。旧形式でも技が補われる。
- 敵行動 performArenaEnemyAction（js/battle-ui.ts、performEnemyActionCore の
  アリーナ分岐）: MPが足りるとき技抽選（回復80%・復活90%・挑発/バフ/攻撃/
  デバフ50%）、足りなければ通常攻撃。回復は傷ついた敵側味方へ、復活は
  arenaFaintedEnemies プールから1体1回まで、挑発は対象を寄せて防御上昇、
  バフ/デバフ/状態異常（こんらん・おこり・どく・束縛。にらみは束縛に寄せた）対応。
  ダメージは通常敵の ENEMY_ATK_MULT を掛けずスナップショットの攻撃力をそのまま使う。
  行動順は arenaSpeed×速さバフ。戦闘前HP/MPを控えて戦闘後に復元（消耗しない）。
- 戦闘中無効化: アイテム/捕獲/にげる/栄養コンボ（特殊必殺技）は使えない
  （ボタン無効化＋queueAllOut/executeCapture/btnItem のガード）。
  通常の総攻撃は可。アリーナでは通常の経験値・コイン報酬、図鑑登録、
  装備の戦闘開始効果（栄養素+1等）を出さない。BGMは boss3（ボス系）。
- H-3: 登録前に onlineSanitizeArenaSnapshot で validateParty 制約へ丸め、
  onlinePrepareArenaParty で coopApplySnapshotBudget（30KB）＋段階ドロップ
  （画像→技説明→お絵かき全体）。お絵かき画像は onlineShrinkImageDataUrl で
  縮小（160→120→96→64px、18,000字以内）を試み、無理なら落として色ブロブ再現。
  エラー分岐 onlineArenaRegisterErrorMessage: 403 save_not_eligible は現行表示、
  400 invalid_party は「編成データが登録条件に合いませんでした…」の専用表示。
- PvP H-1/H-2（js/online-room.ts）: 生成6文字化（文字集合は現行の32文字のまま）、
  pvpValidateRoomCode を協力側と同じ作法・理由文で新設（大文字化・文字種・
  長さ4〜6、送信前に理由表示）。入力欄は maxlength=6、入力時に大文字化＋
  文字種フィルタ。WS切断1007は「部屋コードが正しくありません。」表示（既存維持）。
  window.PvpRoomCode を公開。
- coopSkillSnapshot に hits / spdBuffMult / cleanseSelf / 状態異常系フィールドを
  追加（協力側は未使用項目を無視するので後方互換）。

### テスト結果（C完了時点）
- test/test_arena_rework.js（新規60件）: 全合格
  （スナップショット往復・進化・お絵かき・不明種族・旧形式、H-3丸め/予算/
  エラー文言、戦闘後HP/MP復元、敵MP技使用（攻撃/MP不足/回復/復活/バフ/
  挑発/デバフ）・速さ、コマンド無効化、BGMソース確認、PvPコード検証と
  参加・1007表示）。package.json の test 連鎖末尾に追加済み。
- test_online_features.js: 50 passed, 0 failed（新フローに更新）
- test_battle_arena.js: 95 passed, 0 failed
- test_coop_battle_screen.js: 34 passed, 0 failed
- test_pvp_battle.js: passed / test_coop_attack.js: 124件合格
- npm run typecheck: 101件（着手前と同数。新規エラーなし）
- npm run build: 成功

### 未確認（実機・実ブラウザ）
- 実ブラウザ・実機での見え方と操作感（PC広画面／スマホ横持ち）は未確認。
  jsdom テストとビルド確認まで。後段のまとめてブラウザ確認で見ること。
- アリーナ敵の技抽選確率とダメージ感の実機の感触は未確認。
- お絵かき画像の縮小（onlineShrinkImageDataUrl）の実ブラウザ動作は未確認
  （jsdom では画像読み込みが成立しないため、実質「落とす」経路のみ検証済み）。
- 本番バックエンドとの実通信（400 invalid_party の実応答含む）は未確認
  （モックで検証）。
- iPhone Safari は未確認。

### 詰まっていること
- なし

### D/Fへの引き継ぎ
- D（機能別画面）: アリーナ入口は onlineOpenArena
  （window.onlineOpenArena / window.OnlineHub.openArena）。専用画面として
  単体で開く形で、見出し・画面内に「オンライン」表記なし。島メニュー入口の
  配線はD担当。ハブのアリーナ節はDの画面分離までの暫定ランチャーなので、
  Dで外してよい。ランキングはアリーナ画面内に最小表示（順位・名前・勝敗）
  だけ置いてあるので、Dが整形すること。アリーナ画面内の主な関数:
  onlineRegisterArenaParty / onlineFindArenaOpponent / onlineBeginArenaBattle /
  onlineBuildArenaEnemy / onlineShowArenaResult（OnlineHub 経由でも公開）。
- F（ステージ5ゲート）: Cではゲートを入れていない（指示どおり）。
  入口側（島メニューのアリーナボタンと onlineOpenArena 呼び出し側）で
  効かせること。PvP部屋コード対戦も同様に入口側で。
- アリーナ敵の技抽選確率（回復80%・復活90%・他50%）とダメージ
  （ENEMY_ATK_MULT なし）は実機の感触で調整する前提。数値を変える場合は
  test_arena_rework.js の期待値（通常攻撃ダメージ等）も合わせて直すこと。
