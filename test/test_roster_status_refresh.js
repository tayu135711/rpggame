/**
 * test/test_roster_status_refresh.js — パーティ編成一覧の表示追随 (2026/12/10 追加)
 *
 * 実行方法: node test/test_roster_status_refresh.js
 *
 * 背景(公開版検証で再現した確定バグ):
 * 編成画面で「ステータス」を開き、プレゼントをあげて最大HP等を変えて閉じると、
 * 一覧の詳細バー(HP/MP/こうげき)が古いまま残っていた。原因は、編成画面の
 * 「ステータス」ボタンが showDenpaStatusModal を onDone なしで開いていて、
 * 閉じた後に一覧を描き直していなかったこと。
 *
 * 確認すること:
 * A. 編成画面のステータス入口(openDenpaStatusFromRoster)が、閉じたときに
 *    一覧を描き直す onDone を渡すこと(実走で確かめる)。
 * B. showDenpaStatusModal の閉じる処理が onDone を呼ぶ仕組みが残っていること。
 * C. 横展開: 一覧の数値が変わる他の操作(入れ替え・食べる・装備変更からの復帰・
 *    編成画面を開く)も、描き直しを通ること。
 * D. このテストが npm test のチェーンに入っていること。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const islandDexSrc = read('js/island-dex.ts');
const stomachSrc = read('js/stomach.ts');
const packageSrc = read('package.json');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(` [PASS] ${label}`); passed++; }
  else { console.error(` [FAIL] ${label}${detail ? '\n ' + detail : ''}`); failed++; }
}

// ---- A. 編成画面のステータス入口の実走 ----
// openDenpaStatusFromRoster の定義を切り出して、スタブ環境で実際に呼ぶ。
function extractWindowFn(src, name) {
  const marker = `window.${name} = function`;
  const startIdx = src.indexOf(marker);
  if (startIdx === -1) return null;
  let depth = 0, endIdx = -1;
  for (let i = src.indexOf('{', startIdx); i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}') { depth--; if (depth === 0) { endIdx = i; break; } }
  }
  if (endIdx === -1) return null;
  return src.slice(startIdx, endIdx + 1);
}

const helperSrc = extractWindowFn(islandDexSrc, 'openDenpaStatusFromRoster');
check('openDenpaStatusFromRoster が定義されている', !!helperSrc);

if (helperSrc) {
  const code = helperSrc.replace(/: void/g, '');
  const fakeFighter = { name: 'テスト仲間', maxHp: 94, maxMp: 53, atk: 26 };
  let captured = null;
  let rosterRenderCount = 0;
  const sandbox = {
    window: {},
    denpaSelectedFighter: fakeFighter,
    showDenpaStatusModal: (fighter, options) => { captured = { fighter, options }; },
    renderDenpaRosterView: () => { rosterRenderCount++; },
  };
  const fn = new Function('window', 'denpaSelectedFighter', 'showDenpaStatusModal', 'renderDenpaRosterView',
    `${code}\nreturn window.openDenpaStatusFromRoster;`);
  const openFn = fn(sandbox.window, sandbox.denpaSelectedFighter, sandbox.showDenpaStatusModal, sandbox.renderDenpaRosterView);
  openFn();
  check('選択中の仲間でステータスを開く', !!captured && captured.fighter === fakeFighter);
  check('レベルアップ表示ではない(isLevelUp=false)', !!captured && captured.options.isLevelUp === false);
  check('閉じたとき用の onDone が渡されている', !!captured && typeof captured.options.onDone === 'function');
  if (captured && typeof captured.options.onDone === 'function') {
    captured.options.onDone();
    check('onDone で一覧が描き直される(詳細バーが新しい数値になる)', rosterRenderCount === 1,
      `renderDenpaRosterView 呼び出し回数: ${rosterRenderCount}`);
  }

  // 選択なしでは開かない(落ちない)
  captured = null;
  const openFnNull = fn(sandbox.window, null, sandbox.showDenpaStatusModal, sandbox.renderDenpaRosterView);
  let threw = false;
  try { openFnNull(); } catch (e) { threw = true; }
  check('選択中の仲間がいないときは開かず落ちない', !threw && captured === null);
}

// 編成画面の「ステータス」ボタンが、描き直し付きの入口を使っていること。
// (旧来の onDone なし直接呼び出しが残っていないこと)
check('編成画面のステータスボタンが openDenpaStatusFromRoster を使う',
  islandDexSrc.includes('onclick="openDenpaStatusFromRoster()"'));
check('onDone なしの直接呼び出しが残っていない',
  !islandDexSrc.includes('showDenpaStatusModal(denpaSelectedFighter, { isLevelUp: false })'));

// ---- B. 閉じる処理が onDone を呼ぶ仕組み ----
const doCloseIdx = islandDexSrc.indexOf('const doClose = () => {');
check('showDenpaStatusModal に doClose がある', doCloseIdx !== -1);
if (doCloseIdx !== -1) {
  const doCloseBody = islandDexSrc.slice(doCloseIdx, doCloseIdx + 400);
  check('doClose が options.onDone を呼ぶ', doCloseBody.includes('options.onDone?.()'));
  check('doClose がモーダルを隠す', doCloseBody.includes("modal.style.display = 'none'"));
}

// ---- C. 横展開: 一覧の数値が変わる他の操作も描き直しを通る ----
const toggleIdx = islandDexSrc.indexOf('window.togglePartyMembership = function');
check('togglePartyMembership がある', toggleIdx !== -1);
if (toggleIdx !== -1) {
  const toggleBody = islandDexSrc.slice(toggleIdx, toggleIdx + 2600);
  // loop51島追随: 入れ替え直後のタグ入り演出のため対象を渡す形になった(描き直しは不変)
  check('入れ替えの後に一覧を描き直す', toggleBody.includes('renderDenpaRosterView(f)'));
}
check('食べた後に一覧を描き直す(stomach.ts)',
  stomachSrc.includes('renderPartyRoster({ locked: explorationPartyLocked })')
  && stomachSrc.includes('renderBoxRoster()'));
// loop55島追随: 戻るときは画面切替の入り印を付ける形になった(描き直しは不変)
// 周AO追随: 探索中の編成ロックを保つため locked も渡す形になった
check('装備変更から戻るときに編成画面を描き直す',
  islandDexSrc.includes('onclick="renderPartyRoster({ locked: explorationPartyLocked, justSwitched: true })"'));
check('編成画面を開くときに描き直す(島メニュー・探索中メニュー)',
  islandDexSrc.includes("renderPartyRoster({ locked: false })")
  && islandDexSrc.includes("renderPartyRoster({ locked: true })"));
check('自動そうびの後に描き直す',
  /autoEquipAll\(\)[\s\S]{0,200}renderPartyRoster\(\{ locked: explorationPartyLocked \}\)/.test(islandDexSrc));

// ---- D. テストチェーンへの登録 ----
check('package.json のテストチェーンにこのテストが入っている',
  packageSrc.includes('node test/test_roster_status_refresh.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
