// セーブ競合3件(2026/12/25)の実挙動テスト
//  1. 進行度が同点でも仲間・冷蔵庫・宝箱・ダイヤ等で進んだ続きが勝つ(辞書式比較)
//  2. 複数タブで古いタブが cloudState の保護項目を巻き戻さない(三方向マージ)
//  3. 控え保存が容量不足で失敗したら成否が返り、無言に失わない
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

const cloudSrc = read('js/cloud-save.ts');
const parts = [
  'function cloudCompareProgress(',
  'function cloudIsPlausibleSaveTimeForOrder(',
  'function cloudIsUnplayedSave(',
  'function cloudDecideConflictSide(',
  'function cloudMergeStateForSave(',
  'function cloudPreserveConflictBackup(',
].map((sig) => extractFunction(cloudSrc, sig));
check('対象関数が抜き出せる', parts.every(Boolean));

const store = new Map();
let quotaKeys = new Set();
const ctx = {
  console,
  SAVE_KEY: 'kuutabi_save',
  stripCloudBom: (s) => String(s || '').replace(/^﻿/, ''),
  isLoadableSaveData: (d) => !!(d && Array.isArray(d.party) && typeof d.coins === 'number'),
  isValidSaveData: () => false,
  cloudIsFutureSaveData: (s) => { try { return JSON.parse(s).version > 8; } catch (e) { return false; } },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (quotaKeys.has(k)) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      store.set(k, String(v));
    },
    removeItem: (k) => store.delete(k),
  },
};
vm.createContext(ctx);
vm.runInContext(stripTypes('js/cloud-save.ts', parts.join('\n')), ctx);

// ---------- 1. 辞書式比較 ----------
console.log('--- 1. 進行度の辞書式比較 ---');
{
  const now = Date.now();
  const rich = { savedAt: now, maxStage: 10, proofs: 5, level: 40, coins: 1000, diamonds: 50, partyCount: 4, partyLevelSum: 160, boxCount: 30, chestCount: 80, stamina: 0, extraProgress: 120 };
  const poor = { savedAt: now, maxStage: 10, proofs: 5, level: 40, coins: 1000, diamonds: 0, partyCount: 1, partyLevelSum: 40, boxCount: 0, chestCount: 10, stamina: 0, extraProgress: 0 };
  check('旧スコア同点(109010)でも進んだ続きが勝つ', ctx.cloudCompareProgress(rich, poor) > 0);
  check('同時刻の競合判定で進んだローカルが勝つ', ctx.cloudDecideConflictSide(rich, poor, false) === 'local');
  const futurePoor = { ...poor, savedAt: now + 24 * 3600 * 1000 };
  check('未来日時の貧しい続きに巻き戻されない', ctx.cloudDecideConflictSide(rich, futurePoor, false) === 'local');
  const newerPoor = { ...poor, savedAt: now + 60000 };
  check('日時が信用できて新しい方は従来どおり優先', ctx.cloudDecideConflictSide(rich, newerPoor, false) === 'server');
  const stageAhead = { ...poor, maxStage: 11 };
  check('ステージ差は追加項目で逆転しない', ctx.cloudCompareProgress(stageAhead, rich) > 0);
  const proofAhead = { ...poor, proofs: 6 };
  check('証の差は追加項目で逆転しない', ctx.cloudCompareProgress(proofAhead, rich) > 0);
  check('同一進行は同点', ctx.cloudCompareProgress(rich, { ...rich }) === 0);
  const unplayed = { savedAt: now, maxStage: 1, proofs: 0, level: 1, coins: 0, diamonds: 0, partyCount: 1, partyLevelSum: 1, boxCount: 0, chestCount: 0, stamina: 0, extraProgress: 0 };
  check('未プレイ側は選ばれない', ctx.cloudDecideConflictSide(rich, unplayed, false) === 'local');
  check('両方未プレイは保存された続きに寄せる', ctx.cloudDecideConflictSide(unplayed, { ...unplayed }, false) === 'server');
}

