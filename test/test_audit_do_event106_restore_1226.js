// test_audit_do_event106_restore_1226.js — リリース前チェック周DO(2026/12/26)
// イベント106・法廷・証拠探索・突きつけの状態遷移 3巡目+セーブ置き換え境界:
//  1. 証拠探索・突きつけ・法廷会話の畳み処理が共通入口
//     (resetTransientStateForSaveReplacement)に無かった。置き換え前の
//     証拠所持・幕・判定のまま置き換え後の冒険で正解を突きつけると、
//     未解放の冒険へ報酬・クリア記録(解放保護)が付いていた。
//  2. 証拠探索は自前の rAF とキー集合を持つため、縦持ちゲート中も
//     押しっぱなしキー・タップ行き先で歩き続けていた(メインループの
//     停止・全体キー消去が届かない)。周BRの blur/非表示と同じ系統。
//  3. 未解放106の詳細で見出しだけ「調査イベント」と出て、カード・詳細の
//     「？？？」と食い違い内容の種類が漏れていた。
// 数値・判定の強さ・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const eventStage = read('js/event-stage.ts');
const islandStage = read('js/island-stage.ts');
const saveTs = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => {
  const i = src.indexOf(from);
  if (i < 0) return '';
  const j = to ? src.indexOf(to, i + from.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
};

// ---- 1. セーブ置き換えの畳み入口(実コード) ----
{
  const events = { fieldCleanup: 0, courtCleanup: 0, overlayRemoved: 0, finish: 0, discard: 0 };
  const sandbox = {
    console,
    window: {
      finishStageRunLedger: () => { events.finish++; },
      discardStageRunLedger: () => { events.discard++; },
    },
  };
  sandbox.window.window = sandbox.window;
  const code = slice(eventStage, 'let nutritionTrialOverlayEl', '/** イベント106を開く');
  check('畳み入口の実コードを抽出できる', code.includes('closeNutritionTrialEvent'));
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);

  check('resetNutritionTrialForSaveRestore が公開される',
    typeof sandbox.window.resetNutritionTrialForSaveRestore === 'function');

  // 開いていないときは、他の入場の獲得台帳を捨てない
  if (typeof sandbox.window.resetNutritionTrialForSaveRestore === 'function') {
    sandbox.window.resetNutritionTrialForSaveRestore();
  }
  check('開いていないときは台帳に触らない',
    events.discard === 0 && events.finish === 0, JSON.stringify(events));

  // 探索・突きつけ中(オーバーレイ表示中)に置き換えた場合
  vm.runInContext(`
    nutritionTrialOverlayEl = { remove() { globalThis.__removed = (globalThis.__removed || 0) + 1; } };
    nutritionTrialFieldCleanup = () => { globalThis.__field = (globalThis.__field || 0) + 1; };
    nutritionTrialCourtCleanup = () => { globalThis.__court = (globalThis.__court || 0) + 1; };
  `, sandbox);
  if (typeof sandbox.window.resetNutritionTrialForSaveRestore === 'function') {
    sandbox.window.resetNutritionTrialForSaveRestore();
  }
  check('置き換えでオーバーレイを外す', sandbox.__removed === 1, JSON.stringify(events));
  check('置き換えで探索の入力・描画を片付ける', sandbox.__field === 1);
  check('置き換えで突きつけの描画を片付ける', sandbox.__court === 1);
  check('置き換えでは獲得台帳を捨てる(置き換え後の冒険へ見せない)',
    events.discard === 1 && events.finish === 0, JSON.stringify(events));

  // 二重に呼んでも何も起きない
  if (typeof sandbox.window.resetNutritionTrialForSaveRestore === 'function') {
    sandbox.window.resetNutritionTrialForSaveRestore();
  }
  check('畳みは二重呼び出しで副作用を繰り返さない',
    sandbox.__removed === 1 && events.discard === 1, JSON.stringify(events));
}
{
  const entry = slice(saveTs, 'function resetTransientStateForSaveReplacement',
    '(window as any).resetTransientStateForSaveReplacement = resetTransientStateForSaveReplacement;');
  check('共通入口がイベント106の畳みを呼ぶ',
    entry.includes('resetNutritionTrialForSaveRestore'));
}

