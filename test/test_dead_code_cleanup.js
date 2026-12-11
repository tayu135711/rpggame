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


console.log('\n[dead-code] 2026/12/11 棚卸し分: 削除したものが復活していない');
{
  const eventStage = read('js/event-stage.ts');
  check('イベント案内カード一式は無い', !/getEventGuideEntries|openEventGuideCard|checkEventGuideCard|guideShownDay|EVENT_GUIDE_INFO/.test(eventStage));
  check('曜日お知らせは残っている', /function checkEventWeekdayNotice/.test(eventStage));
  check('scaleEnemyAtk は無い(scaleEnemyHp は残る)', !/scaleEnemyAtk/.test(config) && /function scaleEnemyHp/.test(config));
  const battleUi = read('js/battle-ui.ts');
  check('window.isAutoBattle は無い(battleTimeScale は残る)', !/isAutoBattle/.test(battleUi) && /battleTimeScale/.test(battleUi));
  check('buildKinakoNPC は無い', !/buildKinakoNPC/.test(read('js/models-trainer.ts')));
  check('DIAMOND_DECORATION_WILLOWISP_PRICE は無い', !/DIAMOND_DECORATION_WILLOWISP_PRICE/.test(config));
  check('DAY_MS は無い(HOUR_MS は残る)', !/\bDAY_MS\b/.test(config) && /const HOUR_MS/.test(config));
  check('getStageVisualProfile は無い(台帳と検証は残る)', !/getStageVisualProfile/.test(config) && /STAGE_VISUAL_PROFILES/.test(config) && /validateStageVisualProfiles/.test(config));
  check('dashWasEmpty は無い(dashExhausted は残る)', !/dashWasEmpty/.test(config) && /dashExhausted/.test(config));
  check('BGM予備キーは無い(strongEnemy は残る)',
    !/^\s+(desert|desertLine|snowStage|dragonStage|mysteriousForest|autumnForest|stageGeneric1|superPeaceful|forestPlain|plaza):/m.test(config)
    && /^\s+strongEnemy:/m.test(config));
  const effects = read('js/battle-effects.ts');
  check('spawnBreathBeamFX は無い(薙ぎ払い版は残る)', !/spawnBreathBeamFX/.test(effects) && /function spawnBreathSweepFX/.test(effects));
  const freshness = read('js/freshness.ts');
  check('鮮度HTML2関数は無い(ドット版と文言版は残る)', !/getFreshnessDeadlineHtml|getFreshnessBadgeHtml/.test(freshness) && /getFreshnessDotHtml/.test(freshness) && /getFreshnessDeadlineText/.test(freshness));
  check('getTransitionLoadingTipLine は無い', !/getTransitionLoadingTipLine/.test(read('js/modal-manager.ts')));
  check('applyBlockySkin は無い(applyBlockyParts は残る)', !/applyBlockySkin/.test(read('js/models-blocky-hero.ts')) && /applyBlockyParts/.test(read('js/models-blocky-hero.ts')));
  check('hasEquipEffect は無い(統一ビューは残る)', !/hasEquipEffect/.test(read('js/party.ts')) && /getFighterEquipEffects/.test(read('js/party.ts')));
  const stomachSrc = read('js/stomach.ts');
  check('canRecoverNutritionBalance は無い(assessNutrition の recoveryNutrients が担う)', !/canRecoverNutritionBalance/.test(stomachSrc) && /recoveryNutrients/.test(stomachSrc));
  check('COMBO_WEAKNESS_MULT_CAP は無い', !/COMBO_WEAKNESS_MULT_CAP/.test(stomachSrc));
  check('activeBattleNutrient の get/set は無い(reset の echo 回数リセットは残る)',
    !/\bactiveBattleNutrient\b/.test(stomachSrc) && !/\bgetActiveBattleNutrient\b|\bsetActiveBattleNutrient\b/.test(stomachSrc)
    && /function resetActiveBattleNutrient/.test(stomachSrc) && /nutritionEchoCharges = 1/.test(stomachSrc));
  check('emergencyFoodLastAt は無い', !/emergencyFoodLastAt/.test(stomachSrc) && !/emergencyFoodLastAt/.test(read('js/save.ts')));
  check('isNightFishingSpotActive は無い(表示判定は残る)', !/isNightFishingSpotActive/.test(read('js/weather-time.ts')) && /updateNightFishingSpot/.test(read('js/weather-time.ts')));
  check('isFacingTarget は無い', !/function isFacingTarget/.test(read('js/island-scene.ts')));
  check('SHIP_PART_SLOTS は無い', !/SHIP_PART_SLOTS/.test(read('js/ship-parts.ts')));
  const onlineHub = read('js/online-hub.ts');
  check('online-hub の互換ラッパー2件は無い', !/onlineStartArenaBattle|onlineShowArenaRanking/.test(onlineHub) && /onlineRenderArenaRanking/.test(onlineHub));
  const infinite = read('js/infinite-island.ts');
  check('infinite の getter 2件は無い(getInfiniteSaveState は残る)', !/getInfiniteRecord|isInfiniteRunActive/.test(infinite) && /getInfiniteSaveState/.test(infinite));
  const shop = read('js/island-shop.ts');
  check('currentShopTheme は無い(currentShopNpc は残る)', !/currentShopTheme/.test(shop) && /currentShopNpc/.test(shop));
  check('dailyQuizResetAt は無い(dailyQuizDayKey は残る)', !/dailyQuizResetAt/.test(shop) && !/dailyQuizResetAt/.test(read('js/save.ts')) && /dailyQuizDayKey/.test(shop));
  const islandStage = read('js/island-stage.ts');
  check('portCooldownUntil は無い(portPromptAnswered は残る)', !/portCooldownUntil/.test(islandStage) && /portPromptAnswered/.test(islandStage));
  const compost = read('js/island-compost.ts');
  check('堆肥の丘の残骸は無い(在庫は残る)',
    !/compostHill|getCompostStage|isCompostUnlocked|compostGrowth|mountCompostHillToIsland|updateCompostHillAppearance/.test(compost)
    && /compostBerries/.test(compost) && /fieldVegetable/.test(compost));
  const indexHtml = read('index.html');
  check('#stage11-danger-vignette は無い(残り時間バッジは残る)', !/stage11-danger-vignette/.test(indexHtml) && !/stage11-danger-vignette/.test(style) && /#stage11-timer-badge/.test(style));
  check('傷んだ魚の「すてる」ボタンが配線されている', /discardSpoiledFishAndRefresh\(\)/.test(read('js/island-dex.ts')) && /function discardSpoiledFishAndRefresh/.test(read('js/island-fishing.ts')));
  const sailing = read('js/sailing.ts');
  check('sailing の sailDistanceToSegment は無い(テスト側の幾何ヘルパーへ移した)', !/sailDistanceToSegment/.test(sailing));
  check('getSailChartMarkers の定義は1つだけ(複製を返す)',
    (sailing.match(/\(window as any\)\.getSailChartMarkers =/g) || []).length === 1
    && /getSailChartMarkers = \(\): SailChartMarker\[\] => sailChartMarkers\.map/.test(sailing));
}

console.log(`\ndead code cleanup test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
