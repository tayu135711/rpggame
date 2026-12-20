/* 2026/12/16 セーブ・引き継ぎ点検の回帰テスト */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const save = fs.readFileSync(path.join(root, 'js/save.ts'), 'utf8');
const cloud = fs.readFileSync(path.join(root, 'js/cloud-save.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('ok - ' + name); }
  else { failed++; console.log('NG - ' + name + (detail ? ' :: ' + detail : '')); }
}
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  for (let brace = closeParen + 1; brace < src.length; brace++) {
    if (src[brace] !== '{') continue;
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function runIn(sandbox, code) {
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  return sandbox;
}
function makeStorage(store) {
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
}

// 1. タイトル未読み込み・セーブ無しで初期セーブを作らない
{
  const store = {};
  const sandbox = runIn({
    console, SAVE_KEY: 'kuutabi-save', localStorage: makeStorage(store),
    window: {}, saveLoadFailed: false, showToast: () => {},
    buildSaveData: () => ({ version: 7 }),
  }, extractFunction(save, 'saveGame'));
  const result = sandbox.saveGame(false);
  check('未読み込み・セーブ無しでは保存しない', result === false && !('kuutabi-save' in store), JSON.stringify(store));
}
// 2. 本体が無く控えだけでも「セーブあり」として復旧入口を残す
{
  const store = { 'kuutabi-save_backup': '{"version":7}' };
  const sandbox = runIn({
    console, SAVE_KEY: 'kuutabi-save', localStorage: makeStorage(store),
  }, extractFunction(save, 'hasSaveData'));
  check('控えだけでも hasSaveData が true', sandbox.hasSaveData() === true);
}
// 3. 復元失敗時に元の控えと保存時刻が戻る
{
  const valid = JSON.stringify({ version: 7, trainer: { level: 1 }, party: [{}], coins: 0 });
  const store = {
    'kuutabi-save': valid,
    'kuutabi-save_backup': 'PRIOR_BACKUP',
    'kuutabi-save_savedAt': '12345',
  };
  const toasts = [];
  const sandbox = runIn({
    console, SAVE_KEY: 'kuutabi-save', localStorage: makeStorage(store),
    window: {}, showToast: (m) => toasts.push(m),
    isFutureSaveVersion: () => false,
    isPlausibleSaveFileData: () => true,
    isValidSaveData: () => true,
    loadGame: () => false,
    saveGame: () => true,
    buildSaveData: () => ({}),
    updateSaveMeta: () => {},
  }, extractFunction(save, 'stripSaveBom') + '\n' + extractFunction(save, 'restoreSaveContent'));
  sandbox.restoreSaveContent(valid, 'ok');
  check('復元失敗で本体が戻る', store['kuutabi-save'] === valid);
  check('復元失敗で元の控えが戻る', store['kuutabi-save_backup'] === 'PRIOR_BACKUP', store['kuutabi-save_backup']);
  check('復元失敗で保存時刻が戻る', store['kuutabi-save_savedAt'] === '12345', store['kuutabi-save_savedAt']);
}
// 4. updateSaveMeta は localStorage 例外で投げない
{
  const sandbox = runIn({
    console, SAVE_KEY: 'kuutabi-save',
    document: { getElementById: () => ({ textContent: '' }) },
    localStorage: { getItem: () => { throw new Error('blocked'); } },
  }, extractFunction(save, 'isSaneSaveTimestamp') + '\n' + extractFunction(save, 'updateSaveMeta'));
  let threw = false;
  try { sandbox.updateSaveMeta(); } catch (e) { threw = true; }
  check('updateSaveMeta がストレージ例外で投げない', !threw);
}
// 5. 装備リンクの部位・重複チェックと専用装備の重複・有限性
check('仲間装備リンクで部位と未装備を確認する',
  /item\.part === part && !item\.equippedTo/.test(save));
check('主人公装備リンクで部位と未装備を確認する',
  (save.match(/item\.part === part && !item\.equippedTo/g) || []).length >= 2);
check('専用装備インベントリで有限性と重複を弾く',
  /Number\.isFinite\(it\.id\)/.test(save) && /signatureEquipInventory\.some/.test(save));
// 6. 有限性・整数化の取り残し
check('魚 ageMs は有限値だけ受ける', /Number\.isFinite\(d\.ageMs\)/.test(save));
check('アリーナ節目は有限値だけ受ける', /claimedArenaRewardMilestones[\s\S]{0,300}Number\.isFinite/.test(save));
check('島拡張レベルは整数化する', /islandExpansionLevel[\s\S]{0,160}Math\.floor/.test(save));
// 7. 確認ダイアログが開けなかったとき無言にしない＋要約値を丸める
check('控え復元の確認が開けなければ案内する',
  /const opened = openConfirmDialog\(\{[\s\S]{0,600}id: 'restore-save-backup'/.test(save)
  || /if \(!openConfirmDialog\(\{[\s\S]{0,200}restore-save-backup/.test(save));
check('読み込み確認が開けなければ案内する',
  /const opened = openConfirmDialog\(\{[\s\S]{0,400}id: 'restore-import'/.test(save)
  || /if \(!openConfirmDialog\(\{[\s\S]{0,200}restore-import/.test(save));
check('読み込み要約の数値は有限・範囲内へ丸める',
  save.includes('summarizeSaveDataForConfirm') && save.includes('Math.max(0, Math.min(max, Math.floor(v)))'));
// 8. bootstrap confirm 期限切れで循環待ちにならない
check('confirm期限切れは実行中bootstrapを待たない',
  cloud.includes('cloudConfirmExpiredBootstrap'));
check('bootstrapは期限切れ後に上限つきでやり直す',
  /for \(let attempt = 0; attempt < 2; attempt\+\+\)/.test(cloud));
// 9. 競合中に引き継ぎ済みになっても閉じられないループにならない
{
  const gone = cloud.slice(cloud.indexOf('function cloudHandleDeviceGone'), cloud.indexOf('async function cloudAdoptCloudSaveDetailed'));
  check('引き継ぎ済み判明で競合状態を解く', gone.includes('cloudConflictPending = false'));
}
// 2026/12/18: 競合の選択画面は出さず自動で決める
check('競合の選択画面を出さない',
  !cloud.includes('どちらの続きから遊びますか') && !cloud.includes("'あとで決める'"));
check('引き継ぎ済みでは競合の自動解決を走らせない',
  /async function cloudResolveConflictAutomatically[\s\S]{0,300}cloudState\.transferred/.test(cloud));
// 10. 競合の自動解決で取得失敗時に見ていないサーバー内容を上書きしない
check('取得失敗時は競合状態のまま再試行に回す',
  cloud.includes('見ていない保存された続きを上書きしない'));
// 2026/12/20 セーブ点検: 控えの置き換えは上書き成功後に移したため、
// 見た版の内容を保持して成功後に控える形で固定する(失敗時に前の控えを消さない)
check('上書きは再取得で見た版と同じときだけ実行する',
  cloud.includes('expectedRevision') && cloud.includes('serverSaveToPreserve = current.body.saveData')
  && cloud.includes('cloudPreserveConflictBackup(serverSaveToPreserve)'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
