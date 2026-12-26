// 周DP: 入力・焦点・モーダル掃除 4巡目
// 1) ポインタダッシュの除外セレクタが古いまま(.modal / #virtual-stick)で、
//    実在する .modal-overlay と #joystick-base に当たらず、スティックで
//    歩くだけでダッシュ扱い・モーダル背景の押しっぱなしが閉じた後に残っていた。
// 2) 航行ズームの wheel 除外も同じ古い .modal のままだった。
// 3) 下のモーダルが閉じたとき、戻り先が手前の画面の外だと焦点が手前の
//    画面から抜けて背後を操作できた。
// 4) 場面遷移の掃除(closeAllVisibleOverlays)が、汎用確認以外の手前確認
//    (食べる/ダイヤ)と島メニューのプルダウンを畳んでいなかった。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
function runTs(code, context, filename) {
  const result = transformSync(filename, code);
  assert.equal(result.errors.length, 0, JSON.stringify(result.errors));
  vm.runInContext(result.code, context, { filename });
}

// ---------- 1) ポインタダッシュ ----------
{
  const cfg = read('js/config.ts');
  const start = cfg.indexOf('const pointerDashPointerIds');
  const end = cfg.indexOf('// ダッシュゲージ', start);
  assert.ok(start >= 0 && end > start, 'ポインタダッシュの区間が見つかる');
  const handlers = {};
  const winHandlers = {};
  const context = {
    document: {
      visibilityState: 'visible',
      addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    },
    window: {
      addEventListener(type, fn) { (winHandlers[type] ||= []).push(fn); },
      isAnyOverlayVisible: () => context.__overlayVisible === true,
      confirmDialogOpen: false,
      dialogueOpen: false,
    },
    __overlayVisible: false,
  };
  vm.createContext(context);
  runTs(cfg.slice(start, end), context, 'config-pointer-dash.ts');
  const held = () => context.window.isPointerDashHeld();
  // closest の簡易再現: セレクタ文字列に自分の目印が含まれるかで判定する
  const target = (...marks) => ({
    closest(sel) {
      const parts = sel.split(',').map((s) => s.trim());
      return marks.some((m) => parts.includes(m)) ? {} : null;
    },
  });
  const down = (pointerId, tgt, extra = {}) => {
    for (const fn of handlers.pointerdown || []) {
      fn({ pointerId, pointerType: 'touch', button: 0, target: tgt, ...extra });
    }
  };
  const up = (pointerId) => {
    for (const fn of handlers.pointerup || []) fn({ pointerId, pointerType: 'touch' });
  };

  // 島/フィールドの素の画面押しっぱなしは従来どおりダッシュ
  down(1, target('#island-overlay'));
  assert.equal(held(), true, '素の画面押しっぱなしはダッシュになる');
  up(1);
  assert.equal(held(), false);

  // スティックで歩くだけではダッシュにならない(スタミナを消費しない)
  down(2, target('#joystick-base'));
  assert.equal(held(), false, 'ジョイスティック押下はダッシュにしない');
  down(3, target('#joystick-stick', '#joystick-base'));
  assert.equal(held(), false, 'スティック本体の押下もダッシュにしない');
  up(2); up(3);

  // モーダル背景・確認パネル・各画面の押しっぱなしは、閉じた後に残らない
  for (const [id, marks] of [
    [10, ['.modal-overlay']],
    [11, ['.pvp-overlay']],
    [12, ['.confirm-panel']],
    [13, ['#title-screen']],
    [14, ['#battle-overlay']],
    [15, ['#shop-screen']],
    [16, ['#stage-select-screen']],
    [17, ['#island-menu-dropdown-panel']],
    [18, ['.decoration-picker-panel']],
    [19, ['#fishing-ring-modal']],
    [20, ['#field-battle-overlay']],
    [21, ['#mold-chase-overlay']],
    [22, ['#app-update-hint']],
    [23, ['#dex-new-registration']],
    [24, ['.fridge-practice-overlay']],
    [25, ['#orientation-hint']],
  ]) {
    down(id, target(...marks));
    assert.equal(held(), false, `${marks[0]} の押しっぱなしはダッシュにしない`);
    up(id);
  }

  // オーバーレイ表示中・確認・会話中は、対象が素の画面でも登録しない
  context.__overlayVisible = true;
  down(30, target('#island-overlay'));
  assert.equal(held(), false, 'オーバーレイ表示中の押下はダッシュにしない');
  up(30);
  context.__overlayVisible = false;
  context.window.confirmDialogOpen = true;
  down(31, target('#island-overlay'));
  assert.equal(held(), false, '確認ダイアログ表示中の押下はダッシュにしない');
  up(31);
  context.window.confirmDialogOpen = false;
  context.window.dialogueOpen = true;
  down(32, target('#island-overlay'));
  assert.equal(held(), false, '会話中の押下はダッシュにしない');
  up(32);
  context.window.dialogueOpen = false;

  // 古いセレクタが残っていない
  assert.ok(!cfg.includes("'button, a, input, select, textarea, .modal,"),
    'config に古い .modal 除外が残っていない');
  assert.ok(!/closest\([^)]*#virtual-stick/.test(cfg),
    'config の除外セレクタに存在しない #virtual-stick が残っていない');
}

