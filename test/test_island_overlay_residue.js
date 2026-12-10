/*
  島オーバーレイ残留の根治 (2026/12/10) の回帰テスト
  - 出発カットシーンの締めで setupFn() が例外を投げても、島へ戻して通常操作を再開する
    (例外で closeIslandOverlay() に到達せず島表示が残り、フィールド更新が止まる事故の根治)
  - メインループの島分岐は表示スタイルだけでなく islandOverlayOpen も要求する
  - 店の閉じ処理・航行の戦闘復帰は、島を出たあとに走っても島オーバーレイを再表示しない
  - 島帰還の出迎えタイマーは、島を出ていたら会話を出さない
  実行方法: node test/test_island_overlay_residue.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const islandStage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const main = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');
const islandShop = fs.readFileSync(path.join(root, 'js/island-shop.ts'), 'utf8');
const islandFusion = fs.readFileSync(path.join(root, 'js/island-fusion.ts'), 'utf8');
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');
const battleUi = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function fnBody(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  return src.slice(i, i + 4000);
}

/* ---- 出発カットシーンの締め: setupFn の例外で島へ戻す ---- */
const finish = fnBody(islandStage, 'function finishDeparture()');
check('setupFn を try/catch で囲む', /try \{\s*\n\s*setupFn\(\);/.test(finish));
check('失敗時は島を開き直す', finish.includes('openIslandOverlay();'));
check('失敗時は操作ロックを解く', finish.includes('openingCutscenePlaying = false;'));
check('失敗時は理由をトーストで知らせる', finish.includes('ステージへ行けなかった'));
check('失敗時は暗転を解く', finish.includes("fadeEl.classList.add('hidden')"));
check('成功時は従来どおり島を閉じる', /setupFn\(\);\s*\n\s*\} catch/.test(finish) && finish.includes('closeIslandOverlay();'));

/* ---- メインループ: 島分岐はフラグも要求する ---- */
check('島分岐は islandOverlayOpen も要求する',
  main.includes('const islandFlagOpen') && main.includes('islandFlagOpen && document.getElementById'));

/* ---- 店の閉じ処理: 島を出たあとは再表示しない ---- */
const closeItem = fnBody(islandShop, 'function closeItemShop()');
const closeDiamond = fnBody(islandShop, 'function closeDiamondShop()');
const closeFusion = fnBody(islandFusion, 'function closeFusionShop()');
check('どうぐやを閉じても島外では再表示しない',
  closeItem.includes('islandOverlayOpen') && closeItem.indexOf('islandOverlayOpen') < closeItem.indexOf("style.display = 'block'"));
check('ダイヤショップを閉じても島外では再表示しない',
  closeDiamond.includes('islandOverlayOpen') && closeDiamond.indexOf('islandOverlayOpen') < closeDiamond.indexOf("style.display = 'block'"));
check('合成屋を閉じても島外では再表示しない',
  closeFusion.includes('islandOverlayOpen') && closeFusion.indexOf('islandOverlayOpen') < closeFusion.indexOf("style.display = 'block'"));

/* ---- 航行の戦闘復帰: 航行中だけ島表示へ戻す ---- */
const restore = fnBody(sailing, 'function sailRestoreIslandViewAfterBattle()');
check('戦闘復帰は航行中だけ島表示へ戻す',
  restore.includes('if (!sailingActive) return;') && restore.indexOf('sailingActive') < restore.indexOf("style.display = 'flex'"));

/* ---- ボス帰還の保険経路: 表示とフラグをそろえる ---- */
const bossReturn = fnBody(battleUi, 'function returnToIslandAfterBoss()');
check('帰還の保険経路はフラグも島に戻った状態へ合わせる',
  bossReturn.includes('islandOverlayOpen = true;'));

/* ---- 島帰還の出迎え: 島を出ていたら出さない ---- */
const openIsland = fnBody(islandStage, 'function openIslandOverlay()');
check('出迎えタイマーは島を出ていたら会話を出さない',
  openIsland.includes('if (!islandOverlayOpen) return;'));

/* ---- テストが npm test に登録されている ---- */
check('npm test に登録されている', (pkg.scripts.test || '').includes('test_island_overlay_residue.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
