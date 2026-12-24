// 周AB: モーダル全般のフォーカス管理(中へ移る/Tabが背後へ漏れない/閉じたら戻る)
// modal-manager.ts を偽DOMで読み込み、開閉の遷移とTab循環を実コードで検証する。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

let documentRef = null;
function makeEl(id, opts = {}) {
  const classes = new Set(opts.classes || []);
  const el = {
    id,
    hidden: !!opts.hidden,
    style: { display: opts.display ?? 'none', opacity: '' },
    dataset: {},
    __focusables: opts.focusables || [],
    __z: opts.z || 'auto',
    __rects: opts.rects ?? 1,
    parentElement: null,
    setAttribute(name, value) { this[name] = value; },
    getAttribute(name) { return this[name] ?? null; },
    classList: {
      add(...n) { n.forEach((c) => classes.add(c)); },
      remove(...n) { n.forEach((c) => classes.delete(c)); },
      contains(c) { return classes.has(c); },
    },
    contains(other) {
      if (other === el) return true;
      return el.__focusables.includes(other);
    },
    querySelectorAll() { return [...el.__focusables]; },
    querySelector() { return el.__focusables[0] || null; },
    getClientRects() { return el.__rects ? [{}] : []; },
    focus() { documentRef.activeElement = el; },
    blur() { if (documentRef.activeElement === el) documentRef.activeElement = documentRef.body; },
    click() {},
  };
  el.__focusables.forEach((f) => { f.parentElement = el; });
  return el;
}
function btn(id) { return makeEl(id, { display: '' }); }

const body = makeEl('', { display: 'block' });
const islandOverlay = makeEl('island-overlay', { display: 'block' });
const menuToggle = btn('btn-island-menu-toggle');
const opener = btn('btn-open-dex');
opener.__rects = 0; // 閉じたメニューの中(見えていない)想定

const dexClose = btn('btn-dex-close');
const dexEntry = btn('dex-entry-1');
const dexModal = makeEl('dex-modal', { classes: ['modal-overlay'], focusables: [dexClose, dexEntry], z: '40' });
const viewerClose = btn('btn-dex-viewer-close');
const viewerModal = makeEl('dex-viewer-modal', { classes: ['modal-overlay'], focusables: [viewerClose], z: '41' });
const victoryClose = btn('btn-battle-victory-close');
const victoryModal = makeEl('battle-victory-modal', { classes: ['modal-overlay'], focusables: [victoryClose], z: '40' });
const quizOpt1 = btn('quiz-opt-1');
const quizOpt2 = btn('quiz-opt-2');
const quizModal = makeEl('shrine-quiz-modal', { classes: ['modal-overlay'], focusables: [quizOpt1, quizOpt2], z: '40' });
const settingsTab = btn('settings-tab-play');
const settingsModal = makeEl('audio-settings-modal', { classes: ['modal-overlay'], focusables: [settingsTab], z: '41' });
const shopExit = btn('btn-shop-exit');
const shopBuy = btn('btn-buy-potion');
const shopScreen = makeEl('shop-screen', { focusables: [shopBuy, shopExit], z: '20' });
const confirmPanel = makeEl('generic-confirm-panel', { display: 'none' });
const eatPanel = makeEl('eat-confirm-panel', { display: 'none' });
const diamondPanel = makeEl('diamond-confirm-panel', { display: 'none' });

const scopes = [dexModal, viewerModal, victoryModal, quizModal, settingsModal, shopScreen];
const byId = new Map([...scopes, ...scopes.flatMap((e) => e.__focusables), islandOverlay, menuToggle, opener, confirmPanel, eatPanel, diamondPanel].map((e) => [e.id, e]));

const observers = [];
class FakeMutationObserver {
  constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
  observe(target) { this.targets.push(target); }
  disconnect() {}
}
const keyHandlers = [];
const context = {
  performance: { now: () => 0 },
  MutationObserver: FakeMutationObserver,
  getComputedStyle: (el) => ({
    display: el.style.display || 'block',
    visibility: el.__rects === 0 ? 'hidden' : 'visible',
    opacity: '1',
    zIndex: el.__z || 'auto',
  }),
  document: {
    body,
    activeElement: body,
    documentElement: body,
    visibilityState: 'visible',
    getElementById: (id) => byId.get(id) ?? null,
    querySelectorAll: () => [...scopes],
    contains: () => true,
  },
  window: {
    setTimeout: () => 1,
    clearTimeout() {},
    matchMedia: () => ({ matches: false }),
    confirmDialogOpen: false,
    dialogueOpen: false,
    addEventListener(type, fn, capture) { if (type === 'keydown') keyHandlers.push({ fn, capture }); },
  },
};
documentRef = context.document;
vm.createContext(context);
const filename = path.join(__dirname, '..', 'js/modal-manager.ts');
const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
assert.equal(result.errors.length, 0, JSON.stringify(result.errors));
vm.runInContext(result.code, context, { filename });

