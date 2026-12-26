// test_audit_dl_sail_restore_1226.js — リリース前チェック周DL(2026/12/26)
// 船・航行・海図・港の状態遷移 3巡目+セーブ置き換え境界:
//  1. 航行・海図・港確認・お宝引き上げ・敵船エンカウント演出の畳み処理が
//     共通入口(resetTransientStateForSaveReplacement)に無かった。島で開ける
//     海図・海域お知らせ・解放演出は開いたまま設定から復元でき、置き換え前の
//     海域名・島名・行き先・直接移動確認が置き換え後の冒険へ残った。
//     航行を終えて島へ戻っても行き先・引き上げ失敗回数(補助/完璧ボーナス)・
//     敵船/漂流物の状態はメモリに残り、次の出航へ漏れた。
//  2. 船パーツ画面も畳みが無く、購入確認を開いたまま復元すると置き換え前の
//     確認で置き換え後の冒険の購入が成立し得た。改良演出タイマー・
//     プレビュー・旧所持表示も残った。
//  3. 遷移の暗転待ち(上陸・帰港・ゲート・直接移動)と引き上げ成功後の
//     受け取り待ちは、置き換え後に発火すると置き換え後の冒険へ
//     上陸・入場・お宝報酬が成立し得た。
// 数値・判定の強さ・報酬・解放条件・セーブ形式・船部品の価格/効果は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const sailingTs = read('js/sailing.ts');
const shipPartsTs = read('js/ship-parts.ts');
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
const runCode = (sandbox, code) => {
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  return sandbox;
};

