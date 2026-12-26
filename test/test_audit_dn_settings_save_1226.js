// test_audit_dn_settings_save_1226.js — リリース前チェック周DN(2026/12/26)
// 設定・セーブ引き継ぎ・競合控え・バックアップの状態遷移 3巡目
// (畳み共通入口の配線照合を含む):
//  1. ファイル読み込み・控え復元(restoreSaveContent成功)で冒険が
//     置き換わっても、開いたままの設定画面の「もうひとつの続き」入口が
//     描き直されず、新しく残した控えが出ない/古い要約のままだった。
//  2. 引き継ぎ取り込み待ち中にファイル読み込みで置き換えると、
//     取り込み待ちは解けるのに設定の状態表示が「読み込み待ち」のまま、
//     「この端末の続きで保存する」ボタンも残り、押すと競合の自動判定を
//     通さず上書きできた。はじめから(deleteSave)でも状態表示が古いまま。
//  3. 島メニューから設定を開いて閉じると、焦点の戻り先が閉じた
//     ドロップダウン内の隠れた「設定」ボタンで、焦点が body へ落ちていた。
//  4. 表示名の取得でサーバー側が空だと、送信待ち(pending)の表示名が
//     設定表示から消えて既定名に戻り、変更ダイアログも空欄で開いていた。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const cloud = read('js/cloud-save.ts');
const save = read('js/save.ts');
const main = read('js/main.ts');
const gfx = read('js/graphics-settings.ts');
const indexHtml = read('index.html');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => {
  const a = src.indexOf(from);
  if (a < 0) return '';
  const b = to ? src.indexOf(to, a + from.length) : src.length;
  return src.slice(a, b < 0 ? src.length : b);
};
// 関数抜き出し用に型注釈を落とす(対象関数の範囲だけ)
const stripTypes = (src) => src
  .replace(/: Promise<[^>]+>/g, '')
  .replace(/: [A-Za-z<>[\]| ]+(?=[,)])/g, '')
  .replace(/\): [A-Za-z<>[\]| ]+ \{/g, ') {')
  .replace(/(let|const|var) (\w+): [^=;]+=/g, '$1 $2 =')
  .replace(/ as [A-Za-z<>[\]| ]+?(?=[;),])/g, '');

// ---- 0. 畳み共通入口の配線照合(機械照合) ----
{
  const helper = slice(save, 'function resetTransientStateForSaveReplacement()',
    '(window as any).resetTransientStateForSaveReplacement =');
  const called = [...helper.matchAll(/\(window as any\)\.(\w+) === 'function'/g)].map((m) => m[1]);
  check('共通入口の畳み定義が38件以上ある', called.length >= 38, `called=${called.length}`);
  const allJs = fs.readdirSync(path.join(root, 'js'))
    .filter((f) => f.endsWith('.ts'))
    .map((f) => read(path.join('js', f))).join('\n');
  const missing = called.filter((name) => !new RegExp(`function ${name}\\b`).test(allJs)
    && !new RegExp(`\\.${name} =`).test(allJs));
  check('共通入口が呼ぶ畳みはすべて実在する(タイプミスで素通りしない)',
    missing.length === 0, missing.join(','));
  const defined = [...allJs.matchAll(/function (reset\w+ForSaveRestore)\b/g)].map((m) => m[1]);
  const uncalled = [...new Set(defined)].filter((name) => !called.includes(name));
  check('定義された畳みはすべて共通入口から呼ばれる', uncalled.length === 0, uncalled.join(','));
  check('競合控え復元・ファイル読み込みは restoreSaveContent 経由で畳む',
    slice(save, 'function restoreSaveContent', 'function summarizeSaveDataForConfirm')
      .includes('resetTransientStateForSaveReplacement()'));
  check('はじめから(deleteSave)で畳む',
    slice(save, 'function deleteSave()', 'const btnSaveGame')
      .includes('resetTransientStateForSaveReplacement()'));
  check('つづきから(startContinueGame)で畳む',
    slice(main, 'function startContinueGame()', 'if (btnTitleContinue)')
      .includes('resetTransientStateForSaveReplacement'));
  // 引き継ぎ取り込み・前の続き復元は再読み込み方式(畳み不要)と整合するか
  check('引き継ぎ確定後は再読み込みで置き換える',
    cloud.includes("showToast('引き継ぎが 完了しました！再読み込みします……')")
    && (cloud.match(/window\.location\.reload\(\)/g) || []).length >= 5);
  check('前の続き復元は取り込み後に再読み込みする',
    slice(cloud, 'async function cloudRestoreGeneration', 'interface CloudModalHandle')
      .includes('reloadAfter: true'));
}

