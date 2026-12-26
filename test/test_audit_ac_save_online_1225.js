// test_audit_ac_save_online_1225.js — 規律全体チェック周AC(2026/12/25)
// セーブ・引き継ぎ・オンライン境界の「表示と実判定」の一致:
// 1) 再読み込み直後の保存状態が前回の実績どおりに出る
//    (保存済み端末で「まだ保存されていません」と言わない)
// 2) 未送信のセーブがある間「保存済み」と言わない(通常保存・置き換え・
//    送信中に進んだ分)
// 3) 表示名の保存失敗で、通信・サーバー側の失敗を「その名前は使えません」
//    と言わない。保留中の表示名は名前が弾かれたときだけ捨て、起動時に送り直す
// 4) ランキング取得が上限未満なのに「上位○位の外」と言わない
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const cloud = read('js/cloud-save.ts');
const hub = read('js/online-hub.ts');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('ok - ' + name); }
  else { failed++; console.log('NG - ' + name + (detail ? ' :: ' + detail : '')); }
}
function extractFunction(src, name) {
  let start = src.indexOf('function ' + name + '(');
  if (start >= 6 && src.slice(start - 6, start) === 'async ') start -= 6;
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

// ---- 1) 再読み込み直後の初期表示 ----
{
  const base = {
    deviceId: 'd', transferred: false, redeemAdoptPending: false,
    serverAdoptPending: false, dirty: false, lastSyncAt: 123,
  };
  const cases = [
    ['保存済み端末は保存済み', {}, 'synced'],
    ['未送信ありは未保存', { dirty: true }, 'offline'],
    ['引き継ぎ済み', { transferred: true }, 'transferred'],
    ['取り込み待ち', { redeemAdoptPending: true }, 'adopt-pending'],
    ['未登録は未開始', { deviceId: null, lastSyncAt: 0 }, 'local'],
    ['登録直後で未保存は未保存表示', { lastSyncAt: 0 }, 'local'],
  ];
  for (const [label, patch, want] of cases) {
    const sandbox = runIn(
      { console, cloudState: { ...base, ...patch } },
      extractFunction(cloud, 'cloudInitialStatus'));
    check('初期表示: ' + label, sandbox.cloudInitialStatus() === want,
      sandbox.cloudInitialStatus());
  }
  check('初期表示がcloudStatusの初期値に使われている',
    cloud.includes('let cloudStatus: string = cloudInitialStatus();'));
}

// ---- 2) 未送信の間「保存済み」と言わない ----
{
  const statuses = [];
  const sandbox = runIn({
    console,
    cloudState: { deviceId: 'd', transferred: false, serverAdoptPending: false, dirty: false },
    cloudStatus: 'synced',
    // 周DN: 置き換え後は通信停止中かどうかで状態表示を分けるため環境に足す
    cloudCommStopped: false,
    cloudSaveState: () => {},
    cloudSetStatus: (s) => { statuses.push(s); sandbox.cloudStatus = s; },
    cloudScheduleSync: () => {},
    cloudClearServerAdoptPending: () => {},
  }, extractFunction(cloud, 'cloudOnLocalSave') + '\n' +
     extractFunction(cloud, 'cloudOnLocalSaveReplaced'));
  sandbox.cloudOnLocalSave('{"v":1}');
  check('通常保存の直後は保存済み表示を外す',
    sandbox.cloudState.dirty === true && statuses[statuses.length - 1] === 'offline',
    JSON.stringify(statuses));
  sandbox.cloudStatus = 'synced';
  sandbox.cloudOnLocalSaveReplaced('{"v":2}');
  check('置き換え直後も保存済み表示を外す',
    statuses[statuses.length - 1] === 'offline', JSON.stringify(statuses));
  sandbox.cloudStatus = 'conflict';
  sandbox.cloudOnLocalSave('{"v":3}');
  check('競合確認中の表示は上書きしない',
    statuses[statuses.length - 1] === 'offline' && sandbox.cloudStatus === 'conflict',
    JSON.stringify(statuses));
  const dirtyStatusLines = (cloud.match(/cloudSetStatus\(cloudState\.dirty \? 'offline' : 'synced'\)/g) || []).length;
  check('送信成功でも未保存分が残れば保存済みと言わない(2経路)',
    dirtyStatusLines === 2, String(dirtyStatusLines));
}

// ---- 3) 表示名の失敗理由と保留の扱い ----
async function displayNameCase(status) {
  const toasts = [];
  const sandbox = runIn({
    console,
    cloudState: { deviceId: 'd', displayName: '', pendingDisplayName: 'たびびと2' },
    showToast: (m) => toasts.push(m),
    cloudSaveState: () => {},
    cloudRenderSettings: () => {},
    cloudApi: async () => ({ status, body: {} }),
  }, extractFunction(cloud, 'cloudSaveDisplayName') + '\n' +
     extractFunction(cloud, 'cloudApplyPendingDisplayName'));
  const result = await sandbox.cloudSaveDisplayName('たびびと2');
  return { result, toasts, sandbox };
}
(async () => {
  {
    const { result, toasts } = await displayNameCase(200);
    check('表示名: 成功はsaved', result === 'saved' && toasts.some((t) => t.includes('保存しました')));
  }
  {
    const { result, toasts } = await displayNameCase(400);
    check('表示名: 名前が弾かれたらinvalid',
      result === 'invalid' && toasts.some((t) => t.includes('使えません')));
  }
  for (const status of [0, 429, 500, 503]) {
    const { result, toasts } = await displayNameCase(status);
    check(`表示名: 通信・サーバー失敗(${status})を名前のせいにしない`,
      result === 'failed' && !toasts.some((t) => t.includes('使えません')),
      JSON.stringify(toasts));
  }
  {
    // 記号入りは送る前に弾く(キャラ選択画面と同じ判定)
    let called = false;
    const toasts = [];
    const sandbox = runIn({
      console,
      cloudState: { deviceId: 'd', displayName: '', pendingDisplayName: '' },
      showToast: (m) => toasts.push(m),
      cloudSaveState: () => {}, cloudRenderSettings: () => {},
      cloudApi: async () => { called = true; return { status: 200, body: {} }; },
    }, extractFunction(cloud, 'cloudSaveDisplayName'));
    const result = await sandbox.cloudSaveDisplayName('わるい★なまえ');
    check('表示名: 記号入りは送信前に案内する',
      result === 'invalid' && !called && toasts.some((t) => t.includes('使えません')));
  }
  {
    // 保留中の表示名: 通信失敗では残し、名前が弾かれたら捨てる
    const fail = await displayNameCase(503);
    await fail.sandbox.cloudApplyPendingDisplayName();
    check('保留表示名: 通信失敗では捨てない',
      fail.sandbox.cloudState.pendingDisplayName === 'たびびと2');
    const invalid = await displayNameCase(400);
    await invalid.sandbox.cloudApplyPendingDisplayName();
    check('保留表示名: 名前が弾かれたら捨てる',
      invalid.sandbox.cloudState.pendingDisplayName === '');
  }
  check('保留表示名を起動時に送り直す',
    cloud.includes('if (cloudState.pendingDisplayName) void cloudApplyPendingDisplayName();'));
  check('表示名ダイアログは取得失敗時に控えを出す',
    // 周DN: 送信待ち表示名も控えとして出す形へ更新
    cloud.includes("cloudOpenDisplayNameDialog(cloudState.displayName || cloudState.pendingDisplayName || '')"));

  // ---- 4) ランキング外の文面 ----
  check('ランキング: 上限未満では未掲載として出す',
    hub.includes('あなたの順位はまだランキングに載っていません') &&
    hub.includes('ranking.length >= 100'));

  // ---- 横展開: 表示文に「クラウド」を出さない・部屋コード6文字・実習と確認 ----
  const uiCloud = cloud.split('\n').filter((line) =>
    line.includes('クラウド') && /(showToast|textContent|message:)/.test(line) &&
    !line.trim().startsWith('//'));
  check('プレイヤー向け文面に「クラウド」を出さない', uiCloud.length === 0,
    uiCloud.join(' / '));
  const room = read('js/online-room.ts');
  const coop = read('js/coop-battle.ts');
  check('部屋コードは対戦・協力とも6文字で案内',
    room.includes('部屋コードは6文字で入力してください') &&
    coop.includes('部屋コードは6文字で入力してください') &&
    coop.includes('部屋コード（6文字）'));
  check('引き継ぎ実習と控えた確認チェックが残っている',
    cloud.includes("cloudOpenPracticeDialog") &&
    cloud.includes("'cloud-code-saved-check'") &&
    cloud.includes('コードをコピーした／メモした'));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
