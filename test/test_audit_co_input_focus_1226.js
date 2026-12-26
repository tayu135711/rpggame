// 周CO: 入力・焦点・モーダル掃除 3巡目
// コード生成/中央パネル型で共通走査(OVERLAY_SCAN_SELECTOR)・焦点範囲・
// 場面遷移掃除(closeAllVisibleOverlays)から漏れていた画面を検証する。
// 対象: 戦闘メニュー / お宝引き上げ / エンディング / 記念撮影 /
//       協力の結果・切断パネル / エラー復帰・WebGL・メンテナンス表示。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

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
      notifyRemoved(el);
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

// 戦闘メニュー(リタイア/とじる)
const battleMenuBtn = btn('battle-menu-button');
registry.push(battleMenuBtn);
const retireBtn = btn('btn-battle-retire');
const battleMenuCloseBtn = btn('btn-battle-menu-close');
const battleMenuPanel = makeEl('battle-menu-panel', {
  classes: ['battle-help-panel'], focusables: [retireBtn, battleMenuCloseBtn], z: '75',
});
const battleMenuBackdrop = makeEl('battle-menu-backdrop', {});

// お宝引き上げ(長押し/やめる)
const salvageHold = btn('sail-salvage-hold');
const salvageCancel = btn('sail-salvage-cancel');
const salvageOverlay = makeEl('sail-salvage-overlay', {
  focusables: [salvageHold, salvageCancel], z: '50',
});

// 協力の結果パネル(戦闘クロームの中。親が隠れている間は範囲にしない)
const coopLobbyBtn = btn('');
const coopIslandBtn = btn('');
const coopResultPanel = makeEl('coop-result-panel', {
  classes: ['coop-result-panel'], focusables: [coopLobbyBtn, coopIslandBtn], z: '5',
});
const coopChrome = makeEl('coop-battle-chrome', { display: 'none' });
coopResultPanel.parentElement = coopChrome;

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
function notifyAdded(el) {
  for (const o of observers) {
    if (o.targets.includes(body)) o.cb([{ type: 'childList', addedNodes: [el], removedNodes: [] }]);
    if (o.targets.includes(body)) o.cb([{ type: 'childList', addedNodes: [], removedNodes: [] }]);
  }
}
function notifyRemoved(el) {
  for (const o of observers) {
    if (o.targets.includes(body)) o.cb([{ type: 'childList', addedNodes: [], removedNodes: [el] }]);
  }
}
const keyHandlers = [];
let battleMenuClosed = 0;
let salvageClosed = 0;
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
    closeBattleMenu() {
      battleMenuClosed++;
      battleMenuPanel.style.display = 'none';
      battleMenuBackdrop.style.display = 'none';
      notifyAttrs(battleMenuPanel);
    },
    sailSalvageClose() {
      salvageClosed++;
      salvageOverlay.style.display = 'none';
      notifyAttrs(salvageOverlay);
    },
    addEventListener(type, fn, capture) { if (type === 'keydown') keyHandlers.push({ fn, capture }); },
  },
};
documentRef = context.document;
vm.createContext(context);
const filename = path.join(__dirname, '..', 'js/modal-manager.ts');
const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
assert.equal(result.errors.length, 0, JSON.stringify(result.errors));
vm.runInContext(result.code, context, { filename });
const W = context.window;