// ---------- 2) 航行ズームの wheel 除外 ----------
{
  const sailing = read('js/sailing.ts');
  assert.ok(!sailing.includes("closest('input, textarea, select, .modal')"),
    'sailing の wheel 除外に古い .modal が残っていない');
  const wheelSeg = sailing.slice(sailing.indexOf("window.addEventListener('wheel'"),
    sailing.indexOf('function sailPinchDistance'));
  assert.ok(wheelSeg.includes('.modal-overlay'), 'wheel 除外が .modal-overlay を含む');
}

// ---------- 3) 4) モーダル焦点と掃除 ----------
let documentRef = null;
const registry = [];
function matchesSelector(el, selector) {
  return selector.split(',').some((part) => {
    const s = part.trim();
    if (!s) return false;
    const idMatch = s.match(/#([\w-]+)/);
    if (idMatch && el.id !== idMatch[1]) return false;
    const classMatches = [...s.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
    return classMatches.every((c) => el.classList.contains(c));
  });
}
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
    __clicked: 0,
    parentElement: null,
    offsetParent: opts.offsetParent ?? null,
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
    matches(sel) { return matchesSelector(el, sel); },
    querySelectorAll(sel) {
      const all = [...el.__focusables];
      return sel && sel.includes('button') ? all : all.filter((f) => matchesSelector(f, sel));
    },
    querySelector(sel) {
      return el.__focusables.find((f) => matchesSelector(f, sel)) || null;
    },
    getClientRects() { return el.__rects ? [{}] : []; },
    focus() { documentRef.activeElement = el; },
    blur() { if (documentRef.activeElement === el) documentRef.activeElement = documentRef.body; },
    click() { el.__clicked++; if (el.__onClick) el.__onClick(); },
    remove() {
      const i = registry.indexOf(el);
      if (i >= 0) registry.splice(i, 1);
    },
  };
  el.__focusables.forEach((f) => { f.parentElement = el; });
  if (opts.register !== false) registry.push(el);
  return el;
}
function btn(id, classes) { return makeEl(id, { display: '', classes, register: false }); }

const body = makeEl('', { display: 'block', register: false });
const islandOverlay = makeEl('island-overlay', { display: 'block' });
const menuToggle = btn('btn-island-menu-toggle');
registry.push(menuToggle);

