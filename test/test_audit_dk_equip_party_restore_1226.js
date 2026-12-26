// test_audit_dk_equip_party_restore_1226.js — リリース前チェック周DK(2026/12/26)
// 装備・道具・パーティ編成・自動そうびの状態遷移 3巡目+セーブ置き換え境界:
//  1. 装備画面・編成画面・もちもの(対象選択中)・ステータス画面
//     (専用装備/プレゼント/レベルアップ連続表示)を開いたままセーブが
//     置き換わっても、共通入口(resetTransientStateForSaveReplacement)に
//     畳み処理が無く、置き換え前の画面・選択・試着・対象選択・
//     onDone保留が残っていた。もちものの「えらぶ」は番号指定のため
//     置き換え後の仲間へ道具使用が成立し、ステータスのプレゼントは
//     置き換え後の材料を消費して置き換え前の個体を育て、レベルアップ
//     画面を閉じると置き換え前の勝利リザルトへ進んでいた。
//     復元時の再描画(renderPartyRoster)で探索ロックも外れていた。
//  2. ゲスト(タケオ/桜餅)は編成から外せない実判定なのに、トレイの✕・
//     一覧の✔・詳細の「パーティからはずす」が表示されていた
//     (押しても外れない=表示と実判定の不一致)。
// 数値・判定の強さ・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const dex = read('js/island-dex.ts');
const saveTs = read('js/save.ts');
const shop = read('js/island-shop.ts');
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

// ---- 1. 装備・編成・道具画面の畳み入口(実コード) ----
{
  const events = { confirmClosed: [], bgm: [], tabs: [], statusCancel: 0, statusDone: 0 };
  const el = (extra = {}) => ({
    style: { display: 'flex' }, innerHTML: '<button>残留</button>',
    classList: { removed: [], remove(c) { this.removed.push(c); } },
    textContent: '', ...extra,
  });
  const els = {
    'denpa-status-modal': el(),
    'denpa-signature-box': el(),
    'party-roster': el(),
    'party-box': el(),
    'inventory-modal': el(),
    'inventory-list': el(),
    'party-modal-title': el({ textContent: 'ボックス（れいぞうこ）' }),
    'btn-auto-equip': el(),
    'btn-open-box': el(),
  };
  els['btn-auto-equip'].style.display = 'none';
  els['btn-open-box'].style.display = 'none';
  const presentBtns = [{ onclick: () => {} }, { onclick: () => {} }];
  const oldFighter = { name: '置き換え前の仲間' };
  const sandbox = {
    console,
    partyModal: el(),
    denpaStatusCancel: () => { events.statusCancel++; },
    denpaSelectedFighter: oldFighter,
    partyDetailOpen: true,
    denpaRosterTab: 'box',
    denpaRosterPage: 2,
    equipmentSelectedPart: '足',
    equipmentPreviewItemId: 42,
    inventoryListScrollBeforeTarget: 120,
    explorationPartyLocked: true,
    partyBgmBeforeOpen: 'stage1.mp3',
    closeConfirmDialog: (id) => { events.confirmClosed.push(id); },
    closeInventoryModal: () => { els['inventory-modal'].style.display = 'none'; },
    playBgm: (src) => { events.bgm.push(src); },
    updatePartyScreenTabs: (tab) => { events.tabs.push(tab); },
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: (sel) => (sel === '.denpa-present-btn' ? presentBtns : []),
    },
    window: {},
  };
  sandbox.window = sandbox;
  const code = dex.includes('function resetPartyEquipStateForSaveRestore')
    ? slice(dex, '// 周DK: 装備・編成・道具画面の畳み入口',
      'window.resetPartyEquipStateForSaveRestore = resetPartyEquipStateForSaveRestore;')
      + '\nwindow.resetPartyEquipStateForSaveRestore = resetPartyEquipStateForSaveRestore;'
    : '';
  if (code) runCode(sandbox, code);
  check('装備・編成・道具画面の置き換え畳み入口がある',
    typeof sandbox.resetPartyEquipStateForSaveRestore === 'function');
  if (typeof sandbox.resetPartyEquipStateForSaveRestore === 'function') {
    sandbox.resetPartyEquipStateForSaveRestore();
  }
  check('編成・もちもの・ステータス画面が閉じる',
    sandbox.partyModal.style.display === 'none'
      && els['inventory-modal'].style.display === 'none'
      && els['denpa-status-modal'].style.display === 'none');
  check('残留ボタン(編成一覧・道具対象選択・専用装備)が消える',
    els['party-roster'].innerHTML === ''
      && els['inventory-list'].innerHTML === ''
      && els['denpa-signature-box'].innerHTML === ''
      && presentBtns.every((b) => b.onclick === null));
  check('ステータス画面はonDoneを呼ばずに畳む(勝利リザルトへ進まない)',
    events.statusCancel === 1 && events.statusDone === 0
      && sandbox.denpaStatusCancel === null,
    JSON.stringify(events));
  check('捨てる・ボックス送りの保留確認を畳む',
    events.confirmClosed.includes('discard-fighter')
      && events.confirmClosed.includes('fridge-mold-warning'),
    JSON.stringify(events.confirmClosed));
  check('選択・試着・ページ・対象選択スクロールが置き換え前から残らない',
    sandbox.denpaSelectedFighter === null
      && sandbox.partyDetailOpen === false
      && sandbox.denpaRosterPage === 0
      && sandbox.equipmentSelectedPart === '頭'
      && sandbox.equipmentPreviewItemId === null
      && sandbox.inventoryListScrollBeforeTarget === 0);
  check('そうびモード表示が外れる',
    els['party-box'].classList.removed.includes('equipment-mode'));
  check('開いていた編成画面のBGMは開く前の曲へ戻し、控えを消す',
    events.bgm.length === 1 && events.bgm[0] === 'stage1.mp3'
      && sandbox.partyBgmBeforeOpen === null,
    JSON.stringify(events.bgm));
  // 共通入口への配線(ちょうど1回)
  const helper = slice(saveTs, 'function resetTransientStateForSaveReplacement',
    '(window as any).resetTransientStateForSaveReplacement');
  const count = (helper.match(/resetPartyEquipStateForSaveRestore\(\)/g) || []).length;
  check('共通入口が装備・編成・道具画面の畳みをちょうど1回呼ぶ', count === 1,
    `count=${count}`);
  // ステータス画面側の取消配線: 閉じる通常経路だけがonDoneを呼び、
  // 畳み用の取消はonDoneを呼ばない
  const statusFn = slice(dex, 'function showDenpaStatusModal', 'window.showDenpaStatusModal');
  check('ステータス画面が畳み用の取消を控える',
    /denpaStatusCancel\s*=/.test(statusFn));
  const cancelBlock = slice(statusFn, 'denpaStatusCancel = () => {', '};');
  check('畳み用の取消はonDoneを呼ばない',
    cancelBlock.length > 0 && !cancelBlock.includes('onDone'),
    cancelBlock.slice(0, 200));
}