// ---- 1. 航行・海図・引き上げ・海戦の畳み入口(実コード) ----
{
  const events = { closeDialogs: 0, salvageClose: 0, closeChart: 0, endSailing: 0,
    closeModals: [], ensureWatcher: 0, disposeFish: 0, fadeFromBlack: 0 };
  const els = {
    'sea-area-notice-title': { textContent: '新しい海域が開いた！' },
    'sea-area-notice-body': { innerHTML: '置き換え前の海域名' },
    'stage-unlock-reveal-title': { textContent: '置き換え前の島が解放されました！' },
    'stage-unlock-reveal-body': { textContent: '置き換え前の案内' },
  };
  const sandbox = {
    console,
    sailSaveEpoch: 0,
    sailingActive: true,
    sailTransitioning: true,
    sailChartOpen: true,
    sailChartTarget: { kind: 'port', stageNo: 16, name: '置き換え前の島' },
    sailChartPageAreaId: 4,
    sailChartMarkers: [{ kind: 'port', stageNo: 16 }],
    sailChartLabelPlacements: [{ text: '置き換え前の島' }],
    sailChartLabelCacheKey: 'old',
    sailChartAnimAreas: new Set([4]),
    sailChartAnimT: 0.5,
    sailChartShownRevealed: new Set([1, 2, 3, 4]),
    sailRevealedAreas: new Set([1]),
    sailSalvageOpen: true,
    sailSalvageState: { def: { id: 't4a' }, fails: 3, status: 'success' },
    sailSalvageFailsByTreasure: { t4a: 3, t1a: 1 },
    seaBattleActive: true,
    seaBattlePending: true,
    seaBattleShip: { def: { big: true } },
    seaBattleOutcome: 'win',
    sailPromptTarget: 'port:16',
    sailDeclinedKey: 'port:16',
    sailHomeArmed: true,
    sailSpeed: 9,
    sailTurnVel: 1,
    sailInputVecX: 1,
    sailInputVecZ: 1,
    sailGateCooldownUntil: 99999,
    sailGateToastAt: 99999,
    sailWhirlpoolState: { boostUntil: 99999, insideId: 'w1', cooldownUntil: { w1: 1 } },
    sailBoostFx: 1,
    sailShipDashingNow: true,
    sailTurtleWalkActive: true,
    sailTurtleMooringBlend: { t: 0.5 },
    sailSeenEnemyShipToast: true,
    sailStage11Revealed: true,
    sailCurrentAreaId: 4,
    sailAreaNoticeTimer: 123,
    seaFishAnim: { fish: { id: 'fish' } },
    sailEnemyShips: [
      { mode: 'gone', respawnAt: 99999, immunityUntil: 99999, chaseSpeedNow: 5 },
      { mode: 'chase', respawnAt: 0, immunityUntil: 0, chaseSpeedNow: 5 },
    ],
    sailDriftStates: [{ taken: true, respawnAt: 99999, exit01: 0.5, enter01: undefined }],
    sailTreasures: [{ exit01: 0.5, enter01: undefined }],
    sailGiants: [{ mode: 'chase', cooldownUntil: 99999, escapeHold: 2, chaseAt: 1 }],
    sailCloseDialogs: () => { events.closeDialogs++; },
    sailSalvageClose: () => {
      events.salvageClose++;
      sandbox.sailSalvageOpen = false;
      sandbox.sailSalvageState = null;
    },
    sailRestoreSeaBattleContext: () => {},
    closeSeaChart: () => { events.closeChart++; sandbox.sailChartOpen = false; },
    sailRevealStopRender: () => {},
    closeModal: (id) => { events.closeModals.push(id); },
    sailEnsureAreaNoticeWatcher: () => { events.ensureWatcher++; },
    sailWhirlpoolInitialState: () => ({ boostUntil: 0, insideId: null, cooldownUntil: {} }),
    sailResetBigShipPresence: () => {},
    sailHideHint: () => {},
    sailUpdatePromptButton: () => {},
    sailDisposeObject: () => { events.disposeFish++; },
    endSailingMode: () => { events.endSailing++; sandbox.sailingActive = false; },
    sailApplyAreaVisibility: () => {},
    sailRefreshHiddenIsland: () => {},
    sailRefreshGateVisuals: () => {},
    sailFadeFromBlack: () => { events.fadeFromBlack++; },
    clearInterval: () => {},
    document: { getElementById: (id) => els[id] || null },
    window: { clearInterval: () => {} },
  };
  sandbox.window.window = sandbox.window;
  const code = sailingTs.includes('function resetSailingStateForSaveRestore')
    ? slice(sailingTs, '// 周DL: 航行の畳み入口',
      '(window as any).resetSailingStateForSaveRestore = resetSailingStateForSaveRestore;')
      + '\n(window as any).resetSailingStateForSaveRestore = resetSailingStateForSaveRestore;'
    : '';
  runCode(sandbox, code);
  check('航行の置き換え畳み入口がある',
    typeof sandbox.window.resetSailingStateForSaveRestore === 'function');
  if (typeof sandbox.window.resetSailingStateForSaveRestore === 'function') {
    sandbox.resetSailingStateForSaveRestore();
  }
  check('世代を進める(遷移・引き上げ受け取りの遅延発火を止めるため)',
    sandbox.sailSaveEpoch === 1);
  check('港・ゲート等の確認を全部閉じる', events.closeDialogs >= 1);
  check('引き上げを閉じ、失敗回数(補助・完璧ボーナス条件)を持ち越さない',
    events.salvageClose === 1 && sandbox.sailSalvageOpen === false
      && Object.keys(sandbox.sailSalvageFailsByTreasure).length === 0);
  check('海戦の演出・結果控えを捨てる(置き換え後へ大船ボーナス等を漏らさない)',
    sandbox.seaBattleActive === false && sandbox.seaBattlePending === false
      && sandbox.seaBattleShip === null && sandbox.seaBattleOutcome === null);
  check('海図を閉じ、行き先・ページ・マーカー・旧ラベルを残さない',
    events.closeChart === 1 && sandbox.sailChartTarget === null
      && sandbox.sailChartPageAreaId === 1
      && sandbox.sailChartMarkers.length === 0
      && sandbox.sailChartLabelPlacements.length === 0
      && sandbox.sailChartLabelCacheKey === ''
      && sandbox.sailChartAnimAreas.size === 0 && sandbox.sailChartAnimT === 1
      && sandbox.sailChartShownRevealed.size === 1);
  check('海域お知らせ・解放演出を閉じ、旧海域名・旧島名を残さない',
    events.closeModals.includes('sea-area-notice-modal')
      && events.closeModals.includes('stage-unlock-reveal-modal')
      && els['sea-area-notice-title'].textContent === ''
      && els['sea-area-notice-body'].innerHTML === ''
      && els['stage-unlock-reveal-title'].textContent === ''
      && els['stage-unlock-reveal-body'].textContent === '');
  check('お知らせ見張りは置き換え後の状態で張り直す',
    sandbox.sailAreaNoticeTimer === null && events.ensureWatcher === 1);
  check('航行を畳み、速度・確認・遷移・渦潮ブーストを持ち越さない',
    events.endSailing === 1 && sandbox.sailingActive === false
      && sandbox.sailTransitioning === false && sandbox.sailSpeed === 0
      && sandbox.sailPromptTarget === null && sandbox.sailDeclinedKey === null
      && sandbox.sailWhirlpoolState.boostUntil === 0
      && sandbox.sailTurtleWalkActive === false
      && sandbox.sailCurrentAreaId === 1);
  check('敵船・漂流物・お宝目印・巨大生物の状態を初期へ戻す',
    sandbox.sailEnemyShips.every((s) => s.mode === 'patrol' && s.respawnAt === 0
        && s.immunityUntil === 0 && s.chaseSpeedNow === 0)
      && sandbox.sailDriftStates[0].taken === false
      && sandbox.sailDriftStates[0].respawnAt === 0
      && sandbox.sailTreasures[0].exit01 === undefined
      && sandbox.sailGiants[0].mode === 'wander'
      && sandbox.sailGiants[0].cooldownUntil === 0);
  check('海釣りの跳ね演出は通知を出さずに捨てる(島釣り畳みより前でも漏らさない)',
    events.disposeFish === 1 && sandbox.seaFishAnim === null);
}

