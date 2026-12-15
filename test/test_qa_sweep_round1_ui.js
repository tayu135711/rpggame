// QAスイープ第1周・C担当(UI・画面遷移・スマホ系)のテスト。
//   ・今回の修正: isIslandMenuOpen() に島で開く3モーダル(ログインボーナス/畑/お絵かき)を追加、
//     ダイヤ購入の確認ダイアログが既に開いているときの無言ドロップにトーストを追加。
//   ・過去の修正の再確認: do(総攻撃の空きタップ)、ds(M3確認ダイアログ上書き競合・E2ガチャ確認・E3合成確認)、
//     dt(M10神社クイズボックス・デコレ配置チェック・旅人の守り一度だけ)。
//   ・購入フロー: コイン/ダイヤの買い物は残高チェック→減算の順で、マイナスにならないこと。
//   ・実行時チェック: 汎用確認ダイアログ(confirm-dialog.ts)と画面遷移ローディング(modal-manager.ts)を
//     仮想DOMで動かす。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { console.log('  [FAIL] ' + name + (detail ? '\n         ' + detail : '')); throw new Error('FAIL: ' + name); }
}
function fnBody(src, fnName) {
  const start = src.indexOf('function ' + fnName);
  if (start < 0) return null;
  const next = src.indexOf('\nfunction ', start + 10);
  return next < 0 ? src.slice(start) : src.slice(start, next);
}

const islandStage = read('js/island-stage.ts');
const islandShop = read('js/island-shop.ts');
const islandFusion = read('js/island-fusion.ts');
const villageTown = read('js/village-town.ts');
const confirmDialogSrc = read('js/confirm-dialog.ts');
const modalManagerSrc = read('js/modal-manager.ts');
const css = read('css/style.css');
const html = read('index.html');

// ---------- 1. 今回の修正: isIslandMenuOpen() の漏れ ----------
console.log('--- C1: 島で開くモーダルは移動ブロックに入る ---');
for (const id of ['login-bonus-modal', 'ally-draw-modal']) {
  check(`isIslandMenuOpen() が flexOpen('${id}') を含む`, islandStage.includes(`flexOpen('${id}')`));
  check(`index.html に #${id} がある`, html.includes(`id="${id}"`));
}
// 既存の網羅が残っていること(回帰防止)
for (const id of ['party-modal', 'dex-modal', 'shop-quiz-modal', 'shrine-quiz-modal', 'login-bonus-modal']) {
  check(`isIslandMenuOpen() が flexOpen('${id}') を含む(回帰)`, islandStage.includes(`flexOpen('${id}')`));
}

