// セーブ夜間点検(2026/12/20)の回帰テスト
// 候補1: 取り込みガード検証が断片サーバーセーブを書き戻す
// 候補2: 同期PUT中の「はじめから」で dirty が永続化する
// 候補3: cloudLoadState の型崩れ耐性
// 候補4: 世代復元実行中に一覧を再度開ける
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
const saveSrc = read('js/save.ts');
const packageJson = read('package.json');

(async () => {
// ---------- 候補1 ----------
console.log('--- 候補1: 取り込みガード検証と断片セーブ ---');
{
  const verify = extractFunction(cloudSrc, 'async function cloudVerifyServerAdopt(');
  const loadableFn = extractFunction(saveSrc, 'function isLoadableSaveData(');
  const futureFn = extractFunction(saveSrc, 'function isFutureSaveVersion(');
  const validFn = extractFunction(saveSrc, 'function isValidSaveData(');
  check('検証・判定関数が抜き出せる', !!(verify && loadableFn && futureFn && validFn));
  if (verify && loadableFn && futureFn && validFn) {
    const localSave = JSON.stringify({ version: 8, trainer: { level: 5 }, party: [{ typeName: 'x', level: 5 }], coins: 100 });
    const store = new Map([['kuutabi_save', localSave]]);
    const toasts = [];
    const ctx = {
      console, SAVE_KEY: 'kuutabi_save', SAVE_VERSION: 8,
      stripCloudBom: (s) => String(s || '').replace(/^\uFEFF/, ''),
      cloudCommStopped: false, cloudServerAdoptVerifyInFlight: false,
      cloudState: { deviceId: 'dev', transferred: false, serverAdoptPending: true,
        serverAdoptRevision: 3, serverAdoptStaleHash: 'stale-hash', serverAdoptSaveHash: '',
        lastRevision: 3, lastSyncAt: 0, dirty: false },
      cloudApi: async () => ({ status: 200, body: { saveData: JSON.stringify({ version: 8 }), revision: 4 } }),
      cloudHandleDeviceGone: () => false,
      cloudIsFutureSaveData: () => false,
      cloudLocalSaveData: () => store.get('kuutabi_save') || null,
      cloudSummarizeSave: () => null,
      cloudSavesSubstantivelyEqual: () => false,
      cloudSaveFingerprint: (s) => (s === localSave ? 'stale-hash' : 'other'),
      cloudIsPlausibleSaveTimeForOrder: () => true,
      cloudPreserveConflictBackup: () => {},
      cloudClearServerAdoptPending() { ctx.cloudState.serverAdoptPending = false; },
      cloudSaveState: () => {}, cloudSetStatus: () => {},
      cloudResolveConflictAutomatically: async () => {},
      cloudSyncNow: async () => {},
      cloudShowFutureSaveNotice: () => {},
      showToast: (m) => toasts.push(m),
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
      window: { setTimeout: () => 0, location: { reload() {} } },
    };
    ctx.cloudLastSyncedSaveData = null; ctx.cloudLatestSaveData = null; ctx.cloudConflictPending = false;
    vm.createContext(ctx);
    vm.runInContext(stripTypes('js/save.ts', [futureFn, validFn, loadableFn].join('\n')), ctx);
    vm.runInContext(stripTypes('js/cloud-save.ts', verify), ctx);
    await ctx.cloudVerifyServerAdopt();
    check('断片サーバーセーブでローカルセーブを書き換えない', store.get('kuutabi_save') === localSave,
      'local=' + store.get('kuutabi_save'));
    check('断片サーバーセーブでは取り込みガードを解かない', ctx.cloudState.serverAdoptPending === true);
    check('断片サーバーセーブで再読み込み案内を出さない', toasts.length === 0, toasts.join('/'));
  }
}

// ---------- 候補2 ----------
console.log('--- 候補2: 同期PUT中の削除で dirty 永続化 ---');
{
  const syncFn = extractFunction(cloudSrc, 'async function cloudSyncNow(');
  const deletedFn = extractFunction(cloudSrc, 'function cloudOnLocalSaveDeleted(');
  check('同期・削除関数が抜き出せる', !!(syncFn && deletedFn));
  if (syncFn && deletedFn) {
    const saveData = JSON.stringify({ version: 8, party: [], coins: 1 });
    const store = new Map([['kuutabi_save', saveData]]);
    let resolvePut;
    const scheduled = [];
    const ctx = {
      console, SAVE_KEY: 'kuutabi_save', CLOUD_CLIENT_VERSION: '1.3.0',
      CLOUD_CONFLICT_NOTICE_KEY: 'kuutabi_save_conflictNotice',
      cloudCommStopped: false, cloudForceOverwriteInFlight: false, cloudSyncInFlight: false,
      cloudConflictPending: false, cloudRetryAt: 0,
      cloudSuppressAdoptAfterDelete: false,
      cloudPermanentFailSaveData: null, cloudLastSyncedSaveData: null,
      cloudLatestSaveData: saveData, cloudSyncTimer: null, cloudLastErrorReason: '',
      cloudState: { deviceId: 'dev', transferred: false, dirty: true, lastRevision: 1, lastSyncAt: 0,
        redeemAdoptPending: false, serverAdoptPending: false },
      cloudApi: () => new Promise((res) => { resolvePut = res; }),
      cloudLocalSaveData: () => store.get('kuutabi_save') || null,
      cloudSaveSchemaVersion: () => 8,
      cloudUuid: () => 'uuid',
      cloudSaveState: () => {}, cloudSetStatus: () => {},
      cloudScheduleSync: (ms) => scheduled.push(ms),
      cloudClearConflictRestorePending: () => {},
      cloudClearServerAdoptPending: () => {},
      cloudMaybePromptCodeAfterFirstSave: () => {},
      cloudMaybePromptCodeAfterProgress: () => {},
      cloudVerifyServerAdopt: async () => {},
      cloudErrorCode: () => '',
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
      window: { setTimeout: () => 0, clearTimeout: () => {} },
      setTimeout,
    };
    vm.createContext(ctx);
    const dirtyHelper = extractFunction(cloudSrc, 'function cloudDirtyAfterSync(') || '';
    vm.runInContext(stripTypes('js/cloud-save.ts', [dirtyHelper, deletedFn, syncFn].join('\n')), ctx);
    const syncing = ctx.cloudSyncNow(true);
    await new Promise((r) => setTimeout(r, 10));
    // PUT進行中に「はじめから」でローカル削除
    store.delete('kuutabi_save');
    ctx.cloudOnLocalSaveDeleted();
    resolvePut({ status: 200, body: { revision: 2 } });
    await syncing;
    check('PUT成功後に dirty が戻らない(セーブ無しで解けない状態にしない)',
      ctx.cloudState.dirty === false, 'dirty=' + ctx.cloudState.dirty);
    check('削除後に同期を再予約しない', scheduled.length === 0, 'scheduled=' + scheduled.join(','));
    check('削除抑制は維持される', ctx.cloudSuppressAdoptAfterDelete === true);
  }
}

// ---------- 候補3 ----------
console.log('--- 候補3: cloudLoadState 型崩れ ---');
{
  const loadFn = extractFunction(cloudSrc, 'function cloudLoadState(');
  check('cloudLoadState が抜き出せる', !!loadFn);
  if (loadFn) {
    const cases = [
      ['文字列JSON', JSON.stringify('hello')],
      ['配列JSON', JSON.stringify([1, 2])],
      ['deviceIdが数値', JSON.stringify({ deviceId: 123, dirty: 'yes', lastRevision: 'x' })],
      ['deviceIdがオブジェクト', JSON.stringify({ deviceId: { a: 1 }, pending: 'x', transferred: 1 })],
      ['pending型崩れ', JSON.stringify({ deviceId: 'dev', pending: { deviceId: 5, operation: 9 } })],
    ];
    for (const [label, raw] of cases) {
      const ctx = {
        console, CLOUD_STATE_KEY: 'kuutabi_cloud_v1',
        stripCloudBom: (s) => String(s || '').replace(/^\uFEFF/, ''),
        localStorage: { getItem: () => raw },
      };
      vm.createContext(ctx);
      vm.runInContext(stripTypes('js/cloud-save.ts', loadFn), ctx);
      const st = ctx.cloudLoadState();
      check(label + ': deviceIdは文字列かnull', st.deviceId === null || typeof st.deviceId === 'string',
        'deviceId=' + JSON.stringify(st.deviceId));
      check(label + ': dirty/transferredは真偽値', typeof st.dirty === 'boolean' && typeof st.transferred === 'boolean');
      check(label + ': lastRevisionは有限数', Number.isFinite(st.lastRevision));
      check(label + ': pendingはnullか正しい形',
        st.pending === null || (typeof st.pending.deviceId === 'string' && typeof st.pending.operation === 'string'));
    }
    // 正常系が壊れないこと
    const good = JSON.stringify({ deviceId: 'dev1', playerId: 'p1', lastRevision: 7, dirty: true,
      pending: { deviceId: 'dev2', operation: 'bootstrap', idempotencyKey: 'k' },
      displayName: '名前', serverAdoptPending: true, serverAdoptStaleHash: 'h' });
    const ctx = { console, CLOUD_STATE_KEY: 'kuutabi_cloud_v1',
      stripCloudBom: (s) => String(s || '').replace(/^\uFEFF/, ''),
      localStorage: { getItem: () => good } };
    vm.createContext(ctx);
    vm.runInContext(stripTypes('js/cloud-save.ts', loadFn), ctx);
    const st = ctx.cloudLoadState();
    check('正常な状態はそのまま読める',
      st.deviceId === 'dev1' && st.lastRevision === 7 && st.dirty === true
      && st.pending && st.pending.deviceId === 'dev2' && st.displayName === '名前'
      && st.serverAdoptPending === true && st.serverAdoptStaleHash === 'h');
  }
}

// ---------- 候補4 ----------
console.log('--- 候補4: 世代復元実行中の一覧再オープン ---');
{
  const openFn = extractFunction(cloudSrc, 'async function cloudOpenGenerationsDialog(') || '';
  const restoreFn = extractFunction(cloudSrc, 'async function cloudRestoreGeneration(') || '';
  check('復元実行中専用フラグがある', /cloudGenerationRestoreInFlight/.test(cloudSrc));
  check('一覧オープンは復元実行中を弾く', /cloudGenerationRestoreInFlight/.test(openFn));
  check('復元は専用フラグで二重実行を防ぐ',
    /cloudGenerationRestoreInFlight\s*=\s*true/.test(restoreFn)
    && /cloudGenerationRestoreInFlight\s*=\s*false/.test(restoreFn));
  check('復元の終了で一覧読み込みフラグを消さない',
    !/finally\s*\{[^}]*cloudGenerationsInFlight\s*=\s*false/.test(restoreFn));
}

check('npm test のチェーンに test_save_audit_1220_night.js がある',
  packageJson.includes('node test/test_save_audit_1220_night.js'));

console.log(`\nセーブ夜間点検1220テスト: ${passed}件 合格 / ${failed}件 不合格`);
if (failed > 0) process.exit(1);
})();
