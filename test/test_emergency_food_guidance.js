/*
  非常食案内の無反応テスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・ボックスが空で確認ダイアログを開けないとき、出発だけ止まって無反応にならず
     詰み案内のトーストが出ること
   ・ダイアログを開けるときは従来どおり確認が出ること
   ・「いいえ」でも詰み案内が出ること
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

const stomach = read('js/stomach.ts');
const code = strip([
  'let stomachEmptyGuidanceOpen = false;',
  'const EMERGENCY_FOOD_RESTORE = 1;',
  sliceFn(stomach, 'getEmergencyFoodPrice'),
  sliceFn(stomach, 'getStomachDepletedHelpMessage'),
  sliceFn(stomach, 'getEdibleBoxMonsters'),
  sliceFn(stomach, 'startStomachEmptyGuidance'),
  'globalThis.__api = { startStomachEmptyGuidance, isGuidanceOpen: () => stomachEmptyGuidanceOpen };',
].join('\n'), 'js/stomach.ts');

function makeEnv({ dialogOpens }) {
  const toasts = [];
  let lastDialog = null;
  const sandbox = {
    console,
    window: {},
    coins: 100,
    box: [],
    dialogueOpen: false,
    hasEdibleMonsterInBox: () => false,
    grantEmergencyFood: () => { sandbox.__granted = true; },
    showToast: (msg) => toasts.push(msg),
    openConfirmDialog: (opts) => { if (dialogOpens) { lastDialog = opts; return true; } return false; },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { api: sandbox.__api, toasts, sandbox, getDialog: () => lastDialog };
}

console.log('\n[ボックス空・ダイアログを開けない: トーストで案内が出る]');
{
  const { api, toasts } = makeEnv({ dialogOpens: false });
  const started = api.startStomachEmptyGuidance();
  check('出発は止まる（案内開始として true）', started === true);
  check('詰み案内のトーストが出る', toasts.length === 1 && toasts[0].includes('胃袋が空っぽ'), toasts.join(' / '));
  check('案内中フラグが残らない', api.isGuidanceOpen() === false);
}

console.log('\n[ボックス空・ダイアログを開ける: 確認が出る]');
{
  const { api, toasts, getDialog, sandbox } = makeEnv({ dialogOpens: true });
  const started = api.startStomachEmptyGuidance();
  check('案内開始として true', started === true);
  const dlg = getDialog();
  check('非常食の確認ダイアログが開く', !!dlg && dlg.id === 'emergency-food-buy', dlg && dlg.id);
  check('トーストは出ない', toasts.length === 0, toasts.join(' / '));
  dlg.onYes();
  check('「はい」で非常食が渡る', sandbox.__granted === true);
}

console.log('\n[「いいえ」でも詰み案内が出る]');
{
  const { api, toasts, getDialog } = makeEnv({ dialogOpens: true });
  api.startStomachEmptyGuidance();
  getDialog().onNo();
  check('詰み案内のトーストが出る', toasts.length === 1 && toasts[0].includes('胃袋が空っぽ'), toasts.join(' / '));
  check('案内中フラグが残らない', api.isGuidanceOpen() === false);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