// ---- 2. ゲストの表示と実判定の一致 ----
{
  const trayStart = dex.indexOf('function renderDenpaPartyTray(');
  const trayFn = trayStart >= 0
    ? dex.slice(trayStart, dex.indexOf('\n}\n', trayStart) + 3) : '';
  const mk = (name, extra = {}) => ({
    name, hp: 50, maxHp: 100, level: 5, equips: { 頭: null, 服: null, 足: null }, ...extra,
  });
  const trainer = mk('あなた', { isTrainer: true });
  const ally = mk('仲間A');
  const guest = mk('タケオ', { isGuestNPC: true, typeRef: { name: 'タケオ' } });
  const sandbox = {
    console,
    window: {},
    party: [ally],
    MAX_PARTY: 3,
    explorationPartyLocked: false,
    denpaSelectedFighter: trainer,
    getAllFighters: () => [trainer, ally, guest],
    getFighterIconUrl: () => '',
    getDenpaFreshnessInfo: () => null,
    escapeHtml: (s) => String(s),
  };
  sandbox.window = sandbox;
  runCode(sandbox, trayFn + '\nthis.__tray = renderDenpaPartyTray;');
  const html = sandbox.__tray();
  const removeCount = (html.match(/actionSendToBox/g) || []).length;
  check('トレイの✕は外せる仲間だけに出る(ゲストには出ない)',
    removeCount === 1, `removeCount=${removeCount}`);
  check('詳細バーはゲストに「はずす」を出さず外せないと示す',
    dex.includes('ゲスト参加中（はずせません）'));
  check('一覧の✔はゲストに出ない条件になっている',
    /party\.includes\(item\.f\)/.test(dex));
}

// ---- 3. 回帰: 未解放名の漏れ・上限・既存テスト登録 ----
{
  check('そうび一覧は所持装備だけから作る(未所持の名前を出さない)',
    dex.includes('playerEquipInventory\n    .filter(item => item.part === equipmentSelectedPart'));
  check('金ぴかの完全な復活の薬は持っているときだけ一覧に出る',
    /consumableCount\('fullRevivePotion'\) > 0/.test(dex));
  check('道具の所持上限99は従来どおり(判断待ちのため変更なし)',
    shop.includes('const SHOP_ITEM_CAP = 99;'));
  check('周CIテストが npm test に登録されている(回帰)',
    pkg.scripts.test.includes('test_audit_ci_equip_party_1226.js'));
  check('このテストが npm test に登録されている',
    pkg.scripts.test.includes('test_audit_dk_equip_party_restore_1226.js'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
