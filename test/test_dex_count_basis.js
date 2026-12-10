/**
 * test/test_dex_count_basis.js — 図鑑の種数カウント基準の統一 (2026/12/10)
 * 検証:
 *  - ムキムキマン(捕獲不可だが加入時に caughtMonsters へ登録される)がいても、
 *    捕獲可能種が59種なら60種マイルストーンは付かない(60種で付く)
 *  - 表示の分子(弁当につめた)とバナー残数が捕獲可能種基準になっている
 *    (「68/67」のような分母超過や「あと0種」のずれが起きない)
 *  - 発見の分子は実在する名前だけ数える(古い名前が残るセーブで分母を超えない)
 * 実行方法: node test/test_dex_count_basis.js
 */
const fs = require('fs');
const path = require('path');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 実ENEMY_TYPESから name / uncatchable を抽出
const enemySrc = read('js/models-enemy-types.ts');
const types = [];
let cur = null;
for (const ln of enemySrc.split('\n')) {
  const m = ln.match(/name:\s*'([^']+)'/);
  if (m && ln.includes('{')) { cur = { name: m[1], uncatchable: /uncatchable:\s*true/.test(ln) }; types.push(cur); }
  else if (cur && /uncatchable:\s*true/.test(ln)) cur.uncatchable = true;
}
const capturable = types.filter((t) => !t.uncatchable);
check('ムキムキマンが捕獲不可として抽出できる', types.some((t) => t.name === 'ムキムキマン' && t.uncatchable));

// config.ts の図鑑塊を実関数として実行
const configSrc = read('js/config.ts');
const start = configSrc.indexOf('const DEX_MILESTONES');
const endMarker = 'window.checkDexMilestones = checkDexMilestones;';
const slice = configSrc.slice(start, configSrc.indexOf(endMarker) + endMarker.length);
const snippet = 'let caughtMonsters = new Set();\nlet storyFlags = {};\n' + slice + `
globalThis.__api = { getDexCapturableTotal, getDexCaughtCapturableCount, isDexComplete, checkDexMilestones,
  setCaught: (arr) => { caughtMonsters = new Set(arr); },
  getState: () => ({ claimed: [...dexClaimedMilestones], hp: dexHpBonus, atk: dexAtkBonus }) };
`;
const js = transformSync(path.join(root, 'js/config.ts'), snippet).code;
const windowStub = { getAllFighters: () => [], box: [], showToast: () => {}, updatePartyPanel: () => {}, updateAllyHpList: () => {}, saveGame: () => {}, grantDexCompleteFurniture: () => {} };
function freshApi() {
  return new Function('window', 'ENEMY_TYPES', js + '\nreturn globalThis.__api;')(windowStub, types);
}

// 捕獲可能59種 + ムキムキマン → 60種マイルストーンは付かない
{
  const api = freshApi();
  api.setCaught([...capturable.slice(0, 59).map((t) => t.name), 'ムキムキマン']);
  api.checkDexMilestones();
  const st = api.getState();
  check('捕獲可能59種+ムキムキマンでは60種マイルストーンが付かない', !st.claimed.includes(60), JSON.stringify(st));
  check('捕獲可能59種+ムキムキマンではHPボーナスが50のまま', st.hp === 50, JSON.stringify(st));
}
// 捕獲可能60種 + ムキムキマン → 60種マイルストーンが付く
{
  const api = freshApi();
  api.setCaught([...capturable.slice(0, 60).map((t) => t.name), 'ムキムキマン']);
  api.checkDexMilestones();
  const st = api.getState();
  check('捕獲可能60種では60種マイルストーンが付く', st.claimed.includes(60) && st.hp === 130 && st.atk === 18, JSON.stringify(st));
}
// 全捕獲可能種 + ムキムキマン → コンプリート判定は捕獲可能種基準で真
{
  const api = freshApi();
  api.setCaught([...capturable.map((t) => t.name), 'ムキムキマン']);
  check('全捕獲可能種+ムキムキマンでコンプリート判定が真', api.isDexComplete() === true);
  check('捕獲可能種の数え方が分母と一致する', api.getDexCaughtCapturableCount() === api.getDexCapturableTotal());
}

// 表示側の基準(island-dex.ts の実コードを静的に確認)
const islandSrc = read('js/island-dex.ts');
check('表示の分子が捕獲不可種を除いている', /const caughtCount = Array\.from\(caught\)\.filter\(name => ENEMY_TYPES\.some\(\(type: any\) => type\.name === name && !type\.uncatchable\)\)/.test(islandSrc));
check('バナー残数が捕獲可能種基準になっている', islandSrc.includes('nextMilestone.count - caughtCapturable'));
check('バナー残数が caught.size 基準に戻っていない', !islandSrc.includes('nextMilestone.count - caught.size'));
check('発見の分子が実在する名前だけ数えている', /const discoveredCount = Array\.from\(discovered\)\.filter/.test(islandSrc));

// 表示式の数値確認: 全捕獲可能種+ムキムキマン+味方2人で分子=分母
{
  const caught = new Set([...capturable.map((t) => t.name), 'ムキムキマン']);
  const caughtCount = Array.from(caught).filter((name) => types.some((t) => t.name === name && !t.uncatchable)).length + 2;
  const caughtTotal = capturable.length + 2;
  check('全捕獲可能種+ムキムキマンで表示が満タンと一致する(超過しない)', caughtCount === caughtTotal, `${caughtCount}/${caughtTotal}`);
}

console.log(`\n結果: ${failed === 0 ? '全件合格' : failed + '件 不合格'}`);
process.exit(failed === 0 ? 0 : 1);
