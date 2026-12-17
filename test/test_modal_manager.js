const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

function makeElement() {
  const classes = new Set();
  return {
    id: '',
    hidden: false,
    __overlay: false,
    __closeBtn: null,
    style: { display: 'none', opacity: '' },
    dataset: {},
    textContent: '',
    offsetWidth: 0,
    offsetParent: null,
    setAttribute(name, value) { this[name] = value; },
    classList: {
      add(...names) { names.forEach(name => classes.add(name)); },
      remove(...names) { names.forEach(name => classes.delete(name)); },
      contains(name) { return classes.has(name); },
    },
    querySelector() { return this.__closeBtn; },
    click() {},
  };
}
function makeOverlay(id, klass, withCloseBtn) {
  const el = makeElement();
  el.id = id;
  el.__overlay = true;
  el.classList.add(klass);
  if (withCloseBtn) {
    const btn = makeElement();
    btn.offsetParent = el;
    btn.click = () => { el.style.display = 'none'; };
    el.__closeBtn = btn;
  }
  return el;
}
const elements = new Map([
  'help-modal',
  'cooking-modal',
  'scene-transition-screen',
  'scene-transition-title',
  'scene-transition-caption',
].map(id => [id, makeElement()]));
elements.set('toast', makeElement());
for (const id of ['help-modal', 'cooking-modal']) {
  const el = elements.get(id);
  el.id = id;
  el.__overlay = true;
  el.classList.add('modal-overlay');
}
elements.set('party-modal', makeOverlay('party-modal', 'modal-overlay', true));
elements.set('game-over-overlay', makeOverlay('game-over-overlay', 'modal-overlay', false));
elements.set('dex-new-registration', makeOverlay('dex-new-registration', 'dex-popup', true));
const nutritionOverlayEl = makeOverlay('nutrition-trial-overlay', 'nutrition-trial-overlay', true);
elements.set('nutrition-trial-overlay', nutritionOverlayEl);
const pvpOverlayEl = makeOverlay('pvp-room-overlay', 'pvp-overlay', false);
pvpOverlayEl.hidden = true;
elements.set('pvp-room-overlay', pvpOverlayEl);
const scheduled = [];
// 2026/12/16 公開CI修正: 遷移の最低表示待ち・片付けは保留タイマー
// (scheduleHeldTimeout)経由になり、tick を即時呼ぶだけでは満了しない
// (残り時間は performance.now() の経過で減る)。偽時計を進めてから
// tick を回す形にし、縦持ち・タブ非表示中は残り時間が減らないことと、
// 待ち時間そのもの(最低表示2600ms・片付け320ms)が不変なことを固定する。
let fakeNowMs = 0;
const context = {
  performance: { now: () => fakeNowMs },
  document: {
    hidden: false,
    getElementById: id => elements.get(id) ?? null,
    querySelectorAll: () => [...elements.values()].filter(el => el.__overlay),
  },
  window: {
    setTimeout(callback) { scheduled.push(callback); return scheduled.length; },
    clearTimeout() {},
    matchMedia() { return { matches: false }; },
    confirmDialogOpen: false,
    closeConfirmDialog() { context.window.confirmDialogOpen = false; },
  },
};
vm.createContext(context);

const filename = path.join(__dirname, '..', 'js/modal-manager.ts');
const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
if (result.errors.length) {
  throw new Error(result.errors.map(error => error.message).join('\n'));
}
vm.runInContext(`${result.code}
this.modalManager = { openModal, closeModal, isAnyModalOpen, playScreenTransition, isAnyOverlayVisible, closeAllVisibleOverlays };`, context, { filename });

const { openModal, closeModal, isAnyModalOpen, playScreenTransition, isAnyOverlayVisible, closeAllVisibleOverlays } = context.modalManager;
assert.equal(isAnyModalOpen(), false);
assert.equal(openModal('help-modal'), true);
assert.equal(elements.get('help-modal').style.display, 'flex');
assert.equal(isAnyModalOpen(), true);
assert.equal(openModal('cooking-modal'), true);
assert.equal(openModal('cooking-modal', 'block'), true);
assert.equal(elements.get('cooking-modal').style.display, 'block');
assert.equal(closeModal('help-modal'), true);
assert.equal(elements.get('help-modal').style.display, 'none');
assert.equal(isAnyModalOpen(), true);
assert.equal(closeModal('cooking-modal'), true);
assert.equal(isAnyModalOpen(), false);
assert.equal(openModal('missing-modal'), false);
assert.equal(closeModal('missing-modal'), false);

