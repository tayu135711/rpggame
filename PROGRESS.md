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

## D+E+F+I担当（機能別画面化・タイトル整理・ステージ5ゲート・常時全画面）

### 終わったこと
- F（コミット 17bae06）: 判定ヘルパーを js/config.ts に一本化
  （isVersusUnlocked / requireVersusUnlocked / VERSUS_LOCKED_MESSAGE /
  markVersusUnlockNotified）。アリーナ（open/find/begin/register）、
  協力（openLobby のロック表示＋create/join/solo）、部屋コード対戦
  （pvpOpen/pvpConnect）で共通に使う。ステージ5解放の瞬間に
  unlockNextStageAndSave が storyFlags.versusUnlockNotified で一度だけ記録し、
  解放演出のあと（1400ms）にトースト通知＋島メニュー説明文の更新。
- D（コミット 8644632）: 「オンライン」ハブを解体。お知らせ
  （onlineOpenAnnouncements: 未読ドット＋日付＋本文、開いたら既読化）、
  プレゼントボックス（onlineOpenPresents: カード＋受け取る＋受け取り済み、
  pending grant処理は維持）、ご意見箱（onlineOpenFeedback: カテゴリ＋本文＋
  文字数＋送信結果表示）の専用画面を新設。旧 onlineOpenHub は
  onlineOpenFeature（セクション名→機能別画面の振り分け）として互換維持。
  ランキングは順位リスト化（上位20件取得、自分の順位行＋「あなたはN位」/
  範囲外表示、上位3位の色分け）。島メニュー: btn-open-online 廃止、
  「あそぶ・つくる」にアリーナ/協力ボス、新セクション「おたより」
  （お知らせ/プレゼント、横並び小ボタン＋未読・未受取ドット）、
  「システム」にご意見箱。対戦系ボタンは最初から見せ、未解放中は
  説明文「ステージ5が開くと遊べるよ」＋ロック見た目（押すと条件を伝える）。
  CSSは機能クラス化（PC広画面2列／スマホ横持ち1列）。
- E（コミット 91f7d8a）: タイトル右上に小さな入口が縦連なり
  （⚙設定/📢お知らせ/ポスターSVG=ご意見箱/プレゼント箱SVG、文字ラベル＋
  未読・未受取バッジ）。「タップしてスタート」前から押せる（配線は起動時、
  開くときにクラウド初期化も始める）。左下は「つづきから」「はじめから」だけ。
  セーブなし=「はじめから」だけ表示（つづきからは hidden）、セーブあり=
  つづきから主（大きく）・はじめから副（title-btn-sub）。矢印キーは
  非表示ボタンに止まらない。はじめから確認は消える進行（到達ステージ・
  仲間数、セーブから安全に読める範囲）とクラウド上書き注意を明記し、
  「やめる」に初期フォーカス。ConfirmDialog に keyboardFollowsFocus を追加し、
  この確認では決定キーもフォーカス側に従う（他ダイアログの共有ルールは不変）。
  ミュートボタンは右下（バージョン表示の上）へ移し、右上入口・下部バーと
  重ならない配置にした。
  クラウド混入の確認結果: 従来は「はじめから」でローカルセーブを消した直後に
  起動時チェック（cloudCheckRemoteAtStartup）が走ると、ローカル無しを理由に
  クラウドの旧セーブを自動取り込みして復活する経路があった。対策として
  deleteSave→CloudSave.onLocalSaveDeleted で旧セーブの控え・保留同期を捨て、
  新しい冒険の最初のセーブが書かれるまで自動取り込みを止める
  （cloudSuppressAdoptAfterDelete）。最初のセーブ同期でクラウドは上書きされる。
  他端末が先に更新していた場合は従来どおり競合ダイアログで選ぶ。
- I（コミット ad6d4f2）: #btn-fullscreen-toggle と切替ハンドラを削除。
  「タップしてスタート」（openTitleMenu）と右上入口の最初のタップで
  requestFullscreen。解除されたら次のタップ/キーで再び全画面化
  （入力欄フォーカス中は再要求しない。解除時の案内トーストは一度だけ）。
  requestFullscreen 非対応環境はガードして何もしない。
  fullscreenchange では既存の resize 経路を発火してキャンバスを再計算する
  （縦持ちゲートはCSS判定のため影響なし）。manifest display を fullscreen に。

