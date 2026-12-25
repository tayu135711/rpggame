/*
  周BZ: チュートリアル・実習・あそびかた導線・TODO/つぎの目的 2巡目
  - 実習オーバーレイ(捕獲/ラッピング/期限探し)が共通のオーバーレイ検出・
    フォーカス範囲・場面遷移の掃除から漏れていないか
    (漏れると Tab/Enter/X/Escape で背後のあそびかた・戦闘コマンドを
     操作でき、実習が次の場面へ残って本番判定が遅れて発火し得る)
  - あそびかたの説明文と実判定・実数値の機械照合(回帰)
  - TODO/つぎの目的が未解放・未発見の島名を漏らさないこと(回帰)
  実行方法: node test/test_audit_bz_tutorial_practice_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const modal = read('js/modal-manager.ts');
const dex = read('js/island-dex.ts');
const help = read('js/island-help.ts');
const todo = read('js/island-todo.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const battleCoop = read('js/battle-coop.ts');
const stomach = read('js/stomach.ts');
const freshness = read('js/freshness.ts');
const fishing = read('js/island-fishing.ts');
const config = read('js/config.ts');
const islandStage = read('js/island-stage.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[実習オーバーレイの共通検出・フォーカス・掃除]');
check('実習オーバーレイが共通走査(検出/フォーカス範囲)の対象',
  /OVERLAY_SCAN_SELECTOR = '[^']*\.fridge-practice-overlay/.test(modal));
check('実習オーバーレイは存在すれば表示中として扱う(CSS flex・inline空)',
  modal.includes("classList.contains('fridge-practice-overlay')")
  && /fridge-practice-overlay'\)\) return true/.test(modal));
check('場面遷移の掃除は実習をキャンセル経路で閉じる(とばす=本番へ進むを押さない)',
  modal.includes('__practiceCancel')
  && modal.indexOf('__practiceCancel') < modal.indexOf("button[id$=\"-close\"]"));
check('3実習すべてにキャンセルフックが付く(済み・本番消費なしの取消)',
  (dex.match(/__practiceCancel = cancel/g) || []).length >= 3,
  `件数=${(dex.match(/__practiceCancel = cancel/g) || []).length}`);
check('あそびかたのEscape/Xは実習表示中は背後で閉じない',
  help.includes("querySelector('.fridge-practice-overlay')"));
check('やること帳のEscape/Xは実習表示中は背後で閉じない',
  todo.includes("querySelector('.fridge-practice-overlay')"));
check('戦闘終了でも実習オーバーレイを片付ける(次の場面へ残さない)',
  /function cancelBattleOverlays\(\)[\s\S]{0,600}fridge-practice-overlay/.test(battleUi));

console.log('\n[あそびかた説明と実判定・実数値の照合]');
check('捕獲: ボス初回不可・再戦可・常時不可の例外が説明と判定で一致',
  indexHtml.includes('ボスは、はじめての戦いでは弁当につめられません')
  && indexHtml.includes('菌王のように弁当につめられない相手もいます')
  && battleUi.includes('e.type.uncatchable'));
check('捕獲実習の成功率目安が本番の基本式と一致',
  dex.includes('0.15 + (1 - hpPct / 100) * 0.65')
  && battleCommands.includes('const baseChance = 0.15 + (1 - hpPct) * 0.65'));
check('クラーケン全攻撃全体・部屋コード対戦単体が説明にある',
  indexHtml.includes('クラーケン大王は、こうげき・とくぎ・必殺のすべてが全体こうげきです（部屋コード対戦では単体）'));
check('食中毒: ランダム+3ターン・例外・持ち越しが説明と判定で一致',
  indexHtml.includes('3ターン以内に勝てないとゲームオーバー')
  && indexHtml.includes('にげても残りターンは次の戦闘へ持ち越します')
  && battleUi.includes('foodPoisonCarryOver')
  && stomach.includes('getFoodPoisonCarryRounds'));
check('弱点ヒット+25%・ザコ足止め/ボスこうげきダウンが一致',
  indexHtml.includes('追加ダメージ+25%')
  && stomach.includes('NUTRIENT_WEAKNESS_BONUS_RATE = 0.25')
  && battleCoop.includes('ザコ: 足止め / ボス: 攻撃力ダウン'));
check('こんらん・にらみはボス相手で半分が一致',
  indexHtml.includes('こんらん・にらみはボス相手だと付く確率が半分')
  && battleCommands.includes('const bossResist = t.isBoss ? 0.5 : 1'));
check('ステージ12以降ボスのデバフ無効が一致',
  indexHtml.includes('ステージ12以降のボスはデバフ無効')
  && config.includes('LATE_BOSS_DEBUFF_IMMUNE_STAGE'));
check('新鮮+5%・食べ頃+15%/1.5倍が一致',
  indexHtml.includes('戦闘のこうげきが少し上がります（+5%）')
  && indexHtml.includes('戦闘+15%・食べると力が1.5倍')
  && freshness.includes('こうげき+15%・食べる力1.5倍'));
check('釣り: レア3回・雨夜レアが出やすいが一致',
  indexHtml.includes('レアな魚は3回合わせる必要があり')
  && indexHtml.includes('雨の日と夜はレアな魚が出やすくなります')
  && fishing.includes('レア魚(ブリ・マグロ)は3回成功が必要'));
check('部屋コード6文字・協力1人1体が一致',
  indexHtml.includes('6文字の部屋コード')
  && indexHtml.includes('協力ボスは1人につき参加キャラ1体だけ'));
check('あそびかたに「クラウド」文言が無い',
  !indexHtml.slice(indexHtml.indexOf('id="help-modal"'), indexHtml.indexOf('id="party-modal"')).includes('クラウド'));

console.log('\n[TODO/つぎの目的の伏せ・鮮度]');
check('やること帳は未解放・未発見の島名を伏せる',
  todo.includes('nextStageConcealed') && todo.includes('つぎの島を船で探そう'));
check('つぎの目的は未発見の島名を伏せ、未解放は条件だけ出す',
  islandStage.includes('船で探しに行こう')
  && islandStage.includes('つぎの島は ${getStageUnlockConditionText(nextLocked.no)}'));
check('やること帳は開くたび・バッジ更新のたびに現在状態から組み立てる',
  todo.includes('function openTodoBook') && todo.includes('const entries = todoEntries();')
  && todo.includes('function updateTodoAttentionBadge'));
check('あそびかたの「いまのおすすめ」は開くたびに現在状態から出す',
  help.includes('getIslandGrowthStageCount') && help.includes('function openHelpBook'));

console.log(`\n周BZ: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