let entered = false;
playScreenTransition('cooking', () => { entered = true; });
assert.equal(entered, true);
assert.equal(elements.get('scene-transition-screen').dataset.scene, 'cooking');
assert.equal(elements.get('scene-transition-screen').classList.contains('is-active'), true);
assert.equal(elements.get('scene-transition-title').textContent, '料理のじゅんび中');
// 保留タイマーの tick を1回回す(満了しなければ次の tick が積まれる)
const runNextScheduled = () => {
  assert.equal(scheduled.length >= 1, true);
  scheduled.shift()();
};
const transitionScreen = elements.get('scene-transition-screen');
// 縦持ち保留中は時計が10秒進んでも最低表示の残り時間は減らない
context.window.portraitOrientationBlocked = true;
fakeNowMs += 10000;
runNextScheduled();
assert.equal(transitionScreen.classList.contains('is-exiting'), false);
assert.equal(transitionScreen.classList.contains('is-active'), true);
context.window.portraitOrientationBlocked = false;
// タブ非表示中も同様に残り時間は減らない
context.document.visibilityState = 'hidden';
fakeNowMs += 10000;
runNextScheduled();
assert.equal(transitionScreen.classList.contains('is-exiting'), false);
context.document.visibilityState = 'visible';
// 待ち時間そのものは不変: 非保留で2599msではまだ消えず、2600msで消え始める
fakeNowMs += 2599;
runNextScheduled();
assert.equal(transitionScreen.classList.contains('is-exiting'), false);
fakeNowMs += 1;
runNextScheduled();
assert.equal(transitionScreen.classList.contains('is-exiting'), true);
// 片付け(320ms)も保留タイマー経由: 319msでは残り、320msで外れる
fakeNowMs += 319;
runNextScheduled();
assert.equal(transitionScreen.classList.contains('is-active'), true);
fakeNowMs += 1;
runNextScheduled();
assert.equal(transitionScreen.classList.contains('is-active'), false);
assert.equal(scheduled.length, 0);

console.log('Modal manager: open/close state and multiple managed modals passed');

/* ---------------------------------------------------------
   状態の組み合わせ対策 (2026/12/05): 可視ベースの検出と一括クローズ
   - 管理対象でないモーダルを display 直書きで開いても「見えている」と検出できる
     (開き方ではなく見た目が基準。isFieldMenuOpen/isIslandMenuOpen の列挙漏れ対策)
   - PvPルームは hidden 属性が基準
   - closeAllVisibleOverlays は確認ダイアログ→管理対象→自前の閉じるボタン→
     直接非表示の順で閉じ、閉じた件数を返す
--------------------------------------------------------- */
assert.equal(isAnyOverlayVisible(), false);

// 管理対象でないモーダルを直接開いた場合も検出できる
elements.get('party-modal').style.display = 'flex';
assert.equal(isAnyModalOpen(), false);
assert.equal(isAnyOverlayVisible(), true);
// 閉じるボタン経由で閉じられる (通常の閉じ経路を通す)
assert.equal(closeAllVisibleOverlays() >= 1, true);
assert.equal(elements.get('party-modal').style.display, 'none');
assert.equal(isAnyOverlayVisible(), false);

// 閉じるボタンが無いモーダルは直接非表示にする
elements.get('game-over-overlay').style.display = 'flex';
assert.equal(isAnyOverlayVisible(), true);
closeAllVisibleOverlays();
assert.equal(elements.get('game-over-overlay').style.display, 'none');
assert.equal(isAnyOverlayVisible(), false);

// .modal-overlay でないポップ (図鑑の新規登録) も対象
elements.get('dex-new-registration').style.display = 'flex';
assert.equal(isAnyOverlayVisible(), true);
closeAllVisibleOverlays();
assert.equal(elements.get('dex-new-registration').style.display, 'none');
assert.equal(isAnyOverlayVisible(), false);

// イベント106: inline display が空でも、DOMにある間は表示中として扱う。
// 一括クローズでは display 直消しではなく「やめる」ボタン経由で閉じる。
nutritionOverlayEl.style.display = '';
let nutritionQuitClicked = 0;
nutritionOverlayEl.__closeBtn.click = () => {
  nutritionQuitClicked++;
  nutritionOverlayEl.style.display = 'none';
};
assert.equal(isAnyOverlayVisible(), true);
closeAllVisibleOverlays();
assert.equal(nutritionQuitClicked, 1);
assert.equal(isAnyOverlayVisible(), false);

// PvPルーム: hidden=false で見えている扱い、一括クローズで hidden に戻る
pvpOverlayEl.hidden = false;
assert.equal(isAnyOverlayVisible(), true);
closeAllVisibleOverlays();
assert.equal(pvpOverlayEl.hidden, true);
assert.equal(isAnyOverlayVisible(), false);

// 管理対象モーダルは closeModal 経由で閉じ、管理集合からも外れる
assert.equal(openModal('cooking-modal'), true);
assert.equal(isAnyOverlayVisible(), true);
closeAllVisibleOverlays();
assert.equal(isAnyModalOpen(), false);
assert.equal(isAnyOverlayVisible(), false);

// レベルアップ表示(#stat-change-overlay)も遷移時に消す (2026/12/05 実機報告:
// 戦闘終了後の表示が島に残った)。この要素は走査セレクタ対象外なので、
// closeAllVisibleOverlays が window.hideStatChangeOverlay を明示的に呼ぶ。
let statChangeHidden = 0;
context.window.hideStatChangeOverlay = () => { statChangeHidden++; };
closeAllVisibleOverlays();
assert.equal(statChangeHidden, 1);

// 汎用確認ダイアログが開いていれば一緒に閉じる
context.window.confirmDialogOpen = true;
elements.get('party-modal').style.display = 'flex';
const closedCount = closeAllVisibleOverlays();
assert.equal(context.window.confirmDialogOpen, false);
assert.equal(closedCount >= 2, true);
assert.equal(isAnyOverlayVisible(), false);

// 何も開いていないときは 0 件で、トーストも隠れる
elements.get('toast').style.opacity = '1';
assert.equal(closeAllVisibleOverlays(), 0);
assert.equal(elements.get('toast').style.opacity, '0');

console.log('Modal manager: overlay visibility scan and close-all passed');
