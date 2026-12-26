/*
  周DD: 島住民・家具効果・島メニュー導線・島の日常の状態遷移(3巡目)
  - 島メニュー解放案内・図鑑コンプリートお祝い・店紹介・イベント解放通知の
    待ちタイマーが、島メニューからタイトルへ戻ったあとタイトル画面の上で
    発火しない(周BX日替わり案内・周DC釣りアタリと同系統。
    islandOverlayOpen はタイトルへ戻っても立ったままのため)
  - 家具効果の反映済み合計は復元時に合計上限(HP70/攻撃12/MP25)で止まる
    (上限を超えた記録を読み込むと、差分反映で最大HP等が潰れていた)
  - 島メニューを開くたび、やること帳バッジも現在の冒険に合わせ直す
    (セーブ置き換え後に置き換え前の件数が残っていた)
  - タイトル背景の島でも住民・ペット・島NPCの待機が進む
    (タイトルへ戻ると歩行途中の姿勢・まばたき途中で凍っていた)
  - 回帰: 家具効果は種類ごと1回・上限つき、常時ボタン2つ、
    既知の判断待ち(未所持一覧の表示・初期7種の重複付与・道具「行く」の
    家具上着地・住民/ペットとの衝突なし)は現状のまま変えていない
  実行方法: node test/test_audit_dd_island_daily3_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const dex = read('js/island-dex.ts');
const stage = read('js/island-stage.ts');
const deco = read('js/island-decoration.ts');
const html = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function slice(src, start, end) {
  const i = src.indexOf(start);
  if (i < 0) return '';
  const j = end ? src.indexOf(end, i + start.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
}
const titleGuard = /typeof titleScreenOpen !== 'undefined' && titleScreenOpen/;

console.log('\n[島の案内タイマー: タイトル画面で発火しない]');
const menuUnlock = slice(dex, 'function checkIslandMenuUnlockTutorials', 'window.checkIslandMenuUnlockTutorials');
check('島メニュー解放案内はタイトルでは待ち直す', titleGuard.test(menuUnlock),
  'checkIslandMenuUnlockTutorials に titleScreenOpen 判定がない');
const dexCeleb = slice(dex, 'function checkDexCompleteCelebration', 'window.checkDexCompleteCelebration');
check('図鑑コンプリートお祝いはタイトルでは待ち直す', titleGuard.test(dexCeleb),
  'checkDexCompleteCelebration に titleScreenOpen 判定がない');
const shopReveal = slice(stage, 'function checkShopRevealEvents', '/**\n * ステージ4クリア後');
check('店紹介はタイトルでは待ち直す', titleGuard.test(shopReveal),
  'checkShopRevealEvents に titleScreenOpen 判定がない');
const eventNotice = slice(stage, 'function checkEventStageUnlockNotice', 'function renderEventStageCard');
check('イベント解放通知はタイトルでは待ち直す', titleGuard.test(eventNotice),
  'checkEventStageUnlockNotice に titleScreenOpen 判定がない');
// 待ち直しであって破棄ではない(つづきからで島へ戻れば出る。既読フラグを消費しない)
check('タイトル待ちは再予約する(案内を捨てない)',
  /titleScreenOpen[\s\S]{0,700}setTimeout\(waitForQuiet, 700\)/.test(menuUnlock)
  && /titleScreenOpen[\s\S]{0,700}setTimeout\(waitForQuiet, 700\)/.test(dexCeleb)
  && /titleScreenOpen[\s\S]{0,700}setTimeout\(tick, 500\)/.test(shopReveal)
  && /titleScreenOpen[\s\S]{0,400}setTimeout\(tick, 500\)/.test(eventNotice));

console.log('\n[家具効果: 反映済み合計の復元は上限で止まる]');
// 実コードの上限と setter を抜き出して数値で確かめる
const capsMatch = deco.match(/const DECORATION_BONUS_CAPS[^=]*= \{ hp: (\d+), atk: (\d+), mp: (\d+) \}/);
check('合計上限は HP70/攻撃12/MP25 のまま',
  !!capsMatch && capsMatch[1] === '70' && capsMatch[2] === '12' && capsMatch[3] === '25');
const setter = slice(deco, 'function setDecorationBonusApplied', 'window.setDecorationBonusApplied');
check('反映済み合計の復元が上限で止まる',
  setter.includes('DECORATION_BONUS_CAPS.hp')
  && setter.includes('DECORATION_BONUS_CAPS.atk')
  && setter.includes('DECORATION_BONUS_CAPS.mp'),
  setter);
check('家具効果の実判定は種類ごと1回・上限つき(回帰)',
  deco.includes('[...new Set(kinds)]')
  && deco.includes('Math.min(total.hp, DECORATION_BONUS_CAPS.hp)'));

console.log('\n[島メニュー: やること帳バッジを開くたび合わせ直す]');
const unlocks = slice(dex, 'function updateIslandMenuUnlocks', 'window.updateIslandMenuUnlocks');
check('メニュー解放更新でやること帳バッジも更新する',
  unlocks.includes('updateTodoAttentionBadge'),
  'updateIslandMenuUnlocks にバッジ更新がない');
check('メニュートグルで解放更新が走る(回帰)',
  dex.includes("document.getElementById('btn-island-menu-toggle')?.addEventListener('click', updateIslandMenuUnlocks)"));

console.log('\n[タイトル背景: 住民・ペット・島NPCの待機が進む]');
const titlePreview = slice(stage, 'function updateTitleIslandPreview', '(window as any).updateTitleIslandPreview');
check('タイトル背景で住民・ペットの更新が進む',
  titlePreview.includes('updateIslandLife'),
  'updateTitleIslandPreview に updateIslandLife がない');
check('タイトル背景でタケオ・ムキムキマンの待機が進む',
  titlePreview.includes('updateTakeoIdle') && titlePreview.includes('updateMukimukiIdle'));

console.log('\n[回帰: 常時ボタン・既知の判断待ちは現状のまま]');
check('常時ボタンは「家具をえらぶ」「おわる」の2つでundoボタンはない',
  html.includes('id="btn-decoration-editor-pick">家具をえらぶ</button>')
  && html.includes('id="btn-decoration-editor-close">おわる</button>')
  && !html.includes('btn-decoration-editor-undo'));
check('未所持家具一覧の表示は現状のまま(判断待ち・変更なし)',
  deco.includes('もっていない家具を見る'));
check('デコ解放報酬の初期7種付与は現状のまま(判断待ち・変更なし)',
  deco.includes('starterDefs.forEach(def => {'));
check('道具「行く」の着地は現状のまま(判断待ち・変更なし)',
  deco.includes('islandPlayer.position.x = slot.x;'));
const collide = slice(stage, 'function collidesWithIslandObstacles', 'function placeIslandPlayerAtSpawn');
check('住民・ペットとの衝突は現状のまま(判断待ち・変更なし)',
  !collide.includes('islandResidents') && !collide.includes('kenneyIslandPets'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
