// セーブまわり全体バグ点検(2026/12/20)の回帰テスト
// 対象候補:
//  1. 競合復元の優先印が引き継ぎ取り込み・世代復元成功後も残る
//  2. 後読みスクリプト完了前のタイトル設定からファイル復元・控え復元で例外
//  3. 断片JSON検証が経路ごとに違う(ローカル読み込み・クラウド取り込み・プレゼント)
//  4. 未プレイ判定が要約項目だけ依存(家具・魚・図鑑だけ進んだセーブ)
//  5. 競合控えが失敗した上書き・取り込みで無警告上書きされる
//  6. 世代復元の例外案内なし・死んだ再試行ボタン
//  7. 容量不足救済がクラウド取り込み経路にない
//  8. 未来版フラグが古いまま残る
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  [PASS] ' + label); }
  else { failed++; console.log('  [FAIL] ' + label + (detail ? ' (' + detail + ')' : '')); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function stripTypes(file, code) { return transformSync(path.join(root, file), code).code; }
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) return lines.slice(start, i + 1).join('\n');
  }
  return null;
}
function extractBlock(text, startMarker, endMarker) {
  const s = text.indexOf(startMarker);
  if (s < 0) return '';
  const e = text.indexOf(endMarker, s);
  return e < 0 ? text.slice(s) : text.slice(s, e);
}

const saveSrc = read('js/save.ts');
const cloudSrc = read('js/cloud-save.ts');
const onlineSrc = read('js/online-hub.ts');
const packageJson = read('package.json');

