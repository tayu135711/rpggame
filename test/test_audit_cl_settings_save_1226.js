// test_audit_cl_settings_save_1226.js — リリース前チェック周CL(2026/12/26)
// 設定・セーブ引き継ぎ・競合控え・バックアップの状態遷移 2巡目:
//  周BLの排他(引き継ぎ/発行/前の続き復元/削除)から漏れていた
//  「セーブや端末登録を置き換える進行中処理」との重なりを塞ぐ。
//   1. この端末の続きで保存(上書き)・競合の自動解決・引き継ぎ取り込み
//      再試行・登録/確定の再開・端末再登録・取り込み検証・前の続き
//      一覧読み込みの最中に、発行/引き継ぎ/削除/復元/ファイル読み込みを
//      重ねられた。特に削除のあとに旧端末の同期PUTが401(invalid_device)
//      になると再登録して削除を取り消し、引き継ぎのあとに旧端末向けの
//      応答が新しい端末へ「引き継ぎ済み」を立てていた。
//   2. 同期PUT・表示名・前の続き一覧の応答は、送った端末と今の端末が
//      違う場合は状態へ反映しない(古い応答で新しい状態を上書きしない)。
//   3. 保存データ削除の成功後は競合待ち等の古い印を残さない。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const cloud = read('js/cloud-save.ts');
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

// ---- 1. 排他判定が置き換え系の進行中処理をすべて見る(実挙動) ----
const busySrc = slice(cloud, 'function cloudSaveOperationBusy()', 'function cloudGuardSaveOperation')
  .replace(/: boolean/, '');
const flags = [
  'cloudRedeemInFlight', 'cloudIssueInFlight', 'cloudGenerationRestoreInFlight',
  'cloudDeleteInFlight', 'cloudForceOverwriteInFlight', 'cloudConflictResolving',
  'cloudRedeemAdoptInFlight', 'cloudBootstrapInFlight', 'cloudConfirmInFlight',
  'cloudInvalidDeviceRecoveryInFlight', 'cloudServerAdoptVerifyInFlight',
  'cloudGenerationsInFlight',
];
{
  const sandbox = {};
  for (const f of flags) sandbox[f] = false;
  vm.createContext(sandbox);
  vm.runInContext(busySrc, sandbox);
  check('何も実行中でなければ排他なし', sandbox.cloudSaveOperationBusy() === false);
  for (const f of flags) {
    sandbox[f] = true;
    const busy = sandbox.cloudSaveOperationBusy() === true;
    sandbox[f] = false;
    check(`${f} の実行中は他のセーブ操作を止める`, busy);
  }
}
// 入口: 自動保存を始める(設定案内)も処理中に開かない
{
  const wire = slice(cloud, 'function cloudWireSettingsButtons()', 'async function cloudDeleteAccount');
  const startPart = slice(wire, "const startBtn = document.getElementById('btn-cloud-start');", 'const keepLocalBtn');
  check('「自動保存を始める」は処理中に止まる', startPart.includes('cloudGuardSaveOperation()'), startPart.slice(0, 200));
}

// ---- 2. 古い端末向けの応答を今の状態へ反映しない ----
{
  const sync = slice(cloud, 'async function cloudSyncNow(', '/** クラウドのセーブをローカルへ取り込む。 */');
  check('同期PUTは送った端末を覚える', /const syncDeviceId = cloudState\.deviceId;/.test(sync));
  check('同期PUTの応答は端末が変わっていたら反映しない',
    sync.includes('cloudState.deviceId !== syncDeviceId'));
  const name = slice(cloud, 'async function cloudSaveDisplayName(', 'function cloudSetDisplayNamePublic');
  check('表示名の保存は送った端末を覚えて古い応答を反映しない',
    name.includes('const nameDeviceId = cloudState.deviceId;')
    && name.includes('cloudState.deviceId !== nameDeviceId'));
  const refresh = slice(cloud, 'function cloudRefreshDisplayName()', 'let cloudSettingsWired');
  check('表示名の取得は端末が変わっていたら反映しない',
    refresh.includes('cloudState.deviceId !== refreshDeviceId'));
  const gens = slice(cloud, 'async function cloudOpenGenerationsDialog()', 'function cloudConfirmRestoreGeneration');
  check('前の続き一覧は端末が変わっていたら反映しない(引き継ぎ済み誤判定防止)',
    gens.includes('const generationsDeviceId = cloudState.deviceId;')
    && (gens.match(/cloudState\.deviceId !== generationsDeviceId/g) || []).length >= 2);
}

// ---- 3. 削除成功後に古い印を残さない ----
{
  const del = slice(cloud, 'async function cloudDeleteAccount()', '// ---- エラー自動収集');
  check('削除成功で競合待ちを消す', del.includes('cloudConflictPending = false;'));
  check('削除成功で同期済み控え・恒久失敗控えを消す',
    del.includes('cloudLastSyncedSaveData = null;')
    && del.includes('cloudPermanentFailSaveData = null;'));
}

// ---- 登録 ----
check('package.json の test に登録されている',
  String(pkg.scripts.test).includes('test/test_audit_cl_settings_save_1226.js'));

console.log(`\n周CL 設定・セーブ状態遷移: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
