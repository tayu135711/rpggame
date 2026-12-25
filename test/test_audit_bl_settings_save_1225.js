// test_audit_bl_settings_save_1225.js — リリース前チェック周BL(2026/12/25)
// 設定・セーブ引き継ぎ・競合控え・バックアップの状態遷移:
//  1. 前の続き復元・引き継ぎ・コード発行・保存データ削除の通信中も、
//     設定画面の他のセーブ操作(発行/引き継ぐ/前の続き/削除/表示名/
//     今すぐ保存/この端末の続きで保存)が押せて競合していた。
//     復元中の引き継ぎ・削除、引き継ぎ中の発行(旧コード無効化)など。
//  2. ファイル読み込み・もうひとつの続き復元も上記通信中に実行でき、
//     取り込み待ちガードを解いて復元/引き継ぎ結果を上書きし得た。
//  3. ローカルセーブが無いのに引き継ぎコードを発行でき、前の有効な
//     コードを無効化して1日3回の発行枠を消費していた。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const cloud = read('js/cloud-save.ts');
const save = read('js/save.ts');
const index = read('index.html');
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

// ---- 1. セーブ操作の排他(共通判定) ----
check('排他判定が引き継ぎ/発行/復元/削除を見る',
  cloud.includes('function cloudSaveOperationBusy()')
  && slice(cloud, 'function cloudSaveOperationBusy()', 'function cloudGuardSaveOperation')
    .includes('cloudRedeemInFlight')
  && slice(cloud, 'function cloudSaveOperationBusy()', 'function cloudGuardSaveOperation')
    .includes('cloudIssueInFlight')
  && slice(cloud, 'function cloudSaveOperationBusy()', 'function cloudGuardSaveOperation')
    .includes('cloudGenerationRestoreInFlight')
  && slice(cloud, 'function cloudSaveOperationBusy()', 'function cloudGuardSaveOperation')
    .includes('cloudDeleteInFlight'));
check('削除の実行中印がある', cloud.includes('let cloudDeleteInFlight = false;'));
check('排他判定を外へ公開する(save.ts用)',
  cloud.includes('isSaveOperationBusy: cloudSaveOperationBusy'));

// 入口ボタン側のガード
const wire = slice(cloud, 'function cloudWireSettingsButtons()', 'async function cloudDeleteAccount');
for (const [label, marker] of [
  ['今すぐ保存', "const syncBtn = document.getElementById('btn-cloud-sync-now');"],
  ['発行', "const issueBtn = document.getElementById('btn-cloud-issue-code');"],
  ['引き継ぐ', "const redeemBtn = document.getElementById('btn-cloud-redeem');"],
  ['練習', "const practiceBtn = document.getElementById('btn-cloud-practice');"],
  ['表示名', "const nameBtn = document.getElementById('btn-cloud-display-name');"],
  ['削除', "const deleteBtn = document.getElementById('btn-cloud-delete');"],
  ['この端末の続きで保存', "const keepLocalBtn = document.getElementById('btn-cloud-keep-local');"],
]) {
  const part = slice(wire, marker, null).slice(0, 500);
  check(`設定ボタン「${label}」は処理中に止まる`, part.includes('cloudGuardSaveOperation()'), part.slice(0, 200));
}

// 本体側のガード(ボタン以外の入口・確認ダイアログ経由でも止まる)
check('発行本体は他操作中に止まる',
  slice(cloud, 'async function cloudIssueCode()', 'function cloudPromptIssueCode')
    .includes('cloudSaveOperationBusy()'));
check('引き継ぎ入力は他操作中に開かない',
  slice(cloud, 'function cloudOpenRedeemDialog', 'function cloudOpenDisplayNameDialog')
    .includes('cloudGuardSaveOperation()'));
check('前の続き一覧/復元は他操作中に止まる',
  slice(cloud, 'function cloudGenerationsGuardMessage()', 'async function cloudOpenGenerationsDialog')
    .includes('cloudSaveOperationBusy()'));
check('削除本体は二重実行と他操作を止める',
  slice(cloud, 'async function cloudDeleteAccount()', '// ---- エラー自動収集')
    .includes('cloudDeleteInFlight = true')
  && slice(cloud, 'async function cloudDeleteAccount()', '// ---- エラー自動収集')
    .includes('cloudSaveOperationBusy()'));
check('この端末の続きで保存は他操作中に止まる',
  slice(cloud, 'async function cloudKeepLocalSave()', 'function cloudShowTransferredDialog')
    .includes('cloudSaveOperationBusy()'));

// ---- 2. ファイル読み込み・競合控え復元も排他する ----
check('save.tsの排他ヘルパーがcloud判定を見る',
  slice(save, 'function isSaveOperationBusyInCloud()', 'let conflictSwapPrevious')
    .includes('cs.isSaveOperationBusy()'));
check('ファイル読み込みは処理中に止まる(開始・確認前・実行前)',
  (slice(save, 'function importSaveFromFile(file: File)', 'const btnExportSave')
    .match(/guardSaveOperationBusyInCloud\(\)/g) || []).length >= 3);
check('もうひとつの続き復元は処理中に止まる(入口・実行前)',
  (slice(save, 'function restoreConflictBackupWithConfirm()', "document.getElementById('btn-restore-conflict-backup')")
    .match(/guardSaveOperationBusyInCloud\(\)/g) || []).length >= 2);

// ---- 3. ローカルセーブ無しでは発行しない ----
const issue = slice(cloud, 'async function cloudIssueCode()', 'function cloudPromptIssueCode');
check('セーブ無しでは発行通信を出さない',
  issue.includes('!cloudLocalSaveData()')
  && issue.indexOf('!cloudLocalSaveData()') < issue.indexOf("'/api/v1/transfer-codes'"));
check('セーブ無しの発行は理由を出す',
  issue.includes('まだセーブがありません'));
check('発行ボタンでも練習/確認の前に止まる',
  slice(wire, "const issueBtn = document.getElementById('btn-cloud-issue-code');", "const redeemBtn")
    .includes('cloudLocalSaveData()'));

// ---- 回帰: 文言と確認チェック ----
check('見出し・状態・ボタンの表記が一致',
  index.includes('<h3 class="settings-heading">セーブの引き継ぎ</h3>')
  && index.includes('id="btn-cloud-sync-now"')
  && index.includes('>今すぐ保存</button>')
  && cloud.includes("case 'synced': return '保存済み';")
  && cloud.includes("'セーブ：' + cloudStatusText()"));
check('プレイヤー向け画面に「クラウド」が無い', !index.includes('クラウド'));
check('コード表示は控えた確認なしに閉じられない',
  cloud.includes("savedCheck.id = 'cloud-code-saved-check'")
  && cloud.includes('closeBtn.disabled = !savedCheck.checked'));
check('前の続きは新しい4件まで',
  cloud.includes('.slice(0, 4) as CloudGeneration[]'));
check('package.jsonに登録されている',
  (pkg.scripts.test || '').includes('test_audit_bl_settings_save_1225.js'));

console.log(`\n周BL 設定・引き継ぎ・競合控え・バックアップ: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
