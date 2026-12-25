/*
  プレゼント受け取りトーストの判定テスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・セーブ側に付与記録があるのに端末の記録が無い場合、付与されないのに
     「受け取りました！」と出ず、「受け取り済みでした」になること
   ・新規受け取りでは実際に付与され、受け取りトーストが出ること
   ・二重付与が起きないこと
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
  // async function の場合は s が 'async ' の後ろになるため、行頭まで戻す
  const start = src.lastIndexOf('\n', s) + 1;
  // online-hub.ts はインデントが無い行も多いため、波括弧の対応で終端を探す
  let depth = 0, i = src.indexOf('{', s);
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(start, i + 1);
}

const hub = read('js/online-hub.ts');
const namesStart = hub.indexOf('const ONLINE_PRESENT_ITEM_NAMES');
const namesEnd = hub.indexOf('};', namesStart) + 2;
const code = strip([
  "const ONLINE_PRESENT_GRANTED_KEY = 'kuutabi_present_granted_v1';",
  "const ONLINE_PRESENT_PENDING_KEY = 'kuutabi_present_pending_v1';",
  "const SAVE_KEY = 'capture_rpg_save_v1';",
  'let claimedPresentIds = new Set();',
  'const onlinePresentClaimingIds = new Set();', // 周BX: onlineClaimPresent の並行防止の依存
  hub.slice(namesStart, namesEnd),
  "const ONLINE_PRESENT_ITEM_KEYS = ['potion', 'revive', 'catchInsurance', 'mpPotion', 'potionM', 'potionL', 'potionMax', 'reviveM', 'reviveMax', 'expBoostBattles', 'sweetScent'];",
  sliceFn(hub, 'onlinePresentGrantedSet'),
  sliceFn(hub, 'onlineMigratePresentGranted'),
  sliceFn(hub, 'onlineCloud'),
  sliceFn(hub, 'onlineGameStarted'),
  // 2026/12/10 プレゼント拡張: 付与計画と詳細付与も切り出す
  sliceFn(hub, 'onlinePresentEquipCatalog'),
  sliceFn(hub, 'onlinePresentEquipEntry'),
  sliceFn(hub, 'onlinePresentFurnitureDef'),
  sliceFn(hub, 'onlinePresentSpeciesType'),
  sliceFn(hub, 'onlinePresentCharacterLabel'),
  sliceFn(hub, 'onlinePresentPlan'),
  sliceFn(hub, 'onlinePresentEquipConvertCoins'),
  sliceFn(hub, 'onlinePresentFurnitureConvertCoins'),
  sliceFn(hub, 'onlinePresentCreateEquipItem'),
  sliceFn(hub, 'onlineBuildPresentFighter'),
  sliceFn(hub, 'onlinePresentSerializeFighter'),
  sliceFn(hub, 'onlineGrantPresentToSaveDataDetailed'),
  sliceFn(hub, 'onlineGrantPresentToSaveData('),
  sliceFn(hub, 'onlineGrantPresentDetailed'),
  sliceFn(hub, 'onlineGrantPresentIfNeeded'),
  sliceFn(hub, 'onlinePresentGrantedIds'),
  ...(hub.includes('function onlinePresentAlreadyGranted') ? [sliceFn(hub, 'onlinePresentAlreadyGranted')] : []),
  sliceFn(hub, 'onlineProcessPendingPresentGrants'),
  sliceFn(hub, 'onlinePresentContentsParts'),
  sliceFn(hub, 'onlinePresentReceivedToast'),
  sliceFn(hub, 'onlinePresentPayloadForRescue'),
  sliceFn(hub, 'onlineClaimPresent'),
  'globalThis.__api = { onlineClaimPresent, onlineProcessPendingPresentGrants };',
].join('\n'), 'js/online-hub.ts');

function makeEnv({ saveData, claimResponse }) {
  const store = new Map();
  if (saveData) store.set('capture_rpg_save_v1', JSON.stringify(saveData));
  const toasts = [];
  const sandbox = {
    console,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    document: { getElementById: () => ({ style: { display: '' } }) }, // タイトル画面表示中
    window: {},
    showToast: (msg) => toasts.push(msg),
    onlineLoadJsonSet: (key) => {
      try { const raw = store.get(key); return new Set(raw ? JSON.parse(raw) : []); } catch { return new Set(); }
    },
    onlineSaveJsonSet: (key, set) => store.set(key, JSON.stringify([...set])),
    onlineApi: async () => claimResponse,
    onlineRerenderPresentsIfOpen: () => {},
  };
  sandbox.window = sandbox; // window.xxx 参照を同じ実体へ
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { api: sandbox.__api, toasts, store };
}

async function main() {
  console.log('\n[セーブ側に付与記録あり・端末記録なし: 「受け取り済みでした」になる]');
  {
    const { api, toasts, store } = makeEnv({
      saveData: { coins: 100, party: [], trainer: { level: 1 }, consumables: {}, claimedPresentIds: ['p1'], presentGrantedIds: ['p1'] },
      claimResponse: { status: 200, body: { alreadyClaimed: true, payloadJson: JSON.stringify({ coins: 400 }) } },
    });
    await api.onlineClaimPresent({ id: 'p1' });
    check('トーストは「受け取り済みでした」', toasts.includes('受け取り済みでした'), toasts.join(' / '));
    check('「受け取りました」トーストが出ない', !toasts.some(t => t.includes('受け取りました')));
    const saved = JSON.parse(store.get('capture_rpg_save_v1'));
    check('コインが二重付与されない', saved.coins === 100, String(saved.coins));
    const pending = JSON.parse(store.get('kuutabi_present_pending_v1') || '{}');
    check('付与済みの控え(pending)が片付く', !pending.p1, JSON.stringify(pending));
  }

  console.log('\n[新規受け取り: 実際に付与され、受け取りトーストが出る]');
  {
    const { api, toasts, store } = makeEnv({
      saveData: { coins: 100, party: [], trainer: { level: 1 }, consumables: {} },
      claimResponse: { status: 200, body: { payloadJson: JSON.stringify({ coins: 400 }) } },
    });
    await api.onlineClaimPresent({ id: 'p2' });
    check('受け取りトーストが出る', toasts.some(t => t.includes('コイン 400を受け取りました')), toasts.join(' / '));
    const saved = JSON.parse(store.get('capture_rpg_save_v1'));
    check('コインが付与される', saved.coins === 500, String(saved.coins));
    check('セーブ側に付与記録が残る', (saved.claimedPresentIds || []).includes('p2'));
  }

  console.log('\n[409 受け取り済み: 記録があれば「受け取り済みでした」]');
  {
    const { api, toasts, store } = makeEnv({
      saveData: { coins: 100, party: [], trainer: { level: 1 }, consumables: {}, claimedPresentIds: ['p3'] },
      claimResponse: { status: 409, body: { errorCode: 'already_claimed' } },
    });
    await api.onlineClaimPresent({ id: 'p3' });
    check('トーストは「受け取り済みでした」', toasts.includes('受け取り済みでした'), toasts.join(' / '));
    const saved = JSON.parse(store.get('capture_rpg_save_v1'));
    check('コインが増えない', saved.coins === 100, String(saved.coins));
  }

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main();