// ---- 0b. 設定・文言の差分確認(既存仕様が残っていること) ----
{
  check('設定は3タブ(あそぶ/画質/セーブ)',
    (indexHtml.match(/data-settings-tab=/g) || []).length === 3);
  check('見出しは「セーブの引き継ぎ」', indexHtml.includes('<h3 class="settings-heading">セーブの引き継ぎ</h3>'));
  check('ボタンは「今すぐ保存」', indexHtml.includes('id="btn-cloud-sync-now"') && indexHtml.includes('>今すぐ保存</button>'));
  check('状態文言は「保存済み」', cloud.includes("case 'synced': return '保存済み';"));
  check('プレイヤー向け文言に「クラウド」が無い(index.html)',
    !indexHtml.includes('クラウド'));
  check('ファイルバックアップは折りたたみ「くわしい人向けのバックアップ」',
    indexHtml.includes('id="file-backup-details"') && indexHtml.includes('くわしい人向けのバックアップ'));
  check('前の続き一覧は新しい4件まで・平易な言葉',
    cloud.includes('.slice(0, 4)') && cloud.includes('に残した続き')
    && cloud.includes('自動で残した前の続き'));
  check('引き継ぎ実習(練習コード)がある', cloud.includes('cloudOpenPracticeDialog')
    && indexHtml.includes('id="btn-cloud-practice"'));
  check('コード表示には控えた確認チェックがある',
    cloud.includes("savedCheck.id = 'cloud-code-saved-check'"));
  check('表示名は空で保存できない',
    slice(cloud, 'async function cloudSaveDisplayName', 'function cloudSetDisplayNamePublic')
      .includes("if (!name)"));
  check('競合は選択画面を出さず自動で決める',
    cloud.includes('cloudDecideConflictSide') && cloud.includes('cloudResolveConflictAutomatically'));
}

// ---- 1. 復元成功で控え入口を描き直す ----
{
  const restore = slice(save, 'function restoreSaveContent', 'function summarizeSaveDataForConfirm');
  const appliedAt = restore.indexOf('restoreApplied = true;');
  const refreshAt = restore.indexOf('refreshConflictBackupEntry()');
  check('restoreSaveContent 成功後に控え入口を描き直す',
    appliedAt >= 0 && refreshAt > appliedAt,
    `appliedAt=${appliedAt} refreshAt=${refreshAt}`);
}

// ---- 2. 置き換え・削除で状態表示と設定ボタンを実態へ合わせる(実挙動) ----
function cloudSandbox(extra) {
  const calls = { status: [], render: 0, schedule: [] };
  const sandbox = {
    console,
    window: { setTimeout: () => 1, clearTimeout: () => {} },
    localStorage: { removeItem: () => {}, getItem: () => null, setItem: () => {} },
    CLOUD_CONFLICT_NOTICE_KEY: 'x_conflictNotice',
    cloudState: {
      deviceId: 'dev', transferred: false, dirty: false,
      redeemAdoptPending: true, serverAdoptPending: false,
    },
    cloudCommStopped: false,
    cloudStatus: 'adopt-pending',
    cloudSuppressAdoptAfterDelete: false,
    cloudLatestSaveData: 'old',
    cloudLastSyncedSaveData: 'old',
    cloudConflictPending: true,
    cloudSyncTimer: null,
    cloudClearServerAdoptPending: () => { sandbox.cloudState.serverAdoptPending = false; },
    cloudClearConflictRestorePending: () => {},
    cloudSaveState: () => {},
    cloudScheduleSync: (ms) => calls.schedule.push(ms),
    cloudSetStatus: (s) => { calls.status.push(s); calls.render++; },
    cloudRenderSettings: () => { calls.render++; },
    ...extra,
  };
  vm.createContext(sandbox);
  return { sandbox, calls };
}
{
  const src = stripTypes(slice(cloud, 'function cloudOnLocalSaveReplaced', 'function cloudScheduleSync'));
  const { sandbox, calls } = cloudSandbox();
  vm.runInContext(src, sandbox);
  sandbox.cloudOnLocalSaveReplaced('new-save');
  check('置き換えで取り込み待ちが解ける', sandbox.cloudState.redeemAdoptPending === false);
  check('置き換え後は状態表示が「読み込み待ち」のまま残らない(未送信として出す)',
    calls.status.includes('offline'), JSON.stringify(calls.status));
  check('置き換えで設定表示を描き直す(この端末の続きで保存するボタンを消す)',
    calls.render > 0);
  check('置き換え後は同期が予約される', calls.schedule.length === 1);
}
{
  const src = stripTypes(slice(cloud, 'function cloudOnLocalSaveDeleted', 'function cloudOnLocalSaveReplaced'));
  const { sandbox, calls } = cloudSandbox();
  vm.runInContext(src, sandbox);
  sandbox.cloudOnLocalSaveDeleted();
  check('はじめからで取り込み待ちが解ける', sandbox.cloudState.redeemAdoptPending === false);
  check('はじめから後は状態表示を実態へ合わせる',
    calls.status.length > 0 && !calls.status.includes('adopt-pending'),
    JSON.stringify(calls.status));
}

