/*
  プレゼント409救済とコイン付与の表示一致テスト (2026/12/10 再点検)

  - 409(受け取り済み)救済の付与内容探索が item.contents を見ていなかった。
    409応答に payloadJson が無く contents だけが来る形では救済が効かなかった。
  - コイン表示は切り捨てるのに付与は生の値を足していたため、小数コインの
    payload では表示と実数が食い違っていた。付与側も切り捨てる。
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

const hub = read('js/online-hub.ts');

const code = strip([
  "const ONLINE_PRESENT_PENDING_KEY = 'kuutabi_present_pending_v1';",
  sliceFn(hub, 'onlinePresentPayloadForRescue'),
  'globalThis.__api = { onlinePresentPayloadForRescue };',
].join('\n'), 'js/online-hub.ts');

function makeApi(pendingRaw) {
  const sandbox = {
    console,
    localStorage: { getItem: (k) => (k === 'kuutabi_present_pending_v1' ? pendingRaw : null) },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.__api.onlinePresentPayloadForRescue;
}

console.log('\n[409救済の付与内容探索]');
{
  const rescue = makeApi(null);
  const contents = { coins: 400, items: [{ id: 'potion', qty: 2 }] };
  const got = rescue({ id: 'p1', contents }, { errorCode: 'already_claimed' });
  check('contents のみでも救済payloadが取れる', !!got && got.coins === 400 && got.items[0].id === 'potion', JSON.stringify(got));
  const fromBody = rescue({ id: 'p1', contents }, { payloadJson: '{"coins":50,"items":[]}' });
  check('応答の payloadJson が優先される', !!fromBody && fromBody.coins === 50, JSON.stringify(fromBody));
  const fromItem = rescue({ id: 'p1', payload: { coins: 70, items: [] }, contents }, {});
  check('item.payload が contents より優先される', !!fromItem && fromItem.coins === 70, JSON.stringify(fromItem));
  check('どこにも無ければ null', rescue({ id: 'p1' }, {}) === null);
  const rescuePending = makeApi(JSON.stringify({ p1: { coins: 90, items: [] } }));
  const fromPending = rescuePending({ id: 'p1', contents }, {});
  check('pending の控えが contents より優先される', !!fromPending && fromPending.coins === 90, JSON.stringify(fromPending));
}

console.log('\n[コイン付与の切り捨て]');
{
  // online-hub.ts は関数内の閉じ括弧も行頭にあるため、次の関数までの範囲で見る
  const fnRange = (name) => {
    const s = hub.indexOf(`function ${name}`);
    const next = hub.indexOf('\nfunction ', s + 10);
    return hub.slice(s, next < 0 ? hub.length : next);
  };
  // 2026/12/10 プレゼント拡張で切り捨ては付与計画(onlinePresentPlan)へ移した。
  // 両経路とも計画の plan.coins(切り捨て済み)だけを足すことを確認する。
  check('付与計画がコインを切り捨てる', /Math\.floor\(n\)/.test(fnRange('onlinePresentPlan')));
  check('タイトル付与(JSON経路)は計画のコインを足す', /plan\.coins/.test(fnRange('onlineGrantPresentToSaveDataDetailed')));
  check('ゲーム内付与は計画のコインを足す', /plan\.coins/.test(fnRange('onlineGrantPresentDetailed')));
  const parts = sliceFn(hub, 'onlinePresentContentsParts');
  check('表示側も切り捨てる(前提)', /Math\.floor\(Number\(contents\.coins\)/.test(parts));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