// ---- 2. 遷移の暗転待ちは置き換え後に発火しない(実コード) ----
{
  const events = { landed: 0, fadeFromBlack: 0 };
  let scheduled = null;
  const sandbox = {
    console,
    sailSaveEpoch: 0,
    sailFadeFromBlack: () => { events.fadeFromBlack++; },
    window: {
      scheduleHeldTimeout: (fn) => { scheduled = fn; return { cancel: () => {} }; },
    },
    setTimeout: (fn) => { scheduled = fn; return 1; },
  };
  sandbox.window.window = sandbox.window;
  const code = slice(sailingTs, 'function sailScheduleTransition', 'function sailFadeToBlack');
  runCode(sandbox, code + '\nwindow.sailScheduleTransition = sailScheduleTransition;');
  sandbox.window.sailScheduleTransition(() => { events.landed++; }, 380);
  sandbox.sailSaveEpoch = 1; // 置き換えが起きた
  if (scheduled) scheduled();
  check('上陸・帰港・ゲート等の遷移は置き換え後に成立せず、暗転だけ解除する',
    events.landed === 0 && events.fadeFromBlack === 1,
    JSON.stringify(events));
  // 置き換えが無ければ従来どおり発火する(回帰)
  const events2 = { landed: 0 };
  let scheduled2 = null;
  const sandbox2 = {
    console,
    sailSaveEpoch: 0,
    sailFadeFromBlack: () => {},
    window: {
      scheduleHeldTimeout: (fn) => { scheduled2 = fn; return { cancel: () => {} }; },
    },
    setTimeout: (fn) => { scheduled2 = fn; return 1; },
  };
  sandbox2.window.window = sandbox2.window;
  runCode(sandbox2, code + '\nwindow.sailScheduleTransition = sailScheduleTransition;');
  sandbox2.window.sailScheduleTransition(() => { events2.landed++; }, 380);
  if (scheduled2) scheduled2();
  check('置き換えが無ければ遷移は従来どおり発火する(回帰)', events2.landed === 1);
  // 引き上げ成功後の受け取り待ちも世代で守る
  const salvageLoop = slice(sailingTs, 'function sailSalvageLoop', 'function sailSalvageReducedMotion');
  check('引き上げ成功後の受け取りは置き換え前の世代なら報酬を付けない',
    salvageLoop.includes('sailSaveEpoch')
      && /epochAtSalvageSuccess/.test(salvageLoop));
}