function notify(target) {
  for (const o of observers) {
    if (o.targets.includes(target)) o.cb([{ type: 'attributes', target }]);
  }
}
function open(el) { el.style.display = 'flex'; notify(el); }
function close(el) { el.style.display = 'none'; notify(el); }
function tab(shiftKey = false) {
  const ev = { key: 'Tab', shiftKey, prevented: false, stopped: false,
    preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
  for (const h of keyHandlers) h.fn(ev);
  return ev;
}

assert.equal(keyHandlers.length, 1, 'Tab用のkeydownが1つ登録される');

// 1) 図鑑を開くとフォーカスが中へ移る(閉じるボタンへは当てない=決定キーで即閉じない)
context.document.activeElement = opener;
open(dexModal);
assert.equal(context.document.activeElement, dexModal, '図鑑を開いたら中へフォーカスが移る');

// 2) Tabは図鑑の中だけで循環し、背後へ漏れない
let ev = tab();
assert.equal(ev.prevented, true);
assert.equal(context.document.activeElement, dexClose, 'Tabで最初の要素へ');
tab();
assert.equal(context.document.activeElement, dexEntry);
tab();
assert.equal(context.document.activeElement, dexClose, '末尾から先頭へ循環');
tab(true);
assert.equal(context.document.activeElement, dexEntry, 'Shift+Tabで逆循環');

// 3) 重なったモーダル(ビューア)が手前として扱われ、閉じたら下の図鑑へ戻る
open(viewerModal);
assert.equal(context.document.activeElement, viewerModal, 'ビューアを開いたら中へ移る');
tab();
assert.equal(context.document.activeElement, viewerClose);
close(viewerModal);
assert.equal(context.document.activeElement, dexEntry, 'ビューアを閉じたら開く前の場所(図鑑内)へ戻る');

// 4) 図鑑を閉じたら、開いたボタンが見えていないのでメニュートグルへ戻る
close(dexModal);
assert.equal(context.document.activeElement, menuToggle, '図鑑を閉じたらトグルへ戻る');

// 5) 勝利モーダルは「つぎへ」へフォーカスし、閉じたら島トグルへは戻さない
context.document.activeElement = body;
open(victoryModal);
assert.equal(context.document.activeElement, victoryClose, '勝利モーダルはつぎへにフォーカス');
close(victoryModal);
assert.equal(context.document.activeElement, body, '勝利モーダルを閉じてもトグルへ戻さない');

// 6) クイズは選択肢へ自動フォーカスしない(誤選択防止)。Tab循環は会話側に任せる
context.window.dialogueOpen = true;
context.document.activeElement = body;
open(quizModal);
assert.equal(context.document.activeElement, quizModal, 'クイズは入れ物へフォーカス(選択肢を選ばない)');
ev = tab();
assert.equal(ev.prevented, false, 'クイズ表示中のTabは会話側の処理に任せる');
close(quizModal);
context.window.dialogueOpen = false;

// 7) 設定は自前のフォーカス管理に任せる(二重に動かさない)
context.document.activeElement = body;
settingsModal.classList.add('show');
settingsModal.style.display = '';
notify(settingsModal);
assert.equal(context.document.activeElement, body, '設定を開いても共通処理はフォーカスを奪わない');
ev = tab();
assert.equal(ev.prevented, false, '設定表示中のTabは設定側に任せる');
settingsModal.classList.remove('show');
notify(settingsModal);

// 8) 店画面も中へフォーカスが移りTabが漏れない。閉じてもトグルへ戻さない
context.document.activeElement = menuToggle;
shopScreen.style.display = 'block';
notify(shopScreen);
assert.equal(context.document.activeElement, shopScreen, '店に入ったら中へフォーカスが移る');
tab();
assert.equal(context.document.activeElement, shopBuy);
tab();
assert.equal(context.document.activeElement, shopExit);
tab();
assert.equal(context.document.activeElement, shopBuy, '店の中だけで循環');
shopScreen.style.display = 'none';
notify(shopScreen);
assert.equal(context.document.activeElement, body, '店を出たらフォーカスは残さない(トグルへ戻さない)');

// 9) 確認パネルが手前にある間は共通Tab処理が割り込まない(安全側の選択を守る)
context.document.activeElement = opener;
open(dexModal);
confirmPanel.style.display = 'block';
context.document.activeElement = dexClose;
ev = tab();
assert.equal(ev.prevented, false, '確認ダイアログ表示中はTabを奪わない');
confirmPanel.style.display = 'none';
close(dexModal);

// 10) モーダルが無いときはTabに触らない
context.document.activeElement = menuToggle;
ev = tab();
assert.equal(ev.prevented, false);

console.log('test_audit_ab_modal_focus_1225: all passed');