// ---------- 2. 今回の修正: ダイヤ購入の確認が既に開いているとき ----------
console.log('--- C2: ダイヤ購入の確認ダイアログの無言ドロップ ---');
{
  const body = fnBody(islandShop, 'confirmDiamondPurchase');
  check('confirmDiamondPurchase が openConfirmDialog の戻り値を見る', !!body && /const opened = openConfirmDialog/.test(body));
  check('開けなかったとき showToast で一言出す', !!body && /if \(!opened/.test(body) && body.includes('showToast'));
}

// ---------- 3. 過去の修正の再確認 ----------
// do: 総攻撃の空きタップ(総攻撃パネル本体がタップを受け止め、空き領域タップが通常攻撃にならない)
console.log('--- 過去の修正: do / ds / dt ---');
{
  const battleUi = read('js/battle-ui.ts');
  check('do: 戦闘のタップ判定が #battle-nutrition-feedback を除外する', battleUi.includes('#battle-nutrition-feedback'));
}
// ds M3: 確認ダイアログの上書き競合
check('ds M3: 開いている最中の openConfirmDialog は false を返す', /if \(confirmDialogOpen\) return false;/.test(confirmDialogSrc));
check('ds M3: 呼び出し側は true のときだけ promptOpen を立てる旨の注記がある', confirmDialogSrc.includes('true が返ったときだけ'));
// ds E2: 栄養装備の直接購入に確認(2026/12/06 ガチャ削除で置き換え)
check('ds E2: 栄養装備の購入は confirmDiamondPurchase を通す', islandShop.includes('confirmDiamondPurchase') && islandShop.includes('buyNutritionEquip'));
check('ds E2: ガチャの入口・演出が無い', !islandFusion.includes('btn-gacha-pull') && !islandFusion.includes('executeEquipGachaPull'));
// ds E3: 合成に確認
{
  const body = fnBody(islandFusion, 'executeFusion');
  check('ds E3: 合成は openConfirmDialog(id: fusion-execute) を挟む', !!body && body.includes("id: 'fusion-execute'"));
  check('ds E3: 確認の onYes のときだけ runFusion が走る', !!body && /onYes: runFusion/.test(body));
}
// dt M10: 神社クイズボックスのはみ出し
check('dt M10: #shrine-quiz-box に max-height: 82vh と overflow-y: auto', /#shrine-quiz-box \{ max-height: 82vh; overflow-y: auto; \}/.test(css));
// dt デコレ: 配置チェック
{
  const deco = read('js/island-decoration.ts');
  check('dt デコレ: canPlaceFreeDecorationAt が定義されている', deco.includes('function canPlaceFreeDecorationAt('));
  check('dt デコレ: 配置チェックが配置パスから呼ばれている', (deco.match(/canPlaceFreeDecorationAt\(/g) || []).length >= 3);
}
// dt 旅人の守り: 一度だけ
{
  const eventStage = read('js/event-stage.ts');
  check('dt 旅人の守り: ownsTravelerCharm() が装備中も含めて持っているか見る', eventStage.includes('function ownsTravelerCharm()'));
  // 2026/12/09 夜間点検で修正: 判定はクリア数≧3・未付与記録なし(旧セーブでも入手できるように)。
  // 挙動の検証は test_traveler_charm_grant.js。
  check('dt 旅人の守り: 難破船3回クリア報酬は持っているときは渡らない', /kind === 'wreck' && progress\.wreckClears >= 3 && !progress\.travelerCharmGranted/.test(eventStage) && /ownsTravelerCharm\(\)/.test(eventStage));
}

// ---------- 4. 購入フロー: 残高チェック→減算(マイナスにならない) ----------
console.log('--- 購入フロー: 残高チェックが減算より前 ---');
for (const fn of ['buyPotion', 'buyRevive', 'buyMpPotion', 'buyTierItem', 'buyDecorationItem', 'buyFishingRod', 'buyBait']) {
  const body = fnBody(islandShop, fn);
  // 2026/12/13 まとめ買い: くすり類は shopBulkCount が払える個数までに絞る形でも可
  check(`${fn}: coins 残高チェックが coins -= より前`, !!body && ((body.indexOf('coins <') >= 0 && body.indexOf('coins <') < body.indexOf('coins -=')) || (body.indexOf('shopBulkCount(') >= 0 && body.indexOf('shopBulkCount(') < body.indexOf('coins -='))));
}
for (const fn of ['buyCatchInsurance', 'buyExpBoost', 'buySweetScent', 'buyNutritionEquip']) {
  const body = fnBody(islandShop, fn);
  check(`${fn}: diamonds 残高チェックが diamonds -= より前`, !!body && body.indexOf('diamonds <') >= 0 && body.indexOf('diamonds <') < body.indexOf('diamonds -='));
}
// 2026/12/06 宝箱レア度: ウィルオウィスプは金の宝箱入手に移行し、購入関数は廃止された
check('buyWillOWispDecoration は廃止されている(金の宝箱入手に移行)', !fnBody(islandShop, 'buyWillOWispDecoration'));
// 2026/12/06 ガチャ削除: レア食材ガチャの購入関数も廃止された
check('buyRareFoodGacha は廃止されている(ガチャ削除)', !fnBody(islandShop, 'buyRareFoodGacha'));
check('buyNutritionEquip: 残高チェックで止まれば装備を増やさない', (() => {
  const body = fnBody(islandShop, 'buyNutritionEquip');
  return !!body && body.indexOf('diamonds < price') < body.indexOf('playerEquipInventory.push');
})());
// 売却: 装備中は売れない・存在しない装備は売れない
{
  const body = fnBody(islandShop, 'sellEquipItem');
  check('sellEquipItem: 存在しない装備は -1 で返す', !!body && body.includes('idx === -1'));
  check('sellEquipItem: 装備中は売らない', !!body && body.includes('if (eq.equippedTo) return;'));
}
// 村の店: 一度だけの品は二重購入できない
{
  const body = fnBody(villageTown, 'vtBuy');
  check('vtBuy: 一度だけの品は購入済みなら返す', !!body && body.includes('w.once && openedChestIds.has(flag)'));
  check('vtBuy: コイン不足なら買わない', !!body && body.indexOf('coins < w.price') < body.indexOf('coins -= w.price'));
}
// ログインボーナス: 二重受け取りしない(受け取り直後にボタンを無効化)
{
  const loginBonus = read('js/login-bonus.ts');
  const body = fnBody(loginBonus, 'claimLoginBonus');
  check('claimLoginBonus: 開いていない/受け取り済みなら返す', !!body && body.includes('if (!loginBonusOpen || loginBonusClaimedDays >= LOGIN_BONUS_REWARDS.length) return;'));
  check('claimLoginBonus: 受け取り後にボタンを disabled にする', !!body && body.includes('claimButton.disabled = true'));
}

// ---------- 5. CSS の土台(今回の変更で壊していないこと) ----------
console.log('--- CSS 土台 ---');
{
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of noComments) { if (ch === '{') depth++; if (ch === '}') depth--; }
  check('css/style.css の波括弧が釣り合う', depth === 0, 'depth=' + depth);
}
check('汎用確認パネルは .modal-overlay より前面(z-confirm+1)', css.includes('.confirm-panel--generic') && css.includes('z-index: calc(var(--z-confirm) + 1)'));

// ---------- 6. 実行時: 汎用確認ダイアログ ----------
console.log('--- 実行時: confirm-dialog.ts ---');
function makeEl() {
  const classes = new Set();
  const listeners = {};
  return {
    style: { display: 'none' },
    dataset: {},
    textContent: '',
    offsetWidth: 0,
    classList: {
      add(...n) { n.forEach((x) => classes.add(x)); },
      remove(...n) { n.forEach((x) => classes.delete(x)); },
      contains: (x) => classes.has(x),
    },
    setAttribute() {},
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    fire(type, ev) { (listeners[type] || []).forEach((fn) => fn(ev || {})); },
    focus() { this.focused = true; },
  };
}
{
  const panel = makeEl();
  const message = makeEl();
  const yesBtn = makeEl();
  const noBtn = makeEl();
  const keyListeners = [];
  const context = {
    document: { getElementById: (id) => ({ 'generic-confirm-panel': panel, 'generic-confirm-message': message, 'btn-generic-confirm-yes': yesBtn, 'btn-generic-confirm-no': noBtn }[id] || null) },
    window: { addEventListener: (type, fn) => { if (type === 'keydown') keyListeners.push(fn); } },
  };
  vm.createContext(context);
  const code = transformSync(path.join(root, 'js/confirm-dialog.ts'), confirmDialogSrc);
  assert.equal(code.errors.length, 0);
  vm.runInContext(code.code + '\nthis.qaConfirm = { openConfirmDialog, closeConfirmDialog };', context, { filename: 'confirm-dialog.ts' });
  const { openConfirmDialog, closeConfirmDialog } = context.qaConfirm;
  const keyEvent = (key) => ({ key, preventDefault() {}, stopPropagation() {} });

  let yesCount = 0;
  let noCount = 0;
  assert.equal(openConfirmDialog({ id: 'first', message: '1つめ', onYes: () => { yesCount++; }, onNo: () => { noCount++; } }), true);
  assert.equal(context.window.confirmDialogOpen, true);
  assert.equal(message.textContent, '1つめ');
  // 2つめは開かず、1つめのコールバックもメッセージも上書きされない(M3)
  assert.equal(openConfirmDialog({ id: 'second', message: '2つめ', onYes: () => { yesCount += 100; } }), false);
  assert.equal(message.textContent, '1つめ');
  // 別idの close は閉じない
  closeConfirmDialog('other-id');
  assert.equal(context.window.confirmDialogOpen, true);
  // はいボタンは1回だけ呼ぶ
  yesBtn.fire('click');
  assert.equal(yesCount, 1);
  assert.equal(context.window.confirmDialogOpen, false);
  assert.equal(panel.style.display, 'none');
  // 閉じたあとの Enter は何もしない(連打・キー長押しの二重実行なし)
  keyListeners.forEach((fn) => fn(keyEvent('Enter')));
  assert.equal(yesCount, 1);
  // キーボード決定も1回だけ
  assert.equal(openConfirmDialog({ message: 'キーボード', onYes: () => { yesCount++; }, onNo: () => { noCount++; } }), true);
  keyListeners.forEach((fn) => fn(keyEvent('Enter')));
  assert.equal(yesCount, 2);
  assert.equal(context.window.confirmDialogOpen, false);
  // Escape は「いいえ」
  assert.equal(openConfirmDialog({ message: 'キャンセル', onYes: () => { yesCount++; }, onNo: () => { noCount++; } }), true);
  keyListeners.forEach((fn) => fn(keyEvent('Escape')));
  assert.equal(noCount, 1);
  assert.equal(yesCount, 2);
  console.log('  [PASS] 確認ダイアログ: 上書き防止・はい/いいえ・キーボード・連打ガード');
  passed++;
}

// ---------- 7. 実行時: 画面遷移ローディング ----------
console.log('--- 実行時: modal-manager.ts の遷移ローディング ---');
{
  const screen = makeEl();
  const title = makeEl();
  const caption = makeEl();
  const scheduled = [];
  // 2026/12/16 公開CI修正: 最低表示待ち・片付けは保留タイマー
  // (scheduleHeldTimeout)経由で、tick を即時呼ぶだけでは満了しない
  // (残り時間は performance.now() の経過で減る)。偽時計を進めてから
  // tick を回し、タブ非表示中は残り時間が減らないことと、待ち時間
  // そのもの(最低表示2600ms・片付け320ms)が不変なことを固定する。
  let fakeNowMs = 0;
  const context = {
    performance: { now: () => fakeNowMs },
    document: { hidden: false, getElementById: (id) => ({ 'scene-transition-screen': screen, 'scene-transition-title': title, 'scene-transition-caption': caption }[id] || null) },
    window: {
      setTimeout: (cb) => { scheduled.push(cb); return scheduled.length; },
      clearTimeout() {},
      matchMedia: () => ({ matches: false }),
    },
  };
  vm.createContext(context);
  const code = transformSync(path.join(root, 'js/modal-manager.ts'), modalManagerSrc);
  assert.equal(code.errors.length, 0);
  vm.runInContext(code.code + '\nthis.qaModal = { showTransitionLoading, hideTransitionLoading, isTransitionLoadingVisible };', context, { filename: 'modal-manager.ts' });
  const qa = context.qaModal;
  assert.equal(qa.isTransitionLoadingVisible(), false);
  qa.hideTransitionLoading(); // 表示していないときの hide は何もしない
  assert.equal(scheduled.length, 0);
  qa.showTransitionLoading('battle');
  assert.equal(qa.isTransitionLoadingVisible(), true);
  assert.equal(screen.classList.contains('is-active'), true);
  assert.equal(title.textContent, '戦闘準備中……');
  qa.showTransitionLoading('stairs'); // 二重表示でも壊れない(タイトルが差し替わるだけ)
  assert.equal(title.textContent, '2かいへ のぼる……');
  assert.equal(qa.isTransitionLoadingVisible(), true);
  qa.hideTransitionLoading();
  // 2026/12/07 変更(ロード画面の見直し): 最低表示時間があるため、hide 直後は
  // まだ消えず、残り時間のタイマーが張られる。タイマーが進むと消え始める。
  assert.equal(screen.classList.contains('is-exiting'), false);
  assert.equal(qa.isTransitionLoadingVisible(), true);
  assert.equal(scheduled.length, 1);
  // 保留タイマーの tick を1回回す(満了しなければ次の tick が積まれる)
  const runNextScheduled = () => {
    assert.equal(scheduled.length >= 1, true);
    scheduled.shift()();
  };
  // タブ非表示中は時計が10秒進んでも最低表示の残り時間は減らない
  context.document.visibilityState = 'hidden';
  fakeNowMs += 10000;
  runNextScheduled();
  assert.equal(screen.classList.contains('is-exiting'), false);
  assert.equal(qa.isTransitionLoadingVisible(), true);
  context.document.visibilityState = 'visible';
  // 待ち時間そのものは不変: 非保留で2599msではまだ消えず、2600msで消え始める
  fakeNowMs += 2599;
  runNextScheduled();
  assert.equal(screen.classList.contains('is-exiting'), false);
  fakeNowMs += 1;
  runNextScheduled();
  assert.equal(screen.classList.contains('is-exiting'), true);
  assert.equal(qa.isTransitionLoadingVisible(), false);
  assert.equal(scheduled.length, 1);
  // 片付け(320ms)も保留タイマー経由: 319msでは残り、320msで外れる
  fakeNowMs += 319;
  runNextScheduled();
  assert.equal(screen.classList.contains('is-active'), true);
  fakeNowMs += 1;
  runNextScheduled();
  assert.equal(screen.classList.contains('is-active'), false);
  assert.equal(scheduled.length, 0);
  console.log('  [PASS] 遷移ローディング: 表示・非表示・二重表示・未表示時の hide');
  passed++;
}

// ---------- 8. package.json のチェーンにこのテストが入っている ----------
check('package.json の npm test に test_qa_sweep_round1_ui.js が入っている',
  read('package.json').includes('node test/test_qa_sweep_round1_ui.js'));

console.log(`\nQAスイープ第1周・C(UI): ${passed}件 合格`);