(async () => {
// ---------- 3. 断片JSON ----------
console.log('--- 3. 断片JSONの検証 ---');
{
  const parts = ['function isFutureSaveVersion(', 'function isValidSaveData(',
    'function isLoadableSaveData(', 'function isPlausibleSaveFileData(']
    .map((sig) => extractFunction(saveSrc, sig));
  check('検証関数群が抜き出せる', parts.every(Boolean));
  if (parts.every(Boolean)) {
    const ctx = { console, SAVE_VERSION: 8 };
    vm.createContext(ctx);
    vm.runInContext(stripTypes('js/save.ts', parts.join('\n')), ctx);
    const loadable = ctx.isLoadableSaveData;
    check('{version:8} だけの断片は読み込み対象にしない', loadable({ version: 8 }) === false);
    check('{coins:1} だけの断片は読み込み対象にしない', loadable({ coins: 1 }) === false);
    check('{trainer:{}} だけの断片は読み込み対象にしない', loadable({ trainer: {} }) === false);
    check('主人公欠落の旧セーブ(party+coins)は読める互換を維持',
      loadable({ party: [{ typeName: 'カニマン' }], coins: 42 }) === true);
    check('バージョン無し最古形式(trainer+party+coins)は読める',
      loadable({ trainer: { level: 2 }, party: [], coins: 250 }) === true);
    check('未来版は読み込み対象にしない',
      loadable({ version: 99, trainer: {}, party: [], coins: 0 }) === false);
    check('coinsがInfinityの壊れた数値セーブは読み込み側の丸め救済に回す',
      loadable({ version: 3, trainer: {}, party: [], coins: Infinity }) === true);
    check('stages型違いでも party+coins があれば読める互換を維持',
      loadable({ trainer: {}, party: [], coins: 55, stages: 42 }) === true);
  }
  check('loadGame は断片判定(isLoadableSaveData)も通す',
    /isLoadableSaveData\(data\)/.test(extractBlock(saveSrc, 'function loadGame(', 'バージョンマイグレーション')));
  check('クラウド取り込みは断片判定を通す',
    /isLoadableSaveData|isPlausibleSaveFileData/.test(extractBlock(cloudSrc, 'async function cloudAdoptCloudSaveDetailed(', 'cloudMarkRedeemAdoptPending')));
  const presentBlock = extractBlock(onlineSrc, 'function onlineGrantPresentToSaveDataDetailed(', 'function onlineGrantPresentToSaveData(');
  check('プレゼント付与は未来版セーブへ直接書かない',
    /isFutureSaveVersion|version\s*>\s*SAVE_VERSION|future/i.test(presentBlock));
  check('プレゼント付与は断片セーブへ書かない(party+coins確認)',
    /Array\.isArray\(data\.party\)/.test(presentBlock) && /data\.coins/.test(presentBlock.split('plan.coins')[0]));
}

// ---------- 2. 後読み関所 ----------
console.log('--- 2. 後読みスクリプト完了待ち ---');
{
  const fnSrc = extractFunction(saveSrc, 'function runAfterFullGameScripts(');
  check('runAfterFullGameScripts が抜き出せる', !!fnSrc);
  if (fnSrc) {
    let resolveLoad; let rejectLoad;
    const toasts = [];
    const ctx = {
      console, showToast: (m) => toasts.push(m),
      window: {
        isGameFullyLoaded: () => false,
        gameFullyLoaded: new Promise((res, rej) => { resolveLoad = res; rejectLoad = rej; }),
        showLoadingOverlay() {}, hideLoadingOverlay() {},
      },
    };
    vm.createContext(ctx);
    vm.runInContext(stripTypes('js/save.ts', fnSrc), ctx);
    let ran = 0;
    ctx.runAfterFullGameScripts(() => { ran++; });
    check('全スクリプト完了前は復元を実行しない', ran === 0);
    resolveLoad();
    await new Promise((r) => setTimeout(r, 10));
    check('全スクリプト完了後に復元を実行する', ran === 1);

    const ctx2 = {
      console, showToast: (m) => toasts.push(m),
      window: {
        isGameFullyLoaded: () => false,
        gameFullyLoaded: Promise.reject(new Error('load failed')),
        showLoadingOverlay() {}, hideLoadingOverlay() {},
      },
    };
    vm.createContext(ctx2);
    vm.runInContext(stripTypes('js/save.ts', fnSrc), ctx2);
    let ran2 = 0;
    ctx2.runAfterFullGameScripts(() => { ran2++; });
    await new Promise((r) => setTimeout(r, 10));
    check('読み込み失敗時は復元せず案内する', ran2 === 0 && toasts.length > 0);

    const ctx3 = { console, showToast() {}, window: {} };
    vm.createContext(ctx3);
    vm.runInContext(stripTypes('js/save.ts', fnSrc), ctx3);
    let ran3 = 0;
    ctx3.runAfterFullGameScripts(() => { ran3++; });
    check('入口が無い環境(単体テスト)では即実行する', ran3 === 1);
  }
  check('ファイル読み込みの確定は関所を通す',
    /runAfterFullGameScripts/.test(extractBlock(saveSrc, 'function importSaveFromFile(', 'const btnExportSave')));
  check('もうひとつの続き復元の確定は関所を通す',
    /runAfterFullGameScripts/.test(extractBlock(saveSrc, 'function restoreConflictBackupWithConfirm(', "document.getElementById('btn-restore-conflict-backup')")));
}

// ---------- 1・5・7. 取り込み成功時の印消去・控え保持・容量救済 ----------
console.log('--- 1/5/7. 取り込み・上書き・容量 ---');
{
  const adopt = extractBlock(cloudSrc, 'async function cloudAdoptCloudSaveDetailed(', 'cloudMarkRedeemAdoptPending');
  check('取り込み成功で競合復元の優先印を消す', /cloudClearConflictRestorePending\(\)/.test(adopt));
  const setIdx = adopt.indexOf('localStorage.setItem(SAVE_KEY, saveData)');
  const preserveIdx = adopt.indexOf('cloudPreserveConflictBackup(previous)');
  check('取り込みは本体置き換え前に控えを残し、残せなければ止める(容量不足で無言に失わない)',
    setIdx >= 0 && preserveIdx >= 0 && preserveIdx < setIdx && /!cloudPreserveConflictBackup\(previous\)/.test(adopt),
    `set=${setIdx} preserve=${preserveIdx}`);
  check('取り込みに容量不足救済(控えを空けて再試行)がある',
    /QuotaExceededError/.test(adopt) && /removeItem\(`\$\{SAVE_KEY\}_backup`\)/.test(adopt));

  const force = extractBlock(cloudSrc, 'async function cloudForceOverwrite(', 'async function cloudKeepLocalSave');
  const syncedIdx = force.indexOf("cloudStatus === 'synced'");
  const forcePreserveIdx = force.indexOf('cloudPreserveConflictBackup(');
  check('上書きは同期前に控えを残し、残せなければ止める(容量不足で無言に失わない)',
    syncedIdx >= 0 && forcePreserveIdx >= 0 && forcePreserveIdx < syncedIdx
      && /!cloudPreserveConflictBackup\(serverSaveToPreserve\)/.test(force),
    `synced=${syncedIdx} preserve=${forcePreserveIdx}`);

  const importBlock = extractBlock(saveSrc, 'function importSaveFromFile(', 'const btnExportSave');
  check('ファイル読み込み確認は既存のもうひとつの続きが置き換わる場合に知らせる',
    /置き換わります|置き換わる/.test(importBlock) && /readConflictBackupState/.test(importBlock));
}

// ---------- 4. 未プレイ判定 ----------
console.log('--- 4. 未プレイ判定 ---');
{
  const parts = ['function cloudSummarizeSave(', 'function cloudIsUnplayedSave(']
    .map((sig) => extractFunction(cloudSrc, sig));
  check('要約・未プレイ判定が抜き出せる', parts.every(Boolean));
  if (parts.every(Boolean)) {
    const ctx = { console, stripCloudBom: (s) => String(s || '').replace(/^\uFEFF/, '') };
    vm.createContext(ctx);
    vm.runInContext(stripTypes('js/cloud-save.ts', parts.join('\n')), ctx);
    const base = {
      version: 8, coins: 0, diamonds: 0, stageProofs: 0,
      trainer: { level: 1 }, party: [{ typeName: 'x', level: 1 }], box: [],
      stages: [{ no: 1, unlocked: true }], openedChests: [], savedAt: Date.now(),
    };
    const unplayed = (over) => ctx.cloudIsUnplayedSave(ctx.cloudSummarizeSave(JSON.stringify({ ...base, ...over })));
    check('初期セーブは未プレイ', unplayed({}) === true);
    check('家具だけ進んだセーブは未プレイにしない',
      unplayed({ decorationInventory: { chair: 2 } }) === false);
    check('置いた家具だけ進んだセーブは未プレイにしない',
      unplayed({ placedDecorations: { '1,1': 'chair' } }) === false);
    check('魚だけ進んだセーブは未プレイにしない',
      unplayed({ fishCount: 3 }) === false && unplayed({ fishStock: [{ name: 'a' }] }) === false);
    check('図鑑だけ進んだセーブは未プレイにしない',
      unplayed({ discoveredMonsters: ['a', 'b'] }) === false
      && unplayed({ caughtMonsters: ['a'] }) === false);
    check('装備だけ持ったセーブは未プレイにしない',
      unplayed({ equipInventory: [{ id: 1 }] }) === false);
  }
}

// ---------- 6. 世代復元の例外・再試行 ----------
console.log('--- 6. 世代復元 ---');
{
  const restore = extractBlock(cloudSrc, 'async function cloudRestoreGeneration(', 'function cloudBuildModal');
  check('世代復元は例外でも案内する(catchでトースト)',
    /catch\s*\(err\)\s*\{[^}]*showToast/.test(restore));
  const retry = extractBlock(cloudSrc, 'async function cloudRetryRedeemAdopt(', 'function cloudShowRedeemAdoptRetryDialog');
  check('再試行が進めない理由を無言で終わらせない',
    /showToast/.test(retry.split('cloudRedeemAdoptInFlight = true')[0]));
}

// ---------- 8. 未来版フラグ ----------
console.log('--- 8. 未来版フラグ ---');
{
  const loadHead = extractBlock(saveSrc, 'function loadGame(', 'バージョンマイグレーション');
  check('loadGame 入口で未来版フラグをリセットする',
    /saveLoadFailedFutureVersion = false;/.test(loadHead.split('isFutureSaveVersion(data)')[0] || ''));
}

// ---------- 配線 ----------
check('npm test のチェーンに test_save_audit_1220.js がある',
  packageJson.includes('node test/test_save_audit_1220.js'));

console.log(`\nセーブ点検1220テスト: ${passed}件 合格 / ${failed}件 不合格`);
if (failed > 0) process.exit(1);
})();