// ---- 3. 船パーツ画面の畳み入口(実コード) ----
{
  const events = { closeConfirm: [], stopPreview: 0, closeModals: [], saved: 0 };
  const els = {
    'ship-parts-modal': { style: { display: 'flex' } },
    'ship-parts-list': { innerHTML: '置き換え前の所持・価格' },
    'ship-parts-slots': { innerHTML: '置き換え前の装着' },
    'ship-parts-perf': { innerHTML: '置き換え前の性能' },
    'ship-parts-comment': { innerHTML: '置き換え前のひとこと' },
    'ship-parts-coins': { textContent: '所持コイン：99999' },
  };
  const sandbox = {
    console,
    clearTimeout,
    shipPartsSaveEpoch: 0,
    shipPartsSelectedSlot: 'sail',
    shipUpgradeFxTimer: setTimeout(() => {}, 60000),
    shipUpgradeFxCleanup: () => { sandbox.shipUpgradeFxTimer = null; },
    stopShipPreview: () => { events.stopPreview++; },
    closeModal: (id) => { events.closeModals.push(id); },
    saveGame: () => { events.saved++; },
    document: { getElementById: (id) => els[id] || null },
    window: {
      closeConfirmDialog: (id) => { events.closeConfirm.push(id); },
      saveGame: () => { events.saved++; },
    },
  };
  sandbox.window.window = sandbox.window;
  const code = shipPartsTs.includes('function resetShipPartsStateForSaveRestore')
    ? slice(shipPartsTs, '// 周DL: 船パーツの畳み入口',
      '(window as any).resetShipPartsStateForSaveRestore = resetShipPartsStateForSaveRestore;')
      + '\n(window as any).resetShipPartsStateForSaveRestore = resetShipPartsStateForSaveRestore;'
    : '';
  runCode(sandbox, code);
  check('船パーツの置き換え畳み入口がある',
    typeof sandbox.window.resetShipPartsStateForSaveRestore === 'function');
  if (typeof sandbox.window.resetShipPartsStateForSaveRestore === 'function') {
    sandbox.resetShipPartsStateForSaveRestore();
  }
  check('購入確認を閉じ、世代を進める(置き換え前の確認で買わせない)',
    events.closeConfirm.includes('ship-part-buy-confirm')
      && sandbox.shipPartsSaveEpoch === 1);
  check('改良演出・プレビューを止め、画面を保存せずに閉じる',
    sandbox.shipUpgradeFxTimer === null && events.stopPreview === 1
      && events.closeModals.includes('ship-parts-modal')
      && els['ship-parts-modal'].style.display === 'none'
      && events.saved === 0);
  check('旧所持・旧装着・旧性能・旧所持コイン表示を残さず、選択部位を戻す',
    els['ship-parts-list'].innerHTML === ''
      && els['ship-parts-slots'].innerHTML === ''
      && els['ship-parts-perf'].innerHTML === ''
      && els['ship-parts-comment'].innerHTML === ''
      && els['ship-parts-coins'].textContent === ''
      && sandbox.shipPartsSelectedSlot === 'hull');
  const buy = slice(shipPartsTs, 'function buyShipPart', '/* ---------------------------------------------------------\n   カスタマイズ画面の刷新');
  check('購入確定は開いた時点の世代と一致するときだけ成立する',
    buy.includes('shipPartsSaveEpoch') && /epochAtBuy/.test(buy));
  const offer = slice(shipPartsTs, 'function offerShipPartsAfterTalk', '(window as any).SHIP_PART_DEFS');
  check('整備士の案内会話の終了処理は置き換え後に画面を開かない',
    offer.includes('shipPartsSaveEpoch') && /epochAtOffer/.test(offer));
}

// ---- 4. 共通入口への配線(各ちょうど1回・順序)+回帰 ----
{
  const helper = slice(saveTs, 'function resetTransientStateForSaveReplacement',
    '(window as any).resetTransientStateForSaveReplacement');
  for (const name of [
    'resetSailingStateForSaveRestore',
    'resetShipPartsStateForSaveRestore',
  ]) {
    const count = (helper.match(new RegExp(`${name}\\(\\)`, 'g')) || []).length;
    check(`共通入口が ${name} をちょうど1回呼ぶ`, count === 1, `count=${count}`);
  }
  check('航行の畳みは戦闘の畳みより前(海戦の結果控えで報酬を付けないため)',
    helper.indexOf('resetSailingStateForSaveRestore()') >= 0
      && helper.indexOf('resetSailingStateForSaveRestore()')
        < helper.indexOf('resetBattleStateForSaveRestore()'));
  check('海釣りの畳みは従来どおり共通入口にある(回帰・周CZ)',
    (helper.match(/resetSeaFishingForSaveRestore\(\)/g) || []).length === 1);
  check('このテストが npm test に登録されている',
    pkg.scripts.test.includes('test_audit_dl_sail_restore_1226.js'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