// ---------- 2. 三方向マージ ----------
console.log('--- 2. 複数タブの cloudState マージ ---');
{
  const base = { deviceId: 'd1', playerId: 'p1', lastRevision: 5, lastSyncAt: 100, dirty: false, pending: null, transferred: false, codePromptedFirstSave: false, codePromptedProgress: false, setupDismissedAt: 0, displayName: 'a', pendingDisplayName: '', redeemAdoptPending: false, serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '', serverAdoptSaveHash: '', bootstrapWanted: false };
  const stored = { ...base, transferred: true, redeemAdoptPending: true, serverAdoptPending: true, dirty: true, lastRevision: 9 };
  const staleTab = { ...base, displayName: 'b' };
  const merged = ctx.cloudMergeStateForSave(staleTab, stored, base);
  check('古いタブの保存で保護項目が戻らない',
    merged.transferred && merged.redeemAdoptPending && merged.serverAdoptPending && merged.dirty && merged.lastRevision === 9);
  check('古いタブ自身の変更は通る', merged.displayName === 'b');
  const basePending = { ...base, redeemAdoptPending: true };
  const cleared = { ...basePending, redeemAdoptPending: false };
  check('取り込み完了の正規解除は通る',
    ctx.cloudMergeStateForSave(cleared, basePending, basePending).redeemAdoptPending === false);
  const reregistered = { ...base, deviceId: 'd2', lastRevision: 0 };
  check('再登録で旧 lastRevision を引き継がない',
    ctx.cloudMergeStateForSave(reregistered, stored, base).lastRevision === 0);
  const bothDirty = ctx.cloudMergeStateForSave({ ...base, dirty: false, displayName: 'c' }, { ...base, dirty: true }, base);
  check('他タブの dirty は残る', bothDirty.dirty === true);
}

// ---------- 3. 控え保存の容量不足 ----------
console.log('--- 3. 控え保存の容量不足 ---');
{
  const save = JSON.stringify({ version: 8, party: [{}], coins: 10 });
  store.clear(); quotaKeys = new Set();
  check('通常時は控えが両スロットに残る',
    ctx.cloudPreserveConflictBackup(save) === true
    && store.get('kuutabi_save_backup') === save
    && store.get('kuutabi_save_conflictBackup') === save);
  store.clear();
  quotaKeys = new Set(['kuutabi_save_backup', 'kuutabi_save_conflictBackup']);
  check('容量不足では失敗が返る(無言にしない)', ctx.cloudPreserveConflictBackup(save) === false);
  check('容量不足では控え入口が実態どおり無い', !store.has('kuutabi_save_conflictBackup'));
  store.clear(); quotaKeys = new Set(['kuutabi_save_conflictBackup']);
  check('片方だけ失敗でも失敗が返る', ctx.cloudPreserveConflictBackup(save) === false);
  store.clear(); quotaKeys = new Set();
  store.set('kuutabi_save_conflictBackup', save);
  check('壊れた内容で良い控えを上書きしない',
    ctx.cloudPreserveConflictBackup('{"coins":1}') === true
    && store.get('kuutabi_save_conflictBackup') === save);
  const future = JSON.stringify({ version: 9, party: [{}], coins: 10 });
  check('未来版セーブは控えに残る',
    ctx.cloudPreserveConflictBackup(future) === true
    && store.get('kuutabi_save_conflictBackup') === future);
  check('控えるものが無い場合は成功扱い', ctx.cloudPreserveConflictBackup(null) === true);
  // 呼び出し側が失敗時に置き換えを止める配線
  check('取り込み・上書き・検証の3経路が失敗で止まる',
    (cloudSrc.match(/!cloudPreserveConflictBackup\(/g) || []).length >= 3);
  check('storageイベントで他タブの更新を取り込む',
    cloudSrc.includes("window.addEventListener('storage'") && cloudSrc.includes('CLOUD_STATE_KEY'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