### テスト結果（D+E+F+I完了時点）
- test/test_title_gate_fullscreen.js（新規49件）: 全合格
  （ゲート開閉・ロック表示・解放通知一度だけ・タイトル出し分け・
  確認ダイアログのキャンセル/決定・クラウド復活防止・全画面の再入と入力ガード）
  package.json の test 連鎖末尾に追加済み。
- test_online_features.js: 67 passed, 0 failed（機能別画面の流れに更新）
- test_title_screen.js: 全件合格（右上入口・出し分け・確認の静的チェック追加）
- test_island_menu_groups.js: 合格（4グループに更新）
- test_coop_battle_screen.js 34件 / test_coop_lobby.js 60件 /
  test_arena_rework.js 60件 / test_pvp_battle.js / test_stage_unlock_reveal.js 32件 /
  test_cloud_save.js 12件 / test_battle_arena.js 95件 / test_coop_attack.js 124件 /
  test_coop_lockon.js / test_loading_screens.js: 全合格
- test_battle_layout.js: 77合格/1不合格（resolveRound のフェード数チェック。
  着手前の 71ade01 でも同じ1件が落ちる既存失敗で、本作業とは無関係）
- npm run typecheck: 101件（着手前と同数。新規エラーなし）
- npm run build: 成功。vite preview で200と dist/manifest.json の
  display:fullscreen を確認。

### 未確認（実機・実ブラウザ）
- 実ブラウザ・実機での見え方（タイトル右上入口と左下メニューの重なり、
  機能別画面の2列/1列レイアウト、島メニューの長さ）は未確認。
  jsdom テストと preview 配信確認まで。後段のまとめてブラウザ確認で見ること。
- 実機での常時全画面の感触（Esc解除→タップ復帰、iPhone Safariで何も起きないこと）は未確認。
- 本番バックエンドとの実通信（お知らせ/プレゼント/ご意見の実応答）は未確認（モックで検証）。

### 詰まっていること
- なし

### 後段への引き継ぎ
- 全画面の再入はタップ/クリックに加えてキー入力でも行う（キーボード操作の
  プレイヤーが解除後に戻れるようにするため。入力欄フォーカス中は行わない）。
- 右上入口のポスター/プレゼント箱はインラインSVG（新規画像なし）。
  ⚙と📢はユーザー指定の文字マーク。
- 島メニューの対戦系ボタンは進行の最初から表示する（未解放中は条件表示）。
  料理・デコ・おえかき小屋の段階解放は従来どおり。
- 旧入口 OnlineHub.open/openSection は機能別画面への振り分けとして残してある。

## G（UI・見え方の磨き）＋全体検証＋H-4〜H-7（2026-12-08 夜）

### H-4 協力の権限チェック（コミット da523de）
- settings/start/turn_start/turn_result/submitted は from===hostId のみ受理
  （hostId 未確定時は無視）。commands は fighter.owner===from のみ格納。
- ready/start の fighters に人数上限（1体戦1・パーティ戦4）と数値上限
  （Lv300・最大HP100万・攻撃/MP10万・速度200・技数値も切り捨て）を適用。
- turn_result は現在ターン+1の未受理分だけ再生。turn_start は現在か次のターンのみ。
- テスト: test/test_coop_authority.js（新規31件）全合格。

### H-5 プレゼント二重付与防止（コミット 226e692）
- 付与済みIDをセーブ任意項目 claimedPresentIds へ移しクラウド同期対象に。
  旧セーブは項目なし＝空として読み、旧 localStorage 記録は読み込み時に移行。
- alreadyClaimed/409 の救済はセーブ記録を参照（内容不明の409では付与も記録もしない）。
- loadGame 後の window.consumables 実体ずれも修正（付与先が古い実体へ書かれる問題）。
- テスト: test/test_present_save_record.js（新規28件）全合格。