// 下のモーダルA(図鑑想定)と手前のモーダルB(ビューア想定)
const cellBtn = btn('dex-cell-0');
const dexClose = btn('btn-dex-close');
const dexModal = makeEl('dex-modal', {
  classes: ['modal-overlay'], focusables: [cellBtn, dexClose], z: '60',
});
const viewerClose = btn('btn-dex-viewer-close');
const viewerModal = makeEl('dex-viewer-modal', {
  classes: ['modal-overlay'], focusables: [viewerClose], z: '61',
});
// 手前確認パネルとプルダウン
const eatNo = btn('btn-eat-no');
const eatPanel = makeEl('eat-confirm-panel', { classes: ['confirm-panel'], focusables: [eatNo] });
const diamondNo = btn('btn-diamond-confirm-no');
const diamondPanel = makeEl('diamond-confirm-panel', {
  classes: ['confirm-panel'], focusables: [diamondNo],
});
const dropdownBtn = btn('btn-open-party');
const dropdownPanel = makeEl('island-menu-dropdown-panel', {
  display: 'flex', classes: ['open'], focusables: [dropdownBtn],
});
dropdownBtn.parentElement = dropdownPanel;
registry.push(eatNo, diamondNo);

const byId = () => new Map(registry.filter((e) => e.id).map((e) => [e.id, e]));
const observers = [];
class FakeMutationObserver {
  constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
  observe(target) { this.targets.push(target); }
  disconnect() {}
}
function notifyAttrs(target) {
  for (const o of observers) {
    if (o.targets.includes(target)) o.cb([{ type: 'attributes', target }]);
  }
}
const keyHandlers = [];
const context2 = {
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
    getElementById: (id) => byId().get(id) ?? null,
    querySelectorAll: (sel) => registry.filter((e) => matchesSelector(e, sel)),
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
documentRef = context2.document;
vm.createContext(context2);
runTs(read('js/modal-manager.ts'), context2, 'modal-manager.ts');
const W = context2.window;
const open = (el) => { el.style.display = 'flex'; notifyAttrs(el); };
const close = (el) => { el.style.display = 'none'; notifyAttrs(el); };

// 3a) Aを開き(焦点は入れ物)、セルへ移してからBを開く。Bを閉じたら
//     戻り先(セル)が下のAの中にあるのでセルへ戻る(従来どおり)。
context2.document.activeElement = menuToggle;
open(dexModal);
assert.equal(context2.document.activeElement, dexModal, 'Aを開いたら入れ物へ焦点');
context2.document.activeElement = cellBtn;
open(viewerModal);
assert.equal(context2.document.activeElement, viewerModal, 'Bを開いたら入れ物へ焦点');
close(viewerModal);
assert.equal(context2.document.activeElement, cellBtn,
  'Bを閉じたら下のAの中の戻り先(セル)へ戻る');

// 3b) Bが開いたままAだけが閉じても(セーブ置き換えの畳み等)、焦点は
//     手前のBの外(メニュートグル)へ抜けない。
open(viewerModal);
assert.equal(context2.document.activeElement, viewerModal);
// 焦点がAの中にある状態でAが閉じる経路を再現する
context2.document.activeElement = cellBtn;
close(dexModal);
assert.equal(context2.document.activeElement, viewerModal,
  '下のAが閉じても焦点は手前のBの入れ物へ寄る(背後へ抜けない)');
close(viewerModal);

// 4) 場面遷移の掃除は手前確認(食べる/ダイヤ)を「やめる」経路で畳み、
//    プルダウンも閉じて中の焦点を外す。
eatPanel.style.display = 'block';
diamondPanel.style.display = 'block';
dropdownPanel.classList.add('open');
menuToggle.classList.add('open');
context2.document.activeElement = dropdownBtn;
W.closeAllVisibleOverlays();
assert.equal(eatNo.__clicked, 1, '掃除で食べる確認は「やめる」経路を通る');
assert.equal(diamondNo.__clicked, 1, '掃除でダイヤ確認は「やめる」経路を通る');
assert.equal(dropdownPanel.classList.contains('open'), false, '掃除でプルダウンが閉じる');
assert.equal(menuToggle.classList.contains('open'), false, 'トグルの開状態も残らない');
assert.notEqual(context2.document.activeElement, dropdownBtn,
  '閉じたプルダウン内のボタンへ焦点が残らない');

console.log('test_audit_dp_input_focus_1226: all passed');