// ---- 3. 設定を閉じたときの焦点の戻り先(実挙動) ----
{
  const src = stripTypes(slice(gfx, 'let gfxSettingsPreviouslyFocused', 'function gfxInitSettingsUi'));
  const makeEl = (id) => ({
    id, focused: false, style: {},
    classList: { contains: () => false, add: () => {}, remove: () => {}, toggle: () => {} },
    setAttribute: () => {}, querySelectorAll: () => [], closest: () => null,
    focus() { this.focused = true; },
  });
  const run = (prevInClosedPanel) => {
    const modal = makeEl('audio-settings-modal');
    const toggle = makeEl('btn-island-menu-toggle');
    const prev = makeEl('btn-open-settings');
    const panel = { classList: { contains: () => false } };
    if (prevInClosedPanel) prev.closest = (sel) => (sel.includes('island-menu-dropdown-panel') ? panel : null);
    const sandbox = {
      console,
      document: {
        activeElement: prev, body: {},
        getElementById: (id) => (id === 'audio-settings-modal' ? modal
          : id === 'btn-island-menu-toggle' ? toggle : null),
        querySelectorAll: () => [], querySelector: () => null, contains: () => true,
      },
      window: {},
    };
    vm.createContext(sandbox);
    vm.runInContext(src + '\ngfxSettingsPreviouslyFocused = __prev;', Object.assign(sandbox, { __prev: prev }));
    vm.runInContext('gfxCloseSettings()', sandbox);
    return { prev, toggle };
  };
  const closed = run(true);
  check('島メニューが閉じているときは焦点をメニュートグルへ戻す(隠れたボタンへ落とさない)',
    closed.toggle.focused === true && closed.prev.focused === false);
  const normal = run(false);
  check('通常は元のボタンへ焦点を戻す', normal.prev.focused === true);
}

// ---- 4. 送信待ち表示名を消さない(実挙動) ----
async function displayNameChecks() {
  const src = stripTypes(slice(cloud, 'function cloudRefreshDisplayName', 'let cloudSettingsWired'));
  const nameEl = { textContent: '' };
  const sandbox = {
    console,
    document: { getElementById: () => nameEl },
    cloudState: { deviceId: 'dev', displayName: '', pendingDisplayName: 'たびびと2' },
    cloudCommStopped: false,
    cloudSaveState: () => {},
    cloudApi: async () => ({ status: 200, body: { displayName: '' } }),
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  sandbox.cloudRefreshDisplayName();
  await new Promise((r) => setTimeout(r, 10));
  check('サーバー側が空でも送信待ち表示名を設定表示から消さない',
    nameEl.textContent.includes('たびびと2'), nameEl.textContent);
  const wire = slice(cloud, 'const nameBtn = document.getElementById', 'const deleteBtn');
  check('表示名変更ダイアログは送信待ち表示名を初期値にする',
    wire.includes('pendingDisplayName'));
}

displayNameChecks().then(() => {
  check('package.json の test チェーンに周DNテストが入っている',
    pkg.scripts.test.includes('test/test_audit_dn_settings_save_1226.js'));
  console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
  process.exit(failed ? 1 : 0);
});