### H-7 切断表示と離脱導線（コミット 1a34472）
- 切断時にロビー/戦闘中とも「接続が切れました」＋「ロビーへ戻る」「島へ戻る」。
- 戦闘中の切断は aborted として結果・報酬経路を止める（切断後の turn_result も破棄）。
  勝敗確定後の切断は異常終了扱いにしない。ホスト引き継ぎはゲストへ通知。
  1007 は「部屋コードが正しくありません」と表示。
- テスト: test/test_coop_disconnect.js（新規23件）全合格。

### H-6 参加コード文字集合検証（コミット 249420a）
- 協力・PvPとも接続関数内部でも文字集合・長さ検証を通す二重化。
  協力入力フィルタにも6文字切り捨て。生成集合の差（協力Lなし/PvP Lあり）も固定。
- テスト: test/test_room_code_inputs.js（新規38件）全合格。

### 会話とモーダルの重なり修正（コミット 420f185）
- 会話中は島メニューのトグル・協力・アリーナ・お知らせ/プレゼント/ご意見箱・
  部屋コード対戦を開かない（isDialogueOpenNow を modal-manager に追加）。
- 戦闘開始時（startBattle）に開いているモーダルを掃除し、協力以外の戦闘では
  協力戦闘画面も閉じる（CoopBattle.exitBattleScreen を公開）。
- isOverlayElementVisible が hidden属性で開閉するモーダル（協力・アリーナ・
  機能別画面）を検出できず掃除から漏れていた問題も修正（計算済みスタイルで判定）。
  掃除で inline display:none が残っても開き直せるよう、表示時に inline を消す。
- テスト: test/test_dialogue_modal_guard.js（新規24件）全合格。

### G磨き（コミット b3db4fc ほか）
- スタンプバーを右下から左下へ移し半透明パネルを敷いた（コマンドドックとの
  重なり 280x92px を解消。ブラウザ計測で重なりなしを確認）。
- 協力情報バーのシールドゲージを CSS変数化、協力ログの色インラインをクラス化。
- 協力結果パネルに見出しクラスと勝敗アクセントを追加しアリーナ結果と統一。
- 島メニューのロック説明文を小さく詰めた（ボタン高 97→92px）。
- スマホ横持ち: アリーナVSは3列を保ち、協力ロビーの入口3列・部屋2列を保つ。
  PC広画面: アリーナ編成カード4列。ランキング順位色を読みやすく。
- フォーカス表示（:focus-visible の金枠）をスタンプ・ボスカード等へ追加。

### ブラウザ確認（shots/）
- scripts/e2e-online-polish-shots.mjs で PC 1600x900 とスマホ横持ち 844x390 を撮影。
  バックエンドAPIはモック、クラウド状態は localStorage シード。
- 確認済み: タイトル（セーブなし/あり・右上入口と左下メニューとミュート/
  バージョンの重なりなし）、全画面化と解除後の再タップ復帰、お知らせ/
  プレゼント/ご意見箱、島メニュー（ロック/解放後）、協力ロビー入口と
  1人挑戦の部屋、協力戦闘のコマンド選択とスタンプ、協力結果、アリーナ
  ホーム・VS・戦闘・結果。

### H-8 WSテキストping（コミット e85623c）
- PvP/協力とも接続中25秒ごとに {"type":"ping"} を送り、切断・離脱・終了で止める。
  二重起動防止つき。
- 協力 start/turn_result がWS受信上限64KBを超えないよう、fighters 全体に
  45KB予算ガードを適用（お絵かき画像から落とす）。
- テスト: test/test_ws_ping_unknown.js（新規24件）全合格。
  最大構成16体＋19KB画像でも start 27KB / turn_result 36KB / ready 12KB を実測。
- クライアントは start/left/rejected を送信しない（サーバー通知として受けるだけ）
  ことをコード確認済み。サーバー側の破棄挙動自体はバック側の確認対象。

