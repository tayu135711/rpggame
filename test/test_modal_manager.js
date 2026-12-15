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
const pvpOverlayEl = makeOverlay('pvp-room-overlay', 'pvp-overlay', false);
pvpOverlayEl.hidden = true;
elements.set('pvp-room-overlay', pvpOverlayEl);
const scheduled = [];
let fakeNowMs = 0;
const context = {
  // 2026/12/16 追随: 保留タイマー(scheduleHeldTimeout)は performance 基準のため偽時計を使う
  performance: { now: () => fakeNowMs },
  requestAnimationFrame: (cb) => { cb(); return 1; },
  document: {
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
// 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
if (!context.performance) context.performance = performance;
if (!context.window) context.window = context;
if (!context.setTimeout) context.setTimeout = setTimeout;
if (!context.clearTimeout) context.clearTimeout = clearTimeout;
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
fakeNowMs += 10000; // 最低表示の残りを消費させる
scheduled[0]();
assert.equal(elements.get('scene-transition-screen').classList.contains('is-exiting'), true);
fakeNowMs += 10000; // フェードアウト片付けの残りを消費させる
scheduled[scheduled.length - 1]();
assert.equal(elements.get('scene-transition-screen').classList.contains('is-active'), false);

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