function tab(shiftKey = false) {
  const ev = { key: 'Tab', shiftKey, prevented: false, stopped: false,
    preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
  for (const h of keyHandlers) h.fn(ev);
  return ev;
}
function open(el) { el.style.display = 'flex'; notifyAttrs(el); }
function close(el) { el.style.display = 'none'; notifyAttrs(el); }

// 1) 戦闘メニュー: 共通検出に入り、焦点が中へ移り、Tabが背後の戦闘コマンドへ漏れない
context.document.activeElement = battleMenuBtn;
battleMenuBackdrop.style.display = 'block';
open(battleMenuPanel);
assert.equal(W.isAnyOverlayVisible(), true, '戦闘メニュー表示中はオーバーレイとして検出される');
assert.equal(context.document.activeElement, battleMenuPanel,
  '戦闘メニューを開いたら入れ物へ焦点が移る(リタイアへ当てない)');
let ev = tab();
assert.equal(ev.prevented, true);
assert.equal(context.document.activeElement, retireBtn, 'Tabでメニュー内へ');
tab();
assert.equal(context.document.activeElement, battleMenuCloseBtn);
tab();
assert.equal(context.document.activeElement, retireBtn, 'メニュー内だけで循環');
// 場面遷移の掃除は自身の閉じ経路(背景も一緒に消える)を通る
W.closeAllVisibleOverlays();
assert.equal(battleMenuClosed, 1, '掃除で closeBattleMenu 経路を通る');
assert.equal(battleMenuBackdrop.style.display, 'none', '背景も残らない');
assert.equal(context.document.activeElement, battleMenuBtn, '閉じたらメニューボタンへ焦点が戻る');

// 2) お宝引き上げ: 共通検出・焦点・掃除(やめる経路)
context.document.activeElement = menuToggle;
open(salvageOverlay);
assert.equal(W.isAnyOverlayVisible(), true, 'お宝引き上げ表示中は検出される');
assert.equal(context.document.activeElement, salvageOverlay, '入れ物へ焦点(長押しボタンへ当てない)');
tab();
assert.equal(context.document.activeElement, salvageHold);
tab();
assert.equal(context.document.activeElement, salvageCancel);
tab();
assert.equal(context.document.activeElement, salvageHold, '引き上げ内だけで循環');
W.closeAllVisibleOverlays();
assert.equal(salvageClosed, 1, '掃除で sailSalvageClose 経路を通る(開いたまま残らない)');
assert.equal(context.document.activeElement, menuToggle, '閉じたら開く前へ戻る');

// 3) エンディング: 存在する間だけDOMにある。検出・焦点・掃除はスキップ経路
context.document.activeElement = menuToggle;
const endingSkip = btn('', ['ending-skip']);
const endingClose = btn('', ['ending-close']);
endingClose.style.display = 'none';
const endingOverlay = makeEl('ending-overlay', {
  display: '', focusables: [endingSkip, endingClose], z: '90',
});
endingSkip.__onClick = () => endingOverlay.remove();
notifyAdded(endingOverlay);
assert.equal(W.isAnyOverlayVisible(), true, 'エンディング表示中は検出される(島の時間が進まない)');
assert.equal(context.document.activeElement, endingOverlay, 'エンディングの入れ物へ焦点');
ev = tab();
assert.equal(ev.prevented, true);
assert.equal(context.document.activeElement, endingSkip, 'Tabでスキップへ');
W.closeAllVisibleOverlays();
assert.equal(endingSkip.__clicked, 1, '掃除はスキップ経路を通る(後処理コールバックを殺さない)');
assert.equal(registry.includes(endingOverlay), false, 'エンディングが残らない');

// 4) 記念撮影: 検出・焦点・掃除はとじる経路
const feastPhotoBtn = btn('', ['btn', 'feast-photo-btn']);
const feastCloseBtn = btn('', ['btn', 'feast-photo-close']);
const feastOverlay = makeEl('feast-photo-overlay', {
  display: '', focusables: [feastPhotoBtn, feastCloseBtn], z: '90',
});
feastCloseBtn.__onClick = () => feastOverlay.remove();
notifyAdded(feastOverlay);
assert.equal(W.isAnyOverlayVisible(), true, '記念撮影表示中は検出される');
assert.equal(context.document.activeElement, feastOverlay, '記念撮影の入れ物へ焦点(撮影ボタンへ当てない)');
W.closeAllVisibleOverlays();
assert.equal(feastCloseBtn.__clicked, 1, '掃除はとじる経路を通る');
assert.equal(registry.includes(feastOverlay), false);

// 5) 協力の結果パネル: 親クロームが隠れている間は焦点範囲にしない。
//    見えている間は焦点が中へ移りTabが背後の戦闘コマンドへ漏れない。
context.document.activeElement = menuToggle;
coopResultPanel.style.display = 'flex';
notifyAttrs(coopResultPanel);
ev = tab();
assert.equal(ev.prevented, false, '親が隠れた結果パネルはTabを奪わない');
coopChrome.style.display = '';
notifyAttrs(coopResultPanel);
assert.equal(context.document.activeElement, coopResultPanel,
  '結果パネルが見えたら入れ物へ焦点(ロビーへ戻るへ当てない)');
tab();
assert.equal(context.document.activeElement, coopLobbyBtn);
tab();
assert.equal(context.document.activeElement, coopIslandBtn);
tab();
assert.equal(context.document.activeElement, coopLobbyBtn, '結果パネル内だけで循環');
close(coopResultPanel);
assert.equal(context.document.activeElement, menuToggle, '閉じたら開く前へ戻る');

// 6) エラー復帰: 焦点が中へ移りTabが背後へ漏れない。消えたら開く前へ戻る。
//    (場面遷移の掃除対象にはしない: 復帰UIを勝手に消さない)
context.document.activeElement = menuToggle;
const errIsland = btn('err-goto-island');
const errReload = btn('err-reload');
const errDismiss = btn('err-dismiss');
const errorOverlay = makeEl('error-recovery-overlay', {
  display: 'flex', focusables: [errIsland, errReload, errDismiss], z: '999999',
});
notifyAdded(errorOverlay);
assert.equal(context.document.activeElement, errorOverlay, 'エラー復帰の入れ物へ焦点(島に戻るへ当てない)');
tab();
assert.equal(context.document.activeElement, errIsland);
tab(); tab(); tab();
assert.equal(context.document.activeElement, errIsland, 'エラー復帰内だけで循環');
errorOverlay.remove();
assert.equal(context.document.activeElement, menuToggle, '消えたら開く前へ焦点が戻る');

// 7) WebGL・メンテナンス表示も焦点範囲に入っている(文字列確認)
const modalSrc = fs.readFileSync(filename, 'utf8');
for (const id of ['#webgl-context-lost-overlay', '#cloud-maintenance-overlay',
  '#coop-disconnect-panel']) {
  assert.ok(modalSrc.includes(id), `${id} が焦点範囲に入っている`);
}

// 8) 戦闘メニューは Escape/X で閉じ、閉じ経路が公開されている。
//    お宝引き上げの閉じ経路も公開されている。
const battleUiSrc = fs.readFileSync(path.join(__dirname, '..', 'js/battle-ui.ts'), 'utf8');
assert.ok(/window\.closeBattleMenu\s*=/.test(battleUiSrc)
  || /\(window as any\)\.closeBattleMenu\s*=/.test(battleUiSrc),
  'closeBattleMenu が公開されている');
assert.ok(/battleMenuPanel[\s\S]{0,400}escape/.test(battleUiSrc)
  || /escape[\s\S]{0,400}closeBattleMenu\(\)/.test(battleUiSrc),
  '戦闘メニューは Escape/X で閉じる');
const sailingSrc = fs.readFileSync(path.join(__dirname, '..', 'js/sailing.ts'), 'utf8');
assert.ok(/\(window as any\)\.sailSalvageClose\s*=/.test(sailingSrc),
  'sailSalvageClose が公開されている');
const coopSrc = fs.readFileSync(path.join(__dirname, '..', 'js/coop-battle.ts'), 'utf8');
assert.ok(/function coopHideBattleChrome\(\)[\s\S]{0,1600}coop-result-panel[\s\S]{0,200}display = 'none'/.test(coopSrc),
  '協力クロームを隠すとき結果パネルも畳む(焦点の閉じ遷移が起きる)');

console.log('test_audit_co_input_focus_1226: all passed');
