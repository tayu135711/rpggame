/*
  デッドコード＋CSS整理 (2026/12/03 追加、zip dv) の回帰テスト
  使われていない関数・定数・変数・SFXと、古いUIのCSSブロックを削除した。
  削除したものが復活していないことと、残すべきもの(生きた関数・CSS)が
  残っていることを確認する。見た目の確認は実機で行うこと。
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
// クラス名のあとに -xxx が続くもの(例: .title-version-corner)は別物なので除外する
const clsGone = (style, name) => !new RegExp(`\\.${name}(?![-\\w])`).test(style);

console.log('\n[dead-code] JSの削除: 島の発見・ボックス画面');
const discovery = read('js/island-discovery.ts');
check('foragerクエストの残りは無い(openForageQuest/updateForageNpc/isForageNpcAvailable)', !/openForageQuest|updateForageNpc|isForageNpcAvailable/.test(discovery));
const dex = read('js/island-dex.ts');
check('ボックス画面のwindow関数は無い(actionCallFromBox/openStatusView/showEquipOptions/selectDenpaSlot/getBoxGuideState)', !/actionCallFromBox|openStatusView|showEquipOptions|selectDenpaSlot|getBoxGuideState/.test(dex));
check('getFighterRoleBadgeHtml は無い', !/getFighterRoleBadgeHtml/.test(dex));

console.log('\n[dead-code] JSの削除: エイリアス・書き込み・未使用関数');
const gfx = read('js/graphics-settings.ts');
check('openGameSettings/closeGameSettings のエイリアスは無い', !/openGameSettings|closeGameSettings/.test(gfx));
const config = read('js/config.ts');
check('window.getDashStamina は無い', !/window\.getDashStamina/.test(config));
check('ISLAND_EXPANSION_D_RADIUS は無い(半径はボーナス定数で足す)', !/ISLAND_EXPANSION_D_RADIUS/.test(config));
check('ISLAND_EXPANSION_RADIUS_BONUS_D は残っている', /const ISLAND_EXPANSION_RADIUS_BONUS_D\s*=/.test(config));
check('getStageIconMonsterType は無い', !/getStageIconMonsterType/.test(config));
check('SKILL_ROLE_BADGES は無い', !/SKILL_ROLE_BADGES/.test(config));
const cam = read('js/battle-camera.ts');
check('snapCameraToSkillFocus/cineTmpVec/cineIsReturningSlow/cineFxClass は無い', !/snapCameraToSkillFocus|cineTmpVec|cineIsReturningSlow|cineFxClass/.test(cam));
check('cineEnsureFx と cineReturnUntil は残っている', /cineEnsureFx/.test(cam) && /cineReturnUntil/.test(cam));
const audio = read('js/audio.ts');
check('未使用SFX whisper()/heartbeat() は無い', !/whisper\s*\(\)|heartbeat\s*\(\)/.test(audio));
check('window.audioVolumes の書き込みは無い', !/audioVolumes/.test(audio));
const stomach = read('js/stomach.ts');
check('formatNutritionCounts/getEatenBonusHtml は無い', !/formatNutritionCounts|getEatenBonusHtml/.test(stomach));
check('NUTRITION_BALANCE_BONUS_MAX は無い', !/NUTRITION_BALANCE_BONUS_MAX/.test(stomach));
check('eatenBonus の値自体は残っている(表示はパーティ画面側で作る)', /const eatenBonus/.test(stomach));
check('altarGateColorFor は無い', !/altarGateColorFor/.test(read('js/maze-stage10.ts')));
check('isAnyDecorationUiOpen は無い', !/isAnyDecorationUiOpen/.test(read('js/island-decoration.ts')));

console.log('\n[dead-code] JSの削除: ロックオン・宝箱・店・スカルプト');
const scene = read('js/battle-scene.ts');
check('makeLockOnTexture/buildLockOnReticleSprite は無い', !/makeLockOnTexture|buildLockOnReticleSprite/.test(scene));
check('lockOnReticleTrackedMesh/lockOnReacquireAt は無い', !/lockOnReticleTrackedMesh|lockOnReacquireAt/.test(scene));
check('updateLockOnReticle と lockOnReticle は残っている', /function updateLockOnReticle/.test(scene) && /lockOnReticle/.test(scene));
const main = read('js/main.ts');
check('showChestConfirm は無い(pendingChest も無い)', !/showChestConfirm|pendingChest/.test(main));
const shop = read('js/island-shop.ts');
check('shopCanvas のエイリアスは無い(sharedShopCanvas は残る)', !/\bshopCanvas\b/.test(shop) && /sharedShopCanvas/.test(shop));
const sculpt = read('js/models-stage6-8-sculpt.ts');
check('未使用の eye ヘルパーは無い', !/\beye\b/.test(sculpt));

console.log('\n[dead-code] CSS: #battle-screen → #battle-overlay');
const style = read('css/style.css');
check('#battle-screen はどこにも無い', !/#battle-screen/.test(style));
check('#battle-overlay が使われている', /#battle-overlay/.test(style));
check('戦闘に入るフェードインのセレクタが #battle-overlay になっている', /#battle-overlay\.battle-ui-entering/.test(style));

console.log('\n[dead-code] CSS: 古いタイトル画面');
['title-atmosphere', 'title-spark', 'title-cloud', 'title-topline', 'title-version', 'title-logo-badge', 'title-copy', 'title-btn-icon', 'title-bottom-panel', 'title-hero-art', 'food-protein'].forEach((name) => {
  check(`.${name} は無い`, clsGone(style, name));
});
check('title-sparkle/title-cloud-drift/title-food-float のキーフレームは無い', !/@keyframes title-sparkle|@keyframes title-cloud-drift|@keyframes title-food-float/.test(style));
check('生きたタイトル画面のCSSは残っている(#title-logo/.title-btn/.title-version-corner)', /#title-logo/.test(style) && /\.title-btn(?![-\w])/.test(style) && /\.title-version-corner/.test(style));
check('title-float のキーフレームは残っている(生きた #title-logo が使う)', /@keyframes title-float/.test(style));

console.log('\n[dead-code] CSS: 古い編成・装備画面');
['roster-row', 'roster-icon', 'roster-name', 'roster-stats', 'roster-card', 'roster-card-top', 'roster-card-stats', 'roster-hp-row', 'roster-hp-track', 'roster-stat-grid', 'roster-equip-line', 'roster-evolution', 'roster-card-actions', 'party-card-grid', 'party-lock-notice', 'party-subtitle', 'party-roster-heading', 'party-section', 'equipment-screen', 'equip-workspace', 'equip-compare-panel', 'equip-confirm-button', 'equip-party-strip'].forEach((name) => {
  check(`.${name} は無い`, clsGone(style, name));
});
check('生きた編成画面のCSSは残っている(.roster-badge/.roster-action-disabled/.party-count/#party-roster)', /\.roster-badge(?![-\w])/.test(style) && /\.roster-action-disabled/.test(style) && /\.party-count/.test(style) && /#party-roster/.test(style));
check('生きた装備画面のCSSは残っている(.equip-diff)', /\.equip-diff/.test(style));

console.log('\n[dead-code] CSS: 孤立したクラス・id');
['shop-category-heading', 'fusion-shop-summary', 'fusion-select', 'locked-check', 'monster-pill', 'nutrition-bias-note', 'area-summary', 'nutrition-delta', 'ally-card-element', 'chest-loot-sparkle', 'icon-stamina', 'fire-btn', 'water-btn', 'nature-btn', 'dark-btn', 'light-btn', 'altar-info-proof', 'battle-nutrition-tutorial', 'denpa-guide-add', 'denpa-guide-remove', 'box-role', 'box-interaction-guide', 'box-room', 'festival-stage-item', 'plan-weak', 'panel-box'].forEach((name) => {
  check(`.${name} は無い`, clsGone(style, name));
});
check('ガチャのCSSは無い(#gacha-tabs/#gacha-result/#gacha-charge)', !/#gacha-tabs(?![-\w])/.test(style) && !/#gacha-result/.test(style) && !/#gacha-charge/.test(style));
check('#meal-count-badge のルールは無い(コメントでの言及だけ残る)', !/#meal-count-badge\s*\{/.test(style));
check('.enemy-weakness-badge のクラスルールは無い(#enemy-weakness-badge のidは残る)', !/\.enemy-weakness-badge\s*\{/.test(style) && /#enemy-weakness-badge/.test(style));

console.log('\n[dead-code] CSS: 残すべき共通部品と構文');
check('.is-hidden と .modal-overlay.is-strong は残っている(共通部品)', /\.is-hidden/.test(style) && /\.modal-overlay\.is-strong/.test(style));
check('.battle-nutrition-weak-hint は残っている(モバイルで隠すルールごと)', /\.battle-nutrition-weak-hint/.test(style));
check('.modal-box は残っている', /\.modal-box/.test(style));
check('.boot-loading-done は残っている', /\.boot-loading-done/.test(style));
check('波括弧の数が合っている', (() => {
  const open = (style.match(/\{/g) || []).length;
  const close = (style.match(/\}/g) || []).length;
  return open === close && open > 0;
})());

console.log(`\ndead code cleanup test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