### H-9 未知メッセージの無視（コミット bb4813c）
- PvP: 未知の t・JSON解析失敗・サーバー通知は例外にせず無視。rejected は
  入室拒否として明示処理。既知種類（hello/party/cmd/bg）の中身不正は従来どおり中断。
- 協力: 未知 type/kind の無視を明示（switch に default 追加）。
- テスト: test_ws_ping_unknown.js で固定（未知無視・既知不正は中断）。

### G磨き追加（コミット 08fa58b / e5ebfbd）
- スマホ横持ちでスタンプバーを1行スクロールにし行動順リストとの重なりを解消。
- UI土台テスト適合（12px未満フォント・hex直書き・40px未満ボタン高さを解消）。
  test_ui_foundation 全合格。

## 最終検証（2026-12-09、e5ebfbd 時点＋本追記）

### 対象テスト（全合格）
- test_coop_authority 31 / test_present_save_record 28 / test_coop_disconnect 23 /
  test_room_code_inputs 38 / test_dialogue_modal_guard 24 / test_ws_ping_unknown 24 /
  test_coop_battle_screen 34 / test_coop_lobby 60 / test_arena_rework 60 /
  test_online_features 67 / test_title_screen / test_title_gate_fullscreen 49 /
  test_island_menu_groups / test_pvp_battle / test_coop_attack 124 /
  test_coop_lockon / test_battle_arena 95 / test_stage_unlock_reveal 32 /
  test_cloud_save 12 / test_ui_foundation — すべて exit 0。
- typecheck: 本worktreeの node_modules が空のため、rpggame 側 tsc で代替実行し
  vite/client 型定義不足（環境要因）のみ。各担当の実行では既存101件・新規なし。
- build: 各担当で成功確認済み。

### 全体テスト（npm test 連鎖203件を個別実行）
- 193件合格。失敗10件の内訳:
  - 再実行で合格（環境フレーク/Bus error）: test_lategame_pacing /
    test_shadow_throttle / test_input_latch
  - 本ブランチ起因の退行（origin/main 3da60e8 では全合格を実測。親の最終検証で要修正）:
    - test_battle_layout: resolveRound フェード数チェック（true=2 false=4）
    - test_20261023_fixes: ボスふきだし関連1件
    - test_feature_flags: ステージ解放の付け替え1件（47 passed, 1 failed）
    - test_battle_timers: endBattle 冒頭の hideBossSpeech 位置チェック1件
    - test_lock_target_snapshot: 通常攻撃/とくぎの選択時控え2件
    - test_e2e_smoke: タケオ会話開始タイムアウト（既知フレークの階段ではなく
      会話開始で停止。会話ガードとの関係は要確認）
    - test_e2e_lategame: 港の出発確認タイムアウト
  - いずれもソース文字列・位置を数える静的チェック系が中心で、本ブランチの
    追加コード（協力分岐・会話ガード等）で前提がずれた可能性が高い。
    機能テスト（上記対象テスト）は全合格。

### ブラウザ確認（shots/、未コミット）
- scripts/e2e-online-polish-shots.mjs（未コミット）で PC 1600x900 と
  スマホ横持ち 844x390 を撮影33枚＋report.json（計測値付き）。
- 確認済み: タイトル（セーブなし/あり、右上入口列・左下主副・ミュート/
  バージョン重なりなし）、全画面化と解除後の再タップ復帰、お知らせ/
  プレゼント/ご意見箱、島メニュー（ロック/解放後）、協力ロビー入口と
  1人挑戦の部屋、協力戦闘のコマンド選択・スタンプ・結果、アリーナ
  ホーム・VS・戦闘・結果、会話中のメニューガード。
- 未確認: 実機（Pixel/iPhone Safari）、2台実機の協力往復、本番バックエンド
  実通信、長時間プレイの白画面。

### 作業ファイルの扱い
- shots/（スクリーンショット33枚＋report.json）: 未コミットで worktree に残置。
- scripts/e2e-online-polish-shots.mjs / scripts/verify-battles-parent.mjs:
  未コミットで残置（再撮影・検証用）。
- main へのマージはしていない。親が main 追従・マージ競合解決・最終検証・
  公開を行う。