// ---- 2. 縦持ちゲート中の探索停止 ----
{
  const field = slice(eventStage, 'const showEvidence = (note', '// 2026/12/17 追加(ユーザー要望): 突きつけ場面は');
  check('探索ステップが縦持ちゲートを見る',
    field.includes('isPortraitOrientationBlocked')
    || field.includes('portraitOrientationBlocked'));
  check('縦持ち中はキー・タップ行き先を落として待機へ戻す',
    /portrait[\s\S]{0,400}keys\.clear\(\)/.test(field)
    && /portrait[\s\S]{0,400}target = null/.test(field));
  check('縦持ちへ回した瞬間にも入力を落とす(描画待ちで歩行が残らない)',
    field.includes("window.matchMedia('(orientation: portrait)')")
    && field.includes('onPortraitChange')
    && field.includes("portraitMq.removeEventListener('change', onPortraitChange)"));
  check('blur/非表示の入力落としは従来どおり残る(周BR回帰)',
    field.includes("window.addEventListener('blur', onBlur)")
    && field.includes("document.addEventListener('visibilitychange', onVisibility)"));
}

// ---- 3. 未解放106の見出し漏れ ----
{
  const detail = slice(islandStage, 'function selectDirectEventStage', '/**\n * ステージをクリア済みかどうか');
  check('未解放の見出しは内容の種類を出さない',
    detail.includes("enemiesHeadingEl.textContent = unlocked && stageNo === 106 ? '調査イベント' : 'このステージに出現'"));
  check('未解放カードは？？？と解放条件だけ(回帰)',
    detail.length > 0
    && islandStage.includes('stage-item-text">？？？</div><small>🔒 ${getEventStageUnlockHint(event.no)}</small>'));
  check('解放はステージ7クリア・毎日開く(不変)',
    islandStage.includes('return cleared(7) || !!(garden && (garden.nutritionTrialClears || 0) >= 1);')
    && eventStage.includes('106: [1, 2, 3, 4, 5, 6]')
    && islandStage.includes("106: 'ステージ7をクリアすると解放されます'"));
}

// ---- 回帰: 最終形・幕構成・報酬・向き ----
{
  check('突きつけは実際の主人公・村人モデルで向かい合う(仮人形は失敗時のみ)',
    eventStage.includes('buildHeroModel') && eventStage.includes('buildVillagerNPC')
    && eventStage.includes('you.rotation.y = Math.PI / 2;')
    && eventStage.includes('villager.rotation.y = -Math.PI / 2;'));
  check('初回3幕・2回目以降は短い形(回帰)',
    (eventStage.match(/title: '第[123]幕/g) || []).length === 3
    && eventStage.includes('const storyMode = (eventGardenProgress.nutritionTrialClears || 0) === 0;')
    && eventStage.includes('if (storyMode) showIntro(); else showTestimonies();'));
  check('報酬は rewarded ガードで1回だけ(回帰)',
    eventStage.includes('if (!rewarded) {') && eventStage.includes('rewarded = true;'));
  check('探索の向き保持と幕切替の入口復帰(周BV回帰)',
    eventStage.includes('const fieldYaw = { value: 0 };')
    && eventStage.includes('fieldYaw.value = 0;'));
  check('話者でカメラが切り替わる(回帰)',
    eventStage.includes("if (active === 'villager') {")
    && eventStage.includes('camera.lookAt(0.7, 1.25, 0);')
    && eventStage.includes('camera.lookAt(-0.7, 1.25, 0);'));
}

check('package.json の test チェーンに登録されている',
  pkg.scripts.test.includes('node test/test_audit_do_event106_restore_1226.js'));
check('package.json に個別スクリプトがある',
  pkg.scripts['test:audit-do'] === 'node test/test_audit_do_event106_restore_1226.js');

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
